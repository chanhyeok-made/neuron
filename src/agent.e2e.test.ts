/**
 * 처음부터 끝까지(에이전트 입구): 빈 저장소에 neuron으로 세우고, node만으로(node_modules 없이) 만든 파일을 실제로 돌려 의도한 고리 전체를 본다.
 * 세우기 → 세션 시작(노출) → 규칙 글이 실림 → 전문 읽기(show, 연 때) → 샌 규칙 적기(leak) → 돌아보기(review) → 턴 끝.
 * 그리고 지시 글·훅이 부르는 명령이 모두 실제로 있는지(없는 명령을 부르라고 적지 않는지) 본다
 * @intent rule:neuron.checks-guard@1 principle:code.one-implementation@1 rule:neuron.measure-events@1 rule:neuron.nodes@1
 */
import { FLOOR_COMMAND } from "./setup/modules/floor";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { basename, dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_FILE, AGENT_MODES, agentCallsIn, HOOK_MODES, OLD_AGENT_FILES } from "./setup/domain/agent-cli";
import type { NeuronConfig } from "./setup/domain/config";
import { defineConfig } from "./__fixtures__/example-assembly";
import { HOIST_SKIP } from "./setup/domain/hook-settings";
import { HOOK_DEADLINE_ENV, HOOK_RESERVE_MS } from "./setup/domain/hook-io";
import { keyNameOf, sourceKindOf, sourceOriginEnv, worklogToolOf } from "./__fixtures__/example-assembly";
import { DECLARATION_IMPORT } from "./setup/domain/pin";
/** 기본 원천 종류(선언이 kind를 비운 것)의 작업 기록 묶음 파일·기본 주소 */
const HOOK_PACK_FILES = worklogToolOf(undefined)!.packFiles;
const KIND_ORIGIN = (sourceKindOf(undefined).resolve({}) as { ok: true; source: { origin: string } }).source.origin;
import type { DocSource, Files, Ports } from "./setup/ports";
import { intentShow } from "./setup/use-cases/intent";
import { applyProject, planProject } from "./setup/use-cases/terraform";
import { METRIC_SINK } from "./metrics/domain/wire";
import { METRIC_SCHEMA } from "./metrics/domain/event";
import { PLACE_MARKER } from "./contracts/place";
import { HOOK_FILE } from "./setup/domain/hook-dispatch";
import { assembly, harnessIds, harnessTable, installAssembly } from "./assembly";
import { ORG } from "./contracts/org";
import { SESSION_CONFIG_ENV } from "./contracts/session-config";
import { START_PROOF_ENV, START_PROOF_FORMAT, START_PROOF_MARK, startFailPath, startFailRead, START_OPEN_ENV, startProofFor, startProofRead } from "./contracts/start-proof";

const PRINCIPLES = "원칙 글이에요.\n\n- **사실만 저장한다.** — 왜: 어긋난다. `principle:data.facts-only` · 판 2\n- **관계는 고정 id로.** — 왜: 끊긴다. `principle:data.fixed-ids` · 판 1";
const RULES = [
  "규칙 글이에요.",
  "",
  "### 작업 기록",
  "`concept:demo.worklog` · 판 3",
  "",
  "부탁마다 기록을 남겨요. 다음 사람이 다시 묻지 않게요.",
  "",
  "### 작업 문서",
  "`concept:demo.workdoc` · 판 1",
  "",
  "작업 문서는 묶음 아래에 둬요. 제목은 하는 일로.",
  "- 속한 개념: `concept:demo.worklog`",
  "",
  "### 비공개",
  "`rule:demo.private` · 판 1",
  "",
  "저장소는 공개하지 않아요.",
  "- 걸리는 개념: `concept:demo.worklog`",
].join("\n");
const MEM_DOC = "52f2af86-a319-4ae4-8dd3-f709747afad2";
const BODIES: Record<string, string> = { d1: PRINCIPLES, d2: RULES };

function codexTrustFixture(dir: string) {
  const bin = join(dir, "codex-trust.mjs");
  cpSync(fileURLToPath(new URL("./__fixtures__/codex-trust.mjs", import.meta.url)), bin);
  chmodSync(bin, 0o755);
  return bin;
}

/** 재기는 코드에 둔 재기 싱크 주소로 간다: 세운 뒤 디스크에 쓸 때 이 주소만 기기 안의 가짜 싱크로 바꾼다 */
const PH = METRIC_SINK.host!;
const configOf = (host: string | null, more: Partial<NeuronConfig> = {}) =>
  defineConfig({
    ...more,
    project: more.project ?? { name: "demo" },
    intent: more.intent ?? { source: { origin: "https://src.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" }, dir: "intents", docs: [{ topic: "principles", doc: "d1" }, { topic: "rules", doc: "d2" }], code: { roots: ["src"], test: "\\.test\\.ts$" }, principles: ["principles"], agentRules: ["rules"] },
    agents: ["claude", "agents-md"],
    worklog: { calendar: { name: "Work", id: "c1" } },
    ci: { provider: "github" },
    ...(host ? { metrics: {} } : {}),
  });

function memory(files: Record<string, string> = {}): Files & { all: Record<string, string> } {
  return { all: files, read: (p) => files[p] ?? null, write: (p, t) => { files[p] = t; }, remove: (p) => { delete files[p]; }, list: (d) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).sort() };
}
const docs: DocSource = { read: async (id) => ({ ok: true, body: BODIES[id] ?? "", revision: 1 }) };
const pack = Object.fromEntries(HOOK_PACK_FILES.map((f) => [f, f.endsWith("hooks.json") ? "{}" : `// ${f}`]));
const portsOf = (files: Files): Ports => ({ files, docs: () => docs, remote: { get: async (u) => pack[u.split("/").pop()!] ?? null }, secrets: () => true });

type Sent = { event: string; distinct_id: string; properties: Record<string, unknown> };
async function fakeSink(): Promise<{ host: string; got: Sent[]; close: () => void }> {
  const got: Sent[] = [];
  const server = createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { got.push(...JSON.parse(b).batch); r.end("{}"); }); });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return { host: `http://127.0.0.1:${(server.address() as { port: number }).port}`, got, close: () => server.close() };
}

/** 빈 저장소에 세우고 디스크에 쓴다(node_modules 없이). 예전 입구가 있던 저장소면 지워지는지도 본다 */
async function repoOf(host: string | null, before: Record<string, string> = {}, more: Partial<NeuronConfig> = {}, keep: { neuron?: boolean } = {}) {
  const fs = memory({ ...before });
  const config = configOf(host, more);
  const { problems } = await applyProject(config, portsOf(fs));
  expect(problems).toEqual([]);
  const root = join(mkdtempSync(join(tmpdir(), "dna-e2e-")), "repo"); // 위 폴더(prepare가 AGENTS.md를 쓴다)도 시험마다 따로
  mkdirSync(root);
  for (const [p, t] of Object.entries(fs.all)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    // 가짜 원천(선언의 원천)으로 본다: 시험 조직의 neuron 길(draw)은 빼고 neuron 없는 조직처럼 만든 스크립트로 돈다(neuron 길은 session 시험이 본다)
    const u = p.endsWith(".mjs") && !keep.neuron ? t.replace(/"draw":\{[^{}]*\}/, '"draw":null') : t;
    writeFileSync(join(root, p), host ? u.replaceAll(PH, host) : u);
    if (p.endsWith(".mjs") || p.endsWith(".sh")) chmodSync(join(root, p), 0o755);
  }
  const tmp = join(root, "tmp");
  const sub = join(root, "src", "deep");
  mkdirSync(tmp);
  mkdirSync(sub, { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ devDependencies: { [DECLARATION_IMPORT]: "github:o/acme-dna#v0.47.0" } }));
  /** 하위 폴더에서 부른다(루트는 파일 자리에서 찾아야 한다). 세션 id는 env(에이전트) 또는 훅 입력 */
  const run = (args: string[], input: object | null | string, env: Record<string, string> = {}) =>
    new Promise<{ code: number | null; out: string; err: string }>((done) => {
      const p = spawn(process.execPath, [join(root, AGENT_FILE), ...args], { cwd: sub, env: { PATH: process.env.PATH, TMPDIR: tmp, HOME: join(tmp, "home"), GITHUB_REPOSITORY: "o/r", ...env } });
      let out = "", err = "";
      p.stdout.on("data", (d) => (out += d));
      p.stderr.on("data", (d) => (err += d));
      if (typeof input === "string") p.stdin.end(input);
      else if (input) p.stdin.end(JSON.stringify(input));
      else p.stdin.end();
      p.on("close", (code) => done({ code, out, err }));
    });
  return { problems, fs, config, root, tmp, run, work: (s: string) => readFileSync(join(tmp, "dna-work", `${s}.jsonl`), "utf8") };
}

const T = (x: object) => JSON.stringify(x);
const transcript = [T({ type: "user", promptId: "p1", message: { role: "user", content: "ㄱㄱ" } }), T({ type: "assistant", version: "2.1.317", message: { id: "m1", model: "claude-opus-5-5", usage: { input_tokens: 3, output_tokens: 20 }, content: [{ type: "tool_use", id: "t1", name: "Bash" }] } }), T({ type: "assistant", message: { id: "m2", model: "claude-opus-5-5", usage: { input_tokens: 2, cache_read_input_tokens: 801 }, content: [{ type: "text" }] } })];

// 실제 Node·Git·훅 프로세스를 여러 번 잇는 여정이다. 제품 훅의 기한은 따로 검증한다.
describe("빈 저장소에서 처음부터 끝까지", { timeout: 30_000 }, () => {
  it("세우면 입구 하나가 생기고, 예전 입구는 지워지며, 다시 세워도 바꿀 것이 없다", async () => {
    const r = await repoOf(null, Object.fromEntries(OLD_AGENT_FILES.map((p) => [p, "// 예전"])));
    expect(r.problems).toEqual([]);
    expect(Object.keys(r.fs.all)).toContain(AGENT_FILE);
    for (const p of OLD_AGENT_FILES) expect(r.fs.all[p]).toBeUndefined();
    expect((await planProject(r.config, portsOf(r.fs))).changes).toEqual([]);
    for (const p of Object.keys(r.fs.all).filter((x) => x.endsWith(".mjs"))) expect(spawnSync(process.execPath, ["--check", join(r.root, p)]).status, p).toBe(0);
  });

  it("지시 글·훅·규칙 파일이 부르는 입구 명령은 모두 있고, 훅이 부르는 파일은 모두 세워져 있다", async () => {
    const r = await repoOf("http://127.0.0.1:9");
    const texts = Object.entries(r.fs.all).filter(([p]) => !p.endsWith(".mjs") || p !== AGENT_FILE);
    const calls = texts.flatMap(([, t]) => agentCallsIn(t));
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((m) => !([...AGENT_MODES, ...HOOK_MODES] as string[]).includes(m))).toEqual([]);
    // 지시 글은 일하는 세션이 쓸 명령(show·boot)만 알려 주고, 돌아보기(leak·review)는 싣지 않는다(나중에 몰아서 돌아본다)
    const agents = r.fs.all["AGENTS.override.md"]!;
    for (const m of ["show", "boot"]) expect(agentCallsIn(agents)).toContain(m);
    for (const m of ["leak", "review"]) expect(agentCallsIn(agents)).not.toContain(m);
    // 훅 명령의 파일은 세워져 있고, 입구를 부르는 훅은 훅 명령만 쓴다
    const settings = JSON.parse(r.fs.all[".claude/settings.local.json"]!) as { hooks: Record<string, { hooks: { command: string }[] }[]> };
    const commands = Object.values(settings.hooks).flat().flatMap((h) => h.hooks.map((x) => x.command));
    for (const c of commands) {
      const file = /\$CLAUDE_PROJECT_DIR"?\/(\S+?)"?(?:\s|$)/.exec(c)?.[1];
      expect(file && existsSync(join(r.root, file)), c).toBe(true);
      const mode = new RegExp(`${AGENT_FILE.replace(/\./g, "\\.")}"?\\s+(\\w+)`).exec(c)?.[1];
      if (mode) expect(HOOK_MODES as readonly string[]).toContain(mode);
    }
    // 받은 요청 싣기(inbox)는 받은함(feedback)을 선언한 저장소에만, 문(owned)은 scope project 훅(작업 기록)이 있을 때만 붙고, guard는 예전 훅 표의 이름이라 새 표에 달지 않는다
    expect(commands.filter((c) => c.includes(AGENT_FILE)).length).toBe(HOOK_MODES.length - 3);
    // 지시 글은 없는 neuron 명령을 부르지 않는다(사람이 쓰는 문)
    const cli = readFileSync(join(import.meta.dirname, "cli.ts"), "utf8").split("\n")[2]!;
    const known = new Set([...cli.matchAll(/\b([a-z]+)\b/g)].map((m) => m[1]!));
    const npx = Object.values(r.fs.all).flatMap((t) => [...t.matchAll(/(?:npx dna|node \.neuron\/neuron\.mjs) ([a-z]+)/g)].map((m) => m[1]!));
    expect(npx.length).toBeGreaterThan(0);
    expect(npx.filter((c) => !known.has(c))).toEqual([]);
  });

  it("세션 시작부터 돌아보기까지: 이벤트는 가림을 지나고, 돌아보기는 이 일의 실린 글·연 의도·샌 규칙을 본다", async () => {
    const ph = await fakeSink();
    const r = await repoOf(ph.host);
    const s1 = { CLAUDE_CODE_SESSION_ID: "s1" };
    expect((await r.run(["start"], { session_id: "s1", source: "startup", model: "claude-opus-5-5" })).code).toBe(0);
    const ruleFile = join(r.root, ".claude", "rules", "dna", "x.md");
    mkdirSync(dirname(ruleFile), { recursive: true });
    writeFileSync(ruleFile, "- **비공개** `rule:demo.private`");
    // 실린 그 순간 rule.loaded(돌아보기를 기다리지 않는다)
    expect((await r.run(["loaded"], { session_id: "s1", hook_event_name: "InstructionsLoaded", file_path: ruleFile, load_reason: "path_glob_match" })).code).toBe(0);

    // 전문 읽기: CLI(npx dna intent show)와 글자 하나 다르지 않다. 아래 마디는 한 줄만(한 단계씩)
    const files = { read: (p: string) => r.fs.all[p] ?? null, list: (d: string) => Object.keys(r.fs.all).filter((p) => p.startsWith(`${d}/`)).sort() } as Files;
    for (const id of ["principle:data.facts-only", "concept:demo.worklog", "rule:demo.private"]) {
      const shown = await r.run(["show", `${id}@9`], null, s1);
      expect(shown.code, id).toBe(0);
      expect(shown.out.trimEnd()).toBe(intentShow(r.config.intent!, files, id));
    }
    const parent = (await r.run(["show", "concept:demo.worklog"], null, s1)).out;
    expect(parent).toContain("아래 마디(본문은 `node .neuron/agent.mjs show <id>`):\n- **작업 문서** `concept:demo.workdoc` — 작업 문서는 묶음 아래에 둬요.");
    expect(parent).not.toContain("제목은 하는 일로");
    expect((await r.run(["show", "rule:none"], null, s1)).code).toBe(1);
    expect((await r.run(["show"], null, s1)).code).toBe(1);
    // 셸 훅이 입구로 연 것을 센다
    expect((await r.run(["tool"], { session_id: "s1", tool_name: "Bash", tool_input: { command: "node .neuron/agent.mjs show rule:demo.private" } })).code).toBe(0);

    // 샌 규칙: 틀린 것은 막고, 맞으면 기기 기록과 재기 둘 다
    expect((await r.run(["leak", "rule:demo.private", "--cause", "nope"], null, s1)).code).toBe(1);
    expect((await r.run(["leak", "not an id", "--cause", "ignored"], null, s1)).code).toBe(1);
    expect((await r.run(["leak", "rule:demo.private", "--cause", "ignored", "--ref", "a b"], null, s1)).code).toBe(1);
    const leaked = await r.run(["leak", "rule:demo.private", "--cause", "ignored", "--ref", "c0ffee#2", "--fixed", "https://github.com/o/r/pull/7"], null, s1);
    expect(leaked.code).toBe(0);
    expect(leaked.out).toContain("rule:demo.private@1 (ignored)");
    expect((await r.run(["leak", "unknown", "--cause", "missing"], null, s1)).code).toBe(0);

    // 돌아보기
    const review = await r.run(["review"], null, s1);
    expect(review.code).toBe(0);
    expect(review.out).toContain("- .claude/rules/dna/x.md (path_glob_match): rule:demo.private");
    expect(review.out).toContain("색인에서 본문을 연 의도 1개: rule:demo.private");
    expect(review.out).toContain("샌 규칙 2개");
    expect(review.out).toContain("- rule:demo.private (ignored, 실림(차례 모름), 열었음(차례 모름)): 검사로 옮겨요");
    // 돌아본 뒤는 새 일이다
    expect((await r.run(["review"], null, s1)).out).toContain("샌 규칙은 없어요. 사람이 고쳐 준 것이 있었는데 적지 않았으면 지금 `node .neuron/agent.mjs leak <규칙 id> --cause <까닭> [--at <샌 때 UTC ISO 시각>] [--ref <고장·실수를 본 곳>] [--fixed <반영한 곳> [--fixed-at <반영한 때>]]`");
    expect((await r.run(["stop"], { session_id: "s1", prompt_id: "p1", transcript_path: join(r.root, "t.jsonl") })).code).toBe(0);
    writeFileSync(join(r.root, "t.jsonl"), transcript.join("\n"));
    expect((await r.run(["stop"], { session_id: "s1", prompt_id: "p1", transcript_path: join(r.root, "t.jsonl"), stop_hook_active: true })).code).toBe(0);
    ph.close();

    // 훅마다 한 번(hook.ran): 자주 도는 훅은 네트워크를 기다리지 않고 쌓기만 하고, 다음 보내기(세션 시작·턴 끝)가 함께 보낸다.
    // 턴 끝 훅은 제 것을 그 턴에 보낸다: 마지막 턴 끝 뒤에 기기에 남는 것이 없다(세션이 끝나 다음 훅이 없어도 빠지지 않게)
    const hooks = ph.got.filter((e) => e.event === "hook.ran").map((e) => e.properties);
    expect(hooks.map((h) => [h.judges, h.hook, h.verdict])).toEqual([[["start"], "session-start", "none"], [["loaded"], "instructions-loaded", "none"], [["tool"], "after-tool", "none"], [["stop"], "stop", "none"], [["stop"], "stop", "none"]]);
    expect(hooks[4]).toMatchObject({ trace: "p1", parent: "p1", ms: expect.any(Number) });
    // 이어 가는 끝(stop_hook_active)이었나는 끝 판정 줄에 싣는다(같은 까닭으로 되풀이해 막는지 본다)
    expect([hooks[3]?.again, hooks[4]?.again]).toEqual([undefined, true]);
    expect(readFileSync(join(r.tmp, "dna-metrics", "spool.jsonl"), "utf8")).not.toContain('"hook.ran"');
    ph.got.splice(0, ph.got.length, ...ph.got.filter((e) => e.event !== "hook.ran"));

    // 종류는 event에, 세션은 distinct_id에. 추적은 trace·span·parent 칸 그대로(재기 싱크가 그 칸으로 묶는다)
    expect(ph.got.map((e) => e.event)).toEqual(["session.started", "rule.loaded", "rule.opened", "rule.leaked", "rule.leaked", "turn.ended", "llm.called", "llm.called", "tool.called"]);
    expect(new Set(ph.got.map((e) => e.distinct_id))).toEqual(new Set(["s1"]));
    const [started, loaded, opened, leak, , turn, gen1, gen2, span] = ph.got.map((e) => e.properties);
    expect(turn).toMatchObject({ trace: "p1" });
    // 모든 이벤트에 neuron 프로젝트 이름(선언의 project.name)
    expect(new Set(ph.got.map((e) => e.properties.project))).toEqual(new Set([r.config.project.name]));
    // 수 묶음(tokens·tools·context)은 칸_키로 펴서 간다(재기 싱크는 맨 위 키만 읽는다)
    expect(gen1).toMatchObject({ trace: "p1", span: "m1", parent: "p1", model: "claude-opus-5-5", tokens_input: 3, tokens_output: 20 });
    expect(gen1).not.toHaveProperty("tokens");
    expect(gen2).toMatchObject({ span: "m2", tokens_cacheRead: 801 });
    expect(span).toMatchObject({ span: "t1", parent: "m1", name: "Bash", tool: "bash" });
    // neuron 칸은 이 입구를 만든 판만(terraform 시험): 판을 모르는 가짜 포트로 세웠으니 자리 package.json에 건 0.47.0으로 짐작하지 않고 싣지 않는다.
    // 새 판 받기 전의 가지는 옛 의존성을 단 채 새 판 훅을 돈다(2026-11-16 재기: 같은 세션이 0.306.0·0.282.0·0.306.1로 찍혔다)
    expect(started).not.toHaveProperty("dna");
    expect(started).toMatchObject({ repo: "o/r", session: "s1", source: "hook", rules: expect.arrayContaining(["rule:demo.private@1"]), index: expect.arrayContaining(["principle:data.facts-only@2"]) });
    expect(opened).toMatchObject({ rule: "rule:demo.private", rev: 1, source: "hook" });
    expect(leak).toMatchObject({ rule: "rule:demo.private", rev: 1, cause: "ignored", source: "agent", session: "s1", ref: "c0ffee#2", fixed: "https://github.com/o/r/pull/7" });
    expect(loaded).toMatchObject({ rule: "rule:demo.private", rev: 1, source: "hook" });
    expect(turn).toMatchObject({ calls: 2, tools_bash: 1, turn: "p1", context_start: 3, context_end: 803, context_peak: 803, grew: { Bash: 800 }, session: "s1" });
    // 명령 글·대화·파일 경로는 어디에도 실리지 않는다
    expect(JSON.stringify(ph.got)).not.toMatch(/node \.(?:dna|neuron)|ㄱㄱ|rules\/dna/);
  });

  it("저장소 밖(위 폴더)에서 연 세션: boot가 그 저장소의 세션 시작 훅을 그대로 돌려 넣을 글을 낸다", async () => {
    const r = await repoOf(null);
    expect(r.fs.all["AGENTS.override.md"]).toContain("node .neuron/agent.mjs boot");
    // 자리 입구는 Claude 훅 표를 알린다: 기기 디스패처가 고를 훅이 없는 줄에는 입구를 띄우지 않는다(domain/device-dispatch placeLineIdle)
    expect(r.fs.all[".neuron/agent.mjs"]).toContain('// dna-place-hook-table {"claude-code":{"file":".claude/settings.local.json","always":["SessionStart","Stop"]}}\n');
    // 시작 훅 하나를 더한다: 훅 입력(표준 입력)과 저장소 자리(CLAUDE_PROJECT_DIR)를 받아 Claude 훅 모양으로 글을 낸다
    const settingsPath = join(r.root, ".claude", "settings.local.json");
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    settings.hooks.SessionStart.push({ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/hello.sh', timeout: 5 }] });
    writeFileSync(settingsPath, JSON.stringify(settings));
    // Codex 몫은 Codex 어댑터가 만든 저장소 훅(.codex/hooks.json)에서만 읽는다: 사람이 단 훅도 거기에
    const codexRepoPath = join(r.root, ".codex", "hooks.json");
    const codexRepo = JSON.parse(readFileSync(codexRepoPath, "utf8"));
    codexRepo.hooks.SessionStart.push({ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/hello.sh', timeout: 5 }] });
    writeFileSync(codexRepoPath, JSON.stringify(codexRepo));
    writeFileSync(join(r.root, "hello.sh"), '#!/bin/sh\nin=$(cat)\ncase "$in" in *startup*) src=startup ;; *) src=none ;; esac\nprintf \'{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"메모리 %s %s"}}\' "$CLAUDE_PROJECT_DIR" "$src"\n');
    chmodSync(join(r.root, "hello.sh"), 0o755);
    const booted = await r.run(["boot"], null, { CLAUDE_CODE_SESSION_ID: "s9" });
    expect(booted.code).toBe(0);
    expect(booted.out.trim()).toBe(`메모리 ${r.root} startup`);
    // 시작 훅은 함께 돈다: 서로를 기다리는 둘이 다 끝난다(하나씩 돌리면 앞 훅이 뒤 훅을 못 만나 "혼자"다). 글은 받은 차례대로다.
    // 한도가 지난 훅은 셸의 자식이 관을 쥐고 있어도 끊고 그렇다고 싣는다
    const meet = (me: string, you: string) => ({ type: "command", command: `: > "$CLAUDE_PROJECT_DIR/${me}.here"; n=0; while [ ! -e "$CLAUDE_PROJECT_DIR/${you}.here" ] && [ $n -lt 50 ]; do sleep 0.1; n=$((n+1)); done; [ -e "$CLAUDE_PROJECT_DIR/${you}.here" ] && echo "${me} 만남" || echo "${me} 혼자"`, timeout: 20 });
    settings.hooks.SessionStart = [{ hooks: [meet("a", "b"), { type: "command", command: "sleep 30; true", timeout: 1 }, meet("b", "a")] }];
    writeFileSync(settingsPath, JSON.stringify(settings));
    const t0 = Date.now();
    expect((await r.run(["boot"], null)).out.trim().split("\n\n")).toEqual(["a 만남", "세션 시작 훅(other)이 멈춰 그 일을 하지 않았어요: 기한(1000ms) 안에 끝나지 않았어요", "b 만남"]);
    expect(Date.now() - t0).toBeLessThan(15_000);
    // 시작 훅이 없는 저장소면 분명히 실패한다
    settings.hooks.SessionStart = [];
    writeFileSync(settingsPath, JSON.stringify(settings));
    expect((await r.run(["boot"], null)).code).toBe(1);
  });

  it("위 폴더에서 뜬 세션: 설정 스크립트 뒤에 함께 클론된 dna 저장소도 디스패처가 그 저장소 훅을 모두 돌린다(2026-11-06 제보 3451bbec·ad80542b)", async () => {
    const r = await repoOf("http://127.0.0.1:9"); // 재기를 켜 둔다(보내지 못한 줄은 쌓인다: 끝 훅 재기를 본다)
    const parent = mkdtempSync(join(tmpdir(), "dna-sib-"));
    const a = join(parent, "a"), b = join(parent, "b");
    cpSync(r.root, a, { recursive: true });
    const home = join(parent, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    // Codex 시스템 층은 임시 자리로: 루트로 돌아도 기기의 /etc/codex에 쓰지 않는다
    const env = { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, NEURON_CODEX_SYSTEM_DIR: join(parent, "etc-codex") };
    // 설정 스크립트가 돌 때는 a만 있었다
    expect(spawnSync(process.execPath, [join(a, AGENT_FILE), "hoist"], { env, encoding: "utf8" }).status).toBe(0);
    // hoist는 이 기기의 자리 목록에 자리를 더한다(끝낼 때 다른 자리에 남긴 것을 보는 기준)
    expect(JSON.parse(readFileSync(join(home, ".neuron", "places.json"), "utf8"))).toContainEqual({ root: a, project: "demo" });
    // b는 나중에 클론된다: 시작 글·메모리 옮기기(Write 뒤, 따로 도는 훅)·턴 끝 막기 훅이 있다
    // 자리마다 제 입구가 제 훅을 돌린다(기기 디스패처는 자리를 찾아 부르기만)
    cpSync(r.root, b, { recursive: true });
    const out = (t: string) => `printf '{"hookSpecificOutput":{"hookEventName":"%s","additionalContext":"%s %s"}}' ${t} "$CLAUDE_PROJECT_DIR" "$(pwd)"`;
    writeFileSync(join(b, ".claude", "settings.local.json"), JSON.stringify({ hooks: {
      SessionStart: [{ hooks: [{ type: "command", command: `${HOIST_SKIP}${out("SessionStart")}` }] }],
      PostToolUse: [{ matcher: "Write|Edit", hooks: [{ type: "command", command: out("PostToolUse"), async: true }] }],
      Stop: [{ hooks: [{ type: "command", command: `printf '{"decision":"block","reason":"b 막음"}'` }] }],
    } }));
    const user = () => JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const dispatch = (event: string, bg: boolean) => (user().hooks[event] ?? []).flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).filter((h: { command: string; async?: boolean }) => h.command.includes("# dna-hoist-dispatch") && !!h.async === bg);
    // 줄은 a가 hoist할 때 a의 훅 표만큼 달렸다(때마다 하나, 고를 훅이 없는 줄은 없다). 늘 띄우는 때(시작·끝)는 두 줄 다 모두 매치
    const lineOf = (event: string, bg: boolean) => (user().hooks[event] ?? []).filter((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks.some((h) => h.command.includes("# dna-hoist-dispatch") && !!h.async === bg));
    for (const e of ["SessionStart", "Stop"]) for (const bg of [false, true]) expect(lineOf(e, bg).map((g: { matcher?: string }) => g.matcher), e).toEqual(["*"]);
    for (const e of ["PreToolUse", "PostToolUse", "UserPromptSubmit", "InstructionsLoaded"]) for (const bg of [false, true]) expect(dispatch(e, bg).length, e).toBeLessThanOrEqual(1);
    const wrote = (bg: boolean) => (lineOf("PostToolUse", bg)[0]?.matcher ?? "").split("|").includes("Write");
    expect(wrote(true), "b의 Write 훅은 a의 줄에 없다").toBe(false);
    const fire = (event: string, bg: boolean, input: object, cwd = parent) => spawnSync("sh", ["-c", `node '${join(home, ".neuron", "dispatch.mjs")}' claude-code ${event}${bg ? " async" : ""}`], { cwd, env: { ...env, CLAUDE_PROJECT_DIR: cwd }, input: JSON.stringify(input), encoding: "utf8" }).stdout.trim();
    const started = JSON.parse(fire("SessionStart", false, { source: "startup" })).hookSpecificOutput.additionalContext;
    expect(started).toContain(`${b} ${b}`);
    // hoist하지 않은 b의 시작 훅이 제 표가 줄에 덮이지 않은 것을 보고 줄을 다시 달고 한 번 알린다(Claude는 다음 세션부터 읽는다)
    expect(started).toContain("줄을 다시 달았어요");
    expect(wrote(true), "다시 단 줄은 b의 Write 훅을 덮는다").toBe(true);
    expect(JSON.parse(fire("SessionStart", false, { source: "startup" })).hookSpecificOutput.additionalContext, "덮였으면 다시 알리지 않는다").not.toContain("줄을 다시 달았어요");
    expect(JSON.parse(fire("PostToolUse", true, { tool_name: "Write" })).hookSpecificOutput.additionalContext).toContain(`${b} ${b}`);
    expect(fire("PostToolUse", true, { tool_name: "Bash" })).not.toContain(b);
    expect(JSON.parse(fire("Stop", false, {})).reason).toContain("b 막음");
    // 끝 훅 재기(measureStop): 세션 끝 한 번에 이 자리의 끝 훅 몇이 돌았고 어느 훅이 막았나, 이어 가는 끝(stop_hook_active)이었나. 까닭 글은 싣지 않는다
    expect(JSON.parse(fire("Stop", false, { stop_hook_active: true })).reason).toContain("b 막음");
    const spool = join(r.tmp, "dna-metrics", "spool.jsonl");
    // 자리마다 한 줄: a는 neuron 끝 훅을 돌리고 막지 않았고(시작하지 않은 세션), b는 제 훅 하나가 막았다
    const stops = readFileSync(spool, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.kind === "hook.ran" && e.hook === "stop" && e.judges?.[0] === "place-hooks");
    const told = JSON.stringify(stops.map((e) => ({ calls: e.calls, blocked: e.blocked, again: e.again, ms: e.ms }))); // 어긋나면 무엇이 쌓였나를 함께 보인다
    expect(stops.filter((e) => !e.blocked).map((e) => [e.calls > 1, e.again]), told).toEqual([[true, undefined], [true, true]]);
    expect(stops.filter((e) => e.blocked).map((e) => [e.calls, e.blocked, e.again]), told).toEqual([[1, ["other"], undefined], [1, ["other"], true]]);
    expect(readFileSync(spool, "utf8")).not.toContain("b 막음");
    // 이어 연 창(resume)에는 (세션 id가 없는 끝 훅은 가장 최근 세션 기록을 고르니, 끝 훅 재기 뒤에 세션을 연다)
    // 이 창에 이미 실은 시작 글을 다시 싣지 않고 뺐다고 밝힌다. 압축(compact)은 창이 비니 다시 싣는다
    const sid = { session_id: "resume-e2e" };
    expect(JSON.parse(fire("SessionStart", false, { source: "startup", ...sid })).hookSpecificOutput.additionalContext).toContain(`${b} ${b}`);
    const resumed = JSON.parse(fire("SessionStart", false, { source: "resume", ...sid })).hookSpecificOutput.additionalContext;
    expect(resumed).not.toContain(`${b} ${b}`);
    expect(resumed).toContain("이어 연 창이라");
    expect(JSON.parse(fire("SessionStart", false, { source: "compact", ...sid })).hookSpecificOutput.additionalContext).toContain(`${b} ${b}`);
    // 저장소 안에서 뜬 세션이면 옆 저장소는 그 세션의 일이 아니다
    expect(fire("Stop", false, {}, a)).not.toContain("b 막음");
    // 다른 저장소에서 다시 옮겨도 디스패처는 하나뿐이고 b는 한 번만 돈다
    cpSync(a, b, { recursive: true, force: true });
    writeFileSync(join(b, ".claude", "settings.local.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: `printf '{"decision":"block","reason":"b 막음"}'` }] }] } }));
    expect(spawnSync(process.execPath, [join(b, AGENT_FILE), "hoist"], { env, encoding: "utf8" }).status).toBe(0);
    expect(dispatch("Stop", false)).toHaveLength(1);
    expect(JSON.parse(fire("Stop", false, {})).reason.split("b 막음").length - 1).toBe(1);
    // 옛 판을 건 저장소가 제 훅을 글 그대로 또 옮겨 두면, 디스패처는 그 저장소를 건너뛴다(옮긴 훅이 돈다, 두 번 돌지 않게)
    const withOld = user();
    withOld.hooks.Stop.push({ hooks: [{ type: "command", command: `(cd '${b}' && x stop) # dna-hoist:${b}` }] });
    writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify(withOld));
    expect(fire("Stop", false, {})).not.toContain("b 막음");
    rmSync(parent, { recursive: true, force: true });
   }, 30_000); // 훅 프로세스를 열다섯 번쯤 실제로 띄운다(main CI에서 4.0~4.9초라 기본 5초에 닿았다, PR #521)
  it("자리 입구는 제 판정을 자식 node 없이 돈다: 도구 한 번·끝 한 번에 이 입구의 판정마다 node를 띄우지 않고, 기기의 다른 자리가 0곳이든 2000곳이든 띄우는 수가 같다(2026-12-23 자리 실측)", async () => {
    // 훅 하나에 node 하나이던 것(도구 한 번에 node 5~7개, 2026-12-23 자리 실측): 이 입구 파일을 부르는 이 자리 판정은 자리 입구 프로세스 안에서 돈다(guard는 시험을 길게 돌려 띄운다)
    const r = await repoOf("http://127.0.0.1:9", {}, { guards: false });
    const parent = mkdtempSync(join(tmpdir(), "dna-inline-")), a = join(parent, "a"), home = join(parent, "home");
    cpSync(r.root, a, { recursive: true });
    mkdirSync(join(home, ".claude"), { recursive: true });
    // 셔뱅(#!/usr/bin/env node)으로 뜨는 node만 센다: 자리 입구·디스패처는 절대 경로 node로 뜨고, 훅 자식은 셸에서 PATH의 node로 뜬다
    const bin = join(parent, "count-bin"), log = join(parent, "node.log"), real = process.execPath;
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "node"), `#!/bin/sh\necho "$@" >> "${log}"\nexec "${real}" "$@"\n`);
    chmodSync(join(bin, "node"), 0o755);
    // git remote는 세션마다 자리별로 한 번만 뜬다(설계 8c8464b4 걸음 5 결과: 모든 때에 한 번씩 떴다): 같은 세션의 훅 열둘을 지나도 한 번
    const gitLog = join(parent, "git.log"), realGit = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
    writeFileSync(join(bin, "git"), `#!/bin/sh\necho "$@" >> "${gitLog}"\nexec "${realGit}" "$@"\n`);
    chmodSync(join(bin, "git"), 0o755);
    // 모든 node(절대 경로로 뜬 것까지)는 --require로 센다: 디스패처가 자리 입구를 따로 띄우면 "agent.mjs hooks" 줄이 남는다(설계 8c8464b4 걸음 6c, 디스패처 하나에 node 2개였다)
    const every = join(parent, "every.log"), counter = join(parent, "count.cjs");
    writeFileSync(counter, `require("fs").appendFileSync(${JSON.stringify(every)}, process.argv.slice(1).join(" ") + "\\n");\n`);
    const env = { PATH: bin + ":" + (process.env.PATH ?? ""), HOME: home, TMPDIR: r.tmp, NEURON_CODEX_SYSTEM_DIR: join(parent, "etc-codex") };
    expect(spawnSync(process.execPath, [join(a, AGENT_FILE), "hoist"], { env, encoding: "utf8" }).status).toBe(0);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    // 도구 한 번에 뜨는 디스패처 수 예산(설계 8c8464b4 걸음 6a): 줄의 matcher를 하네스처럼 맞춰 센다. matcher 없던 때는 어느 도구든 4개(Pre·Post × 기다림·async)
    const lines = (tool: string) => ["PreToolUse", "PostToolUse"].flatMap((e) => (user.hooks[e] ?? []).filter((g: { matcher?: string; hooks: { command: string }[] }) => g.hooks.some((h) => h.command.includes("# dna-hoist-dispatch")) && (!g.matcher || g.matcher === "*" || new RegExp("^(?:" + g.matcher + ")$").test(tool))));
    // 이 시험 저장소의 표: 고치기 전후(기다림)와 Bash 뒤(async)만 있다
    expect(lines("Read"), "Read 한 번").toHaveLength(0);
    expect(lines("mcp__phone__read"), "MCP 한 번").toHaveLength(0);
    expect(lines("Bash"), "Bash 한 번").toHaveLength(1);
    expect(lines("Edit"), "Edit 한 번").toHaveLength(2);
    const cmd = (event: string, bg: boolean) => user.hooks[event].flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).find((h: { command: string; async?: boolean }) => h.command.includes("# dna-hoist-dispatch") && !!h.async === bg).command;
    const fire = (event: string, bg: boolean, input: object) => spawnSync("sh", ["-c", cmd(event, bg)], { cwd: a, env: { ...env, CLAUDE_PROJECT_DIR: a, NODE_OPTIONS: `--require ${counter}` }, input: JSON.stringify({ session_id: "inline", cwd: a, ...input }), encoding: "utf8" }).stdout;
    const spool = join(r.tmp, "dna-metrics", "spool.jsonl");
    const judges = () => (existsSync(spool) ? readFileSync(spool, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []).filter((e) => e.kind === "hook.ran" && e.judges?.[0] !== "place-hooks").map((e) => e.judges[0]).sort();
    const own = () => (existsSync(log) ? readFileSync(log, "utf8").split("\n") : []).filter((l) => / \S*agent\.mjs [a-z]+$/.test(" " + l) && !/ hooks /.test(" " + l));
    const counts: number[] = [];
    for (const n of [0, 50, 2000]) {
      writeFileSync(join(home, ".neuron", "places.json"), JSON.stringify([{ root: a, project: "demo" }, ...Array.from({ length: n }, (_, i) => ({ root: join(parent, "p" + i), project: i % 2 ? "demo" : "other" }))]));
      writeFileSync(log, "");
      writeFileSync(every, "");
      rmSync(spool, { force: true });
      fire("PostToolUse", true, { tool_name: "Bash", tool_input: { command: "ls" } });
      fire("PostToolUse", false, { tool_name: "Edit", tool_input: { file_path: join(a, "x.ts") } });
      fire("Stop", false, { stop_hook_active: false });
      fire("Stop", true, { stop_hook_active: false });
      // 판정은 다 돌았다(잰 줄이 판정마다 하나): 띄우지 않았을 뿐 빠진 판정이 없다
      expect(judges(), "n=" + n).toEqual(["edit", "end", "learn", "paths", "said", "stop", "tool"]);
      expect(own(), "n=" + n).toEqual([]);
      // 자리가 하나면 디스패처가 자리 입구를 같은 프로세스에서 돌린다: 띄운 줄 넷에 디스패처 node 넷, 자리 입구 node 0
      const all = readFileSync(every, "utf8").split("\n").filter(Boolean);
      expect(all.filter((l) => /dispatch\.mjs claude-code /.test(l)), "n=" + n).toHaveLength(4);
      expect(all.filter((l) => /agent\.mjs hooks /.test(l)), "n=" + n).toEqual([]);
      counts.push(readFileSync(log, "utf8").split("\n").filter(Boolean).length);
    }
    expect(new Set(counts).size, JSON.stringify(counts)).toBe(1);
    expect(readFileSync(gitLog, "utf8").split("\n").filter((l) => l.startsWith("remote ")), "git remote").toHaveLength(1);
    // Codex 손도 같은 상한이다: 고치기 한 번에 기기 디스패처 node 하나뿐이고, 저장소의 Codex 디스패처(hook.mjs)도 판정마다의 node도 띄우지 않는다(2026-12-27, 전화 대화 a3a0c84aca11be144256: 고치기 한 번에 node 8개였다)
    writeFileSync(log, "");
    writeFileSync(every, "");
    rmSync(spool, { force: true });
    spawnSync(process.execPath, [join(home, ".neuron", "dispatch.mjs"), "codex", "PostToolUse"], { cwd: a, env: { ...env, NODE_OPTIONS: `--require ${counter}` }, input: JSON.stringify({ session_id: "inline-codex", cwd: a, hook_event_name: "PostToolUse", tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Update File: x.ts\n*** End Patch" } }), encoding: "utf8" });
    expect(judges(), "Codex 고치기").toEqual(["edit"]);
    expect(readFileSync(every, "utf8").split("\n").filter(Boolean).map((l) => l.replace(/^\S*\//, "")), "Codex 고치기").toEqual(["dispatch.mjs codex PostToolUse"]);
    // Codex에서도 고치기만이 아니라 Bash 뒤와 끝의 판정이 Claude와 같게 모두 돈다. 떼어 띄운 async 판정(tool·stop)은 디스패처가 끝난 뒤 적히므로 기다려 본다
    for (const [event, want, input] of [
      ["PostToolUse", ["tool"], { tool_name: "Bash", tool_input: { command: "ls" } }],
      ["Stop", ["end", "learn", "paths", "said", "stop"], { stop_hook_active: false }],
    ] as const) {
      rmSync(spool, { force: true });
      spawnSync(process.execPath, [join(home, ".neuron", "dispatch.mjs"), "codex", event], { cwd: a, env, input: JSON.stringify({ session_id: "inline-codex", cwd: a, hook_event_name: event, ...input }), encoding: "utf8" });
      await expect.poll(judges, { timeout: 10_000, message: "Codex " + event }).toEqual(want);
    }
    // 세션 프록시가 있으면 입구가 스스로 한 번 다시 뜬다(PROXY_RESPAWN): 같은 프로세스에서 불렸어도 넘겨받은 훅 입력을 그 자식에게 넘겨 판정이 그대로 돈다
    rmSync(spool, { force: true });
    spawnSync("sh", ["-c", cmd("PostToolUse", false)], { cwd: a, env: { ...env, CLAUDE_PROJECT_DIR: a, HTTPS_PROXY: "http://127.0.0.1:9" }, input: JSON.stringify({ session_id: "proxy", cwd: a, tool_name: "Edit", tool_input: { file_path: join(a, "x.ts") } }), encoding: "utf8" });
    expect(judges(), "프록시").toEqual(["edit"]);
    rmSync(parent, { recursive: true, force: true });
  }, 60_000);
  it("위 폴더에서 뜬 세션: 세션 프로젝트가 정해지면 남의 자리 훅은 저장소가 손으로 단 것도 돌지 않고, 자리 검사 훅만 돈다(1.0 검증 매트릭스)", async () => {
    const one = await repoOf(null), two = await repoOf(null, {}, { project: { name: "other" } });
    const parent = mkdtempSync(join(tmpdir(), "dna-gate-"));
    const a = join(parent, "a"), b = join(parent, "b");
    cpSync(one.root, a, { recursive: true });
    cpSync(two.root, b, { recursive: true });
    const settingsPath = join(b, ".claude", "settings.local.json");
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    settings.hooks.SessionStart.push({ hooks: [{ type: "command", command: `printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"b 제품 훅"}}'` }] });
    writeFileSync(settingsPath, JSON.stringify(settings));
    const home = join(parent, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    const env = { PATH: process.env.PATH, HOME: home, TMPDIR: one.tmp, NEURON_CODEX_SYSTEM_DIR: join(parent, "etc-codex") };
    expect(spawnSync(process.execPath, [join(a, AGENT_FILE), "hoist"], { env, encoding: "utf8" }).status).toBe(0);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const cmd = (event: string) => user.hooks[event].flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).find((h: { command: string; async?: boolean }) => h.command.includes("# dna-hoist-dispatch") && !h.async).command;
    const fire = (event: string, input: object, more: Record<string, string> = {}) => spawnSync("sh", ["-c", cmd(event)], { cwd: parent, env: { ...env, CLAUDE_PROJECT_DIR: parent, ...more }, input: JSON.stringify({ session_id: "gate", cwd: parent, ...input }), encoding: "utf8" }).stdout;
    // 프로젝트를 모르는 세션은 예전처럼 모든 자리 훅이 돈다
    expect(fire("SessionStart", { source: "startup" })).toContain("b 제품 훅");
    // 세션 프로젝트가 a(demo)면 b가 손으로 단 훅은 돌지 않는다
    expect(fire("SessionStart", { source: "startup" }, { NEURON_PROJECT: "demo" })).not.toContain("b 제품 훅");
    // 자리 검사 훅은 남의 자리에서도 돌아 막는다
    const blocked = fire("PreToolUse", { tool_name: "Write", tool_input: { file_path: join(b, "x.ts") } }, { NEURON_PROJECT: "demo" });
    expect(blocked).toContain("에 일 자체를 맡겨요");
    // 저장소 안에서 연 세션(로컬 PC): a의 입구만 돌아도 고치려는 파일이 든 b 자리를 알아보고 막는다. b는 세운 자리라 기기 자리 목록이 주인을 알고, 요청은 b의 입구로
    expect(spawnSync(process.execPath, [join(b, AGENT_FILE), "hoist"], { env, encoding: "utf8" }).status).toBe(0);
    const inside = spawnSync(process.execPath, [join(a, AGENT_FILE), "place"], { cwd: a, env: { ...env, CLAUDE_PROJECT_DIR: a, NEURON_PROJECT: "demo" }, input: JSON.stringify({ session_id: "gate-in", cwd: a, hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: join(b, "src", "x.ts") } }), encoding: "utf8" }).stdout;
    expect(JSON.parse(inside).hookSpecificOutput.permissionDecision).toBe("deny");
    expect(inside).toContain(join(b, ".neuron", "agent.mjs"));
    // 자기 자리 파일과 neuron 자리 밖 파일은 막지 않는다
    for (const f of [join(a, "src", "y.ts"), join(parent, "loose", "z.ts")]) expect(spawnSync(process.execPath, [join(a, AGENT_FILE), "place"], { cwd: a, env: { ...env, CLAUDE_PROJECT_DIR: a, NEURON_PROJECT: "demo" }, input: JSON.stringify({ session_id: "gate-in", cwd: a, hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: f } }), encoding: "utf8" }).stdout).not.toContain("deny");
    // Codex apply_patch: a에서 연 Codex 세션은 a의 Codex 디스패처(.neuron/hook.mjs, 편집 줄은 Codex 어댑터가 준 apply_patch)로 place를 돌리고,
    // 패치 머리의 경로(상대 경로는 cwd 기준)로 막는다. 제 자리만 고치는 패치는 막지 않는다(2026-11-07 Mac Codex)
    const patch = (...files: string[]) => ({ command: `*** Begin Patch\n${files.map((f) => `*** Add File: ${f}\n+x`).join("\n")}\n*** End Patch\n` });
    const codexFire = (tool_input: object) => spawnSync(process.execPath, [join(a, ".neuron", "hook.mjs"), "PreToolUse"], { cwd: a, env: { ...env, CLAUDE_PROJECT_DIR: a, NEURON_PROJECT: "demo" }, input: JSON.stringify({ session_id: "gate-codex-d", cwd: a, hook_event_name: "PreToolUse", tool_name: "apply_patch", tool_input }), encoding: "utf8" }).stdout;
    expect(JSON.parse(codexFire(patch(join(b, "x.ts")))).decision).toBe("block");
    expect(codexFire(patch("src/y.ts"))).not.toContain("block");
    const codex = (files: string[]) => spawnSync(process.execPath, [join(a, AGENT_FILE), "place"], { cwd: a, env: { ...env, CLAUDE_PROJECT_DIR: a, NEURON_PROJECT: "demo" }, input: JSON.stringify({ session_id: "gate-codex", cwd: a, hook_event_name: "PreToolUse", tool_name: "apply_patch", tool_input: patch(...files) }), encoding: "utf8" }).stdout;
    expect(JSON.parse(codex(["src/y.ts", relative(a, join(b, "src", "x.ts"))])).hookSpecificOutput.permissionDecision).toBe("deny");
    expect(codex(["src/y.ts"])).not.toContain("deny");
    // 주입 없이 저장소 안에서 연 세션(Mac 자리): 세션 시작이 연 폴더로 프로젝트를 정하고, 기기 자리 목록에 있는 남의 자리는 그 주인으로 막는다
    const local = (event: string, input: object) => spawnSync(process.execPath, [join(a, AGENT_FILE), event], { cwd: a, env: { ...env, CLAUDE_PROJECT_DIR: a }, input: JSON.stringify({ session_id: "gate-local", cwd: a, ...input }), encoding: "utf8" }).stdout;
    local("start", { hook_event_name: "SessionStart", source: "startup" });
    const known = local("place", { hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: join(b, "src", "x.ts") } });
    expect([JSON.parse(known).hookSpecificOutput.permissionDecision, known.includes("other의 자리")]).toEqual(["deny", true]);
    // 아직 세우지 않은 남의 자리(정적 0: 커밋된 건 자리 표시인 실행기뿐, 기기 자리 목록에 없음)는 주인을 몰라도 막고,
    // 받은함 요청 대신 그 프로젝트 세션이나 사람에게 맡기라고 한다(2026-11-09 한 기기의 다른 프로젝트 세션이 세우지 않은 neuron 자리 README를 막지 못함)
    const c = join(parent, "c");
    mkdirSync(dirname(join(c, PLACE_MARKER)), { recursive: true });
    writeFileSync(join(c, PLACE_MARKER), "// 실행기\n");
    const bare = local("place", { hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: join(c, "README.md") } });
    expect([JSON.parse(bare).hookSpecificOutput.permissionDecision, bare.includes("주인을 몰라요"), bare.includes(" request ")]).toEqual(["deny", true, false]);
    // 새 자리 폴더의 자리 표시(이름 neuron 3층)도 자리 표시다: 판이 다른 자리가 한 기기에 같이 있다
    const n = join(parent, "n");
    mkdirSync(join(n, ".neuron"), { recursive: true });
    writeFileSync(join(n, ".neuron/neuron.mjs"), "// 실행기\n");
    expect(JSON.parse(local("place", { hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: join(n, "README.md") } })).hookSpecificOutput.permissionDecision).toBe("deny");
    // 자리 표시가 없는 폴더는 neuron 자리가 아니다(입구 같은 세션 파일은 표시가 아니다)
    rmSync(join(c, PLACE_MARKER));
    writeFileSync(join(c, AGENT_FILE), "// 세션 파일\n");
    expect(local("place", { hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: join(c, "README.md") } })).not.toContain("deny");
    expect(local("place", { hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: join(a, "src", "y.ts") } })).not.toContain("deny");
    rmSync(parent, { recursive: true, force: true });
  });
  it("시작 훅 증거(contracts/start-proof): 띄운 쪽이 준 자리에, 기기 디스패처로 돈 시작 훅이 모두 끝까지 돌면 쓰고, 하나라도 실패하면 쓰지 않으며, 자리를 주지 않으면 아무것도 하지 않는다", async () => {
    const r = await repoOf(null);
    const home = join(r.tmp, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    const H = { HOME: home, NEURON_CODEX_SYSTEM_DIR: join(r.tmp, "etc-codex") };
    expect((await r.run(["hoist"], null, H)).code).toBe(0);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const start = user.hooks.SessionStart.flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).filter((h: { command: string; async?: boolean }) => h.command.includes("# dna-hoist-dispatch"));
    const fire = (bg: boolean, more: Record<string, string>) => spawnSync("sh", ["-c", start.find((h: { async?: boolean }) => !!h.async === bg).command], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, CLAUDE_PROJECT_DIR: r.root, ...more }, input: JSON.stringify({ session_id: "proof", cwd: r.root, hook_event_name: "SessionStart", source: "startup" }), encoding: "utf8" });
    const proofAt = join(r.tmp, "seat", "attempt-1", "start.json");
    // 끝까지 돌면: 증거 한 줄(자리·하네스·까닭·세션·돈 훅 수)
    // 기다리는 시작 훅이 하나도 없는 자리도 증거를 낸다(돈 것이 없으니 다 돌았다): requires가 참이라 답한 자리가 구조로 증거를 못 내는 일이 없게
    expect(fire(false, { [START_PROOF_ENV]: proofAt }).status).toBe(0);
    expect(startProofRead(readFileSync(proofAt, "utf8"))?.hooks).toBe(0);
    rmSync(proofAt);
    // 훅 표를 못 읽으면(JSON이 아님) 0개가 아니라 실패로 센다
    const settingsPath = join(r.root, ".claude", "settings.local.json");
    const original = readFileSync(settingsPath, "utf8");
    writeFileSync(settingsPath, "{");
    expect(fire(false, { [START_PROOF_ENV]: proofAt }).status).toBe(0);
    expect(existsSync(proofAt)).toBe(false);
    // 증거 대신 옆 .fail에 못 돈 훅의 이름과 끝 코드만(띄운 쪽이 그 시도의 까닭을 바로 본다)
    expect(startFailRead(readFileSync(startFailPath(proofAt), "utf8"))).toMatchObject({ format: START_PROOF_FORMAT, harness: "claude-code", source: "startup", failed: [{ hook: "settings", code: 1 }] });
    rmSync(startFailPath(proofAt));
    writeFileSync(settingsPath, original);
    const settings0 = JSON.parse(readFileSync(settingsPath, "utf8"));
    // neuron 훅처럼 건너뛰기 앞머리(HOIST_SKIP)를 단다: 저장소 안에서 연 세션이면 앞머리 없는 훅은 하네스가 직접 돌리고 디스패처는 비킨다
    settings0.hooks.SessionStart.push({ hooks: [{ type: "command", command: `${HOIST_SKIP}echo 메모리`, timeout: 5 }] }, { hooks: [{ type: "command", command: `${HOIST_SKIP}echo 작업 기록`, timeout: 5 }] });
    writeFileSync(settingsPath, JSON.stringify(settings0));
    const ok = fire(false, { [START_PROOF_ENV]: proofAt });
    expect([ok.status, ok.stdout.includes("메모리")]).toEqual([0, true]);
    const proof = startProofRead(readFileSync(proofAt, "utf8"));
    expect(proof).toMatchObject({ format: START_PROOF_FORMAT, place: realpathSync(r.root), harness: "claude-code", source: "startup", session: "proof" });
    expect(proof!.hooks).toBe(2);
    expect(readFileSync(join(r.root, AGENT_FILE), "utf8"), "입구가 증거를 낼 줄 안다는 표시").toContain(START_PROOF_MARK);
    // 따로 도는 시작 훅(async)과 다른 때는 증거를 쓰지 않는다: 시작 글을 싣는 것은 기다리는 훅이다
    rmSync(proofAt);
    expect(fire(true, { [START_PROOF_ENV]: proofAt }).status).toBe(0);
    expect(existsSync(proofAt)).toBe(false);
    // 중간에 하나라도 실패하면(끝 코드 1) 다른 훅이 다 돌아도 쓰지 않는다. 시간 한도로 끊겨도 같다
    const good = readFileSync(settingsPath, "utf8");
    for (const [bad, code, tail] of [[{ type: "command", command: `${HOIST_SKIP}echo 앞 줄 >&2; echo 원천 키가 없어요 >&2; exit 1` }, 1, "앞 줄\n원천 키가 없어요"], [{ type: "command", command: `${HOIST_SKIP}sleep 5`, timeout: 1 }, null, undefined]] as const) {
      const settings = JSON.parse(good);
      settings.hooks.SessionStart.splice(1, 0, { hooks: [bad] }); // 둘째 자리: 앞뒤 훅은 끝까지 돈다
      writeFileSync(settingsPath, JSON.stringify(settings));
      expect(fire(false, { [START_PROOF_ENV]: proofAt }).status).toBe(0);
      expect(existsSync(proofAt), bad.command).toBe(false);
      // 끝까지 돈 훅은 싣지 않고 못 돈 것 하나만: 끝 코드 1, 시간 한도로 끊기면 null. 그 훅이 낸 stderr 끝도 싣는다(2026-12-18 대화 fb7a89bc8070f397e577 차례 1: 까닭을 아무도 못 봤다)
      expect(startFailRead(readFileSync(startFailPath(proofAt), "utf8"))?.failed, bad.command).toEqual([{ hook: "other", code, ...(tail ? { stderrTail: tail } : {}) }]);
      rmSync(startFailPath(proofAt));
    }
    // 훅 기한(NEURON_HOOK_DEADLINE): 디스패처는 끊을 때를 훅에 알리고, 그 앞(남길 몫)까지만 바깥을 기다리는 훅은 끊기지 않아 증거가 선다.
    // 이 훅은 기한을 모르면 하루를 기다리니, 기한이 넘어오지 않으면 6초에 끊겨 증거가 없다(2026-11-15 느린 원천에 prepare가 끊겨 세션이 뜨지 못했다, 전화 대화 3437c6bb31eabe2fbe7c)
    const patient = JSON.parse(good);
    patient.hooks.SessionStart.splice(1, 0, { hooks: [{ type: "command", command: `${HOIST_SKIP}node -e 'const d = Number(process.env.${HOOK_DEADLINE_ENV}); setTimeout(() => {}, d ? Math.max(0, d - ${HOOK_RESERVE_MS} - Date.now()) : 86400000)'`, timeout: 6 }] });
    writeFileSync(settingsPath, JSON.stringify(patient));
    const began = Date.now();
    expect(fire(false, { [START_PROOF_ENV]: proofAt }).status).toBe(0);
    expect([existsSync(proofAt), existsSync(startFailPath(proofAt)), Date.now() - began < 5_000]).toEqual([true, false, true]);
    rmSync(proofAt);
    writeFileSync(settingsPath, good);
    expect(fire(false, { [START_PROOF_ENV]: proofAt }).status).toBe(0);
    expect(existsSync(proofAt), "실패한 훅을 걷으면 다시 쓴다(위 판정이 거저 지나간 것이 아니다)").toBe(true);
    expect(existsSync(startFailPath(proofAt)), "다 돌면 .fail을 쓰지 않는다").toBe(false);
    rmSync(proofAt);
    // 답 자리(START_OPEN_ENV)를 주지 않은 띄운 쪽은 답을 쓰지 않으니, 위처럼 답 파일이 없어도 기다리지 않고 바로 끝난다(이 시험이 5초 안에 지나간다)
    // 답 자리를 주면 증거를 쓴 입구는 그 파일이 생길 때까지 기다리고 끝난다: 하네스가 모델을 부르기 전에 열쇠가 열린다
    const openAt = proofAt + ".open";
    const waiting = spawn("sh", ["-c", start.find((h: { async?: boolean }) => !h.async).command], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, CLAUDE_PROJECT_DIR: r.root, [START_PROOF_ENV]: proofAt, [START_OPEN_ENV]: openAt } });
    waiting.stdin.end(JSON.stringify({ session_id: "proof", cwd: r.root, hook_event_name: "SessionStart", source: "startup" }));
    const exited = new Promise<number>((done) => waiting.on("exit", () => done(Date.now())));
    while (!existsSync(proofAt)) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 1500));
    expect(waiting.exitCode, "증거를 썼어도 .open 전에는 끝나지 않는다").toBe(null);
    const openedAt = Date.now();
    writeFileSync(openAt, "");
    const endedAt = await exited;
    expect([waiting.exitCode, endedAt - openedAt < 2000]).toEqual([0, true]);
    rmSync(proofAt);
    // Codex도 같은 판정으로 증거를 낸다: 시작 훅은 Codex 훅 디스패처 한 줄이지만, 입구가 디스패처에게 안의 훅마다의 끝을 받아 가른다(hook-dispatch HOOK_ENDS_ENV).
    // 2026-11-23 앞에는 디스패처가 안의 실패를 합쳐 0으로 끝나 가를 수 없어 꺼 두었다(전화 대화 7bdaac816be30acf6b7b 차례 1)
    const codexFire = () => spawnSync(process.execPath, [join(home, ".neuron", "dispatch.mjs"), "codex", "SessionStart"], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, CLAUDE_PROJECT_DIR: r.root, [START_PROOF_ENV]: proofAt }, input: JSON.stringify({ session_id: "proof-codex", cwd: r.root, hook_event_name: "SessionStart", source: "startup" }), encoding: "utf8" });
    expect(startProofFor("codex", harnessTable())).toBe(true);
    const dispatcherAt = join(r.root, HOOK_FILE), dispatcher = readFileSync(dispatcherAt, "utf8");
    const tableOf = (text: string) => JSON.parse(/^const TABLE = (.*);$/m.exec(text)![1]!) as Record<string, { command: string; async?: boolean }[]>;
    const startHooks = (tableOf(dispatcher).SessionStart ?? []).filter((h) => !h.async).length; // 기다리는 훅만 센다(Claude 손과 같다)
    expect(codexFire().status).toBe(0);
    expect(startProofRead(readFileSync(proofAt, "utf8")), "디스패처 안의 시작 훅을 하나하나 센다").toMatchObject({ harness: "codex", source: "startup", session: "proof-codex", hooks: startHooks });
    rmSync(proofAt);
    // 디스패처 안의 시작 훅 하나가 실패하면 디스패처가 0으로 끝나도 증거 대신 .fail에 그 훅 이름과 끝 코드를 쓴다
    const failing = tableOf(dispatcher);
    failing.SessionStart = [...(failing.SessionStart ?? []), { command: "exit 3 # .neuron/boom.sh start" }];
    writeFileSync(dispatcherAt, dispatcher.replace(/^const TABLE = .*;$/m, () => `const TABLE = ${JSON.stringify(failing)};`));
    expect(codexFire().status).toBe(0);
    expect(existsSync(proofAt)).toBe(false);
    expect(startFailRead(readFileSync(startFailPath(proofAt), "utf8"))).toMatchObject({ harness: "codex", failed: [{ hook: "boom.start", code: 3 }] });
    rmSync(startFailPath(proofAt));
    // 끝들을 돌려주지 않는 디스패처(옛 판)는 0으로 끝나도 안이 다 돌았는지 모르니 증거를 내지 않는다(글은 그대로 싣는다)
    writeFileSync(dispatcherAt, "#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: '옛 디스패처' } }) + '\\n');\n");
    const old = codexFire();
    expect([old.status, old.stdout.includes("옛 디스패처"), existsSync(proofAt)]).toEqual([0, true, false]);
    expect(startFailRead(readFileSync(startFailPath(proofAt), "utf8"))?.failed).toEqual([{ hook: "codex.dispatch", code: 1 }]);
    rmSync(startFailPath(proofAt));
    writeFileSync(dispatcherAt, dispatcher);
    // 자리가 없는 세션(클라우드·손으로 연 세션): 증거를 낼 곳이 없어도 훅은 그대로 끝나고, 상대 경로는 짐작하지 않는다
    expect(fire(false, {}).status).toBe(0);
    expect(fire(false, { [START_PROOF_ENV]: "start.json" }).status).toBe(0);
    expect(existsSync(join(r.root, "start.json"))).toBe(false);
    // 쓸 수 없는 자리여도 훅은 실패하지 않는다
    writeFileSync(join(r.tmp, "file"), "");
    expect(fire(false, { [START_PROOF_ENV]: join(r.tmp, "file", "start.json") }).status).toBe(0);
    expect(spawnSync("find", [r.tmp, "-name", "start.json"], { encoding: "utf8" }).stdout.trim()).toBe("");
  }, 30_000); // .open 기다림을 실제 시간으로 본다(1.5초)

  it("시작의 두 줄(Claude): 하네스가 기다리는 줄과 따로 도는 줄을 함께 띄워도, 따로 도는 시작 훅은 먼저 혼자 도는 세우기가 자리 파일을 바꾼 뒤에 돈다", async () => {
    // 2026-12-21: 오래 쉰 일터를 다시 띄우자 따로 도는 start가 세우기 전 입구(0.601.0)로 돌아 session.started가 옛 판으로 나갔다(전화 대화 12fd5cca575d4fd043e9)
    const r = await repoOf(null);
    const home = join(r.tmp, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    expect((await r.run(["hoist"], null, { HOME: home, NEURON_CODEX_SYSTEM_DIR: join(r.tmp, "etc-codex") })).code).toBe(0);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const start = user.hooks.SessionStart.flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).filter((h: { command: string }) => h.command.includes("# dna-hoist-dispatch"));
    const settingsPath = join(r.root, ".claude", "settings.local.json");
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    const made = join(r.tmp, "made"), seen = join(r.tmp, "seen");
    settings.hooks.SessionStart = [
      { hooks: [{ type: "command", command: `${HOIST_SKIP}NEURON_HOOK_FIRST=1 sh -c 'sleep 1; echo 새 판 > ${made}'`, timeout: 10 }] },
      { hooks: [{ type: "command", command: `${HOIST_SKIP}cat ${made} > ${seen} 2>/dev/null || echo 옛 판 > ${seen}`, async: true, timeout: 10 }] },
    ];
    writeFileSync(settingsPath, JSON.stringify(settings));
    const fire = (bg: boolean) => new Promise<number | null>((done) => {
      const c = spawn("sh", ["-c", start.find((h: { async?: boolean }) => !!h.async === bg).command], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, CLAUDE_PROJECT_DIR: r.root }, stdio: ["pipe", "ignore", "ignore"] });
      c.on("close", done);
      c.stdin.end(JSON.stringify({ session_id: "two-lines", cwd: r.root, hook_event_name: "SessionStart", source: "startup" }));
    });
    // 따로 도는 줄을 먼저 띄운다(하네스는 차례를 지키지 않는다)
    expect(await Promise.all([fire(true), fire(false)])).toEqual([0, 0]);
    expect(readFileSync(seen, "utf8").trim()).toBe("새 판");
  });

  it("session.started의 entry: 일터를 그대로 두라는 세션(keepPlace)이 준비한 판과 다른 입구로 돌 때만 kept를 싣는다", async () => {
    // 판이 밀렸나를 재는 점검이 이 표시로 뺀다: 결함으로 옛 입구가 돈 세션(keepPlace 아님)에 붙으면 고장이 가려진다(전화 대화 26ebaa49bd96bf0f4e34 차례 2)
    const ph = await fakeSink();
    const r = await repoOf(ph.host);
    const file = join(r.root, AGENT_FILE);
    // 시험이 세운 입구에는 판 도장이 없다: 입구가 자기 판을 읽는 줄에 앞 판을 적어 둔다
    const own = "0.1.0", made = readFileSync(file, "utf8"), stamped = made.replace(/^const BUILT = .*$/m, `const BUILT = "${own}";`);
    expect(stamped).not.toBe(made);
    writeFileSync(file, stamped);
    const fire = async (id: string, keepPlace: boolean, version: string | null) =>
      expect((await r.run(["start"], { session_id: id, hook_event_name: "SessionStart", source: "startup", cwd: r.root }, { NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", ...(keepPlace ? { keepPlace } : {}) }), ...(version ? { NEURON_VERSION: version } : {}) })).code).toBe(0);
    await fire("kept", true, "9999.0.0");
    await fire("same", true, own);
    await fire("defect", false, "9999.0.0");
    await fire("unknown", true, null);
    ph.close();
    const started = ph.got.filter((e) => e.event === "session.started");
    expect(started[0]!.properties.dna).toBe(own);
    expect(started.map((e) => [e.properties.session, e.properties.entry])).toEqual([["kept", "kept"], ["same", undefined], ["defect", undefined], ["unknown", undefined]]);
  });
  it("시작의 두 줄(Claude): 먼저 도는 세우기가 입구를 바꾸면, 자리 입구 안에서 돌던 start도 새 입구로 돌아 session.started가 새 커밋을 낸다", async () => {
    // 2026-12-26: 앞 준비가 원천을 못 읽어 시작 훅의 세우기가 입구를 새로 썼는데, start는 이미 떠 있던 옛 입구 안에서 돌았다(전화 대화 a2c107e91c4ec2486388 차례 19)
    const ph = await fakeSink();
    const r = await repoOf(ph.host);
    const home = join(r.tmp, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    expect((await r.run(["hoist"], null, { HOME: home, NEURON_CODEX_SYSTEM_DIR: join(r.tmp, "etc-codex") })).code).toBe(0);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const lines = user.hooks.SessionStart.flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).filter((h: { command: string }) => h.command.includes("# dna-hoist-dispatch"));
    const settingsPath = join(r.root, ".claude", "settings.local.json");
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    const own = settings.hooks.SessionStart.flatMap((g: { hooks: { command: string }[] }) => g.hooks).filter((h: { command: string }) => / start$/.test(h.command));
    expect(own).toHaveLength(1);
    const entry = join(r.root, AGENT_FILE), next = join(r.tmp, "next.mjs"), sha = "a".repeat(40);
    const old = readFileSync(entry, "utf8");
    expect(old.split('"commit":"unknown"')).toHaveLength(2);
    writeFileSync(next, old.replace('"commit":"unknown"', `"commit":"${sha}"`));
    chmodSync(next, 0o755);
    settings.hooks.SessionStart = [
      { hooks: [{ type: "command", command: `${HOIST_SKIP}NEURON_HOOK_FIRST=1 sh -c 'cp ${next} ${entry}.new && mv ${entry}.new ${entry}'`, timeout: 10 }] },
      { hooks: own },
    ];
    writeFileSync(settingsPath, JSON.stringify(settings));
    const fire = (bg: boolean, session = "new-entry") => new Promise<number | null>((done) => {
      const c = spawn("sh", ["-c", lines.find((h: { async?: boolean }) => !!h.async === bg).command], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, CLAUDE_PROJECT_DIR: r.root, GITHUB_REPOSITORY: "o/r" }, stdio: ["pipe", "ignore", "ignore"] });
      c.on("close", done);
      c.stdin.end(JSON.stringify({ session_id: session, cwd: r.root, hook_event_name: "SessionStart", source: "startup" }));
    });
    expect(await Promise.all([fire(true), fire(false)])).toEqual([0, 0]);
    // 옛 입구가 제 글을 읽은 바로 뒤에 바뀌어도(안에서 파일을 재 둘 틈이 없다) 같다
    const loaded = "let inlineStopped = false;";
    expect(old.split(loaded)).toHaveLength(2);
    expect(await fire(false, "early")).toBe(0);
    writeFileSync(entry, old.replace(loaded, `${loaded}\nwriteFileSync(argv[1], readFileSync(${JSON.stringify(next)}));`));
    expect(await fire(true, "early")).toBe(0);
    ph.close();
    expect(ph.got.filter((e) => e.event === "session.started").map((e) => e.properties.commit)).toEqual([sha, sha]);
  });

  it("호출 관측(Claude Code 손): 기기 디스패처로 돈 기다리는 훅마다 Codex 손과 같은 v1 호출자가 begin·영수증·end를 내고, 정책 출력은 꺼졌을 때와 같다. 꺼지면 물려받은 context를 넘기지 않는다", async () => {
    const r = await repoOf(null);
    const home = join(r.tmp, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    const H = { HOME: home, NEURON_CODEX_SYSTEM_DIR: join(r.tmp, "etc-codex") };
    expect((await r.run(["hoist"], null, H)).code).toBe(0);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const stop = user.hooks.Stop.flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).find((h: { command: string; async?: boolean }) => h.command.includes("# dna-hoist-dispatch") && !h.async).command as string;
    // 이 자리의 기다리는 Stop 훅을 가짜 공급자 하나로: 받은 context의 callId로 예약 줄 하나를 내고, 정책 까닭으로 막는다(끝 코드 2)
    const seen = join(r.tmp, "seen"), provider = join(r.tmp, "provider.mjs");
    writeFileSync(provider, `import { writeFileSync } from "node:fs";
const c = process.env.CALL_OBSERVATION_CONTEXT;
writeFileSync(process.argv[2], (c ?? "-") + " " + (process.env.CALL_OBSERVATION_ALLOWANCE ?? "-"));
if (c) process.stderr.write("call-observation:" + JSON.stringify({ schema: "call.provider.v1", parentCallId: JSON.parse(c).callId, providerInvocationId: "22222222-2222-4222-8222-222222222222", phase: "begin", at: "2026-12-01T05:00:00.000Z", mode: "stop", session: { kind: "missing" }, file: { basis: "disk-at-entry", read: "error", reason: "io" } }) + "\\n");
process.stderr.write("정책 까닭\\n");
process.exit(2);
`);
    const settingsPath = join(r.root, ".claude", "settings.local.json");
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    settings.hooks.Stop = [{ hooks: [{ type: "command", command: `${HOIST_SKIP}node ${JSON.stringify(provider)} ${JSON.stringify(seen)} # .dna/obs.mjs stop`, timeout: 10 }] }];
    writeFileSync(settingsPath, JSON.stringify(settings));
    const events: { auth: string | undefined; path: string | undefined; body: Record<string, unknown> }[] = [];
    const server = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)).on("end", () => { events.push({ auth: req.headers.authorization, path: req.url, body: JSON.parse(b) }); res.writeHead(201).end("{}"); }); });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    // 창구가 같은 프로세스에 있으니 기다리지 않는 spawn으로 부른다
    const fire = (more: Record<string, string>) => new Promise<{ code: number | null; out: string }>((ok) => {
      const p = spawn("sh", ["-c", stop], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, CLAUDE_PROJECT_DIR: r.root, ...more } });
      let out = "";
      p.stdout.setEncoding("utf8").on("data", (d) => (out += d));
      p.on("close", (code) => ok({ code, out }));
      p.stdin.end(JSON.stringify({ session_id: "s", cwd: r.root, hook_event_name: "Stop" }));
    });
    const config = JSON.stringify({ project: "demo", hookObservation: { version: 1, endpoint: `http://127.0.0.1:${(server.address() as { port: number }).port}/obs`, tokenEnv: "OBS_TOKEN", requestTimeoutMs: 2000, totalWaitBudgetMs: 4000 } });
    try {
      const inherited = { CALL_OBSERVATION_CONTEXT: "x", CALL_OBSERVATION_ALLOWANCE: "y" };
      const off = await fire({ NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo" }), ...inherited });
      expect(readFileSync(seen, "utf8")).toBe("- -");
      const bad = await fire({ NEURON_SESSION_CONFIG: config, OBS_TOKEN: "t", ...inherited });
      expect(readFileSync(seen, "utf8"), "틀린 context는 켜지 않고 넘기지 않는다").toBe("- -");
      expect(events).toEqual([]);
      const on = await fire({ NEURON_SESSION_CONFIG: config, OBS_TOKEN: "t" });
      expect(on).toEqual(off);
      expect(bad).toEqual(off);
      expect(JSON.parse(off.out)).toMatchObject({ decision: "block" });
      expect(off.out).toContain("정책 까닭");
      const [context, allowance] = readFileSync(seen, "utf8").split(" ").map((v) => JSON.parse(v));
      expect(allowance).toEqual({ version: 1, ms: 2000 });
      expect(events.map((e) => [e.path, e.auth, e.body.phase, e.body.callId === context.callId])).toEqual([
        ["/obs/events", "Bearer t", "caller.begin", true],
        ["/obs/events", "Bearer t", "provider.receipt", true],
        ["/obs/events", "Bearer t", "caller.end", true],
      ]);
      expect(events[0]!.body).toMatchObject({ hookId: "obs.stop", event: "Stop", session: { kind: "string", bytes: 1, sha256: "043a718774c572bd8a25adbeb1bfcd5c0256ae11cecf9f9c3f925d0e52beaf89" } });
      expect(events[1]!.body.receipt).toMatchObject({ parentCallId: context.callId, phase: "begin" });
      expect(events[2]!.body).toMatchObject({ status: 2, signal: null, errorCode: null, policyOutputParse: "absent" });
    } finally { server.close(); }
  });
  it("시작 글의 낭비(contracts/start-waste): 기기 디스패처로 돈 시작마다 session.start_waste 하나를 숫자로만 쌓는다. 아래 훅이 기록 파일에 남긴 메모리 읽기·대체된 행과, 합친 시작 글의 겹친 줄이 드러난다", async () => {
    const r = await repoOf("http://127.0.0.1:9", {}, { session: { memory: { doc: MEM_DOC } } });
    const home = join(r.tmp, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    expect((await r.run(["hoist"], null, { HOME: home, NEURON_CODEX_SYSTEM_DIR: join(r.tmp, "etc-codex") })).code).toBe(0);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    const start = user.hooks.SessionStart.flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).filter((h: { command: string; async?: boolean }) => h.command.includes("# dna-hoist-dispatch"));
    const fire = (bg: boolean) => spawnSync("sh", ["-c", start.find((h: { async?: boolean }) => !!h.async === bg).command], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, CLAUDE_PROJECT_DIR: r.root }, input: JSON.stringify({ session_id: "waste", cwd: r.root, hook_event_name: "SessionStart", source: "startup" }), encoding: "utf8" });
    const spool = join(r.tmp, "dna-metrics", "spool.jsonl");
    const wastes = () => (existsSync(spool) ? readFileSync(spool, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.kind === "session.start_waste") : []);
    const settingsPath = join(r.root, ".claude", "settings.local.json");
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    // 메모리를 두 번 받고(대체된 행 2개씩) 같은 줄을 두 훅이 다른 문단에 싣는 시작: 2026-11-15에 사람이 본 꼴(똑같은 문단은 합칠 때 이미 하나로 접힌다)
    const twice = (head: string) => `${HOIST_SKIP}printf '%s\\n' '{"doc":"${MEM_DOC}","superseded":2}' >> "$NEURON_START_LEDGER"; echo ${head}; echo 같은 줄`;
    settings.hooks.SessionStart.push({ hooks: [{ type: "command", command: twice("메모리"), timeout: 5 }] }, { hooks: [{ type: "command", command: twice("작업 기록"), timeout: 5 }] });
    writeFileSync(settingsPath, JSON.stringify(settings));
    const o = fire(false);
    expect(o.status).toBe(0);
    const [w, ...more] = wastes();
    expect(more).toEqual([]);
    expect(w).toMatchObject({ kind: "session.start_waste", project: "demo", agent: "claude-code", session: "waste", memory_reads: 2, superseded_rows: 4 });
    expect(w.duplicate_lines, "같은 줄을 두 훅이 실었다").toBeGreaterThan(0);
    expect(w.bytes_total).toBe(new TextEncoder().encode(JSON.parse(o.stdout).hookSpecificOutput.additionalContext).length);
    expect(Object.values(w).every((v) => typeof v !== "string" || !v.includes("같은 줄")), "본문은 싣지 않는다").toBe(true);
    // 기록 파일은 끝나면 지운다
    expect(spawnSync("find", [r.tmp, "-name", "start-ledger-*"], { encoding: "utf8" }).stdout.trim()).toBe("");
    // 따로 도는 시작 훅(async)은 재지 않는다: 시작 글을 싣는 것은 기다리는 훅이다
    expect(fire(true).status).toBe(0);
    expect(wastes()).toHaveLength(1);
  }, 30_000);

  it("key: 표준 입력의 키를 이 기기의 키 파일(권한 600)로 두고, 비거나 못 쓰는 값이면(자르지 않는다) 쓰지 않는다", async () => {
    const r = await repoOf(null);
    const home = join(r.tmp, "key-home");
    expect((await r.run(["key"], "", { HOME: home })).code).toBe(1);
    const bad = await r.run(["key"], " k1\n", { HOME: home });
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("앞에 빈칸 1개");
    expect(existsSync(join(home, ".neuron", "keys", keyNameOf(undefined, "demo")!))).toBe(false);
    expect((await r.run(["key"], "k1\n", { HOME: home })).code).toBe(0);
    const f = join(home, ".neuron", "keys", keyNameOf(undefined, "demo")!);
    expect(readFileSync(f, "utf8")).toBe("k1\n");
    expect(statSync(f).mode & 0o777).toBe(0o600);
  });
  it("위 폴더에서 뜬 세션: 설정 스크립트가 hoist로 저장소 훅을 사용자 설정에 올리면 그 훅이 저장소 자리로 들어가 돌고, 저장소에서 뜬 세션이면 돌지 않는다", async () => {
    const r = await repoOf(null);
    const settingsPath = join(r.root, ".claude", "settings.local.json");
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    settings.hooks.SessionStart.push({ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/hello.sh', timeout: 5 }] });
    writeFileSync(settingsPath, JSON.stringify(settings));
    // Codex 몫은 Codex 어댑터가 만든 저장소 훅(.codex/hooks.json)에서만 읽는다: 사람이 단 훅도 거기에
    const codexRepoPath = join(r.root, ".codex", "hooks.json");
    const codexRepo = JSON.parse(readFileSync(codexRepoPath, "utf8"));
    codexRepo.hooks.SessionStart.push({ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/hello.sh', timeout: 5 }] });
    writeFileSync(codexRepoPath, JSON.stringify(codexRepo));
    writeFileSync(join(r.root, "hello.sh"), '#!/bin/sh\necho "메모리 $CLAUDE_PROJECT_DIR $(pwd)"\n');
    chmodSync(join(r.root, "hello.sh"), 0o755);
    const home = join(r.tmp, "home");
    mkdirSync(join(home, ".claude"), { recursive: true });
    writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ model: "m", hooks: { Stop: [{ hooks: [{ type: "command", command: "mine" }] }] } }));
    // Codex 시스템 층은 임시 자리로: 루트로 돌아도 기기의 /etc/codex에 쓰지 않는다
    const sys = join(r.tmp, "etc-codex");
    const H = { HOME: home, NEURON_CODEX_SYSTEM_DIR: sys, NEURON_CODEX_BIN: codexTrustFixture(r.tmp) };
    expect((await r.run(["hoist"], null, H)).code).toBe(0);
    expect((await r.run(["hoist"], null, H)).code).toBe(0);
    expect((await r.run(["install-hooks"], null, H)).code, "새 이름도 같은 일(훅 수가 늘지 않는다)").toBe(0);
    // 격리: 세션 생성기가 준 하네스 설정 폴더(CLAUDE_CONFIG_DIR·CODEX_HOME)와 NEURON_HOME에만 쓰고 홈은 건드리지 않는다
    const iso = join(r.tmp, "iso"), homeBefore = readFileSync(join(home, ".claude", "settings.json"), "utf8"), placesBefore = readFileSync(join(home, ".neuron", "places.json"), "utf8");
    const homeCodexBefore = existsSync(join(home, ".codex"));
    const isoEnv = { ...H, CLAUDE_CONFIG_DIR: join(iso, "claude"), CODEX_HOME: join(iso, "codex"), NEURON_HOME: join(iso, "dna"), NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", harness: "claude-code" }) };
    const isoRun = await r.run(["hoist"], null, isoEnv);
    expect(isoRun.code, isoRun.out).toBe(0);
    expect(readFileSync(join(iso, "claude", "settings.json"), "utf8")).toContain(join(iso, "dna", "dispatch.mjs"));
    expect(existsSync(join(home, ".codex")), "격리 설치는 기존 홈의 Codex 자리를 건드리지 않는다").toBe(homeCodexBefore);
    // 기기 neuron 자리(자리 목록·디스패처)도 모두 NEURON_HOME 아래: 홈의 ~/.neuron은 그대로(2026-11-08 교환원 제보: 자리 목록만 홈에 썼다)
    expect(JSON.parse(readFileSync(join(iso, "dna", "places.json"), "utf8")).map((p: { root: string }) => p.root)).toContain(r.root);
    expect(readFileSync(join(home, ".neuron", "places.json"), "utf8")).toBe(placesBefore);
    expect(readFileSync(join(home, ".claude", "settings.json"), "utf8")).toBe(homeBefore);
    // --json(InstallHooksJson): 사람이 읽는 줄은 stderr로, stdout은 JSON 한 줄. sealed는 이번에 그대로 둔 파일(같은 판·같은 글의 디스패처)도 늘 싣는다
    const asJson = await r.run(["install-hooks", "--json"], null, isoEnv);
    expect(asJson.code, asJson.err).toBe(0);
    const j = JSON.parse(asJson.out.trim());
    expect([asJson.out.trim().split("\n").length, j.ok, j.harnesses]).toEqual([1, true, ["claude-code"]]);
    // 준비가 세우는 지시 글(CLAUDE.local.md)도 싣는다: 세션 안 시작 훅은 그 글을 다시 쓰지 않는다(전화 대화 0c15825ed44c7c5593cc 차례 1)
    expect(j.sealed.map((x: { path: string }) => x.path).sort()).toEqual([join(iso, "claude", "settings.json"), join(iso, "dna", "dispatch.mjs"), join(iso, "dna", "places.json"), join(r.root, "CLAUDE.local.md")].sort());
    expect(asJson.err).toContain("기기 디스패처");
    // 같은 판인데 글이 다른 디스패처(판 줄을 둔 채 고친 것)는 다음 install-hooks가 덮어쓴다. 더 높은 판은 그대로 둔다
    const dispatchAt = join(iso, "dna", "dispatch.mjs"), real = readFileSync(dispatchAt, "utf8");
    writeFileSync(dispatchAt, real + "// 세션이 고친 줄\n");
    expect((await r.run(["install-hooks"], null, isoEnv)).code).toBe(0);
    expect(readFileSync(dispatchAt, "utf8")).toBe(real);
    const higher = real.replace(/dna-device-dispatch rev \d+/, "dna-device-dispatch rev 999999");
    writeFileSync(dispatchAt, higher);
    expect((await r.run(["install-hooks"], null, isoEnv)).code).toBe(0);
    expect(readFileSync(dispatchAt, "utf8")).toBe(higher);
    writeFileSync(dispatchAt, real);
    // 이미 단 모두 매치 줄은 이 기기의 다른 자리가 아직 바랄 때만 이어진다(자리 목록의 훅 표를 읽는다)
    const isoSettings = join(iso, "claude", "settings.json"), isoPlaces = join(iso, "dna", "places.json"), other = join(iso, "other");
    const preTool = () => JSON.parse(readFileSync(isoSettings, "utf8")).hooks.PreToolUse.find((g: { hooks: { async?: boolean }[] }) => !g.hooks[0]!.async);
    const widen = () => { const u = JSON.parse(readFileSync(isoSettings, "utf8")); for (const g of u.hooks.PreToolUse) g.matcher = "*"; writeFileSync(isoSettings, JSON.stringify(u)); };
    mkdirSync(join(other, ".claude"), { recursive: true });
    writeFileSync(join(other, ".claude", "settings.local.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: ".*", hooks: [{ type: "command", command: "x" }] }] } }));
    writeFileSync(isoPlaces, JSON.stringify([...JSON.parse(readFileSync(isoPlaces, "utf8")), { root: other, project: "other" }]));
    widen();
    expect((await r.run(["install-hooks"], null, isoEnv)).code).toBe(0);
    expect(preTool().matcher, "다른 자리가 아직 바란다").toBe("*");
    rmSync(other, { recursive: true });
    expect((await r.run(["install-hooks"], null, isoEnv)).code).toBe(0);
    expect(preTool().matcher, "바라던 자리가 없어졌다").toBe("Edit|MultiEdit|Write|NotebookEdit");
    // 실패도 stdout 끝에 JSON 한 줄
    writeFileSync(join(iso, "claude", "settings.json"), "{");
    const broken = await r.run(["install-hooks", "--json"], null, isoEnv);
    expect([broken.code, JSON.parse(broken.out.trim().split("\n").at(-1)!).ok]).toEqual([1, false]);
    const user = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
    expect(user.model).toBe("m");
    expect(user.hooks.Stop[0].hooks[0].command).toBe("mine");
    // 사용자 설정엔 판과 무관한 디스패처만: 저장소 훅 글(hello.sh)은 옮기지 않고, 돌 때 저장소 표에서 읽는다
    expect(JSON.stringify(user)).not.toContain("hello.sh");
    const start = user.hooks.SessionStart.flatMap((g: { hooks: { command: string; async?: boolean }[] }) => g.hooks).filter((h: { command: string; async?: boolean }) => h.command.includes("# dna-hoist-dispatch") && !h.async);
    expect(start).toHaveLength(1);
    const sh = (dir: string) => spawnSync("sh", ["-c", start[0].command], { cwd: dir, env: { PATH: process.env.PATH, HOME: home, CLAUDE_PROJECT_DIR: dir }, input: "{}", encoding: "utf8" }).stdout;
    // 위 폴더·하위 폴더에서 뜬 세션: 그 저장소 표의 훅이 저장소 자리에서 돈다
    expect(JSON.parse(sh(r.tmp)).hookSpecificOutput.additionalContext).toContain(`메모리 ${r.root} ${r.root}`);
    mkdirSync(join(r.root, "sub"), { recursive: true });
    expect(JSON.parse(sh(join(r.root, "sub"))).hookSpecificOutput.additionalContext).toContain(`메모리 ${r.root} ${r.root}`);
    // 저장소 자리에서 뜬 세션: Claude가 저장소 설정을 직접 돌린다. 건너뛰기가 없는 훅(hello.sh)은 디스패처가 비키고, 디스패처를 보고 비키는 neuron 훅만 디스패처가 돌린다(한 길로만)
    const inRepo = sh(r.root);
    expect(inRepo).not.toContain("메모리 ");
    // Codex가 있는 기기(CODEX_HOME)면 Codex 훅에도 올리고, 세션 자리가 저장소 안이나 바로 위(Codex 클라우드의 /workspace)일 때만 돈다
    const codex = join(r.tmp, "codex");
    mkdirSync(codex, { recursive: true });
    expect((await r.run(["hoist"], null, { ...H, CODEX_HOME: codex })).code).toBe(0);
    // 사람 기기(위 폴더가 Codex 클라우드 일터가 아님): 위 폴더는 남의 폴더일 수 있어 AGENTS.md를 쓰지 않는다(조정 대화 6480ba3499862d705631 차례 4의 32)
    expect(existsSync(join(dirname(r.root), "AGENTS.md"))).toBe(false);
    expect((await r.run(["hoist"], null, { ...H, CODEX_HOME: codex, NEURON_CODEX_WORKSPACE: dirname(r.root) })).code).toBe(0);
    // 루트면 허락 없이 도는 시스템 층에, 아니면 사용자 층(CODEX_HOME)에 쓴다(codexSpotsOf)
    const codexAt = process.getuid?.() === 0 ? sys : codex;
    const codexHooks = JSON.parse(readFileSync(join(codexAt, "hooks.json"), "utf8"));
    expect(codexHooks.hooks.InstructionsLoaded).toBeUndefined();
    // Codex 훅에도 기기 디스패처 한 줄만(판·자리와 상관없이 같은 글이라 믿기 허락이 한 번이면 된다). 저장소 훅 글(hello.sh)은 옮기지 않는다
    expect(JSON.stringify(codexHooks)).not.toContain("hello.sh");
    const codexStart = codexHooks.hooks.SessionStart.flatMap((g: { hooks: { command: string }[] }) => g.hooks).map((h: { command: string }) => h.command);
    expect(codexStart).toEqual([`node '${join(home, ".neuron", "dispatch.mjs")}' codex SessionStart # dna-hoist-dispatch`]);
    // 돌 때 세션 자리(저장소 안이나 바로 위)에서 자리를 찾아 그 자리 Codex 훅 파일의 훅(사람이 단 hello.sh도)을 저장소 자리에서 돌린다
    const csh = (cwd: string) => spawnSync("sh", ["-c", codexStart[0]], { cwd, env: { PATH: process.env.PATH, HOME: home }, input: JSON.stringify({ cwd }), encoding: "utf8" }).stdout;
    expect(csh(r.root)).toContain(`메모리 ${r.root} ${r.root}`);
    expect(csh(dirname(r.root))).toContain(`메모리 ${r.root} ${r.root}`);
    if (dirname(r.root) !== "/") expect(csh(dirname(dirname(r.root)))).not.toContain("메모리");
    // Codex 클라우드는 컨테이너의 훅을 부르지 않아서, 그 일터(git 저장소가 아닌 위 폴더)의 AGENTS.md에 이 저장소 구간(첫 일로 boot)을 싣는다.
    // 환경이 이 파일을 캐시하므로 판 따라 바뀌는 시작 글은 싣지 않는다(지금 글은 작업 때 boot가 낸다)
    const up = readFileSync(join(dirname(r.root), "AGENTS.md"), "utf8");
    expect(up).toContain(`<!-- dna:boot ${basename(r.root)} -->`);
    expect(up).not.toContain("메모리 ");
    expect(up).toContain(`node ${basename(r.root)}/.neuron/agent.mjs boot`);
    // 사용자 설정 자리에 못 쓰는 기기(Codex 클라우드의 읽기 전용 ~/.claude)면 건너뛰고 Codex 훅은 올린다
    rmSync(join(codexAt, "hooks.json"));
    const blocked = join(r.tmp, "not-a-dir");
    writeFileSync(blocked, "");
    expect((await r.run(["hoist", "--to", join(blocked, "settings.json")], null, { ...H, CODEX_HOME: codex })).code).toBe(0);
    expect(existsSync(join(codexAt, "hooks.json"))).toBe(true);
    // 사용자 설정이 깨져 있으면 고치지 않고 분명히 실패한다
    writeFileSync(join(home, ".claude", "settings.json"), "{");
    expect((await r.run(["hoist"], null, H)).code).toBe(1);
    expect(readFileSync(join(home, ".claude", "settings.json"), "utf8")).toBe("{");
  });

  it("hoist: 세션 설정이 하네스를 정했으면 그 하네스에만 꼭 올리고(못 올리면 실패), 없으면 기기에서 찾은 하네스 모두", async () => {
    const r = await repoOf(null);
    const home = join(r.tmp, "harness-home"), sys = join(r.tmp, "harness-etc"), codex = join(r.tmp, "harness-codex");
    mkdirSync(join(home, ".claude"), { recursive: true });
    const mine = JSON.stringify({ model: "m" });
    writeFileSync(join(home, ".claude", "settings.json"), mine);
    // 사용자 층의 믿기 확인을 어느 OS·uid에서도 거친다.
    writeFileSync(sys, "시스템 층에는 쓸 수 없음");
    const codexAt = codex;
    const H = { HOME: home, NEURON_CODEX_SYSTEM_DIR: sys, CODEX_HOME: codex, NEURON_CODEX_BIN: codexTrustFixture(r.tmp) };
    const cfg = (harness: string) => ({ NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", harness }) });
    // 신뢰를 확인할 Codex가 없으면 파일을 썼어도 성공으로 숨기지 않는다.
    const untrusted = await r.run(["install-hooks", "--json"], null, { ...H, ...cfg("codex"), NEURON_CODEX_BIN: join(r.tmp, "missing-codex") });
    expect([untrusted.code, JSON.parse(untrusted.out).ok]).toEqual([1, false]);
    // codex로 정하면 Codex 자리를 찾지 못한 기기여도 Codex에 올리고, Claude 사용자 설정은 건드리지 않는다
    expect((await r.run(["hoist"], null, { ...H, ...cfg("codex") })).code).toBe(0);
    expect(existsSync(join(codexAt, "hooks.json"))).toBe(true);
    expect(readFileSync(join(home, ".claude", "settings.json"), "utf8")).toBe(mine);
    // claude-code로 정했는데 사용자 설정에 못 쓰면 Codex가 있어도 건너뛰지 않고 실패한다
    rmSync(join(codexAt, "hooks.json"));
    const blocked = join(r.tmp, "harness-blocked");
    writeFileSync(blocked, "");
    const strict = await r.run(["hoist", "--to", join(blocked, "settings.json")], null, { ...H, ...cfg("claude-code") });
    expect(strict.code).toBe(1);
    expect(strict.err).toContain("세션 설정의 하네스(claude-code)에 훅을 올리지 못했어요");
    expect(existsSync(join(codexAt, "hooks.json"))).toBe(false);
    // 정하지 않으면 지금처럼: 못 쓰는 Claude 설정은 건너뛰고 찾은 Codex에 올린다
    expect((await r.run(["hoist", "--to", join(blocked, "settings.json")], null, H)).code).toBe(0);
    expect(existsSync(join(codexAt, "hooks.json"))).toBe(true);
    // 하네스마다 제 어댑터의 저장소 훅만 읽는다: Claude 설정이 없는 자리도 Codex엔 올리고, Codex 훅이 없으면 Codex로 정한 세션은 실패한다
    rmSync(join(codexAt, "hooks.json"));
    rmSync(join(r.root, ".claude", "settings.local.json"));
    expect((await r.run(["hoist"], null, { ...H, ...cfg("codex") })).code).toBe(0);
    expect(existsSync(join(codexAt, "hooks.json"))).toBe(true);
    rmSync(join(r.root, ".codex", "hooks.json"));
    const none = await r.run(["hoist"], null, { ...H, ...cfg("codex") });
    expect(none.code).toBe(1);
    expect(none.err).toContain("이 저장소에 Codex 훅이 없어요");
  });

  // pi 구현 예의 여정: pi를 끼운 조립에서만 돈다(조립에서 빼도 이 틀 시험은 고치지 않는다)
  it.skipIf(!harnessIds().includes("pi"))("pi(domain/harness/pi): 세션 설정이 pi를 정하면 install-hooks가 설정 폴더에 싣개 한 줄을, 기기 dna 자리에 확장 본문을 두고, pi가 그 싣개를 실어 세션을 열면 기기 디스패처로 돈 시작 훅이 증거를 낸다", async () => {
    const r = await repoOf(null);
    const home = join(r.tmp, "pi-home"), piDir = join(r.tmp, "pi-agent"), neuronHome = join(r.tmp, "pi-dna");
    mkdirSync(home, { recursive: true });
    const H = { HOME: home, NEURON_HOME: neuronHome, NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", harness: "pi" }) };
    // 설정 폴더를 받지 못하면 짐작하지 않고(~/.pi/agent로 가지 않는다) 분명히 멈춘다
    const blind = await r.run(["install-hooks"], null, H);
    expect([blind.code, blind.err.includes("PI_CODING_AGENT_DIR"), existsSync(join(home, ".pi"))]).toEqual([1, true, false]);
    expect((await r.run(["install-hooks"], null, { ...H, PI_CODING_AGENT_DIR: piDir })).code).toBe(0);
    // 싣개(.js: pi는 .js·.ts만 찾는다)는 install-hooks 때 풀린 본문의 절대 경로 한 줄, 본문은 디스패처와 node의 절대 경로를 품는다
    const loader = join(piDir, "extensions", "dna.js"), body = join(neuronHome, "pi-extension.mjs");
    expect(readFileSync(loader, "utf8")).toContain(`export { default } from ${JSON.stringify(body)};`);
    const script = readFileSync(body, "utf8");
    expect([script.includes(JSON.stringify(join(neuronHome, "dispatch.mjs"))), script.includes("__DNA_")]).toEqual([true, false]);
    // pi 대신 싣개를 실어 세션 시작을 쏘는 작은 몸(pi 1.5.2가 확장에 주는 on·sendMessage와 ctx의 모양)
    const proofAt = join(r.tmp, "pi-seat", "start.json");
    const driver = join(r.tmp, "pi-driver.mjs");
    writeFileSync(driver, [
      `const h = {}, sent = [];`,
      `(await import(${JSON.stringify(pathToFileURL(loader).href)})).default({ on: (n, f) => { h[n] = f; }, sendMessage: (m) => sent.push(m) });`,
      `await h.session_start({ reason: "startup" }, { cwd: ${JSON.stringify(r.root)}, sessionManager: { getSessionId: () => "pi-proof", getSessionFile: () => undefined }, ui: { notify() {} } });`,
      `process.stdout.write(JSON.stringify({ events: Object.keys(h).sort(), sent }));`,
    ].join("\n"));
    const start = (more: Record<string, string>) => spawnSync(process.execPath, [driver], { cwd: r.root, env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, NEURON_HOME: neuronHome, ...more }, encoding: "utf8" });
    const ok = start({ [START_PROOF_ENV]: proofAt });
    expect(ok.status, ok.stderr).toBe(0);
    const got = JSON.parse(ok.stdout) as { events: string[]; sent: { customType: string; content: string }[] };
    expect(got.events).toEqual(["agent_before_settle", "before_agent_start", "input", "session_compact", "session_start", "tool_call", "tool_result"]);
    expect(got.sent.every((m) => m.customType === "dna" && !m.content.includes("dna 훅을 부르지 못했어요")), ok.stdout).toBe(true);
    const proof = startProofRead(readFileSync(proofAt, "utf8"));
    expect(proof).toMatchObject({ format: START_PROOF_FORMAT, place: realpathSync(r.root), harness: "pi", source: "startup", session: "pi-proof" });
    expect(proof!.hooks, "이 자리엔 기다리는 시작 훅이 없다(없어도 증거를 낸다)").toBe(0);
    rmSync(proofAt);
    // 이 자리 pi 훅 표를 못 읽으면 0개가 아니라 실패로 센다(증거가 거저 나오지 않는다)
    const table = join(r.root, ".neuron", "pi-hooks.json"), good = readFileSync(table, "utf8");
    writeFileSync(table, "{");
    expect(start({ [START_PROOF_ENV]: proofAt }).status).toBe(0);
    expect(existsSync(proofAt)).toBe(false);
    expect(startFailRead(readFileSync(startFailPath(proofAt), "utf8"))).toMatchObject({ harness: "pi", failed: [{ hook: "settings", code: 1 }] });
    rmSync(startFailPath(proofAt));
    // 기다리는 시작 훅의 글이 pi 세션에 실리고, 증거가 그 수를 센다
    const withHook = JSON.parse(good);
    withHook.hooks.SessionStart = [...(withHook.hooks.SessionStart ?? []), { hooks: [{ type: "command", command: `${HOIST_SKIP}echo 메모리`, timeout: 5 }] }];
    writeFileSync(table, JSON.stringify(withHook));
    const fed = start({ [START_PROOF_ENV]: proofAt });
    expect(JSON.parse(fed.stdout).sent.map((m: { content: string }) => m.content).join("\n")).toContain("메모리");
    expect(startProofRead(readFileSync(proofAt, "utf8"))?.hooks).toBe(1);
    writeFileSync(table, good);
  }, 30_000);

  // Grok 구현 예의 여정: grok을 끼운 조립에서만 돈다(조립에서 빼도 이 틀 시험은 고치지 않는다)
  it.skipIf(!harnessIds().includes("grok"))("grok(domain/harness/grok): 세션 설정이 grok을 정하면 install-hooks가 설정 폴더 hooks/dna.json에 디스패처 줄을, 일터에 .grok/rules 링크와 exclude 줄을 두고, 시작 훅이 돌면 증거와 시작 글 파일을 낸다", async () => {
    const r = await repoOf(null);
    expect(spawnSync("git", ["init", "-q"], { cwd: r.root }).status).toBe(0);
    const home = join(r.tmp, "grok-home"), grokDir = join(r.tmp, "grok"), neuronHome = join(r.tmp, "grok-dna");
    mkdirSync(home, { recursive: true });
    const H = { HOME: home, NEURON_HOME: neuronHome, NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", harness: "grok" }) };
    // 설정 폴더(GROK_HOME)를 받지 못하면 짐작하지 않고(~/.grok로 가지 않는다) 분명히 멈춘다
    const blind = await r.run(["install-hooks"], null, H);
    expect([blind.code, blind.err.includes("GROK_HOME"), existsSync(join(home, ".grok"))]).toEqual([1, true, false]);
    // 사람이 둔 훅 파일이 깨져 있으면 고치지 않고 멈춘다
    mkdirSync(join(grokDir, "hooks"), { recursive: true });
    writeFileSync(join(grokDir, "hooks", "dna.json"), "{");
    expect((await r.run(["install-hooks"], null, { ...H, GROK_HOME: grokDir })).code).toBe(1);
    expect(readFileSync(join(grokDir, "hooks", "dna.json"), "utf8")).toBe("{");
    rmSync(join(grokDir, "hooks", "dna.json"));
    const ok = await r.run(["install-hooks"], null, { ...H, GROK_HOME: grokDir });
    expect(ok.code, ok.err).toBe(0);
    // 기다리는 줄만(Grok은 async를 무시한다), 한도는 적어서(기본 5초)
    const user = JSON.parse(readFileSync(join(grokDir, "hooks", "dna.json"), "utf8")) as { hooks: Record<string, { hooks: { command: string; async?: boolean; timeout?: number }[] }[]> };
    expect(Object.keys(user.hooks).sort()).toEqual(["PostToolUse", "PreToolUse", "SessionStart", "Stop", "UserPromptSubmit"]);
    expect(Object.values(user.hooks).flat().flatMap((g) => g.hooks).every((h) => !h.async && typeof h.timeout === "number" && h.command.includes(join(neuronHome, "dispatch.mjs")))).toBe(true);
    // 지시 글은 자리 폴더 파일을 가리키는 링크로, 링크는 exclude에만 적는다(.gitignore에 걸리면 Grok이 읽지 않는다)
    const rules = join(r.root, ".grok", "rules", "dna.md");
    expect(readFileSync(rules, "utf8")).toContain("# demo");
    expect(readFileSync(join(r.root, ".git", "info", "exclude"), "utf8")).toContain("/.grok/rules/dna.md\n/.grok/rules/dna-start.md\n");
    expect(spawnSync("git", ["status", "--porcelain", "--", ".grok"], { cwd: r.root, encoding: "utf8" }).stdout).toBe("");
    // 다시 올려도 exclude 줄이 겹치지 않는다
    expect((await r.run(["install-hooks"], null, { ...H, GROK_HOME: grokDir })).code).toBe(0);
    expect(readFileSync(join(r.root, ".git", "info", "exclude"), "utf8").split("/.grok/rules/dna.md").length).toBe(2);
    // Grok이 시작 훅을 부르는 것처럼 디스패처 줄을 돌린다: 증거를 내고, 훅들의 글을 시작 글 파일(링크가 가리킨다)에 쓴다
    const table = join(r.root, ".neuron", "grok-hooks.json"), good = readFileSync(table, "utf8");
    const withHook = JSON.parse(good);
    withHook.hooks.SessionStart = [...(withHook.hooks.SessionStart ?? []), { hooks: [{ type: "command", command: `${HOIST_SKIP}echo 메모리`, timeout: 5 }] }];
    writeFileSync(table, JSON.stringify(withHook));
    const proofAt = join(r.tmp, "grok-seat", "start.json");
    const fire = spawnSync("sh", ["-c", user.hooks.SessionStart![0]!.hooks[0]!.command], { cwd: r.root, input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: "grok-proof", cwd: r.root }), env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, NEURON_HOME: neuronHome, CLAUDE_PROJECT_DIR: r.root, [START_PROOF_ENV]: proofAt }, encoding: "utf8" });
    expect(fire.status, fire.stderr).toBe(0);
    expect(startProofRead(readFileSync(proofAt, "utf8"))).toMatchObject({ format: START_PROOF_FORMAT, place: realpathSync(r.root), harness: "grok", source: "startup", session: "grok-proof", hooks: 1 });
    expect(readFileSync(join(r.root, ".grok", "rules", "dna-start.md"), "utf8")).toContain("메모리");
    writeFileSync(table, good);
  }, 30_000);

  // Gemini 구현 예의 여정: gemini를 끼운 조립에서만 돈다(조립에서 빼도 이 틀 시험은 고치지 않는다)
  it.skipIf(!harnessIds().includes("gemini"))("gemini(domain/harness/gemini): 세션 설정이 gemini를 정하면 install-hooks가 설정 뿌리의 .gemini/settings.json에 Gemini 때 이름으로 디스패처 줄과 지시 글 이름을 두고, 시작 훅이 돌면 증거와 시작 글을, 고치기 전 때는 Claude 모양 때로 옮겨 돌린다", async () => {
    const r = await repoOf(null);
    expect(spawnSync("git", ["init", "-q"], { cwd: r.root }).status).toBe(0);
    const home = join(r.tmp, "gemini-home"), cliHome = join(r.tmp, "gemini"), neuronHome = join(r.tmp, "gemini-dna");
    mkdirSync(home, { recursive: true });
    const H = { HOME: home, NEURON_HOME: neuronHome, NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", harness: "gemini" }) };
    // 설정 뿌리(GEMINI_CLI_HOME)를 받지 못하면 짐작하지 않고(홈으로 가지 않는다) 분명히 멈춘다
    const blind = await r.run(["install-hooks"], null, H);
    expect([blind.code, blind.err.includes("GEMINI_CLI_HOME"), existsSync(join(home, ".gemini"))]).toEqual([1, true, false]);
    // 사람이 둔 설정이 깨져 있으면 고치지 않고 멈춘다
    const settings = join(cliHome, ".gemini", "settings.json");
    mkdirSync(dirname(settings), { recursive: true });
    writeFileSync(settings, "{");
    expect((await r.run(["install-hooks"], null, { ...H, GEMINI_CLI_HOME: cliHome })).code).toBe(1);
    expect(readFileSync(settings, "utf8")).toBe("{");
    // 사람이 둔 칸·훅·지시 파일 이름은 그대로 두고 neuron 줄과 자리 지시 글 이름만 더한다
    writeFileSync(settings, JSON.stringify({ security: { auth: { selectedType: "gemini-api-key" } }, context: { fileName: "AGENTS.md" }, hooks: { BeforeTool: [{ hooks: [{ type: "command", command: "mine" }] }] } }));
    const ok = await r.run(["install-hooks"], null, { ...H, GEMINI_CLI_HOME: cliHome });
    expect(ok.code, ok.err).toBe(0);
    type G = { hooks: { command: string; async?: boolean; timeout?: number }[] };
    const user = JSON.parse(readFileSync(settings, "utf8")) as { security: unknown; context: { fileName: string[] }; hooks: Record<string, G[]> };
    expect(user.security).toEqual({ auth: { selectedType: "gemini-api-key" } });
    expect(user.context.fileName).toEqual(["AGENTS.md", ".neuron/gemini-rules.md"]);
    expect(Object.keys(user.hooks).sort()).toEqual(["AfterAgent", "AfterTool", "BeforeAgent", "BeforeTool", "SessionStart"]);
    expect(user.hooks.BeforeTool![0]!.hooks[0]!.command).toBe("mine");
    // 기다리는 줄만(Gemini에는 async가 없다), 한도는 ms로
    const dna = Object.values(user.hooks).flat().flatMap((g) => g.hooks).filter((h) => h.command.includes(join(neuronHome, "dispatch.mjs")));
    expect([dna.length, dna.every((h) => !h.async && (h.timeout ?? 0) >= 1000)]).toEqual([5, true]);
    expect(readFileSync(join(r.root, ".neuron", "gemini-rules.md"), "utf8")).toContain("# demo");
    // 다시 올려도 같다
    expect((await r.run(["install-hooks"], null, { ...H, GEMINI_CLI_HOME: cliHome })).code).toBe(0);
    expect(JSON.parse(readFileSync(settings, "utf8"))).toEqual(user);
    // Gemini가 부르는 것처럼 디스패처 줄을 돌린다: 시작 훅은 증거를 내고 훅들의 글을 싣는다
    const table = join(r.root, ".neuron", "gemini-hooks.json"), good = readFileSync(table, "utf8");
    const withHook = JSON.parse(good);
    withHook.hooks.SessionStart = [...(withHook.hooks.SessionStart ?? []), { hooks: [{ type: "command", command: `${HOIST_SKIP}echo 메모리`, timeout: 5 }] }];
    withHook.hooks.PreToolUse = [{ matcher: "write_file|replace", hooks: [{ type: "command", command: `${HOIST_SKIP}cat >/dev/null; echo '{"decision":"block","reason":"막음"}'`, timeout: 5 }] }];
    writeFileSync(table, JSON.stringify(withHook));
    const fire = (line: G, input: object, extra: Record<string, string> = {}) => spawnSync("sh", ["-c", line.hooks.find((h) => h.command.includes("dispatch.mjs"))!.command], { cwd: r.root, input: JSON.stringify({ cwd: r.root, session_id: "gemini-proof", ...input }), env: { PATH: process.env.PATH, HOME: home, TMPDIR: r.tmp, NEURON_HOME: neuronHome, CLAUDE_PROJECT_DIR: r.root, ...extra }, encoding: "utf8" });
    const proofAt = join(r.tmp, "gemini-seat", "start.json");
    const start = fire(user.hooks.SessionStart![0]!, { hook_event_name: "SessionStart", source: "startup" }, { [START_PROOF_ENV]: proofAt });
    expect(start.status, start.stderr).toBe(0);
    expect(startProofRead(readFileSync(proofAt, "utf8"))).toMatchObject({ format: START_PROOF_FORMAT, place: realpathSync(r.root), harness: "gemini", source: "startup", session: "gemini-proof" });
    expect(JSON.parse(start.stdout).hookSpecificOutput.additionalContext).toContain("메모리");
    // BeforeTool은 PreToolUse 표를 돌리고(도구 이름 matcher), 막음이 decision block으로 나온다(Gemini가 그대로 읽는다)
    const deny = fire(user.hooks.BeforeTool!.find((g) => g.hooks.some((h) => h.command.includes("dispatch.mjs")))!, { hook_event_name: "BeforeTool", tool_name: "write_file", tool_input: { file_path: "x.txt", content: "a" } });
    expect(JSON.parse(deny.stdout)).toMatchObject({ decision: "block", reason: expect.stringContaining("막음") });
    const pass = fire(user.hooks.BeforeTool!.find((g) => g.hooks.some((h) => h.command.includes("dispatch.mjs")))!, { hook_event_name: "BeforeTool", tool_name: "read_file", tool_input: { file_path: "x.txt" } });
    expect(pass.stdout.includes("막음")).toBe(false);
    writeFileSync(table, good);
  }, 30_000);

  it("재기를 켜지 않아도 기기 기록으로 돌아보기가 돌고, 세션 id가 없으면 가장 최근 기록을 쓴다", async () => {
    const r = await repoOf(null);
    expect((await r.run(["tool"], { session_id: "s2", tool_name: "Bash", tool_input: { command: "node .neuron/agent.mjs show principle:data.facts-only" } })).code).toBe(0);
    const leaked = await r.run(["leak", "principle:data.facts-only", "--cause", "misread"], null);
    expect(leaked.out).toContain("보내지는 않았어요");
    expect(r.work("s2")).toContain('"t":"leaked"');
    // 샌 때(--at): UTC ISO 시각만 받아 기록에 of로 남긴다
    expect((await r.run(["leak", "principle:data.facts-only", "--cause", "misread", "--at", "어제"], null)).code).toBe(1);
    const of = new Date().toISOString();
    expect((await r.run(["leak", "principle:data.facts-only", "--cause", "misread", "--at", of], null)).code).toBe(0);
    expect(r.work("s2")).toContain(`"of":"${of}"`);
    const review = await r.run(["review"], null);
    expect(review.out).toContain("- principle:data.facts-only (misread, 열었음(차례 모름)): 문장을 고치고 판을 올려요");
    expect(review.out).toContain("- principle:data.facts-only (misread, 열었음(샌 때 앞)): 문장을 고치고 판을 올려요");
    expect(existsSync(join(r.tmp, "dna-metrics"))).toBe(false);
  });

  it("예전 판의 돌아보기 알림 훅이 불러도 막지 않고 조용히 끝난다", async () => {
    const r = await repoOf(null);
    expect(await r.run(["remind"], { session_id: "s5", prompt_id: "p1" })).toMatchObject({ code: 0, out: "" });
  });

  it("닿는 시험 알리기: 고친 파일 옆 같은 이름 시험과 그 파일을 @guards로 지키는 시험, 올리기 전에 돌릴 명령을 맥락 창에 한 번 싣고, 시험은 돌리지 않는다", async () => {
    const r = await repoOf(null, {}, { guards: { run: "node fake-test.mjs" } });
    expect(r.fs.all[".claude/settings.local.json"]).not.toContain(`${AGENT_FILE} guard`);
    const log = join(r.root, "ran.txt");
    writeFileSync(join(r.root, "fake-test.mjs"), `import { appendFileSync } from "node:fs"; appendFileSync(${JSON.stringify(log)}, "ran\\n");`);
    writeFileSync(join(r.root, "src", "a.ts"), "export const a = 1;");
    writeFileSync(join(r.root, "src", "a.test.ts"), "");
    writeFileSync(join(r.root, "src", "read.test.ts"), "/** 글자로 읽는다 @guards dir:src/a.ts */");
    writeFileSync(join(r.root, "src", "other.test.ts"), "/** @guards docs */");
    spawnSync("git", ["init", "-q"], { cwd: r.root });
    spawnSync("git", ["add", "-A"], { cwd: r.root });
    const said = async (file: string) => { const o = (await r.run(["edit"], { session_id: "s6", tool_name: "Edit", tool_input: { file_path: file } })).out; return o ? (JSON.parse(o).hookSpecificOutput.additionalContext as string) : ""; };
    // 고친 파일 옆 시험과 그 파일을 지키는 시험만 고르고(코드 파일 자체·남을 지키는 시험은 넣지 않는다), 돌릴 명령에 붙인다
    const a = await said(join(r.root, "src", "a.ts"));
    expect(a).toContain("`src/a.ts`에 닿는 시험이 있어요: `src/a.test.ts`, `src/read.test.ts`");
    expect(a).toContain("올리기 전에 `node fake-test.mjs 'src/a.test.ts' 'src/read.test.ts'`로 돌려요");
    // 같은 시험 묶음은 다시 싣지 않고, 저장소 밖 파일은 보지 않는다
    expect(await said("src/a.ts")).toBe("");
    expect(await said("/elsewhere/x.ts")).toBe("");
    // 다른 묶음(고친 시험 자신)은 싣는다
    expect(await said("src/a.test.ts")).toContain("`src/a.test.ts`에 닿는 시험이 있어요: `src/a.test.ts`.");
    // 예전 훅 표가 부르는 턴 끝 이름은 아무것도 하지 않는다. 시험은 한 번도 돌지 않았다
    expect(await r.run(["guard"], { session_id: "s6" })).toMatchObject({ code: 0, out: "" });
    expect(existsSync(log)).toBe(false);
  });

  it("닿는 시험 알리기: 검사 바닥을 선언한 저장소는 시험 명령 대신 검사 바닥 한 문을 알린다", async () => {
    const r = await repoOf(null, {}, { floor: { checks: { tests: { run: "npx vitest run", paths: ["src/**"] } } } } as Partial<NeuronConfig>);
    writeFileSync(join(r.root, "src", "a.ts"), "export const a = 1;");
    writeFileSync(join(r.root, "src", "a.test.ts"), "");
    spawnSync("git", ["init", "-q"], { cwd: r.root });
    const o = JSON.parse((await r.run(["edit"], { session_id: "s6b", tool_name: "Edit", tool_input: { file_path: "src/a.ts" } })).out).hookSpecificOutput.additionalContext as string;
    expect(o).toContain(`올리기 전에 \`${FLOOR_COMMAND}\`로 돌려요`);
  });

  it("고칠 때 싣기: 코드 파일을 세션에서 처음 고치면 표시한 의도의 전문을, 표시가 없으면 세션에 한 번 표시를 달라고 싣는다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    expect(r.fs.all[".claude/settings.local.json"]).toContain(`${AGENT_FILE} edit`);
    // 이 시험 파일이 표시로 읽히지 않게 나눠 쓴다
    const mark = "@" + "intent concept:demo.workdoc@1";
    writeFileSync(join(r.root, "src", "a.ts"), `/** ${mark} */\nexport const a = 1;`);
    writeFileSync(join(r.root, "src", "b.ts"), "export const b = 1;");
    writeFileSync(join(r.root, "src", "c.ts"), "export const c = 1;");
    writeFileSync(join(r.root, "notes.ts"), `/** ${mark} */`);
    const edit = (file: string) => r.run(["edit"], { session_id: "s7", tool_name: "Edit", tool_input: { file_path: file } });
    const said = async (file: string) => { const o = (await edit(file)).out; return o ? (JSON.parse(o).hookSpecificOutput.additionalContext as string) : ""; };
    const a = await said(join(r.root, "src", "a.ts"));
    expect(a).toContain("작업 문서는 묶음 아래에 둬요");
    expect(a).toContain("`concept:demo.workdoc` · 판 1");
    // 같은 파일은 다시 싣지 않는다
    expect(await said("src/a.ts")).toBe("");
    // 표시 없는 파일은 세션에 한 번만 알린다
    expect(await said("src/b.ts")).toContain("`src/b.ts`에 `@intent` 표시가 없어요");
    expect(await said("src/c.ts")).toBe("");
    // 코드 폴더 밖·코드가 아닌 파일은 싣지 않는다
    expect(await said("notes.ts")).toBe("");
    writeFileSync(join(r.root, "src", "d.md"), mark);
    expect(await said("src/d.md")).toBe("");
    // 실은 글은 맥락 창에 있다: 압축·비우기로 창이 새로 열리면 같은 파일도 다시 싣는다. 이어 열기(resume)는 창이 그대로라 싣지 않는다
    const start = (source: string) => r.run(["start"], { session_id: "s7", hook_event_name: "SessionStart", source, cwd: r.root });
    expect((await start("resume")).code).toBe(0);
    expect(await said("src/a.ts")).toBe("");
    for (const source of ["compact", "clear"]) {
      expect((await start(source)).code).toBe(0);
      expect(await said("src/a.ts"), source).toContain("작업 문서는 묶음 아래에 둬요");
      expect(await said("src/b.ts"), source).toContain("`src/b.ts`에 `@intent` 표시가 없어요");
      expect(await said("src/a.ts"), source).toBe("");
    }
  });

  it("세션의 프로젝트(rule:neuron.session-project): 정한 프로젝트가 없으면 예전 그대로, 정하면 남의 자리 고치기를 막고, 첫 일이 확정한 뒤엔 바꾸지 못한다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    expect(r.fs.all[".claude/settings.local.json"]).toContain(`${AGENT_FILE} place`);
    expect(r.fs.all[".claude/settings.local.json"]).toContain(`Bash(node ${AGENT_FILE} use:*)`);
    const own = join(r.root, "src", "a.ts");
    const place = (session: string, file: string, env: Record<string, string> = {}) => r.run(["place"], { session_id: session, tool_name: "Edit", cwd: r.root, tool_input: { file_path: file } }, env);
    const blocked = async (session: string, file: string, env: Record<string, string> = {}) => { const o = await place(session, file, env); expect(o.code).toBe(0); return o.out ? (JSON.parse(o.out) as { decision: string; reason: string }) : null; };
    // 주입이 없으면 막지 않고, 처음 고친 이 자리가 세션 프로젝트를 확정한다(도식 8f): 상태 파일에 적혀 다른 자리 입구가 읽는다
    expect(await blocked("s8a", own)).toBeNull();
    expect(JSON.parse(readFileSync(join(r.tmp, "dna-session", "s8a.json"), "utf8"))).toEqual({ loaded: [r.root], project: "demo", fixed: true });
    // 다른 자리(other)가 먼저 확정한 세션이 이 자리를 고치면 막는다(이번 8d 스레드에서 샌 길)
    writeFileSync(join(r.tmp, "dna-session", "s8b.json"), JSON.stringify({ loaded: ["/elsewhere/other"], project: "other", fixed: true }));
    expect((await blocked("s8b", own))?.decision).toBe("block");
    // 환경 주입: 다른 프로젝트의 세션이면 이 자리(남의 자리)를 막고 이 자리 주인에게 맡기라고 알린다. 상대 경로는 훅의 cwd 기준
    const b = await blocked("s8", "src/a.ts", { NEURON_PROJECT: "other" });
    expect(b?.decision).toBe("block");
    expect(b?.reason).toContain("demo에 일 자체를 맡겨요");
    expect(await blocked("s8", own, { NEURON_PROJECT: "demo" })).toBeNull();
    expect(await blocked("s8", "/elsewhere/x.ts", { NEURON_PROJECT: "other" })).toBeNull();
    // use: 세션 id 없이는 실패, 다른 자리 이름은 그 자리의 입구로 부르라고 실패
    expect((await r.run(["use"], null)).code).toBe(1);
    const wrong = await r.run(["use", "other"], null, { NEURON_SESSION: "s9" });
    expect([wrong.code, wrong.err.includes("그 자리의 입구로")]).toEqual([1, true]);
    // use가 확정하면 환경 주입보다 앞서고, 다시 불러도 같다
    const u = await r.run(["use"], null, { NEURON_SESSION: "s9" });
    expect([u.code, u.out.includes("demo로 정했어요")]).toEqual([0, true]);
    expect(JSON.parse(readFileSync(join(r.tmp, "dna-session", "s9.json"), "utf8"))).toEqual({ loaded: [], project: "demo", fixed: true });
    expect(await blocked("s9", own, { NEURON_PROJECT: "other" })).toBeNull();
    expect((await r.run(["use"], null, { NEURON_SESSION: "s9" })).out).toContain("demo(확정)");
    // 다른 자리의 입구가 먼저 확정한 세션(같은 기기 상태 파일): 이 자리는 남의 자리라 막고, 이 자리로 바꾸지 못한다
    writeFileSync(join(r.tmp, "dna-session", "s10.json"), JSON.stringify({ loaded: [], project: "other", fixed: true }));
    expect((await blocked("s10", own))?.decision).toBe("block");
    const again = await r.run(["use", "demo"], null, { NEURON_SESSION: "s10" });
    expect([again.code, again.err.includes("새 세션에서")]).toEqual([1, true]);
    // 상태 파일이 깨져 있어도 훅은 막지 않고 빈 상태로 본다
    writeFileSync(join(r.tmp, "dna-session", "s11.json"), "{깨짐");
    expect(await blocked("s11", own)).toBeNull();
  });

  it("판정 명령(judge): 하네스 입력 모양 없이 사실을 넣으면 훅과 같은 판정을 결과(HookResult)로 낸다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    const own = join(r.root, "src", "a.ts");
    const judge = async (name: string, facts: object | string, env: Record<string, string> = {}) => { const o = await r.run(["judge", name], facts, env); return { code: o.code, out: o.out.trim() ? JSON.parse(o.out) : null, err: o.err }; };
    // 남의 세션이 이 자리를 고치려 하면 막기, 제 세션이면 아무것도 아님: 훅(place)과 같은 판정이다
    const foreign = await judge("place", { moment: "before-edit", root: r.root, session: "j1", cwd: r.root, edits: ["src/a.ts"] }, { NEURON_PROJECT: "other" });
    expect([foreign.code, foreign.out.kind]).toEqual([0, "block"]);
    expect(foreign.out.reason).toContain("demo에 일 자체를 맡겨요");
    const hook = await r.run(["place"], { session_id: "j1", tool_name: "Edit", cwd: r.root, tool_input: { file_path: own } }, { NEURON_PROJECT: "other" });
    expect(JSON.parse(hook.out).reason).toBe(foreign.out.reason);
    expect((await judge("place", { moment: "before-edit", root: r.root, session: "j2", edits: [own] }, { NEURON_PROJECT: "demo" })).out).toEqual({ kind: "none" });
    // 시작 기준이 없는 세션의 끝내기는 짐작하지 않고 막지 않는다
    expect((await judge("end", { moment: "stop", root: r.root, session: "j1", again: true }, { NEURON_PROJECT: "other" })).out).toEqual({ kind: "none" });
    // 모양이 틀린 사실·없는 지킴은 짐작하지 않고 분명히 실패한다(principle:data.fail-loudly)
    for (const bad of [{ moment: "nope", root: r.root }, { moment: "stop" }, { moment: "stop", root: r.root, edits: "src/a.ts" }, "{깨짐"]) {
      const o = await judge("place", bad);
      // 안내 글 그대로(스크립트가 죽으며 낸 스택에 그 줄이 비쳐 보이는 것과 가린다, 2026-11-09 한 기기 시험의 ReferenceError)
      expect([o.code, o.err.trim().startsWith("사실(HookFacts JSON)"), o.err.includes("Error")], JSON.stringify(bad)).toEqual([1, true, false]);
    }
    const unknown = await judge("nope", { moment: "stop", root: r.root });
    expect([unknown.code, unknown.err.includes("place")]).toEqual([1, true]);
  });

  it("세션 설정(NEURON_SESSION_CONFIG): 환경 선언보다 앞서 세션 프로젝트를 주고, 모양이 틀리면 시작 글에 알리고 쓰지 않는다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    const facts = (session: string) => ({ moment: "before-edit", root: r.root, session, cwd: r.root, edits: ["src/a.ts"] });
    const judge = async (session: string, env: Record<string, string>) => JSON.parse((await r.run(["judge", "place"], facts(session), env)).out);
    // 세션 설정이 환경 선언(NEURON_PROJECT)보다 앞선다: Default 환경(다른 프로젝트)이어도 설정이 준 프로젝트로 판정한다
    expect((await judge("a1", { NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo" }), NEURON_PROJECT: "other" })).kind).toBe("none");
    const a2 = await judge("a2", { NEURON_SESSION_CONFIG: JSON.stringify({ project: "other", harness: "codex" }), NEURON_PROJECT: "demo" });
    expect(a2.kind).toBe("block");
    // 막는 글은 세션 프로젝트가 환경의 어느 설정에서 왔는지 알린다(환경이 틀렸을 수 있다)
    expect(a2.reason).toContain("이 세션의 프로젝트(other)는 이 환경의 NEURON_SESSION_CONFIG에서 왔어요");
    expect((await judge("a5", { NEURON_PROJECT: "other" })).reason).toContain("이 환경의 NEURON_PROJECT에서 왔어요");
    // 틀린 설정은 쓰지 않고(다음 주입자로) 세션 시작에 까닭을 알린다
    expect((await judge("a3", { NEURON_SESSION_CONFIG: "{깨짐", NEURON_PROJECT: "other" })).kind).toBe("block");
    const start = await r.run(["start"], { session_id: "a4", hook_event_name: "SessionStart", source: "startup", cwd: r.root }, { NEURON_SESSION_CONFIG: '{"project":"demo","who":"x"}' });
    expect(start.code).toBe(0);
    expect(JSON.parse(start.out).hookSpecificOutput.additionalContext).toContain("세션 설정(NEURON_SESSION_CONFIG)을 읽지 못해 그 프로젝트를 쓰지 않았어요: 모르는 칸: who");
    // 기기 파일이 아직 옛 폴더에만 있는 기기는 시작 글이 옮기는 명령을 알린다(domain/script oldHomeNotice)
    const oldHome = join(r.tmp, "old-home");
    mkdirSync(join(oldHome, ".dna"), { recursive: true });
    const moved = await r.run(["start"], { session_id: "a6", hook_event_name: "SessionStart", source: "startup", cwd: r.root }, { HOME: oldHome });
    expect(JSON.parse(moved.out).hookSpecificOutput.additionalContext).toContain("mv ~/.dna ~/.neuron && ln -s ~/.neuron ~/.dna");
  });

  it("폴더 주입자(도식 8c): 시작 훅이 세션을 연 폴더를 한 번 적고, 뒤의 훅은 지금 폴더가 아니라 연 폴더가 든 자리로 프로젝트를 고른다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    const own = join(r.root, "src", "a.ts");
    const stateOf = (session: string) => JSON.parse(readFileSync(join(r.tmp, "dna-session", `${session}.json`), "utf8"));
    const place = async (session: string, cwd: string, env: Record<string, string> = {}) => { const o = await r.run(["place"], { session_id: session, tool_name: "Edit", cwd, tool_input: { file_path: own } }, env); expect(o.code).toBe(0); return o.out ? (JSON.parse(o.out) as { decision: string }) : null; };
    // 자리 안에서 연 세션: 연 폴더와 이 자리 프로젝트를 적고, 다시 시작해도(이어 열기·대화 줄이기) 처음 것을 둔다
    expect((await r.run(["start"], { session_id: "f1", hook_event_name: "SessionStart", source: "startup", cwd: join(r.root, "src") })).code).toBe(0);
    expect(stateOf("f1").opened).toEqual({ folder: join(r.root, "src"), project: "demo" });
    await r.run(["start"], { session_id: "f1", hook_event_name: "SessionStart", source: "resume", cwd: "/elsewhere" });
    expect(stateOf("f1").opened).toEqual({ folder: join(r.root, "src"), project: "demo" });
    // 환경 주입이 폴더보다 앞선다(확정 전)
    expect((await place("f1", r.root, { NEURON_PROJECT: "other" }))?.decision).toBe("block");
    expect(await place("f1", "/elsewhere")).toBeNull();
    // 자리들 위에서 연 세션: 폴더만 적고 프로젝트는 고르지 않는다(예전 그대로 막지 않는다)
    await r.run(["start"], { session_id: "f2", hook_event_name: "SessionStart", source: "startup", cwd: dirname(r.root) });
    expect(stateOf("f2").opened).toEqual({ folder: dirname(r.root) });
    expect(await place("f2", r.root)).toBeNull();
    // 다른 자리에서 연 세션(그 자리 입구가 적은 상태): 지금 폴더가 이 자리여도 남의 자리로 막는다
    writeFileSync(join(r.tmp, "dna-session", "f3.json"), JSON.stringify({ loaded: [], opened: { folder: "/elsewhere/other", project: "other" } }));
    expect((await place("f3", r.root))?.decision).toBe("block");
  });

  it("처음 고친 자리가 확정(도식 8f): 프로젝트를 모르는 세션이 이 자리를 고친 뒤 다른 프로젝트 자리를 고치려 하면 그 자리 입구가 막는다(8d에서 샌 길)", async () => {
    const dna = await repoOf(null, {}, { guards: false });
    const other = await repoOf(null, {}, { guards: false, project: { name: "other" } });
    const shared = { TMPDIR: dna.tmp }; // 같은 기기: 두 자리의 입구가 같은 세션 상태 파일을 본다
    const edit = (r: typeof dna, file: string) => r.run(["place"], { session_id: "x1", tool_name: "Edit", cwd: dirname(dna.root), tool_input: { file_path: file } }, shared);
    // 주입 없음(저장소 위에서 연 세션): 처음 고친 demo README는 통과하고 demo로 확정
    expect((await edit(dna, join(dna.root, "README.md"))).out).toBe("");
    // other 자리를 고치려 하면 other 입구가 막고 demo 세션이라고 알린다
    const b = JSON.parse((await edit(other, join(other.root, "src", "a.ts"))).out) as { decision: string; reason: string };
    expect(b.decision).toBe("block");
    expect(b.reason).toContain("이 세션은 demo의 일을 해요");
    expect(b.reason).toContain("바꿀 일은 other에");
    // 순서가 거꾸로면 거꾸로 막는다(먼저 고친 자리가 정한다)
    const y = (r: typeof dna, file: string) => r.run(["place"], { session_id: "x2", tool_name: "Write", tool_input: { file_path: file } }, shared);
    expect((await y(other, join(other.root, "b.ts"))).out).toBe("");
    expect(JSON.parse((await y(dna, join(dna.root, "c.ts"))).out).decision).toBe("block");
  });

  it("문(owned, 도식 8e): 이 자리가 세션 프로젝트이거나 프로젝트가 정해지지 않았을 때만 뒤 명령을 같은 입력·자리로 돌리고 그 종료 코드로 끝난다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    // 뒤 명령: 받은 입력과 자리를 적고 3으로 끝난다
    const seen = join(r.root, "seen.txt");
    writeFileSync(join(r.root, "fake-hook.sh"), `#!/bin/sh\n{ cat; echo; echo "$CLAUDE_PROJECT_DIR"; echo "$@"; } > ${JSON.stringify(seen)}\nexit 3\n`, { mode: 0o755 });
    const gate = async (session: string, env: Record<string, string> = {}) => {
      rmSync(seen, { force: true });
      const o = await r.run(["owned", "./fake-hook.sh", "session-start"], { session_id: session, hook_event_name: "SessionStart", cwd: dirname(r.root) }, env);
      return { code: o.code, ran: existsSync(seen) ? readFileSync(seen, "utf8").split("\n") : null };
    };
    // 프로젝트가 정해지지 않은 세션(위 폴더): 예전처럼 돈다. 입력·자리·인자를 그대로 넘기고 종료 코드도 그대로
    const free = await gate("g1");
    expect(free.code).toBe(3);
    expect(JSON.parse(free.ran![0]!)).toMatchObject({ session_id: "g1", hook_event_name: "SessionStart" });
    expect(free.ran!.slice(1, 3)).toEqual([r.root, "session-start"]);
    // 이 자리 프로젝트를 주입하면 돈다, 다른 프로젝트면 돌지 않고 조용히 끝난다
    expect((await gate("g1", { NEURON_PROJECT: "demo" })).code).toBe(3);
    expect(await gate("g1", { NEURON_PROJECT: "other" })).toEqual({ code: 0, ran: null });
    // 다른 자리에서 연 세션(그 자리 입구가 적은 상태)이나 다른 프로젝트로 확정한 세션도 돌지 않는다
    mkdirSync(join(r.tmp, "dna-session"), { recursive: true });
    writeFileSync(join(r.tmp, "dna-session", "g2.json"), JSON.stringify({ loaded: [], opened: { folder: "/elsewhere/other", project: "other" } }));
    expect(await gate("g2")).toEqual({ code: 0, ran: null });
    writeFileSync(join(r.tmp, "dna-session", "g3.json"), JSON.stringify({ loaded: [], project: "other", fixed: true }));
    expect(await gate("g3", { NEURON_PROJECT: "demo" })).toEqual({ code: 0, ran: null });
    // 뒤 명령이 없으면 아무것도 하지 않는다
    expect((await r.run(["owned"], { session_id: "g1" })).code).toBe(0);
  });

  it("작업 요청: 남의 세션이 이 자리 입구로 이 자리 주인 받은함에 일 자체를 넣는다(세션 프로젝트의 키로, 막히면 다른 키로 돌지 않고 알린다)", async () => {
    const INBOX = "9148730e-fd74-4b9e-9cb5-ba83d6d55969";
    const got: { url: string; auth: string; body: { title: string; body: string; values: Record<string, string> } }[] = [];
    let status = 200;
    const server = createServer((q, res) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { got.push({ url: String(q.url), auth: String(q.headers.authorization ?? ""), body: JSON.parse(b) }); res.statusCode = status; res.end(JSON.stringify({ id: "row1" })); }); });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const local = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const r = await repoOf(null, {}, { guards: false, feedback: { inbox: INBOX } });
      const f = join(r.root, AGENT_FILE);
      writeFileSync(f, readFileSync(f, "utf8").replaceAll("https://src.test", local));
      const ask = ["request", "제보함 키 권한", "--what", "키에 넣기 권한", "--why", "요청이 막혀요", "--done", "요청이 들어가요", "--link", "https://claude.ai/code/x"];
      // 세션 프로젝트를 모르면, 제 프로젝트면, 빠진 것이 있으면 넣지 않는다
      expect((await r.run(ask, null, { NEURON_SESSION: "q1" })).err).toContain("먼저 정해요");
      expect((await r.run(ask, null, { NEURON_SESSION: "q1", NEURON_PROJECT: "demo" })).err).toContain("그냥 해요");
      expect((await r.run(ask.slice(0, 6), null, { NEURON_SESSION: "q1", NEURON_PROJECT: "other" })).err).toContain("빠진 것: 끝난 기준");
      expect((await r.run(ask.slice(0, 8), null, { NEURON_SESSION: "q1", NEURON_PROJECT: "other" })).err).toContain("부모 일");
      expect(got).toEqual([]);
      // 넣기: 세션 프로젝트(other)의 키, 종류 작업 요청, 보낸 곳은 세션 프로젝트, 본문은 무엇·왜·끝난 기준
      const ok = await r.run(ask, null, { NEURON_SESSION: "q1", NEURON_PROJECT: "other", KEY: "k-other" });
      expect([ok.code, ok.out.includes("demo 받은함에 작업 요청을 넣었어요(행 row1)")]).toEqual([0, true]);
      expect(got[0]).toEqual({ url: `/api/v1/docs/${INBOX}/children`, auth: "Bearer k-other", body: { title: "제보함 키 권한", body: "무엇: 키에 넣기 권한\n왜: 요청이 막혀요\n끝난 기준: 요청이 들어가요", values: { 종류: "작업 요청", 상태: "새로", "보낸 곳": "other", "보낸 사람": "session q1", 링크: "https://claude.ai/code/x" } } });
      // 막히면 권한을 더하라고 알린다
      status = 403;
      const no = await r.run(ask, null, { NEURON_SESSION: "q1", NEURON_PROJECT: "other", KEY: "k-other" });
      expect([no.code, no.err.includes("other의 키에 demo 받은함")]).toEqual([1, true]);
      // 고치기 직전 막을 때 그 자리의 요청 명령을 함께 알린다
      const b = await r.run(["place"], { session_id: "q1", tool_name: "Edit", tool_input: { file_path: join(r.root, "src", "a.ts") } }, { NEURON_PROJECT: "other" });
      expect(JSON.parse(b.out).reason).toContain(`요청: node ${f} request`);
      // 기본 원천 종류의 기본 주소를 적은 자리는 originEnv가 없어도 그 종류가 바꿔 받는 변수(자리 창구)로 넣고, 사람에게 보이는 링크는 공개 주소 그대로
      status = 200;
      const kindSource = { origin: KIND_ORIGIN, docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" };
      const originEnv = sourceOriginEnv(kindSource)!;
      expect(originEnv).toBeTruthy();
      const kinded = await repoOf(null, {}, { guards: false, feedback: { inbox: INBOX }, intent: { ...configOf(null).intent!, source: kindSource } });
      got.length = 0;
      const via = await kinded.run(ask, null, { NEURON_SESSION: "q2", NEURON_PROJECT: "other", KEY: "mbd_t0k", [originEnv]: local });
      expect([via.code, got[0]?.url, got[0]?.auth, via.out.includes(`${KIND_ORIGIN}/docs/row1`)]).toEqual([0, `/api/v1/docs/${INBOX}/children`, "Bearer mbd_t0k", true]);
    } finally { server.close(); }
  });

  // @intent principle:data.fail-loudly@1 rule:neuron.abstract-first@1
  it("열린 일 도구가 제보를 받는 조직: request는 함에 넣지 않고 주인을 찾는 법을 알리며 실패하고, 남의 자리를 막는 글도 그 법을 알린다", async () => {
    const before = assembly();
    installAssembly({ ...before, openWork: { ...before.openWork, feedback: "제보는 큐에 내요" } });
    try {
      // 함이 선언에 남아 있어도(옛 행) 새 요청은 받지 않는다. 원천 주소(src.test)에 닿으면 까닭이 달라져 드러난다
      const r = await repoOf(null, {}, { guards: false, feedback: { inbox: "9148730e-fd74-4b9e-9cb5-ba83d6d55969" } });
      const no = await r.run(["request", "일", "--what", "가", "--why", "나", "--done", "다", "--link", "https://x.test"], null, { NEURON_SESSION: "q1", NEURON_PROJECT: "other", KEY: "k" });
      expect([no.code, no.out]).toEqual([1, ""]);
      expect(no.err).toContain("새 작업 요청을 받지 않아요(넣지 않았어요)");
      expect(no.err).toContain("node .neuron/neuron.mjs owner demo");
      const b = await r.run(["place"], { session_id: "q1", tool_name: "Edit", tool_input: { file_path: join(r.root, "src", "a.ts") } }, { NEURON_PROJECT: "other" });
      const reason = (JSON.parse(b.out) as { reason: string }).reason;
      expect(reason).toContain("node .neuron/neuron.mjs owner demo");
      expect(reason).not.toContain(" request ");
    } finally { installAssembly(before); }
  });

  // @intent principle:code.side-by-side@1 principle:data.fail-loudly@1
  it("받은함은 확인표 자리가 있으면 neuron에서만 읽는다(지금 원천은 묻지 않고, neuron이 못 답해도 지금 원천으로 돌아가 읽지 않는다)", async () => {
    const INBOX = "9148730e-fd74-4b9e-9cb5-ba83d6d55969";
    const asked: string[] = [], nAsked: string[] = [];
    let down = false;
    const server = createServer((q, res) => { asked.push(decodeURIComponent(String(q.url))); res.end(JSON.stringify({ rows: [{ id: "r1", title: "지금 원천 요청" }] })); });
    const neuron = createServer(async (q, res) => {
      let raw = "";
      for await (const ch of q) raw += ch;
      if (q.url === "/assert") return res.end(JSON.stringify({ token: "t", exp: new Date(Date.now() + 600_000).toISOString() }));
      const call = (JSON.parse(raw) as { call: { op: string; ref: string; where?: unknown } }).call;
      nAsked.push(`${call.op} ${call.ref} ${JSON.stringify(call.where)} ${q.headers.authorization}`);
      if (down) { res.statusCode = 500; return res.end("down"); }
      if (call.op === "add") return res.end(JSON.stringify({ json: { id: "n9" } }));
      res.end(JSON.stringify({ json: { rows: [{ id: "n1", title: "neuron 요청" }] } }));
    });
    await Promise.all([server, neuron].map((x) => new Promise<void>((ok) => x.listen(0, "127.0.0.1", ok))));
    const at = (x: typeof server) => `http://127.0.0.1:${(x.address() as { port: number }).port}`;
    try {
      const r = await repoOf(null, {}, { guards: false, feedback: { inbox: INBOX } }, { neuron: true });
      const f = join(r.root, AGENT_FILE);
      writeFileSync(f, readFileSync(f, "utf8").replaceAll("https://src.test", at(server)).replace(JSON.stringify(ORG.neuron!.url), JSON.stringify(at(neuron))));
      const e = assembly().phone.env, seat = { NEURON_PROJECT: "demo", [e.assertionUrl]: at(neuron) + "/assert", [e.assertionKey]: "seat" };
      const ctx = async () => JSON.parse((await r.run(["inbox"], { session_id: "n1", source: "startup" }, seat)).out).hookSpecificOutput.additionalContext as string;
      expect(await ctx()).toContain("「neuron 요청」");
      expect([nAsked, asked]).toEqual([[`rows ${INBOX} {"종류":"작업 요청","상태":"새로"} Bearer t`], []]);
      down = true;
      const fell = await r.run(["inbox"], { session_id: "n1", source: "startup" }, seat);
      expect(fell.out).not.toContain("지금 원천 요청");
      expect(asked).toEqual([]);
      // 쓰기 넘김 2단계: 확인표가 있으면 작업 요청도 neuron 받은함에 바로 넣는다(지금 원천에는 넣지 않고, 원천 키도 묻지 않는다)
      down = false; asked.length = 0; nAsked.length = 0;
      const ask = ["request", "칸 하나", "--what", "칸 더하기", "--why", "필요해요", "--done", "칸이 있어요", "--link", "https://claude.ai/code/x"];
      const put = await r.run(ask, null, { ...seat, NEURON_SESSION: "q1", NEURON_PROJECT: "other" });
      expect([put.code, put.out.includes("(행 n9)")]).toEqual([0, true]);
      expect([nAsked, asked]).toEqual([[`add ${INBOX} undefined Bearer t`], []]);
    } finally { server.close(); neuron.close(); }
  });

  it("끝낼 때와 열 때(rule:neuron.session-project): 남의 세션이 이 자리에 새로 바꾼 것이 남으면 한 번 막고, 이 자리의 세션이면 받은 작업 요청을 싣는다", async () => {
    const INBOX = "9148730e-fd74-4b9e-9cb5-ba83d6d55969";
    const asked: string[] = [];
    const server = createServer((q, res) => { asked.push(decodeURIComponent(String(q.url))); res.end(JSON.stringify({ rows: [{ id: "r1", title: "칸 하나 더해 줘요" }] })); });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const local = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const r = await repoOf(null, {}, { guards: false, feedback: { inbox: INBOX } });
      const f = join(r.root, AGENT_FILE);
      writeFileSync(f, readFileSync(f, "utf8").replaceAll("https://src.test", local));
      expect(r.fs.all[".claude/settings.local.json"]).toContain(`${AGENT_FILE} end`);
      const git = (...a: string[]) => spawnSync("git", a, { cwd: r.root, encoding: "utf8" });
      writeFileSync(join(r.root, ".gitignore"), "tmp/\n"); // 시험의 기기 임시 폴더가 저장소 안이라 뺀다
      git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
      writeFileSync(join(r.root, "before.txt"), "세션 전부터");
      const other = { NEURON_PROJECT: "other" };
      await r.run(["start"], { session_id: "e1", source: "startup" }, other);
      const end = async (env: Record<string, string> = other, active = false) => { const o = await r.run(["end"], { session_id: "e1", stop_hook_active: active }, env); return o.out ? (JSON.parse(o.out) as { decision: string; reason: string }) : null; };
      // 세션 전부터 바뀌어 있던 것만이면 막지 않는다
      expect(await end()).toBeNull();
      writeFileSync(join(r.root, "src", "x.ts"), "남의 세션이 셸로 고침");
      // 이 자리의 세션이거나 프로젝트를 모르면 막지 않는다
      expect(await end({ NEURON_PROJECT: "demo" })).toBeNull();
      expect(await end({})).toBeNull();
      // 남의 훅이 첫 끝을 막아 이어 가는 끝(stop_hook_active)도 건너뛰지 않는다
      const b = await end(other, true);
      expect(b?.decision).toBe("block");
      expect(b?.reason).toContain("(demo)에 바뀐 것이 남았어요");
      expect(b?.reason).toContain(`요청: node ${f} request`);
      // 한 번만 막는다: 고리는 end-blocked 표시가 막는다
      expect(await end()).toBeNull();
      expect(await end(other, true)).toBeNull();
      // 열 때: 환경이 이 자리의 프로젝트를 주입했을 때만 받은함을 읽는다
      expect((await r.run(["inbox"], { session_id: "e2", source: "startup" }, other)).out).toBe("");
      expect(asked).toEqual([]);
      const o = await r.run(["inbox"], { session_id: "e2", source: "startup" }, { NEURON_PROJECT: "demo" });
      expect(JSON.parse(o.out).hookSpecificOutput.additionalContext).toContain("새 작업 요청 1개가 있어요(남의 세션이 맡긴 일): 「칸 하나 더해 줘요」");
      expect(asked).toEqual([`/api/v1/docs/${INBOX}/rows?where={"종류":"작업 요청","상태":"새로"}`]);
      // use로 이 자리를 정할 때도 알린다
      expect((await r.run(["use"], null, { NEURON_SESSION: "e3" })).out).toContain("새 작업 요청 1개");
      // 제 세션(저장소 안에서 연 로컬 세션): 이 기기의 자리 목록에 있는 다른 자리에 셸로 쓴 것도 끝낼 때 결과로 잡고, 요청은 그 자리의 입구로
      const home = join(r.tmp, "places-home"), nb = join(r.tmp, "b");
      mkdirSync(join(nb, ".neuron"), { recursive: true });
      writeFileSync(join(nb, ".neuron", "agent.mjs"), "");
      spawnSync("git", ["init", "-q"], { cwd: nb });
      mkdirSync(join(home, ".neuron"), { recursive: true });
      writeFileSync(join(home, ".neuron", "places.json"), JSON.stringify([{ root: nb, project: "other" }, { root: r.root, project: "demo" }]));
      const mine = { NEURON_PROJECT: "demo", HOME: home };
      await r.run(["start"], { session_id: "e4", source: "startup" }, mine);
      const endMine = async () => { const o = await r.run(["end"], { session_id: "e4" }, mine); return o.out ? (JSON.parse(o.out) as { decision: string; reason: string }) : null; };
      expect(await endMine()).toBeNull();
      writeFileSync(join(nb, "x.txt"), "셸로 남의 자리에 씀");
      // 답하지 않는 자리(git이 멈춤)는 기한 안에서 넘어간다: 짐작해 막지 않고, 훅이 한도에 끊기지 않는다(2026-12-01 자리 실측: 10초 한도에 끊김)
      const bin = join(r.tmp, "slow-git-bin"), real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "git"), `#!/bin/sh\nif [ "$(pwd -P)" = "${realpathSync(nb)}" ]; then sleep 30; fi\nexec "${real}" "$@"\n`);
      chmodSync(join(bin, "git"), 0o755);
      const t0 = Date.now();
      const slow = await r.run(["end"], { session_id: "e4" }, { ...mine, PATH: bin + ":" + (process.env.PATH ?? ""), [HOOK_DEADLINE_ENV]: String(Date.now() + HOOK_RESERVE_MS + 1500) });
      expect([slow.out, Date.now() - t0 < 15000]).toEqual(["", true]);
      const m = await endMine();
      expect(m?.decision).toBe("block");
      expect(m?.reason).toContain(`${nb}(other)에 바뀐 것이 남았어요`);
      expect(m?.reason).toContain(`요청: node ${join(nb, ".neuron", "agent.mjs")} request`);
      // 자리 수 예산: 제 프로젝트의 다른 자리(대화마다 생기는 일터)가 3곳이든 30곳이든 시작·끝 훅이 띄우는 git 수가 같다.
      // 훑는 곳은 남의 자리뿐이다(2026-12-23 자리 실측: 제 프로젝트 자리 1,752곳에 세션이 뜨고 질 때마다 git status, 1분에 887번)
      const log = join(r.tmp, "git-cwd.log"), countBin = join(r.tmp, "count-git-bin");
      mkdirSync(countBin, { recursive: true });
      writeFileSync(join(countBin, "git"), `#!/bin/sh\npwd -P >> "${log}"\nexec "${real}" "$@"\n`);
      chmodSync(join(countBin, "git"), 0o755);
      const counted = { ...mine, PATH: countBin + ":" + (process.env.PATH ?? "") };
      const spawned: number[] = [];
      for (const n of [3, 30]) {
        const own = Array.from({ length: n }, (_, i) => join(r.tmp, `own-${n}-${i}`));
        for (const d of own) { mkdirSync(join(d, ".neuron"), { recursive: true }); writeFileSync(join(d, ".neuron", "agent.mjs"), ""); spawnSync("git", ["init", "-q"], { cwd: d }); writeFileSync(join(d, "dirty.txt"), "제 프로젝트의 다른 일터에서 고치는 중"); }
        writeFileSync(join(home, ".neuron", "places.json"), JSON.stringify([{ root: nb, project: "other" }, { root: r.root, project: "demo" }, ...own.map((root) => ({ root, project: "demo" }))]));
        writeFileSync(log, "");
        await r.run(["start"], { session_id: `e5-${n}`, source: "startup" }, counted);
        expect((await r.run(["end"], { session_id: `e5-${n}` }, counted)).out).toBe("");
        const cwds = readFileSync(log, "utf8").split("\n").filter(Boolean), owns = new Set(own.map((d) => realpathSync(d)));
        expect(cwds.filter((c) => owns.has(c))).toEqual([]);
        // 남의 자리는 시작(기준)과 끝에 한 번씩 본다
        expect(cwds.filter((c) => c === realpathSync(nb)).length).toBe(2);
        spawned.push(cwds.length);
        // 제 프로젝트 자리가 많아도 남의 자리에 새로 쓴 것은 전처럼 막는다
        writeFileSync(join(nb, `y-${n}.txt`), "셸로 남의 자리에 씀");
        const blocked = JSON.parse((await r.run(["end"], { session_id: `e5-${n}` }, counted)).out) as { decision: string; reason: string };
        expect([blocked.decision, blocked.reason.includes(`${nb}(other)에 바뀐 것이 남았어요`)]).toEqual(["block", true]);
      }
      expect(spawned[1]).toBe(spawned[0]);
      // 어느 남의 자리를 훑을지는 자리가 준 사실로 가른다: 쓰기 가둠(confinement)에 들지 않는 남의 자리는 훑지 않고, 든 곳은 전처럼 잡는다.
      // 세션 설정이 가둠도 자리 목록도 말하지 않으면 훑지 않고 시작 글에 한 번 알린다(짐작해 기기 목록 전부를 훑지 않는다)
      const conf = (c: object) => ({ ...counted, [SESSION_CONFIG_ENV]: JSON.stringify({ project: "demo", ...c }) });
      for (const [sid, c, sees] of [["e6", { confinement: { version: 1, by: "os", write: [join(realpathSync(r.root), "src")] } }, false], ["e7", { confinement: { version: 1, by: "os", write: [realpathSync(r.tmp)] } }, true], ["e8", {}, false]] as const) {
        writeFileSync(log, "");
        const started = await r.run(["start"], { session_id: sid, source: "startup" }, conf(c));
        expect(started.out.includes("이 세션은 다른 자리를 보지 않아요")).toBe(sid === "e8");
        writeFileSync(join(nb, `z-${sid}.txt`), "셸로 남의 자리에 씀");
        const out = (await r.run(["end"], { session_id: sid }, conf(c))).out;
        expect([readFileSync(log, "utf8").split("\n").includes(realpathSync(nb)), out ? (JSON.parse(out) as { decision: string }).decision : null]).toEqual(sees ? [true, "block"] : [false, null]);
      }
    } finally { server.close(); }
  });

  it("끝낼 때 남길 배움(learn): 이 세션이 시작한 뒤 이 자리에 커밋했을 때만 한 번 묻고, 시작 전 커밋·받은 갈래의 커밋은 세지 않는다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    const git = (a: string[], at?: string) => spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: r.root, encoding: "utf8", env: { ...process.env, ...(at ? { GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at } : {}) } });
    writeFileSync(join(r.root, ".gitignore"), "tmp/\n");
    git(["init", "-q"]); git(["add", "-A"]); git(["commit", "-qm", "base"], "2026-01-01T00:00:00Z");
    // 시작 전 커밋 시각의 갈래 하나(세션 안에서 받아 합칠 것)
    git(["checkout", "-qb", "side"]); writeFileSync(join(r.root, "side.txt"), "옆"); git(["add", "-A"]); git(["commit", "-qm", "side"], "2026-01-02T00:00:00Z");
    git(["checkout", "-q", "-"]);
    await r.run(["start"], { session_id: "l1", source: "startup" });
    const learn = async () => { const o = await r.run(["learn"], { session_id: "l1", stop_hook_active: false }); return o.out ? (JSON.parse(o.out) as { decision: string; reason: string }) : null; };
    // 커밋이 없으면 묻지 않는다
    expect(await learn()).toBeNull();
    // 받은 갈래를 합친 것만이면 묻지 않는다(합치기는 세지 않고, 받은 커밋은 첫 부모 줄 밖이다)
    git(["merge", "-q", "--no-ff", "-m", "받음", "side"]);
    expect(await learn()).toBeNull();
    writeFileSync(join(r.root, "mine.txt"), "이 세션"); git(["add", "-A"]); git(["commit", "-qm", "mine"]);
    const b = await learn();
    expect(b?.decision).toBe("block");
    expect(b?.reason).toContain("learn add");
    // 세션에 한 번만 묻는다
    expect(await learn()).toBeNull();
    // 재기를 돌렸으면(명령이 적은 eval 줄) 보고를 묻고, 새로 돌리기 전에는 다시 묻지 않는다
    const ran = (about: string) => appendFileSync(join(r.tmp, "dna-work", "l1.jsonl"), `${JSON.stringify({ t: "eval", at: "2026-12-28T00:00:00Z", about, model: "m:x" })}\n`);
    ran("첫 물음");
    const first = await learn();
    expect(first?.decision).toBe("block");
    expect(first?.reason).toContain("1번 돌렸어요(첫 물음, m:x)");
    expect(first?.reason).not.toContain("learn add");
    expect(await learn()).toBeNull();
    ran("둘째 물음");
    expect((await learn())?.reason).toContain("1번 돌렸어요(둘째 물음, m:x)");
  });

  it("끝낼 때 경로 규칙(paths): 고친 파일이 닿은 규칙을 읽지 않았으면 규칙마다 한 번 막는다. 이어 가는 끝(stop_hook_active)도 건너뛰지 않고, 고리는 leaked 줄이 막는다", async () => {
    const r = await repoOf(null, {}, { guards: false });
    const git = (...a: string[]) => spawnSync("git", a, { cwd: r.root, encoding: "utf8" });
    writeFileSync(join(r.root, ".gitignore"), "tmp/\n");
    const rule = (id: string, glob: string) => `---\npaths:\n  - "${glob}"\n---\n- **규칙** \`${id}\`\n`;
    mkdirSync(join(r.root, ".claude", "rules"), { recursive: true });
    writeFileSync(join(r.root, ".claude", "rules", "a.md"), rule("rule:demo.a", "src/a/**"));
    writeFileSync(join(r.root, ".claude", "rules", "b.md"), rule("rule:demo.b", "src/b/**"));
    git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
    const s = { NEURON_SESSION: "p1" };
    await r.run(["start"], { session_id: "p1", source: "startup" }, s);
    const paths = async (again: boolean) => { const o = await r.run(["paths"], { session_id: "p1", stop_hook_active: again }, s); return o.out ? (JSON.parse(o.out) as { decision: string; reason: string }) : null; };
    mkdirSync(join(r.root, "src", "a"), { recursive: true });
    writeFileSync(join(r.root, "src", "a", "x.ts"), "1");
    const first = await paths(false);
    expect([first?.decision, first?.reason.includes("rule:demo.a"), first?.reason.includes("rule:demo.b")]).toEqual(["block", true, false]);
    // 같은 까닭(rule:demo.a)으로는 두 번 막지 않는다: 이어 가는 끝이든 아니든
    expect(await paths(true)).toBeNull();
    expect(await paths(false)).toBeNull();
    // 남의 훅이 첫 끝을 막아 이어 가는 끝에서 새로 닿은 규칙은 막는다(예전엔 stop_hook_active라 건너뛰었다)
    mkdirSync(join(r.root, "src", "b"), { recursive: true });
    writeFileSync(join(r.root, "src", "b", "y.ts"), "2");
    const late = await paths(true);
    expect([late?.decision, late?.reason.includes("rule:demo.b"), late?.reason.includes("rule:demo.a")]).toEqual(["block", true, false]);
    expect(await paths(true)).toBeNull();
  });

  it("쌓기만 하는 훅도 가장 오래된 것이 묵었으면 보내고(턴 끝만 기다리지 않는다), 한 번 해 본 뒤 sendAgeSec 안에는 다시 해 보지 않는다", async () => {
    const ph = await fakeSink();
    const r = await repoOf(ph.host);
    const spool = join(r.tmp, "dna-metrics", "spool.jsonl");
    const old = (id: string, at: string) => JSON.stringify({ schema: METRIC_SCHEMA, id, at, repo: "o/r", source: "hook", agent: "claude", kind: "hook.ran", hook: "after-tool", verdict: "none", judges: ["tool"] }) + "\n";
    mkdirSync(dirname(spool), { recursive: true });
    // 9분 묵은 것은 아직 보내지 않는다
    writeFileSync(spool, old("00000000-0000-4000-8000-000000000001", new Date(Date.now() - 9 * 60_000).toISOString()));
    expect((await r.run(["tool"], { session_id: "s9" })).code).toBe(0);
    expect(ph.got.length).toBe(0);
    // 11분 묵었으면 턴 끝이 아니어도 보낸다
    writeFileSync(spool, old("00000000-0000-4000-8000-000000000002", new Date(Date.now() - 11 * 60_000).toISOString()));
    expect((await r.run(["tool"], { session_id: "s9" })).code).toBe(0);
    expect(ph.got.map((e) => e.properties.hook)).toEqual(["after-tool", "after-tool"]);
    expect(readFileSync(spool, "utf8")).toBe("");
    // 방금 해 봤으면 또 묵은 것이 있어도 다음 sendAgeSec까지 기다린다(못 보내는 동안 훅마다 기다리지 않게)
    writeFileSync(spool, old("00000000-0000-4000-8000-000000000003", new Date(Date.now() - 11 * 60_000).toISOString()));
    expect((await r.run(["tool"], { session_id: "s9" })).code).toBe(0);
    expect(ph.got.length).toBe(2);
    ph.close();
  });

  it("보내지 못하면 쌓아 두고, 훅은 무엇이 와도 세션을 막지 않는다", async () => {
    const r = await repoOf("http://127.0.0.1:9");
    expect((await r.run(["start"], { session_id: "s3", source: "resume" })).code).toBe(0);
    // 보내지 못한 세션 시작과, 그 훅 한 번(hook.ran, 쌓기만 한 것)
    expect(readFileSync(join(r.tmp, "dna-metrics", "spool.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l).kind)).toEqual(["session.started", "hook.ran"]);
    for (const mode of HOOK_MODES) expect((await r.run([mode], null)).code, mode).toBe(0);
    expect((await r.run(["nope"], null)).code).toBe(1);
  });

});

