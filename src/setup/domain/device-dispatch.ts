/**
 * 기기 디스패처(순수 함수와 스크립트 글): 하네스 사용자 설정에 단 dna 훅이 부르는, 어느 저장소에도 기대지 않는 스크립트 하나(기기 dna 자리/dispatch.mjs).
 * 하는 일은 셋뿐이다: 세션 자리에서 dna 자리를 찾고, 자리마다 그 자리 입구(`<자리 폴더>/agent.mjs hooks <하네스> <때>`)를 그 자리 판으로 부르고, 결과를 하나로 합친다.
 * 훅 표·판정·하네스 입력 모양은 모른다(자리 입구가 안다). 사용자 설정의 명령 글은 판과 상관없이 늘 같아서, 한 번 달면 저장소를 옮기거나 판을 올려도 다시 달지 않고
 * Codex 믿기 허락(명령 글 해시)도 한 번이면 된다. 기기 dna 자리는 DNA_HOME으로 바꿔 격리된 자리(시험·다른 사용자)에서 따로 돈다.
 * 설계 문서 75cd28f9(2026-11-08 결정: 모두 설정으로 정하고, 의존 없이 격리된 환경에서 돈다)
 * @intent principle:code.ports-adapters@1 rule:dna.checks-guard@1
 */
import { blockOf, DISPATCH_TIMEOUT, mergeHookOutputs } from "./hook-dispatch";
import { HOOK_RUN_FUNCTIONS } from "./hook-io";
import { hookSuppliersProblem } from "../../contracts/hook-suppliers";
import { sessionConfigOf } from "../../contracts/session-config";
import { embedFunctions, embedValues } from "./script";
import { PLACE_ENTRIES, placeFileOf } from "../../contracts/place";

/** 기기 dna 자리를 바꾸는 환경 변수(없으면 홈/.dna) */
export const DEVICE_HOME_ENV = "DNA_HOME";
/** 기기 디스패처 파일 이름(기기 dna 자리 아래) */
export const DEVICE_DISPATCH_FILE = "dispatch.mjs";
/** 자리 입구의 훅 문: `.dna/agent.mjs hooks <하네스> <때> [async]` */
export const PLACE_HOOKS_MODE = "hooks";
/** 자리 입구가 hooks 문을 안다는 표시(입구 글에 든다). 없으면 옛 판 자리로 보고 그 판의 길로 부른다 */
export const PLACE_HOOKS_MARK = "dna-place-hooks";
/**
 * 스크립트 판: 스크립트 글이 바뀌면 올린다(시험이 글의 지문으로 막는다). 기기엔 낮은 판과 같은 판의 다른 글만 덮어쓴다
 * (판이 섞인 자리들이 저마다 hoist해도 낮은 판이 높은 판을 덮지 않게)
 */
export const DEVICE_DISPATCH_REV = 21;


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
 * 하네스 사용자 설정에 기기 디스패처를 단다(순수, 하네스 공통): 옛 dna 표시(# dna-hoist…)가 붙은 훅은 모두 지우고(자리마다 옮겨 단 옛 모양도),
 * 줄(lines)마다 기기 디스패처 부르기 하나를 둔다. 사람이 단 훅과 다른 칸은 그대로. 어느 때·기다리는지(bg)는 하네스 어댑터가 정한다.
 * 같은 줄을 다시 달아도 같은 글이 나온다. 훅 스크립트에 실리므로 바깥 이름은 deviceCommand(같이 실린다)뿐이다
 */
export function deviceSettingsOf(user: HookSettings | null, dispatcher: string, harness: string, lines: readonly { event: string; bg: boolean }[], timeout: number): HookSettings {
  const hooks: Record<string, Group[]> = {};
  for (const [event, groups] of Object.entries(user?.hooks ?? {})) {
    const kept = (Array.isArray(groups) ? groups : []).map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !(typeof h.command === "string" && h.command.includes("# dna-hoist"))) })).filter((g) => g.hooks.length);
    if (kept.length) hooks[event] = kept;
  }
  for (const l of lines) hooks[l.event] = [...(hooks[l.event] ?? []), { hooks: [{ type: "command", command: deviceCommand(dispatcher, harness, l.event, l.bg), ...(l.bg ? { async: true } : {}), timeout }] }];
  const out: HookSettings = { ...(user ?? {}) };
  if (Object.keys(hooks).length) out.hooks = hooks;
  else delete out.hooks;
  return out;
}

/** 기기 디스패처 스크립트 글 첫머리의 판 표시에서 판을 읽는다(없거나 못 읽으면 0) */
export function deviceRevOf(text: string | null): number {
  const m = /\/\/ dna-device-dispatch rev (\d+)/.exec(text ?? "");
  return m ? Number(m[1]) : 0;
}

/**
 * 세션 자리에서 dna 자리를 찾는다(순수, 스스로 완결): 세션 설정이 자리(place)를 정했으면 그 자리 하나만(설정 기반, 짐작하지 않는다).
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
 * 자리 하나를 부를 명령(순수, 스스로 완결): hooks 문을 아는 자리는 그 문으로, 옛 판 자리는 그 판이 쓰던 길로(옛 판이 다 지나가면 걷는다).
 * @until 2026-12-15 기기 자리의 입구가 모두 dna-place-hooks를 알면 옛 판 갈래를 걷는다
 * entry는 그 자리 입구(자리 폴더 이름이 판마다 달라 부르는 쪽이 찾는다, contracts/place placeFileOf). 부를 길이 없으면 null(그 자리는 건너뛴다)
 */
export function placeCall(place: string, entry: string, entryText: string | null, harness: string, event: string, bg: boolean, hasFile: (p: string) => boolean): string[] | null {
  if (entryText === null) return null;
  if (entryText.includes("dna-place-hooks")) return [entry, "hooks", harness, event, ...(bg ? ["async"] : [])];
  // 옛 판(0.162.0까지): Claude는 자리 입구의 dispatch, Codex는 자리의 훅 디스패처(.dna/hook.mjs, 비동기 훅은 스스로 떼어 돌린다)
  if (harness === "claude-code") return [entry, "dispatch", event, ...(bg ? ["async"] : [])];
  if (harness === "codex" && !bg && hasFile(place + "/.dna/hook.mjs")) return [place + "/.dna/hook.mjs", event];
  return null;
}

/** 기기 디스패처 스크립트(의존성 없이 돈다). 판 표시 줄이 첫머리 둘째 줄이다(deviceRevOf가 읽는다) */
export function deviceDispatcherScript(bound?: { place: string; entry: string }): string {
  return `#!/usr/bin/env node
// dna-device-dispatch rev ${DEVICE_DISPATCH_REV}
// dna가 기기에 둔 훅 디스패처(손으로 고치지 않아요, install-hooks가 낮은 판이나 같은 판의 다른 글을 덮어써요): 하네스 사용자 설정의 dna 훅이 부른다.
// 세션 자리에서 dna 자리를 찾아 자리마다 그 자리 입구를 그 자리 판으로 부르고 결과를 합친다. 저장소 파일은 자리 찾기 말고는 읽지 않는다
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { argv, env, execPath, stdout } from 'node:process';
${embedValues({ SESSION_CONFIG_ENV: "DNA_SESSION_CONFIG", PLACE_ENTRIES })}
${embedFunctions([hookSuppliersProblem, sessionConfigOf, placesOf, placeFileOf, placeCall, blockOf, mergeHookOutputs, ...HOOK_RUN_FUNCTIONS])}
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
for (const place of (bound ? [bound.place] : placesOf(dir, cfg.kind === "ok" ? cfg.config.place : undefined, isPlace, children))) {
  const entry = bound ? bound.entry : entryOf(place);
  const call = entry && placeCall(place, entry, read(entry), harness, event, bg === "async", existsSync);
  if (!call) continue;
  const left = Math.round(outer - globalThis['Date'].now());
  if (left <= 0) { outs.push({ code: null, out: hookSkippedOutput(event, "자리 " + place), err: "" }); continue; }
  const r = spawnSync(execPath, call, { cwd: place, env: { ...env, CLAUDE_PROJECT_DIR: place, DNA_HARNESS: harness, DNA_SESSION_DIR: dir, DNA_HOOK_DEADLINE: String(Math.round(outer)) }, input: raw, encoding: "utf8", timeout: left, maxBuffer: 1 << 24 });
  outs.push({ code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? "") });
}
const o = mergeHookOutputs(event, outs);
if (o) stdout.write(o + "\\n");
`;
}
