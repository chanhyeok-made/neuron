/**
 * vitest 어댑터: 저장소의 vitest를 JSON 보고서로 돌리고(--reporter=json --outputFile), 보고서를 들어오는 경계에서 한 번 확인해 결과(TestRun)로 바꾼다.
 * 섞기는 vitest의 --sequence.shuffle --sequence.seed: 파일 안 차례는 씨앗만으로 정해져(파일을 골라 돌려도 같다) 같은 씨앗으로 깨진 파일만 다시 돌릴 수 있다(vitest 5 runner의 shuffle(group, sequence.seed), 2026-11-16 확인)
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestCase, TestOutcome, TestRun } from "../domain/audit";
import type { TestRunner } from "../ports";
import { fileFrom, runTool, tailOf } from "./tool";

export const VITEST_NOT_INSTALLED = "package.json이 vitest를 쓰는데 node_modules/.bin/vitest가 없어요: 먼저 저장소의 설치(npm ci 등)를 돌려요";

/** 저장소의 vitest(node_modules/.bin/vitest). 없는데 package.json이 vitest를 쓰면 bad(설치 전), 아니면 none */
export const vitestAt = (root: string): { kind: "ok"; bin: string } | { kind: "bad"; reason: string } | { kind: "none" } => {
  const bin = join(root, "node_modules", ".bin", "vitest");
  if (existsSync(bin)) return { kind: "ok", bin };
  let pkg = "";
  try { pkg = readFileSync(join(root, "package.json"), "utf8"); } catch { /* package.json 없음 */ }
  return /"vitest"\s*:|\bvitest\b/.test(pkg) ? { kind: "bad", reason: VITEST_NOT_INSTALLED } : { kind: "none" };
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const outcomeOf = (s: unknown): TestOutcome => (s === "passed" ? "passed" : s === "failed" ? "failed" : "skipped");

/** vitest JSON 보고서 → 결과. 파일이 통째로 깨져(가져오기 실패 등) 시험이 하나도 없으면 "(파일)" 시험 하나로 깨졌다고 남긴다(조용히 빼지 않는다) */
export function vitestRunOf(report: unknown, root: string): TestRun {
  if (!isObj(report) || !Array.isArray(report.testResults)) throw new Error("vitest 보고서에 testResults가 없어요");
  const fileOf = fileFrom(root);
  const tests: TestCase[] = [];
  for (const f of report.testResults) {
    if (!isObj(f) || typeof f.name !== "string" || !Array.isArray(f.assertionResults)) throw new Error("vitest 보고서의 파일에 name·assertionResults가 없어요");
    const file = fileOf(f.name);
    if (!f.assertionResults.length && f.status === "failed") { tests.push({ file, name: "(파일)", ms: 0, outcome: "failed" }); continue; }
    for (const a of f.assertionResults) {
      if (!isObj(a) || typeof a.title !== "string") throw new Error(`vitest 보고서의 시험에 title이 없어요(${file})`);
      const ancestors = Array.isArray(a.ancestorTitles) ? a.ancestorTitles.filter((x): x is string => typeof x === "string") : [];
      tests.push({ file, name: [...ancestors, a.title].join(" › "), ms: typeof a.duration === "number" ? a.duration : 0, outcome: outcomeOf(a.status) });
    }
  }
  return { tests };
}

export function vitestRunner(root: string, bin: string): TestRunner {
  return {
    name: "vitest",
    async run({ seed, files, serial }) {
      const dir = mkdtempSync(join(tmpdir(), "neuron-tests-"));
      const out = join(dir, "report.json");
      const args = ["run", ...(files ?? []), "--reporter=json", `--outputFile=${out}`, ...(seed === undefined ? [] : ["--sequence.shuffle", `--sequence.seed=${seed}`]), ...(serial ? ["--no-file-parallelism"] : [])];
      try {
        const { code, err } = await runTool(bin, args, root);
        // 시험이 깨져도 끝 코드는 1이다: 보고서가 있으면 읽고, 없을 때만 멈춘다
        if (!existsSync(out)) throw new Error(`vitest가 보고서를 내지 않았어요(끝 코드 ${code}): ${tailOf(err)}`);
        return vitestRunOf(JSON.parse(readFileSync(out, "utf8")), root);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
