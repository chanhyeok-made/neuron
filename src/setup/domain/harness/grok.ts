/**
 * Grok 하네스 어댑터(xAI 공식 Grok CLI, 맞춘 판 GROK_MATCHED_VERSION, 구독 로그인 grok login): Grok 훅은 Claude 모양 JSON(hooks.<때>[].hooks[] command·timeout)을 받고 내서
 * Codex처럼 사용자 훅 자리($GROK_HOME/hooks/dna.json)에 기기 디스패처 줄을 두고, 디스패처가 자리 입구의 hooks grok <때>로 이 자리의 grok 훅 표(GROK_HOOKS_FILE)를 돌린다.
 *
 * Grok 1.0.92에서 확인한 것(2026-11-29, 꾸러미 @xai-official/grok의 문서·실행 파일과 grok inspect --json):
 * - 훅 자리: $GROK_HOME/hooks/*.json이 user 훅으로 실린다(GROK_HOME이 없으면 ~/.grok). 자리(lattice)가 칸마다 GROK_HOME을 준다. neuron은 그것만 읽고, 없으면 짐작하지 않고 올리지 않는다.
 *   일터의 .grok/hooks/는 쓰지 않는다(손이 일터에 쓰는 .grok/config.toml과도 섞지 않는다).
 * - 손잡이 칸: type·command·timeout만 쓴다. async는 무시하고 앞에서 돌려서 기다리는 줄만 단다(비동기 훅은 자리 입구가 떼어 돌린다). 기본 한도가 5초라 한도를 늘 적는다.
 * - 때: SessionStart는 모델에 글을 싣지 못한다(그래서 시작 글은 아래 rules 파일로). Stop은 막으면(decision·reason) 이어 돈다(stop_hook_active). PreToolUse는 막기·덧붙이기, PostToolUse는 덧붙이기.
 *   UserPromptSubmit은 막기는 되지만 통과할 때 덧붙인 글(additionalContext)을 버린다: 말마다 싣는 글(said 등)은 Grok에서 모델에 닿지 않는다(빈 곳, 작업 문서 0a597237).
 * - 입력: Claude 이름(session_id·tool_name·tool_input·stop_hook_active 등)을 함께 준다. 셸은 run_terminal_command(command), 고치기는 search_replace·hashline_edit·write(file_path).
 * - 지시 파일: Agents.md·CLAUDE.md·CLAUDE.local.md·AGENTS.md 등과 .grok/rules/*.md를 읽지만 .gitignore에 걸린 것은 건너뛴다(CLAUDE.local.md·AGENTS.override.md가 실리지 않는다).
 *   .git/info/exclude로만 뺀 파일은 읽고, 그 파일이 .gitignore에 걸린 자리 폴더의 파일을 가리키는 링크여도 읽는다(grok inspect의 projectInstructions).
 *   그래서 grok 어댑터가 지시 글을 자리 폴더(GROK_RULES_FILE, 커밋하지 않음)에 세우고, install-hooks가 .grok/rules/dna.md 링크를 두고 그 링크만 exclude에 적는다.
 *   시작 글(시작 훅들이 넣는 글)은 Grok 시작 훅이 돌 때 GROK_START_FILE에 쓰고 .grok/rules/dna-start.md 링크로 건다. 모델이 rules를 그 훅 뒤에 읽는지는 로그인한 실행으로 아직 보지 못했다
 *   (앞에 읽으면 지난 세션의 시작 글이 실린다. boot는 그대로 남아 있다).
 * 부탁: 조정 2026-11-29 대화 594b518b3d2cf3023373, 손 모양은 lattice와 대화 ed8d203c2ad3165ea3cc
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:code.contain-failure@1 principle:data.fail-loudly@1
 */
import { DISPATCH_TIMEOUT, factsOfClaudeShape, HARNESS_ENV, type HarnessRuntime, type HarnessScript, type HookShape, inputOfClaudeShape, outputOfClaudeShape, PLACE_DIR, readClaudeShapeOutput, readVersion, type ToolKind, type TurnLog } from "../../../frame";
import { PRODUCT } from "../../../frame";

/** 맞춘 Grok 판: 훅 자리·때·입력 모양과 지시 파일 읽기는 이 판의 문서·실행 파일과 grok inspect로 맞췄다(2026-11-29) */
export const GROK_MATCHED_VERSION = "1.0.92";
/** 세션 생성기가 grok 실행 파일 경로를 밝혀 넘기는 환경 변수 */
export const GROK_BIN_ENV = "NEURON_GROK_BIN";
/** Grok 설정 폴더(Grok이 읽는 환경 변수): 자리(lattice)가 칸마다 준다. neuron은 이것만 읽고, 없으면 짐작하지 않고 올리지 않는다 */
export const GROK_DIR_ENV = "GROK_HOME";
/** Grok 설정 폴더 안의 neuron 훅 파일: install-hooks가 기기 디스패처 줄을 둔다(Grok은 hooks/의 *.json을 모두 읽는다) */
export const GROK_USER_HOOKS = "hooks/dna.json";
/** 이 자리의 grok 훅 표(Claude 모양 hooks, 세울 때 grok 어댑터가 만든다, 커밋하지 않는다): 자리 입구의 hooks grok이 이것만 읽는다(Grok은 직접 읽지 않는다) */
export const GROK_HOOKS_FILE = `${PLACE_DIR}/grok-hooks.json`;
/** 이 자리의 지시 글(세울 때 grok 어댑터가 원천에서, 커밋하지 않는다): Grok은 .gitignore에 걸린 파일을 읽지 않아 아래 링크로 싣는다 */
export const GROK_RULES_FILE = `${PLACE_DIR}/grok-rules.md`;
/** 이 자리의 시작 글(Grok 시작 훅이 돌 때 자리 입구가 쓴다, 커밋하지 않는다) */
export const GROK_START_FILE = `${PLACE_DIR}/grok-start.md`;
/** Grok이 읽는 자리 rules 링크(install-hooks가 두고 .git/info/exclude에 적는다): 링크 → 가리키는 자리 파일 */
export const GROK_RULE_LINKS: readonly { link: string; to: string }[] = [
  { link: ".grok/rules/dna.md", to: GROK_RULES_FILE },
  { link: ".grok/rules/dna-start.md", to: GROK_START_FILE },
];
/** 기기 디스패처를 다는 때(Claude 모양 이름, Grok도 같은 이름). InstructionsLoaded는 Grok에 없다 */
export const GROK_EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop"] as const;
/** Grok이 훅 모양에 넘기는 것: 고치는 도구는 search_replace·hashline_edit·write(입력 file_path), 셸은 run_terminal_command(입력 command). loaded·memory는 주지 못한다 */
export const GROK_HOOKS: HookShape = { provides: ["edits", "shell", "prompt"], editTools: "search_replace|hashline_edit|write", shellTools: "run_terminal_command" };

/** Grok 도구 이름 → 종류(하네스 계약 TOOL_KINDS). MCP 도구는 서버__도구로 온다 */
export function grokToolKind(name: string): ToolKind {
  if (/^mcp__|^[\w-]+__[\w-]+$/.test(name)) return "mcp";
  if (/^(run_terminal_command)$/.test(name)) return "bash";
  if (/^(search_replace|hashline_edit|write)$/.test(name)) return "edit";
  if (/^(read_file)$/.test(name)) return "read";
  if (/^(grep|list_dir|glob)$/.test(name)) return "search";
  return "other";
}

/** Grok 세션 기록 → 계약 TurnLog: Grok 세션 파일 형식을 아직 맞추지 않아 늘 null(턴 끝 재기는 기록 없음으로 센다, 짐작해 읽지 않는다) */
export function grokTurnLogOf(_lines: readonly string[]): TurnLog | null {
  return null;
}

/** exclude 글에 링크 줄을 더한다(순수, 입구에 실린다): 이미 있는 줄은 두고 없는 줄만 끝에 붙인다 */
export function grokExcludeOf(had: string | null, links: readonly string[]): string {
  const lines = (had ?? "").split("\n").map((l) => l.trim());
  const missing = links.map((l) => "/" + l).filter((l) => !lines.includes(l));
  if (!missing.length) return had ?? "";
  const base = (had ?? "").replace(/\n*$/, "");
  return (base ? base + "\n" : "") + `# neuron이 둔 Grok rules 링크(커밋하지 않아요)\n` + missing.join("\n") + "\n";
}

/** 입구 설정(C)에 더하는 것 */
export const GROK_CONF = { grok: { hooksFile: GROK_HOOKS_FILE, dirEnv: GROK_DIR_ENV, userHooks: GROK_USER_HOOKS, events: GROK_EVENTS, timeout: DISPATCH_TIMEOUT, binEnv: GROK_BIN_ENV, startFile: GROK_START_FILE, links: GROK_RULE_LINKS } };

export const GROK_FUNCTIONS = [grokToolKind, grokTurnLogOf, grokExcludeOf];

/** 입구 스크립트 조각: 올리기(hoistGrok), 이 자리 훅 돌리기(runGrok), 하네스 표의 한 줄(GROK). 입구의 공통 이름을 쓴다 */
export const GROK_RUNTIME = `
// Grok: 설정 폴더(GROK_HOME, 자리가 준다)의 hooks/dna.json에 기기 디스패처 줄을 둔다(Grok은 async를 무시하니 기다리는 줄만, 한도는 적어서).
// 설정 폴더는 짐작하지 않는다(~/.grok로 가지 않는다): 없으면 올리지 않고 까닭을 돌려준다(세션 설정이 grok을 정했으면 install-hooks가 분명히 멈춘다).
// 지시 글·시작 글은 일터의 .grok/rules/ 링크로 싣고 그 링크만 이 저장소의 exclude(git rev-parse --git-path info/exclude, 작업 트리도 맞는 곳)에 적는다
async function hoistGrok(dispatcher) {
  if (!repoHooksOf(C.grok.hooksFile)) return { ok: false, why: "이 저장소에 grok 훅이 없어요(" + C.grok.hooksFile + ")" };
  const dir = env[C.grok.dirEnv];
  if (!dir) return { ok: false, why: "Grok 설정 폴더(" + C.grok.dirEnv + ")를 받지 못했어요" };
  const to = join(dir, C.grok.userHooks);
  let user = null;
  try { const had = read(to); user = had === null ? null : JSON.parse(had); } catch { return { ok: false, why: "Grok 훅 파일을 읽지 못했어요(고치지 않았어요): " + to }; }
  try {
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, JSON.stringify(deviceSettingsOf(user, dispatcher, "grok", C.grok.events.map((event) => ({ event, bg: false })), C.grok.timeout), null, 2) + "\\n");
  } catch (e) { return { ok: false, why: "Grok 훅 자리에 쓰지 못했어요(" + (e?.code ?? e) + "): " + to }; }
  const links = grokLinks(grokKeepPlace());
  if (!links.ok) return links;
  say("Grok 훅에 기기 디스패처를 달았어요: " + to + " → " + dispatcher + " · 지시 글 링크: " + C.grok.links.map((l) => l.link).join("·"));
  if (links.held.length) say("세션 설정이 일터에 쓰지 말라고 해서(keepPlace) " + links.held.join("·") + "을 이 세션에서 두지 않았어요. 다음 세션에서 받아요");
  return { ok: true, sealed: [{ path: to, what: "Grok 훅(${PRODUCT} 훅 줄)" }, ...C.grok.links.map((l) => ({ path: join(root, l.link), what: "Grok rules 링크(${PRODUCT} 지시 글)" })), { path: join(root, ${JSON.stringify(GROK_RULES_FILE)}), what: "Grok 지시 글(준비가 세움, 세션 안에서 다시 쓰지 않음)" }] };
}
// 세션 설정이 일터 아래에 아무것도 쓰지 말라고 했나(keepPlace, contracts/session-config): 자리의 run_outside 허락이 일터 지문(ignore된 파일의 stat까지)에 묶여 있다
function grokKeepPlace() { const r = sessionConfigOf(env[C.sessionConfigEnv]); return r.kind === "ok" && r.config.keepPlace === true; }
// 링크는 자리 파일을 가리키는 상대 링크다(자리 폴더가 옮겨져도 맞다). 사람이 둔 같은 이름의 진짜 파일은 덮지 않고 멈춘다.
// keep(keepPlace)이면 판정은 그대로 하고 쓰기만 뺀다: 바꿀 것(exclude 줄·링크)은 held로 돌려준다(exclude가 일터 밖이어도 같은 법으로 둔다)
function grokLinks(keep) {
  const held = [];
  let exclude;
  try { exclude = resolve(root, execFileSync("git", ["rev-parse", "--git-path", "info/exclude"], { cwd: root, encoding: "utf8" }).trim()); }
  catch (e) { return { ok: false, why: "이 저장소의 git exclude 자리를 찾지 못했어요(" + (e?.code ?? e) + "): Grok rules 링크를 커밋에서 뺄 수 없어 두지 않았어요" }; }
  try {
    mkdirSync(dirname(exclude), { recursive: true });
    const had = read(exclude), next = grokExcludeOf(had, C.grok.links.map((l) => l.link));
    if (next !== (had ?? "")) { if (keep) held.push(exclude); else writeFileSync(exclude, next); }
  } catch (e) { return { ok: false, why: "git exclude에 쓰지 못했어요(" + (e?.code ?? e) + "): " + exclude }; }
  for (const l of C.grok.links) {
    const link = join(root, l.link), target = relative(dirname(link), join(root, l.to));
    let had = null;
    try { had = lstatSync(link); } catch {}
    if (had && !had.isSymbolicLink()) return { ok: false, why: "같은 이름의 파일이 있어 Grok rules 링크를 두지 않았어요(지우지 않았어요): " + link };
    try {
      if (had && readlinkSync(link) === target) continue;
      if (keep) { held.push(l.link); continue; }
      if (had) rmSync(link);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(target, link);
    } catch (e) { return { ok: false, why: "Grok rules 링크를 두지 못했어요(" + (e?.code ?? e) + "): " + link }; }
  }
  return { ok: true, held };
}
// 이 자리 훅 돌리기: 이 자리 grok 훅 표(.dna/grok-hooks.json, grok 어댑터가 세운다)에서 이 이벤트·도구에 맞는 훅을 이 자리에서 돌린다.
// Grok은 기다리는 줄만 부르니(bg 없음) 비동기 훅은 여기서 떼어 돌린다. 표를 못 읽으면 끝까지 돌지 못한 한 줄로 센다(시작 훅 증거가 거저 나오지 않게, contracts/start-proof).
// 시작 훅이면 훅들이 넣은 글을 시작 글 파일(.grok/rules/dna-start.md가 가리킨다)에 쓴다: Grok 시작 훅은 모델에 글을 싣지 못한다
function runGrok(event, bg) {
  const outs = [], table = {};
  let repo = {};
  try { repo = JSON.parse(read(at(C.grok.hooksFile)) ?? ""); } catch { outs.push({ code: 1, out: "", err: "", hook: "settings" }); }
  for (const [e, groups] of Object.entries(repo.hooks ?? {})) table[e] = (Array.isArray(groups) ? groups : []).flatMap((g) => (g.hooks ?? []).filter((h) => h.type === "command" && typeof h.command === "string").map((h) => ({ ...(g.matcher ? { matcher: g.matcher } : {}), command: hoistFree(h.command), ...(h.async ? { async: true } : {}), ...(h.timeout ? { timeout: h.timeout } : {}) })));
  const stdin = JSON.stringify(input), outer = hookOuterOf(env, globalThis['performance'].timeOrigin);
  const hookEnv = { ...env, CLAUDE_PROJECT_DIR: root, ${JSON.stringify(HARNESS_ENV)}: "grok" };
  for (const h of pickHooks(table, event, input)) {
    if (h.async) {
      if (bg) continue;
      try { const p = spawn("sh", ["-c", h.command], { cwd: root, env: hookEnv, detached: true, stdio: ["pipe", "ignore", "ignore"] }); p.stdin.on("error", () => {}); p.stdin.end(stdin); p.unref(); } catch {}
      continue;
    }
    if (bg) continue;
    // 제 한도와 바깥 기한 가운데 먼저 오는 것까지(hookRunOf). 바깥 기한이 다 됐으면 돌리지 않고 그렇다고 싣는다
    const run = hookRunOf(Number(h.timeout) || 60, outer, Clock.now());
    if (!run) { outs.push({ code: null, out: hookSkippedOutput(event, hookIdOf(h.command)), err: "", hook: hookIdOf(h.command) }); continue; }
    const r = spawnSync("sh", ["-c", h.command], { cwd: root, env: { ...hookEnv, ...run.env }, input: stdin, encoding: "utf8", timeout: run.ms, maxBuffer: 1 << 24 });
    outs.push({ code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? ""), hook: hookIdOf(h.command) });
  }
  if (event === "SessionStart" && !bg) grokStart(outs);
  return outs;
}
// 시작 글 파일 쓰기: 훅들의 글을 합친 것(mergeHookOutputs)의 덧붙일 글. 못 쓰면 막지 않고 stderr로 알린다(시작 훅 증거·다른 훅 글은 그대로).
// 세션 설정이 일터에 쓰지 말라고 했으면(keepPlace) 쓰지 않고 그렇다고 알린다: 이 세션의 Grok은 지난 시작 글 파일을 그대로 읽는다
function grokStart(outs) {
  if (grokKeepPlace()) { stderr.write("세션 설정이 일터에 쓰지 말라고 해서(keepPlace) Grok 시작 글 파일을 이 세션에서 다시 쓰지 않았어요: " + at(C.grok.startFile) + "\\n"); return; }
  let text = "";
  try { const o = JSON.parse(mergeHookOutputs("SessionStart", outs) ?? "null"); text = o?.hookSpecificOutput?.additionalContext ?? o?.systemMessage ?? ""; } catch {}
  try { mkdirSync(dirname(at(C.grok.startFile)), { recursive: true }); writeFileSync(at(C.grok.startFile), text ? text + "\\n" : ""); }
  catch (e) { stderr.write("Grok 시작 글 파일을 쓰지 못했어요(" + (e?.code ?? e) + "): " + at(C.grok.startFile) + "\\n"); }
}
// 하네스 표의 한 줄: 이 기기에 있나는 설정 폴더를 받았거나 grok 명령이 있을 때만. Grok 세션 파일 형식은 아직 맞추지 않아 턴 기록은 없다
const GROK = HARNESS_HOOKS["grok"] = { repoHooks: C.grok.hooksFile, bare: hoistFree, found: grokFound, hoist: hoistGrok, startEvent: "SessionStart", stopEvent: "Stop", run: runGrok, turnLog: grokTurnLogOf };
function grokFound() {
  if (env[C.grok.dirEnv]) return true;
  try { execFileSync("sh", ["-c", "command -v " + (env[C.grok.binEnv] ? JSON.stringify(env[C.grok.binEnv]) : "grok")], { stdio: "ignore" }); return true; } catch { return false; }
}
`;
/**
 * Grok이 돌 때 쓰는 것(깐 하네스 표의 한 줄): Grok 훅은 Claude 모양 입력·출력을 쓰니 그 번역을 그대로 쓴다.
 * 시작 훅 증거를 낸다(사용자 훅 자리의 디스패처 줄이 자리 입구를 바로 부르고, 입구가 훅마다의 끝 코드를 본다). 세션 id 환경 변수(GROK_SESSION_ID)는 Grok 훅 명령에만 있어 두지 않는다
 */
export const GROK_HARNESS: HarnessRuntime = { id: "grok", factsOf: factsOfClaudeShape, outputOf: outputOfClaudeShape, startProof: true };
/** 입구 스크립트에 싣는 몫(HarnessScript): 깐 하네스 표가 고른다 */
export const GROK_SCRIPT: HarnessScript = { harness: GROK_HARNESS, conf: GROK_CONF, functions: GROK_FUNCTIONS, runtime: GROK_RUNTIME };

/** 스스로 시험에 띄우고 읽는 법(contracts/selftest HarnessProbe): 훅 자리는 설정 폴더의 hooks/dna.json, 지시 글은 .grok/rules 링크 */
export const GROK_PROBE = {
  id: "grok",
  bin: "grok",
  binEnv: GROK_BIN_ENV,
  launch: (prompt: string) => ["-p", prompt, "--trust", "--no-auto-update"],
  instructionFiles: GROK_RULE_LINKS.map((l) => l.link),
  userHooks: (env: Readonly<Record<string, string | undefined>>, home: string) => [`${env[GROK_DIR_ENV] || `${home}/.grok`}/${GROK_USER_HOOKS}`],
  placeEnv: GROK_DIR_ENV,
  hookInput: inputOfClaudeShape,
  hookOutput: readClaudeShapeOutput,
  requires: [
    { id: "version", title: "판", args: ["--version"], read: readVersion },
    // `grok models`는 로그인하지 않아도 끝 코드 0으로 "You are not authenticated."를 낸다: 끝 코드가 아니라 글로 가른다
    { id: "login", title: "로그인", args: ["models"], read: readGrokLogin },
  ],
} as const;

/** Grok 로그인 읽기(순수): 로그인돼 있으면 "You are logged in with …"(구독)이나 XAI_API_KEY 안내, 아니면 "You are not authenticated." 모양이 다르면 빨강(짐작하지 않는다) */
export function readGrokLogin(code: number | null, out: string): { ok: boolean; seen: string } {
  if (/You are not authenticated/i.test(out)) return { ok: false, seen: "안 됨: 이 설정 폴더(GROK_HOME)에서 grok login을 한 번 해요" };
  const line = out.split("\n").map((l) => l.trim()).find((l) => /You are logged in with|You are using XAI_API_KEY|Signed in as/.test(l));
  if (code === 0 && line) return { ok: true, seen: `됨(${line})` };
  return { ok: false, seen: `로그인 상태를 못 읽었어요(끝 코드 ${code})` };
}
