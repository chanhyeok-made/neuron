import { describe, expect, it } from "vitest";
import { unreadable } from "./facts";

describe("원천 읽기의 문(unreadable)", () => {
  it("키 없음·키 막힘·모르는 까닭은 실패, 네트워크와 꾸러미 사본이 대신하는 문서는 견딘다", () => {
    const f = {
      docErrors: { a: "원천 키(K)가 없어요", b: "HTTP 401", c: "HTTP 404", d: "HTTP 503", e: "HTTP 404" },
      docCauses: { a: "missing", b: "auth", d: "network" } as const,
      spare: ["e"],
    };
    expect(unreadable(f)).toEqual(["원천 a: 원천 키(K)가 없어요", "원천 b: HTTP 401", "원천 c: HTTP 404"]);
    expect(unreadable({ docErrors: {} })).toEqual([]);
  });
});
