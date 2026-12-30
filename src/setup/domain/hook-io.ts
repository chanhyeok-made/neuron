/**
 * 틀의 훅 글 모양(Claude 모양)의 입출력(순수, 스스로 완결된 함수라 런타임 입구에 싣는다). 기기 디스패처와 스스로 시험이 이 모양으로 자리 입구를 부르고,
 * Claude Code와 Codex는 하네스 입출력이 이 모양 그대로라(입력 JSON, hookSpecificOutput·decision 출력) 제 번역(contracts/harness.ts의 HarnessRuntime)으로 이 함수를 쓴다.
 * 다른 하네스(pi 등)는 제 입력을 이 모양으로 바꿔 넘긴다(inputOfClaudeShape·readClaudeShapeOutput). 그래서 이 모양은 하네스 하나의 것이 아니라 틀이 고른 훅 글이고, 문(src/frame.ts)이 받침으로 낸다.
 * 고칠 파일 읽기는 도구마다 모양이 달라 읽기를 하나씩 둔다.
 * 판정은 지킴 장치(판정 층)가 하고, 이 파일은 번역만 한다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */
import type { HookFacts, HookResult, Moment } from "../../contracts/harness";

type ToolInput = unknown;

/** 때 → Claude 모양 훅 이름(Claude Code와 Codex가 같은 이름을 쓴다). 런타임 입구엔 값으로 싣는다(embedValues) */
export const CLAUDE_EVENTS = { "session-start": "SessionStart", "user-prompt": "UserPromptSubmit", "before-edit": "PreToolUse", "after-edit": "PostToolUse", "before-tool": "PreToolUse", "after-tool": "PostToolUse", stop: "Stop", "instructions-loaded": "InstructionsLoaded" } as const satisfies Record<Moment, string>;
/** Claude 모양 훅 이름(겹침 없이): 디스패처 줄을 다는 훅들. 하네스 구현이 쓴다 */
export const CLAUDE_HOOK_EVENTS: readonly string[] = [...new Set(Object.values(CLAUDE_EVENTS))];

/** 경로 칸으로 받는 도구(Claude Edit·MultiEdit·Write의 file_path, NotebookEdit의 notebook_path) */
export function pathsOfFileArgs(ti: ToolInput): string[] {
  if (!ti || typeof ti !== "object") return [];
  const o = ti as { file_path?: unknown; notebook_path?: unknown };
  const f = o.file_path ?? o.notebook_path;
  return typeof f === "string" && f ? [f] : [];
}

/** 패치 글로 받는 도구(Codex apply_patch: tool_input.command): 머리 줄 *** Add·Update·Delete File:, *** Move to:의 경로 */
export function pathsOfPatch(ti: ToolInput): string[] {
  const o = (ti && typeof ti === "object" ? ti : {}) as { command?: unknown };
  const texts = typeof ti === "string" ? [ti] : [o.command].flat();
  const text = texts.filter((x): x is string => typeof x === "string").join("\n");
  return [...text.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm)].map((m) => (m[1] ?? "").trim()).filter(Boolean);
}

/** 고칠 파일 경로들: 처음 경로를 낸 읽기가 이긴다. 아무도 못 읽으면 빈 목록(고치는 도구가 아니거나 모르는 모양) */
export function editTargets(ti: ToolInput): string[] {
  for (const read of [pathsOfFileArgs, pathsOfPatch]) {
    const ps = read(ti);
    if (ps.length) return ps;
  }
  return [];
}

/** Claude 모양 입력 → 사실. 자리 뿌리는 훅 명령이 둔 CLAUDE_PROJECT_DIR(Codex는 디스패처가 둔다), 없으면 cwd */
export function factsOfClaudeShape(moment: Moment, input: unknown, env: Readonly<Record<string, string | undefined>>): HookFacts {
  const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const ti = i.tool_input as Record<string, unknown> | undefined;
  const cwd = str(i.cwd);
  const facts: HookFacts = { moment, root: env.CLAUDE_PROJECT_DIR || cwd || "" };
  const session = str(i.session_id) ?? (env.NEURON_SESSION || undefined); // 하네스가 환경에 둔 세션 id는 runtimeOf가 그 하네스 줄(sessionEnv)로 더한다
  if (session) facts.session = session;
  if (cwd) facts.cwd = cwd;
  const source = str(i.source);
  if (source) facts.source = source;
  const edits = editTargets(ti);
  if (edits.length) facts.edits = edits;
  const shell = ti && typeof ti === "object" && !edits.length ? str(ti.command) : undefined;
  if (shell) facts.shell = shell;
  const prompt = str(i.prompt);
  if (prompt) facts.prompt = prompt;
  const file = str(i.file_path);
  if (file) facts.loaded = { file, reason: str(i.load_reason) ?? "", ...(str(i.trigger_file_path) ? { trigger: str(i.trigger_file_path) } : {}) };
  if (i.stop_hook_active === true) facts.again = true;
  return facts;
}

/** 결과 → Claude 모양 출력. 고치기·도구 쓰기 직전의 막기는 지금 모양(permissionDecision)과 옛 모양(decision)을 함께 낸다(디스패처가 여러 저장소 출력을 합칠 때 옛 모양을 읽는다) */
export function outputOfClaudeShape(moment: Moment, result: HookResult): string | null {
  const hookEventName = CLAUDE_EVENTS[moment];
  if (result.kind === "block") {
    const pre = moment === "before-edit" || moment === "before-tool";
    return JSON.stringify({ decision: "block", reason: result.reason, ...(pre ? { hookSpecificOutput: { hookEventName, permissionDecision: "deny", permissionDecisionReason: result.reason } } : {}) });
  }
  if (result.kind === "context") return JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: result.text } });
  return null;
}

/** 사실 → Claude 모양 입력(factsOfClaudeShape를 거꾸로): 스스로 시험이 훅을 하네스처럼 부를 때 쓴다 */
export function inputOfClaudeShape(f: HookFacts): string {
  const tool = f.edits?.length ? { tool_name: "Edit", tool_input: { file_path: f.edits[0] } } : f.shell ? { tool_name: "Bash", tool_input: { command: f.shell } } : {};
  return JSON.stringify({
    hook_event_name: CLAUDE_EVENTS[f.moment],
    ...(f.session ? { session_id: f.session } : {}),
    cwd: f.cwd ?? f.root,
    ...(f.source ? { source: f.source } : {}),
    ...tool,
    ...(f.prompt ? { prompt: f.prompt } : {}),
    ...(f.loaded ? { file_path: f.loaded.file, load_reason: f.loaded.reason, ...(f.loaded.trigger ? { trigger_file_path: f.loaded.trigger } : {}) } : {}),
    ...(f.again ? { stop_hook_active: true } : {}),
  });
}

/** Claude 모양 출력 → 막기·싣는 글(outputOfClaudeShape를 거꾸로). 빈 출력은 아무것도 아님, JSON이 아니면 그 글을 싣는 글로 본다(Claude가 시작 훅의 맨 글을 싣듯) */
export function readClaudeShapeOutput(stdout: string): { block?: string; context?: string } {
  const t = stdout.trim();
  if (!t) return {};
  try {
    const o = JSON.parse(t) as { decision?: string; reason?: string; hookSpecificOutput?: { additionalContext?: string; permissionDecision?: string; permissionDecisionReason?: string } };
    const h = o.hookSpecificOutput;
    if (o.decision === "block" || h?.permissionDecision === "deny") return { block: o.reason ?? h?.permissionDecisionReason ?? "" };
    return h?.additionalContext ? { context: h.additionalContext } : {};
  } catch {
    return { context: t };
  }
}

/**
 * 고른 하네스의 번역(contracts/harness HarnessRuntime) 하나: 입구는 harnessOf로 고른 하네스의 번역만 부르고, 어느 모양인지 모른다.
 * table은 깐 하네스 표(조립이 준 것, 입구에는 HARNESS_TABLE로 실린다). Claude 모양을 쓰는 하네스는 제 줄에 이 파일의 factsOfClaudeShape·outputOfClaudeShape를 둔다.
 * 표에 없는 하네스는 짐작하지 않고 멈춘다. 0.392.0 앞에는 하네스 이름이 적힌 표가 여기 있었다(조정 전화 대화 efd9925c32c1a7ef9414 차례 3 걸음 2)
 */
export function runtimeOf(harness: string, table: Readonly<Record<string, { factsOf: typeof factsOfClaudeShape; outputOf: typeof outputOfClaudeShape; readonly sessionEnv?: string }>>): { factsOf: typeof factsOfClaudeShape; outputOf: typeof outputOfClaudeShape } {
  const r = Object.prototype.hasOwnProperty.call(table, harness) ? table[harness] : undefined;
  if (!r) throw new Error("이 조립에 없는 하네스의 번역이에요: " + harness);
  // 입력에 세션 id가 없으면 그 하네스가 환경에 둔 것(줄의 sessionEnv)을 쓴다: 번역마다 같은 일을 두지 않게 여기 한 곳에서
  const sessionEnv = r.sessionEnv;
  const factsOf: typeof factsOfClaudeShape = (moment, input, env) => {
    const f = r.factsOf(moment, input, env);
    if (!f.session && sessionEnv && env[sessionEnv]) f.session = env[sessionEnv];
    return f;
  };
  return { factsOf, outputOf: r.outputOf };
}

/**
 * 하네스가 환경 변수로 알려 주는 것(세션 id, 클라우드 세션인가)을 깐 하네스 표의 줄마다 읽는다(sessionEnv·cloud): 위는 하네스 변수 이름을 모르고 이 결과만 본다.
 * 그 자리에서 띄운 하네스 하나만 제 변수를 두니 줄마다 처음 값을 쓴다. cloud는 프록시(환경의 네트워크 시크릿)가 원천 키를 붙이는 세션
 */
export function harnessEnvOf(env: Readonly<Record<string, string | undefined>>, table: Readonly<Record<string, { readonly sessionEnv?: string; readonly cloud?: { readonly env: string; readonly value: string } }>>): { session?: string; cloud: boolean } {
  const rows = Object.values(table);
  const session = rows.map((r) => (r.sessionEnv ? env[r.sessionEnv] : undefined)).find((x) => !!x);
  return { ...(session ? { session } : {}), cloud: rows.some((r) => !!r.cloud && env[r.cloud.env] === r.cloud.value) };
}

/** 세션 id: 바깥이 준 것(NEURON_SESSION)이 먼저, 없으면 하네스가 알려 준 것(깐 하네스 표). 둘 다 없으면 undefined */
export function sessionIdOf(env: Readonly<Record<string, string | undefined>>, table: Parameters<typeof harnessEnvOf>[1]): string | undefined {
  return env.NEURON_SESSION || harnessEnvOf(env, table).session || undefined;
}

/**
 * 훅 기한: 훅을 돌리는 쪽(자리 입구의 훅 돌리기·Codex 디스패처·boot)이 훅마다 "이때 끊는다"(epoch ms)를 이 환경 변수로 준다.
 * 끊긴 훅은 끝 코드가 없어(null) 시작 훅 증거가 서지 않고, 자리는 세션을 띄우지 않는다. 그래서 훅 안에서 바깥(원천)을 기다리는 곳은 모두 이 기한 안에서만 기다리고,
 * 기한이 다 되면 기다리지 않고 받은 것(사본·"받지 못했어요")으로 끝까지 돈다. 기한이 없으면(하네스가 훅을 직접 돌린 때) 지금처럼 제 시간 넘김만 쓴다.
 * 2026-11-15 17:35~18:30Z: 원천 읽기가 느려(요청마다 10초 넘김 × 다시 묻기 셋, 차례로 여러 번) dna.prepare(60초)·session.start(15초)가 끊겨 neuron 세션이 14번 못 떴다(전화 대화 3437c6bb31eabe2fbe7c)

 * @intent principle:code.contain-failure@1
 */
export const HOOK_DEADLINE_ENV = "NEURON_HOOK_DEADLINE";
/** 기한 앞에 남겨 두는 때(ms): 바깥 기다림을 멈춘 뒤 사본으로 세우고 글을 쓰고 끝내는 몫. hookWaitMs 안의 값과 같다(시험이 본다) */
export const HOOK_RESERVE_MS = 5000;

/** 훅을 돌리는 쪽이 훅에 줄 환경(순수, 스스로 완결: 입구에 옮겨 싣는다): 지금부터 시간 한도(초) 뒤가 기한 */
export function hookDeadlineEnvOf(timeoutSec: number, now: number): Record<string, string> {
  const at = String(Math.round(now + timeoutSec * 1000));
  return { NEURON_HOOK_DEADLINE: at, DNA_HOOK_DEADLINE: at }; // 이름은 HOOK_DEADLINE_ENV와 같다(시험이 본다). 두 이름을 다 쓰는 까닭은 hookRunOf
}

/** 환경 변수 값 → 기한(epoch ms). 비었거나 숫자가 아니면 null(기한 없음: 짐작하지 않는다) */
export function hookDeadlineOf(value: string | undefined): number | null {
  const n = Number((value ?? "").trim());
  return value && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * 바깥을 한 번 기다릴 수 있는 때(ms, 0 이상): 제 시간 넘김(maxMs)과 기한까지 남은 때(남겨 둘 몫을 뺀) 가운데 짧은 것. 기한이 없으면 maxMs.
 * 0이면 묻지 않는다(기한이 다 됐다)
 */
export function hookWaitMs(maxMs: number, deadline: number | null, now: number): number {
  if (deadline === null) return maxMs;
  return Math.max(0, Math.min(maxMs, deadline - 5000 - now)); // 5000은 HOOK_RESERVE_MS(시험이 본다)
}

/**
 * 훅 예산: 하네스가 훅을 직접 돌리면(Claude 저장소 설정) 기한을 줄 쪽이 없다. 그래서 세우기가 훅 선언의 시간 한도(Hook.timeoutSec)를 이 환경 변수(초)로 명령 앞에 싣고,
 * 훅은 기한이 없을 때 "프로세스가 뜬 때 + 예산"을 기한으로 쓴다. 기한(HOOK_DEADLINE_ENV)이 있으면 그것이 먼저다(돌리는 쪽이 더 잘 안다).
 * 2026-11-16 재기(작업 문서 fee1dabc): 직접 돈 훅은 기한이 없어 원천을 하네스 한도 끝까지 기다리다 끊겼다
 * @intent principle:code.contain-failure@1
 */
export const HOOK_BUDGET_ENV = "NEURON_HOOK_BUDGET";
/**
 * 먼저 혼자 도는 훅의 표시(Hook.first): 세우기가 명령 앞에 이 이름=1을 싣고, 훅을 함께 돌리는 디스패처가 명령 글에서 읽는다(hook-dispatch hookWavesOf, 시험이 이름을 맞댄다).
 * 명령 앞에 싣는 까닭: Claude 모양 훅 설정에는 훅마다 neuron 칸을 더할 자리가 없고, 명령 글은 하네스가 그대로 돌려준다
 */
export const HOOK_FIRST_ENV = "NEURON_HOOK_FIRST";
/** 훅 선언이 시간 한도를 말하지 않았을 때의 한도(초): 세우기가 하네스 설정에 이 값을 적고, 돌리는 쪽도 같은 값을 쓴다 */
export const HOOK_DEFAULT_SEC = 60;

/**
 * 이 훅 프로세스의 기한(epoch ms, 순수): 받은 기한, 없으면 뜬 때(start) + 받은 예산(초), 없으면 뜬 때 + 제 줄 한도(lineSec, 훅을 차례로 돌리는 쪽이 하네스에 단 한도), 다 없으면 null.
 * 이름은 HOOK_DEADLINE_ENV·HOOK_BUDGET_ENV와 같다(시험이 본다)
 */
export function hookOuterOf(env: Readonly<Record<string, string | undefined>>, start: number, lineSec?: number): number | null {
  const given = hookDeadlineOf(env.NEURON_HOOK_DEADLINE);
  if (given !== null) return given;
  const budget = Number((env.NEURON_HOOK_BUDGET ?? "").trim());
  if (env.NEURON_HOOK_BUDGET && Number.isFinite(budget) && budget > 0) return Math.round(start + budget * 1000);
  return lineSec ? Math.round(start + lineSec * 1000) : null;
}

/**
 * 훅 하나를 돌릴 때(순수): 제 한도(초)와 바깥 기한(outer) 가운데 먼저 오는 것까지. 훅에 줄 환경(기한)과 끊을 때(ms)를 같이 낸다.
 * 바깥 기한이 이미 다 됐으면 null(돌리지 않는다: 돌려도 바깥이 끊어 끝 코드 없이 사라진다). 훅을 차례로 돌리는 쪽(디스패처·자리 입구·boot)이 모두 이 하나로 정한다
 * 훅에는 기한을 두 이름으로 준다: 돌릴 훅이 옛 이름만 읽는 판이면, 물려받은 옛 이름의 낡은 기한이 새 기한을 이긴다(contracts/env-names SEAT_ENV와 같은 까닭)
 * @intent principle:code.contain-failure@1
 */
export function hookRunOf(timeoutSec: number, outer: number | null, now: number): { ms: number; env: Record<string, string> } | null {
  const own = timeoutSec * 1000;
  const ms = Math.round(outer === null ? own : Math.min(own, outer - now));
  const at = String(Math.round(now + ms));
  return ms > 0 ? { ms, env: { NEURON_HOOK_DEADLINE: at, DNA_HOOK_DEADLINE: at } } : null; // 이름은 HOOK_DEADLINE_ENV와 같다(시험이 본다)
}

/** 바깥 기한이 다 돼 돌리지 않은 훅의 출력(Claude 모양): 조용히 빠지지 않고 덧붙일 글로 알린다 */
export function hookSkippedOutput(event: string, hook: string): string {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: "neuron 훅 " + hook + "을 이번 " + event + "의 기한이 다 돼 돌리지 않았어요(앞 훅들이 한도를 다 썼어요). 이 훅의 지킴은 이번에 돌지 않았어요." } });
}

/** 훅을 차례로 돌리는 쪽(디스패처·자리 입구·boot)이 입구 스크립트에 싣는 함수(서로 부른다: 같이 싣는다) */
export const HOOK_RUN_FUNCTIONS = [hookDeadlineOf, hookOuterOf, hookRunOf, hookSkippedOutput] as const;
/** 런타임 입구(agent.mjs·session.mjs)에 싣는 함수 */
export const HOOK_IO_FUNCTIONS = [pathsOfFileArgs, pathsOfPatch, editTargets, factsOfClaudeShape, outputOfClaudeShape, runtimeOf, harnessEnvOf, sessionIdOf, hookDeadlineEnvOf, hookDeadlineOf, hookWaitMs, hookOuterOf, hookRunOf, hookSkippedOutput] as const;
