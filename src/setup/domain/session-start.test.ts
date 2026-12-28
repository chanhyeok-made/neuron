import { describe, expect, it } from "vitest";
import { callTrailSay, memoryCopyName, memoryCopyOf, passingFailure } from "./session-start";

describe("시작 훅 메모리 사본(순수)", () => {
  it("잠깐 답하지 않은 실패만 사본으로 돌아간다: 끊김·시간 넘김·기한·408·429·5xx", () => {
    for (const e of ["연결 안 됨: The operation was aborted due to timeout", "기한이 다 돼 묻지 않았어요", "HTTP 408", "HTTP 429", "HTTP 503", "HTTP 500: down"]) expect([e, passingFailure(e)]).toEqual([e, true]);
    // 키·권한·없는 문서·모양이 다른 답은 사본으로 덮지 않는다(rule:neuron.key-no-fallback)
    for (const e of ["HTTP 401", "HTTP 403", "HTTP 404", "HTTP 400", "모양이 달라요", "키가 없어요", "HTTP 5000", "HTTP 403: 읽기만 허락한 확인표예요"]) expect([e, passingFailure(e)]).toEqual([e, false]);
  });
  it("부름들을 한 줄로: 무엇·초(소수 한 자리)·실패 까닭(60자까지)", () => {
    expect(callTrailSay([{ what: "문서", ms: 412 }, { what: "행 1쪽", ms: 2_060 }, { what: "행 2쪽", ms: 7_480, error: "연결 안 됨: " + "가".repeat(80) }]))
      .toBe(`문서 0.4초 · 행 1쪽 2.1초 · 행 2쪽 7.5초(${("연결 안 됨: " + "가".repeat(80)).slice(0, 60)}…)`);
    expect(callTrailSay([])).toBe("");
    expect(callTrailSay([{ what: "문서", ms: -5 }])).toBe("문서 0.0초");
  });
  it("사본 글은 받은 메모리의 두 꼴만 받고, 다르면 없는 것과 같다", () => {
    const db = { db: true, intro: "소개", rows: [] };
    expect(memoryCopyOf(JSON.stringify({ at: 5, value: db }))).toEqual({ at: 5, value: db });
    expect(memoryCopyOf(JSON.stringify({ at: 5, value: { doc: true, body: "- 사실" } }))?.value.body).toBe("- 사실");
    for (const t of ["", "{", "null", "[]", JSON.stringify({ value: db }), JSON.stringify({ at: "5", value: db }), JSON.stringify({ at: 5, value: [] }), JSON.stringify({ at: 5, value: { db: true, intro: "소개" } }), JSON.stringify({ at: 5, value: { doc: true } }), JSON.stringify({ at: 5, value: { error: "x" } })])
      expect([t, memoryCopyOf(t)]).toEqual([t, null]);
  });
  it("사본 이름은 문서마다 하나이고 자리 안 다른 사본과 섞이지 않는다", () => {
    expect(memoryCopyName("a/b")).toBe("session.memory.a%2Fb.json");
  });
});
