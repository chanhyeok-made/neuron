/** 원천 데이터베이스의 내용 품질(quality.ts) */
import { describe, expect, it } from "vitest";
import { qualityFindings, type QualityRow } from "./quality";

const row = (id: string, body = "짧은 글.", extra: Record<string, unknown> = {}): QualityRow => ({ title: id, body, values: { id, 종류: "규칙", 판: 1, ...extra } });

describe("원천 내용 품질", () => {
  it("안 씀인데 옮긴 곳이 없는 행을 알린다(옮긴 곳이 있으면 조용하다)", () => {
    const out = qualityFindings([{ topic: "rules", rows: [row("rule:r.x"), row("rule:r.old", "글.", { 상태: "안 씀" }), row("rule:r.moved", "글.", { 상태: "안 씀", "옮긴 곳": "`rule:r.x`" })] }]);
    expect(out).toEqual([expect.stringContaining("rule:r.old: 안 씀인데 옮긴 곳이 없어요")]);
  });
  it("깊이는 층 → 행 → 아래 행까지(길이·빈 칸·같은 층 여럿은 보지 않는다)", () => {
    const ctx = (id: string, body = "글.", parent?: string): QualityRow => ({ title: id, body, values: { id, 종류: "맥락", 판: 1, ...(parent ? { "속한 맥락": [{ values: { id: parent } }] } : {}) } });
    expect(qualityFindings([{ topic: "context", rows: [ctx("context:a", "가".repeat(3000)), ctx("context:a.b", "글.", "context:a")] }, { topic: "more", rows: [] }])).toEqual([]);
    const out = qualityFindings([{ topic: "context", rows: [ctx("context:a"), ctx("context:a.b", "글.", "context:a"), ctx("context:a.b.c", "글.", "context:a.b")] }]);
    expect(out).toEqual([expect.stringContaining("context:a.b.c: context:a.b의 아래 마디인데")]);
  });
});
