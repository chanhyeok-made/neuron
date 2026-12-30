/**
 * pi 하네스 어댑터(@earendil-works/pi-coding-agent, 맞춘 판 PI_MATCHED_VERSION): pi에는 셸 훅이 없고 같은 프로세스에서 도는 TS/JS 확장만 있어서,
 * neuron은 확장 하나(본문은 기기 neuron 자리의 PI_EXTENSION_FILE, pi 설정 폴더의 extensions/dna.js는 그것을 가리키는 한 줄)를 두고
 * 그 확장이 pi 이벤트마다 기기 디스패처를 Claude 모양 입력으로 부른다. 그 뒤는 다른 하네스와 같다: 기기 디스패처 → 자리 입구 hooks pi <이벤트> → 이 자리의 pi 훅 표(PI_HOOKS_FILE).
 *
 * 하네스 계약의 때(MOMENTS)와 pi 이벤트(pi 1.5.2 docs/extensions.md, 2026-11-17 가짜 모델 서버로 확인):
 * - session-start: session_start(까닭 startup·new·resume·fork·reload). pi는 이 처리기를 기다린 뒤 첫 요청을 보낸다(2초 늦춘 처리기 뒤에 첫 요청이 갔다).
 *   덧붙일 글은 pi.sendMessage로 세션에 한 번 싣는다(첫 말 앞에 든다). 압축 뒤(session_compact)에는 Claude처럼 시작(compact)을 다시 돌려 싣는다.
 * - user-prompt: input(사람·rpc가 쓴 것만, 확장이 보낸 것은 건너뛴다). 막으면 handled로 모델에 보내지 않고 알린다. 덧붙일 글은 그 실행의 before_agent_start 메시지로.
 * - before-edit·before-tool: tool_call(write·edit·bash 등). 막으면 block. after-edit·after-tool: tool_result. 덧붙일 글은 도구 결과 끝에 붙인다.
 * - stop: agent_before_settle. 막으면 까닭을 메시지로 더하고 한 번 더 돌게(continue) 한다. 그 다음 끝내기는 stop_hook_active(again)로 부른다.
 * - instructions-loaded: pi에 없다(지시 파일은 시작 때 한 번 읽고 나중에 실리는 규칙 글이 없다). 그래서 loaded 사실을 주지 않고 그것을 바라는 지킴(agent loaded)은 pi에서 돌지 않는다.
 * - memory: pi에는 제 메모리 폴더가 없다. 그래서 memory 사실을 주지 않고 하네스 메모리를 원천으로 옮기는 지킴(session mirror)은 pi에서 돌지 않는다(session remember는 그대로 된다).
 *
 * 시스템 글은 건드리지 않는다: neuron이 싣는 글은 모두 대화 메시지(세션 시작 때 한 번, 말마다, 도구 결과)라 턴 사이에 시스템 앞머리가 바뀌지 않는다(캐시가 깨지지 않게).
 * 지시 글은 agents-md 어댑터가 세우는 AGENTS.override.md다: pi는 폴더마다 AGENTS.override.md·AGENTS.md·CLAUDE.md 가운데 처음 것 하나만 읽어서 두 번 실리지 않고, CLAUDE.local.md는 읽지 않는다.
 * 시작 훅 증거: 확장이 기기 디스패처를 바로 부르고 디스패처가 자리 입구의 끝 코드를 그대로 보므로 증거를 낸다(PI_HARNESS의 startProof).
 * 부탁: 조정 2026-11-17 대화 1a9b51fefeb44fc835d8, 싣는 길은 lattice와 대화 4b5b9d2d905eca6dcca4(PI_CODING_AGENT_DIR만 읽고 자리를 짐작하지 않는다)
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:code.contain-failure@1 principle:data.fail-loudly@1
 */
import { DISPATCH_TIMEOUT, embedFunctions, TAKE_NEW_ENV, factsOfClaudeShape, HARNESS_ENV, type HarnessRuntime, type HarnessScript, type HookShape, inputOfClaudeShape, outputOfClaudeShape, PLACE_DIR, readClaudeShapeOutput, readVersion, type ToolKind, type TurnLog } from "../../../frame";
import { AGENTS_OVERRIDE } from "./codex";
import { PRODUCT } from "../../../frame";

/** 맞춘 pi 판: 이벤트 이름·모양과 확장 자리는 이 판의 소스·문서와 실제 실행으로 맞췄다(2026-11-17) */
export const PI_MATCHED_VERSION = "1.5.2";
/** 세션 생성기가 pi 실행 파일 경로를 밝혀 넘기는 환경 변수(lattice가 DNA_BIN_ENVS에 둔다) */
export const PI_BIN_ENV = "NEURON_PI_BIN";
/** pi 설정 폴더(pi가 읽는 환경 변수): 자리(lattice)가 슬롯마다 준다. neuron은 이것만 읽고, 없으면 짐작하지 않고 올리지 않는다 */
export const PI_DIR_ENV = "PI_CODING_AGENT_DIR";
/** pi 설정 폴더 안의 neuron 확장 싣개(한 줄): pi는 extensions/의 .js·.ts만 찾는다(.mjs는 찾지 않는다, 1.5.2 loader) */
export const PI_LOADER_FILE = "extensions/dna.js";
/** 확장 본문(기기 neuron 자리 아래): install-hooks가 판마다 덮어쓴다 */
export const PI_EXTENSION_FILE = "pi-extension.mjs";
/** 이 자리의 pi 훅 표(Claude 모양 hooks, 세울 때 pi 어댑터가 만든다, 커밋하지 않는다): 자리 입구의 hooks pi가 이것만 읽는다 */
export const PI_HOOKS_FILE = `${PLACE_DIR}/pi-hooks.json`;
/** pi 확장이 기기 디스패처를 부르는 때(Claude 모양 이름). InstructionsLoaded는 pi에 없다 */
export const PI_EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"] as const;
/** pi가 훅 모양에 넘기는 것: 고치는 도구는 write·edit(입력 path), 셸은 bash(입력 command). loaded·memory는 주지 못한다(위 설명) */
export const PI_HOOKS: HookShape = { provides: ["edits", "shell", "prompt"], editTools: "write|edit", shellTools: "bash" };

/** pi 세션 시작 까닭 → 계약의 말(startup·resume·clear·compact·fork): 새 세션(/new)은 창을 비우니 clear, 다시 싣기(/reload)는 창을 잇니 resume. 모르는 까닭은 그대로 */
export function piSourceOf(reason: unknown): string {
  const r = typeof reason === "string" ? reason : "";
  return ({ startup: "startup", new: "clear", resume: "resume", fork: "fork", reload: "resume", compact: "compact" } as Record<string, string>)[r] ?? (r || "startup");
}

/** pi 도구 입력 → Claude 모양 tool_input(순수, 확장에 옮겨 싣는다): 고치는 도구(write·edit)의 path를 file_path로도 둔다(고칠 파일 읽기 editTargets가 본다). 원본은 바꾸지 않는다(pi는 입력을 고치면 실행이 바뀐다) */
export function piToolInputOf(toolName: unknown, input: unknown): Record<string, unknown> {
  const i = input && typeof input === "object" ? { ...(input as Record<string, unknown>) } : {};
  if ((toolName === "write" || toolName === "edit") && typeof i.path === "string" && i.path) i.file_path = i.path;
  return i;
}

/** pi 도구 이름 → 종류(하네스 계약 TOOL_KINDS). MCP 도구는 mcp__서버__도구로 온다 */
export function piToolKind(name: string): ToolKind {
  if (name.startsWith("mcp__")) return "mcp";
  if (/^(bash)$/.test(name)) return "bash";
  if (/^(edit|write)$/.test(name)) return "edit";
  if (/^(read)$/.test(name)) return "read";
  if (/^(grep|find|ls)$/.test(name)) return "search";
  return "other";
}

/**
 * pi 세션 파일(jsonl 줄들, docs/session-format.md 판 3) → 마지막 턴의 기록(하네스 계약 TurnLog). 턴은 마지막 사람 말(message role user)부터 끝까지다.
 * 모델 호출은 assistant 메시지마다(usage의 input은 캐시 아닌 입력, cacheRead·cacheWrite 따로), 도구는 그 안의 toolCall과 toolResult 메시지. 형식을 모르면 null
 */
export function piTurnLogOf(lines: readonly string[]): TurnLog | null {
  const rows: Record<string, unknown>[] = [];
  for (const l of lines) { if (!l.trim()) continue; try { const j = JSON.parse(l); if (j && typeof j === "object") rows.push(j); } catch { /* 반쯤 쓴 줄은 건너뛴다 */ } }
  const msg = (r: Record<string, unknown>) => (r.type === "message" && r.message && typeof r.message === "object" ? (r.message as Record<string, unknown>) : null);
  let start = -1;
  for (let i = rows.length - 1; i >= 0; i--) if (msg(rows[i]!)?.role === "user") { start = i; break; }
  if (start < 0) return null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0);
  const time = (r: Record<string, unknown>) => { const t = typeof r.timestamp === "string" ? Date.parse(r.timestamp) : NaN; return Number.isFinite(t) ? t : undefined; };
  const log: TurnLog = { calls: [], tools: [] };
  for (const r of rows.slice(0, start)) if (r.type === "model_change" && typeof r.modelId === "string") log.model = r.modelId;
  const toolAt: Record<string, { i: number; at?: number }> = {};
  let ready = time(rows[start]!);
  for (const r of rows.slice(start)) {
    const m = msg(r), at = time(r);
    if (!m) continue;
    if (m.role === "toolResult") {
      const k = toolAt[String(m.toolCallId ?? "")];
      if (k) {
        const t = log.tools[k.i]!;
        t.result = Array.isArray(m.content) ? m.content.map((x: { text?: unknown }) => (typeof x?.text === "string" ? x.text : "")).join("").length : typeof m.content === "string" ? m.content.length : 0;
        if (m.isError === true) t.error = true;
        if (typeof m.durationMs === "number" && m.durationMs >= 0) t.ms = Math.trunc(m.durationMs);
        else if (at !== undefined && k.at !== undefined && at >= k.at) t.ms = at - k.at;
      }
      if (at !== undefined) ready = at;
      continue;
    }
    if (m.role !== "assistant") { if (at !== undefined) ready = at; continue; }
    const u = (m.usage && typeof m.usage === "object" ? m.usage : {}) as Record<string, unknown>;
    if (typeof m.model === "string") log.model = m.model;
    const i = log.calls.length;
    log.calls.push({ id: String(r.id ?? "c" + i), ...(typeof m.model === "string" ? { model: m.model } : {}), input: n(u.input), output: n(u.output), cacheRead: n(u.cacheRead), cacheWrite: n(u.cacheWrite), ...(typeof m.stopReason === "string" ? { stop: m.stopReason } : {}), ...(at !== undefined && ready !== undefined && at >= ready ? { ms: at - ready } : {}) });
    for (const c of Array.isArray(m.content) ? (m.content as { type?: string; id?: string; name?: unknown }[]) : []) {
      if (c?.type !== "toolCall" || !c.id || toolAt[c.id]) continue;
      const name = String(c.name ?? "");
      toolAt[c.id] = { i: log.tools.length, ...(at !== undefined ? { at } : {}) };
      log.tools.push({ id: c.id, name, kind: piToolKind(name), call: i });
    }
  }
  return log;
}

/**
 * 싣개 한 줄(순수): install-hooks 때 풀린 본문의 절대 경로를 적는다(자리가 NEURON_HOME을 뿌리 안으로 주어도 그 자리를 가리킨다).
 * 끝 주석의 디스패처 표시(DISPATCH_MARK)는 selftest의 hoist 판정이 사용자 훅 자리에서 찾는 글이다: 없으면 단 싣개도 "디스패처가 없어요"로 빨강이었다(조정 대화 6480ba3499862d705631 차례 1의 18).
 * 입구 스크립트에 실려 가져온 이름을 쓰지 않고 글자로 적는다(deviceCommand와 같다): 같은 글인지는 시험(pi.test.ts)이 본다
 */
export function piLoaderOf(body: string): string {
  return `// neuron이 만든 pi 확장 싣개(손으로 고치지 않아요, install-hooks가 덮어써요): 본문은 기기 neuron 자리에 있어요\nexport { default } from ${JSON.stringify(body)};\n// # dna-hoist-dispatch\n`;
}

/** 확장 본문에서 바꿔 넣을 자리: install-hooks가 기기 디스패처와 node의 절대 경로로 바꾼다(pi가 bun으로 묶인 실행 파일이어도 디스패처는 node로 돈다) */
export const PI_DISPATCHER_SLOT = "__DNA_DISPATCHER__";
export const PI_NODE_SLOT = "__DNA_NODE__";

/**
 * pi 확장 본문(의존성 없이 도는 ESM, pi가 jiti로 싣는다). 이벤트마다 기기 디스패처를 Claude 모양 입력으로 부르고 답(Claude 모양 출력)을 pi의 길로 옮긴다.
 * 기다리는 훅은 끝까지 기다리고(디스패처 한도 DISPATCH_TIMEOUT초), 비동기 훅은 떼어 돌린다(Claude 사용자 설정이 때마다 두 줄을 다는 것과 같다).
 * 실패는 그 때 안에 가둔다: 디스패처를 못 부르면 막지 않고 그 때의 글로 알린다(조용히 지나가지 않는다)
 */
export function piExtensionScript(): string {
  return `// neuron이 만든 pi 확장(손으로 고치지 않아요, install-hooks가 판마다 덮어써요): pi 이벤트마다 neuron 기기 디스패처를 불러 지킴을 돌려요
import { spawn } from 'node:child_process';
const P = globalThis['process'], later = globalThis['setTimeout'];
${TAKE_NEW_ENV}
const DISPATCHER = ${PI_DISPATCHER_SLOT};
const NODE = ${PI_NODE_SLOT};
const TIMEOUT_MS = ${DISPATCH_TIMEOUT * 1000};
${embedFunctions([piSourceOf, piToolInputOf, readClaudeShapeOutput])}
// 부른 쪽 세션의 자리 변수(CLAUDE_PROJECT_DIR)는 넘기지 않는다: 디스패처는 그것이 있으면 그 자리를 본다. 자리는 훅 입력의 cwd로 찾는다
const ENV = (() => { const e = { ...P.env, ${JSON.stringify(HARNESS_ENV)}: "pi" }; delete e.CLAUDE_PROJECT_DIR; return e; })();
function call(event, input, bg) {
  return new Promise((done) => {
    const raw = JSON.stringify({ hook_event_name: event, ...input });
    let p, out = "", over = false;
    const end = (r) => { if (over) return; over = true; clearTimeout(timer); done(r); };
    const timer = later(() => { try { p?.kill(); } catch {} end({ fail: "시간 한도를 넘었어요" }); }, bg ? 1 : TIMEOUT_MS);
    try {
      p = spawn(NODE, [DISPATCHER, "pi", event, ...(bg ? ["async"] : [])], { env: ENV, stdio: ["pipe", bg ? "ignore" : "pipe", "ignore"], detached: bg });
    } catch (e) { return end({ fail: String(e?.code ?? e) }); }
    p.on("error", (e) => end({ fail: String(e?.code ?? e) }));
    p.stdin.on("error", () => {});
    p.stdin.end(raw);
    if (bg) { clearTimeout(timer); p.unref(); return end({}); }
    p.stdout.on("data", (d) => { out += d; });
    p.on("close", (code) => end(code === 0 ? readClaudeShapeOutput(out) : { fail: "끝 코드 " + code }));
  });
}
// 기다리는 것과 떼어 도는 것을 함께 부른다. 디스패처를 못 부르면 막지 않고 알리는 글로 바꾼다
async function both(event, input) {
  call(event, input, true);
  const r = await call(event, input, false);
  if (r.fail) return { context: "${PRODUCT} 훅을 부르지 못했어요(" + event + ": " + r.fail + "). 이 때의 지킴은 이번에 돌지 않았어요: node ${PLACE_DIR}/agent.mjs install-hooks로 다시 세우고, 그래도 안 되면 사람에게 알려요" };
  // 까닭 없는 막음도 막음이다(빈 글이라 지나가지 않게)
  if (r.block !== undefined && !r.block) return { ...r, block: "${PRODUCT} 훅이 막았어요(까닭을 적지 않았어요)" };
  return r;
}
const base = (ctx) => {
  const sm = ctx?.sessionManager;
  const id = (() => { try { return sm?.getSessionId?.(); } catch { return undefined; } })();
  const file = (() => { try { return sm?.getSessionFile?.(); } catch { return undefined; } })();
  return { ...(id ? { session_id: id } : {}), ...(file ? { transcript_path: file } : {}), cwd: ctx?.cwd || P.cwd() };
};
const note = (pi, text, deliverAs) => { try { pi.sendMessage({ customType: "neuron", content: text, display: false }, deliverAs ? { deliverAs } : undefined); } catch {} };
export default function (pi) {
  let prompt = null, again = false;
  const pre = new Map();
  const start = async (source, ctx) => { const r = await both("SessionStart", { ...base(ctx), source }); const t = r.context ?? r.block; if (t) note(pi, t); };
  pi.on("session_start", async (e, ctx) => { try { await start(piSourceOf(e?.reason), ctx); } catch {} });
  pi.on("session_compact", async (_e, ctx) => { try { await start("compact", ctx); } catch {} });
  pi.on("input", async (e, ctx) => {
    if (e?.source === "extension") return;
    try {
      again = false;
      const r = await both("UserPromptSubmit", { ...base(ctx), prompt: String(e?.text ?? "") });
      if (r.block) { try { ctx?.ui?.notify?.("neuron: " + r.block, "error"); } catch {} return { action: "handled" }; }
      if (r.context) { if (e?.streamingBehavior) note(pi, r.context, e.streamingBehavior === "followUp" ? "followUp" : "steer"); else prompt = r.context; }
    } catch {}
  });
  pi.on("before_agent_start", () => { if (!prompt) return; const content = prompt; prompt = null; return { message: { customType: "neuron", content, display: false } }; });
  pi.on("tool_call", async (e, ctx) => {
    try {
      const r = await both("PreToolUse", { ...base(ctx), tool_name: e?.toolName, tool_input: piToolInputOf(e?.toolName, e?.input) });
      if (r.block) return { block: true, reason: r.block };
      if (r.context && e?.toolCallId) pre.set(e.toolCallId, r.context);
    } catch {}
  });
  pi.on("tool_result", async (e, ctx) => {
    try {
      const add = [pre.get(e?.toolCallId)];
      pre.delete(e?.toolCallId);
      const r = await both("PostToolUse", { ...base(ctx), tool_name: e?.toolName, tool_input: piToolInputOf(e?.toolName, e?.input) });
      add.push(r.block, r.context);
      const text = add.filter(Boolean).join("\\n\\n");
      if (text) return { content: [...(Array.isArray(e?.content) ? e.content : []), { type: "text", text }], ...(e?.structuredContent !== undefined ? { structuredContent: e.structuredContent } : {}) };
    } catch {}
  });
  pi.on("agent_before_settle", async (e, ctx) => {
    try {
      const r = await both("Stop", { ...base(ctx), stop_hook_active: again });
      if (r.block && !e?.aborted) { again = true; return { entries: [...(Array.isArray(e?.entries) ? e.entries : []), { type: "custom_message", customType: "neuron", content: r.block, display: true }], continue: true }; }
      again = false;
    } catch {}
  });
}
`;
}

/** 입구 설정(C)에 더하는 것 */
export const PI_CONF = { pi: { hooksFile: PI_HOOKS_FILE, dirEnv: PI_DIR_ENV, loader: PI_LOADER_FILE, body: PI_EXTENSION_FILE, script: piExtensionScript(), dispatcherSlot: PI_DISPATCHER_SLOT, nodeSlot: PI_NODE_SLOT, binEnv: PI_BIN_ENV } };

export const PI_FUNCTIONS = [piToolKind, piTurnLogOf, piLoaderOf];

/** 입구 스크립트 조각: 올리기(hoistPi), 이 자리 훅 돌리기(runPi), 하네스 표의 한 줄(PI). 입구의 공통 이름을 쓴다 */
export const PI_RUNTIME = `
// pi: 설정 폴더(PI_CODING_AGENT_DIR, 자리가 준다)의 extensions/dna.js에 싣개 한 줄을, 기기 ${PRODUCT} 자리에 확장 본문을 둔다. 둘 다 판마다 덮어쓴다.
// 설정 폴더는 짐작하지 않는다(~/.pi/agent로 가지 않는다): 없으면 올리지 않고 까닭을 돌려준다(세션 설정이 pi를 정했으면 install-hooks가 분명히 멈춘다)
async function hoistPi(dispatcher) {
  if (!repoHooksOf(C.pi.hooksFile)) return { ok: false, why: "이 저장소에 pi 훅이 없어요(" + C.pi.hooksFile + ")" };
  const dir = env[C.pi.dirEnv];
  if (!dir) return { ok: false, why: "pi 설정 폴더(" + C.pi.dirEnv + ")를 받지 못했어요" };
  const body = deviceFile(C.pi.body), loader = join(dir, C.pi.loader);
  try {
    mkdirSync(dirname(body), { recursive: true });
    writeFileSync(body, C.pi.script.replace(C.pi.dispatcherSlot, JSON.stringify(dispatcher)).replace(C.pi.nodeSlot, JSON.stringify(execPath)));
    mkdirSync(dirname(loader), { recursive: true });
    writeFileSync(loader, piLoaderOf(body));
  } catch (e) { return { ok: false, why: "pi 확장을 두지 못했어요(" + (e?.code ?? e) + "): " + loader }; }
  say("pi 확장을 달았어요: " + loader + " → " + body + " → " + dispatcher);
  return { ok: true, sealed: [{ path: loader, what: "pi 확장 싣개" }, { path: body, what: "pi 확장 본문" }, { path: join(root, ${JSON.stringify(AGENTS_OVERRIDE)}), what: "pi 지시 글(준비가 세움, 세션 안에서 다시 쓰지 않음)" }] };
}
// 이 자리 훅 돌리기: 이 자리 pi 훅 표(.dna/pi-hooks.json, pi 어댑터가 세운다)에서 이 이벤트·도구에 맞는 훅을 이 자리에서 돌린다. 비동기 훅은 확장이 떼어 부른 쪽(bg)에서만.
// 표를 못 읽으면 끝까지 돌지 못한 한 줄로 센다(시작 훅 증거가 거저 나오지 않게, contracts/start-proof)
function runPi(event, bg) {
  const outs = [], table = {};
  let repo = {};
  try { repo = JSON.parse(read(at(C.pi.hooksFile)) ?? ""); } catch { outs.push({ code: 1, out: "", err: "", hook: "settings" }); }
  for (const [e, groups] of Object.entries(repo.hooks ?? {})) table[e] = (Array.isArray(groups) ? groups : []).flatMap((g) => (g.hooks ?? []).filter((h) => h.type === "command" && typeof h.command === "string").map((h) => ({ ...(g.matcher ? { matcher: g.matcher } : {}), command: hoistFree(h.command), ...(h.async ? { async: true } : {}), ...(h.timeout ? { timeout: h.timeout } : {}) })));
  const stdin = JSON.stringify(input), outer = hookOuterOf(env, globalThis['performance'].timeOrigin);
  for (const h of pickHooks(table, event, input)) {
    if (!!h.async !== bg) continue;
    // 제 한도와 바깥 기한 가운데 먼저 오는 것까지(hookRunOf). 바깥 기한이 다 됐으면 돌리지 않고 그렇다고 싣는다
    const run = hookRunOf(Number(h.timeout) || 60, outer, Clock.now());
    if (!run) { outs.push({ code: null, out: hookSkippedOutput(event, hookIdOf(h.command)), err: "", hook: hookIdOf(h.command) }); continue; }
    const r = spawnSync("sh", ["-c", h.command], { cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root, ${JSON.stringify(HARNESS_ENV)}: "pi", ...run.env }, input: stdin, encoding: "utf8", timeout: run.ms, maxBuffer: 1 << 24 });
    outs.push({ code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? ""), hook: hookIdOf(h.command) });
  }
  return outs;
}
// 하네스 표의 한 줄: 이 기기에 있나는 설정 폴더를 받았거나 pi 명령이 있을 때만
const PI = HARNESS_HOOKS["pi"] = { repoHooks: C.pi.hooksFile, bare: hoistFree, found: piFound, hoist: hoistPi, startEvent: "SessionStart", stopEvent: "Stop", run: runPi, turnLog: piTurnLogOf };
function piFound() {
  if (env[C.pi.dirEnv]) return true;
  try { execFileSync("sh", ["-c", "command -v " + (env[C.pi.binEnv] ? JSON.stringify(env[C.pi.binEnv]) : "pi")], { stdio: "ignore" }); return true; } catch { return false; }
}
`;
/** 입구 스크립트에 싣는 몫(HarnessScript): 깐 하네스 표가 고른다 */
/**
 * pi가 돌 때 쓰는 것(깐 하네스 표의 한 줄): 확장이 pi 이벤트를 틀의 훅 글 모양(Claude 모양)으로 바꿔 기기 디스패처를 부르니 그 번역을 쓴다.
 * 시작 훅 증거를 낸다(확장이 기기 디스패처를 바로 부르고 디스패처가 자리 입구의 끝 코드를 그대로 본다). 세션 id 환경 변수·클라우드 세션은 없다
 */
export const PI_HARNESS: HarnessRuntime = { id: "pi", factsOf: factsOfClaudeShape, outputOf: outputOfClaudeShape, startProof: true };
export const PI_SCRIPT: HarnessScript = { harness: PI_HARNESS, conf: PI_CONF, functions: PI_FUNCTIONS, runtime: PI_RUNTIME };

/** 스스로 시험에 띄우고 읽는 법(contracts/selftest HarnessProbe): 훅 자리는 설정 폴더의 싣개 */
export const PI_PROBE = {
  id: "pi",
  bin: "pi",
  binEnv: PI_BIN_ENV,
  launch: (prompt: string) => ["--no-approve", "-p", prompt],
  instructionFiles: ["AGENTS.md", AGENTS_OVERRIDE, "CLAUDE.md"],
  userHooks: (env: Readonly<Record<string, string | undefined>>, home: string) => [`${env[PI_DIR_ENV] || `${home}/.pi/agent`}/${PI_LOADER_FILE}`],
  placeEnv: PI_DIR_ENV,
  hookInput: inputOfClaudeShape,
  hookOutput: readClaudeShapeOutput,
  requires: [
    { id: "version", title: "판", args: ["--version"], read: readVersion },
    // pi는 계정 하나가 아니라 공급자마다 자격(auth.json·환경 변수 열쇠)을 둔다: 쓸 수 있는 모델이 하나라도 있으면 로그인 된 것으로 본다(--offline: 모델 목록을 받으러 나가지 않는다).
    // 이 칸이 없을 때는 로그인 없는 pi도 판만 보고 초록이었다(조정 대화 6480ba3499862d705631 차례 25의 78)
    { id: "login", title: "로그인", args: ["--offline", "--list-models"], read: readPiLogin },
  ],
} as const;

/** pi 로그인 읽기(순수): `pi --list-models`는 쓸 수 있는 모델을 공급자 칸이 앞에 오는 표로 내고, 없으면 "No models available". 모양이 다르면 빨강(짐작하지 않는다) */
export function readPiLogin(code: number | null, out: string): { ok: boolean; seen: string } {
  const lines = out.split("\n").map((l) => l.trim()).filter(Boolean);
  if (code === 0 && /^provider\s+model\b/.test(lines[0] ?? "") && lines.length > 1) {
    const providers = [...new Set(lines.slice(1).map((l) => l.split(/\s+/)[0]!))];
    return { ok: true, seen: `됨(${providers.join("·")})` };
  }
  if (/No models available/.test(out)) return { ok: false, seen: "안 됨: 이 설정 폴더에서 pi auth login <공급자>를 한 번 하거나, 공급자 열쇠를 환경 변수로 줘요" };
  return { ok: false, seen: `로그인 상태를 못 읽었어요(끝 코드 ${code})` };
}
