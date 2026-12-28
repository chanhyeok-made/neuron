/**
 * 여정 시험: 진짜 에이전트 CLI(Claude Code·Codex)를 가짜 모델에 붙여, neuron이 세운 글이 실제로 모델 요청에 실리는지 본다.
 * 우리 쪽 파일을 읽는 시험은 "썼다"까지만 알고, 벤더가 그 파일을 언제·얼마나 싣는지는 이 시험만 안다(실림 축).
 * 칸: 지시 글이 첫 요청에 · 시작 훅 글이 첫 요청에 · 경로 규칙이 그 파일을 읽은 뒤에 · 위 폴더에서 열어도 시작 훅 글 · 훅 글이 잘리지 않음 · Codex 지시 글과 시작 훅 글.
 * CLI가 없으면 건너뛴다(CI의 public 일이 PR마다 고정 판을 깔아 돌리고, 매일 최신 판으로도 돈다)
 * @intent rule:neuron.checks-guard@1 rule:neuron.one-channel@1
 */
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AGENT_FILE } from "./setup/domain/agent-cli";
import { defineConfig } from "./__fixtures__/example-assembly";
import { EXAMPLE_SOURCES } from "./__fixtures__/example-assembly";
// 기본 원천 종류의 작업 기록 구현이 내는 훅 묶음(우리 층의 조립 지점이 고른다)
const HOOK_PACK_FILES = EXAMPLE_SOURCES.kinds[EXAMPLE_SOURCES.default!]!.worklog!.packFiles;
import type { DocSource, Files, Ports } from "./setup/ports";
import { applyProject } from "./setup/use-cases/terraform";

const has = (cmd: string) => spawnSync(cmd, ["--version"], { encoding: "utf8" }).status === 0;
const CLAUDE = has("claude");
const CODEX = has("codex");

const MARK = { agents: "여정표지-지시글", rule: "여정표지-경로규칙", memory: "여정표지-메모리", tail: "여정표지-끝", human: "여정표지-사람글" };
const RULES = [
  "규칙 글이에요.",
  "",
  "### 늘 지키는 것",
  "`rule:demo.always` · 판 1",
  "",
  `${MARK.agents}: 이 줄은 지시 글에 늘 실려요.`,
  "",
  "### 디비를 고칠 때",
  "`rule:demo.db` · 판 1",
  "",
  `${MARK.rule}: 디비 파일을 만질 때만 실려요.`,
  "- 실리는 때: 경로",
  "- 경로: db/**",
].join("\n");
const MEMORY_DB = "11111111-2222-4333-8444-555555555555";
// 메모리 색인: 상한 가까이 길게 두고 맨 끝에 표지를 둬서, 벤더가 훅 글을 자르면 끝 표지가 빠진다
const MEMORY_ROWS = [
  ...Array.from({ length: 12 }, (_, i) => ({ id: `${String(i).padStart(8, "0")}-row`, title: `${MARK.memory} 사실 ${i} ${"가".repeat(180)}`, values: {} })),
  { id: "99999999-row", title: MARK.tail, values: {} },
];

function memory(files: Record<string, string> = {}): Files & { all: Record<string, string> } {
  return { all: files, read: (p) => files[p] ?? null, write: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; }, list: (d) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).sort() };
}
const docs: DocSource = { read: async (id) => ({ ok: true, body: id === "d2" ? RULES : "", revision: 1 }) };
const pack = Object.fromEntries(HOOK_PACK_FILES.map((f) => [f, f.endsWith("hooks.json") ? "{}" : `// ${f}`]));
const portsOf = (files: Files): Ports => ({ files, docs: () => docs, remote: { get: async (u) => pack[u.split("/").pop()!] ?? null }, secrets: () => true });

/** 가짜 모델(Anthropic Messages·OpenAI Responses)과 가짜 원천(메모리 데이터베이스). 받은 모델 요청을 모두 적는다 */
async function fakeServer() {
  const got: { path: string; body: string }[] = [];
  let action: { name: string; input: object } | null = null;
  const sse = (res: ServerResponse, events: [string, object][]) => { res.writeHead(200, { "content-type": "text/event-stream" }); for (const [e, d] of events) res.write(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`); res.end(); };
  const anthropic = (req: Record<string, unknown>, res: ServerResponse) => {
    const model = String(req.model ?? "m");
    const msgs = (req.messages ?? []) as { content: unknown }[];
    // 도구 결과를 이미 받았나는 대화 전체에서 본다: Claude Code 2.1.358부터 Stop 훅 글이 도구 결과 뒤에 따로 붙어(role system) 마지막 글만 보면 Read를 끝없이 다시 시켰다
    const answered = msgs.some((m) => Array.isArray(m.content) && m.content.some((b) => (b as { type?: string }).type === "tool_result"));
    const start: [string, object] = ["message_start", { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }];
    if (action && req.tools && !answered) {
      const a = action;
      if (a.name !== "Read") action = null; // 고치는 일은 한 번만 시킨다(막힌 뒤 다시 시키면 끝나지 않는다)
      return sse(res, [start, ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "toolu_1", name: a.name, input: {} } }], ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(a.input) } }], ["content_block_stop", { type: "content_block_stop", index: 0 }], ["message_delta", { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 1 } }], ["message_stop", { type: "message_stop" }]]);
    }
    if (!req.stream) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model, content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } })); }
    sse(res, [start, ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }], ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } }], ["content_block_stop", { type: "content_block_stop", index: 0 }], ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }], ["message_stop", { type: "message_stop" }]]);
  };
  const openai = (res: ServerResponse) => sse(res, [
    ["response.created", { type: "response.created", response: { id: "r1" } }],
    ["response.output_item.done", { type: "response.output_item.done", item: { type: "message", role: "assistant", id: "m1", content: [{ type: "output_text", text: "ok" }] } }],
    ["response.completed", { type: "response.completed", response: { id: "r1", usage: { input_tokens: 1, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 2 } } }],
  ]);
  const server = createServer(async (q: IncomingMessage, res: ServerResponse) => {
    let raw = "";
    for await (const ch of q) raw += ch;
    const url = q.url!.split("?")[0]!;
    const json = (x: unknown) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(x)); };
    if (q.method === "GET" && url === `/api/v1/docs/${MEMORY_DB}`) return json({ body: "세션들이 같이 보는 사실이에요.", revision: 1, database: { fields: [{ id: "f0", name: "날짜", type: "date", options: [] }, { id: "f1", name: "상태", type: "select", options: [] }] } });
    if (q.method === "GET" && url === `/api/v1/docs/${MEMORY_DB}/rows`) return json({ rows: MEMORY_ROWS, next: null });
    if (q.method === "GET") return json({ models: [], data: [] });
    got.push({ path: url, body: raw });
    if (url.includes("count_tokens")) return json({ input_tokens: 10 });
    if (url.includes("/responses")) return openai(res);
    anthropic(JSON.parse(raw || "{}"), res);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { origin, got, close: () => server.close(), reads: (path: string | null) => { action = path ? { name: "Read", input: { file_path: path } } : null; }, does: (a: { name: string; input: object } | null) => { action = a; }, reset: () => { got.length = 0; } };
}

/** 세운 저장소를 디스크에(node_modules 없이) */
async function repo() {
  // 세우기 전에 사람이 쓴 AGENTS.md만 있던 저장소(CLAUDE.md 없음): 세운 뒤에도 두 하네스가 그 글을 받아야 한다
  const fs = memory({ "AGENTS.md": `# demo\n\n${MARK.human}: 사람이 쓴 지시 글이에요.\n` });
  const config = defineConfig({
    project: { name: "demo" },
    agents: ["claude", "agents-md"],
    intent: { source: { origin: "https://src.test", originEnv: "SRC_ORIGIN", docPath: "/api/v1/docs/{id}", header: "x-key", keyEnv: "KEY" }, dir: "intents", docs: [{ topic: "rules", doc: "d2" }], code: { roots: ["src"], test: "\\.test\\.ts$" }, agentRules: ["rules"] },
    session: { memory: { doc: MEMORY_DB } },
  });
  const { problems } = await applyProject(config, portsOf(fs));
  expect(problems).toEqual([]);
  const top = mkdtempSync(join(tmpdir(), "dna-journey-"));
  const root = join(top, "repo");
  for (const [p, t] of Object.entries(fs.all)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    // 가짜 원천(선언의 원천)으로 여정을 본다: 시험 조직의 neuron 길(draw)은 빼고 neuron 없는 조직처럼 만든 스크립트로 돈다(neuron 길은 session 시험이 본다)
    writeFileSync(join(root, p), p.endsWith(".mjs") ? t.replace(/"draw":\{[^{}]*\}/, '"draw":null') : t);
    if (p.endsWith(".mjs") || p.endsWith(".sh")) chmodSync(join(root, p), 0o755);
  }
  mkdirSync(join(root, "db"), { recursive: true });
  writeFileSync(join(root, "db", "001.sql"), "create table t (id int);\n");
  spawnSync("git", ["init", "-q"], { cwd: root });
  spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "add", "-A"], { cwd: root });
  spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init"], { cwd: root });
  const home = join(top, "home");
  mkdirSync(home);
  return { top, root, home };
}

// 기기 임시 폴더(세션 상태·재기·작업 단위 기록)는 시험마다 따로: 돌린 훅이 기기의 진짜 임시 폴더(dna-session 등)에 남지 않게
const TMP = mkdtempSync(join(tmpdir(), "dna-journey-tmp-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const run = (cmd: string, args: string[], cwd: string, env: Record<string, string>) =>
  new Promise<{ code: number | null; out: string; err: string }>((done) => {
    const p = spawn(cmd, args, { cwd, env: { PATH: process.env.PATH ?? "", NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost", TMPDIR: TMP, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    const t = setTimeout(() => p.kill("SIGKILL"), 90_000);
    p.on("close", (code) => { clearTimeout(t); done({ code, out, err }); });
  });

describe.skipIf(!CLAUDE && !CODEX)("여정: 진짜 에이전트 CLI가 받는 글", () => {
  let fake: Awaited<ReturnType<typeof fakeServer>>;
  let r: Awaited<ReturnType<typeof repo>>;
  const sourceEnv = () => ({ SRC_ORIGIN: fake.origin, KEY: "k" });
  beforeAll(async () => { fake = await fakeServer(); r = await repo(); });
  // 임시 저장소를 지운다: 루트로 돌면 hoist가 시스템 층(/etc/codex)에 옮겨 적는데, 자리가 남으면 다음 hoist도 그 훅을 지우지 못해 쌓였다(2026-11-06 SessionStart 59개)
  afterAll(() => { fake?.close(); if (r?.top) rmSync(r.top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  const claude = (cwd: string, more: string[] = []) => run("claude", ["-p", "안녕", "--output-format", "json", ...more], cwd, { HOME: r.home, ANTHROPIC_BASE_URL: fake.origin, ANTHROPIC_API_KEY: "sk-ant-test", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", ...sourceEnv() });
  const firstBody = () => fake.got.find((g) => g.path.includes("/messages") && !g.path.includes("count_tokens") && g.body.includes(MARK.agents))?.body ?? fake.got.find((g) => g.path.includes("/messages"))?.body ?? "";

  it.skipIf(!CLAUDE)("Claude: 지시 글과 시작 훅 글(메모리 색인 끝까지)이 첫 요청에 실린다", async () => {
    fake.reset(); fake.reads(null);
    const x = await claude(r.root);
    expect(x.code, x.err).toBe(0);
    const body = firstBody();
    expect(body, "지시 글(CLAUDE.md → AGENTS.md)").toContain(MARK.agents);
    expect(body, "시작 훅 글(프로젝트 메모리)").toContain(MARK.memory);
    expect(body, "훅 글이 잘리지 않음").toContain(MARK.tail);
    expect(body, "경로 규칙은 처음엔 안 실린다").not.toContain(MARK.rule);
    // Claude Code는 CLAUDE.md·CLAUDE.local.md가 있으면 AGENTS.md를 스스로 읽지 않는다(code.claude.com/docs/en/memory#agents-md): 세운 CLAUDE.local.md가 가리지 않아야 한다
    expect(body, "사람이 쓴 AGENTS.md").toContain(MARK.human);
  }, 120_000);

  it.skipIf(!CLAUDE)("Claude: 경로 규칙은 그 경로의 파일을 읽은 뒤의 요청에 실린다", async () => {
    fake.reset(); fake.reads(join(r.root, "db", "001.sql"));
    const x = await claude(r.root);
    expect(x.code, x.err).toBe(0);
    const msgs = fake.got.filter((g) => g.path.includes("/messages") && !g.path.includes("count_tokens"));
    const after = msgs.filter((g) => g.body.includes("tool_result"));
    expect(after.length, "도구 결과를 보낸 요청").toBeGreaterThan(0);
    expect(after.some((g) => g.body.includes(MARK.rule))).toBe(true);
    fake.reads(null);
  }, 120_000);

  it.skipIf(!CLAUDE)("Claude: 경로 규칙을 안 읽고 셸로 그 파일을 고치면 턴 끝에 한 번 막고 열라고 알린다", async () => {
    fake.reset(); fake.does({ name: "Bash", input: { command: "echo '-- x' >> db/001.sql", description: "디비 파일 고치기" } });
    const x = await claude(r.root, ["--allowedTools", "Bash"]);
    expect(x.code, x.err).toBe(0);
    const msgs = fake.got.filter((g) => g.path.includes("/messages") && !g.path.includes("count_tokens"));
    expect(msgs.some((g) => g.body.includes("경로 규칙에 닿는데") && g.body.includes("rule:demo.db")), "막은 까닭이 다음 요청에").toBe(true);
    fake.does(null);
    spawnSync("git", ["checkout", "--", "db/001.sql"], { cwd: r.root });
  }, 120_000);

  it.skipIf(!CLAUDE)("Claude: 위 폴더에서 열어도 옮겨 적은 훅으로 시작 훅 글이 실린다", async () => {
    // Claude 여정이라 Codex 시스템 층은 임시 자리로(루트로 돌아도 기기의 /etc/codex에 쓰지 않는다)
    const hoist = await run(process.execPath, [join(r.root, AGENT_FILE), "install-hooks"], r.root, { HOME: r.home, CODEX_HOME: join(r.home, ".codex"), NEURON_CODEX_SYSTEM_DIR: join(r.home, "etc-codex") });
    expect(hoist.code, hoist.err + hoist.out).toBe(0);
    fake.reset(); fake.reads(null);
    const x = await claude(r.top);
    expect(x.code, x.err).toBe(0);
    expect(fake.got.some((g) => g.body.includes(MARK.memory))).toBe(true);
  }, 120_000);

  it.skipIf(!CODEX)("Codex: 지시 글(AGENTS.md)과 믿기 허락한 시작 훅 글이 첫 요청에 실린다", async () => {
    const codexHome = join(r.home, ".codex");
    mkdirSync(codexHome, { recursive: true });
    writeFileSync(join(codexHome, "config.toml"), `model_provider = "fake"\nmodel = "m"\n[model_providers.fake]\nname = "fake"\nbase_url = "${fake.origin}/v1"\nwire_api = "responses"\nenv_key = "FAKE_KEY"\n[features]\nplugins = false\nplugin_discovery_prefetch = false\n`);
    const hoist = await run(process.execPath, [join(r.root, AGENT_FILE), "install-hooks"], r.root, { HOME: r.home, CODEX_HOME: codexHome });
    expect(hoist.code, hoist.err + hoist.out).toBe(0);
    fake.reset();
    const x = await run("codex", ["exec", "--skip-git-repo-check", "안녕"], r.root, { HOME: r.home, CODEX_HOME: codexHome, FAKE_KEY: "k", ...sourceEnv() });
    expect(x.code, x.err.slice(-2000)).toBe(0);
    const body = fake.got.find((g) => g.path.includes("/responses"))?.body ?? "";
    expect(body, "지시 글").toContain(MARK.agents);
    expect(body, "사람이 쓴 AGENTS.md").toContain(MARK.human);
    expect(body, "시작 훅 글").toContain(MARK.memory);
  }, 120_000);
});
