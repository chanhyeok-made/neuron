/** @intent principle:code.same-check@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { VOCAB_FIELDS } from "../../contracts/vocab";
import { conditionChecked, expandedTags, tagsChecked, vocabOf, vocabText } from "./vocab";

const row = (id: string, title: string, axis: string, parent?: string, same?: string) => ({ id, title, values: { [VOCAB_FIELDS.axis]: axis, ...(parent ? { [VOCAB_FIELDS.parent]: [parent] } : {}), ...(same ? { [VOCAB_FIELDS.same]: same } : {}) } });
const rows = [row("a", "apple", "영역"), row("b", "ios", "영역", "a"), row("c", "성능", "관심", undefined, "느림"), row("d", "렌더링", "관심", "c")];

describe("분류 표", () => {
  it("태그를 표의 이름으로 바로잡고(같은 말 → 이름), 표에 없으면 가까운 낱말을 붙여 실패한다", () => {
    const { vocab, problems } = vocabOf(rows);
    expect(problems).toEqual([]);
    expect(tagsChecked(vocab, ["IOS", "느림", "성능"])).toEqual({ ok: true, tags: ["ios", "성능"] });
    expect(tagsChecked(vocab, ["ios", "렌더"])).toEqual({ ok: false, unknown: [{ tag: "렌더", near: "렌더링" }] });
    expect(tagsChecked(vocab, ["결제"])).toEqual({ ok: false, unknown: [{ tag: "결제" }] });
  });
  it("펼치기는 위 낱말 한 층을 더하고, 표에 없는 옛 태그는 그대로 둔다", () => {
    const { vocab } = vocabOf(rows);
    expect(expandedTags(vocab, ["렌더링", "ios", "git"])).toEqual(["렌더링", "성능", "ios", "apple", "git"]);
  });
  it("겹친 이름·같은 말, 모르는 축, 없는 위, 위의 위를 문제로 낸다", () => {
    const { problems } = vocabOf([...rows, row("e", "느림", "관심"), row("f", "x", "장소"), row("g", "y", "관심", "zz"), row("h", "아이폰", "영역", "b")]);
    expect(problems).toEqual([
      expect.stringContaining('"느림"'),
      expect.stringContaining("축 \"장소\""),
      expect.stringContaining("위 낱말(zz)이 표에 없어요"),
      expect.stringContaining("위 낱말 ios에도 위가 있어요"),
    ]);
  });
  it("보기는 축마다 위 낱말 아래에 들여 쓴다", () => {
    expect(vocabText(vocabOf(rows).vocab)).toBe("영역:\n- apple\n  - ios\n관심:\n- 성능 (같은 말 느림)\n  - 렌더링");
  });
});

describe("규칙의 적용 조건 판정", () => {
  const v = vocabOf([{ id: "s", title: "서버", values: { [VOCAB_FIELDS.axis]: "영역", [VOCAB_FIELDS.same]: "백엔드" } }, { id: "o", title: "옛 판", values: { [VOCAB_FIELDS.axis]: "관심" } }]).vocab;
  it("같은 말은 이름으로 바로잡고, 괄호 설명은 글 그대로 두고, 선언에 적은 조건은 표에 없어도 받는다", () => {
    expect(conditionChecked(v, "백엔드")).toEqual({ ok: true, text: "서버" });
    expect(conditionChecked(v, "옛 판(배포 사이, 저장한 데이터)")).toEqual({ ok: true, text: "옛 판(배포 사이, 저장한 데이터)" });
    expect(conditionChecked(v, "서버, 우리 조건", new Set(["우리 조건"]))).toEqual({ ok: true, text: "서버, 우리 조건" });
  });
  it("표에도 선언에도 없으면 막는다", () => {
    expect(conditionChecked(v, "서버, 서바")).toEqual({ ok: false, unknown: [{ tag: "서바", near: "서버" }] });
    expect(conditionChecked(v, "몰라(설명)")).toMatchObject({ ok: false });
  });
});
