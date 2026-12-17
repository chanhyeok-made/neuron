/** 입구 스크립트가 넘긴 따라 쓰기 파일은 들어오는 경계에서 한 번 모양을 본다 @intent principle:code.checked-at-boundary@1 */
import { describe, expect, it } from "vitest";
import { mirrorLaterOf } from "./mirror-later";

describe("따라 쓰기 파일", () => {
  it("맞는 줄은 그대로, JSON 아님·목록 아님·모양 틀린 줄은 까닭으로", () => {
    const ok = [{ call: { op: "append", row: "r", text: "t" }, id: "r", reread: true }, { call: { op: "addFields", ref: "d" }, id: null, reread: true }];
    expect(mirrorLaterOf(JSON.stringify(ok))).toEqual(ok);
    expect(mirrorLaterOf("{")).toEqual({ error: "따라 쓰기 파일이 JSON이 아니에요" });
    expect(mirrorLaterOf("{}")).toEqual({ error: "따라 쓰기 파일은 목록이어야 해요" });
    expect(mirrorLaterOf(JSON.stringify([ok[0], { call: { op: "set" }, id: 3, reread: true }]))).toEqual({ error: "따라 쓰기 2째 줄의 모양이 틀렸어요({ call: { op }, id, reread })" });
  });
});
