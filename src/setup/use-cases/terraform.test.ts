/** plan·apply·check를 메모리 포트로: 원천을 읽은 때와 못 읽은 때, 다시 돌린 때 */
import { describe, expect, it } from "vitest";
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
import { PART_SCHEMAS } from "../domain/source-schema";
import type { DocSource, Files, Ports } from "../ports";
import { applyProject, captured, checkProject, planProject, prepareProject } from "./terraform";
import { type DrawTrace, neuronTraced } from "./draw-switch";
import { neuronPath } from "./render-diff";
import { SHARED_DIR } from "../domain/session-files";
import { runsBare } from "../../contracts/cli";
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
  ci: { provider: "github", check: true },
});

function memory(files: Record<string, string> = {}): Files & { all: Record<string, string> } {
  return { all: files, read: (p) => files[p] ?? null, write: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; }, list: (d) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).sort() };
}
const docs = (revision: number): DocSource => ({ read: async () => ({ ok: true, body: PRINCIPLES, revision }) });
const PACK_HOOKS = JSON.stringify({ SessionStart: [{ hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} session-start`, timeout: 30 }] }], PostToolUse: [{ matcher: "TodoWrite", hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} post-tool`, async: true, timeout: 15 }] }, { hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} docs`, timeout: 10 }] }], Stop: [{ hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} stop`, timeout: 30 }] }, { hooks: [{ type: "command", command: `${PACK_HOME}${HOOK_SH} docs-stop`, timeout: 10 }] }] });
const pack = Object.fromEntries(HOOK_PACK_FILES.map((f) => [f, f.endsWith("hooks.json") ? PACK_HOOKS : `// ${f}`]));
const ports = (files: Files, d: DocSource | null): Ports => ({ files, docs: () => d, remote: { get: async (u) => pack[u.split("/").pop()!] ?? null }, secrets: (n) => n === "KEY" && !!d });

describe("세우기", () => {
  it("빈 저장소에 사본·지시·훅·훅 묶음·CI를 세우고, 두 번째는 바꿀 것이 없다", async () => {
    const fs = memory();
    const r = await applyProject(config, ports(fs, docs(1)));
    expect(r.changes.map((c) => c.path).sort()).toEqual([".claude/settings.local.json", ".codex/hooks.json", ".github/workflows/dna.yml", ".neuron/agent.mjs", ".neuron/hook-shadow.json", ".neuron/hook.mjs", ".npmrc", ...HOOK_PACK_FILES.map((f) => `${PACK}/${f}`), ".gitignore", AGENTS_OVERRIDE, CLAUDE_LOCAL, "intents/meta.md", "intents/principles.md"].sort());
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

  it("scope commit(dna 자리가 제 코드로 돌 때 문이 준다)이면 커밋하는 파일만 짓고, 세울 때 만드는 파일(입구·지시 글·훅)은 두거나 없으면 그대로 없다(입구가 commit unknown을 내지 않게, 2026-11-18 전화 대화 9d20dcd1c54b4bf7e913 차례 13)", async () => {
    const fs = memory({ ".neuron/agent.mjs": "// 받은 꾸러미가 지은 입구" });
    const r = await applyProject(config, ports(fs, docs(1)), [], undefined, "commit");
    expect(r.changes.map((c) => c.path).sort()).toEqual([".github/workflows/dna.yml", ".gitignore", ".npmrc"]);
    expect(fs.all[".neuron/agent.mjs"]).toBe("// 받은 꾸러미가 지은 입구");
    expect(fs.all[CLAUDE_LOCAL]).toBeUndefined();
    expect((await planProject(config, ports(fs, docs(1)), [], "commit")).changes).toEqual([]);
  });
  it("scope package(copies)면 주인인 제품 표의 꾸러미 사본 둘만 쓰고, 커밋하는 다른 파일과 세션 파일은 짓지 않는다", async () => {
    const fs = memory();
    const table = "00000000-0000-4000-8000-0000000000aa";
    const fields = PART_SCHEMAS.products.fields.map((f) => ({ name: f.name, type: f.type, required: false, unique: false, noDecrease: false }));
    const source: DocSource = { read: async (id) => (id === table ? { ok: true, body: "", revision: 4, fields, rows: [{ id: "p1", title: "글", body: "", values: { 주인: "a1" } }] } : { ok: true, body: PRINCIPLES, revision: 1 }) } as DocSource;
    const r = await applyProject({ ...config, products: { table } }, ports(fs, source), [], undefined, "package");
    expect(r.changes.map((c) => c.path).sort()).toEqual(["intents/products.json", "intents/products.md"]);
    expect(fs.all[CLAUDE_LOCAL]).toBeUndefined();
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
  it("만든 판 표시가 없는 파일(없는 파일·JSON)은 저장소의 실행기에 적힌 판으로 가른다: 새 판이 처음 만드는 파일이 옛 판 저장소에 없어도 막지 않는다", async () => {
    const at = (v: string) => (p: Ports): Ports => ({ ...p, bundled: { read: (x) => (x === "package.json" ? JSON.stringify({ version: v }) : null) } });
    const fs = memory();
    await applyProject(config, at("0.200.0")(ports(fs, docs(1))));
    // 0.200.0에는 없던 파일처럼: 커밋하는 워크플로를 지운다(실행기는 0.200.0 그대로)
    const gone = ".github/workflows/dna.yml";
    expect(fs.all[gone]).toBeDefined();
    delete fs.all[gone];
    const newer = await checkProject(config, at("0.201.0")(ports(fs, docs(1))));
    expect(newer.errors.map((c) => c.path)).toEqual([]);
    expect(newer.warnings.map((c) => c.path)).toContain(gone);
    // 같은 판이면 없는 것은 손으로 지운 것이다
    expect((await checkProject(config, at("0.200.0")(ports(fs, docs(1))))).errors.map((c) => c.path)).toContain(gone);
  });
  it("입구(.neuron/agent.mjs)는 만든 판을 머리와 사건의 dna 칸 자리에 함께 적고, 판을 모르면 dna 칸을 싣지 않는다(자리 package.json에 건 판으로 짐작하지 않는다)", async () => {
    const at = (v: string | null) => (p: Ports): Ports => ({ ...p, bundled: { read: (x) => (x === "package.json" && v ? JSON.stringify({ version: v }) : null) } });
    const neuronOf = (text: string) => { const built = /^const BUILT = (".*");$/m.exec(text)![1]!; const line = /^const dna = (.*);$/m.exec(text)![1]!; return new Function("BUILT", "return " + line)(JSON.parse(built)) as string | undefined; };
    const made = memory();
    await prepareProject(config, at("0.200.0")(ports(made, docs(1))), {});
    const agent = made.all[".neuron/agent.mjs"]!;
    expect(agent).toContain("neuron이 만든다 (dna 0.200.0).");
    expect(neuronOf(agent)).toBe("0.200.0");
    const unknown = memory();
    await prepareProject(config, at(null)(ports(unknown, docs(1))), {});
    expect(neuronOf(unknown.all[".neuron/agent.mjs"]!)).toBeUndefined();
  });
  it("저장소 없는 자리(bare)는 커밋할 곳이 없어 prepare가 실행기도 세우고, 저장소 자리는 실행기를 세션 몫으로 세우지 않는다", async () => {
    const at = (p: Ports): Ports => ({ ...p, bundled: { read: (x) => (x === "package.json" ? JSON.stringify({ version: "0.200.0" }) : null) } });
    const bare = memory();
    await prepareProject({ ...config, bare: true }, at(ports(bare, docs(1))), {});
    expect(bare.all[".neuron/neuron.mjs"]).toContain("(dna 0.200.0)");
    // 선언·CI가 없는 자리라 plan·apply·check를 말하지 않는다
    expect(bare.all[CLAUDE_LOCAL]).toContain("선언 파일 없이 프로젝트 id로 세웠어요");
    expect(bare.all[CLAUDE_LOCAL]).not.toContain("neuron.config.ts");
    // 지시 글이 부르는 neuron 명령은 모두 선언 없는 자리에서 돈다(2026-11-10: 제보 명령·intent check를 말하는데 prepare·env만 돌았다)
    const told = memory();
    await prepareProject({ ...config, bare: true }, at(ports(told, docs(1))), {});
    const said = Object.values(told.all).flatMap((t) => [...t.matchAll(/node \.neuron\/neuron\.mjs ([a-z]+)(?: ([a-z]+))?/g)].map((m) => [m[1]!, m[2] ?? ""]));
    expect(said.map((w) => w[0])).toEqual(expect.arrayContaining(["prepare"]));
    expect(said.filter((w) => !runsBare(w)).map((w) => w.join(" "))).toEqual([]);
    const repo = memory();
    await prepareProject(config, at(ports(repo, docs(1))), {});
    expect(repo.all[".neuron/neuron.mjs"]).toBeUndefined();
  });
  it("선언 없는 자리(bare)는 쓰다 막혀도 세울 파일을 그 전에 git에서 가려 둔다", async () => {
    const fs = memory(), hidden: string[] = [];
    const blocked: Files = { ...fs, write: () => { throw new Error("EPERM"); } };
    const run = prepareProject({ ...config, bare: true }, ports(blocked, docs(1)), { hide: async (paths) => { hidden.push(...paths); } });
    await expect(run).rejects.toThrow("EPERM");
    expect(hidden).toEqual(expect.arrayContaining([".neuron/", "CLAUDE.local.md"]));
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
    await applyProject({ project: { name: "lite" }, ci: { provider: "github", check: true } }, ports(without, null));
    expect(without.all[".github/workflows/dna.yml"]).not.toContain("KEY:");
    const withIntent = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", check: true } }, ports(withIntent, docs(1)));
    // 조직에 neuron이 있으면 CI는 원천을 neuron에서 NEURON_KEY로 읽고, 선언의 원천 키는 넘기지 않는다
    expect(withIntent.all[".github/workflows/dna.yml"]).toContain("NEURON_KEY: ${{ secrets.NEURON_KEY }}");
    expect(withIntent.all[".github/workflows/dna.yml"]).not.toContain("secrets.KEY }}");
  });
  it("CI는 심지 않는다: 켜지 않으면 워크플로도 바라는 비밀도 없다", async () => {
    // @intent principle:meta.layers@1
    const fs = memory();
    const r = await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github" } }, ports(fs, docs(1)));
    expect(Object.keys(fs.all).filter((f) => f.startsWith(".github/"))).toEqual([]);
    expect(r.needs.some((n) => n.by === "ci")).toBe(false);
  });
  it("예전 판이 심은 워크플로 둘과 만든 파일 목록은 apply가 걷고, 저장소가 쓴 같은 이름의 워크플로는 두고, check를 켠 저장소는 dna.yml만 남긴다", async () => {
    const head = "# neuron이 만든다 (dna 0.500.0). 고치지 말고 선언(neuron.config.ts)을 고쳐 `node .neuron/neuron.mjs apply`\n";
    const old = () => ({ ".github/workflows/dna.yml": `${head}name: dna\n`, ".github/workflows/dna-update.yml": `${head}name: dna update\n`, ".neuron/made.json": "{}\n" });
    const left = (fs: ReturnType<typeof memory>) => Object.keys(fs.all).filter((f) => f.startsWith(".github/") || f.endsWith("made.json"));
    const lite = { project: { name: "lite" }, ci: { provider: "github" } } as const;
    const fs = memory(old());
    const r = await applyProject(lite, ports(fs, null));
    expect(left(fs)).toEqual([]);
    // 오지 않는 검사를 필수로 둔 채 걷으면 모든 PR이 막힌다: 먼저 뺄 것을 알린다(막지는 않는다)
    expect(r.needs.filter((n) => n.say.includes("필수 검사")).map((n) => !!n.blocks)).toEqual([false]);
    expect((await planProject(lite, ports(fs, null))).changes).toEqual([]);
    // 선언에 ci 칸이 아예 없어도 심은 것은 걷는다
    const bare = memory(old());
    await applyProject({ project: { name: "lite" } }, ports(bare, null));
    expect(left(bare)).toEqual([]);
    const own = memory({ ".github/workflows/dna.yml": "name: dna\non: { pull_request: {} }\n" });
    await applyProject(lite, ports(own, null));
    expect(own.all[".github/workflows/dna.yml"]).toBe("name: dna\non: { pull_request: {} }\n");
    const on = memory(old());
    await applyProject({ project: { name: "lite" }, ci: { provider: "github", check: true } }, ports(on, null));
    expect(left(on)).toEqual([".github/workflows/dna.yml"]);
  });
  it("CI 파일의 ${{ }}는 흐름 모양 { } 안에 두지 않는다(YAML이 깨져 GitHub이 워크플로를 읽지 못한다)", async () => {
    const fs = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", check: true } }, ports(fs, docs(1)));
    const yml = fs.all[".github/workflows/dna.yml"]!;
    for (const f of [yml]) expect(f.split("\n").filter((l) => /\{[^}]*\$\{\{/.test(l))).toEqual([]);
    // 따옴표 없는 한 줄 값에 ": "가 있으면 YAML이 그것을 키로 읽어 워크플로가 깨진다(2026-11-09 0.213.0 App 설치 확인 단계)
    for (const f of [yml]) expect(f.split("\n").filter((l) => /^\s*(- )?[\w-]+: [^'"|>{\[#].*: /.test(l) && !/^\s*#/.test(l))).toEqual([]);
    for (const f of [yml]) expect(f).toContain("NEURON_NPM_TOKEN: ${{ secrets.NEURON_NPM_TOKEN }}");
    // neuron은 레지스트리에서만 받는다: GitHub 저장소 토큰 길은 없다(v0.51.0)
    for (const f of [yml]) expect(f).not.toContain("DNA_GIT_TOKEN");
    // 검사 일은 checkout의 GITHUB_TOKEN을 남기지 않는다
    expect(yml).toContain("persist-credentials: false");
  });
  it("CI는 액션을 커밋 해시로 고정하고, 레지스트리 토큰은 일 전체가 아니라 그 토큰을 쓰는 단계에만 준다(의존성 설치 스크립트가 읽지 못하게)", async () => {
    const fs = memory({ "package.json": "{}" });
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", check: true } }, ports(fs, docs(1)));
    for (const f of [fs.all[".github/workflows/dna.yml"]!]) {
      const lines = f.split("\n");
      // 액션은 40자 커밋 해시로만
      for (const l of lines.filter((x) => /^\s+(- )?uses: /.test(x))) expect(l).toMatch(/uses: [\w./-]+@[0-9a-f]{40}( #|$)/);
      // 일 단위(들여쓰기 6칸) env에는 레지스트리 토큰이 없다
      expect(lines.some((l) => /^ {6}NEURON_NPM_TOKEN:/.test(l))).toBe(false);
      // 토큰을 받는 내려받기는 스크립트 없이, 스크립트는 토큰 없는 다음 단계에서
      const ci = lines.indexOf("      - run: npm ci --ignore-scripts");
      expect(ci).toBeGreaterThan(-1);
      expect(lines.slice(ci + 1, ci + 4).join("\n")).toMatch(/^ {8}(if: .*\n {8})?env:\n {10}NEURON_NPM_TOKEN:/);
      const rebuild = lines.findIndex((l) => l.startsWith("      - run: npm rebuild"));
      expect(rebuild).toBeGreaterThan(ci);
      const next = lines.findIndex((l, i) => i > rebuild && l.startsWith("      - "));
      expect(lines.slice(rebuild + 1, next).join("\n")).not.toContain("NEURON_NPM_TOKEN");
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
    expect(fs.all[".neuron/runner/slot.sh"]).toContain("desk.sock");
    expect(fs.all[AGENTS_OVERRIDE]).toContain("runs-on: [self-hosted, mac-ci]");
    const r = await checkProject(c, ports(fs, null));
    expect(r.ok).toBe(false);
    expect(r.reports.find((x) => x.by === "runner")!.findings[0]!.say).toContain("ios");
    fs.all[".github/workflows/ci.yml"] = "on: pull_request\njobs:\n  ios:\n    runs-on: [self-hosted, mac-ci]\n    timeout-minutes: 20\n";
    expect((await checkProject(c, ports(fs, null))).ok).toBe(true);
  });
  it("package.json이 없는 자리(Node가 아닌 저장소): CI가 npm ci 없이 실행기만으로 검사한다(도식 8b)", async () => {
    const fs = memory();
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", check: true } }, ports(fs, docs(1)));
    for (const f of [fs.all[".github/workflows/dna.yml"]!]) {
      expect(f).not.toContain("npm ci");
      expect(f).not.toContain("npm rebuild");
      expect(f).not.toContain("cache: npm");
      expect(f).toMatch(/with: \{ node-version: \d+ \}/);
    }
    expect(fs.all[".github/workflows/dna.yml"]).toContain("run: node .neuron/neuron.mjs check");
  });
  it("CI 비용: 모든 잡에 시간 한도, npm 캐시, PR에 새로 푸시하면 앞선 dna 검사를 멈춘다", async () => {
    const fs = memory({ "package.json": "{}" });
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", check: true } }, ports(fs, docs(1)));
    const check = fs.all[".github/workflows/dna.yml"]!;
    for (const f of [check]) {
      const jobs = f.split("\n").filter((l) => /^  \w[\w-]*:$/.test(l)).length;
      expect(f.split("\n").filter((l) => /^    timeout-minutes: \d+$/.test(l))).toHaveLength(jobs);
      expect(f).toContain("cache: npm");
      expect(f).toMatch(/^ *concurrency:/m);
    }
    expect(check).toContain("cancel-in-progress: true");
  });
  it("CI 비용: Linux 일의 러너는 저장소 변수가 고르고(없으면 GitHub 러너)", async () => {
    // @intent principle:code.ports-adapters@1
    const fs = memory({ "package.json": "{}" });
    await applyProject({ project: { name: "lite" }, intent: config.intent, ci: { provider: "github", check: true } }, ports(fs, docs(1)));
    const runsOn = (f: string) => f.split("\n").filter((l) => /^    runs-on:/.test(l));
    expect(runsOn(fs.all[".github/workflows/dna.yml"]!)).toEqual([
      "    runs-on: ${{ vars.LINUX_RUNNER || 'ubuntu-latest' }}",
    ]);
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
    // @intent rule:neuron.context-size@1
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
  it("훅 묶음을 받지 못하면 저장소에 깔린 hooks.json으로 훅을 단다", async () => {
    const fs = memory({ [`${PACK}/${TOOL.hooksFile}`]: PACK_HOOKS });
    const offline: Ports = { ...ports(fs, docs(1)), remote: { get: async () => null } };
    await applyProject(config, offline);
    expect(Object.keys(JSON.parse(fs.all[".claude/settings.local.json"]!).hooks).sort()).toEqual(["InstructionsLoaded", "PostToolUse", "PreToolUse", "SessionStart", "Stop"]);
  });
});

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
  it("가둔 세션에서 손으로 부른 준비는 지시 글 쓰기가 막혀도 나머지를 쓰고 held로 알린다. 가둠을 말하지 않은 자리와 다른 실패는 멈춘다", async () => {
    const run = async (confined: boolean, code: string) => {
      const fs = memory();
      await applyProject(config, ports(fs, docs(1)));
      const placed = fs.all[CLAUDE_LOCAL];
      const p = ports(fs, docs(2));
      const files = { ...p.files, write: (path: string, text: string, o?: { executable?: boolean }) => {
        if (path === CLAUDE_LOCAL) throw Object.assign(new Error(`${code}: open`), { code });
        p.files.write(path, text, o);
      } };
      const r = await prepareProject(config, { ...p, files }, { harness: "claude-code", confined });
      return { r, same: fs.all[CLAUDE_LOCAL] === placed };
    };
    const { r, same } = await run(true, "EPERM");
    expect([same, r.problems, r.held]).toEqual([true, [], ["CLAUDE.local.md"]]);
    expect(r.changes.map((c) => c.path)).not.toContain("CLAUDE.local.md");
    expect(r.changes.map((c) => c.path)).toContain("intents/principles.md");
    await expect(run(false, "EPERM")).rejects.toThrow("EPERM");
    await expect(run(true, "ENOSPC")).rejects.toThrow("ENOSPC");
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
  it("지시 파일마다 조각의 출처를 낸다: 자르면 제 절이고 안 덮은 곳은 공백뿐이며, 만든 글과 다른 파일은 빠진다(대화 c057ef44a0e7754f15cf 차례 4)", async () => {
    const packs = [{ id: "ops", line: "운영", read: "always" as const, version: 2, items: [{ id: "rule:y", sort: "guide" as const, line: "새 규칙", text: "새 글" }] }];
    const packed = { ...config, intent: { ...config.intent!, packs } };
    for (const [harness, above] of [["claude-code", undefined], ["claude-code", ".."], ["codex", undefined]] as const) {
      const fs = memory({ "AGENTS.md": "# 사람 글\n\n사람이 쓴 지시" });
      const r = await prepareProject(packed, ports(fs, docs(1)), { harness, above });
      const table = r.origins!(() => "지문");
      const main = harness === "codex" ? AGENTS_OVERRIDE : CLAUDE_LOCAL;
      expect(table.map((f) => f.file).sort()).toEqual([main, ...Object.keys(fs.all).filter((x) => x.startsWith(`../${SHARED_DIR}/`))].sort());
      const got: Record<string, string> = {};
      for (const f of table) {
        const raw = Buffer.from(fs.all[f.file]!);
        let at = 0;
        for (const part of f.parts) {
          expect(raw.subarray(at, part.start).toString().trim()).toBe("");
          got[part.id] = raw.subarray(part.start, at = part.end).toString();
        }
        expect(raw.subarray(at).toString().trim()).toBe("");
      }
      expect(got["doc:d1"]).toContain("사실만 저장한다");
      expect(got["pack:ops"]).toMatch(/^### [^]*새 글$/);
      expect(got["file:AGENTS.md"]).toBe(harness === "codex" ? "# 사람 글\n\n사람이 쓴 지시" : undefined);
      // 세운 뒤 누가 고친 파일은 표에 없다
      fs.all[main] = fs.all[main]!.replace("neuron", "고침");
      expect(r.origins!(() => "지문").map((f) => f.file)).not.toContain(main);
    }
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
  it("키 실패면 지난 글이 있어도 쓰지 않고 그 원천에 기댄 몫(의도)을 걷고 실패한다(rule:neuron.key-no-fallback)", async () => {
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
    const ALLOW = "00000000-0000-4000-8000-0000000000bb", RULE = "Bash(ls:*)", SETTINGS = ".claude/settings.local.json";
    const withAllow = defineConfig({ ...config, permissions: { doc: ALLOW } });
    const fields = PART_SCHEMAS.permissions.fields.map((f) => ({ name: f.name, type: f.type, required: !!f.required, unique: false, noDecrease: false, ...(f.options ? { options: [...f.options] } : {}) }));
    const good = async (id: string) => (id === ALLOW ? { ok: true as const, body: "", revision: 1, fields, rows: [{ id: "a1", revision: 1, title: "목록 보기", body: "", values: { 규칙: RULE, 종류: "허락" } }] } : { ok: true as const, body: PRINCIPLES, revision: 1 });
    const all: DocSource = { read: good };
    const onlyFails = (bad: string): DocSource => ({ read: async (id) => (id === bad ? { ok: false, error: "HTTP 404" } : good(id)) });
    /** 새로 지은 권한 목록만 본다(set이 지난 설정 파일을 지운다) */
    const allowed = (fs: { all: Record<string, string> }) => ((JSON.parse(fs.all[SETTINGS] ?? "{}") as { permissions?: { allow?: string[] } }).permissions?.allow ?? []).includes(RULE);
    const set = async () => { const fs = memory(); await applyProject(withAllow, ports(fs, all)); expect(allowed(fs)).toBe(true); delete fs.all[SETTINGS]; return fs; };
    it("허락 문서가 404면 의도 몫은 남고 허락 몫만 빠지며, 빠진 몫을 지시 글에 적고 실패한다", async () => {
      const fs = await set();
      const r = await prepareProject(withAllow, ports(fs, onlyFails(ALLOW)), {});
      expect([r.problems.length, r.problems.join().includes(ALLOW), r.problems.join().includes("permissions")]).toEqual([1, true, true]);
      for (const path of [AGENTS_OVERRIDE, CLAUDE_LOCAL]) {
        const t = fs.all[path]!;
        expect([t.includes("사실만 저장한다"), t.includes("빠진 몫"), t.includes("permissions")]).toEqual([true, true, true]);
      }
      expect(allowed(fs)).toBe(false);
    });
    it("의도 문서가 404면 의도 몫이 걷히고(지난 글을 쓰지 않는다) 허락 몫은 남으며 실패한다", async () => {
      const fs = await set();
      const r = await prepareProject(withAllow, ports(fs, onlyFails("d1")), {});
      expect([r.problems.length, r.problems.join().includes("d1"), r.problems.join().includes("intent")]).toEqual([1, true, true]);
      for (const path of [AGENTS_OVERRIDE, CLAUDE_LOCAL]) {
        const t = fs.all[path]!;
        expect([t.includes("사실만 저장한다"), t.includes("빠진 몫")]).toEqual([false, true]);
      }
      expect(allowed(fs)).toBe(true);
      // 다시 읽히면 빠진 몫 없이 다시 선다
      expect((await prepareProject(withAllow, ports(fs, all), {})).problems).toEqual([]);
      expect([fs.all[AGENTS_OVERRIDE]!.includes("사실만 저장한다"), fs.all[AGENTS_OVERRIDE]!.includes("빠진 몫")]).toEqual([true, false]);
    });
  });
  // 세션 준비(prepare)는 이 선언을 보지 않는다(src/prepare.cli.test.ts): 커밋되는 쪽은 그대로 막아야 걷은 이름을 저장소가 고친다
  it("걷은 사본 이름이 적힌 선언은 plan·check가 막는다", async () => {
    const old = defineConfig({ ...config, copy: { dir: "lib/copied", paths: ["dna-tools/feedback"] } });
    const at = ports(memory(), docs(1));
    expect((await planProject(old, at)).problems.join()).toContain("모르는 경로가 있어요: dna-tools/feedback");
    expect((await checkProject(old, at)).problems.join()).toContain("모르는 경로가 있어요: dna-tools/feedback");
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
