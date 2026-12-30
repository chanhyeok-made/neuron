/**
 * 훅 층. 추상은 둘이다: 에이전트를 모르는 neuron 훅 표(모듈이 내는 Hook[], 가운데 때 이름)와, 그 표에서 이벤트·도구에 맞는 훅을 골라 돌리고 결과를 하나로 합치는 디스패처(이 파일).
 * 어댑터는 세 갈래다. 에이전트: Claude는 표를 설정에 그대로 단다(hook-settings), Codex는 이벤트마다 고정 명령 하나로 디스패처를 부른다(agents-md).
 * 자리: 저장소 층에 달거나, 저장소 위에서 뜨는 세션을 위해 사용자 층에 옮겨 단다(hoist). 허락: Codex 사용자 층의 믿기 허락을 기록한다(hoist의 codexTrustEditOf).
 * 디스패처가 있는 까닭: Codex는 훅 명령 글마다 사람의 믿기 허락(해시)이 있어야 돌린다. 새 판이 훅을 더하거나 바꾸면 허락을 다시 받기 전까지 그 훅은 조용히 안 돈다
 * (클라우드는 설정 스크립트의 hoist가 세션마다 다시 허락하지만, 사람이 쓰는 기기는 그런 때가 없다). 표는 스크립트 안에 실려 판마다 바뀌어도 명령 글은 그대로다.
 * 사람이 단 훅은 hooks.json에 그대로 둔다(그 허락은 사람 몫). Claude는 허락이 없어 디스패처를 거치지 않는다
 * @intent rule:neuron.checks-guard@1 principle:code.ports-adapters@1
 */
import type { HookEntry } from "./hook-settings";
import { hoistFree, MANAGED } from "./hook-settings";
import { PLACE_DIR } from "../../contracts/place";
export { DISPATCH_TIMEOUT } from "./hook-settings";

export const HOOK_FILE = `${PLACE_DIR}/hook.mjs`;

/**
 * 훅마다의 끝을 돌려 달라는 표시(환경 변수, 값 "1"): 자리 입구가 Codex 훅 디스패처를 부를 때만 준다.
 * 디스패처는 이 표시를 받으면 합친 글 대신 안의 훅마다의 끝(이름·끝 코드·글)을 HOOK_ENDS_KEY 한 칸에 싣고, 입구가 그 끝들로 합치고 시작 훅 증거를 가른다(contracts/start-proof startedToEnd).
 * Codex가 디스패처를 바로 부를 때는 이 표시가 없어 합친 글을 그대로 낸다(Codex가 읽는 모양은 바뀌지 않는다).
 * 까닭: 디스패처는 안의 훅이 실패해도 합쳐 0으로 끝나서, 입구가 끝 코드로 "모두 끝까지 돌았다"를 가를 수 없어 Codex 손의 시작 증거가 꺼져 있었다
 * (조정 2026-11-23 전화 대화 7bdaac816be30acf6b7b 차례 1: 꼭지 5 훈련에서 Codex 줄로 뜬 marketing 세션에 start_proof가 없었다)
 */
export const HOOK_ENDS_ENV = "NEURON_HOOK_ENDS";
/** 디스패처가 끝들을 싣는 칸 */
export const HOOK_ENDS_KEY = "dnaHookEnds";

/**
 * 디스패처가 낸 글 → 안의 훅마다의 끝(순수, 스스로 완결: 입구에 옮겨 싣는다). 끝들 칸이 없거나 모양이 틀리면 null(짐작하지 않는다)
 */
export function hookEndsOf(text: string): { code: number | null; out: string; err: string; hook: string }[] | null {
  let j: unknown;
  try { j = JSON.parse(String(text).trim()); } catch { return null; }
  const ends = j && typeof j === "object" ? (j as Record<string, unknown>)["dnaHookEnds"] : undefined; // HOOK_ENDS_KEY와 같다(시험이 본다)
  if (!Array.isArray(ends)) return null;
  const ok = (ends as Record<string, unknown>[]).every((e) => !!e && typeof e === "object" && (e.code === null || Number.isInteger(e.code)) && typeof e.out === "string" && typeof e.err === "string" && typeof e.hook === "string");
  return ok ? (ends as { code: number | null; out: string; err: string; hook: string }[]) : null;
}

export type DispatchHook = { matcher?: string; command: string; async?: boolean; timeout?: number };
export type DispatchTable = Record<string, DispatchHook[]>;

/** 훅 설정(Claude 모양)을 neuron 훅 표와 사람이 단 나머지로 가른다 */
export function splitManaged(all: Readonly<Record<string, readonly HookEntry[]>>): { table: DispatchTable; rest: Record<string, HookEntry[]> } {
  const table: DispatchTable = {};
  const rest: Record<string, HookEntry[]> = {};
  for (const [event, entries] of Object.entries(all)) {
    for (const e of entries) {
      const mine = e.hooks.filter((h) => MANAGED.test(h.command));
      const other = e.hooks.filter((h) => !MANAGED.test(h.command));
      for (const h of mine) (table[event] ??= []).push({ ...(e.matcher ? { matcher: e.matcher } : {}), command: hoistFree(h.command), ...(h.async ? { async: true } : {}), ...(h.timeout ? { timeout: h.timeout } : {}) });
      if (other.length) (rest[event] ??= []).push({ ...e, hooks: other });
    }
  }
  return { table, rest };
}

/**
 * 이 이벤트의 훅 입력에 맞는 훅. matcher를 무엇에 맞대는지는 이벤트가 정한다(Claude 훅 모양: 도구 때는 도구 이름, 규칙 글이 실린 때는 실린 까닭, 세션 시작은 시작 갈래 …).
 * 맞댈 칸이 없는 때(Stop·UserPromptSubmit 등)는 Claude처럼 matcher를 보지 않는다. 빈 matcher와 *는 모두.
 * 예전엔 늘 도구 이름에 맞대어 InstructionsLoaded(matcher가 실린 까닭)가 한 번도 돌지 않았다(2026-11-08 시험표: loaded 기록 없음).
 * 스스로 완결된 함수다: 디스패처에 글로 옮겨 싣는다
 */
export function pickHooks(table: Readonly<Record<string, readonly DispatchHook[]>>, event: string, input: unknown): DispatchHook[] {
  const field = ({ PreToolUse: "tool_name", PostToolUse: "tool_name", PostToolUseFailure: "tool_name", PermissionRequest: "tool_name", InstructionsLoaded: "load_reason", SessionStart: "source", SessionEnd: "reason", PreCompact: "trigger", Notification: "notification_type", SubagentStart: "agent_type", SubagentStop: "agent_type" } as Record<string, string>)[event];
  const subject = field && input && typeof input === "object" ? (input as Record<string, unknown>)[field] : undefined;
  return (table[event] ?? []).filter((h) => {
    if (!h.matcher || h.matcher === "*" || !field) return true;
    if (typeof subject !== "string") return false;
    try { return new RegExp("^(?:" + h.matcher + ")$").test(subject); } catch { return false; }
  });
}

/**
 * 한 때에 돌 훅들을 물결로 나눈다(순수, 스스로 완결: 입구에 옮겨 싣는다). 자리 파일을 바꿀 수 있는 훅(명령 앞 NEURON_HOOK_FIRST=1, Hook.first)은 받은 차례대로 하나씩 먼저,
 * 나머지는 한 물결로 함께 돈다. 물결마다 훅의 차례(받은 목록의 자리)를 돌려준다(결과는 돌리는 쪽이 받은 차례로 다시 늘어놓는다).
 * 함께 도는 까닭: 하네스는 한 때의 훅을 함께 돌리는데(Claude Code) 디스패처가 하나씩 돌려, 서로 기다릴 것 없는 시작 훅들의 원천 읽기가 줄지어 쌓였다
 * (2026-11-26 자리 기록: 사본이 따뜻한데도 시작 훅 셋이 원천을 차례로 6번 읽어 약 1.3초, 전화 대화 56be89deb4e207daa3f5 차례 13).
 * 이름은 HOOK_FIRST_ENV와 같다(시험이 본다)
 * @until 2027-03-31 옛 판이 세운 훅 표가 없으면 옛 이름 DNA_HOOK_FIRST를 알아보는 것을 걷는다(contracts/env-names와 함께)
 */
export function hookWavesOf(commands: readonly string[]): number[][] {
  // 옛 판이 세운 훅 표에는 옛 이름이 적혀 있다: 명령 글에서 읽어 takeNewEnvNames가 옮겨 주지 않으니 여기서 둘 다 알아본다
  const first = /(?:^|\s)(?:NEURON|DNA)_HOOK_FIRST=1\s/;
  const lone: number[] = [], rest: number[] = [];
  commands.forEach((c, i) => (first.test(String(c)) ? lone : rest).push(i));
  return [...lone.map((i) => [i]), ...(rest.length ? [rest] : [])];
}

/**
 * 훅 명령 → 훅 이름(순수, 스스로 완결: 입구에 옮겨 싣는다). 재기에 싣는 이름이라 명령 글은 남기지 않고, neuron이 세운 스크립트의 자리와 문만 본다:
 * `<자리 폴더>/<묶음>/<파일>.mjs|sh <문>`이면 `<묶음>.<문>`, `<자리 폴더>/<파일>.mjs <문>`이면 `<파일>.<문>`(문 앞의 `owned`·`sh -c` 같은 문은 건너 마지막 스크립트를 본다). 아니면 other.
 * 예: `.neuron/agent.mjs owned .neuron/docs/docs-hook.sh session-start` → docs.session-start, `.neuron/dna.mjs prepare --hook` → dna.prepare
 */
export function hookIdOf(command: string): string {
  // 자리 폴더 이름(새 것·옛 것): 스스로 완결이라 값을 가져오지 못해 여기 적고, 시험이 contracts/place PLACE_DIRS와 맞댄다
  const all = [...String(command).matchAll(/\.(?:neuron|dna)\/(?:([a-z][a-z0-9-]*)\/)?([a-z][a-z0-9-]*)\.(?:mjs|sh)["']?\s+([a-z][a-z0-9-]*)/g)];
  const last = all[all.length - 1];
  if (!last) return "other";
  const id = (last[1] ?? last[2]) + "." + last[3];
  return /^[a-z][a-z0-9.-]{0,60}$/.test(id) ? id : "other";
}

/**
 * 훅들의 결과를 하나로(스스로 완결된 함수). 막음(decision block, 종료 코드 2)이 하나라도 있으면 까닭을 모아 막고, 아니면 덧붙일 글(additionalContext)을 모은다.
 * 띄우지 못한 명령(126·127)은 알리는 글로 싣는다. 맨 글(JSON이 아닌 출력)은 세션 시작·사람이 말한 때만 덧붙일 글로 본다(Claude·Codex가 그때만 맨 글을 싣는다). 낼 것이 없으면 null.
 * 덧붙일 글은 빈 줄로 나눈 문단마다 처음 나온 것만 둔다(차례는 그대로)
 * @intent principle:meta.lean-context@2
 */
/** 훅 출력 하나가 막았나: 끝 코드 2(까닭 stderr, 비면 막지 않음), decision block, PreToolUse의 permissionDecision deny. 막았으면 까닭 글(빌 수 있음), 아니면 null. 합치기와 재기가 같이 쓴다 */
export function blockOf(o: { code: number | null; out: string; err: string }): string | null {
  if (o.code === 2) return o.err.trim() || null;
  if (o.code === 126 || o.code === 127) return null;
  try {
    const j = JSON.parse(o.out.trim()) as { decision?: unknown; reason?: unknown; hookSpecificOutput?: { permissionDecision?: unknown; permissionDecisionReason?: unknown } } | null;
    if (j && typeof j === "object") {
      if (j.decision === "block") return typeof j.reason === "string" ? j.reason : "";
      const h = j.hookSpecificOutput;
      if (h?.permissionDecision === "deny") return typeof h.permissionDecisionReason === "string" ? h.permissionDecisionReason : "";
    }
  } catch {}
  return null;
}

/** 막은 훅의 이름(hookIdOf, 겹치면 한 번). 이름 없는 출력은 other */
export function blockedHooks(outs: readonly { code: number | null; out: string; err: string; hook?: string }[]): string[] {
  return [...new Set(outs.filter((o) => blockOf(o) !== null).map((o) => o.hook ?? "other"))];
}

export function mergeHookOutputs(event: string, outs: readonly { code: number | null; out: string; err: string }[]): string | null {
  const blocks: string[] = [];
  const context: string[] = [];
  const plain = event === "SessionStart" || event === "UserPromptSubmit";
  for (const o of outs) {
    const why = blockOf(o);
    if (why !== null) blocks.push(why);
    if (o.code === 2) continue;
    // 셸이 명령을 띄우지 못함(126 실행 못 함·127 없음): 조용히 지나가지 않고 알린다(막지는 않는다: 훅이 없어진 것을 세션이 고칠 수 있게)
    if (o.code === 126 || o.code === 127) { context.push("neuron 훅을 띄우지 못했어요(끝 코드 " + o.code + (o.err.trim() ? ": " + o.err.trim().split("\n")[0] : "") + "). 이 훅의 지킴은 이번에 돌지 않았어요: 세우기(prepare)로 훅 파일을 다시 세우고, 그래도 없으면 사람에게 알려요"); continue; }
    const text = o.out.trim();
    if (!text) continue;
    let j: { decision?: unknown; reason?: unknown; hookSpecificOutput?: { additionalContext?: unknown } } | null = null;
    try { j = JSON.parse(text); } catch {}
    if (j && typeof j === "object") {
      const add = j.hookSpecificOutput?.additionalContext;
      if (typeof add === "string" && add) context.push(add);
    } else if (plain) context.push(text);
  }
  // 여러 자리가 같은 글(기기·세션에 걸린 알림, 같은 프로젝트의 메모리, 작업 기록 안내)을 내면 문단마다 한 번만 싣는다.
  // 글 통째로만 견주면 자리마다 다른 한 줄(사본의 나이)이 붙어 같은 메모리가 저장소 수만큼 실렸다(2026-11-12 저장소 둘 붙은 Claude 프로젝트 스레드)
  if (blocks.length) {
    const reason = [...new Set(blocks.filter(Boolean))].join("\n\n");
    // PreToolUse의 현재 막음 모양을 보존한다: 외부 훅처럼 deny만 내는 훅도 기기·자리 디스패처를 지나 실제 도구 실행을 막아야 한다.
    return JSON.stringify({ decision: "block", reason, ...(event === "PreToolUse" ? { hookSpecificOutput: { hookEventName: event, permissionDecision: "deny", permissionDecisionReason: reason } } : {}) });
  }
  const paras: string[] = [];
  for (const c of context) for (const p of c.split(/\n[ \t]*\n/)) { const t = p.trim(); if (t && !paras.includes(t)) paras.push(t); }
  if (paras.length) return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: paras.join("\n\n") } });
  return null;
}


/**
 * 이어 연 창(resume·fork)의 시작 글에서 이 창에 이미 실은 덩이를 뺀다(순수, 스스로 완결: 입구에 옮겨 싣는다).
 * 덩이는 `## ` 머리 문단부터 다음 머리 앞까지(메모리 색인처럼 머리 아래 글은 한 덩이), 머리 앞의 문단은 문단 하나씩이다. 덩이 안이 하나라도 바뀌면 덩이째 다시 싣는다(머리 없는 조각이 실리지 않게).
 * fresh(새 창: 새 세션·비우기·압축, 까닭을 모를 때도)면 모두 싣고 실은 것을 새로 적는다. 이어 연 창이면 seen에 없는 덩이만 싣고, 뺀 덩이가 있으면 한 줄로 밝힌다(몰래 빼지 않는다).
 * seen은 덩이 글의 지문(FNV-1a 32비트 16진수)이고 새로 적을 지문을 돌려준다. 이어 띄울 때마다 같은 메모리·안내가 창에 한 벌씩 쌓여
 * 그 뒤 모든 부름이 다시 읽었다(2026-11-30 세션 기록: 이어 띄운 차례마다 약 7.8천 토큰, 전화 대화 770d7e7a729a9d159d2d 차례 1)
 * @intent principle:meta.lean-context@2
 */
export function windowStartText(text: string, seen: readonly string[], fresh: boolean): { text: string; seen: string[] } {
  const fnv = (s: string) => { let h = 0x811c9dc5; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
  const units: string[] = [];
  let inHead = false;
  for (const p of String(text).split(/\n[ \t]*\n/)) {
    const t = p.trim();
    if (!t) continue;
    if (/^##\s/.test(t)) { units.push(t); inHead = true; }
    else if (inHead) units[units.length - 1] += "\n\n" + t;
    else units.push(t);
  }
  const keys = units.map(fnv);
  if (fresh) return { text: units.join("\n\n"), seen: [...new Set(keys)] };
  const had = new Set(seen);
  const kept = units.filter((_, k) => !had.has(keys[k]!));
  const dropped = units.length - kept.length;
  const note = dropped ? `이어 연 창이라 이 창에 이미 실은 시작 글 ${dropped}덩이(메모리·안내 등)는 다시 싣지 않았어요: 위의 첫 시작 글을 그대로 봐요.` : "";
  return { text: [...kept, ...(note ? [note] : [])].join("\n\n"), seen: [...new Set([...seen, ...keys])].slice(-200) };
}

/** 훅 입력의 지문(순수, 스스로 완결: 입구에 옮겨 싣는다): FNV-1a 32비트 16진수 8자. 내용은 싣지 않고 같은 입력을 묶는 데만 쓴다 */
export function inputPrintOf(text: string): string {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/**
 * 한 때의 훅 결과를 옛 표와 새 표(그림자 표, hook-items HOOK_SHADOW_FILE)로 판정한다(순수, 스스로 완결: 입구에 옮겨 싣는다). 걸음 6b 나란히: 새 표는 판정만, 막지 않는다.
 * 새 표의 항목은 꾸러미 안 판정(builtin)이라 같은 코드를 다시 돌리지 않고 옛 결과를 그대로 받되, 두 곳에서 갈린다:
 * 그 훅에 맞는 항목이 없으면 새 표는 그 훅을 돌리지 않는다(다름), 항목이 막지 못한다(mayBlock false)고 적었는데 막았으면 새 표는 그 막음을 버린다(버림, 다름).
 * 판정 없는 훅(표에 없는 이름)은 두 표에서 같다. 표가 틀렸거나 판정 훅이 하나도 없으면 null(견줄 것이 없다)
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
export function judgedOf(outs: readonly { hook?: string; blocked: boolean }[], table: unknown): { judges: string[]; moments: string[]; verdict: "block" | "none"; shadow: "block" | "none"; blocked: string[]; differ: string[]; dropped: string[] } | null {
  const hooks = table && typeof table === "object" ? (table as { hooks?: unknown }).hooks : undefined;
  if (!hooks || typeof hooks !== "object") return null;
  const judges: string[] = [], moments: string[] = [], blocked: string[] = [], differ: string[] = [], dropped: string[] = [];
  let shadowBlocks = false;
  for (const o of outs) {
    const name = o.hook ?? "other";
    if (o.blocked && !blocked.includes(name)) blocked.push(name);
    const rows = Object.hasOwn(hooks, name) ? (hooks as Record<string, unknown>)[name] : undefined;
    if (!Array.isArray(rows) || !rows.length) { if (o.blocked) shadowBlocks = true; continue; }
    for (const r of rows as { judge?: unknown; moment?: unknown; item?: unknown; mayBlock?: unknown }[]) {
      if (typeof r?.judge === "string" && !judges.includes(r.judge)) judges.push(r.judge);
      if (typeof r?.moment === "string" && !moments.includes(r.moment)) moments.push(r.moment);
    }
    const typed = rows as { item?: unknown; mayBlock?: unknown }[];
    if (typed.some((r) => typeof r?.item !== "string")) { if (!differ.includes(name)) differ.push(name); continue; }
    if (o.blocked && typed.some((r) => r?.mayBlock !== true)) { if (!dropped.includes(name)) dropped.push(name); if (!differ.includes(name)) differ.push(name); continue; }
    if (o.blocked) shadowBlocks = true;
  }
  if (!judges.length) return null;
  return { judges, moments, verdict: blocked.length ? "block" : "none", shadow: shadowBlocks ? "block" : "none", blocked, differ, dropped };
}
