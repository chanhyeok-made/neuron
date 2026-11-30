/** 지시 글 재기의 판정: 구간, 묶음 모양, 전·뒤 보고서(갈림·돈 모름) */
import { describe, expect, it } from "vitest";
import { apart, type EvalRun, rateOf, renderReport, reportOf, spentOf, suiteProblems, wilson } from "./eval";

const run = (variant: string, scenario: string, ok: boolean, extra: Partial<EvalRun> = {}): EvalRun => ({ variant, scenario, run: 1, failures: ok ? [] : ["안 했어요"], infrastructure: null, usage: [{ inputTokens: 100, outputTokens: 10, costUsd: 0.001 }], transcript: { calls: [], reply: "", steps: 1, stop: "end" }, ...extra });

describe("wilson", () => {
  it("orca와 같은 값을 낸다(정수 %)", () => {
    expect(wilson(0, 0)).toEqual([0, 100]);
    expect(wilson(5, 5)).toEqual([57, 100]);
    expect(wilson(0, 5)).toEqual([0, 43]);
    expect(wilson(10, 20)).toEqual([30, 70]);
  });
});

describe("묶음 모양", () => {
  it("빠진 칸과 겹친 id를 모두 알린다", () => {
    expect(suiteProblems(null)).toEqual(["묶음 파일의 default export가 객체가 아니에요"]);
    const p = suiteProblems({ about: "x", build: () => ({}), scenarios: [{ id: "a", says: "s", check: () => [] }, { id: "a", says: "", check: 1 }], runs: 0 });
    expect(p).toEqual(["runs는 1 이상의 정수예요", "scenarios[1]: id a가 겹쳐요", "a: says(사람이 하는 말)가 없어요", "a: check가 함수가 아니에요"]);
    expect(suiteProblems({ about: "x", build: () => ({}), scenarios: [{ id: "a", says: "s", check: () => [] }] })).toEqual([]);
  });
});

describe("보고서", () => {
  it("인프라 실패는 채점에서 빼고 따로 센다", () => {
    expect(rateOf([run("전", "a", true), run("전", "a", false), run("전", "a", true, { infrastructure: "HTTP 500" })])).toEqual({ passed: 1, graded: 2, low: 9, high: 91, infrastructure: 1 });
  });
  it("돈은 모르는 부름이 있으면 0으로 메우지 않고 그 수를 낸다", () => {
    const s = spentOf([run("전", "a", true), run("전", "a", true, { usage: [{ inputTokens: 5, outputTokens: 1, costUsd: null }] })]);
    expect(s).toEqual({ calls: 2, inputTokens: 105, outputTokens: 11, costUsd: 0.001, costUnknown: 1 });
  });
  it("두 구간이 겹치지 않을 때만 갈림이다", () => {
    expect(apart({ passed: 10, graded: 10, low: 72, high: 100, infrastructure: 0 }, { passed: 0, graded: 10, low: 0, high: 28, infrastructure: 0 })).toBe(true);
    expect(apart({ passed: 3, graded: 3, low: 44, high: 100, infrastructure: 0 }, { passed: 0, graded: 3, low: 0, high: 56, infrastructure: 0 })).toBe(false);
    expect(apart({ passed: 0, graded: 0, low: 0, high: 100, infrastructure: 0 }, { passed: 0, graded: 0, low: 0, high: 100, infrastructure: 0 })).toBe(false);
  });
  it("시나리오마다 전·뒤를 나란히 놓고 쓴 양과 실패 까닭을 적는다", () => {
    const results = [
      ...Array.from({ length: 10 }, () => run("전", "a", true)),
      ...Array.from({ length: 10 }, () => run("뒤", "a", false)),
      run("전", "b", true), run("뒤", "b", true, { infrastructure: "HTTP 429" }),
    ];
    const r = reportOf("기억 남기기", "m", 10, ["전", "뒤"], ["a", "b"], results);
    expect(r.rows.map((x) => [x.scenario, x.apart])).toEqual([["a", true], ["b", false]]);
    expect(r.total.rates.map((x) => `${x.passed}/${x.graded}`)).toEqual(["11/11", "0/10"]);
    const text = renderReport(r);
    expect(text).toContain("갈림");
    expect(text).toContain("10/10 [72-100%]");
    expect(text).toContain("0/0 [0-100%] 인프라 1");
    expect(text).toContain("모두: 부름 22번, 토큰 들어감 2200 · 나옴 220, 돈 $0.0220");
    expect(text).toContain("- 뒤 a #1: 안 했어요");
    expect(text).toContain("인프라(채점하지 않음):\n- 뒤 b #1: HTTP 429");
  });
});
