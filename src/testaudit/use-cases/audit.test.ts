/**
 * 시험 정리의 차례: 돌연변이 보고서 먼저, 보통 차례 한 번, 씨앗마다 섞고 깨진 파일만 같은 씨앗으로 다시
 * @intent principle:code.decisive-checks@1
 */
import { describe, expect, it } from "vitest";
import type { TestCase, TestRun } from "../domain/audit";
import type { MutationSource, TestRunner } from "../ports";
import { auditTests } from "./audit";

/** a.test.ts의 "기댐"은 씨앗 1로 섞으면 늘 깨지고, b.test.ts의 "흔들림"은 씨앗 1의 첫 섞기에서만 깨진다 */
const fakeRunner = () => {
  const calls: { seed?: number; files?: readonly string[] }[] = [];
  const runner: TestRunner = {
    name: "fake",
    async run(opts) {
      calls.push(opts);
      const firstShuffle = calls.filter((c) => c.seed === 1).length === 1;
      const all: TestCase[] = [
        { file: "a.test.ts", name: "기댐", ms: 5, outcome: opts.seed === 1 ? "failed" : "passed" },
        { file: "b.test.ts", name: "흔들림", ms: 5, outcome: opts.seed === 1 && firstShuffle ? "failed" : "passed" },
      ];
      const r: TestRun = { tests: opts.files ? all.filter((t) => opts.files!.includes(t.file)) : all };
      return r;
    },
  };
  return { runner, calls };
};

describe("auditTests", () => {
  it("깨진 파일만 같은 씨앗으로 다시 돌려 홀로 못 서는 시험과 흔들린 시험을 가르고, 깨진 것이 없는 씨앗은 다시 돌리지 않는다", async () => {
    const { runner, calls } = fakeRunner();
    const r = await auditTests(runner, { overMs: 1_000, seeds: [1, 2] });
    expect(calls).toEqual([{}, { seed: 1 }, { seed: 1, files: ["a.test.ts", "b.test.ts"] }, { seed: 2 }]);
    expect([r.shuffle.orderDependent.map((t) => t.name), r.shuffle.flaky.map((t) => t.name)]).toEqual([["기댐"], ["흔들림"]]);
  });
  it("섞지 못하는 도구면 씨앗을 주지 않고 보통 차례만 돌려 까닭을 보고서에 남긴다", async () => {
    const { runner, calls } = fakeRunner();
    const said: string[] = [];
    const r = await auditTests({ ...runner, cannotShuffle: "섞는 길이 없어요" }, { overMs: 1_000, seeds: [1, 2], say: (l) => said.push(l) });
    expect([calls, r.shuffle.seeds, r.shuffle.skipped, said.some((l) => l.includes("섞는 길이 없어요"))]).toEqual([[{}], [], "섞는 길이 없어요", true]);
  });
  it("돌릴 때마다 끝에 부하를 재 가장 큰 값을 남기고, 못 잰 부하(null)는 빼며, 다 못 재면 null", async () => {
    const { runner } = fakeRunner();
    const loads = [2, 9.5, null, 3];
    const r = await auditTests(runner, { overMs: 1_000, seeds: [1, 2], machine: { cpus: 8, load1: () => loads.shift() ?? null } });
    const none = await auditTests(fakeRunner().runner, { overMs: 1_000, seeds: [], machine: { cpus: 8, load1: () => null } });
    const unmeasured = await auditTests(fakeRunner().runner, { overMs: 1_000, seeds: [] });
    expect([r.machine, none.machine, unmeasured.machine]).toEqual([{ cpus: 8, load1Max: 9.5 }, { cpus: 8, load1Max: null }, null]);
  });
  it("느린 시험이 든 파일만 보통 차례 바로 뒤에 하나씩 차례로 다시 재고, --no-recheck(recheckSlow false)면 다시 재지 않는다", async () => {
    const calls: { seed?: number; files?: readonly string[]; serial?: boolean }[] = [];
    const runner: TestRunner = {
      name: "fake",
      async run(opts) {
        calls.push(opts);
        const busy = !opts.serial;
        const all: TestCase[] = [{ file: "s.test.ts", name: "느림", ms: busy ? 3_000 : 200, outcome: "passed" }, { file: "q.test.ts", name: "빠름", ms: 5, outcome: "passed" }];
        return { tests: all.filter((t) => !opts.files || opts.files.includes(t.file)) };
      },
    };
    const r = await auditTests(runner, { overMs: 1_000, seeds: [1] });
    expect([calls, r.slow.count, r.slow.recheck]).toEqual([[{}, { files: ["s.test.ts"], serial: true }, { seed: 1 }], 0, { files: 1, dropped: 1 }]);
    calls.length = 0;
    const off = await auditTests(runner, { overMs: 1_000, seeds: [], recheckSlow: false });
    expect([calls, off.slow.count, off.slow.recheck]).toEqual([[{}], 1, null]);
  });
  it("돌연변이 보고서가 틀렸으면 시험을 돌리기 전에 멈춘다", async () => {
    const { runner, calls } = fakeRunner();
    const bad: MutationSource = { read: async () => { throw new Error("perTest가 아니에요"); } };
    await expect(auditTests(runner, { overMs: 1_000, seeds: [1], mutation: bad })).rejects.toThrow("perTest");
    expect(calls).toEqual([]);
  });
});
