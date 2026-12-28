/**
 * node:test 어댑터: 저장소의 `npm test`가 `node --test …`이면 그 인자로 node를 띄우고, neuron이 둔 보고기(--test-reporter)가 낸 사건 줄을 결과(TestRun)로 바꾼다.
 * 보고기 사건(test:start·test:pass·test:fail)은 정의한 차례로 오고 nesting으로 묶음 깊이를 준다(Node 24, 2026-11-16 확인).
 * node:test에는 씨앗으로 차례를 섞는 길이 없어서(Node 24의 --test-* 깃발에 없음) 섞지 않고 그 까닭을 보고서에 남긴다
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestCase, TestRun } from "../domain/audit";
import type { TestRunner } from "../ports";
import { fileFrom, runTool, tailOf } from "./tool";

export const NODE_CANNOT_SHUFFLE = "node:test에는 씨앗으로 차례를 섞는 길이 없어요";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** 따옴표를 푸는 낱말 나누기. 셸이 하는 일(&&·|·;·$·`·환경 변수 앞붙이기)이 섞였으면 null */
const wordsOf = (line: string): string[] | null => {
  if (/[&|;$`<>()]/.test(line.replace(/"[^"]*"|'[^']*'/g, ""))) return null;
  const words: string[] = [];
  for (const m of line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) words.push(m[1] ?? m[2] ?? m[3]!);
  return words;
};

/**
 * package.json의 scripts.test에서 node --test의 인자를 읽는다(저장소가 이미 적은 명령이 정본이에요).
 * node --test가 아니면 none, node --test인데 neuron이 그대로 띄울 수 없는 모양이면 bad(까닭)
 */
export function nodeTestArgsOf(pkg: unknown): { kind: "ok"; args: string[] } | { kind: "none" } | { kind: "bad"; reason: string } {
  const script = isObj(pkg) && isObj(pkg.scripts) && typeof pkg.scripts.test === "string" ? pkg.scripts.test.trim() : "";
  if (!/^node\s(.*\s)?--test(\s|$)/.test(script)) return { kind: "none" };
  const words = wordsOf(script);
  if (!words) return { kind: "bad", reason: `package.json의 scripts.test(${script})에 셸 문법이 섞여 그대로 띄울 수 없어요: node --test와 그 인자만 두면 재요` };
  // 보고기는 neuron이 정한다(사건 줄을 읽어야 해서): 저장소가 적은 보고기는 뺀다
  return { kind: "ok", args: words.slice(1).filter((w) => !/^--test-reporter(-destination)?(=|$)/.test(w)) };
}

/** 저장소 뿌리의 package.json에서 읽는다(없거나 JSON이 아니면 node --test가 아닌 것으로 본다) */
export const nodeTestArgsAt = (root: string) => {
  let pkg: unknown = null;
  try { pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")); } catch { /* package.json 없음: node --test 아님 */ }
  return nodeTestArgsOf(pkg);
};

/** 보고기 모듈 글: 사건마다 한 줄 JSON(neuron이 읽는 칸만). 임시 파일로 써서 --test-reporter에 준다 */
export const NODE_REPORTER = `export default async function* (source) {
  for await (const e of source) {
    if (e.type !== "test:start" && e.type !== "test:pass" && e.type !== "test:fail") continue;
    const d = e.data ?? {};
    yield JSON.stringify({ type: e.type, name: d.name, nesting: d.nesting, file: d.file ?? null, ms: d.details?.duration_ms ?? 0, kind: d.details?.type ?? "test", skip: Boolean(d.skip || d.todo) }) + "\\n";
  }
}
`;

type Frame = { name: string; children: number; failedChildren: number };

/**
 * 보고기 줄 → 결과. 시험은 잎만 센다: 묶음(suite)과 안에 시험을 둔 시험은 통과면 빼고(잎이 이미 셌다),
 * 깨졌는데 깨진 잎이 없으면(훅·묶음 자체가 깨짐) 그것 하나로 남긴다(조용히 빼지 않는다)
 */
export function nodeTestRunOf(text: string, root: string): TestRun {
  const fileOf = fileFrom(root);
  const stacks = new Map<string, Frame[]>();
  const tests: TestCase[] = [];
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    let e: unknown;
    try { e = JSON.parse(raw); } catch { throw new Error(`node:test 보고기 줄이 JSON이 아니에요: ${raw.slice(0, 200)}`); }
    if (!isObj(e) || typeof e.type !== "string" || typeof e.name !== "string" || typeof e.nesting !== "number") throw new Error(`node:test 보고기 줄에 type·name·nesting이 없어요: ${raw.slice(0, 200)}`);
    const file = typeof e.file === "string" ? fileOf(e.file) : "(파일 없음)";
    const stack = stacks.get(file) ?? [];
    stacks.set(file, stack);
    if (e.type === "test:start") {
      stack.length = e.nesting;
      stack.push({ name: e.name, children: 0, failedChildren: 0 });
      continue;
    }
    const frame = stack[e.nesting];
    const parent = e.nesting > 0 ? stack[e.nesting - 1] : undefined;
    const failed = e.type === "test:fail";
    if (parent) { parent.children++; if (failed) parent.failedChildren++; }
    const container = e.kind === "suite" || (frame !== undefined && frame.children > 0);
    if (container && (!failed || (frame?.failedChildren ?? 0) > 0)) continue;
    const name = [...stack.slice(0, e.nesting).map((f) => f.name), e.name].join(" › ");
    tests.push({ file, name, ms: typeof e.ms === "number" ? e.ms : 0, outcome: e.skip ? "skipped" : failed ? "failed" : "passed" });
  }
  return { tests };
}

// 값을 다음 낱말로 받는 node 깃발. 여기 없는 깃발의 값은 자리로 읽혀 빠지고, 그러면 node가 깨져 드러난다
const VALUE_FLAGS = new Set(["--import", "--require", "-r", "--loader", "--experimental-loader", "--env-file", "--conditions", "-C", "--input-type", "--test-name-pattern", "--test-skip-pattern", "--test-concurrency", "--test-timeout", "--test-shard"]);

/** 저장소가 적은 인자에서 깃발과 그 값만 남긴다(시험 자리 낱말을 뺀다). files만 다시 돌릴 때 쓴다 */
export function nodeFlagsOf(args: readonly string[]): string[] {
  const kept: string[] = [];
  let wantsValue = false;
  for (const a of args) {
    if (wantsValue || a.startsWith("-")) kept.push(a);
    wantsValue = !wantsValue && VALUE_FLAGS.has(a);
  }
  return kept;
}

export function nodeTestRunner(root: string, args: readonly string[]): TestRunner {
  return {
    name: "node",
    cannotShuffle: NODE_CANNOT_SHUFFLE,
    async run({ files, serial }) {
      const dir = mkdtempSync(join(tmpdir(), "neuron-tests-"));
      const reporter = join(dir, "reporter.mjs"), out = join(dir, "events.jsonl");
      writeFileSync(reporter, NODE_REPORTER);
      // 하나씩 차례로는 저장소의 깃발 뒤에 둔다: node는 같은 깃발이 둘이면 뒤의 것을 쓴다
      const one = serial ? ["--test-concurrency=1"] : [];
      const picked = files ? [...nodeFlagsOf(args), ...one, ...files] : [...one, ...args];
      try {
        // 보고기 깃발은 맨 앞에: node는 첫 파일 뒤의 낱말을 그 파일의 argv로 넘긴다
        const { code, err } = await runTool("node", [`--test-reporter=${reporter}`, `--test-reporter-destination=${out}`, ...picked], root);
        let text: string;
        try { text = readFileSync(out, "utf8"); } catch { throw new Error(`node --test가 보고를 내지 않았어요(끝 코드 ${code}): ${tailOf(err)}`); }
        const run = nodeTestRunOf(text, root);
        if (!run.tests.length && code !== 0) throw new Error(`node --test가 시험 없이 끝났어요(끝 코드 ${code}): ${tailOf(err)}`);
        return run;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
