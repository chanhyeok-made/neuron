/**
 * Claude 모양의 훅 설정(hooks 칸): Claude Code와 Codex가 같은 모양을 읽는다. neuron이 세운 훅은 명령으로 알아본다(MANAGED): 그것만 지우고 다시 달아, 사람이 단 훅은 그대로 둔다
 */
import type { Need } from "../../contracts/harness";
import type { Hook, HookEvent } from "./setup";
import type { Json } from "./text";
import { NEURON_CLI } from "../../contracts/cli";
import { PLACE_DIRS, PLACE_MARKERS } from "../../contracts/place";

import { CLAUDE_EVENTS, HOOK_BUDGET_ENV, HOOK_DEFAULT_SEC, HOOK_FIRST_ENV, HOOK_RESERVE_MS } from "./hook-io";
export { CLAUDE_EVENTS };
/**
 * neuron이 하네스에 다는 훅 줄 하나의 한도(초, 하네스 공통 한 값): 저장소 디스패처 한 줄(Codex .dna/hook.mjs)과 기기 디스패처 줄(사용자 설정)이 모두 이 한도로 달리고,
 * 그 안에서 한 때의 훅들이 돈다(Claude 디스패처는 먼저 도는 훅 뒤에 나머지를 함께, Codex 디스패처는 차례로). 글이 바뀌지 않게 고정하고, 훅마다의 한도는 디스패처가 지킨다.
 * 한 때의 훅들의 한도 합은 이것을 넘지 못한다(settingsHooks가 막는다: 차례로 도는 디스패처의 가장 긴 경우)
 * @intent principle:code.contain-failure@1
 */
export const DISPATCH_TIMEOUT = 900;
/**
 * 이 모양을 읽는 하네스 하나가 어댑터에서 넘기는 것(포트): 줄 수 있는 사실(provides), 파일을 고치는 도구 이름(before-edit·after-edit의 matcher), 셸 도구 이름(needs shell인 도구 훅의 matcher).
 * 이 층은 하네스 이름도 도구 이름도 모르고, 훅이 바라는 사실과 어댑터가 주는 사실만 맞춘다
 */
export type HookShape = { provides: readonly Need[]; editTools: string; shellTools: string };
const escaped = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 기기 neuron 자리의 옛 폴더 이름(홈/.dna, deviceHomeOf): 이미 적힌 훅 줄을 이것으로 알아보고 걷는다. 새 이름 .neuron은 자리 폴더 이름(PLACE_DIRS)과 같아 거기서 온다 */
const DEVICE_HOME_DIR = ".dna";
/** neuron이 세운 훅 명령의 표시: 모든 훅은 자리 폴더(contracts/place PLACE_DIRS)나 기기 자리의 옛 폴더(DEVICE_HOME_DIR) 아래 스크립트, 아니면 neuron 명령을 부른다 */
export const MANAGED = new RegExp(`/(?:${[...PLACE_DIRS, DEVICE_HOME_DIR].map(escaped).join("|")})/|^(?:${[...new Set([NEURON_CLI, ...PLACE_MARKERS.map((m) => `node ${m}`)])].map(escaped).join("|")}) |^npx dna `);
/** 0.768.0이 `<뿌리>/node .neuron/…`으로 잘못 만든 명령: MANAGED가 알아보지 못해 세울 때마다 쌓였다. 이미 선 자리에서 걷으려고 알아본다 */
const MISMADE = new RegExp(`/node (?:${PLACE_DIRS.map(escaped).join("|")})/`);
const isManaged = (command: string) => MANAGED.test(command) || MISMADE.test(command);
/**
 * 저장소 훅 앞에 붙는 건너뛰기: 사용자 설정에 이 저장소 자리로 옮긴 훅(neuron hoist)이 있으면 그쪽이 돌므로 저장소 훅은 건너뛴다.
 * 옮긴 훅은 늘 돈다: 클라우드 프로젝트 스레드처럼 세션이 저장소 자리에서 떠도 저장소 설정을 읽지 않는 세션이 있어, 옮긴 훅이 "저장소 자리면 건너뛴다"를 쓰면 훅이 하나도 돌지 않았다(2026-11-06 한 소비 저장소).
 * 디스패처와 boot는 hoistFree로 이 앞부분을 떼고 돌린다
 */
export const HOIST_SKIP = 'grep -qsF -e "# dna-hoist:$CLAUDE_PROJECT_DIR\\"" -e "# dna-hoist-dispatch" "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json" || ';

/** 저장소 훅 명령에서 "옮긴 훅이 있으면 건너뛰기"(HOIST_SKIP)를 뗀다: 옮긴 훅과 boot는 그 앞부분 없이 돈다. 디스패처(hook-dispatch)·하네스 구현이 같이 쓴다. 훅 스크립트에 실리므로 바깥 상수를 쓰지 않는다(HOIST_SKIP과 같은 글) */
export function hoistFree(cmd: string): string {
  const skip = hoistSkipOf(cmd);
  return skip ? cmd.slice(skip.length) : cmd;
}

/**
 * 저장소 훅 앞머리의 건너뛰기 글(순수): 지금 글(디스패처 표시도 본다, "dispatch")과 v0.106~0.107의 옛 글(이 자리 표시만 본다, "mark"), 없으면 null(v0.105까지).
 * 길이는 떼어 낼 글자 수. 디스패처(hook-dispatch)·하네스 구현이 같이 쓴다. 훅 스크립트에 실리므로 바깥 상수를 쓰지 않는다(HOIST_SKIP과 같은 글)
 */
export function hoistSkipOf(cmd: string): { kind: "dispatch" | "mark"; length: number } | null {
  const conf = '"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json" || ';
  const now = 'grep -qsF -e "# dna-hoist:$CLAUDE_PROJECT_DIR\\"" -e "# dna-hoist-dispatch" ' + conf, old = 'grep -qsF "# dna-hoist:$CLAUDE_PROJECT_DIR\\"" ' + conf;
  if (cmd.startsWith(now)) return { kind: "dispatch", length: now.length };
  if (cmd.startsWith(old)) return { kind: "mark", length: old.length };
  return null;
}

/** 훅 환경 변수의 이름·값: 셸에 따옴표 없이 실을 수 있는 것만 받는다(모르는 글자는 짐작해 감싸지 않고 멈춘다, principle:data.fail-loudly) */
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/;
const ENV_VALUE = /^[A-Za-z0-9_.,:/@+-]*$/;
/** 훅 환경 변수를 명령 앞에 싣는 글(순수): NAME=값 NAME=값 (뒤에 빈칸 하나). 없으면 빈 글 */
export function envPrefix(env: Hook["env"]): string {
  const xs = Object.entries(env ?? {});
  for (const [k, v] of xs) if (!ENV_NAME.test(k) || !ENV_VALUE.test(v)) throw new Error(`훅 환경 변수 ${k}=${v}를 셸 명령 앞에 실을 수 없어요: 이름은 대문자·숫자·_, 값은 글자·숫자와 _.,:/@+-만 써요`);
  return xs.map(([k, v]) => `${k}=${v} `).join("");
}
/** 훅의 한도(초): 선언한 것, 없으면 기본. 하네스 설정의 timeout과 훅이 받는 예산이 이 한 값에서 나온다 */
const secOf = (h: Hook) => h.timeoutSec ?? HOOK_DEFAULT_SEC;
// 예산(HOOK_BUDGET_ENV): 하네스가 훅을 직접 돌리면 기한을 줄 쪽이 없어, 훅이 뜬 때 + 이 예산을 기한으로 쓴다(디스패처가 돌리면 기한이 먼저다)
// 먼저 혼자 도는 훅(Hook.first)은 그 표시도 명령 앞에 싣는다: 디스패처가 명령 글에서 읽는다
/** 셸에 넣을 생성 코드 루트. 실제 프로젝트 변수는 바꾸지 않는다. */
export const hookRoot = (directory?: string): string => directory ? "'" + directory.replace(/'/g, "'\\''") + "'" : '"$CLAUDE_PROJECT_DIR"';
const command = (h: Hook, directory?: string) => HOIST_SKIP + envPrefix({ ...(h.first ? { [HOOK_FIRST_ENV]: "1" } : {}), ...h.env, [HOOK_BUDGET_ENV]: String(secOf(h)) }) + (h.run.startsWith("npx ") ? h.run : `${hookRoot(directory)}/${h.run}`);

/**
 * 한 때(하네스 훅 이름)에 차례로 도는 훅들의 한도 합(초, 순수): 따로 도는 훅(async)은 세지 않는다. 도구 훅은 matcher가 달라도 한 도구에 모두 맞을 수 있어 다 더한다.
 * 디스패처는 한 때의 훅을 차례로 돌리니, 이 합이 줄 한도(DISPATCH_TIMEOUT)에서 남길 몫을 뺀 것을 넘으면 뒤 훅은 돌지 못한다
 */
export function eventBudgetsOf(hooks: readonly Hook[]): Record<string, { sec: number; hooks: string[] }> {
  const out: Record<string, { sec: number; hooks: string[] }> = {};
  for (const h of hooks) {
    if (h.async) continue;
    const e = (out[CLAUDE_EVENTS[h.event]] ??= { sec: 0, hooks: [] });
    e.sec += secOf(h);
    e.hooks.push(`${h.run}(${secOf(h)}초)`);
  }
  return out;
}
/** 한도 합이 줄 한도를 넘는 때가 있으면 짐작해 줄이지 않고 세우기를 멈춘다(principle:data.fail-loudly): 훅 선언의 timeoutSec을 고친다 */
function checkBudgets(hooks: readonly Hook[]): void {
  const limit = DISPATCH_TIMEOUT - HOOK_RESERVE_MS / 1000;
  const over = Object.entries(eventBudgetsOf(hooks)).filter(([, b]) => b.sec > limit);
  if (over.length) throw new Error(over.map(([e, b]) => `${e} 때 훅들의 한도 합 ${b.sec}초가 줄 한도 ${limit}초(${DISPATCH_TIMEOUT}초에서 남길 몫 ${HOOK_RESERVE_MS / 1000}초를 뺀)를 넘어요: ${b.hooks.join(", ")}. 훅 선언의 timeoutSec을 줄이거나 async로 돌려요`).join("\n"));
}

export type HookEntry = { matcher?: string; hooks: { type: "command"; command: string; async?: boolean; timeout?: number }[] };

const TOOL_EVENTS: readonly HookEvent[] = ["before-tool", "after-tool"];
const EDIT_EVENTS: readonly HookEvent[] = ["before-edit", "after-edit"];
/** 이 하네스가 달 훅: 바라는 사실을 하네스가 모두 줄 때만 */
const ours = (hooks: readonly Hook[], s: HookShape) => hooks.filter((h) => (h.needs ?? []).every((n) => s.provides.includes(n)));
/** 나중에 실린 규칙 글만(세션 시작에 늘 실리는 글은 세지 않는다) */
const LAZY_LOADS = "path_glob_match|nested_traversal";
/** 도구 훅이 붙을 곳을 모르면 짐작하지 않고 멈춘다(모든 도구에 다는 것도, 조용히 빼는 것도 아니다, principle:data.fail-loudly) */
function toolMatcherOf(h: Hook, s: HookShape): string {
  if (h.needs?.includes("shell")) return s.shellTools;
  if (h.tools) return h.tools;
  throw new Error(`${h.by}의 ${h.event} 훅(${h.run})이 붙을 도구를 말하지 않았어요: needs에 shell을 두거나 tools에 도구 이름 무늬를 적어요`);
}
const matcherOf = (h: Hook, s: HookShape) => (EDIT_EVENTS.includes(h.event) ? s.editTools : h.event === "instructions-loaded" ? LAZY_LOADS : TOOL_EVENTS.includes(h.event) ? toolMatcherOf(h, s) : undefined);

export function settingsHooks(current: Json["hooks"], hooks: readonly Hook[], shape: HookShape, directory?: string): Record<string, HookEntry[]> {
  const out: Record<string, HookEntry[]> = {};
  for (const [event, entries] of Object.entries((current ?? {}) as Record<string, HookEntry[]>)) {
    const kept = entries.map((e) => ({ ...e, hooks: e.hooks.filter((h) => !isManaged(h.command)) })).filter((e) => e.hooks.length);
    if (kept.length) out[event] = kept;
  }
  checkBudgets(ours(hooks, shape));
  for (const h of ours(hooks, shape)) {
    const event = CLAUDE_EVENTS[h.event];
    const matcher = matcherOf(h, shape);
    const cmd = command(h, directory);
    // 제 것으로 알아보지 못할 명령을 달면 다음에 세울 때 걷지 못하고 쌓인다: 만들 때 멈춘다(principle:data.fail-loudly)
    if (!MANAGED.test(cmd)) throw new Error(`${h.by}의 ${h.event} 훅(${h.run})은 다음에 세울 때 걷을 수 없어요: run을 자리 폴더(${PLACE_DIRS[0]}/) 아래 파일로 시작해요`);
    const hook = { type: "command" as const, command: cmd, ...(h.async ? { async: true } : {}), timeout: secOf(h) };
    (out[event] ??= []).push({ ...(matcher ? { matcher } : {}), hooks: [hook] });
  }
  return out;
}

