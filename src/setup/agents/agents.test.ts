/** 에이전트 어댑터: 같은 가운데 설정이 에이전트마다 제 모양으로 */
import { describe, expect, it } from "vitest";
import { planEdits } from "../domain/edit";
import type { AgentSetup } from "../domain/setup";
import { agentsMd } from "./agents-md";
import { CLAUDE_HOOKS, CLAUDE_LOCAL, claude, OLD_RULES_DIR, RULES_DIR, settingsHooks, SKILLS_DIR } from "./claude";
import { AGENTS_OVERRIDE } from "./agents-md";
import { HOIST_SKIP } from "../domain/hook-settings";
import { importsOf, loadedFrom } from "../domain/context";
import { SHARED_DIR } from "../domain/session-files";

const setup: AgentSetup = {
  sections: [{ id: "a", title: "원칙", from: { id: "neuron:t", kind: "guide", name: "t" }, body: "사실만 저장해요" }],
  pathRules: [],
  hooks: [
    { by: "w", event: "session-start", run: ".neuron/pack/pack-hook.sh session-start", timeoutSec: 30 },
    { by: "w", event: "after-tool", run: ".neuron/pack/pack-hook.sh post-tool", async: true, tools: "TodoWrite" },
    { by: "w", event: "after-edit", run: ".neuron/memory.sh", needs: ["edits", "memory"] },
    { by: "w", event: "instructions-loaded", run: ".neuron/loaded.sh", needs: ["loaded"] },
  ],
  allow: ["npx dna"],
};
const text = (edits: ReturnType<typeof claude.edits>, read: (p: string) => string | null = () => null) => Object.fromEntries(planEdits(edits, read).map((c) => [c.path, c.text]));

describe("Claude", () => {
  it("세션 폴더가 자리 위면(저장소 여럿) 칸마다 세션 폴더의 지문 파일로 두고 부른다: 같은 칸은 한 파일, 다른 칸은 다른 파일, 한 자리만 만져도 빠지는 칸이 없다", () => {
    // 두 프로젝트: 메타 규칙은 같고 프로젝트 규칙은 다르다
    const meta: AgentSetup["sections"][number] = { id: "meta-meta", title: "메타 규칙: meta (판 3)", from: { id: "neuron:t", kind: "guide", name: "t" }, body: "같은 사실은 한 곳에 둬요", scope: "global" as const };
    const a: AgentSetup = { ...setup, sections: [meta, { id: "rules-a", title: "프로젝트 규칙: a", from: { id: "neuron:t", kind: "guide", name: "t" }, body: "a만의 규칙" }] };
    const b: AgentSetup = { ...setup, sections: [meta, { id: "rules-b", title: "프로젝트 규칙: b", from: { id: "neuron:t", kind: "guide", name: "t" }, body: "b만의 규칙" }] };
    const files: Record<string, string> = {};
    for (const [place, s] of [["A", a], ["B", b]] as const) for (const [path, t] of Object.entries(text(claude.edits(s, { name: place }, [], {}, {}, "..")))) files[path.startsWith("../") ? path.slice(3) : `${place}/${path}`] = t;
    const shared = Object.keys(files).filter((p) => p.startsWith(`${SHARED_DIR}/`));
    // 이어진 같은 층끼리 한 파일(하네스가 파일마다 머리글을 붙인다): 전역(메타 규칙) 하나 + 프로젝트 몫(규칙·Claude 칸) 자리마다 하나
    expect(shared).toHaveLength(3);
    for (const place of ["A", "B"]) {
      const local = files[`${place}/${CLAUDE_LOCAL}`]!;
      expect(local).not.toContain("같은 사실은 한 곳에 둬요");
      expect(importsOf(local).every((p) => p.startsWith(`../${SHARED_DIR}/`))).toBe(true);
    }
    expect(importsOf(files[`A/${CLAUDE_LOCAL}`]!)[0]).toBe(importsOf(files[`B/${CLAUDE_LOCAL}`]!)[0]);
    // 하네스처럼 싣기(Claude Code: 저장소 지시 파일은 그 저장소를 만질 때, 부르는 파일은 경로마다 한 번): A 다음 B
    const read = (place: string) => (p: string) => files[p.startsWith("../") ? p.slice(3) : `${place}/${p}`] ?? null;
    const seen = new Set<string>();
    const loaded: string[] = [];
    for (const place of ["A", "B"]) for (const ch of loadedFrom(CLAUDE_LOCAL, read(place))) { const key = ch.path.startsWith("../") ? ch.path : `${place}/${ch.path}`; if (!seen.has(key)) { seen.add(key); loaded.push(ch.text); } }
    const all = loaded.join("\n");
    expect(all.split("같은 사실은 한 곳에 둬요").length - 1).toBe(1);
    expect(all).toContain("a만의 규칙");
    expect(all).toContain("b만의 규칙");
    // 한 자리만 만진 세션에도 그 자리의 칸이 모두 실린다(전문으로 싣던 때와 같은 칸): 줄인 것은 이미 실린 같은 글뿐이다
    const inline = text(claude.edits(b, { name: "B" }, []))[CLAUDE_LOCAL]!;
    const onlyB = loadedFrom(CLAUDE_LOCAL, read("B")).slice(1).map((c) => c.text.trim()).join("\n\n");
    expect(inline).toContain(onlyB);
    // 세션 폴더가 곧 자리면(above 없음) 지금처럼 전문
    expect(text(claude.edits(a, { name: "A" }, []))[CLAUDE_LOCAL]).toContain("같은 사실은 한 곳에 둬요");
  });
  it("지시 글은 세울 때 만드는 CLAUDE.local.md에 전문으로(다른 하네스 파일을 불러오지 않는다), 커밋하지 않게 .gitignore에", () => {
    for (const others of [["agents-md" as const], []]) {
      const edits = claude.edits(setup, { name: "p" }, others);
      const t = text(edits);
      expect(t[CLAUDE_LOCAL]).toContain("사실만 저장해요");
      expect(t[CLAUDE_LOCAL]).not.toContain("@AGENTS.md");
      expect(t["CLAUDE.md"]).toBeUndefined();
      expect(edits.find((e) => e.path === CLAUDE_LOCAL)?.at).toBe("session");
      expect(t[".gitignore"]).toBe(`${CLAUDE_LOCAL}\n${RULES_DIR}/\n.claude/settings.local.json\n`);
    }
  });
  it("커밋한 CLAUDE.md의 dna 구간은 걷는다: 사람이 쓴 것이 남으면 그것만, dna만 있었으면 지운다. 예전에 커밋한 경로 규칙도 지운다", () => {
    const old = "# p\n\n<!-- dna:instructions:start (dna가 만든다) -->\n@AGENTS.md\n<!-- dna:instructions:end -->\n";
    const gone = claude.edits(setup, { name: "p" }, [], { [OLD_RULES_DIR]: [`${OLD_RULES_DIR}/a.md`] }, { "CLAUDE.md": old });
    expect(gone.find((e) => e.path === "CLAUDE.md")?.remove).toBe(true);
    expect(gone.find((e) => e.path === `${OLD_RULES_DIR}/a.md`)?.remove).toBe(true);
    expect(gone.find((e) => e.path === `${OLD_RULES_DIR}/a.md`)?.at).toBeUndefined();
    const kept = text(claude.edits(setup, { name: "p" }, [], {}, { "CLAUDE.md": `${old}\n## 사람 규칙\n\n- 손으로 쓴 줄\n` }), (p) => (p === "CLAUDE.md" ? `${old}\n## 사람 규칙\n\n- 손으로 쓴 줄\n` : null));
    expect(kept["CLAUDE.md"]).toBe("# p\n\n## 사람 규칙\n\n- 손으로 쓴 줄\n");
    expect(claude.edits(setup, { name: "p" }, [], {}, { "CLAUDE.md": "# 사람만\n" }).some((e) => e.path === "CLAUDE.md")).toBe(false);
  });
  it("훅은 바라는 사실을 Claude가 줄 수 있으면 모두 달고, 고친 뒤는 Claude 편집 도구에, 권한은 Bash 규칙으로", () => {
    const s = JSON.parse(text(claude.edits(setup, { name: "p" }, []))[".claude/settings.local.json"]!);
    expect(Object.keys(s.hooks).sort()).toEqual(["InstructionsLoaded", "PostToolUse", "SessionStart"]);
    expect(s.hooks.PostToolUse.map((e: { matcher: string }) => e.matcher)).toEqual(["TodoWrite", "Edit|MultiEdit|Write|NotebookEdit"]);
    expect(s.hooks.SessionStart[0].hooks[0].command).toBe(`${HOIST_SKIP}NEURON_HOOK_BUDGET=30 "$CLAUDE_PROJECT_DIR"/.neuron/pack/pack-hook.sh session-start`);
    expect(s.permissions.allow).toEqual(["Bash(npx dna:*)"]);
  });
  it("사람이 말한 때와 도구를 쓰기 전 훅도 Claude 이름으로 옮긴다", () => {
    const hooks = settingsHooks({}, [{ by: "m", event: "user-prompt", run: ".neuron/m.sh prompt" }, { by: "m", event: "before-tool", run: ".neuron/m.sh bash", needs: ["shell"] }], CLAUDE_HOOKS);
    expect(Object.keys(hooks).sort()).toEqual(["PreToolUse", "UserPromptSubmit"]);
    expect(hooks.PreToolUse).toEqual([{ matcher: "Bash", hooks: [{ type: "command", command: `${HOIST_SKIP}NEURON_HOOK_BUDGET=60 "$CLAUDE_PROJECT_DIR"/.neuron/m.sh bash`, timeout: 60 }] }]);
  });
  it("도구 훅이 붙을 도구를 말하지 않으면 짐작하지 않고 멈춘다", () => {
    expect(() => settingsHooks({}, [{ by: "m", event: "before-tool", run: ".neuron/m.sh none" }], CLAUDE_HOOKS)).toThrow(/needs에 shell/);
  });
  it("경로 규칙은 .claude/rules 파일로 풀고 폴더에 남은 옛 파일은 지우며, Claude만 하는 일(경로로 싣기·메모리 옮기기)은 CLAUDE.md 한 칸에만 적는다", () => {
    const rule = { name: "a.b", id: "context:a.b", paths: ["src/**"], body: "# 가\n`context:a.b` · 판 1", doc: "d", rev: 2, what: "경로 맥락" };
    const withRule = { ...setup, pathRules: [rule] };
    const t = text(claude.edits(withRule, { name: "p" }, ["agents-md"], { [RULES_DIR]: [`${RULES_DIR}/a.b.md`, `${RULES_DIR}/old.md`] }));
    expect(t[`${RULES_DIR}/a.b.md`]).toMatch(/^---\npaths:\n  - "src\/\*\*"\n---\n<!-- neuron이 원천 문서 d · 판 2에서/);
    const edits = claude.edits(withRule, { name: "p" }, ["agents-md"], { [RULES_DIR]: [`${RULES_DIR}/old.md`] });
    expect(edits.find((e) => e.path === `${RULES_DIR}/old.md`)?.remove).toBe(true);
    expect(claude.wants?.dirs).toEqual([RULES_DIR, OLD_RULES_DIR, SKILLS_DIR]);
    expect(edits.filter((e) => e.path.startsWith(RULES_DIR)).every((e) => e.at === "session")).toBe(true);
    // setup의 memory 훅(.neuron/memory.sh)과 경로 규칙이 있으니 두 줄
    expect(t[CLAUDE_LOCAL]).toContain("## Claude Code\n\n- 그때 읽는 것 가운데 경로가 있는 것은 경로가 맞으면 .claude/rules에서 저절로 실려요.\n- Claude 자기 메모리에 쓴 사실은");
    // 둘 다 없으면 칸도 없다. AGENTS.md(가운데 지시 글)엔 하네스 말이 없다
    expect(text(claude.edits({ ...setup, hooks: [] }, { name: "p" }, ["agents-md"]))[CLAUDE_LOCAL]).not.toContain("## Claude Code");
    expect(text(agentsMd.edits(withRule, { name: "p" }, []))[AGENTS_OVERRIDE]).not.toContain("Claude");
  });
  it("사람이 단 훅은 두고 dna 훅만 다시 단다(두 번 돌려도 하나)", () => {
    const mine = { hooks: { Stop: [{ hooks: [{ type: "command", command: "./mine.sh" }] }], SessionStart: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.neuron/old.sh' }] }] } };
    const once = settingsHooks(mine.hooks, setup.hooks, CLAUDE_HOOKS);
    const twice = settingsHooks(once, setup.hooks, CLAUDE_HOOKS);
    expect(twice).toEqual(once);
    expect(JSON.stringify(once)).toContain("./mine.sh");
    expect(JSON.stringify(once)).not.toContain("old.sh");
  });
  it("0.768.0이 잘못 만들어 쌓인 훅은 걷고, 걷지 못할 훅은 만들지 않는다", () => {
    const bad = { matcher: "x", hooks: [{ type: "command", command: 'NEURON_HOOK_BUDGET=10 "$CLAUDE_PROJECT_DIR"/node .neuron/pack/doc-kinds.mjs' }] };
    expect(settingsHooks({ PostToolUse: [bad, bad] }, [], CLAUDE_HOOKS)).toEqual({});
    expect(() => settingsHooks({}, [{ by: "m", event: "session-start", run: "node .neuron/m.mjs" }], CLAUDE_HOOKS)).toThrow(/걷을 수 없어요/);
  });
});

describe("AGENTS.md", () => {
  it("지시 글과 Codex 저장소 훅을 쓴다: 훅은 저장소 뿌리로 들어가 돌고, Codex에 없는 때는 빼고, 다시 세워도 같고 사람이 단 훅은 둔다", () => {
    const t = text(agentsMd.edits(setup, { name: "p" }, []));
    expect(Object.keys(t)).toEqual([AGENTS_OVERRIDE, ".gitignore", ".codex/hooks.json", ".neuron/hook.mjs"]);
    const codex = JSON.parse(t[".codex/hooks.json"]!).hooks as Record<string, { hooks: { command: string }[] }[]>;
    const cmds = Object.values(codex).flat().flatMap((e) => e.hooks.map((h) => h.command));
    expect(cmds.length).toBeGreaterThan(0);
    for (const c of cmds) expect(c).toMatch(/^r="\$\(git rev-parse --show-toplevel 2>\/dev\/null\)" && cd "\$r" && export CLAUDE_PROJECT_DIR="\$r" && /);
    // Codex가 줄 수 없는 사실(나중에 실린 글·제 메모리)을 바라는 훅은 달지 않는다: 하네스 이름이 아니라 사실로 고른다
    expect(Object.keys(codex).sort()).toEqual(["PostToolUse", "SessionStart"]);
    expect(t[".neuron/hook.mjs"]).toContain("TodoWrite");
    // Codex가 부른 훅은 하네스를 밝힌다(재기·번역이 하네스를 짐작하지 않게)
    expect(t[".neuron/hook.mjs"]).toContain('{ ...env, "NEURON_HARNESS": "codex" }');
    expect(agentsMd.serves).toEqual(["codex", "pi"]);
    expect(t[".neuron/hook.mjs"]).not.toContain(".neuron/memory.sh");
    expect(t[".neuron/hook.mjs"]).not.toContain(".neuron/loaded.sh");
    const edit = agentsMd.edits(setup, { name: "p" }, []).find((e) => e.path === ".codex/hooks.json")!;
    const mine = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "./mine.sh" }] }] } });
    const once = edit.next(mine);
    expect(edit.next(once)).toBe(once);
    expect(once).toContain("./mine.sh");
    expect(text(agentsMd.edits({ ...setup, hooks: [] }, { name: "p" }, []))[".codex/hooks.json"]).toBeUndefined();
    // neuron 훅은 이벤트마다 디스패처 한 줄: 이미 있는 때에 훅을 더해도 명령 글이 그대로라 Codex 믿기 허락을 다시 받지 않는다
    expect(cmds.every((c) => /\/\.neuron\/hook\.mjs [A-Za-z]+$/.test(c))).toBe(true);
    const more = text(agentsMd.edits({ ...setup, hooks: [...setup.hooks, { by: "w", event: "session-start", run: ".neuron/new.sh" }] }, { name: "p" }, []));
    expect(more[".codex/hooks.json"]).toBe(t[".codex/hooks.json"]);
    expect(more[".neuron/hook.mjs"]).toContain(".neuron/new.sh");
    expect(t[".neuron/hook.mjs"]).not.toContain(".neuron/new.sh");
    expect(t[AGENTS_OVERRIDE]).toMatch(/^# p\n\n<!-- dna:instructions:start[\s\S]*## 원칙\n\n사실만 저장해요/);
    expect(agentsMd.permissions).toBe(false);
  });
  it("Codex는 AGENTS.override.md 하나만 읽으니 커밋한 AGENTS.md에 사람이 쓴 것을 앞에 싣고, AGENTS.md의 dna 구간은 걷는다", () => {
    const human = "# p\n\n사람이 쓴 줄\n";
    const committed = `${human}\n<!-- dna:instructions:start (dna가 만든다) -->\n## 옛 글\n<!-- dna:instructions:end -->\n`;
    const edits = agentsMd.edits(setup, { name: "p" }, [], {}, { "AGENTS.md": committed });
    const t = text(edits, (p) => (p === "AGENTS.md" ? committed : null));
    expect(t[AGENTS_OVERRIDE]).toMatch(/^# p\n\n사람이 쓴 줄\n\n<!-- dna:instructions:start[\s\S]*사실만 저장해요/);
    expect(t[AGENTS_OVERRIDE]).not.toContain("옛 글");
    expect(t["AGENTS.md"]).toBe("# p\n\n사람이 쓴 줄\n");
    expect(agentsMd.wants?.files).toEqual(["AGENTS.md"]);
  });
});

describe("세션마다 실리는 통로(어댑터가 안다)", () => {
  const files: Record<string, string> = { "CLAUDE.md": "사람 글\n@docs/a.md\n", "docs/a.md": "불러온 글", [CLAUDE_LOCAL]: "dna 글", "AGENTS.md": "사람 글", ".claude/rules/x.md": "늘 실리는 규칙", ".claude/rules/y.md": "---\npaths:\n  - \"src/**\"\n---\n경로 규칙" };
  const read = (p: string) => files[p] ?? null;
  const list = (d: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`));
  const hook = [{ path: "훅", text: "시작 글" }];
  it("Claude는 커밋한 지시와 세운 지시, 불러온 파일, paths 없는 규칙, 시작 훅 글을 싣는다", () => {
    expect(claude.instructions).toEqual(["CLAUDE.md", CLAUDE_LOCAL]);
    expect(claude.channels(read, list, hook).map((c) => c.path)).toEqual(["CLAUDE.md", "docs/a.md", CLAUDE_LOCAL, ".claude/rules/x.md", "훅"]);
  });
  it("Codex는 AGENTS.override.md가 있으면 그것 하나, 없으면 AGENTS.md를 읽고 시작 훅 글은 받지 않는다", () => {
    expect(agentsMd.instructions).toEqual(["AGENTS.md", AGENTS_OVERRIDE]);
    expect(agentsMd.channels(read, list, hook).map((c) => c.path)).toEqual(["AGENTS.md"]);
    const withOverride = (p: string) => (p === AGENTS_OVERRIDE ? "세운 글" : read(p));
    expect(agentsMd.channels(withOverride, list, hook).map((c) => c.path)).toEqual([AGENTS_OVERRIDE]);
    expect(agentsMd.maxBytes).toBeGreaterThan(0);
  });
});

describe("하네스가 읽는 지시 파일(시작 훅이 늦게 세운 글을 실을 때)", () => {
  it("그 하네스를 섬기는 어댑터의 지시 파일만(하네스는 고르지 않고 모두 세운다)", async () => {
    const { instructionFilesFor } = await import("../compose");
    const c = { project: { name: "t" } } as const;
    expect(instructionFilesFor(c, "claude-code")).toEqual(["CLAUDE.md", CLAUDE_LOCAL]);
    expect(instructionFilesFor(c, "codex")).toEqual(["AGENTS.md", AGENTS_OVERRIDE]);
  });
});
