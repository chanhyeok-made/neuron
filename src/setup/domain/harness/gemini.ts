/**
 * Gemini 하네스 어댑터(Google 공식 Gemini CLI, 맞춘 판 GEMINI_MATCHED_VERSION): Gemini 훅은 Claude와 같은 JSON 모양(hooks.<때>[].hooks[] command·timeout, 입력 session_id·tool_name·tool_input…,
 * 출력 decision·reason·hookSpecificOutput.additionalContext)을 쓰지만 때 이름과 한도 단위(ms)가 달라서, 사용자 설정($GEMINI_CLI_HOME/.gemini/settings.json)에 Gemini 때 이름으로
 * 기기 디스패처 줄을 두고, 자리 입구의 hooks gemini <Gemini 때>가 그 때를 Claude 모양 이름으로 옮겨(GEMINI_EVENT_OF) 이 자리의 gemini 훅 표(GEMINI_HOOKS_FILE)를 돌린다.
 *
 * Gemini CLI 0.71.1에서 확인한 것(2026-11-30, 꾸러미 @google/gemini-cli의 bundle/docs와, 가짜 Gemini API(GOOGLE_GEMINI_BASE_URL)에 붙여 gemini -p로 실제 돌린 것):
 * - 훅 자리: $GEMINI_CLI_HOME/.gemini/settings.json의 hooks가 실린다(돌려 봄). 자리(lattice)가 칸마다 GEMINI_CLI_HOME을 준다. neuron은 그것만 읽고, 없으면 짐작하지 않고 올리지 않는다.
 *   일터의 .gemini/settings.json(프로젝트 훅)은 쓰지 않는다: Gemini가 프로젝트 훅을 지문으로 믿기를 따로 묻는다(문서).
 * - 손잡이 칸: type·command·timeout(ms, 기본 60000)만 쓴다. async 칸이 없어 기다리는 줄만 단다(비동기 훅은 자리 입구가 떼어 돌린다).
 * - 때(돌려 봄): SessionStart의 additionalContext가 모델에 닿는다(-p에서는 첫 말 앞에 <hook_context>로). BeforeAgent(사람 말)의 additionalContext도 닿는다.
 *   BeforeTool의 decision block + reason이 도구를 막고 까닭이 모델에 도구 오류로 간다. AfterAgent의 decision block이 까닭을 새 말로 주어 다시 돌게 하고, 다시 부를 때 stop_hook_active가 true다.
 * - 입력(돌려 봄): session_id·cwd·hook_event_name·source·prompt·tool_name·tool_input·stop_hook_active. 훅 환경에 CLAUDE_PROJECT_DIR(=GEMINI_PROJECT_DIR)이 있다.
 *   고치기는 write_file·replace(file_path), 셸은 run_shell_command(command)(문서 reference/tools). MCP 도구는 mcp_<서버>_<도구>.
 * - 지시 파일(돌려 봄): 기본은 GEMINI.md를 일터에서 위로 찾고 .gitignore에 걸린 것도 읽는다. 아래 폴더(.gemini/·.neuron/)의 GEMINI.md는 읽지 않는다.
 *   사용자 설정 context.fileName에 경로(.neuron/gemini-rules.md)를 넣으면 일터 뿌리의 그 파일을 읽는다(아래 폴더에서 띄워도, .gitignore에 걸려도).
 *   그래서 gemini 어댑터가 지시 글을 자리 폴더(GEMINI_RULES_FILE, 커밋하지 않음)에 세우고, install-hooks가 context.fileName에 그 경로를 더한다(사람이 둔 이름은 그대로, 없으면 기본 GEMINI.md를 남긴다).
 *   일터 뿌리 GEMINI.md는 저장소가 제 것으로 커밋할 수 있어 쓰지 않는다.
 * - 시작 글은 SessionStart가 바로 싣는다(Grok과 달리 시작 글 파일이 없다).
 * 못 본 것: 로그인한 진짜 모델로 돈 세션(가짜 API로만 돌렸다), 대화형(-p 없이)에서 시작 글이 첫 차례로 실리는 것(문서로만), AfterTool의 additionalContext(문서로만), 로그인 상태를 읽는 명령(없다: requires는 판만 본다).
 * 부탁: 조정 2026-11-29 대화 2ce71384fd36704762c8, 손 모양은 lattice와 대화 0a2c783d25a656b460b4
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:code.contain-failure@1 principle:data.fail-loudly@1
 */
import { DISPATCH_TIMEOUT, factsOfClaudeShape, HARNESS_ENV, type HarnessRuntime, type HarnessScript, type HookShape, inputOfClaudeShape, outputOfClaudeShape, PLACE_DIR, readClaudeShapeOutput, readVersion, type ToolKind, type TurnLog } from "../../../frame";
import { PRODUCT } from "../../../frame";

/** 맞춘 Gemini CLI 판: 훅 자리·때·입출력 모양과 지시 파일 읽기는 이 판의 문서와 가짜 API로 돌린 실행으로 맞췄다(2026-11-30) */
export const GEMINI_MATCHED_VERSION = "0.71.1";
/** 세션 생성기가 gemini 실행 파일 경로를 밝혀 넘기는 환경 변수 */
export const GEMINI_BIN_ENV = "NEURON_GEMINI_BIN";
/** Gemini 설정 뿌리(Gemini가 읽는 환경 변수, 그 아래 .gemini/): 자리(lattice)가 칸마다 준다. neuron은 이것만 읽고, 없으면 짐작하지 않고 올리지 않는다 */
export const GEMINI_DIR_ENV = "GEMINI_CLI_HOME";
/** 설정 뿌리 안의 사용자 설정: install-hooks가 hooks에 기기 디스패처 줄을, context.fileName에 자리 지시 글 경로를 둔다 */
export const GEMINI_USER_SETTINGS = ".gemini/settings.json";
/** 이 자리의 gemini 훅 표(Claude 모양 hooks, 세울 때 gemini 어댑터가 만든다, 커밋하지 않는다): 자리 입구의 hooks gemini가 이것만 읽는다 */
export const GEMINI_HOOKS_FILE = `${PLACE_DIR}/gemini-hooks.json`;
/** 이 자리의 지시 글(세울 때 gemini 어댑터가 원천에서, 커밋하지 않는다): 사용자 설정 context.fileName이 이 경로를 가리킨다 */
export const GEMINI_RULES_FILE = `${PLACE_DIR}/gemini-rules.md`;
/** Gemini 때 → Claude 모양 때(자리 훅 표의 이름). 디스패처 줄은 이 열쇠들에 단다 */
export const GEMINI_EVENT_OF = { SessionStart: "SessionStart", BeforeAgent: "UserPromptSubmit", BeforeTool: "PreToolUse", AfterTool: "PostToolUse", AfterAgent: "Stop" } as const;
export const GEMINI_EVENTS = Object.keys(GEMINI_EVENT_OF) as readonly (keyof typeof GEMINI_EVENT_OF)[];
/** Gemini가 훅 모양에 넘기는 것: 고치는 도구는 write_file·replace(입력 file_path), 셸은 run_shell_command(입력 command). loaded·memory는 주지 못한다 */
export const GEMINI_HOOKS: HookShape = { provides: ["edits", "shell", "prompt"], editTools: "write_file|replace", shellTools: "run_shell_command" };

/** Gemini 도구 이름 → 종류(하네스 계약 TOOL_KINDS). MCP 도구는 mcp_<서버>_<도구>로 온다 */
export function geminiToolKind(name: string): ToolKind {
  if (/^mcp_/.test(name)) return "mcp";
  if (/^(run_shell_command)$/.test(name)) return "bash";
  if (/^(write_file|replace)$/.test(name)) return "edit";
  if (/^(read_file|read_many_files)$/.test(name)) return "read";
  if (/^(grep_search|search_file_content|glob|list_directory)$/.test(name)) return "search";
  if (/^(google_web_search|web_fetch)$/.test(name)) return "web";
  return "other";
}

/** Gemini 세션 기록 → 계약 TurnLog: Gemini 기록(transcript_path의 jsonl) 형식을 아직 맞추지 않아 늘 null(턴 끝 재기는 기록 없음으로 센다, 짐작해 읽지 않는다) */
export function geminiTurnLogOf(_lines: readonly string[]): TurnLog | null {
  return null;
}

/**
 * 사용자 설정 context.fileName에 자리 지시 글 경로를 더한다(순수, 입구에 실린다): 사람이 둔 이름은 차례째 두고, 없으면 Gemini 기본(GEMINI.md)을 남긴다.
 * 옛 자리 폴더의 neuron 지시 글 경로(.<폴더>/gemini-rules.md)는 걷는다. 모양이 글·글 목록이 아니면 null(고치지 않고 멈춘다)
 */
export function geminiFileNamesOf(had: unknown, rules: string): string[] | null {
  if (had !== undefined && typeof had !== "string" && !(Array.isArray(had) && had.every((x) => typeof x === "string"))) return null;
  const names: string[] = had === undefined ? ["GEMINI.md"] : typeof had === "string" ? [had] : [...had];
  const kept = names.filter((n) => n === rules || !/^\.[a-z][a-z0-9-]*\/gemini-rules\.md$/.test(n));
  return kept.includes(rules) ? kept : [...kept, rules];
}

/** 입구 설정(C)에 더하는 것: 한도는 ms(Gemini 단위) */
export const GEMINI_CONF = { gemini: { hooksFile: GEMINI_HOOKS_FILE, rulesFile: GEMINI_RULES_FILE, dirEnv: GEMINI_DIR_ENV, userSettings: GEMINI_USER_SETTINGS, eventOf: GEMINI_EVENT_OF, timeoutMs: DISPATCH_TIMEOUT * 1000, binEnv: GEMINI_BIN_ENV } };

export const GEMINI_FUNCTIONS = [geminiToolKind, geminiTurnLogOf, geminiFileNamesOf];

/** 입구 스크립트 조각: 올리기(hoistGemini), 이 자리 훅 돌리기(runGemini), 하네스 표의 한 줄(GEMINI). 입구의 공통 이름을 쓴다 */
export const GEMINI_RUNTIME = `
// Gemini: 설정 뿌리(GEMINI_CLI_HOME, 자리가 준다)의 .gemini/settings.json에 Gemini 때 이름으로 기기 디스패처 줄을 두고(기다리는 줄만, 한도는 ms로),
// context.fileName에 이 자리 지시 글 경로를 더한다. 설정 뿌리는 짐작하지 않는다(홈으로 가지 않는다): 없으면 올리지 않고 까닭을 돌려준다.
// 사람이 둔 다른 칸·훅·지시 파일 이름은 그대로 둔다. 설정 파일이 깨져 있으면 고치지 않고 멈춘다
async function hoistGemini(dispatcher) {
  if (!repoHooksOf(C.gemini.hooksFile)) return { ok: false, why: "이 저장소에 gemini 훅이 없어요(" + C.gemini.hooksFile + ")" };
  const dir = env[C.gemini.dirEnv];
  if (!dir) return { ok: false, why: "Gemini 설정 뿌리(" + C.gemini.dirEnv + ")를 받지 못했어요" };
  const to = join(dir, C.gemini.userSettings);
  let user = null;
  try { const had = read(to); user = had === null ? null : JSON.parse(had); } catch { return { ok: false, why: "Gemini 설정 파일을 읽지 못했어요(고치지 않았어요): " + to }; }
  if (user !== null && (typeof user !== "object" || Array.isArray(user))) return { ok: false, why: "Gemini 설정 파일이 객체가 아니에요(고치지 않았어요): " + to };
  const names = geminiFileNamesOf(user?.context?.fileName, C.gemini.rulesFile);
  if (!names) return { ok: false, why: "Gemini 설정의 context.fileName이 글이나 글 목록이 아니에요(고치지 않았어요): " + to };
  const next = deviceSettingsOf(user, dispatcher, "gemini", Object.keys(C.gemini.eventOf).map((event) => ({ event, bg: false })), C.gemini.timeoutMs);
  next.context = { ...(user?.context ?? {}), fileName: names };
  try {
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, JSON.stringify(next, null, 2) + "\\n");
  } catch (e) { return { ok: false, why: "Gemini 설정에 쓰지 못했어요(" + (e?.code ?? e) + "): " + to }; }
  say("Gemini 설정에 기기 디스패처를 달았어요: " + to + " → " + dispatcher + " · 지시 글: " + C.gemini.rulesFile);
  return { ok: true, sealed: [{ path: to, what: "Gemini 사용자 설정(${PRODUCT} 훅 줄·지시 글 이름)" }, { path: join(root, C.gemini.rulesFile), what: "Gemini 지시 글(준비가 세움, 세션 안에서 다시 쓰지 않음)" }] };
}
// 이 자리 훅 돌리기: Gemini 때를 Claude 모양 때로 옮겨 이 자리 gemini 훅 표(gemini 어댑터가 세운다)에서 맞는 훅을 이 자리에서 돌린다(훅에는 옮긴 때 이름으로 넘긴다).
// Gemini는 기다리는 줄만 부르니 비동기 훅은 여기서 떼어 돌린다. 표를 못 읽으면 끝까지 돌지 못한 한 줄로 센다(시작 훅 증거가 거저 나오지 않게, contracts/start-proof).
// 출력은 Claude 모양 그대로 합친다: Gemini가 decision block·reason과 hookSpecificOutput.additionalContext를 같은 뜻으로 읽는다
function runGemini(event, bg) {
  const outs = [], table = {};
  const name = Object.prototype.hasOwnProperty.call(C.gemini.eventOf, event) ? C.gemini.eventOf[event] : null;
  if (!name) return outs;
  let repo = {};
  try { repo = JSON.parse(read(at(C.gemini.hooksFile)) ?? ""); } catch { outs.push({ code: 1, out: "", err: "", hook: "settings" }); }
  for (const [e, groups] of Object.entries(repo.hooks ?? {})) table[e] = (Array.isArray(groups) ? groups : []).flatMap((g) => (g.hooks ?? []).filter((h) => h.type === "command" && typeof h.command === "string").map((h) => ({ ...(g.matcher ? { matcher: g.matcher } : {}), command: hoistFree(h.command), ...(h.async ? { async: true } : {}), ...(h.timeout ? { timeout: h.timeout } : {}) })));
  const given = { ...input, hook_event_name: name };
  const stdin = JSON.stringify(given), outer = hookOuterOf(env, globalThis['performance'].timeOrigin);
  const hookEnv = { ...env, CLAUDE_PROJECT_DIR: root, ${JSON.stringify(HARNESS_ENV)}: "gemini" };
  for (const h of pickHooks(table, name, given)) {
    if (h.async) {
      if (bg) continue;
      try { const p = spawn("sh", ["-c", h.command], { cwd: root, env: hookEnv, detached: true, stdio: ["pipe", "ignore", "ignore"] }); p.stdin.on("error", () => {}); p.stdin.end(stdin); p.unref(); } catch {}
      continue;
    }
    if (bg) continue;
    // 제 한도와 바깥 기한 가운데 먼저 오는 것까지(hookRunOf). 바깥 기한이 다 됐으면 돌리지 않고 그렇다고 싣는다
    const run = hookRunOf(Number(h.timeout) || 60, outer, Clock.now());
    if (!run) { outs.push({ code: null, out: hookSkippedOutput(name, hookIdOf(h.command)), err: "", hook: hookIdOf(h.command) }); continue; }
    const r = spawnSync("sh", ["-c", h.command], { cwd: root, env: { ...hookEnv, ...run.env }, input: stdin, encoding: "utf8", timeout: run.ms, maxBuffer: 1 << 24 });
    outs.push({ code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? ""), hook: hookIdOf(h.command) });
  }
  return outs;
}
// 하네스 표의 한 줄: 이 기기에 있나는 설정 뿌리를 받았거나 gemini 명령이 있을 때만. Gemini 세션 기록 형식은 아직 맞추지 않아 턴 기록은 없다
const GEMINI = HARNESS_HOOKS["gemini"] = { repoHooks: C.gemini.hooksFile, bare: hoistFree, found: geminiFound, hoist: hoistGemini, startEvent: "SessionStart", stopEvent: "AfterAgent", run: runGemini, turnLog: geminiTurnLogOf };
function geminiFound() {
  if (env[C.gemini.dirEnv]) return true;
  try { execFileSync("sh", ["-c", "command -v " + (env[C.gemini.binEnv] ? JSON.stringify(env[C.gemini.binEnv]) : "gemini")], { stdio: "ignore" }); return true; } catch { return false; }
}
`;
/**
 * Gemini가 돌 때 쓰는 것(깐 하네스 표의 한 줄): 입력은 Claude 모양 이름을 그대로 주고 출력도 Claude 모양을 읽으니 그 번역을 그대로 쓴다.
 * 시작 훅 증거를 낸다(사용자 설정의 디스패처 줄이 자리 입구를 바로 부르고, 입구가 훅마다의 끝 코드를 본다). 세션 id 환경 변수(GEMINI_SESSION_ID)는 Gemini 훅 명령에만 있어 두지 않는다
 */
export const GEMINI_HARNESS: HarnessRuntime = { id: "gemini", factsOf: factsOfClaudeShape, outputOf: outputOfClaudeShape, startProof: true };
/** 입구 스크립트에 싣는 몫(HarnessScript): 깐 하네스 표가 고른다 */
export const GEMINI_SCRIPT: HarnessScript = { harness: GEMINI_HARNESS, conf: GEMINI_CONF, functions: GEMINI_FUNCTIONS, runtime: GEMINI_RUNTIME };

/** 스스로 시험에 띄우고 읽는 법(contracts/selftest HarnessProbe): 훅 자리는 설정 뿌리의 .gemini/settings.json, 지시 글은 자리 폴더의 gemini-rules.md */
export const GEMINI_PROBE = {
  id: "gemini",
  bin: "gemini",
  binEnv: GEMINI_BIN_ENV,
  launch: (prompt: string) => ["-p", prompt, "--skip-trust"],
  instructionFiles: [GEMINI_RULES_FILE],
  userHooks: (env: Readonly<Record<string, string | undefined>>, home: string) => [`${env[GEMINI_DIR_ENV] || home}/${GEMINI_USER_SETTINGS}`],
  placeEnv: GEMINI_DIR_ENV,
  hookInput: inputOfClaudeShape,
  hookOutput: readClaudeShapeOutput,
  // 로그인 상태를 읽는 명령이 없다(0.71.1 cli-reference): 짐작해 초록을 내지 않고 판만 본다
  requires: [{ id: "version", title: "판", args: ["--version"], read: readVersion }],
} as const;
