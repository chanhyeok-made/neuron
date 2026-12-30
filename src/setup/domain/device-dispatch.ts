/**
 * 기기 디스패처(순수 함수와 스크립트 글): 하네스 사용자 설정에 단 neuron 훅이 부르는, 어느 저장소에도 기대지 않는 스크립트 하나(기기 neuron 자리/dispatch.mjs).
 * 하는 일은 셋뿐이다: 세션 자리에서 neuron 자리를 찾고, 자리마다 그 자리 입구(`<자리 폴더>/agent.mjs hooks <하네스> <때>`)를 그 자리 판으로 부르고, 결과를 하나로 합친다.
 * 훅 표·판정·하네스 입력 모양은 모른다(자리 입구가 안다). 사용자 설정의 명령 글은 판과 상관없이 늘 같아서, 한 번 달면 저장소를 옮기거나 판을 올려도 다시 달지 않고
 * Codex 믿기 허락(명령 글 해시)도 한 번이면 된다. 기기 neuron 자리는 NEURON_HOME으로 바꿔 격리된 자리(시험·다른 사용자)에서 따로 돈다.
 * 설계 문서 75cd28f9(2026-11-08 결정: 모두 설정으로 정하고, 의존 없이 격리된 환경에서 돈다)
 * @intent principle:code.ports-adapters@1 rule:neuron.checks-guard@1
 */
import { blockOf, DISPATCH_TIMEOUT, mergeHookOutputs, pickHooks } from "./hook-dispatch";
import { HOOK_RUN_FUNCTIONS } from "./hook-io";
import { hookSuppliersProblem } from "../../contracts/hook-suppliers";
import { KEEP_PLACE_MARK, KEEP_PLACE_MARK_LINES, keepPlaceReadyOf, sessionConfigOf } from "../../contracts/session-config";
import { embedFunctions, embedValues, HAND_BOTH_ENV, HOOK_RAW_GLOBAL, TAKE_NEW_ENV, type HarnessScript } from "./script";
import { PLACE_ENTRIES, placeFileOf } from "../../contracts/place";
import { PRODUCT } from "../../contracts/neuron-package";
import { heldStartProofOf, START_OPEN_ENV, START_OPEN_WAIT_MS, START_PROOF_ENV, startProofPath } from "../../contracts/start-proof";

/** 기기 neuron 자리를 바꾸는 환경 변수(없으면 홈/.neuron, 정하는 곳은 script의 deviceHomeOf) */
export const DEVICE_HOME_ENV = "NEURON_HOME";
/** 기기 디스패처 파일 이름(기기 neuron 자리 아래) */
export const DEVICE_DISPATCH_FILE = "dispatch.mjs";
/** 자리 입구의 훅 문: `.dna/agent.mjs hooks <하네스> <때> [async]` */
export const PLACE_HOOKS_MODE = "hooks";
/** 자리 입구가 hooks 문을 안다는 표시(입구 글에 든다). 없으면 옛 판 자리로 보고 그 판의 길로 부른다. 이 파일의 표시 넷(hooks·inline·hook-table·디스패처 판)은 읽을 때 neuron- 이름도 알아본다(판 38부터): 쓰는 이름은 그 디스패처가 모든 기기에 깔린 뒤 바꾼다 */
export const PLACE_HOOKS_MARK = "dna-place-hooks";
/**
 * 스크립트 판: 스크립트 글이 바뀌면 올린다(시험이 글의 지문으로 막는다). 기기엔 낮은 판과 같은 판의 다른 글만 덮어쓴다
 * (판이 섞인 자리들이 저마다 hoist해도 낮은 판이 높은 판을 덮지 않게)
 */
export const DEVICE_DISPATCH_REV = 43;


/** 자리 입구가 같은 프로세스에서 불려도 된다는 표시(입구 글에 든다, 0.663.0부터). 없으면 옛 판 자리로 보고 node를 띄워 부른다 */
export const PLACE_INLINE_MARK = "dna-place-inline";

/**
 * 자리 입구를 따로 띄우지 않고 이 프로세스에서 돌려도 되나(순수, 스스로 완결: 디스패처에 옮겨 싣는다). 부를 자리가 하나이고 그 입구가 표시(dna-place-inline)를 알릴 때만:
 * 입구는 끝에 프로세스를 끝내고(exit) 제 결과를 직접 내므로, 결과를 합칠 자리가 둘 이상이면(위 폴더에서 뜬 세션) 띄운다.
 * 디스패처마다 자리 입구 node가 하나 더 떠 디스패처 하나에 node 2개였다(2026-12-24 Mac 자리 재기, 설계 8c8464b4 걸음 5 결과)
 */
export function placeInline(entryText: string | null, places: number): boolean {
  return places === 1 && entryText !== null && /\/\/ (?:dna|neuron)-place-inline:/.test(entryText);
}

/** 자리 입구가 하네스마다 훅 표 파일을 알리는 표시(입구 글의 한 줄: `// dna-place-hook-table {"<하네스>":{"file":…,"always":[…]}}`) */
export const PLACE_TABLE_MARK = "dna-place-hook-table";

/** 자리 입구 첫머리에 싣는 훅 표 표시 줄(순수): 훅 표를 알린 하네스만 싣는다(HarnessScript.hookTable). 없으면 빈 글 */
export function placeTableLine(scripts: readonly HarnessScript[]): string {
  const t = Object.fromEntries(scripts.flatMap((h) => (h.hookTable ? [[h.harness.id, h.hookTable]] : [])));
  return Object.keys(t).length ? `// ${PLACE_TABLE_MARK} ${JSON.stringify(t)}\n` : "";
}

/**
 * 이 줄에 자리 입구를 띄울 까닭이 없나(순수, 스스로 완결: 디스패처에 옮겨 싣는다). 입구 글의 훅 표 표시가 이 하네스의 표를 알리고, 그 표를 읽어
 * 이 때·이 줄(기다림/async)에 고를 훅이 하나도 없을 때만 true. 표시·표를 못 읽거나 모양이 다르거나 늘 띄우는 때(always)면 false(띄워 입구가 판정·기록한다).
 * 도구 호출 한 번에 줄 넷(PreToolUse·PostToolUse × 기다림·async)마다 디스패처와 자리 입구 node가 하나씩 떠 8개였다(2026-12-23 잰 값, 전화 대화 1b23e7e50d840ca123e3).
 * 고를 훅이 없는 줄에서 자리 입구는 아무것도 쌓지 않으니(돈 훅이 없으면 판정 재기도 없다) 건너도 결과가 같다
 */
export function placeLineIdle(entryText: string | null, harness: string, event: string, bg: boolean, input: unknown, readTable: (file: string) => string | null, pick: typeof pickHooks): boolean {
  const m = /\/\/ (?:dna|neuron)-place-hook-table (\{.*\})\n/.exec(entryText ?? "");
  if (!m?.[1]) return false;
  let hint: { file?: unknown; always?: unknown } | undefined, table: { hooks?: Record<string, unknown> } | null;
  try { hint = JSON.parse(m[1])[harness]; } catch { return false; }
  if (!hint || typeof hint.file !== "string" || !Array.isArray(hint.always) || hint.always.includes(event)) return false;
  const text = readTable(hint.file);
  if (text === null) return false;
  try { table = JSON.parse(text); } catch { return false; }
  const groups = table && typeof table === "object" && table.hooks && typeof table.hooks === "object" ? table.hooks[event] : undefined;
  if (groups === undefined) return true;
  if (!Array.isArray(groups)) return false;
  const rows: { matcher?: string; command: string }[] = [];
  for (const g of groups as { matcher?: unknown; hooks?: unknown }[]) {
    if (!g || typeof g !== "object" || !Array.isArray(g.hooks)) return false;
    for (const h of g.hooks as { async?: unknown }[]) if (!!(h && h.async) === bg) rows.push(typeof g.matcher === "string" ? { matcher: g.matcher, command: "" } : { command: "" });
  }
  return pick({ [event]: rows }, event, input).length === 0;
}

/** 사용자 설정에 다는 명령 글(순수, 판과 상관없이 늘 같다): 절대 경로를 박아 훅이 다른 사용자로 돌아도 찾는다. 끝 표시는 저장소 훅이 비키는 표시(DISPATCH_MARK) */
export function deviceCommand(path: string, harness: string, event: string, bg: boolean): string {
  const shq = (x: string) => "'" + x.split("'").join("'\\''") + "'"; // 훅 스크립트에 실리므로 가져온 이름을 쓰지 않는다(domain/hoist shq와 같은 글)
  return `node ${shq(path)} ${harness} ${event}${bg ? " async" : ""} # dna-hoist-dispatch`;
}

/** 하네스 사용자 설정 모양(Claude 설정의 hooks, Codex hooks.json이 같은 모양) */
type Hook = { type?: string; command?: string; [k: string]: unknown };
type Group = { matcher?: string; hooks?: Hook[]; [k: string]: unknown };
export type HookSettings = { hooks?: Record<string, Group[]>; [k: string]: unknown };

/**
 * 하네스 사용자 설정에 기기 디스패처를 단다(순수, 하네스 공통): 옛 neuron 표시(# dna-hoist…)가 붙은 훅은 모두 지우고(자리마다 옮겨 단 옛 모양도),
 * 줄(lines)마다 기기 디스패처 부르기 하나를 둔다. 사람이 단 훅과 다른 칸은 그대로. 어느 때·기다리는지(bg)·어느 도구에만 띄우는지(matcher, 없으면 모두)는 하네스 어댑터가 정한다.
 * 같은 줄을 다시 달아도 같은 글이 나온다. 훅 스크립트에 실리므로 바깥 이름은 deviceCommand(같이 실린다)뿐이다
 */
export function deviceSettingsOf(user: HookSettings | null, dispatcher: string, harness: string, lines: readonly { event: string; bg: boolean; matcher?: string }[], timeout: number): HookSettings {
  const hooks: Record<string, Group[]> = {};
  for (const [event, groups] of Object.entries(user?.hooks ?? {})) {
    const kept = (Array.isArray(groups) ? groups : []).map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !(typeof h.command === "string" && h.command.includes("# dna-hoist"))) })).filter((g) => g.hooks.length);
    if (kept.length) hooks[event] = kept;
  }
  for (const l of lines) hooks[l.event] = [...(hooks[l.event] ?? []), { ...(typeof l.matcher === "string" ? { matcher: l.matcher } : {}), hooks: [{ type: "command", command: deviceCommand(dispatcher, harness, l.event, l.bg), ...(l.bg ? { async: true } : {}), timeout }] }];
  const out: HookSettings = { ...(user ?? {}) };
  if (Object.keys(hooks).length) out.hooks = hooks;
  else delete out.hooks;
  return out;
}

/** 기기 디스패처 스크립트 글 첫머리의 판 표시에서 판을 읽는다(없거나 못 읽으면 0) */
export function deviceRevOf(text: string | null): number {
  const m = /\/\/ (?:dna|neuron)-device-dispatch rev (\d+)/.exec(text ?? "");
  return m ? Number(m[1]) : 0;
}

/**
 * 세션 자리에서 neuron 자리를 찾는다(순수, 스스로 완결): 세션 설정이 자리(place)를 정했으면 그 자리 하나만(설정 기반, 짐작하지 않는다).
 * 아니면 세션 폴더에서 위로 올라가며 처음 만난 자리 하나, 없으면 세션 폴더 바로 아래 자리 모두(저장소 위 폴더에서 뜬 클라우드 스레드)
 */
export function placesOf(dir: string, configured: string | undefined, isPlace: (d: string) => boolean, children: (d: string) => string[]): string[] {
  if (configured) return isPlace(configured) ? [configured] : [];
  if (!dir) return [];
  for (let d = dir.replace(/\/+$/, "") || "/"; ; d = d.slice(0, d.lastIndexOf("/")) || "/") {
    if (isPlace(d)) return [d];
    if (d === "/") break;
  }
  return children(dir).filter(isPlace);
}

/**
 * 자리 하나를 부를 명령(순수, 스스로 완결): 자리 입구의 hooks 문으로 부른다. hooks 문을 모르는 입구(neuron 0.162.0까지)는 건너뛴다:
 * 그 판의 갈래(Claude dispatch, Codex .dna/hook.mjs)는 2026-12-08에 걷었다(세션을 띄우는 쪽이 띄울 때마다 자리를 새 입구로 다시 세운다고 확인했다).
 * entry는 그 자리 입구(자리 폴더 이름이 판마다 달라 부르는 쪽이 찾는다, contracts/place placeFileOf). 부를 길이 없으면 null(그 자리는 건너뛴다)
 */
export function placeCall(entry: string, entryText: string | null, harness: string, event: string, bg: boolean): string[] | null {
  if (entryText === null || !/(?:dna|neuron)-place-hooks/.test(entryText)) return null;
  return [entry, "hooks", harness, event, ...(bg ? ["async"] : [])];
}

/**
 * keepPlace 세션에서 이 자리 입구의 이 때를 부르지 않고 건너뛰나(순수, 스스로 완결: 디스패처에 옮겨 싣는다). 입구가 keepPlace를 끝까지 지킨다는 표시(dna-keep-place)가 없고
 * 이 때가 시작 훅(SessionStart, 하네스 다섯 모두 이 이름)일 때만 true: 표시 없는 옛 입구의 시작 훅은 keepPlace를 몰라 prepare로 일터의 산출물을 다시 쓴다.
 * 다른 때(지킴 훅 PreToolUse·끝 훅 등)는 그대로 부른다: 그 때 입구가 쓰는 곳은 임시 폴더뿐이고, git status가 .git 색인을 고쳐 쓰는 것은 부를 때 GIT_OPTIONAL_LOCKS=0으로 막는다.
 * ready는 계약의 판정(contracts/session-config keepPlaceReadyOf)이다(전화 대화 7005a23f83fbdd1f6637 차례 17)
 */
export function placeKeepHeld(entryText: string | null, keep: boolean, event: string, ready: (t: string | null) => "yes" | "unknown"): boolean {
  return keep && event === "SessionStart" && ready(entryText) !== "yes";
}

/** 기기 디스패처 스크립트(의존성 없이 돈다). 판 표시 줄이 첫머리 둘째 줄이다(deviceRevOf가 읽는다) */
export function deviceDispatcherScript(bound?: { place: string; entry: string }): string {
  return `#!/usr/bin/env node
// dna-device-dispatch rev ${DEVICE_DISPATCH_REV}
// ${PRODUCT}이 기기에 둔 훅 디스패처(손으로 고치지 않아요, install-hooks가 낮은 판이나 같은 판의 다른 글을 덮어써요): 하네스 사용자 설정의 ${PRODUCT} 훅이 부른다.
// 세션 자리에서 ${PRODUCT} 자리를 찾아 자리마다 그 자리 입구를 그 자리 판으로 부르고 결과를 합친다. 저장소 파일은 자리 찾기 말고는 읽지 않는다
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { argv, env, execPath, stdout } from 'node:process';
${TAKE_NEW_ENV}
${HAND_BOTH_ENV}
${embedValues({ SESSION_CONFIG_ENV: "NEURON_SESSION_CONFIG", PLACE_ENTRIES, HOOK_RAW_GLOBAL, KEEP_PLACE_MARK, KEEP_PLACE_MARK_LINES, START_PROOF_ENV, START_OPEN_ENV, START_OPEN_WAIT_MS })}
${embedFunctions([hookSuppliersProblem, sessionConfigOf, keepPlaceReadyOf, placeKeepHeld, startProofPath, heldStartProofOf, placesOf, placeFileOf, placeCall, placeInline, pickHooks, placeLineIdle, blockOf, mergeHookOutputs, ...HOOK_RUN_FUNCTIONS])}
const [harness = "", event = "", bg = ""] = argv.slice(2);
let raw = "";
try { raw = readFileSync(0, "utf8"); } catch {}
let input = {};
try { input = JSON.parse(raw); } catch {}
const read = (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } };
const dir = env.CLAUDE_PROJECT_DIR || (typeof input.cwd === "string" ? input.cwd : "") || globalThis['process'].cwd();
const cfg = sessionConfigOf(env[SESSION_CONFIG_ENV]);
const bound = ${JSON.stringify(bound ?? null)};
// 자리 입구(자리 폴더 이름이 판마다 다르다: 새 이름 먼저)
const entryOf = (d) => placeFileOf(d, PLACE_ENTRIES, existsSync);
const isPlace = (d) => entryOf(d) !== null;
const children = (d) => { try { return readdirSync(d).sort().map((n) => d.replace(/\\/+$/, "") + "/" + n); } catch { return []; } };
const outs = [];
// 이 줄의 기한: 하네스는 이 줄을 ${DISPATCH_TIMEOUT}초에 끊는다(사용자 설정에 단 한도, 하네스 공통 한 값). 자리들을 차례로 부르니 자리마다 새 한도를 주지 않고
// 이 줄의 기한을 넘긴다: 자리 입구는 그 안에서 훅마다 제 한도와 이 기한 가운데 먼저 오는 것까지 돌린다(hookRunOf). 자리가 둘이면 Stop 한도 합(자리마다 240초)이 줄 한도를 넘었다
const outer = hookOuterOf(env, globalThis['performance'].timeOrigin, ${DISPATCH_TIMEOUT});
// 자리가 일터에 아무것도 쓰지 말라고 했나(keepPlace): 표시 없는 옛 입구의 시작 훅은 건너뛰고, 부르는 입구의 git은 선택 잠금(색인 새로 쓰기)을 끈다
const keep = cfg.kind === "ok" && cfg.config.keepPlace === true;
// 시작 훅을 건너뛴 자리의 증거(contracts/start-proof heldStartProofOf): 띄운 쪽이 증거 자리를 주었으면 입구 대신 쓰고, 답 자리를 주었으면 열쇠가 열릴 때까지 상한까지 기다린다.
// 증거 자리는 일터 밖(띄운 쪽 자리)이다. 쓰다 실패해도 세션을 막지 않는다(입구의 proveStart와 같은 차례)
const proveHeld = async (place) => {
  const p = startProofPath(env[START_PROOF_ENV]);
  if (!p) return;
  let proved = false;
  try {
    let root = place;
    try { root = realpathSync(place); } catch {}
    mkdirSync(dirname(p), { recursive: true });
    const tmp = p + "." + globalThis['process'].pid + "." + globalThis['Date'].now() + ".tmp";
    writeFileSync(tmp, heldStartProofOf({ at: new globalThis['Date']().toISOString(), place: root, harness }));
    renameSync(tmp, p);
    proved = true;
  } catch {}
  const open = startProofPath(env[START_OPEN_ENV]);
  if (!proved || !open) return;
  const until = globalThis['Date'].now() + START_OPEN_WAIT_MS;
  while (!existsSync(open) && globalThis['Date'].now() < until) await new Promise((r) => globalThis['setTimeout'](r, 50));
};
const places = bound ? [bound.place] : placesOf(dir, cfg.kind === "ok" ? cfg.config.place : undefined, isPlace, children);
for (const place of places) {
  const entry = bound ? bound.entry : entryOf(place);
  const entryText = entry ? read(entry) : null;
  const call = entry && placeCall(entry, entryText, harness, event, bg === "async");
  if (!call) continue;
  if (placeKeepHeld(entryText, keep, event, keepPlaceReadyOf)) { await proveHeld(place); continue; }
  // 이 줄에 고를 훅이 없으면 자리 입구(node)를 띄우지 않는다(자리 입구가 알린 훅 표로 본다)
  if (placeLineIdle(entryText, harness, event, bg === "async", input, (f) => read(place.replace(/\\/+$/, "") + "/" + f), pickHooks)) continue;
  const left = Math.round(outer - globalThis['Date'].now());
  if (left <= 0) { outs.push({ code: null, out: hookSkippedOutput(event, "자리 " + place), err: "" }); continue; }
  const placeEnv = { CLAUDE_PROJECT_DIR: place, NEURON_HARNESS: harness, DNA_HARNESS: harness, NEURON_SESSION_DIR: dir, DNA_SESSION_DIR: dir, NEURON_HOOK_DEADLINE: String(Math.round(outer)), DNA_HOOK_DEADLINE: String(Math.round(outer)), ...(keep ? { GIT_OPTIONAL_LOCKS: "0" } : {}) };
  // 자리가 하나이고 입구가 같은 프로세스에서 돌 수 있으면 node를 더 띄우지 않는다: 입구가 제 결과를 내고 프로세스를 끝낸다(placeInline)
  if (placeInline(entryText, places.length)) {
    Object.assign(env, placeEnv);
    globalThis['process'].argv = [execPath, entry, ...call.slice(1)];
    globalThis[HOOK_RAW_GLOBAL] = raw;
    globalThis['process'].chdir(place);
    await import(pathToFileURL(entry).href);
    globalThis['process'].exit(0);
  }
  const r = spawnSync(execPath, call, { cwd: place, env: { ...env, ...placeEnv }, input: raw, encoding: "utf8", timeout: left, maxBuffer: 1 << 24 });
  outs.push({ code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? "") });
}
const o = mergeHookOutputs(event, outs);
if (o) stdout.write(o + "\\n");
`;
}
