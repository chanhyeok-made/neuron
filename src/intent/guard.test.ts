/** 지키는 것 칸의 시험 가리킴과, 가리킨 의도를 지시 글에 한 줄로 싣기 */
import { describe, expect, it } from "vitest";
import { agentText } from "./format";
import { guardProblem, guardRefs } from "./guard";

describe("지키는 시험", () => {
  it("백틱 안의 파일::시험만 가리킴이다(사람 말은 그대로 둔다)", () => {
    expect(guardRefs("dna check(크기), `src/a.test.ts::빈 저장소에 세운다` · `src/b.test.ts::층`")).toEqual([{ file: "src/a.test.ts", name: "빈 저장소에 세운다" }, { file: "src/b.test.ts", name: "층" }]);
    expect(guardRefs("층 경계 시험(src/layers.test.ts)")).toEqual([]);
  });
  it("시험이 있나, 건너뛰나", () => {
    const t = `describe("묶음", () => {\n  it("돈다", () => {});\n  it.skip("쉰다", () => {});\n  xit('옛것', () => {});\n  it.todo("할 것");\n});`;
    expect(guardProblem(t, "돈다")).toBeNull();
    expect(guardProblem(t, "묶음")).toBeNull();
    expect(guardProblem(t, "쉰다")).toBe("skipped");
    expect(guardProblem(t, "옛것")).toBe("skipped");
    expect(guardProblem(t, "할 것")).toBe("skipped");
    expect(guardProblem(t, "없다")).toBe("missing");
  });
  it("가리킴이 있는 규칙은 지시 글에 머리·id·한 줄과 지키는 시험만 싣는다", () => {
    const body = ["### 키가 막히면 돌아가지 않는다", "`rule:x.key` · 판 1", "", "다른 권한으로 같은 일을 하지 않아요. 긴 까닭이 이어져요.", "- 구체화하는 원칙: `principle:meta.one-source`", "- 지키는 것: `src/key.test.ts::우회하지 않는다`",
      "", "### 사람 말 검사", "`rule:x.human` · 판 1", "", "본문이 그대로 실려요.", "- 지키는 것: 사람이 본다"].join("\n");
    const t = agentText(body);
    expect(t).toContain("`rule:x.key` · 판 1\n다른 권한으로 같은 일을 하지 않아요. (지키는 시험: `src/key.test.ts`. 전문은 부를 때)");
    expect(t).not.toContain("긴 까닭");
    expect(t).not.toContain("구체화하는 원칙: `principle:meta.one-source`");
    expect(t).toContain("본문이 그대로 실려요.");
  });
});
