/** 지시 글 재기 돌리기: 가짜 모델로 주고받기·가짜 도구 받아 적기·채점·인프라 가두기를 본다(돈 없이) */
import { describe, expect, it } from "vitest";
import { type EvalSuite, renderReport } from "../domain/eval";
import type { EvalModel, ModelTurn } from "../ports";
import { runEval } from "./run";

const usage = { inputTokens: 10, outputTokens: 2, costUsd: 0.0001 };
/** 지시 글에 "남겨요"가 있으면 note를 한 번 부르고 끝내는 가짜 모델 */
const model = (opts: { throwOn?: string } = {}): EvalModel => ({
  name: "fake",
  async turn({ system, messages, tools }): Promise<ModelTurn> {
    const first = messages[0]!;
    if (first.role === "user" && opts.throwOn && first.text.includes(opts.throwOn)) throw new Error("HTTP 500");
    if (messages.at(-1)!.role === "tool") return { text: "했어요", calls: [], usage };
    if (system.includes("남겨요") && first.role === "user" && first.text.includes("남겨") && tools.some((t) => t.name === "note")) return { text: "", calls: [{ id: "c1", tool: "note", input: { text: first.role === "user" ? first.text : "" } }], usage };
    return { text: "알겠어요", calls: [], usage };
  },
});
const suite: EvalSuite = {
  about: "남기기",
  build: (text) => ({ system: text, tools: [{ name: "note", description: "남긴다", input: { type: "object", properties: { text: { type: "string" } } }, answer: (input, before) => `남겼어요 ${String(input.text)} (앞 ${before.length})` }] }),
  scenarios: [
    { id: "keep", says: "이것을 남겨 줘요", check: (t) => (t.calls.some((c) => c.tool === "note") ? [] : ["note를 부르지 않았어요"]) },
    { id: "skip", says: "그냥 말이에요", check: (t) => (t.calls.length ? ["부르지 않아야 해요"] : []) },
  ],
};

describe("runEval", () => {
  it("판마다 시나리오마다 여러 번 돌려 전·뒤를 나란히 채점한다", async () => {
    const r = await runEval(model(), suite, [{ label: "전", text: "필요하면 남겨요" }, { label: "뒤", text: "짧게" }], { runs: 3 });
    expect(r.rows.map((x) => [x.scenario, x.rates.map((y) => `${y.passed}/${y.graded}`)])).toEqual([["keep", ["3/3", "0/3"]], ["skip", ["3/3", "3/3"]]]);
    const keep = r.results.find((x) => x.variant === "전" && x.scenario === "keep")!;
    expect(keep.transcript).toEqual({ calls: [{ tool: "note", input: { text: "이것을 남겨 줘요" } }], reply: "했어요", steps: 2, stop: "end" });
    expect(r.spent.all.calls).toBe(3 * 2 + 3 + 6);
    expect(r.spent.all.costUsd).toBeCloseTo(15 * 0.0001);
  });
  it("모델이 깨진 번은 인프라로 두고 나머지를 이어 간다", async () => {
    const r = await runEval(model({ throwOn: "그냥" }), suite, [{ label: "전", text: "필요하면 남겨요" }], { runs: 2 });
    expect(r.rows.map((x) => [x.scenario, x.rates[0]!.graded, x.rates[0]!.infrastructure])).toEqual([["keep", 2, 0], ["skip", 0, 2]]);
    expect(r.results.find((x) => x.scenario === "skip")!.infrastructure).toBe("모델 부르기 1번째: HTTP 500");
  });
  it("쓴 돈이 상한에 닿으면 새 번을 시작하지 않고, 두 판이 고르게 돈 채 돌리지 않은 수를 보고한다", async () => {
    // 번 하나에 $0.0001. 두 판 × 시나리오 하나 × 10번 가운데 네 번에서 멈춘다
    const r = await runEval(model(), suite, [{ label: "전", text: "짧게" }, { label: "뒤", text: "길게" }], { runs: 10, only: ["skip"], concurrency: 1, maxUsd: 0.0004 });
    expect(r.rows[0]!.rates.map((x) => x.graded)).toEqual([2, 2]);
    expect(r.capped).toEqual({ maxUsd: 0.0004, unrun: 16 });
    expect(renderReport(r)).toContain("돈 상한 $0.0004에 닿아 16번을 돌리지 않았어요");
  });
  it("걸음 상한에 닿으면 step_limit으로 끝내고 채점한다", async () => {
    const loop: EvalModel = { name: "loop", turn: async () => ({ text: "", calls: [{ id: "x", tool: "nope", input: {} }], usage }) };
    const r = await runEval(loop, { ...suite, scenarios: [{ ...suite.scenarios[1]!, maxSteps: 2 }] }, [{ label: "전", text: "" }], { runs: 1 });
    expect(r.results[0]!.transcript).toEqual({ calls: [{ tool: "nope", input: {} }, { tool: "nope", input: {} }], reply: "", steps: 2, stop: "step_limit" });
    expect(r.results[0]!.failures).toEqual(["부르지 않아야 해요"]);
  });
  it("build 모양이 틀렸거나 없는 시나리오를 고르면 돈을 쓰기 전에 멈춘다", async () => {
    let called = 0;
    const counting: EvalModel = { name: "c", turn: async () => { called++; return { text: "", calls: [], usage }; } };
    await expect(runEval(counting, { ...suite, build: () => ({ system: "", tools: [{ name: "a b", description: "", input: {}, answer: () => "" }] }) }, [{ label: "전", text: "" }], { runs: 1 })).rejects.toThrow("전 판의 build: tools[0]: name은 영문·숫자·_-로 64자까지예요");
    await expect(runEval(counting, suite, [{ label: "전", text: "" }], { runs: 1, only: ["없음"] })).rejects.toThrow("묶음에 없는 시나리오예요: 없음");
    expect(called).toBe(0);
  });
});
