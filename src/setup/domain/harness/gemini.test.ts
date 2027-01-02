/**
 * Gemini 하네스 어댑터: 순수 읽기(도구 종류·지시 파일 이름)와 어댑터가 세우는 지시 글·훅 표. 올리기·자리 훅 돌리기는 agent.e2e의 gemini 여정이 본다.
 * 진짜 gemini 0.71.1로 본 것(훅 자리·때·지시 파일 읽기)은 PR과 작업 문서에 적는다
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { gemini } from "../../agents/gemini";
import { planEdits } from "../edit";
import type { AgentSetup } from "../setup";
import { GEMINI_HOOKS_FILE, GEMINI_RULES_FILE, geminiFileNamesOf, geminiToolKind } from "./gemini";

describe("gemini 읽기(순수)", () => {
  it("도구 종류", () => {
    expect(["run_shell_command", "write_file", "replace", "read_file", "grep_search", "web_fetch", "mcp_ikie_read_doc", "write_todos"].map(geminiToolKind)).toEqual(["bash", "edit", "edit", "read", "search", "web", "mcp", "other"]);
  });
  it("지시 파일 이름: 없으면 기본 GEMINI.md를 남기고, 사람 이름은 차례째, 옛 자리 폴더 경로는 걷고, 다시 해도 같다. 모양이 틀리면 null", () => {
    expect(geminiFileNamesOf(undefined, ".neuron/gemini-rules.md")).toEqual(["GEMINI.md", ".neuron/gemini-rules.md"]);
    expect(geminiFileNamesOf("AGENTS.md", ".neuron/gemini-rules.md")).toEqual(["AGENTS.md", ".neuron/gemini-rules.md"]);
    const once = geminiFileNamesOf(["CONTEXT.md", ".dna/gemini-rules.md"], ".neuron/gemini-rules.md");
    expect(once).toEqual(["CONTEXT.md", ".neuron/gemini-rules.md"]);
    expect(geminiFileNamesOf(once, ".neuron/gemini-rules.md")).toEqual(once);
    expect(geminiFileNamesOf(3, ".neuron/gemini-rules.md")).toBeNull();
  });
});

describe("gemini 어댑터", () => {
  const setup: AgentSetup = {
    sections: [{ id: "r", title: "규칙", from: { id: "neuron:t", kind: "guide", name: "t" }, body: "본문" }], pathRules: [], allow: [],
    hooks: [
      { by: "m", judge: "memory", event: "session-start", run: ".dna/m.mjs start" },
      { by: "m", judge: "one-project", event: "before-edit", run: ".dna/a.mjs place", needs: ["edits"] },
      { by: "m", judge: "memory", event: "after-edit", run: ".dna/m.mjs mirror", needs: ["edits", "memory"] },
      { by: "m", event: "instructions-loaded", run: ".dna/a.mjs loaded", needs: ["loaded"] },
      { by: "m", judge: "path-rules", event: "stop", run: ".dna/a.mjs paths" },
    ],
  };
  it("지시 글은 자리 폴더에, 훅 표는 Gemini가 줄 수 있는 사실만 바라는 훅을 Gemini가 부르는 때(Claude 모양 이름)에만, 둘 다 커밋하지 않는다", () => {
    const out = Object.fromEntries(planEdits(gemini.edits(setup, { name: "p" }, []), () => null).map((c) => [c.path, c.text]));
    expect(out[GEMINI_RULES_FILE]).toContain("# p");
    const hooks = JSON.parse(out[GEMINI_HOOKS_FILE]!).hooks as Record<string, { matcher?: string }[]>;
    expect(Object.keys(hooks).sort()).toEqual(["PreToolUse", "SessionStart", "Stop"]);
    expect(hooks.PreToolUse![0]!.matcher).toBe("write_file|replace");
    expect(JSON.stringify(hooks)).not.toContain("mirror");
    for (const p of [GEMINI_RULES_FILE, GEMINI_HOOKS_FILE]) expect(out[".gitignore"]).toContain(p);
  });
});
