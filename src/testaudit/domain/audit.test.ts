/**
 * 시험 정리의 판정: 기준마다 통과·실패가 딱 갈리는 것만 센다(느림은 목록, 섞어서 깨짐은 같은 씨앗으로 다시 깨져야 홀로 못 섬, 덮는데 못 잡음은 시험별 덮기 보고서로만)
 * @intent principle:code.decisive-checks@1 principle:meta.measure@3
 */
import { describe, expect, it } from "vitest";
import { auditOf, busyOf, filesToRecheck, slowFilesOf, mutationFactsOf, mutationSummaryOf, renderAudit, type MachineLoad, type TestCase, type TestRun } from "./audit";

const t = (file: string, name: string, outcome: TestCase["outcome"] = "passed", ms = 10): TestCase => ({ file, name, ms, outcome });
const run = (...tests: TestCase[]): TestRun => ({ tests });

describe("섞어서 깨진 시험 가르기", () => {
  const base = run(t("a.test.ts", "하나"), t("a.test.ts", "둘"), t("b.test.ts", "셋"), t("c.test.ts", "늘 깨짐", "failed"));
  it("다시 돌릴 파일은 보통 차례에서 통과했는데 섞어서 깨진 시험의 파일만이다(원래 깨진 시험의 파일은 빼고)", () => {
    expect(filesToRecheck(base, run(t("a.test.ts", "둘", "failed"), t("a.test.ts", "하나", "failed"), t("c.test.ts", "늘 깨짐", "failed")))).toEqual(["a.test.ts"]);
  });
  it("같은 씨앗으로 다시 깨지면 홀로 못 서고, 다시 통과하면 흔들린 것이다. 한 씨앗에서라도 다시 깨지면 흔들림에서 뺀다", () => {
    const r = auditOf("fake", base, [
      { seed: 1, run: run(t("a.test.ts", "하나", "failed"), t("b.test.ts", "셋", "failed")), again: run(t("a.test.ts", "하나", "failed"), t("b.test.ts", "셋")) },
      { seed: 2, run: run(t("a.test.ts", "하나", "failed")), again: run(t("a.test.ts", "하나")) },
    ], { overMs: 1_000 });
    expect(r.shuffle).toEqual({
      seeds: [1, 2],
      skipped: null,
      orderDependent: [{ file: "a.test.ts", name: "하나", seeds: [1] }],
      flaky: [{ file: "b.test.ts", name: "셋", seeds: [1] }],
      failingAnyway: [{ file: "c.test.ts", name: "늘 깨짐" }],
    });
  });
});

describe("느린 시험", () => {
  it("기준을 넘는 것만 느린 순으로 세고, 건너뛴 시험은 시간 합에 넣지 않는다", () => {
    const r = auditOf("fake", run(t("a", "빠름", "passed", 100), t("a", "느림", "passed", 1_500), t("b", "더 느림", "failed", 3_000), t("b", "건너뜀", "skipped", 9_000)), [], { overMs: 1_000 });
    expect([r.tests, r.totalMs, r.slow.count, r.slow.ms, r.slow.list.map((x) => x.name), r.slow.share.toFixed(2)]).toEqual([3, 4_600, 2, 4_500, ["더 느림", "느림"], "0.98"]);
  });
});

/** mutation-testing-report-schema 꼴(시험별 덮기) */
const report = (mutants: unknown[], tests = [{ id: "1", name: "잡는 시험" }, { id: "2", name: "덮기만 하는 시험" }, { id: "3", name: "안 덮는 시험" }]) => ({ files: { "src/x.ts": { mutants } }, testFiles: { "src/x.test.ts": { tests } } });

describe("돌연변이 보고서", () => {
  it("덮는데 하나도 못 죽인 시험만 센다. 덮지 않은 시험은 측정 밖이라 판정하지 않는다", () => {
    const read = mutationFactsOf(report([
      { status: "Killed", coveredBy: ["1", "2"], killedBy: ["1"] },
      { status: "Survived", coveredBy: ["1", "2"] },
      { status: "Timeout", coveredBy: ["2"] },
      { status: "NoCoverage" },
    ]));
    if (read.kind !== "ok") throw new Error(read.reason);
    expect(mutationSummaryOf(read.facts)).toEqual({
      status: { Killed: 1, Survived: 1, Timeout: 1, NoCoverage: 1 },
      coveredScore: 2 / 3,
      tests: 3,
      coversNoKill: [{ file: "src/x.test.ts", name: "덮기만 하는 시험", covers: 3 }],
      unmeasured: 1,
    });
  });
  it("모양이 다르거나 시험별 덮기가 아니면 0으로 세지 않고 까닭을 낸다", () => {
    const reasons = [null, { files: {} }, { files: { a: {} }, testFiles: {} }, report([{ status: "Killed" }]), report([{ status: "Killed", coveredBy: [1] }])].map((x) => mutationFactsOf(x));
    expect(reasons.map((x) => x.kind)).toEqual(["bad", "bad", "bad", "bad", "bad"]);
    expect(reasons.map((x) => (x.kind === "bad" ? x.reason : "")).filter((r) => r.includes("perTest")).length).toBe(2);
  });
});

describe("글", () => {
  it("기준마다 센 수와 고칠 길을 싣고, 느린 목록은 top개까지(--all이면 다)", () => {
    const r = auditOf("vitest", run(t("a", "느림1", "passed", 2_000), t("a", "느림2", "passed", 1_500), t("b", "하나")), [{ seed: 3, run: run(t("b", "하나", "failed")), again: run(t("b", "하나", "failed")) }], { overMs: 1_000 });
    const short = renderAudit(r, { top: 1, all: false }), all = renderAudit(r, { top: 1, all: true });
    expect([short.includes("느림1"), short.includes("느림2"), short.includes("1개 더(--all)"), all.includes("느림2"), short.includes("홀로 못 서는 시험(씨앗 3로 섞으면 깨지고, 같은 씨앗으로 다시 돌려도 깨짐): 1개"), short.includes("같은 씨앗으로 그 파일만 다시 돌려 봐요(vitest)"), short.includes("재지 않았어요")]).toEqual([true, false, true, true, true, true, true]);
  });
  it("섞지 못한 도구·--seeds none은 홀로 못 서는 시험을 0개라 하지 않고 재지 않았다고 쓴다", () => {
    const skipped = auditOf("node", run(t("a", "하나")), [], { overMs: 1_000, shuffleSkipped: "node:test에는 씨앗으로 차례를 섞는 길이 없어요" });
    const none = auditOf("vitest", run(t("a", "하나")), [], { overMs: 1_000 });
    expect([skipped.shuffle.skipped, renderAudit(skipped, { top: 5, all: false }).includes("홀로 못 서는 시험: 재지 않았어요(node:test에는"), renderAudit(none, { top: 5, all: false }).includes("홀로 못 서는 시험: 재지 않았어요(--seeds none)")]).toEqual(["node:test에는 씨앗으로 차례를 섞는 길이 없어요", true, true]);
  });
  it("부하가 CPU 수를 넘었으면 시간을 다시 재라고 쓰고, 넘지 않았거나 못 쟀으면 쓰지 않는다", () => {
    const at = (machine: MachineLoad | null) => renderAudit(auditOf("vitest", run(t("a", "하나")), [], { overMs: 1_000, machine }), { top: 5, all: false });
    const busy = at({ cpus: 8, load1Max: 224 }), calm = at({ cpus: 8, load1Max: 8 }), unknown = at({ cpus: 8, load1Max: null }), none = at(null);
    expect([busy.includes("머신 부하 최고 224.0, CPU 8개"), busy.includes("머신이 바빴어요"), calm.includes("머신이 바빴어요"), unknown.includes("머신 부하 최고 못 잼"), unknown.includes("머신이 바빴어요"), none.includes("머신 부하")]).toEqual([true, true, false, true, false, false]);
    expect([busyOf({ cpus: 8, load1Max: 8.01 }), busyOf({ cpus: 8, load1Max: 8 }), busyOf(null)]).toEqual([true, false, false]);
  });
});

describe("느린 시험 다시 재기", () => {
  const base = run(t("a", "바빠서 느림", "passed", 1_800), t("a", "정말 느림", "passed", 3_000), t("b", "다시 잴 때 깨짐", "passed", 2_000), t("c", "빠름"), t("d", "건너뜀", "skipped", 5_000));
  it("다시 잴 파일은 기준을 넘은 시험(건너뛴 것 빼고)이 든 파일이다", () => {
    expect(slowFilesOf(base, 1_000)).toEqual(["a", "b"]);
  });
  it("둘 중 작은 값도 넘어야 느리고, 다시 잴 때 깨진 시험은 보통 차례 값을 둔다. 뺀 수를 세고 글에 쓴다", () => {
    const again = run(t("a", "바빠서 느림", "passed", 400), t("a", "정말 느림", "passed", 2_500), t("b", "다시 잴 때 깨짐", "failed", 60_000));
    const r = auditOf("vitest", base, [], { overMs: 1_000, slowAgain: again });
    expect([r.slow.list, r.slow.count, r.slow.ms, r.slow.recheck]).toEqual([[{ file: "a", name: "정말 느림", ms: 2_500 }, { file: "b", name: "다시 잴 때 깨짐", ms: 2_000 }], 2, 4_500, { files: 2, dropped: 1 }]);
    expect(renderAudit(r, { top: 5, all: false })).toContain("느린 시험이 든 파일 2개를 하나씩 차례로 다시 쟀어요: 1개는 다시 재니 기준 아래라 뺐어요");
  });
  it("다시 재지 않았으면 보통 차례 값 그대로이고 recheck는 null", () => {
    const r = auditOf("vitest", base, [], { overMs: 1_000 });
    expect([r.slow.count, r.slow.recheck, renderAudit(r, { top: 5, all: false }).includes("다시 쟀어요")]).toEqual([3, null, false]);
  });
});
