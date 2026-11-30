/** 데이터로 받은 선언: JSON으로 그대로 옮겨지나, 받은 글이 선언 모양인가(원천 종류가 비밀 갈 곳을 보는 몫은 그 구현 시험 declared.<종류>.test.ts) @intent principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { declaredJsonOf, declaredJsonProblems, parseDeclared } from "./declared";
import { AGENT_ROOT_LINE, placedAgentScript } from "./agent-cli";

describe("데이터로 받은 선언", () => {
  it("옮기면 사라지거나 바뀌는 값은 자리마다 알리고, 빠진 칸(undefined)은 괜찮다", () => {
    expect(declaredJsonProblems({ project: { name: "a" }, x: undefined, n: [1, "b", null, true] })).toEqual([]);
    expect(declaredJsonProblems({ a: () => 1, b: /x/, c: [Number.NaN], d: new Date(0) })).toEqual(["선언.a: JSON으로 옮길 수 없는 값이에요(function)", "선언.b: 그냥 객체가 아니에요(RegExp)", "선언.c[0]: 유한한 수가 아니에요(NaN)", "선언.d: 그냥 객체가 아니에요(Date)"]);
    expect(declaredJsonOf({ project: { name: "a" } })).toEqual({ ok: true, text: '{"project":{"name":"a"}}' });
    expect(declaredJsonOf({ f: () => 1 }).ok).toBe(false);
  });
  it("받은 글은 JSON 객체이고 project.name이 있어야 한다", () => {
    expect(parseDeclared('{"project":{"name":"a"}}')).toEqual({ ok: true, config: { project: { name: "a" } } });
    expect(parseDeclared("x").ok).toBe(false);
    expect(parseDeclared("[]")).toEqual({ ok: false, error: "선언은 객체(또는 선언 없는 자리의 null)여야 해요" });
    expect(parseDeclared("null")).toEqual({ ok: true, config: null });
    expect(parseDeclared("{}")).toEqual({ ok: false, error: "project.name이 없어요" });
  });
  it("일터 밖에서 돌릴 입구 글은 루트 줄 하나만 자리 경로로 바꾸고, 줄이 없으면 멈춘다", () => {
    expect(placedAgentScript(`a\n${AGENT_ROOT_LINE}\nb`, "/w/r")).toBe('a\nconst root = "/w/r";\nb');
    expect(() => placedAgentScript("a", "/w")).toThrow("루트 줄");
  });
});
