/** Claude Code 구현 하나의 시험: 매 턴 목록으로 실리는 스킬·에이전트·명령의 이름과 설명(Claude 폴더 이름이라 이 구현 안에 있다, 0.391.0에 틀 context.test.ts에서 옮김) */
import { describe, expect, it } from "vitest";
import { agentsImportOf, listingOf } from "./claude";

describe("Claude 목록 글", () => {
  it("스킬·에이전트·명령은 머리말의 이름과 설명만 센다(여러 줄 값도)", () => {
    expect(listingOf(".claude/skills/onto/SKILL.md", "---\nname: onto\ndescription: 영향 범위를 봐요\n---\n본문은 안 세요")).toBe("onto: 영향 범위를 봐요");
    expect(listingOf(".claude/agents/r.md", "---\nname: r\ndescription: >\n  둘로\n  나뉜 설명\nmodel: x\n---\n")).toBe("r: 둘로 나뉜 설명");
    expect(listingOf(".claude/skills/onto/refs/a.md", "---\nname: a\ndescription: 부를 때만\n---\n")).toBe("");
    expect(listingOf(".claude/commands/c.md", "머리말 없음")).toBe("");
  });
});

describe("사람이 쓴 AGENTS.md 불러오기", () => {
  // Claude Code는 CLAUDE.local.md가 있으면 AGENTS.md를 스스로 읽지 않는다: 세우기 전에 Claude가 읽던 사람 글을 그대로 받게 한다
  const head = "# demo";
  const dna = "<!-- dna:instructions:start (x) -->\n규칙\n<!-- dna:instructions:end -->\n";
  it("CLAUDE.md 없이 AGENTS.md에 사람 글이 있으면 불러온다", () => {
    expect(agentsImportOf({ "AGENTS.md": "# demo\n\n사람 글\n" }, head)).toBe("@AGENTS.md");
    expect(agentsImportOf({ "AGENTS.md": `사람 글\n\n${dna}`, "CLAUDE.md": `# demo\n\n${dna}` }, head)).toBe("@AGENTS.md");
  });
  it("사람이 쓴 CLAUDE.md가 있거나 AGENTS.md에 사람 글이 없으면 두지 않는다(세우기 전에도 Claude가 AGENTS.md를 읽지 않았다)", () => {
    expect(agentsImportOf({ "AGENTS.md": "사람 글\n", "CLAUDE.md": "클로드 글\n" }, head)).toBeNull();
    expect(agentsImportOf({ "AGENTS.md": "사람 글\n", ".claude/CLAUDE.md": "클로드 글\n" }, head)).toBeNull();
    expect(agentsImportOf({ "AGENTS.md": `# demo\n\n${dna}` }, head)).toBeNull();
    expect(agentsImportOf({}, head)).toBeNull();
  });
});
