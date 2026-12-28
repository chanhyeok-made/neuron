/** 세우기: 모듈마다 낸 것을 하나로, scope project 훅에 문 붙이기(도식 8e) @intent rule:neuron.session-project@1 */
import { describe, expect, it } from "vitest";
import { gateHooks, mergeSetups, type Hook } from "./setup";

const start: Hook = { by: "w", event: "session-start", run: ".dna/pack/pack-hook.sh session-start", scope: "project" };
const prompt: Hook = { by: "w", event: "user-prompt", run: ".dna/pack/pack-hook.sh prompt" };

describe("scope project 훅의 문", () => {
  it("문을 scope project 훅 앞에만 붙이고, 문이 없으면 그대로", () => {
    expect(gateHooks([start, prompt], ".dna/agent.mjs owned")).toEqual([{ ...start, run: ".dna/agent.mjs owned .dna/pack/pack-hook.sh session-start" }, prompt]);
    expect(gateHooks([start, prompt], undefined)).toEqual([start, prompt]);
  });
  it("세우기가 입구 모듈이 낸 문을 다른 모듈의 훅에 붙인다(작업 기록 모듈은 입구를 모른다)", () => {
    const s = mergeSetups([{ hooks: [start, prompt] }, { gate: ".dna/agent.mjs owned", hooks: [] }]);
    expect(s.hooks.map((h) => h.run)).toEqual([".dna/agent.mjs owned .dna/pack/pack-hook.sh session-start", ".dna/pack/pack-hook.sh prompt"]);
    expect(s.gate).toBe(".dna/agent.mjs owned");
    // 입구가 꺼진 저장소: 예전처럼 늘 돈다
    expect(mergeSetups([{ hooks: [start] }]).hooks).toEqual([start]);
  });
  it("문이 둘이면 짐작하지 않고 멈춘다", () => {
    expect(() => mergeSetups([{ gate: "a" }, { gate: "b" }])).toThrow("문은 하나여야 해요");
    expect(mergeSetups([{ gate: "a" }, { gate: "a" }]).gate).toBe("a");
  });
});
