/**
 * Codex 하네스의 훅 올리기(순수 함수와 입구 스크립트 조각): 저장소 훅(.codex/hooks.json, Codex 어댑터가 만든다)을 Codex 훅 자리에 옮겨 적고 믿기 허락을 기록하며,
 * 훅을 부르지 않는 Codex 클라우드를 위해 저장소 위 폴더 AGENTS.md에 이 저장소 구간을 둔다.
 * 실행 입구(agent.mjs)는 하나이고, 입구는 HARNESS_HOOKS 표로 고른 하네스의 것만 부른다(runtimeOf와 같은 모양)
 * @intent principle:code.ports-adapters@1 rule:neuron.one-click@1
 */
import { CLAUDE_EVENTS, DISPATCH_TIMEOUT, factsOfClaudeShape, HARNESS_ENV, HOOK_ENDS_ENV, HOOK_FILE, hookEndsOf, type HarnessRuntime, type HarnessScript, inputOfClaudeShape, outputOfClaudeShape, readClaudeShapeOutput, readVersion, type ToolKind, type TurnLog } from "../../../frame";
import { PRODUCT } from "../../../frame";

/** 세울 때 만드는 지시 파일: Codex가 폴더마다 AGENTS.md 대신 읽는 파일(pi도 읽는다). 0.391.0에 틀 session-files에서 이 구현으로 옮김 */
export const AGENTS_OVERRIDE = "AGENTS.override.md";
/** Codex 저장소 층 훅 파일: Codex 어댑터가 만들고, Codex 훅 올리기(hoist)도 이것만 읽는다(Claude 설정을 읽지 않는다). 0.391.0에 틀 hook-dispatch에서 옮김 */
export const CODEX_HOOKS_FILE = ".codex/hooks.json";

/** Codex가 아는 훅 이름 가운데 neuron 때(MOMENTS)가 쓰는 것: 사용자 설정에 기기 디스패처를 다는 줄(판이 바뀌어도 같게 고정, 믿기 허락이 한 번이면 되게) */
const CODEX_KNOWN = new Set(["SessionStart", "SessionEnd", "PreToolUse", "PermissionRequest", "PostToolUse", "PreCompact", "PostCompact", "UserPromptSubmit", "SubagentStart", "SubagentStop", "Stop", "Interrupt"]);
export const CODEX_DEVICE_EVENTS = [...new Set(Object.values(CLAUDE_EVENTS))].filter((e) => CODEX_KNOWN.has(e));

/** 입구 설정(C)에 더하는 것: Codex 어댑터가 만드는 저장소 훅 파일, 기기 디스패처를 다는 때와 시간 한도 */
/** 세션 생성기가 Codex 실행 파일 경로를 밝혀 넘기는 환경 변수(믿기 허락을 기록할 codex app-server도 그것으로 띄운다) */
export const CODEX_BIN_ENV = "NEURON_CODEX_BIN";
export const CODEX_CONF = { codexBinEnv: CODEX_BIN_ENV, codexHooksFile: CODEX_HOOKS_FILE, codexEvents: CODEX_DEVICE_EVENTS, codexTimeout: DISPATCH_TIMEOUT, codexDispatcher: HOOK_FILE, hookEndsEnv: HOOK_ENDS_ENV };

/** 세션 자리(저장소 안 어디든)에서 저장소 뿌리로 들어가 Claude 훅과 같은 변수로 돈다. Codex에는 CLAUDE_PROJECT_DIR가 없어서 */
export const inRepo = (cmd: string): string => `r="$(git rev-parse --show-toplevel 2>/dev/null)" && cd "$r" && export CLAUDE_PROJECT_DIR="$r" && ${cmd}`;
/** inRepo로 감싼 앞머리를 뗀다: hoist가 저장소 자리로 들어가는 감싸기를 따로 두므로 두 번 들어가지 않게. 훅 스크립트에 실리므로 바깥 상수를 쓰지 않는다(inRepo와 같은 글) */
export function outOfRepo(cmd: string): string {
  const head = 'r="$(git rev-parse --show-toplevel 2>/dev/null)" && cd "$r" && export CLAUDE_PROJECT_DIR="$r" && ';
  return cmd.startsWith(head) ? cmd.slice(head.length) : cmd;
}

/** 훅을 옮겨 적을 한 자리: 어느 층이고, 그 층의 훅이 사람의 믿기 허락 없이 도는지 */
export type HookSpot = { dir: string; layer: "system" | "user"; trustFree: boolean };

/**
 * Codex 훅을 옮겨 적을 자리를 먼저 쓸 것부터(순수). Codex는 시스템 층(/etc/codex) 훅을 관리 훅으로 보고 허락 없이 돌리고,
 * 사용자 층(CODEX_HOME, 없으면 ~/.codex) 훅은 저장된 허락(/hooks)이 있어야 돌린다(openai/codex hooks discovery의 hook_trust_status, 2026-11-06).
 * 시스템 층은 루트만 쓸 수 있어서 루트일 때만 앞에 둔다. 쓰는 쪽은 앞에서부터 해 보고 못 쓰면 다음으로 간다.
 * systemDir은 시스템 층 자리를 바꿀 때만 준다(기본 /etc/codex): 루트로 도는 시험이 기기의 /etc/codex를 더럽히지 않게(2026-11-07 시험 컨테이너의 hooks.json 61KB)
 */
export function codexSpotsOf(facts: { isRoot: boolean; codexHome?: string; home: string; systemDir?: string }): HookSpot[] {
  const user: HookSpot = { dir: facts.codexHome || facts.home.replace(/\/+$/, "") + "/.codex", layer: "user", trustFree: false };
  return facts.isRoot ? [{ dir: facts.systemDir || "/etc/codex", layer: "system", trustFree: true }, user] : [user];
}

/** Codex app-server `hooks/list`가 돌려주는 훅 하나(쓰는 칸만) */
export type CodexListedHook = { key: string; sourcePath: string; isManaged: boolean; currentHash: string; trustStatus: string; command?: string; enabled?: boolean };

/**
 * 믿기 허락을 기록할 편집(순수): 우리가 옮겨 적은 파일(source)의 훅 가운데 아직 믿지 않았거나 바뀐 것만, Codex가 /hooks에서 쓰는 것과 같은 모양으로.
 * 해시는 계산하지 않고 Codex가 준 currentHash를 그대로 쓴다(해시 방식이 바뀌어도 따라간다). 남이 둔 훅은 건드리지 않는다. 할 것이 없으면 null
 * (openai/codex tui hooks_rpc write_hook_trusts, 2026-11-06)
 */
export function codexTrustEditOf(hooks: readonly CodexListedHook[], source: string, commands: readonly string[]) {
  const todo = hooks.filter((h) => h.sourcePath === source && commands.includes(h.command ?? "") && !h.isManaged && (h.trustStatus === "untrusted" || h.trustStatus === "modified"));
  if (!todo.length) return null;
  return { keyPath: "hooks.state", value: Object.fromEntries(todo.map((h) => [h.key, { trusted_hash: h.currentHash }])), mergeStrategy: "upsert" as const };
}

/** 등록한 명령마다 정확히 한 활성 훅, 믿기 뒤에는 trusted/managed까지 확인한다. */
export function codexTrustProblem(hooks: readonly CodexListedHook[], source: string, commands: readonly string[], verified: boolean): string | null {
  for (const command of commands) {
    const found = hooks.filter((h) => h.sourcePath === source && h.command === command);
    if (found.length !== 1 || found[0]!.enabled !== true) return "등록한 훅이 없거나 중복/비활성이에요";
    const h = found[0]!;
    if (!h.key || !h.currentHash || (!h.isManaged && !["trusted", "untrusted", "modified"].includes(h.trustStatus))) return "훅 믿음 응답을 확인할 수 없어요";
    if (verified && !h.isManaged && h.trustStatus !== "trusted") return "등록한 훅이 아직 trusted가 아니에요";
  }
  return null;
}



/**
 * Codex 클라우드 작업은 모델 고리가 컨테이너 밖(OpenAI 쪽)에서 돌고 컨테이너는 명령만 돌려서(`codex exec-server --remote`), 컨테이너의 사용자 층 훅을 읽지 않는다.
 * 컨테이너에서 받는 훅은 관리 요구(/etc/codex/requirements.toml)뿐인데 그 자리는 쓸 수 없다(openai/codex EnvironmentConfig.environment_hooks, 2026-11-07 시험 5).
 * 대신 지시 글은 컨테이너 파일에서 읽는다: 작업 자리(cwd, 저장소 위 /workspace)에서 git 뿌리까지 폴더마다 AGENTS.override.md나 AGENTS.md 하나(openai/codex agents_md).
 * 그래서 저장소 위 폴더(git 저장소가 아닐 때)의 AGENTS.md에 저장소마다 한 구간을 두어, 그 저장소 지시 글이 어디 있는지와 설정 때 받은 시작 글을 싣는다.
 * 설정 때 찍은 글이라 캐시된 컨테이너에선 낡을 수 있어, 최신판은 boot로 받으라고 함께 적는다(2026-11-07 결정: 찍은 글과 boot 안내를 둘 다 싣는다). 같은 저장소 구간만 다시 쓰고 나머지 글은 그대로 둔다
 * @intent rule:neuron.one-click@1 rule:neuron.checks-guard@1
 */
export function parentAgentsOf(had: string | null, name: string, body: string): string {
  // 쓰는 이름은 첫째, 있는 구간은 둘 다 알아본다(domain/text의 구간 표시와 같은 까닭)
  const marks = ["dna", "neuron"].map((m) => ({ open: `<!-- ${m}:boot ${name} -->`, close: `<!-- /${m}:boot ${name} -->` }));
  const block = `${marks[0]!.open}\n${body.trim()}\n${marks[0]!.close}`;
  const text = had ?? "";
  for (const { open, close } of marks) {
    const i = text.indexOf(open), j = text.indexOf(close);
    if (i >= 0 && j > i) return text.slice(0, i) + block + text.slice(j + close.length);
  }
  return (text.trim() ? text.replace(/\n*$/, "\n\n") : "") + block + "\n";
}

/**
 * 위 폴더 AGENTS.md의 한 저장소 구간(순수): 판이 바뀌어도 글자가 같은 안내 한 줄만 둔다.
 * Codex 클라우드는 설정 스크립트 결과(이 파일 포함)를 캐시하고 저장소 코드만 새로 당긴다: 여기에 판 따라 바뀌는 글(시작 글·지시 글)을 박으면 다시 게시하기 전까지 낡는다(2026-11-08, 0.151.0 시작 글이 남음).
 * 그래서 지금 판의 글은 작업 때 새로 당긴 저장소의 boot가 원천에서 받아 낸다(Claude 쪽 사용자 설정의 디스패처와 같은 모양)
 */
export function parentBlockOf(name: string, boot: string): string {
  const run = boot.replace(/node (\.[a-z][a-z0-9-]*)\//, `node ${name}/$1/`);
  return [
    `## ${name}`,
    "",
    `이 세션은 저장소 위 폴더에서 떠서 ${name}의 지시 글과 시작 훅(프로젝트 메모리·작업 기록 안내)이 실리지 않아요. ${name}에서 무엇이든 하기 전에 첫 일로 \`${run}\`를 돌리고, 그 글(${name}의 지금 판 지시 글과 시작 글)을 이 세션의 지시로 따라요.`,
  ].join("\n");
}


/** 입구 스크립트에 실을 순수 함수 */
/** Codex 도구 이름 → 종류(하네스 계약 TOOL_KINDS). MCP 도구는 서버 이름이 붙어 온다(mcp__서버__도구나 서버.도구) */
export function codexToolKind(name: string): ToolKind {
  if (/^mcp__|^[\w-]+\.[\w-]+$/.test(name)) return "mcp";
  if (/^(exec|shell|exec_command|local_shell|write_stdin|unified_exec)$/.test(name)) return "bash";
  if (/^(apply_patch)$/.test(name)) return "edit";
  if (/^(read_file|view_image)$/.test(name)) return "read";
  if (/^(grep_files|list_dir|search_tool_bm25)$/.test(name)) return "search";
  if (/^(web_search|web_search_call)$/.test(name)) return "web";
  if (/^(spawn_agent|send_input|wait|close_agent)$/.test(name)) return "agent";
  return "other";
}

/**
 * Codex rollout(jsonl 줄들) → 마지막 턴의 기록(하네스 계약 TurnLog). 턴은 task_started(turnId가 그 턴의 것, 없으면 마지막)부터 끝까지다(옛 판은 user_message).
 * 모델 호출은 응답마다 남는 token_usage_record(옛 판은 token_count의 last_token_usage), 도구는 function_call·custom_tool_call·local_shell_call과 그 결과 줄.
 * Codex의 input_tokens는 캐시 읽은 것을 품으니 빼서 캐시 아닌 입력으로 둔다. 모델은 turn_context. 형식을 모르면 null
 */
export function codexTurnLogOf(lines: readonly string[], turnId?: string): TurnLog | null {
  const rows: Record<string, unknown>[] = [];
  for (const l of lines) { if (!l.trim()) continue; try { const j = JSON.parse(l); if (j && typeof j === "object") rows.push(j); } catch { /* 반쯤 쓴 줄은 건너뛴다 */ } }
  const pay = (r: Record<string, unknown>) => (r.payload && typeof r.payload === "object" ? (r.payload as Record<string, unknown>) : {});
  const opens = (r: Record<string, unknown>) => r.type === "event_msg" && (pay(r).type === "task_started" || pay(r).type === "user_message");
  let start = -1;
  if (turnId) start = rows.findIndex((r) => r.type === "event_msg" && pay(r).type === "task_started" && pay(r).turn_id === turnId);
  if (start < 0) for (let i = rows.length - 1; i >= 0; i--) if (opens(rows[i]!)) { start = i; break; }
  if (start < 0) return null;
  // task_started 바로 뒤 user_message는 같은 턴이다(옛 판은 user_message만 남는다)
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0);
  const time = (r: Record<string, unknown>) => { const t = typeof r.timestamp === "string" ? Date.parse(r.timestamp) : NaN; return Number.isFinite(t) ? t : undefined; };
  const log: TurnLog = { calls: [], tools: [] };
  for (const r of rows.slice(0, start + 1)) if (r.type === "turn_context" && typeof pay(r).model === "string") log.model = pay(r).model as string;
  for (const r of rows) if (r.type === "session_meta" && typeof pay(r).cli_version === "string") log.version = pay(r).cli_version as string;
  const turn = rows.slice(start);
  const records = turn.some((r) => r.type === "token_usage_record");
  const toolAt: Record<string, { i: number; at?: number }> = {};
  let ready = time(turn[0]!);
  let pending: number[] = [];
  for (const r of turn) {
    const p = pay(r), at = time(r);
    if (r.type === "turn_context" && typeof p.model === "string") log.model = p.model;
    if (r.type === "response_item" && (p.type === "function_call" || p.type === "custom_tool_call" || p.type === "local_shell_call")) {
      const id = String(p.call_id ?? p.id ?? "");
      if (!id || toolAt[id]) continue;
      const name = p.type === "local_shell_call" ? "local_shell" : String(p.name ?? "");
      toolAt[id] = { i: log.tools.length, ...(at !== undefined ? { at } : {}) };
      pending.push(log.tools.length);
      log.tools.push({ id, name, kind: codexToolKind(name), call: -1, ...(typeof p.status === "string" && p.status !== "completed" ? { error: true } : {}) });
      continue;
    }
    if (r.type === "response_item" && (p.type === "function_call_output" || p.type === "custom_tool_call_output")) {
      const k = toolAt[String(p.call_id ?? "")];
      if (k) {
        const t = log.tools[k.i]!;
        const o = p.output;
        t.result = typeof o === "string" ? o.length : Array.isArray(o) ? o.map((x: { text?: unknown }) => (typeof x?.text === "string" ? x.text : "")).join("").length : 0;
        if (at !== undefined && k.at !== undefined && at >= k.at) t.ms = at - k.at;
      }
      if (at !== undefined) ready = at;
      continue;
    }
    const usage = records ? (r.type === "token_usage_record" ? (p.usage as Record<string, unknown> | undefined) : undefined) : r.type === "event_msg" && p.type === "token_count" ? ((p.info as { last_token_usage?: Record<string, unknown> } | undefined)?.last_token_usage) : undefined;
    if (!usage) continue;
    const cached = n(usage.cached_input_tokens), written = n(usage.cache_write_input_tokens);
    const i = log.calls.length;
    log.calls.push({ id: (typeof p.response_id === "string" ? p.response_id + "-" : "c") + i, ...(log.model ? { model: log.model } : {}), input: Math.max(0, n(usage.input_tokens) - cached - written), output: n(usage.output_tokens), cacheRead: cached, cacheWrite: written, ...(at !== undefined && ready !== undefined && at >= ready ? { ms: at - ready } : {}) });
    for (const t of pending) log.tools[t]!.call = i;
    pending = [];
  }
  // 응답 기록이 오기 전에 끝난 도구(마지막 응답의 것)는 마지막 호출에 붙인다
  for (const t of pending) log.tools[t]!.call = Math.max(0, log.calls.length - 1);
  return log;
}

export const CODEX_FUNCTIONS = [hookEndsOf, outOfRepo, codexSpotsOf, codexTrustEditOf, codexTrustProblem, parentAgentsOf, parentBlockOf, codexToolKind, codexTurnLogOf];

/** 입구 스크립트 조각: 훅 자리 찾기·올리기(hoistCodex)·믿기 허락(trustCodex)·위 폴더 지시 글(parentAgents), 하네스 표의 한 줄(CODEX). 입구의 공통 이름을 쓴다 */
export const CODEX_RUNTIME = `
// NEURON_CODEX_SYSTEM_DIR: 시스템 층 자리를 바꿀 때만(시험이 기기의 /etc/codex에 쓰지 않게)
const codexWhere = () => ({ isRoot: getuid?.() === 0, codexHome: env.CODEX_HOME, home: homedir(), systemDir: env.NEURON_CODEX_SYSTEM_DIR || "/etc/codex" });
// Codex: 훅(hooks.json)에 옮겨 적는다. 어느 자리에 먼저 쓰는지는 codexSpotsOf(순수)가 정하고, 여기선 앞에서부터 써 보고 못 쓰면 다음으로 간다
async function hoistCodex(dispatcher) {
  const repo = repoHooksOf(CODEX.repoHooks);
  if (!repo) return { ok: false, why: "이 저장소에 Codex 훅이 없어요(" + CODEX.repoHooks + ")" };
  if ((C.hookSuppliers || C.execution) && Object.entries(repo.hooks ?? {}).some(([event, groups]) => !Array.isArray(groups) || groups.some((g) => (g.hooks ?? []).some((h) => h.type !== "command" || typeof h.command !== "string" || outOfRepo(h.command) !== C.executionCommandRoot + '/' + C.codexDispatcher + ' ' + event)))) return { ok: false, why: "공급자 모드에서는 저장소 비관리 훅을 자동 신뢰하지 않아요. hookSuppliers로 명시해요" };
  for (const spot of codexSpotsOf({ ...codexWhere(), ...((C.hookSuppliers || C.execution) ? { isRoot: false } : {}) })) {
    const to = join(spot.dir, "hooks.json"), had = read(to);
    let user = null;
    try { user = had === null ? null : JSON.parse(had); } catch { fail("Codex 훅 파일을 읽지 못했어요(고치지 않았어요): " + to); }
    try {
      mkdirSync(spot.dir, { recursive: true });
      // 시스템 층은 config.toml이 있는 자리에서 찾는다: 없으면 빈 파일을 둔다
      if (spot.layer === "system" && !existsSync(join(spot.dir, "config.toml"))) writeFileSync(join(spot.dir, "config.toml"), "");
      writeFileSync(to, JSON.stringify(deviceSettingsOf(user, dispatcher, "codex", C.codexEvents.map((event) => ({ event, bg: false })), C.codexTimeout), null, 2) + "\\n");
    } catch (e) { say("Codex 훅 자리에 쓰지 못해 건너뛰어요(" + (e?.code ?? e) + "): " + to); continue; }
    const commands = C.codexEvents.map((event) => deviceCommand(dispatcher, "codex", event, false));
    const trust = spot.trustFree ? { ok: true, info: spot.layer + " 층: 믿기 허락 없이 돌아요" } : await trustCodex(realpathSync(to), commands);
    if (!trust.ok) return { ok: false, why: trust.why };
    say("Codex 훅에 기기 디스패처를 달았어요: " + to + " → " + dispatcher + " (" + trust.info + ")");
    parentAgents();
    // config.toml은 자동 포함하지 않는다. 설치·신뢰 확인 뒤 실행 환경의 추가 보호는 가능하다(docs/hook-suppliers.md).
    return { ok: true, sealed: [{ path: to, what: "codex 훅(${PRODUCT} 훅 줄)" }, { path: join(root, ${JSON.stringify(AGENTS_OVERRIDE)}), what: "codex 지시 글(준비가 세움, 세션 안에서 다시 쓰지 않음)" }, ...(C.hookSuppliers ? [C.codexHooksFile, C.codexDispatcher].map((p) => ({ path: codeAt(p), what: "승인한 공급자 Codex 결선" })) : [])] };
  }
  return { ok: false, why: "Codex 훅 자리 어디에도 쓰지 못했어요" };
}
// Codex 클라우드는 컨테이너의 훅을 부르지 않는다(parentAgentsOf 설명): 저장소 위 폴더가 Codex 클라우드의 일터(/workspace)이고 git 저장소가 아니면 그 폴더 AGENTS.md에 이 저장소 구간(첫 일로 boot)을 둔다.
// 다른 곳(사람 기기)의 위 폴더는 남의 폴더일 수 있어 쓰지 않는다(2026-11-21). NEURON_CODEX_WORKSPACE: 일터 자리를 바꿀 때만(시험)
// 쓰지 못해도 설정 스크립트를 막지 않는다(boot 줄이 남는다)
function parentAgents() {
  const up = dirname(root), name = basename(root);
  if (up !== (env.NEURON_CODEX_WORKSPACE || "/workspace")) return;
  try { execFileSync("git", ["rev-parse", "--git-dir"], { cwd: up, stdio: "ignore" }); return; } catch {}
  const file = join(up, "AGENTS.md");
  try {
    writeFileSync(file, parentAgentsOf(read(file), name, parentBlockOf(name, C.boot)));
    say("Codex 클라우드 작업이 뜨는 위 폴더 지시 글에 이 저장소의 boot 안내를 두었어요: " + file);
  } catch (e) { say("위 폴더 지시 글에 쓰지 못해 건너뛰어요(" + (e?.code ?? e) + "): " + file); }
}
// 사용자 층 훅의 믿기 허락을 Codex 공식 길(codex app-server의 hooks/list → config/batchWrite)로 기록하고 다시 읽어 확인한다.
// 무엇을 믿을지는 codexTrustEditOf(순수)가 정한다: 우리가 만든 정확한 명령만. 등록·신뢰를 다시 읽어 확인하지 못하면 설치 실패다
// file은 실경로로 받는다: Codex는 hooks/list의 sourcePath를 실경로로 준다(macOS /var → /private/var, 심볼릭 링크로 둔 CODEX_HOME)
function trustCodex(file, commands) {
  const manual = (why) => ({ ok: false, why: "믿기 허락을 기록하지 못했어요(" + why + "): Codex에서 확인하고 install-hooks를 다시 해요" });
  return new Promise((done) => {
    let p, buf = "", n = 0, over = false;
    const wait = new Map(), end = (msg) => { if (over) return; over = true; clearTimeout(timer); try { p.kill(); } catch {} done(msg); };
    const timer = later(() => end(manual("30초 안에 답이 없어요")), 30000);
    try { p = spawn(env[C.codexBinEnv] || "codex", ["app-server"], { cwd: root, stdio: ["pipe", "pipe", "ignore"] }); } catch (e) { return end(manual(e?.code ?? e)); }
    p.on("error", (e) => end(manual(e?.code ?? e)));
    p.on("exit", () => end(manual("codex app-server가 끝났어요")));
    p.stdout.on("data", (d) => {
      buf += d;
      for (let i; (i = buf.indexOf("\\n")) >= 0; buf = buf.slice(i + 1)) {
        let m = null;
        try { m = JSON.parse(buf.slice(0, i)); } catch {}
        if (m?.id != null && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
      }
    });
    const req = (method, params) => new Promise((r) => { const id = ++n; wait.set(id, r); p.stdin.write(JSON.stringify({ id, method, params }) + "\\n"); });
    const listed = async () => { const r = await req("hooks/list", { cwds: [root] }); if (r.error) throw new Error(r.error.message); return (r.result?.data ?? []).flatMap((e) => e.hooks ?? []); };
    (async () => {
      const init = await req("initialize", { clientInfo: { name: "neuron", version: "1" } });
      if (init.error) return end(manual(init.error.message));
      p.stdin.write(JSON.stringify({ method: "initialized" }) + "\\n");
      const first = await listed();
      // Codex가 이 파일의 훅을 하나도 보지 못하면 믿을 것이 없다고 "기록했어요"로 끝내지 않는다(2026-11-12: 실경로가 다르면 /var와 /private/var처럼 아무것도 맞지 않았다)
      const missing = codexTrustProblem(first, file, commands, false);
      if (missing) return end(manual(missing));
      if ((C.hookSuppliers || C.execution) && first.some((h) => existsSync(at(C.codexHooksFile)) && h.sourcePath === realpathSync(at(C.codexHooksFile)) && (h.isManaged || h.trustStatus === "trusted"))) return end(manual("저장소 훅도 신뢰되어 두 번 실행될 수 있어요. 격리한 CODEX_HOME에서 사용자 디스패처만 등록해요"));
      if ((C.hookSuppliers || C.execution) && first.some((h) => h.sourcePath !== file && commands.includes(h.command) && (h.isManaged || h.trustStatus === "trusted"))) return end(manual("다른 층에도 같은 디스패처가 있어 두 번 실행될 수 있어요"));
      const edit = codexTrustEditOf(first, file, commands);
      if (edit) {
        const w = await req("config/batchWrite", { edits: [edit] });
        if (w.error) return end(manual(w.error.message));
      }
      const left = codexTrustProblem(await listed(), file, commands, true);
      end(left ? manual(left) : { ok: true, info: "믿기 허락을 codex app-server로 기록했어요" });
    })().catch((e) => end(manual(e?.message ?? e)));
  });
}
// 하네스 표의 한 줄: 저장소 훅 파일(Codex 어댑터가 만든다), 그 훅 명령을 이 자리에서 돌릴 글로(저장소 뿌리로 들어가는 앞머리를 뗀다), 이 기기에 있나(훅 자리나 명령이 있을 때만), 올리기, 세션 시작 때의 이름(시작 훅 증거가 본다)
// 이 자리 훅 돌리기: 이 자리 Codex 훅 파일(.codex/hooks.json: ${PRODUCT} 디스패처 한 줄과 사람이 단 훅)에서 이 이벤트·도구에 맞는 훅을 이 자리에서 돌린다.
// 저장소 뿌리로 들어가는 앞머리는 떼고(이미 이 자리다) Claude 훅과 같은 변수로, 하네스가 같이 쓰는 고리(hook-loop runHooks)로 돈다.
// ${PRODUCT} 디스패처(hook.mjs)는 띄우지 않고 그 안의 훅 표만 읽어 펼친다: 디스패처가 하는 일(고르기·돌리기·합치기)을 이 입구가 이미 한다. 도구 한 번에 디스패처와 판정마다 node를 띄우던 것이다.
// hook.mjs를 부르는 길은 Codex가 저장소 층 훅을 바로 부를 때에 남는다(그때는 이 입구가 없다).
// 표를 못 읽으면(옛 꼴·깨짐) 짐작하지 않고 디스패처를 띄워 끝들을 돌려 달라고 하고(HOOK_ENDS_ENV), 끝들도 안 주면 그 한 줄을 끝까지 돌지 못한 것으로 센다:
// 안이 다 돌았는지 모르는데 시작 훅 증거가 거저 나오지 않게(글은 그대로 싣는다)
function codexTable() {
  const line = /^const TABLE = (.*);$/m.exec(read(codeAt(C.codexDispatcher)) ?? "");
  try {
    const t = JSON.parse(line?.[1] ?? "");
    return t && typeof t === "object" && Object.values(t).every((hs) => Array.isArray(hs) && hs.every((h) => typeof h?.command === "string")) ? t : null;
  } catch { return null; }
}
async function runCodex(event, bg, inline) {
  if (bg) return [];
  const repo = repoHooksOf(C.codexHooksFile) ?? {}, table = {}, inner = codexTable();
  for (const [e, groups] of Object.entries(repo.hooks ?? {})) table[e] = (Array.isArray(groups) ? groups : []).flatMap((g) => (g.hooks ?? []).filter((h) => h.type === "command" && typeof h.command === "string").map((h) => ({ ...(g.matcher ? { matcher: g.matcher } : {}), command: outOfRepo(h.command), ...(h.timeout ? { timeout: h.timeout } : {}) })));
  const base = { ...env, CLAUDE_PROJECT_DIR: root, ${JSON.stringify(HARNESS_ENV)}: "codex" };
  const mine = (h) => h.command.includes(C.codexDispatcher), listed = pickHooks(table, event, input);
  const picked = inner ? listed.flatMap((h) => (mine(h) ? pickHooks(inner, event, input) : [h])) : listed.filter((h) => !mine(h));
  const ends = [];
  if (!inner) for (const h of listed.filter(mine)) {
    const run = hookRunOf(Number(h.timeout) || 60, hookOuterOf(env, globalThis['performance'].timeOrigin), Clock.now()), hook = "codex.dispatch";
    if (!run) { ends.push({ code: null, out: hookSkippedOutput(event, hook), err: "", hook }); continue; }
    const r = await runHookProcess("sh", ["-c", h.command], { cwd: root, env: { ...base, [C.hookEndsEnv]: "1", ...run.env } }, JSON.stringify(input), run.ms);
    ends.push(...((r.status === 0 ? hookEndsOf(r.stdout) : null) ?? [{ code: r.status === 0 ? 1 : r.status, out: r.stdout, err: r.stderr, hook }]));
  }
  ends.push(...(await runHooks({ event, picked: picked.filter((h) => !h.async), dir: root, base, observe: !!inner, inline })));
  // 기다리지 않는 훅은 기다리는 훅이 끝난 뒤에 띄운다: 시작 때 세우기가 바꾼 입구로 돌게(Claude의 splitsAsync가 하는 일)
  await Promise.all(picked.filter((h) => h.async).map((h) => runLoose(h.command, root, base)));
  return ends;
}
const CODEX = HARNESS_HOOKS["codex"] = { repoHooks: C.codexHooksFile, bare: outOfRepo, found: codexFound, hoist: hoistCodex, startEvent: "SessionStart", stopEvent: "Stop", run: runCodex, turnLog: codexTurnLogOf };
function codexFound() {
  if (codexSpotsOf(codexWhere()).some((s) => existsSync(s.dir)) || existsSync(codexWhere().systemDir)) return true;
  try { execFileSync("sh", ["-c", "command -v codex"], { stdio: "ignore" }); return true; } catch { return false; }
}
`;
/**
 * Codex가 돌 때 쓰는 것(깐 하네스 표의 한 줄): Codex 훅은 Claude 모양 JSON을 받고 내서 틀의 훅 글 모양 번역을 그대로 쓴다.
 * 시작 훅 증거를 낸다: 자리 입구가 Codex 훅 디스패처(hook.mjs)의 표를 펼쳐 훅마다 직접 돌리므로(표를 못 읽으면 안의 끝들을 받아, hook-dispatch HOOK_ENDS_ENV)
 * Claude 손과 같은 판정(startedToEnd)으로 가른다. 0.439.0까지는 디스패처가 안의 실패를 합쳐 0으로 끝나 가를 수 없어 꺼 두었다
 * (조정 2026-11-23 전화 대화 7bdaac816be30acf6b7b 차례 1, 꼭지 5 훈련에서 Codex 줄로 뜬 세션에 start_proof가 없었다)
 */
export const CODEX_HARNESS: HarnessRuntime = { id: "codex", factsOf: factsOfClaudeShape, outputOf: outputOfClaudeShape, startProof: true, hookExecution: { versions: [1, 2] }, hookSuppliers: { versions: [1, 2], preparedFiles: [CODEX_HOOKS_FILE, HOOK_FILE] }, hookObservation: { versions: [1] } };
/** 입구 스크립트에 싣는 몫(HarnessScript): 깐 하네스 표가 고른다 */
export const CODEX_SCRIPT: HarnessScript = { harness: CODEX_HARNESS, conf: CODEX_CONF, functions: CODEX_FUNCTIONS, runtime: CODEX_RUNTIME };

/** 스스로 시험에 띄우고 읽는 법(contracts/selftest HarnessProbe): 훅 자리는 codexSpotsOf와 같은 사용자·시스템 층 */
export const CODEX_PROBE = {
  id: "codex",
  bin: "codex",
  binEnv: CODEX_BIN_ENV,
  launch: (prompt: string) => ["exec", "--skip-git-repo-check", prompt],
  instructionFiles: ["AGENTS.md", AGENTS_OVERRIDE],
  userHooks: (env: Readonly<Record<string, string | undefined>>, home: string) => [`${env.CODEX_HOME || `${home}/.codex`}/hooks.json`, `${env.NEURON_CODEX_SYSTEM_DIR || "/etc/codex"}/hooks.json`],
  hookInput: inputOfClaudeShape,
  hookOutput: readClaudeShapeOutput,
  requires: [
    { id: "version", title: "판", args: ["--version"], read: readVersion },
    { id: "login", title: "로그인", args: ["login", "status"], read: readCodexLogin },
  ],
} as const;

/** Codex 로그인 읽기(순수): `codex login status`는 로그인돼 있으면 끝 코드 0 */
export function readCodexLogin(code: number | null, out: string): { ok: boolean; seen: string } {
  return code === 0 ? { ok: true, seen: `됨(${out.trim().split("\n")[0] ?? ""})` } : { ok: false, seen: "안 됨: 이 설정 폴더에서 codex login을 한 번 해요" };
}
