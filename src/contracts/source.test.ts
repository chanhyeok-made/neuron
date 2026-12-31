import { describe, expect, it } from "vitest";
import { gather } from "./layer";
import { shapeProblems, type PartSchema } from "./source";

const schema: PartSchema = { part: "permissions", rows: "row", fields: [{ name: "종류", type: "select", required: true, options: ["bug", "wish"] }, { name: "링크", type: "url" }, { name: "묶는 것", type: "relation", optional: true, to: "self" }] };

describe("shapeProblems: 읽은 칸 × 스키마", () => {
  it("맞으면 없다(쓰지 않는 칸은 없어도 된다)", () => {
    expect(shapeProblems(schema, [{ name: "종류", type: "select", required: true, options: ["bug", "wish", "other"] }, { name: "링크", type: "url" }])).toEqual([]);
  });
  it("빠진 칸은 더할 칸과 함께, 종류·필수·선택지가 다르면 알린다", () => {
    const got = shapeProblems(schema, [{ name: "종류", type: "select", options: ["bug"] }]);
    expect(got.map((p) => p.say)).toEqual(["칸 \"종류\"에 필수를 켜요", "칸 \"종류\"에 선택지 wish가 없어요", "칸 \"링크\"이 없어요(url)"]);
    expect(got[2]!.add?.name).toBe("링크");
    expect(shapeProblems(schema, [{ name: "종류", type: "text", required: true }, { name: "링크", type: "url" }]).map((p) => p.say)).toEqual(["칸 \"종류\"은 select여야 해요(지금 text)"]);
  });
});

describe("gather: 층들의 지적 모으기", () => {
  it("무게 순으로 모으고 error가 있으면 막는다", () => {
    const r = gather([[{ layer: "a", level: "note", say: "n" }], [{ layer: "b", level: "error", rule: "rule:a.b", say: "e" }, { layer: "b", level: "warn", say: "w" }]]);
    expect(r.findings.map((f) => f.say)).toEqual(["e", "w", "n"]);
    expect(r.blocks).toBe(true);
    expect(gather([[{ layer: "a", level: "warn", say: "w" }]]).blocks).toBe(false);
  });
});
