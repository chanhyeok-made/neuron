/** 세션마다 읽는 지시 글: 불러오기, 훅 글, 크기 상한, 두 통로의 같은 문장 */
import { describe, expect, it } from "vitest";
import { contextFindings, hookContextOf, importsOf, loadedFrom, sentencesOf } from "./context";

const LONG = "부탁 하나마다 작업 캘린더에 오늘 할 일 하나를 start_work로 시작해요.";

describe("지시 글", () => {
  it("줄 하나가 통째로 @경로인 것만 불러오고, 한 번씩 읽는다", () => {
    expect(importsOf("# x\n@AGENTS.md\n메일 a@b.c\n@./docs/a.md")).toEqual(["AGENTS.md", "docs/a.md"]);
    const files: Record<string, string> = { "CLAUDE.md": "@AGENTS.md\n@CLAUDE.md", "AGENTS.md": "글" };
    expect(loadedFrom("CLAUDE.md", (p) => files[p] ?? null).map((c) => c.path)).toEqual(["CLAUDE.md", "AGENTS.md"]);
  });
  it("훅 출력 JSON에서는 넣는 글만 본다", () => {
    expect(hookContextOf(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: LONG } }))).toBe(LONG);
    expect(hookContextOf("그냥 글")).toBe("그냥 글");
  });
  it("문장은 마크다운 표시를 걷고 짧은 것은 뺀다", () => {
    expect(sentencesOf(`- **${LONG}** 짧아요.\n## 머리`)).toEqual([LONG]);
  });
  it("상한을 넘으면 막는다", () => {
    expect(contextFindings("claude", [{ path: "CLAUDE.md", text: "가".repeat(11) }], 10).findings).toHaveLength(1);
    expect(contextFindings("claude", [{ path: "CLAUDE.md", text: "가".repeat(10) }], 10).findings).toEqual([]);
  });
  it("글자 수와 따로 바이트 상한을 본다(한글 한 글자는 3바이트)", () => {
    const r = contextFindings("agents-md", [{ path: "AGENTS.md", text: "가".repeat(4) }], 100, 10);
    expect(r.findings.map((f) => [f.key, f.value])).toEqual([["context.bytes:agents-md", 12]]);
    expect(contextFindings("agents-md", [{ path: "AGENTS.md", text: "가".repeat(3) }], 100, 10).findings).toEqual([]);
    expect(contextFindings("claude", [{ path: "CLAUDE.md", text: "가".repeat(4) }], 100).findings).toEqual([]);
  });
  it("같은 문장이 두 통로에 있으면 짝마다 한 번 막고, 한 파일 안의 되풀이는 보지 않는다", () => {
    const r = contextFindings("claude", [{ path: "CLAUDE.md", text: `${LONG}\n${LONG}\n${LONG.replace("오늘", "내일")}` }, { path: "start.json", text: `${LONG} ${LONG.replace("오늘", "내일")}` }], 10_000);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]!.say).toContain("CLAUDE.md와 start.json");
  });
});
