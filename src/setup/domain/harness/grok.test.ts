/**
 * Grok 하네스 어댑터: 순수 읽기(로그인·도구 종류·exclude 줄)와 어댑터가 세우는 지시 글·훅 표. 올리기·시작 글은 agent.e2e의 grok 여정이 본다.
 * 진짜 grok 1.0.92로 본 것(지시 파일 읽기·링크·훅 자리)은 PR과 작업 문서에 적는다
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { grok } from "../../agents/grok";
import { planEdits } from "../edit";
import type { AgentSetup } from "../setup";
import { GROK_HOOKS_FILE, GROK_RULES_FILE, GROK_START_FILE, grokExcludeOf, grokToolKind, readGrokLogin } from "./grok";

describe("grok 읽기(순수)", () => {
  it("로그인: 끝 코드 0이어도 'not authenticated'면 빨강, 로그인 줄이 있어야 초록, 모르는 모양은 빨강", () => {
    expect(readGrokLogin(0, "You are not authenticated.\nRun grok login").ok).toBe(false);
    expect(readGrokLogin(0, "Models:\nYou are logged in with SuperGrok (x@y)\n- grok-4").seen).toBe("됨(You are logged in with SuperGrok (x@y))");
    expect(readGrokLogin(1, "You are logged in with SuperGrok").ok).toBe(false);
    expect(readGrokLogin(0, "grok-4\ngrok-code").ok).toBe(false);
  });
  it("도구 종류", () => {
    expect(["run_terminal_command", "search_replace", "hashline_edit", "write", "read_file", "grep", "mcp__ikie__read_doc", "todo"].map(grokToolKind)).toEqual(["bash", "edit", "edit", "edit", "read", "search", "mcp", "other"]);
  });
  it("exclude: 없는 줄만 끝에 붙이고(사람 줄은 그대로), 다 있으면 그대로", () => {
    const once = grokExcludeOf("# git\n*.swp", [".grok/rules/dna.md", ".grok/rules/dna-start.md"]);
    expect(once).toBe("# git\n*.swp\n# neuron이 둔 Grok rules 링크(커밋하지 않아요)\n/.grok/rules/dna.md\n/.grok/rules/dna-start.md\n");
    expect(grokExcludeOf(once, [".grok/rules/dna.md", ".grok/rules/dna-start.md"])).toBe(once);
    expect(grokExcludeOf(null, [".grok/rules/dna.md"])).toBe("# neuron이 둔 Grok rules 링크(커밋하지 않아요)\n/.grok/rules/dna.md\n");
  });
});

describe("grok 어댑터", () => {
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
  it("지시 글은 자리 폴더에, 훅 표는 Grok이 줄 수 있는 사실만 바라는 훅을 Grok이 부르는 때에만, 셋 모두 커밋하지 않는다", () => {
    const out = Object.fromEntries(planEdits(grok.edits(setup, { name: "p" }, []), () => null).map((c) => [c.path, c.text]));
    expect(out[GROK_RULES_FILE]).toContain("# p");
    const hooks = JSON.parse(out[GROK_HOOKS_FILE]!).hooks as Record<string, { matcher?: string }[]>;
    expect(Object.keys(hooks).sort()).toEqual(["PreToolUse", "SessionStart", "Stop"]);
    expect(hooks.PreToolUse![0]!.matcher).toBe("search_replace|hashline_edit|write");
    expect(JSON.stringify(hooks)).not.toContain("mirror");
    for (const p of [GROK_RULES_FILE, GROK_START_FILE, GROK_HOOKS_FILE]) expect(out[".gitignore"]).toContain(p);
  });
});
