/** plan·apply·check를 메모리 포트로: 원천을 읽은 때와 못 읽은 때, 다시 돌린 때 */
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "../../__fixtures__/example-assembly";
import { worklogToolOf } from "../../__fixtures__/example-assembly";
/** 기본 원천 종류의 작업 기록 구현(계약 값만 읽는다): 묶음 파일·깔리는 자리·훅 스크립트 */
const TOOL = worklogToolOf(undefined)!;
const HOOK_PACK_FILES = TOOL.packFiles;
const PACK = TOOL.packDir;
const HOOK_SH = TOOL.packFiles.find((f) => f.endsWith(".sh"))!;
/** 묶음의 명령이 가리키는 그 구현의 설치 자리(packHome에 맞는 앞부분) */
const PACK_HOME = `"$CLAUDE_PROJECT_DIR"/.claude/${PACK.split("/").pop()}/`;
if (!TOOL.packHome.test(PACK_HOME)) throw new Error(`시험의 설치 자리 ${PACK_HOME}가 작업 기록 구현의 packHome에 맞지 않아요`);
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hookRun = (prefix: string, arg: string) => new RegExp(`${esc(prefix)}${esc(HOOK_SH)} ${arg}$`);
import { readSnapshot, snapshotOf } from "../../intent/format";
import type { DocSource, Files, Ports } from "../ports";
import { applyProject, captured, checkProject, planProject, prepareProject } from "./terraform";
import { type DrawTrace, neuronTraced } from "./draw-switch";
import { neuronPath } from "./render-diff";
import { SHARED_DIR } from "../domain/session-files";
import { runsBare } from "../../contracts/cli";
import { globRegex } from "../domain/glob";
import { MADE_FILE } from "../../contracts/made-files";
import { jobsReadingAppKeyOutsideEnvironment } from "../ci/app-environment";
import { onlyHarnesses } from "../../__fixtures__/harness-subset";

// 이 시험이 끼운 하네스(우리 조립의 Claude Code·Codex)가 만드는 지시 파일: 이 파일의 다른 경로처럼 글로 적는다(구현의 이름을 가져오지 않는다)
const CLAUDE_LOCAL = "CLAUDE.local.md";
const AGENTS_OVERRIDE = "AGENTS.override.md";
// 이 파일의 기대는 이 두 하네스만 끼운 조립에서 본다(조립에 다른 하네스를 더하거나 빼도 기대는 그대로)
onlyHarnesses(["claude-code", "codex"]);

const PRINCIPLES = "원칙 글이에요.\n\n- **사실만 저장한다.** — 왜: 어긋난다. `principle:data.facts-only` · 판 1\n\n---\n함께 보기";
const config = defineConfig({
  project: { name: "demo" },
  intent: { source: { origin: "https://docs.example", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" }, dir: "intents", docs: [{ topic: "principles", doc: "d1" }], code: { roots: ["src"], test: "\\.test\\.ts$" }, principles: ["principles"] },
  agents: ["claude", "agents-md"],
  worklog: { calendar: { name: "Work", id: "c1" }, tasks: true },
  ci: { provider: "github" },
});

function memory(files: Record<string, string> = {}): Files & { all: Record<string, string> } {
  return { all: files, read: (p) => files[p] ?? null, write: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; }, list: (d) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).sort() };
}
const docs = (revision: number): DocSource => ({ read: async () => ({ ok: true, body: PRINCIPLES, revision }) });
const PACK_HOOKS = JSON.stringify({ SessionStart: [{ hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} session-start`, timeout: 30 }] }], PostToolUse: [{ matcher: "TodoWrite", hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} post-tool`, async: true, timeout: 15 }] }, { hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} docs`, timeout: 10 }] }], Stop: [{ hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} stop`, timeout: 30 }] }, { hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} docs-stop`, timeout: 10 }] }] });
const pack = Object.fromEntries(HOOK_PACK_FILES.map((f) => [f, f.endsWith("hooks.json") ? PACK_HOOKS : `// ${f}`]));
/** CI 일처럼: dna가 만든 워크플로가 넘겨받았다고 밝힌 비밀(DNA_SECRETS)이 있어 check가 저장소 비밀을 판단한다 */
const inCi = (p: Ports): Ports => ({ ...p, passed: ["DNA_APP_ID", "DNA_NPM_TOKEN", "KEY"] });
const ports = (files: Files, d: DocSource | null): Ports => ({ files, docs: () => d, remote: { get: async (u) => pack[u.split("/").pop()!] ?? null }, secrets: (n) => n === "KEY" && !!d });

describe("세우기", () => {
  it("빈 저장소에 사본·지시·훅·훅 묶음·CI를 세우고, 두 번째는 바꿀 것이 없다", async () => {
    const fs = memory();
    const r = await applyProject(config, ports(fs, docs(1)));
    expect(r.changes.map((c) => c.path).sort()).toEqual([".claude/settings.local.json", ".codex/hooks.json", ".github/workflows/dna-update.yml", ".github/workflows/dna.yml", ".neuron/agent.mjs", ".neuron/hook-shadow.json", ".neuron/made.json", ".neuron/hook.mjs", ".npmrc", ...HOOK_PACK_FILES.map((f) => `${PACK}/${f}`), ".gitignore", AGENTS_OVERRIDE, CLAUDE_LOCAL, "intents/meta.md", "intents/principles.md"].sort());
    expect(fs.all["intents/principles.md"]).toBe(snapshotOf("d1", 1, PRINCIPLES));
    expect(fs.all[AGENTS_OVERRIDE]).toContain("사실만 저장한다");
    expect(fs.all[AGENTS_OVERRIDE]).not.toContain("함께 보기");
    expect(fs.all[CLAUDE_LOCAL]).toContain("사실만 저장한다");
    // 지시 글은 커밋하지 않는다
    // 훅·입구도 세션 자리에서 세운다(정적 0)
    expect(fs.all[".gitignore"]).toBe(`intents/\n${PACK}/\n.neuron/agent.mjs\n.neuron/hook-suppliers.mjs\n${CLAUDE_LOCAL}\n.claude/rules/dna.local/\n.claude/settings.local.json\n${AGENTS_OVERRIDE}\n.codex/hooks.json\n.neuron/hook.mjs\n.neuron/hook-shadow.json\n`);
    expect(Object.keys(JSON.parse(fs.all[".claude/settings.local.json"]!).hooks).sort()).toEqual(["InstructionsLoaded", "PostToolUse", "PreToolUse", "SessionStart", "Stop"]);
    // 세션 시작 작업 기록 안내는 입구의 문을 지나고(세션 프로젝트 자리에서만), 다른 작업 기록 훅은 그대로(도식 8e)
    const cmds = (e: string) => (JSON.parse(fs.all[".claude/settings.local.json"]!).hooks[e] as { hooks: { command: string }[] }[]).flatMap((g) => g.hooks.map((h) => h.command));
    expect(cmds("SessionStart").filter((c) => c.includes(HOOK_SH))).toEqual([expect.stringMatching(hookRun(`"$CLAUDE_PROJECT_DIR"/.neuron/agent.mjs owned ${PACK}/`, "session-start"))]);
    expect(cmds("PostToolUse").filter((c) => c.includes(HOOK_SH))).toEqual([expect.stringMatching(hookRun(`"$CLAUDE_PROJECT_DIR"/${PACK}/`, "post-tool")), expect.stringMatching(hookRun("", "docs"))]);
    expect((await planProject(config, ports(fs, docs(1)))).changes).toEqual([]);
    expect((await checkProject(config, ports(fs, docs(1)))).ok).toBe(true);
  });

  it("옛 자리 폴더(.dna/)로 선 저장소는 apply가 새 폴더로 옮긴다: 지난 글을 이어 쓰고 옛 커밋 파일은 지우고 입구는 넘기기로, 두 번째는 바꿀 것이 없다(이름 neuron 3층 3b-2)", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    // 옛 판이 세운 모양: 새 폴더의 것을 옛 폴더에
    for (const p of Object.keys(fs.all).filter((p) => p.startsWith(".neuron/"))) { fs.all[p.replace(/^\.neuron\//, ".dna/")] = fs.all[p]!; delete fs.all[p]; }
    const made = fs.all[".dna/made.json"];
    const r = await applyProject(config, ports(fs, docs(1)));
    expect(r.changes.filter((c) => /^\.(dna|neuron)\//.test(c.path)).map((c) => `${c.kind} ${c.path}`).sort()).toEqual(["create .neuron/agent.mjs", "create .neuron/hook-shadow.json", "create .neuron/hook.mjs", "create .neuron/made.json", "delete .dna/made.json", "update .dna/agent.mjs", ...HOOK_PACK_FILES.map((f) => `create ${PACK}/${f}`)].sort());
    // 세션 파일(커밋하지 않는다)의 옛 것은 그대로 둔다: 도는 세션이 옛 길을 부를 수 있다
    expect(fs.all[".dna/hook.mjs"]).toBeDefined();
    expect(fs.all[".dna/agent.mjs"]).toContain('import "../.neuron/agent.mjs";');
    expect(fs.all[".dna/made.json"]).toBeUndefined();
    expect(fs.all[".neuron/made.json"]).toBe(made);
    expect((await planProject(config, ports(fs, docs(1)))).changes).toEqual([]);
    expect((await checkProject(config, ports(fs, docs(1)))).ok).toBe(true);
  });
  it("scope commit(dna 자리가 제 코드로 돌 때 문이 준다)이면 커밋하는 파일만 짓고, 세울 때 만드는 파일(입구·지시 글·훅)은 두거나 없으면 그대로 없다(입구가 commit unknown을 내지 않게, 2026-11-18 전화 대화 9d20dcd1c54b4bf7e913 차례 13)", async () => {
    const fs = memory({ ".neuron/agent.mjs": "// 받은 꾸러미가 지은 입구" });
    const r = await applyProject(config, ports(fs, docs(1)), [], undefined, "commit");
    expect(r.changes.map((c) => c.path).sort()).toEqual([".github/workflows/dna-update.yml", ".github/workflows/dna.yml", ".gitignore", ".neuron/made.json", ".npmrc"]);
    expect(fs.all[".neuron/agent.mjs"]).toBe("// 받은 꾸러미가 지은 입구");
    expect(fs.all[CLAUDE_LOCAL]).toBeUndefined();
    expect((await planProject(config, ports(fs, docs(1)), [], "commit")).changes).toEqual([]);
  });
  it("붙잡은 파일(dna 자리가 제 코드로 돈 prepare의 미리 보기)로 세우면 자리 파일은 그대로이고, 지을 글은 붙잡은 쪽에만 있다(소스로 지은 입구가 commit unknown을 냄, 2026-11-21 대화 954825ce2c0e625807ed)", async () => {
    const fs = memory({ ".neuron/agent.mjs": "// 받은 꾸러미가 지은 입구" });
    const before = { ...fs.all };
    const cap = captured(fs);
    const r = await prepareProject(config, ports(cap.files, docs(1)), {});
    expect(r.problems).toEqual([]);
    expect(fs.all).toEqual(before);
    expect(cap.written.get(CLAUDE_LOCAL)).toContain("의도");
    // 붙잡은 쪽은 쓴 글을 읽고 목록에도 낸다. 지운 것은 없고 목록에서도 빠진다
    expect(cap.files.read(CLAUDE_LOCAL)).toBe(cap.written.get(CLAUDE_LOCAL));
    expect(cap.files.list(".")).toContain(CLAUDE_LOCAL);
    cap.files.remove(".neuron/agent.mjs");
    expect([cap.files.read(".neuron/agent.mjs"), cap.files.list(".").includes(".neuron/agent.mjs"), fs.all[".neuron/agent.mjs"]]).toEqual([null, false, "// 받은 꾸러미가 지은 입구"]);
  });
  it("자리 prepare는 문서를 neuron에서만 읽어 지금 길과 같은 파일(입구·지시 글·훅)을 세우고, neuron이 막히면 지금 원천으로 돌아가지 않고 까닭을 남긴다", async () => {
    const seat = { ".neuron/agent.mjs": "// 받은 꾸러미가 지은 입구" };
    const now = memory({ ...seat }), viaNeuron = memory({ ...seat }), down = memory({ ...seat });
    const nowSeen: string[] = [];
    const nowDocs: DocSource = { read: async (id) => { nowSeen.push(id); return { ok: true, body: PRINCIPLES, revision: 1 }; } };
    expect((await prepareProject(config, ports(now, docs(1)), {})).problems).toEqual([]);
    const t: DrawTrace = { via: "neuron", fellBack: 0 };
    const r = await prepareProject(config, { ...ports(viaNeuron, null), docs: () => neuronPath(nowDocs, neuronTraced(docs(1), t)) }, {});
    expect([r.problems, viaNeuron.all, nowSeen, t]).toEqual([[], now.all, [], { via: "neuron", fellBack: 0 }]);
    const t2: DrawTrace = { via: "neuron", fellBack: 0 };
    const off: DocSource = { read: async () => ({ ok: false, error: "ECONNREFUSED", cause: "network" }) };
    const r2 = await prepareProject(config, { ...ports(down, null), docs: () => neuronPath(nowDocs, neuronTraced(off, t2)) }, {});
    expect(nowSeen).toEqual([]);
    expect(t2).toMatchObject({ via: "neuron", fallback: "unreachable" });
    expect(t2.fellBack).toBeGreaterThan(0);
    // 사본 층이 없으니(이 시험) 지난 사본도 없다: 지금 원천 글로 같은 파일을 세우지 않고 분명히 실패한다
    expect([r2.problems.length, down.all === now.all]).toEqual([1, false]);
    expect(r2.problems[0]).toContain("ECONNREFUSED");
  });
  it("graph는 검사가 본 것(세울 사본을 얹은 저장소)에서 짓는다: 사본이 없는 CI 클론에서도 의도·관계 이름·글·자리가 나온다(2026-11-09 디스크만 읽어 0개였던 일)", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    for (const path of Object.keys(fs.all).filter((p) => p.startsWith("intents/"))) delete fs.all[path];
    const { graph } = await checkProject(config, ports(fs, docs(1)));
    expect(graph.length).toBeGreaterThan(0);
    expect(graph.every((x) => !!x.text && !!x.source?.file.startsWith("intents/"))).toBe(true);
  });
  it("원천 키에 빠진 권한이 있으면 check가 막는다(알리기만 하면 쓸 때야 터진다, 2026-11-08)", async () => {
    const fs = memory();
    const withKey = (grants: object[]): DocSource => ({ ...docs(1), whoami: async () => ({ ok: true, key: { grants } }) as never });
    await applyProject(config, ports(fs, docs(1)));
    const r = await checkProject({ ...config, intent: { ...config.intent!, space: "prod" } }, ports(fs, withKey([{ ref: "prod", name: "p", can: ["write"] }])));
    expect(r.needs.find((n) => n.blocks)?.say).toContain("빠진 것");
    expect(r.ok).toBe(false);
  });
  it("원천이 데이터베이스(의도마다 행)여도 글 원천과 같은 사본·지시를 세우고, 칸이 스키마와 다르면 알린다", async () => {
    const fields = [{ name: "id", type: "text", required: true, unique: true, noDecrease: false }, { name: "종류", type: "select", required: true, unique: false, noDecrease: false, options: ["원칙", "개념", "명령", "규칙", "맥락"] }, { name: "판", type: "number", required: true, unique: false, noDecrease: true }, { name: "생성시각", type: "created_time", required: false, unique: false, noDecrease: false }] as const;
    const rows = [{ id: "r1", title: "사실만 저장한다", body: "— 왜: 어긋난다.", revision: 3, values: { id: "principle:data.facts-only", 종류: "원칙", 판: 1 } }];
    const db = (f: readonly (typeof fields)[number][]): DocSource => ({ read: async () => ({ ok: true, body: "원칙 글이에요.", revision: 1, fields: f, rows }) });
    const text = memory(), rowsFs = memory();
    await applyProject(config, ports(text, { read: async () => ({ ok: true, body: "원칙 글이에요.\n\n- **사실만 저장한다.** — 왜: 어긋난다. `principle:data.facts-only` · 판 1", revision: 1 }) }));
    const r = await applyProject(config, ports(rowsFs, db(fields)));
    expect(rowsFs.all["intents/principles.md"]).toBe(text.all["intents/principles.md"]);
    expect(rowsFs.all["AGENTS.md"]).toBe(text.all["AGENTS.md"]);
    expect(r.needs.filter((n) => n.by === "intent" && n.say.includes("칸"))).toEqual([]);
    const bad = await planProject(config, ports(rowsFs, db(fields.filter((f) => f.name !== "판"))));
    expect(bad.needs.some((n) => n.say.includes('칸 "판"이 없어요'))).toBe(true);
    // 공통 칸(생성시각)이 빠진 저장소 몫 원천은 알리고, apply가 \`dna fields\`로 더한다
    const noCreated = await planProject(config, ports(rowsFs, db(fields.filter((f) => f.name !== "생성시각"))));
    expect(noCreated.needs.filter((n) => n.say.includes('칸 "생성시각"이 없어요')).map((n) => n.run)).toEqual(["node .neuron/neuron.mjs fields"]);
  });
  it("원천의 판이 오르면 check는 막지도 들여올 것으로 알리지도 않는다(사본은 세울 때 원천에서, 받을 PR이 없다)", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const r = await checkProject(config, ports(fs, docs(2)));
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    // 세울 때 만드는 지시 글·사본은 check가 어긋남으로 보지 않는다(세션마다 원천에서 다시 세운다)
    expect(r.warnings.map((c) => c.path).filter((x) => x.startsWith("intents/"))).toEqual([]);
  });
  it("원천 데이터베이스의 행 판이 올라도 막지 않고, 판을 올리지 않고 바뀐 행은 지난 사본과 대조해 알린다", async () => {
    const fields = [{ name: "id", type: "text", required: true, unique: true, noDecrease: false }, { name: "종류", type: "select", required: true, unique: false, noDecrease: false }, { name: "판", type: "number", required: true, unique: false, noDecrease: true }] as const;
    const row = (id: string, title: string, body: string, rev: number) => ({ id: `r-${id}`, title, body, revision: 1, values: { id, 종류: "원칙", 판: rev } });
    const db = (rows: ReturnType<typeof row>[]): DocSource => ({ read: async () => ({ ok: true, body: "원칙 글이에요.", revision: 4, fields, rows }) });
    const base = [row("principle:data.facts-only", "사실만 저장한다", "— 왜: 어긋난다.", 1), row("principle:data.fixed-ids", "관계는 고정 id로", "— 왜: 끊긴다.", 1)];
    const fs = memory();
    await applyProject(config, ports(fs, db(base)));
    expect((await checkProject(config, ports(fs, db(base)))).ok).toBe(true);
    // 행 하나의 판이 올라 글이 바뀌었다(2026-11-03): 문서 판은 4 그대로
    const bumped = [base[0]!, row("principle:data.fixed-ids", "관계는 고정 id로", "— 왜: 조용히 끊긴다.", 2)];
    const ahead = await checkProject(config, ports(fs, db(bumped)));
    expect(ahead.errors).toEqual([]);
    expect(ahead.ok).toBe(true);
    expect(ahead.needs.some((n) => n.say.includes("판을 올리지 않고"))).toBe(false);
    // 새 행이 생기거나 행이 빠져도 앞선 것이다
    expect((await checkProject(config, ports(fs, db([...base, row("principle:data.one-meaning", "관계 하나에 뜻 하나", "— 왜: 헷갈린다.", 1)])))).ok).toBe(true);
    expect((await checkProject(config, ports(fs, db([base[0]!])))).ok).toBe(true);
    // 판은 그대로인데 글이 바뀌었다: 판을 올리지 않고 고친 것이라 그 행을 알린다(principle:meta.versioned)
    const silent = [base[0]!, row("principle:data.fixed-ids", "관계는 고정 id로", "— 왜: 조용히 끊긴다.", 1)];
    expect((await checkProject(config, ports(fs, db(silent)))).needs.filter((n) => n.say.includes("판을 올리지 않고")).map((n) => n.say)).toContainEqual(expect.stringMatching(/^원천 문서 principles\(d1\): .*principle:data\.fixed-ids/));
    // 지난 사본이 없는 곳(CI)은 대조할 것이 없다
    for (const x of Object.keys(fs.all).filter((x) => x.startsWith("intents/"))) delete fs.all[x];
    expect((await checkProject(config, ports(fs, db(silent)))).needs.some((n) => n.say.includes("판을 올리지 않고"))).toBe(false);
  });
  it("만든 판 표시: 옛 판이 만든 파일이 지금 판의 글과 다르면 알리기만 하고, 같은 판인데 다르면 손으로 고친 것으로 막는다", async () => {
    const at = (v: string) => (p: Ports): Ports => ({ ...p, bundled: { read: (x) => (x === "package.json" ? JSON.stringify({ version: v }) : null) } });
    const fs = memory();
    await applyProject(config, at("0.200.0")(ports(fs, docs(1))));
    const wf = ".github/workflows/dna.yml";
    expect(fs.all[wf]).toContain("(dna 0.200.0)");
    // 새 판(0.201.0)이 틀을 바꾼 것처럼: 0.200.0이 만든 파일의 글이 다르다 → 막지 않는다
    fs.all[wf] = `${fs.all[wf]!}# 0.200.0의 옛 틀\n`;
    const newer = await checkProject(config, at("0.201.0")(ports(fs, docs(1))));
    expect(newer.errors.map((c) => c.path)).not.toContain(wf);
    expect(newer.warnings.map((c) => c.path)).toContain(wf);
    // 같은 판(0.200.0)인데 다르면 손으로 고친 것이다
    expect((await checkProject(config, at("0.200.0")(ports(fs, docs(1))))).errors.map((c) => c.path)).toContain(wf);
    // 판만 오르고 글이 같으면 apply가 파일을 바꾸지 않는다
    const same = memory();
    await applyProject(config, at("0.200.0")(ports(same, docs(1))));
    expect((await planProject(config, at("0.201.0")(ports(same, docs(1))))).changes.map((c) => c.path)).not.toContain(wf);
  });
  it("만든 판 표시가 없는 파일(없는 파일·JSON)은 저장소의 실행기(옛 자리 폴더의 것도)에 적힌 판으로 가른다: 새 판이 처음 만드는 파일이 옛 판 저장소에 없어도 막지 않는다", async () => {
    const at = (v: string) => (p: Ports): Ports => ({ ...p, bundled: { read: (x) => (x === "package.json" ? JSON.stringify({ version: v }) : null) } });
    const fs = memory();
    await applyProject(config, at("0.200.0")(ports(fs, docs(1))));
    // 0.200.0이 옛 자리 폴더(.dna/)에 만든 것처럼: 실행기는 .dna/dna.mjs, 나머지 자리 파일도 .dna/ 아래(새 자리 .neuron/에는 아무것도 없다)
    const moved = Object.keys(fs.all).filter((x) => x.startsWith(".neuron/"));
    expect(moved).toContain(".neuron/neuron.mjs");
    for (const x of moved) { fs.all[x === ".neuron/neuron.mjs" ? ".dna/dna.mjs" : x.replace(/^\.neuron\//, ".dna/")] = fs.all[x]!; delete fs.all[x]; }
    const newer = await checkProject(config, at("0.201.0")(ports(fs, docs(1))));
    expect(newer.errors.map((c) => c.path)).toEqual([]);
    expect(newer.warnings.map((c) => c.path)).toContain(".neuron/neuron.mjs");
    // 같은 판이면 없는 것은 손으로 지운 것이다
    expect((await checkProject(config, at("0.200.0")(ports(fs, docs(1))))).errors.map((c) => c.path)).toContain(".neuron/neuron.mjs");
  });
  it("입구(.neuron/agent.mjs)는 만든 판을 머리와 사건의 dna 칸 자리에 함께 적고, 판을 모르면 dna 칸을 싣지 않는다(자리 package.json에 건 판으로 짐작하지 않는다)", async () => {
    const at = (v: string | null) => (p: Ports): Ports => ({ ...p, bundled: { read: (x) => (x === "package.json" && v ? JSON.stringify({ version: v }) : null) } });
    const dnaOf = (text: string) => { const built = /^const BUILT = (".*");$/m.exec(text)![1]!; const line = /^const dna = (.*);$/m.exec(text)![1]!; return new Function("BUILT", "return " + line)(JSON.parse(built)) as string | undefined; };
    const made = memory();
    await prepareProject(config, at("0.200.0")(ports(made, docs(1))), {});
    const agent = made.all[".neuron/agent.mjs"]!;
    expect(agent).toContain("neuron이 만든다 (dna 0.200.0).");
    expect(dnaOf(agent)).toBe("0.200.0");
    const unknown = memory();
    await prepareProject(config, at(null)(ports(unknown, docs(1))), {});
    expect(dnaOf(unknown.all[".neuron/agent.mjs"]!)).toBeUndefined();
  });
  it("저장소 없는 자리(bare)는 커밋할 곳이 없어 prepare가 실행기도 세우고, 저장소 자리는 실행기를 세션 몫으로 세우지 않는다", async () => {
    const at = (p: Ports): Ports => ({ ...p, bundled: { read: (x) => (x === "package.json" ? JSON.stringify({ version: "0.200.0" }) : null) } });
    const bare = memory();
    await prepareProject({ ...config, bare: true }, at(ports(bare, docs(1))), {});
    expect(bare.all[".neuron/neuron.mjs"]).toContain("(dna 0.200.0)");
    // 선언·CI가 없는 자리라 plan·apply·check를 말하지 않는다
    expect(bare.all[CLAUDE_LOCAL]).toContain("저장소 없이 프로젝트 id로 세웠어요");
    expect(bare.all[CLAUDE_LOCAL]).not.toContain("dna.config.ts");
    // 지시 글이 부르는 dna 명령은 모두 선언 없는 자리에서 돈다(2026-11-10: feedback·intent check를 말하는데 prepare·env만 돌았다)
    const told = memory();
    await prepareProject({ ...config, bare: true, feedback: { inbox: "11111111-2222-4333-8444-555555555555" } }, at(ports(told, docs(1))), {});
    const said = Object.values(told.all).flatMap((t) => [...t.matchAll(/node \.neuron\/neuron\.mjs ([a-z]+)(?: ([a-z]+))?/g)].map((m) => [m[1]!, m[2] ?? ""]));
    expect(said.map((w) => w[0])).toEqual(expect.arrayContaining(["prepare", "feedback"]));
    expect(said.filter((w) => !runsBare(w)).map((w) => w.join(" "))).toEqual([]);
    const repo = memory();
    await prepareProject(config, at(ports(repo, docs(1))), {});
    expect(repo.all[".neuron/neuron.mjs"]).toBeUndefined();
  });
  it("원천이 앞서 있어도 손으로 고친 커밋 파일은 어긋남으로 잡고, 세울 때 만드는 사본·지시는 잡지 않는다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    fs.all[".github/workflows/dna.yml"] = `${fs.all[".github/workflows/dna.yml"]!}# 손으로\n`; // 커밋한 만든 파일을 손으로
    fs.all[AGENTS_OVERRIDE] = fs.all[AGENTS_OVERRIDE]!.replace("사실만 저장한다", "사실만 저장해요"); // 세울 때 만드는 파일은 세울 때 다시 쓰여 어긋남이 아니다
    const r = await checkProject(config, ports(fs, docs(2)));
    expect(r.ok).toBe(false);
    expect(r.errors.map((c) => c.path)).toEqual([".github/workflows/dna.yml"]);
    // 사본도 세울 때 만드는 파일이라 손으로 고쳐도 어긋남이 아니고, 다음 세우기가 원천으로 덮는다
    const snap = memory();
    await applyProject(config, ports(snap, docs(1)));
    snap.all["intents/principles.md"] = snap.all["intents/principles.md"]!.replace("사실만 저장한다", "사실만 저장해요");
    expect((await checkProject(config, ports(snap, docs(1)))).errors).toEqual([]);
    await prepareProject(config, ports(snap, docs(1)), {});
    expect(snap.all["intents/principles.md"]).toContain("사실만 저장한다");
  });
  it("원천 키가 없으면 읽지 않은 채 이어 가지 않고 실패한다(2026-11-09 키 없는 graph가 의도 0개로 끝난 일)", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const before = { ...fs.all };
    const r = await applyProject(config, ports(fs, null));
    expect(r.unread?.join()).toContain(`원천 키(${config.intent!.source.keyEnv})가 없어요`);
    expect([r.changes, fs.all]).toEqual([[], before]);
    const c = await checkProject(config, ports(fs, null));
    expect([c.ok, c.graph, c.unread?.length]).toEqual([false, [], 1]);
  });
  it("선언이 틀리면 아무것도 쓰지 않는다", async () => {
    const fs = memory();
    const r = await applyProject({ ...config, project: { name: "" } }, ports(fs, docs(1)));
    expect(r.problems[0]).toContain("project.name");
    expect(fs.all).toEqual({});
  });
});

describe("일부만 쓰기", () => {
  it("의도만(작업 기록·CI 없이): 사본과 하네스마다 입구·훅·지시를 세운다(하네스는 고르지 않는다)", async () => {
    const fs = memory();
    const r = await applyProject({ project: { name: "lite" }, intent: config.intent }, ports(fs, docs(1)));
    expect(r.problems).toEqual([]);
    expect(Object.keys(fs.all).sort()).toEqual([".claude/settings.local.json", ".codex/hooks.json", ".gitignore", ".neuron/agent.mjs", ".neuron/hook-shadow.json", ".neuron/hook.mjs", ".npmrc", "AGENTS.override.md", CLAUDE_LOCAL, "intents/meta.md", "intents/principles.md"]);
  });
  it("작업 기록만(할 일 줄 켬): 원천 설정 없이 훅 묶음과 지시를 세운다", async () => {
    const fs = memory();
    const r = await applyProject({ project: { name: "lite" }, worklog: { tasks: true } }, ports(fs, null));
    expect(r.problems).toEqual([]);
    expect(Object.keys(fs.all).sort()).toEqual([".claude/settings.local.json", ".codex/hooks.json", ".neuron/hook.mjs", ".gitignore", ".npmrc", ...HOOK_PACK_FILES.map((f) => `${PACK}/${f}`), "AGENTS.override.md", CLAUDE_LOCAL].sort());
    expect(fs.all[CLAUDE_LOCAL]).not.toContain("의도");
    // 입구가 없는 저장소는 세션 프로젝트를 몰라 문 없이 예전처럼 돈다
    const start = (JSON.parse(fs.all[".claude/settings.local.json"]!).hooks.SessionStart as { hooks: { command: string }[] }[]).flatMap((g) => g.hooks.map((h) => h.command));
    expect(start).toEqual([expect.stringMatching(hookRun(`"$CLAUDE_PROJECT_DIR"/${PACK}/`, "session-start"))]);
  });
  it("CI는 켠 모듈이 읽는 비밀만 넘긴다", async () => {
    const without = memory();
    await applyProject({ project: { name: "lite" }, ci: { provider: "github" } }, ports(without, null));
    expect(without.all[".github/workflows/dna.yml"]).not.toContain("KEY:");
    const withIntent = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(withIntent, docs(1)));
    // 조직에 neuron이 있으면 CI는 원천을 neuron에서 NEURON_KEY로 읽고, 선언의 원천 키는 넘기지 않는다
    expect(withIntent.all[".github/workflows/dna.yml"]).toContain("NEURON_KEY: ${{ secrets.NEURON_KEY }}");
    expect(withIntent.all[".github/workflows/dna.yml"]).not.toContain("secrets.KEY }}");
  });
  it("새 판 받기(pull): 저장소가 스스로 dna update를 돌려 자기 저장소에 PR을 연다. update: false면 만들지 않는다", async () => {
    const fs = memory();
    const r = await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, inCi(ports(fs, docs(1))));
    const yml = fs.all[".github/workflows/dna-update.yml"]!;
    expect(yml).toContain('cron: "17 */12 * * *"');
    expect(yml).toContain('node .neuron/neuron.mjs update --out "$RUNNER_TEMP/dna"');
    expect(yml).toContain("NEURON_KEY: ${{ secrets.NEURON_KEY }}");
    expect(yml).toContain("persist-credentials: false");
    // 합치기만 해 보는 실행(workflow_run)은 묶음을 따로 둬 기다리던 새 판 받기를 취소하지 않는다(2026-11-09 v0.216.1 놓침)
    // 묶음은 일(job)에 둔다: 워크플로에 두면 일의 if로 건너뛸 커밋 상태 깨움도 묶음에 들어 기다리던 합치기 실행을 밀어낸다(2026-11-12)
    expect(yml).toContain(`    concurrency:\n      group: "dna-update-\${{ (github.event_name != 'workflow_run' && github.event_name != 'status' && github.event_name != 'check_suite') && 'pull' || 'merge' }}"\n      cancel-in-progress: false\n`);
    expect(yml).not.toMatch(/^concurrency:/m);
    // 커밋 상태(status, 예: 리뷰 App)는 워크플로가 아니라 workflow_run으로 못 깬다: 초록으로 적히면 합치기만 해 본다(2026-11-12). 새 판 가지에 든 커밋의 초록만
    expect(yml).toContain(", status: {}, check_suite: { types: [completed] } }");
    // App이 낸 검사 묶음(check_suite)도 끝나면 깨운다: 검사마다 깨우니 합치기는 오래 기다리지 않는다(2026-11-16 Actions 분). 새 판 가지의 묶음만
    // 워크플로·검사 묶음 깨움은 통과(초록·건너뜀·중립)로 끝났을 때만 일을 띄운다: 빨강·취소면 합치기 단계도 합치지 않는다(2026-11-16 marketing 깨움 절반이 취소)
    expect(yml).toContain("    if: (github.event_name != 'status' || (github.event.state == 'success' && contains(github.event.branches.*.name, 'dna/update'))) && (github.event_name != 'check_suite' || (github.event.check_suite.head_branch == 'dna/update' && contains(fromJSON('[\"success\",\"skipped\",\"neutral\"]'), github.event.check_suite.conclusion))) && (github.event_name != 'workflow_run' || contains(fromJSON('[\"success\",\"skipped\",\"neutral\"]'), github.event.workflow_run.conclusion))");
    // App 토큰으로만 밀고 PR을 연다(GITHUB_TOKEN PR에는 CI가 돌지 않아 스스로 못 합친다): App 비밀이 없으면 GITHUB_TOKEN으로 바꾸지 않고 실패하고, check가 막는다(2026-11-09)
    expect(yml).not.toContain("if: env.DNA_APP_ID != ''");
    expect(yml).not.toContain("|| github.token");
    expect(yml).toContain("::error::환경 dna-app(기본 가지만)의 비밀 DNA_APP_ID·DNA_APP_KEY(dna GitHub App)가 없어요");
    // App 열쇠는 기본 가지에서 도는 일만 받는다(환경 dna-app): 저장소 비밀이면 PR 가지의 워크플로가 열쇠로 봇인 척 밀 수 있다(2026-11-14)
    expect(yml).toContain("    environment: dna-app\n");
    expect(jobsReadingAppKeyOutsideEnvironment(yml)).toEqual([]);
    expect(yml).toContain("uses: actions/create-github-app-token@");
    expect(yml).toContain("GH_TOKEN: ${{ steps.app.outputs.token }}");
    expect(yml.indexOf("dna App 비밀 확인")).toBeLessThan(yml.indexOf("create-github-app-token"));
    expect(yml.indexOf("create-github-app-token")).toBeLessThan(yml.indexOf("PR 열기"));
    expect(r.needs.find((n) => n.say.includes("DNA_APP_KEY"))?.blocks).toBe(true);
    // PR 검사 일은 App 비밀을 받지 않는다(환경 dna-app에만 있다). 넘겨받았다고 밝히지 않으니 check가 App이 없다고 하지 않는다(2026-11-03 이식한 저장소의 헛 사람 할 일)
    const check = fs.all[".github/workflows/dna.yml"]!;
    const checkJob = check.slice(check.indexOf("  check:"), check.indexOf("  app:"));
    expect(checkJob).not.toContain("DNA_APP");
    expect(checkJob).not.toContain("create-github-app-token");
    // 비밀이 있어도 App이 이 저장소에 설치되지 않으면 새 판이 오지 않았다(2026-11-09 새 저장소 원클릭): main에 밀 때 같은 길(App 토큰 받기)로 설치를 확인한다. PR 가지의 일은 열쇠에 닿지 않는다
    const appJob = check.slice(check.indexOf("  app:"));
    expect(appJob).toContain("    if: github.event_name == 'push'\n");
    expect(appJob).toContain("    environment: dna-app\n");
    expect(appJob).toContain("dna App 설치 확인");
    expect(appJob.indexOf("dna App 설치 확인")).toBeLessThan(appJob.indexOf("create-github-app-token"));
    expect(appJob).toContain("if: steps.app.outcome == 'failure'");
    expect(jobsReadingAppKeyOutsideEnvironment(check)).toEqual([]);
    // 비밀은 넘겨받았다고 밝힌 일에서만 판단한다: check 일은 넘겨받는 비밀 이름을 적고, 밝히지 않은 곳(세션·직접 만든 CI)은 없다고 하지 않는다(2026-11-06 이식한 저장소 CI의 거짓 "DNA_APP_ID를 넣어요")
    expect(checkJob).toContain('DNA_SECRETS: "DNA_NPM_TOKEN,NEURON_KEY"');
    expect((await planProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(memory(), docs(1)))).needs.some((n) => n.say.includes("DNA_APP_KEY"))).toBe(false);
    const withApp = { ...ports(fs, docs(1)), secrets: (n: string) => n === "NEURON_KEY" || n === "DNA_APP_ID" };
    expect((await planProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, withApp)).needs.some((n) => n.say.includes("DNA_APP_KEY"))).toBe(false);
    // 지난번 새 판 PR이 머리 검사 모두 초록이면 그 머리 그대로 합치고, 이번 예약은 거기서 멈춘다. merge: false면 합치지 않는다
    expect(yml).toContain("--match-head-commit");
    expect(yml.indexOf("초록인 새 판 PR 합치기")).toBeLessThan(yml.indexOf("neuron 새 판 받기"));
    expect(yml.match(/if: env\.MERGED != '1'/g)).toHaveLength(2);
    // 새 판 PR의 다른 워크플로가 끝나면 깨어나 합치기만 해 본다(예약 4시간을 기다리지 않는다, 2026-11-03). 새 판 받기·PR 다시 밀기는 하지 않는다(검사가 끝없이 다시 돈다)
    expect(yml).toContain('workflow_run: { workflows: ["dna"], types: [completed], branches: [dna/update] }');
    // 새 판이 나가면 판 내기가 repository_dispatch(dna-release)로 바로 깨운다(2026-11-09). 예약은 놓쳤을 때의 그물. 이 길은 새 판 받기까지 한다
    expect(yml).toContain("repository_dispatch: { types: [dna-release] }");
    expect(yml).toContain('schedule: [{ cron: "17 */12 * * *" }]');
    expect(yml.match(/if: env\.MERGED != '1' && github\.event_name != 'workflow_run' && github\.event_name != 'status' && github\.event_name != 'check_suite'/g)).toHaveLength(2);
    // 마지막 단계는 일의 끝을 재고 이 기계에 쌓인 재기를 보낸다(CI 기계는 사라진다). 실패해도 일은 그대로, 꾸러미가 없는 workflow_run에선 돌지 않는다
    expect(yml).toContain("node .neuron/neuron.mjs ci update --outcome ${{ job.status }} ${{ env.MERGED == '1' && '--merged' || '' }}");
    expect(yml).toContain("if: always() && github.event_name != 'workflow_run' && github.event_name != 'status' && github.event_name != 'check_suite'\n        continue-on-error: true");
    expect(check).toContain("node .neuron/neuron.mjs ci check --outcome ${{ job.status }}");
    expect(check.indexOf("node .neuron/neuron.mjs check")).toBeLessThan(check.indexOf("ci check"));
    expect(mergeStep(yml)).not.toContain("workflow_run");
    // 처음 apply로 dna.yml이 생겨도 다음 check는 같은 글이다(만든 check 워크플로 이름은 파일이 없어도 넣는다)
    expect((await checkProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(fs, docs(1)))).changes.map((c) => c.path)).not.toContain(".github/workflows/dna-update.yml");
    // 검사는 GITHUB_TOKEN(checks·statuses·actions 읽기)으로 읽는다(2026-11-03: App 토큰으로 읽어 늘 비었고, actions 읽기가 없어 gh pr checks가 멈췄다).
    // 못 읽으면 합치지 않고 새 판 받기는 이어 한 뒤 마지막 단계에서 실패한다(멈춘 채 새 판을 못 받던 일)
    expect(yml).toContain("checks: read, statuses: read, actions: read");
    expect(yml.indexOf("검사를 못 읽었으면 실패")).toBeGreaterThan(yml.indexOf("PR 열기"));
    expect(yml).toContain("if: env.READ_FAILED == '1'");
    const step = mergeStep(yml);
    const run = (checks: string | null) => runStep(step, checks);
    expect(run(null)).toMatchObject({ code: 0, merged: false });
    expect(run("pass skipping")).toMatchObject({ code: 0, merged: true, pending: false, readWith: "read-token" });
    expect(run("pass pending")).toMatchObject({ code: 0, merged: false });
    // 깨어났을 때 기다리는 중이던 검사가 곧 끝나면 그 실행에서 합친다(2026-11-04), 빨강이면 기다리지 않는다.
    // 다시 보기는 한 번만, 1분 안에서(분은 일마다 올림이라 1분씩 네 번 기다리면 깨움마다 분이 들었다, 2026-11-16): 더 늦게 끝나는 검사는 그 검사의 깨움이 합친다
    expect(runStep(step, ["pass pending", "pass"])).toMatchObject({ code: 0, merged: true });
    expect(runStep(step, ["pass pending", "pass pending", "pass"])).toMatchObject({ code: 0, merged: false, pending: true });
    expect(step).toContain('sleep "${DNA_MERGE_WAIT:-20}"');
    expect(runStep(step, ["fail pass", "pass"])).toMatchObject({ code: 0, merged: false });
    expect(run("")).toMatchObject({ code: 0, merged: false });
    // dna가 만드는 파일 목록(.neuron/made.json): apply가 쓴 파일(세울 때 만드는 것 포함)은 모두 목록의 경로에 맞는다. 바깥은 새 판 PR이 목록 안만 바꿨나를 경로로 가른다(2026-11-12)
    // 세울 때 만드는 세션 자리는 untracked(git에서 빼기만 dna 몫)로 따로 둔다: 그 자리에 더한 파일은 dna check가 보지 않아 dna 몫으로 통과시키면 안 된다(2026-11-12 물음)
    const made = JSON.parse(fs.all[MADE_FILE]!) as { format: number; paths: string[]; untracked: string[] };
    expect(made.format).toBe(1);
    const hit = (globs: readonly string[]) => (f: string) => globs.some((g) => /[*?{]/.test(g) ? globRegex(g).test(f) : f === g || f.startsWith(`${g}/`));
    expect(Object.keys(fs.all).filter((f) => !hit([...made.paths, ...made.untracked])(f))).toEqual([]);
    expect(made.paths).toEqual(expect.arrayContaining([MADE_FILE, ".github/workflows/dna-update.yml", ".gitignore", ".neuron/recheck.json"]));
    expect(made.untracked).toContain(".neuron/hook.mjs");
    expect(made.paths.filter(hit(made.untracked))).toEqual([]);
    expect(hit([...made.paths, ...made.untracked])("src/app.ts")).toBe(false);
    const manual = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", update: { merge: false } } }, ports(manual, docs(1)));
    expect(manual.all[".github/workflows/dna-update.yml"]).not.toContain("gh pr merge");
    expect(manual.all[".github/workflows/dna-update.yml"]).not.toContain("status: {}");
    const off = memory();
    await applyProject({ project: { name: "lite" }, ci: { provider: "github", update: false } }, ports(off, null));
    expect(off.all[".github/workflows/dna-update.yml"]).toBeUndefined();
    expect(off.all[MADE_FILE]).toBeUndefined();
    expect(off.all[".github/workflows/dna.yml"]).not.toContain("dna App 설치 확인");
  }, 20_000); // 세우기 세 번과 합치기 단계를 진짜 bash로 여러 번 돌린다: 혼자서 4초 남짓이라 다른 시험과 함께 돌면 기본 5초를 넘는다(2026-11-29 검사 바닥)
  it("check: false면 dna.yml을 만들지 않고(저장소가 제 CI에서 dna check) 새 판 받기만 둔다", async () => {
    const fs = memory();
    const r = await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", check: false } }, inCi(ports(fs, docs(1))));
    expect(fs.all[".github/workflows/dna.yml"]).toBeUndefined();
    expect(fs.all[".github/workflows/dna-update.yml"]).toContain("dna update");
    expect(r.needs.some((n) => n.say.includes("DNA_NPM_TOKEN"))).toBe(true);
    const none = memory();
    const r2 = await applyProject({ project: { name: "lite" }, ci: { provider: "github", check: false, update: false } }, ports(none, null));
    expect(Object.keys(none.all).filter((f) => f.startsWith(".github/"))).toEqual([]);
    expect(r2.needs.some((n) => n.by === "ci")).toBe(false);
  });
  it("CI 파일의 ${{ }}는 흐름 모양 { } 안에 두지 않는다(YAML이 깨져 GitHub이 워크플로를 읽지 못한다)", async () => {
    const fs = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(fs, docs(1)));
    const yml = fs.all[".github/workflows/dna.yml"]!;
    for (const f of [yml, fs.all[".github/workflows/dna-update.yml"]!]) expect(f.split("\n").filter((l) => /\{[^}]*\$\{\{/.test(l))).toEqual([]);
    // 따옴표 없는 한 줄 값에 ": "가 있으면 YAML이 그것을 키로 읽어 워크플로가 깨진다(2026-11-09 0.213.0 App 설치 확인 단계)
    for (const f of [yml, fs.all[".github/workflows/dna-update.yml"]!]) expect(f.split("\n").filter((l) => /^\s*(- )?[\w-]+: [^'"|>{\[#].*: /.test(l) && !/^\s*#/.test(l))).toEqual([]);
    for (const f of [yml, fs.all[".github/workflows/dna-update.yml"]!]) expect(f).toContain("DNA_NPM_TOKEN: ${{ secrets.DNA_NPM_TOKEN }}");
    // dna는 레지스트리에서만 받는다: GitHub 저장소 토큰 길은 없다(v0.51.0)
    for (const f of [yml, fs.all[".github/workflows/dna-update.yml"]!]) expect(f).not.toContain("DNA_GIT_TOKEN");
    // 검사 일은 checkout의 GITHUB_TOKEN을 남기지 않는다
    expect(yml).toContain("persist-credentials: false");
  });
  it("CI는 액션을 커밋 해시로 고정하고, 레지스트리 토큰은 일 전체가 아니라 그 토큰을 쓰는 단계에만 준다(의존성 설치 스크립트가 읽지 못하게)", async () => {
    const fs = memory({ "package.json": "{}" });
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(fs, docs(1)));
    for (const f of [fs.all[".github/workflows/dna.yml"]!, fs.all[".github/workflows/dna-update.yml"]!]) {
      const lines = f.split("\n");
      // 액션은 40자 커밋 해시로만
      for (const l of lines.filter((x) => /^\s+(- )?uses: /.test(x))) expect(l).toMatch(/uses: [\w./-]+@[0-9a-f]{40}( #|$)/);
      // 일 단위(들여쓰기 6칸) env에는 레지스트리 토큰이 없다
      expect(lines.some((l) => /^ {6}DNA_NPM_TOKEN:/.test(l))).toBe(false);
      // 토큰을 받는 내려받기는 스크립트 없이, 스크립트는 토큰 없는 다음 단계에서
      const ci = lines.indexOf("      - run: npm ci --ignore-scripts");
      expect(ci).toBeGreaterThan(-1);
      expect(lines.slice(ci + 1, ci + 4).join("\n")).toMatch(/^ {8}(if: .*\n {8})?env:\n {10}DNA_NPM_TOKEN:/);
      const rebuild = lines.findIndex((l) => l.startsWith("      - run: npm rebuild"));
      expect(rebuild).toBeGreaterThan(ci);
      const next = lines.findIndex((l, i) => i > rebuild && l.startsWith("      - "));
      expect(lines.slice(rebuild + 1, next).join("\n")).not.toContain("DNA_NPM_TOKEN");
    }
  });
  it("빚은 저장하지 않는다: 예전 기준선 파일은 apply가 걷고, 엄격해진 날이 없는 검사의 오류는 check가 막는다", async () => {
    const c = defineConfig({ project: { name: "lite" }, context: { budget: 3000 } });
    const fs = memory({ "AGENTS.md": "가".repeat(5000), ".dna/baseline.json": JSON.stringify({ debts: { "context.size:agents-md": { at: 99999, since: "2026-11-08" } } }) });
    await applyProject(c, ports(fs, null));
    expect(fs.all[".dna/baseline.json"]).toBeUndefined();
    expect((await checkProject(c, ports(fs, null))).ok).toBe(false);
  });
  it("Mac 자체 러너: 잠금·캐시 스크립트를 세우고, check가 GitHub macOS 러너 잡을 막는다", async () => {
    const c = defineConfig({ project: { name: "lite" }, runner: { mac: { label: "mac-ci" } } });
    const fs = memory({ ".github/workflows/ci.yml": "on: pull_request\njobs:\n  ios:\n    runs-on: macos-26\n" });
    await applyProject(c, ports(fs, null));
    expect(fs.all[".neuron/runner/slot.sh"]).toContain("flock");
    expect(fs.all[AGENTS_OVERRIDE]).toContain("runs-on: [self-hosted, mac-ci]");
    const r = await checkProject(c, ports(fs, null));
    expect(r.ok).toBe(false);
    expect(r.reports.find((x) => x.by === "runner")!.findings[0]!.say).toContain("ios");
    fs.all[".github/workflows/ci.yml"] = "on: pull_request\njobs:\n  ios:\n    runs-on: [self-hosted, mac-ci]\n    timeout-minutes: 20\n";
    expect((await checkProject(c, ports(fs, null))).ok).toBe(true);
  });
  it("package.json이 없는 자리(Node가 아닌 저장소): CI가 npm ci 없이 실행기만으로 검사하고 새 판을 받는다(도식 8b)", async () => {
    const fs = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(fs, docs(1)));
    for (const f of [fs.all[".github/workflows/dna.yml"]!, fs.all[".github/workflows/dna-update.yml"]!]) {
      expect(f).not.toContain("npm ci");
      expect(f).not.toContain("npm rebuild");
      expect(f).not.toContain("cache: npm");
      expect(f).toMatch(/with: \{ node-version: \d+ \}/);
    }
    expect(fs.all[".github/workflows/dna.yml"]).toContain("run: node .neuron/neuron.mjs check");
    expect(fs.all[".github/workflows/dna-update.yml"]).toContain("run: node .neuron/neuron.mjs update");
  });
  it("CI 비용: 모든 잡에 시간 한도, npm 캐시, PR에 새로 푸시하면 앞선 dna 검사를 멈춘다", async () => {
    const fs = memory({ "package.json": "{}" });
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(fs, docs(1)));
    const check = fs.all[".github/workflows/dna.yml"]!;
    const update = fs.all[".github/workflows/dna-update.yml"]!;
    for (const f of [check, update]) {
      const jobs = f.split("\n").filter((l) => /^  \w[\w-]*:$/.test(l)).length;
      expect(f.split("\n").filter((l) => /^    timeout-minutes: \d+$/.test(l))).toHaveLength(jobs);
      expect(f).toContain("cache: npm");
      expect(f).toMatch(/^ *concurrency:/m);
    }
    expect(check).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
    expect(update).toContain("cancel-in-progress: false");
  });
  it("CI 비용: Linux 일의 러너는 저장소 변수가 고르고(없으면 GitHub 러너), App 열쇠를 쥔 일은 따로 고른다", async () => {
    // @intent principle:code.ports-adapters@1
    const fs = memory({ "package.json": "{}" });
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(fs, docs(1)));
    const runsOn = (f: string) => f.split("\n").filter((l) => /^    runs-on:/.test(l));
    expect(runsOn(fs.all[".github/workflows/dna.yml"]!)).toEqual([
      "    runs-on: ${{ vars.LINUX_RUNNER || 'ubuntu-latest' }}",
      "    runs-on: ${{ vars.LINUX_RUNNER_TRUSTED || 'ubuntu-latest' }}",
    ]);
    expect(runsOn(fs.all[".github/workflows/dna-update.yml"]!)).toEqual(["    runs-on: ${{ vars.LINUX_RUNNER_TRUSTED || 'ubuntu-latest' }}"]);
  });
  it("프로젝트 규칙(agentRules)은 원칙과 다른 칸으로 지시에 싣고, 원칙과 겹치게 적으면 막는다", async () => {
    const rules = "이 저장소의 규칙이에요.\n\n## 규칙\n\n### 원천에서 고친다\n`rule:dna.fix-at-source` · 판 1\n\n고친다.";
    const d: DocSource = { read: async (id) => ({ ok: true, body: id === "r1" ? rules : PRINCIPLES, revision: 1 }) };
    const intent = { ...config.intent!, docs: [...config.intent!.docs, { topic: "dna", doc: "r1" }], agentRules: ["dna"] };
    const fs = memory();
    const r = await applyProject({ ...config, intent }, ports(fs, d));
    expect(r.problems).toEqual([]);
    expect(fs.all[AGENTS_OVERRIDE]).toContain("## 원칙: principles (판 1)");
    expect(fs.all[AGENTS_OVERRIDE]).toContain("## 프로젝트 규칙: dna (판 1)");
    expect(fs.all[AGENTS_OVERRIDE]).toContain("원천에서 고친다");
    const bad = await planProject({ ...config, intent: { ...intent, agentRules: ["principles"] } }, ports(memory(), d));
    expect(bad.problems.join()).toContain("다른 층");
  });
  it("메타 규칙은 선언 없이 늘 싣고 맨 앞에 두며, 선언에 적으면 막는다. 프로젝트 규칙이 없으면 할 것으로 알린다", async () => {
    const fs = memory();
    const r = await applyProject(config, ports(fs, docs(1)));
    const agents = fs.all[AGENTS_OVERRIDE]!;
    expect(agents.indexOf("## 메타 규칙: meta (판 1)")).toBeGreaterThan(-1);
    expect(agents.indexOf("## 메타 규칙")).toBeLessThan(agents.indexOf("## 원칙: principles"));
    expect(r.needs.some((n) => n.say.includes("프로젝트 규칙 문서가 없어요"))).toBe(true);
    const bad = await planProject({ ...config, intent: { ...config.intent!, docs: [...config.intent!.docs, { topic: "meta", doc: "x" }] } }, ports(memory(), docs(1)));
    expect(bad.problems.join()).toContain("메타 규칙");
  });
  it("도구 설정은 그 도구가 검사한다", async () => {
    const spec = { id: "t", platform: "P", commands: [{ name: "go", say: "가요", approval: "none" as const }], settingsProblems: (s: unknown) => (s ? [] : ["설정이 없어요"]) };
    const r = await planProject({ project: { name: "lite" }, tools: { t: null } }, ports(memory(), null), [spec]);
    expect(r.problems).toEqual(["tools.t: 설정이 없어요"]);
    const fs = memory();
    await applyProject({ project: { name: "lite" }, tools: { t: {} } }, ports(fs, null), [spec]);
    expect(JSON.parse(fs.all[".claude/settings.local.json"]!).permissions.allow).toContain("Bash(node .neuron/neuron.mjs tool t go:*)");
  });
});

describe("원천 키 만료", () => {
  const withLeft = (left: number | null): DocSource => ({ ...docs(1), daysLeft: async () => left });
  it("14일 안이면 사람 할 일로 알리고 check는 막지 않는다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const r = await checkProject(config, ports(fs, withLeft(5)));
    expect(r.ok).toBe(true);
    expect(r.needs.some((n) => n.who === "human" && n.say.includes("5일 뒤 끝나요"))).toBe(true);
  });
  it("넉넉하거나 끝나지 않는 키는 알리지 않는다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    for (const left of [30, null]) expect((await checkProject(config, ports(fs, withLeft(left)))).needs.some((n) => n.say.includes("끝나요"))).toBe(false);
  });
});

describe("주인인 원천을 고칠 수 있나(owns)", () => {
  const owning = { ...config, intent: { ...config.intent!, dir: ".dna/intents", owns: ["meta"] } };
  it("주인인 전역 문서는 꾸러미 사본(intents/)을 커밋해 싣고, 원천이 앞서도 막지 않는다", async () => {
    const fs = memory();
    await applyProject(owning, ports(fs, docs(1)));
    expect(readSnapshot(fs.all["intents/meta.md"]!)?.revision).toBe(1);
    expect(fs.all[".dna/intents/meta.md"]).toBe(fs.all["intents/meta.md"]);
    const ahead = await checkProject(owning, ports(fs, docs(2)));
    expect(ahead.errors).toEqual([]);
    expect(ahead.warnings.map((c) => c.path)).toContain("intents/meta.md");
  });
  it("세울 때 만드는 사본 폴더가 꾸러미 사본 자리와 같으면 막는다", async () => {
    const r = await planProject({ ...owning, intent: { ...owning.intent, dir: "intents" } }, ports(memory(), docs(1)));
    expect(r.needs.some((n) => n.blocks && n.say.includes("꾸러미 사본 자리"))).toBe(true);
  });
  const withWritable = (w: boolean | undefined): DocSource => ({ ...docs(1), writable: async () => w });
  it("이 키로 못 고치면 사람 할 일로 알리고 check는 막지 않는다", async () => {
    const fs = memory();
    await applyProject(owning, ports(fs, docs(1)));
    const r = await checkProject(owning, ports(fs, withWritable(false)));
    expect(r.ok).toBe(true);
    expect(r.needs.some((n) => n.who === "human" && n.say.includes("고칠 수 없어요"))).toBe(true);
  });
  it("고칠 수 있거나 원천이 알려 주지 않으면 알리지 않는다", async () => {
    const fs = memory();
    await applyProject(owning, ports(fs, docs(1)));
    for (const w of [true, undefined]) expect((await checkProject(owning, ports(fs, withWritable(w)))).needs.some((n) => n.say.includes("고칠 수 없어요"))).toBe(false);
  });
  it("주인이 아닌 저장소는 묻지 않는다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    expect((await checkProject(config, ports(fs, withWritable(false)))).needs.some((n) => n.say.includes("고칠 수 없어요"))).toBe(false);
  });
  it("지시 글: 손으로 쓴 CLAUDE.md가 AGENTS.md와 같은 문장을 실으면, 상한을 넘으면 check가 막고 기본보다 큰 상한은 까닭을 받는다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    expect((await checkProject(config, ports(fs, docs(1)))).ok).toBe(true);
    // 사람이 CLAUDE.md에 세울 때 만드는 지시 글(CLAUDE.local.md)의 문장을 다시 옮겨 적었다: Claude는 둘을 함께 싣는다
    const copied = fs.all[CLAUDE_LOCAL]!.split("\n").find((l) => l.includes("손으로 고치지 않아요"))!;
    fs.all["CLAUDE.md"] = `# 사람\n\n${copied}\n`;
    fs.all["AGENTS.md"] = "# 사람\n\n사실만 저장한다. 이 문장은 사람이 손으로 AGENTS.md에 적은 꽤 긴 설명 글이에요.\n";
    const dup = await checkProject(config, ports(fs, docs(1)));
    expect(dup.reports.find((x) => x.by === "context")!.findings.some((l) => l.say.includes(`CLAUDE.md와 ${CLAUDE_LOCAL}`))).toBe(true);
    const small = await checkProject({ ...config, context: { budget: 100 } }, ports(memory({ ...fs.all }), docs(1)));
    expect(small.reports.find((x) => x.by === "context")!.findings.some((l) => l.say.includes("상한 100자"))).toBe(true);
    expect((await checkProject({ ...config, context: { budget: 99_999 } }, ports(fs, docs(1)))).problems).toEqual([expect.stringContaining("context.why")]);
  });
  it("세션마다 실리는 의도 수: 선언의 context.maxListed가 상한이 되고, 기본보다 크면 까닭을 받는다", async () => {
    // @intent rule:dna.context-size@1
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    expect((await checkProject(config, ports(fs, docs(1)))).reports.find((x) => x.by === "context")!.summary).toContain("세션마다 실리는 의도 1개(상한 100:");
    const declared = await checkProject({ ...config, context: { maxListed: 1 } }, ports(fs, docs(1)));
    expect(declared.reports.find((x) => x.by === "context")!.summary).toContain("세션마다 실리는 의도 1개(상한 1:");
    expect(declared.ok).toBe(true);
    expect((await checkProject({ ...config, context: { maxListed: 150 } }, ports(fs, docs(1)))).problems).toEqual([expect.stringContaining("context.maxListed")]);
    expect((await checkProject({ ...config, context: { maxListed: 150, why: "전역 원칙이 늘어 몫이 찼다" } }, ports(fs, docs(1)))).problems).toEqual([]);
    expect((await checkProject({ ...config, context: { maxListed: 0 } }, ports(fs, docs(1)))).problems).toEqual([expect.stringContaining("0보다 큰 정수")]);
  }, 20_000); // 합치기 단계를 진짜 bash로 여러 번 돌린다(가짜 gh): 다른 시험과 함께 돌면 기본 5초를 넘는다
  it("새 판이 나와 깨웠는데(repository_dispatch) 새 판 PR의 검사가 아직 돌면 다시 밀지 않는다: 밀면 그 저장소 CI가 처음부터 다시 돈다(2026-11-16 하루 21판 × 9곳). 예약·손으로 돌린 것은 늘 민다", async () => {
    const fs = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, inCi(ports(fs, docs(1))));
    const yml = fs.all[".github/workflows/dna-update.yml"]!;
    const push = (event: string, pending: boolean) => runPush(stepRun(yml, "PR 열기").replace("${{ github.event_name }}", event), pending);
    expect(push("repository_dispatch", true)).toEqual({ code: 0, pushed: false });
    expect(push("repository_dispatch", false)).toEqual({ code: 0, pushed: true });
    expect(push("schedule", true)).toEqual({ code: 0, pushed: true });
  }, 20_000); // 실제 bash·Git 프로세스 세 번의 완료를 기다린다. 기본 5초는 병렬 실행에서 부족하다.
  it("훅 묶음을 받지 못하면 저장소에 깔린 hooks.json으로 훅을 단다", async () => {
    const fs = memory({ [`${PACK}/${TOOL.hooksFile}`]: PACK_HOOKS });
    const offline: Ports = { ...ports(fs, docs(1)), remote: { get: async () => null } };
    await applyProject(config, offline);
    expect(Object.keys(JSON.parse(fs.all[".claude/settings.local.json"]!).hooks).sort()).toEqual(["InstructionsLoaded", "PostToolUse", "PreToolUse", "SessionStart", "Stop"]);
  });
});

/** 만든 dna-update.yml에서 "초록인 새 판 PR 합치기" 단계의 run 글 */
const mergeStep = (yml: string): string => stepRun(yml, "초록인 새 판 PR 합치기");
/** 만든 워크플로에서 이름이 name인 단계의 run 글 */
function stepRun(yml: string, name: string): string {
  const lines = yml.split("\n");
  const at = lines.findIndex((l) => l.includes(`name: ${name}`));
  const start = lines.findIndex((l, i) => i > at && l.trim() === "run: |");
  const body: string[] = [];
  for (const l of lines.slice(start + 1)) { if (!l.startsWith("          ")) break; body.push(l.slice(10)); }
  return body.join("\n");
}
/** 그 단계를 가짜 gh로 돌린다: checks가 null이면 gh pr checks가 실패한다 */
function runStep(step: string, checks: string | null | string[]): { code: number; merged: boolean; pending: boolean; readWith?: string } {
  const dir = mkdtempSync(join(tmpdir(), "dna-merge-"));
  try {
    const gh = `#!/bin/bash
case "$1 $2" in
  "pr view") echo abc123;;
  "pr checks") echo "$GH_TOKEN" > "${dir}/read"; ${checks === null ? 'echo "HTTP 403: Resource not accessible by integration" >&2; exit 1' : Array.isArray(checks) ? `n=$(cat "${dir}/n" 2>/dev/null || echo 0); case "$*" in *name,bucket*) ;; *) echo $((n+1)) > "${dir}/n";; esac; set -- ${checks.map((c) => `"${c}"`).join(" ")}; shift $((n < $# - 1 ? n : $# - 1)); echo "$1"` : `echo "${checks}"`};;
  "pr merge") touch "${dir}/merged";;
esac
`;
    writeFileSync(join(dir, "gh"), gh, { mode: 0o755 });
    const r = spawnSync("bash", ["-e", "-c", step], { env: { PATH: `${dir}:${process.env.PATH}`, GH_TOKEN: "app-token", READ_TOKEN: "read-token", GITHUB_REPOSITORY: "o/r", GITHUB_ENV: join(dir, "env"), DNA_MERGE_WAIT: "0" }, encoding: "utf8" });
    return { code: r.status ?? 1, merged: existsSync(join(dir, "merged")), pending: existsSync(join(dir, "env")) && readFileSync(join(dir, "env"), "utf8").includes("PENDING=1"), ...(existsSync(join(dir, "read")) ? { readWith: readFileSync(join(dir, "read"), "utf8").trim() } : {}) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** "PR 열기" 단계를 가짜 git·gh로 돌린다: 바뀐 것이 있고, 앞 단계가 검사 기다림(PENDING)을 남겼는지 */
function runPush(step: string, pending: boolean): { code: number; pushed: boolean } {
  const dir = mkdtempSync(join(tmpdir(), "dna-push-"));
  try {
    mkdirSync(join(dir, "dna"));
    writeFileSync(join(dir, "dna", "changed"), "true");
    writeFileSync(join(dir, "dna", "title"), "새 판");
    writeFileSync(join(dir, "git"), `#!/bin/bash\n[ "$1" = push ] && touch "${dir}/pushed"\nexit 0\n`, { mode: 0o755 });
    writeFileSync(join(dir, "gh"), "#!/bin/bash\necho OPEN\n", { mode: 0o755 });
    const r = spawnSync("bash", ["-e", "-c", step], { env: { PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir, GH_TOKEN: "t", GITHUB_REPOSITORY: "o/r", ...(pending ? { PENDING: "1" } : {}) }, encoding: "utf8" });
    return { code: r.status ?? 1, pushed: existsSync(join(dir, "pushed")) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe("세우기(prepare): 지시 글은 커밋하지 않고 세울 때 원천에서", () => {
  const committed = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).filter(([p]) => ![CLAUDE_LOCAL, AGENTS_OVERRIDE].includes(p) && !p.startsWith("intents/")));
  it("세션 프로젝트의 자리면 세울 때 만드는 파일만 원천의 최신 판으로 쓰고, 커밋하는 파일은 건드리지 않는다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const before = committed({ ...fs.all });
    delete fs.all[CLAUDE_LOCAL];
    delete fs.all[AGENTS_OVERRIDE];
    const r = await prepareProject(config, ports(fs, docs(2)), { project: config.project.name });
    expect(r.changes.map((c) => c.path).sort()).toEqual([AGENTS_OVERRIDE, CLAUDE_LOCAL, "intents/meta.md", "intents/principles.md"].sort());
    expect(committed(fs.all)).toEqual(before);
    // 하네스를 밝힌 시작 훅이면 그 하네스가 읽는 지시 파일 가운데 처음 세운 것만 늦은 글로 돌려준다(시작 글로 싣는다)
    expect(r.late).toBeUndefined();
    delete fs.all[CLAUDE_LOCAL];
    delete fs.all[AGENTS_OVERRIDE];
    const codex = await prepareProject(config, ports(fs, docs(2)), { project: config.project.name, harness: "codex" });
    expect(codex.late?.map((c) => c.path)).toEqual([AGENTS_OVERRIDE]);
    // 하네스는 작업 환경(세션)이 고른다: 그 하네스의 자리만 세우고 다른 하네스의 파일은 만들지 않는다
    expect(codex.changes.map((c) => c.path)).toContain(AGENTS_OVERRIDE);
    expect(codex.changes.map((c) => c.path).filter((x) => x.startsWith(".claude") || x === CLAUDE_LOCAL)).toEqual([]);
    expect(fs.all[CLAUDE_LOCAL]).toBeUndefined();
    delete fs.all[CLAUDE_LOCAL];
    expect((await prepareProject(config, ports(fs, docs(2)), { harness: "claude-code" })).late?.map((c) => c.path)).toEqual([CLAUDE_LOCAL]);
    // 저장소 위에서 뜬 세션(boot가 unread를 밝힌다)은 이 자리 지시 파일을 읽지 않았다: 바꿀 것이 없어도 지금 글을 싣는다(캐시에 옛 지시 파일이 남은 Codex 클라우드)
    expect((await prepareProject(config, ports(fs, docs(2)), { harness: "claude-code" })).late).toBeUndefined();
    fs.all[AGENTS_OVERRIDE] = "옛 판 글";
    const unread = await prepareProject(config, ports(fs, docs(2)), { harness: "codex", unread: true });
    expect(unread.late?.map((c) => c.path)).toEqual([AGENTS_OVERRIDE]);
    expect(unread.late?.[0]?.text).toBe(fs.all[AGENTS_OVERRIDE]);
    expect(unread.late?.[0]?.text).not.toBe("옛 판 글");
    // 프로젝트를 말하지 않은 세션(연 폴더가 곧 프로젝트)도 세운다(하네스를 말하지 않으면 입구는 모든 하네스 몫으로). 두 번째는 바꿀 것이 없다
    await prepareProject(config, ports(fs, docs(2)), {});
    expect((await prepareProject(config, ports(fs, docs(2)), {})).changes).toEqual([]);
  });
  it("봉인된 지시 글(자리가 세운 세션의 시작 훅): 지시 글은 쓰지도 걷지도 않고, 없으면 지을 글을 시작 글로만, 원천이 바뀌었으면 held로 알린다(전화 대화 0c15825ed44c7c5593cc 차례 1)", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const placed = fs.all[CLAUDE_LOCAL]!;
    // 원천이 판 2로 바뀌었다: 지시 글은 그대로 두고 알리기만, 다른 맥락(의도 사본)은 전처럼 세운다
    const changed = await prepareProject(config, ports(fs, docs(2)), { harness: "claude-code", sealedInstructions: true });
    expect([fs.all[CLAUDE_LOCAL], changed.held, changed.late]).toEqual([placed, [CLAUDE_LOCAL], undefined]);
    expect(changed.changes.map((c) => c.path)).not.toContain(CLAUDE_LOCAL);
    expect(changed.changes.map((c) => c.path)).toContain("intents/principles.md");
    // 준비가 못 세워 없으면 쓰지 않고 지을 글을 시작 글로 싣는다
    delete fs.all[CLAUDE_LOCAL];
    const missing = await prepareProject(config, ports(fs, docs(2)), { harness: "claude-code", sealedInstructions: true });
    expect([fs.all[CLAUDE_LOCAL], missing.held, missing.late?.map((c) => c.path)]).toEqual([undefined, undefined, [CLAUDE_LOCAL]]);
    expect(missing.late?.[0]?.text).toContain("사실만 저장한다");
    // 세션 프로젝트가 아닌 자리도 봉인된 지시 글은 걷지 않는다
    fs.all[CLAUDE_LOCAL] = placed;
    const other = await prepareProject(config, ports(fs, docs(2)), { project: "다른 프로젝트", harness: "claude-code", sealedInstructions: true });
    expect([fs.all[CLAUDE_LOCAL], other.changes.map((c) => c.path).includes(CLAUDE_LOCAL)]).toEqual([placed, false]);
  });
  it("세션 폴더가 자리 위면(저장소 여럿) 칸을 세션 폴더에 두고 부르며, 시작 글엔 펼친 글을 싣고, 세션 프로젝트가 아닌 자리는 세션 폴더의 칸을 걷지 않는다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    delete fs.all[CLAUDE_LOCAL];
    const r = await prepareProject(config, ports(fs, docs(2)), { harness: "claude-code", above: ".." });
    const shared = Object.keys(fs.all).filter((p) => p.startsWith(`../${SHARED_DIR}/`));
    expect(shared.length).toBeGreaterThan(1);
    expect(fs.all[CLAUDE_LOCAL]).not.toContain("사실만 저장한다");
    expect(shared.some((p) => fs.all[p]!.includes("사실만 저장한다"))).toBe(true);
    // 처음 세운 지시 파일을 시작 글로 실을 때는 @줄이 아니라 펼친 글(하네스는 시작 글의 @줄을 풀지 않는다)
    expect(r.late?.[0]?.text).toContain("사실만 저장한다");
    // 잰 크기도 실리는 글 전체
    expect(r.context?.chars).toBeGreaterThan(fs.all[CLAUDE_LOCAL]!.length);
    // 같은 세션의 남의 프로젝트 자리: 제 맥락은 걷지만 세션 폴더의 칸(같은 글이면 다른 자리도 부른다)은 둔다
    const other = await prepareProject(config, ports(fs, docs(2)), { project: "다른 프로젝트", harness: "claude-code", above: ".." });
    expect(other.changes.map((c) => c.path)).toContain(CLAUDE_LOCAL);
    expect(other.changes.map((c) => c.path).filter((p) => p.startsWith("../"))).toEqual([]);
    for (const p of shared) expect(fs.all[p]).toBeDefined();
  });
  it("세션 프로젝트가 아닌 자리는 세우지 않고 전에 세운 맥락만 걷는다(두 지시 글이 실리지 않게), 지킴 장치는 둔다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const guards = [".claude/settings.local.json", ".neuron/agent.mjs", ".codex/hooks.json", ".neuron/hook.mjs"];
    const before = Object.fromEntries(guards.map((g) => [g, fs.all[g]]));
    expect(guards.filter((g) => !before[g])).toEqual([]);
    const r = await prepareProject(config, ports(fs, docs(1)), { project: "other" });
    expect(r.skipped).toContain("other");
    expect(fs.all[CLAUDE_LOCAL]).toBeUndefined();
    expect(fs.all[AGENTS_OVERRIDE]).toBeUndefined();
    expect(Object.keys(fs.all).filter((x) => x.startsWith(".claude/rules/"))).toEqual([]);
    // 입구·훅은 그대로: 이 자리 입구가 남의 세션의 고치기를 막는다(걷으면 자리가 지킴 없이 열린다, 2026-11-09 Mac Codex 시험, principle:meta.one-project)
    expect(Object.fromEntries(guards.map((g) => [g, fs.all[g]]))).toEqual(before);
    expect(r.changes.every((ch) => ch.kind === "delete" && !guards.includes(ch.path))).toBe(true);
  });
  it("읽지 못한 세션 설정은 짐작하지 않고 아무것도 쓰지 않는다", async () => {
    const fs = memory();
    const r = await prepareProject(config, ports(fs, docs(1)), { bad: "JSON이 아니에요" });
    expect(r.problems).toEqual(["JSON이 아니에요"]);
    expect(fs.all).toEqual({});
  });
  // 원천을 못 읽을 때(설계 문서 9c9ab32c 결정): 까닭으로 가른다
  const failing = (error: string, cause?: "auth" | "network"): DocSource => ({ read: async () => ({ ok: false, error, ...(cause ? { cause } : {}) }) });
  it("네트워크 실패면 지난번 세운 지시 글을 그대로 두고 그렇다고 알린다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const had = fs.all[AGENTS_OVERRIDE];
    const r = await prepareProject(config, ports(fs, failing("HTTP 503", "network")), {});
    expect(r.problems).toEqual([]);
    expect(r.partial?.join()).toContain("HTTP 503");
    expect(fs.all[AGENTS_OVERRIDE]).toBe(had);
  });
  it("키 실패면 지난 글이 있어도 쓰지 않고 그 원천에 기댄 몫(의도)을 걷고 실패한다(rule:dna.key-no-fallback)", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    const r = await prepareProject(config, ports(fs, failing("HTTP 401", "auth")), {});
    expect(r.problems.join()).toContain("원천 키가 없거나 막혀");
    expect(r.problems.join()).toContain("intent");
    for (const path of [AGENTS_OVERRIDE, CLAUDE_LOCAL]) expect([fs.all[path]?.includes("사실만 저장한다"), fs.all[path]?.includes("빠진 몫")]).toEqual([false, true]);
  });
  it("키가 막아 못 읽었으면 키가 제품 공간을 받았나를 실패 글 맨 앞에, 받은 것 목록은 끝에 싣는다(자리 알림은 앞머리만 싣는다)", async () => {
    const at = { ...config, intent: { ...config.intent!, space: "prod" } };
    const key = (place: string): DocSource => ({ ...failing("HTTP 404"), whoami: async () => ({ ok: true, key: { name: "k", home: { id: "other", name: "다른 곳" }, grants: [{ ref: place, name: "곳", can: ["write"] }, { ref: "d9", can: ["read"], doc: true }] } }) });
    const [wrong] = (await prepareProject(at, ports(memory(), key("other")), {})).problems;
    expect(wrong).toMatch(/^원천 키가 없거나 막혀 .*열렸어요: 키 KEY가 제품 공간 prod을 못 받았어요\(집 공간 다른 곳 other\): 키를 다시 받아요\. /);
    expect(wrong).toContain("원천 키 KEY(k)가 받은 것: 곳(other) 쓰기, 문서 하나씩 1개. 다시 받는 길:");
    expect((await prepareProject(at, ports(memory(), key("prod")), {})).problems.join()).toContain("열렸어요: 키 KEY가 제품 공간 prod을 받았는데 못 읽었어요(집 공간 다른 곳 other)");
    // 모든 자리("*") 권한만 있는 키(원천의 "모든 캘린더")는 제품 공간을 받은 것이 아니다: 키 모양 검사와 같은 판단
    expect((await prepareProject(at, ports(memory(), key("*")), {})).problems.join()).toContain("열렸어요: 키 KEY가 제품 공간 prod을 못 받았어요(집 공간 다른 곳 other): 키를 다시 받아요.");
    // 자리는 받았지만 일부 권한(원천의 문서 권한 없이 항목만 쓰기)이면 모자란 것을 말하고 키를 다시 받게 한다: 키 모양 검사와 같은 판단
    const part: DocSource = { ...failing("HTTP 404"), whoami: async () => ({ ok: true, key: { home: { id: "prod", name: "제품" }, grants: [{ ref: "prod", can: ["write"], part: true }] } }) };
    expect((await prepareProject(at, ports(memory(), part), {})).problems.join()).toContain("열렸어요: 키 KEY가 제품 공간 prod을 쓰기(일부만)로만 받았어요(쓰기 모자람, 집 공간 제품 prod): 키를 다시 받아요.");
  });
  it("까닭을 모르면 키 실패로 보고, 네트워크 실패라도 지난 글이 없으면 그 몫 없이 세우고 실패한다", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    expect((await prepareProject(config, ports(fs, failing("HTTP 404")), {})).problems.join()).toContain("원천 키가 없거나 막혀");
    expect(fs.all[AGENTS_OVERRIDE]).not.toContain("사실만 저장한다");
    delete fs.all[AGENTS_OVERRIDE];
    const r = await prepareProject(config, ports(fs, failing("HTTP 503", "network")), {});
    expect(r.problems.join()).toContain("지난번 세운 지시 글도 없어");
    expect([fs.all[AGENTS_OVERRIDE]?.includes("사실만 저장한다"), fs.all[AGENTS_OVERRIDE]?.includes("빠진 몫")]).toEqual([false, true]);
  });
  // 문서 하나의 실패는 그 문서를 원한 모듈 몫에 가둔다(설계 문서 a620e34a, principle:code.contain-failure): 판정은 문 한 곳, 모듈은 wants만 낸다
  describe("못 읽은 문서는 그 모듈 몫만 걷는다", () => {
    const INBOX = "feedback-inbox-0001";
    const withInbox = defineConfig({ ...config, feedback: { inbox: INBOX } });
    const onlyFails = (bad: string): DocSource => ({ read: async (id) => (id === bad ? { ok: false, error: "HTTP 404" } : { ok: true, body: PRINCIPLES, revision: 1 }) });
    const set = async () => { const fs = memory(); await applyProject(withInbox, ports(fs, docs(1))); expect(fs.all[AGENTS_OVERRIDE]).toContain(`제보 데이터베이스(${INBOX})`); return fs; };
    it("제보함이 404면 의도 몫은 남고 제보 몫만 빠지며, 빠진 몫을 지시 글에 적고 실패한다", async () => {
      const fs = await set();
      const r = await prepareProject(withInbox, ports(fs, onlyFails(INBOX)), {});
      expect([r.problems.length, r.problems.join().includes(INBOX), r.problems.join().includes("feedback")]).toEqual([1, true, true]);
      for (const path of [AGENTS_OVERRIDE, CLAUDE_LOCAL]) {
        const t = fs.all[path]!;
        expect([t.includes("사실만 저장한다"), t.includes(`제보 데이터베이스(${INBOX})`), t.includes("빠진 몫"), t.includes("feedback")]).toEqual([true, false, true, true]);
      }
    });
    it("의도 문서가 404면 의도 몫이 걷히고(지난 글을 쓰지 않는다) 제보 몫은 남으며 실패한다", async () => {
      const fs = await set();
      const r = await prepareProject(withInbox, ports(fs, onlyFails("d1")), {});
      expect([r.problems.length, r.problems.join().includes("d1"), r.problems.join().includes("intent")]).toEqual([1, true, true]);
      for (const path of [AGENTS_OVERRIDE, CLAUDE_LOCAL]) {
        const t = fs.all[path]!;
        expect([t.includes("사실만 저장한다"), t.includes(`제보 데이터베이스(${INBOX})`), t.includes("빠진 몫")]).toEqual([false, true, true]);
      }
      // 다시 읽히면 빠진 몫 없이 다시 선다
      expect((await prepareProject(withInbox, ports(fs, docs(1)), {})).problems).toEqual([]);
      expect([fs.all[AGENTS_OVERRIDE]!.includes("사실만 저장한다"), fs.all[AGENTS_OVERRIDE]!.includes("빠진 몫")]).toEqual([true, false]);
    });
  });
  it("check도 같은 문: 키 실패(모르는 까닭 포함)면 원천을 못 읽은 것으로 실패하고, 네트워크 실패면 알리기만 한다(2026-11-09 틀린 키 check가 '맞아요'로 끝난 일)", async () => {
    const fs = memory();
    await applyProject(config, ports(fs, docs(1)));
    expect((await checkProject(config, ports(fs, docs(1)))).ok).toBe(true);
    for (const [why, cause] of [["HTTP 401", "auth"], ["HTTP 404", undefined]] as const) {
      const r = await checkProject(config, ports(fs, failing(why, cause)));
      expect([r.ok, r.unread?.some((x) => x.includes(why))]).toEqual([false, true]);
    }
    const net = await checkProject(config, ports(fs, failing("HTTP 503", "network")));
    expect([net.ok, net.findings.some((x) => x.level === "note" && x.say.includes("HTTP 503"))]).toEqual([true, true]);
  });
});


/** @intent principle:code.api-compat@3 principle:code.declared-implemented@1 */
it.each([1, 2] as const)("판 %i 공급자 입력은 prepare를 거듭해도 두 공급자와 DNA 훅을 한 번씩만 잇고, 입력을 빼면 실행기를 걷는다", async (version) => {
  const fs = memory(), p = ports(fs, docs(1));
  const c = defineConfig({ project: { name: "demo" }, intent: { source: { kind: "file", origin: "/source" }, dir: "intents", docs: [], code: { roots: ["src"], test: "\\.test\\.ts$" } } });
  const hookSuppliers = { version: 1 as const, suppliers: ["alpha", "beta"].map((id) => ({ id, executable: `/hooks/${id}`, args: [], files: [{ path: `/hooks/${id}`, sha256: "a".repeat(64) }], hooks: [{ event: "before-tool" as const, tools: "Bash", timeoutSec: 5 }, { event: "session-start" as const, sources: ["compact"], timeoutSec: 5 }] })) };
  const declaredSuppliers = version === 1 ? hookSuppliers : { version: 2 as const, suppliers: hookSuppliers.suppliers.map((s) => ({ ...s, hooks: [...s.hooks, { event: "after-tool" as const, tools: "mcp__.*", timeoutSec: 5 }] })) };
  const session = { harness: "codex", hookSuppliers: declaredSuppliers };
  const first = await prepareProject(c, p, session);
  expect(first.problems).toEqual([]);
  expect((await prepareProject(c, p, session)).changes).toEqual([]);
  const table = fs.all[".neuron/hook.mjs"]!;
  for (const indices of ["0 0", "0 1", "1 0", "1 1"]) expect(table.split(`hook-suppliers.mjs ${indices}`).length - 1).toBe(1);
  expect(table).toContain("agent.mjs start");
  if (version === 2) for (const indices of ["0 2", "1 2"]) expect(table.split(`hook-suppliers.mjs ${indices}`).length - 1).toBe(1);
  const hooks = JSON.parse(fs.all[".codex/hooks.json"]!).hooks;
  expect(hooks.PreToolUse).toHaveLength(1);
  expect(hooks.SessionStart).toHaveLength(1);
  await prepareProject(c, p, { harness: "codex" });
  expect(fs.all[".neuron/hook-suppliers.mjs"]).toBeUndefined();
  expect(fs.all[".neuron/hook.mjs"]).not.toContain("hook-suppliers.mjs");
});
