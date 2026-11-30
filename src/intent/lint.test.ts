/** 원천 문서를 고친 바로 뒤의 검사(lint.ts) */
import { describe, expect, it } from "vitest";
import { lintIntentDoc } from "./lint";
import { parseIntents } from "./format";

const doc = (rev: number, text: string, extra = "") => ["## 규칙", "### 원천에서 고친다", `\`rule:a.fix\` · 판 ${rev}`, "", text, extra].join("\n");

describe("원천 문서 검사", () => {
  it("글만 바뀌고 판이 그대로여도 알리지 않는다(뜻이 바뀐 것과 글자만 고친 것을 가르지 못한다)", () => {
    expect(lintIntentDoc(doc(1, "고친다."), doc(1, "고친다.")).findings).toEqual([]);
    expect(lintIntentDoc(doc(1, "모두 고친다."), doc(1, "고친다.")).findings).toEqual([]);
    expect(lintIntentDoc(doc(2, "모두 고친다."), doc(1, "고친다.")).findings).toEqual([]);
  });
  it("판이 내려가면 오류, 있던 id가 사라지면 다시 볼 것", () => {
    expect(lintIntentDoc(doc(1, "x"), doc(2, "x")).findings.map((f) => f.level)).toEqual(["error"]);
    expect(lintIntentDoc("## 규칙", doc(1, "x")).findings.map((f) => [f.level, f.id])).toEqual([["warn", "rule:a.fix"]]);
  });
  it("한 문서 안이나 다른 문서와 겹친 id는 오류", () => {
    const twice = `${doc(1, "x")}\n### 또\n\`rule:a.fix\` · 판 1\n\ny`;
    expect(lintIntentDoc(twice, null).findings.map((f) => f.message)).toContain("이 문서 안에 같은 id가 두 번 있어요");
    const others = parseIntents(doc(1, "다른 곳")).intents;
    expect(lintIntentDoc(doc(1, "x"), null, others).findings.map((f) => f.level)).toEqual(["error"]);
  });
});
