/**
 * 세션이 묻는 neuron 제안함을 ikie 원천 길(IKIE_WIRE)로 본다: 열린 행을 칸 값으로 찾는 부름. 원천 종류와 상관없는 몫은 session.test.ts
 * @intent rule:neuron.checks-guard@1
 */
import { describe, expect, it } from "vitest";
import { proposalsAsk } from "./session";
import { IKIE_WIRE } from "../../source/adapters/ikie-wire";

describe("세션이 묻는 dna 제안함", () => {
  it("열린 행을 칸 값으로 찾는다. 제안함 자리가 빈 집은 멈춘다", () => {
    const part = proposalsAsk(undefined, { proposals: "box" });
    expect(part).toEqual({ ref: "box", part: true, open: { 상태: "열림" } });
    expect(IKIE_WIRE.rowsCall(part.ref, part.open!).path).toBe("/api/v1/docs/box/rows?where=" + encodeURIComponent('{"상태":"열림"}'));
    expect(() => proposalsAsk(undefined, { proposals: "" })).toThrow(/제안함 자리/);
  });
});
