/**
 * 부분 스키마와 칸 판정 하나(shapeProblems): 의도·메모리·허락 칸을 모두 같은 비교로 본다
 * @intent principle:code.one-implementation@1
 */
import { describe, expect, it } from "vitest";
import { INTENT_SCHEMA } from "../../intent/rows";
import { FOREIGN_INTENT_SCHEMA, PART_SCHEMAS, seedFields, shapeProblems } from "./source-schema";

const seen = (fs: readonly { name: string; type: string; required?: boolean; unique?: boolean; noDecrease?: boolean; options?: readonly string[] }[]) => fs.map((f) => ({ ...f, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease }));

describe("부분 스키마", () => {
  it("의도 칸: 필수 칸만 있으면 되고(관계·속성은 쓸 때 더한다), 관계 칸은 글 칸이어도 된다", () => {
    const ok = seen(INTENT_SCHEMA.filter((f) => f.required).map((f) => ({ name: f.name, type: f.type, required: true, unique: f.unique, noDecrease: f.noDecrease })));
    expect(shapeProblems(FOREIGN_INTENT_SCHEMA, ok)).toEqual([]);
    expect(shapeProblems(FOREIGN_INTENT_SCHEMA, [...ok, ...seen([{ name: "구체화하는 원칙", type: "text" }])])).toEqual([]);
    expect(shapeProblems(FOREIGN_INTENT_SCHEMA, [...ok, ...seen([{ name: "걸리는 개념", type: "number" }])]).map((p) => p.say)).toEqual(['칸 "걸리는 개념"은 relation여야 해요(지금 number)']);
    expect(shapeProblems(FOREIGN_INTENT_SCHEMA, seen([{ name: "id", type: "text", required: true }, { name: "판", type: "text", required: true }])).map((p) => p.say))
      .toEqual(['칸 "id"에 고유를 켜요', '칸 "종류"이 없어요(select, 필수)', '칸 "판"은 number여야 해요(지금 text)']);
  });

  it("빠진 칸·빠진 선택지만 더하라 하고(add), 종류가 다르거나 이름이 다른 선택지는 사람이 본다", () => {
    const want = PART_SCHEMAS.permissions;
    const at = (options: string[], names = ["규칙", "종류"]) => shapeProblems(want, seen(want.fields.filter((f) => names.includes(f.name) || !["규칙", "종류"].includes(f.name)).map((f) => (f.name === "종류" ? { ...f, options } : f))));
    expect(at(["허락"], ["종류"]).map((x) => x.add?.name)).toEqual(["규칙", "종류"]);
    const renamed = at(["허락", "막음", "묻기"]);
    expect(renamed.map((x) => x.add)).toEqual([undefined]);
    expect(renamed[0]!.say).toContain("명세와 달라요");
  });

  it("처음 만들 때는 있어야 할 칸과 seed(상태·옮긴 곳·규칙이 쓰는 관계)를 둔다", () => {
    const names = seedFields(PART_SCHEMAS.rules).map((f) => f.name);
    for (const n of ["id", "종류", "판", "상태", "옮긴 곳", "구체화하는 원칙", "생성시각"]) expect(names).toContain(n);
  });

  it("관계 칸은 대상 부분을 하나씩 정한다: 같은 부분이면 self, 다른 부분이면 그 부분, 원칙은 대상 없이", () => {
    const to = (part: keyof typeof PART_SCHEMAS, name: string) => PART_SCHEMAS[part].fields.find((f) => f.name === name)?.to;
    expect([to("spec", "걸리는 개념"), to("rules", "걸리는 개념"), to("guide", "기대는 규칙"), to("spec", "기대는 규칙")]).toEqual(["self", "spec", "spec", "self"]);
    expect([to("guide", "지키는 규칙"), to("context", "따르는 규칙"), to("context", "속한 맥락"), to("spec", "설명하는 맥락")]).toEqual(["self", "rules", "self", "context"]);
    expect([to("rules", "구체화하는 원칙"), to("rules", "모델 칸")]).toEqual([undefined, undefined]);
    // 다른 부분을 가리키는 칸은 처음 만들 때 두지 않는다(그 부분이 아직 없을 수 있다)
    expect(seedFields(PART_SCHEMAS.rules).map((f) => f.name)).not.toContain("걸리는 개념");
    expect(seedFields(PART_SCHEMAS.spec).map((f) => f.name)).toContain("걸리는 개념");
  });

  it("메모리의 확인·근거 칸은 나중에 생긴 칸이라, 없는 원천도 맞고 처음 만들 때는 둔다", () => {
    const base = seen(PART_SCHEMAS.memory.fields.filter((f) => !f.optional).map((f) => ({ name: f.name, type: f.type, options: f.options })));
    expect(shapeProblems(PART_SCHEMAS.memory, base)).toEqual([]);
    expect(seedFields(PART_SCHEMAS.memory).map((f) => f.name)).toEqual(expect.arrayContaining(["확인", "근거"]));
  });
});
