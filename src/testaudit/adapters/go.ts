/**
 * go test 어댑터: `go test -json -count=1 [-shuffle=<씨앗>] ./...`를 돌려 사건 줄을 결과(TestRun)로 바꾼다. 파일 칸에는 꾸러미(Package)를 둔다(go test는 꾸러미 단위로 돌고 섞는다).
 * -shuffle=N은 꾸러미 안 시험 차례를 씨앗만으로 정해서, 깨진 꾸러미만 같은 씨앗으로 다시 돌릴 수 있다(go 1.17+). -count=1은 캐시된 결과(시간 0)를 막는다
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { TestCase, TestRun } from "../domain/audit";
import type { TestRunner } from "../ports";
import { runTool, tailOf } from "./tool";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** go.mod가 뿌리에 있으면 go test를 돌릴 수 있다 */
export const goModAt = (root: string) => existsSync(join(root, "go.mod"));

/**
 * go test -json 줄 → 결과. 시험은 잎만 센다: 하위 시험(t.Run)을 둔 시험은 통과면 빼고, 깨졌는데 깨진 하위가 없으면 그것 하나로 남긴다.
 * 시험 없이 깨진 꾸러미(빌드 실패 등)는 "(꾸러미)" 하나로 깨졌다고 남긴다(조용히 빼지 않는다). JSON이 아닌 줄은 go가 덧붙인 글이라 건너뛴다
 */
export function goTestRunOf(text: string): TestRun {
  const ends = new Map<string, { pkg: string; test: string; ms: number; action: string }>();
  const pkgFailed = new Set<string>();
  for (const raw of text.split("\n")) {
    if (!raw.startsWith("{")) continue;
    let e: unknown;
    try { e = JSON.parse(raw); } catch { continue; }
    if (!isObj(e) || typeof e.Action !== "string") continue;
    if (e.Action !== "pass" && e.Action !== "fail" && e.Action !== "skip") continue;
    if (typeof e.Package !== "string") continue;
    if (typeof e.Test !== "string") { if (e.Action === "fail") pkgFailed.add(e.Package); continue; }
    ends.set(`${e.Package}\u0000${e.Test}`, { pkg: e.Package, test: e.Test, ms: typeof e.Elapsed === "number" ? Math.round(e.Elapsed * 1000) : 0, action: e.Action });
  }
  const all = [...ends.values()];
  const childrenOf = (t: { pkg: string; test: string }) => all.filter((c) => c.pkg === t.pkg && c.test.startsWith(`${t.test}/`));
  const tests: TestCase[] = [];
  const pkgsWithTests = new Set<string>();
  for (const t of all) {
    pkgsWithTests.add(t.pkg);
    const kids = childrenOf(t);
    if (kids.length && (t.action !== "fail" || kids.some((k) => k.action === "fail"))) continue;
    tests.push({ file: t.pkg, name: t.test, ms: t.ms, outcome: t.action === "pass" ? "passed" : t.action === "fail" ? "failed" : "skipped" });
  }
  for (const p of [...pkgFailed].sort()) if (!pkgsWithTests.has(p)) tests.push({ file: p, name: "(꾸러미)", ms: 0, outcome: "failed" });
  return { tests };
}

export function goTestRunner(root: string): TestRunner {
  return {
    name: "go",
    async run({ seed, files, serial }) {
      const args = ["test", "-json", "-count=1", ...(seed === undefined ? [] : [`-shuffle=${seed}`]), ...(serial ? ["-p", "1", "-parallel", "1"] : []), ...(files ?? ["./..."])];
      const { code, out, err } = await runTool("go", args, root);
      const run = goTestRunOf(out);
      if (!run.tests.length && code !== 0) throw new Error(`go test가 시험 없이 끝났어요(끝 코드 ${code}): ${tailOf(err || out)}`);
      return run;
    },
  };
}
