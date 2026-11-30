/**
 * 세션이 묻는 dna 제안함을 ikie 원천 길(IKIE_WIRE)로 본다: ikie 종류 줄의 옛 집(캘린더 안)과 부분 집의 행 찾기. 원천 종류와 상관없는 몫은 session.test.ts
 * @intent rule:dna.checks-guard@1
 */
import { describe, expect, it } from "vitest";
import { proposalsAsk } from "./session";
import { IKIE_WIRE } from "../../source/adapters/ikie-wire";
import { DNA_INBOX } from "../../contracts/org";

describe("세션이 묻는 dna 제안함", () => {
  it("swdid 집(캘린더 있음)은 옛 길 그대로 캘린더 안을 묻고, 부분 집은 열린 행을 칸 값으로 찾는다", () => {
    const old = proposalsAsk("ikie");
    expect(old).toEqual({ ref: DNA_INBOX, part: false, open: null });
    expect(IKIE_WIRE.proposalsCall(old.ref).path).toBe(`/api/v1/items/${DNA_INBOX}/inside`);
    const part = proposalsAsk(undefined, { proposals: "box" });
    expect(part).toEqual({ ref: "box", part: true, open: { 상태: "열림" } });
    expect(IKIE_WIRE.rowsCall(part.ref, part.open!).path).toBe("/api/v1/docs/box/rows?where=" + encodeURIComponent('{"상태":"열림"}'));
    expect(() => proposalsAsk(undefined, { proposals: "" })).toThrow(/제안함 자리/);
  });
});
