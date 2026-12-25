/**
 * Claude Code 하네스의 훅 올리기(순수 함수와 입구 스크립트 조각): 사용자 설정(~/.claude/settings.json)에 디스패처 줄만 두고, 디스패처가 돌 때 자리의 세운 설정(.claude/settings.local.json, 커밋하지 않는다)의 훅을 그 자리에서 돌린다.
 * 실행 입구(agent.mjs)는 하나이고, 하네스마다 이 파일 같은 한 파일이 제 구현을 싣는다: 입구는 HARNESS_HOOKS 표로 고른 하네스의 것만 부른다(runtimeOf와 같은 모양)
 * @intent principle:code.ports-adapters@1 rule:dna.checks-guard@1
 */

import { CALL_OBSERVATION_ALLOWANCE_ENV, CALL_OBSERVATION_CALLER_FUNCTIONS, CALL_OBSERVATION_CONTEXT_ENV, CLAUDE_EVENTS, CLAUDE_HOOK_EVENTS, CROSS_PLACE_MODES, DISPATCH_TIMEOUT, factsOfClaudeShape, type HarnessRuntime, type HarnessScript, inputOfClaudeShape, outputOfClaudeShape, readClaudeShapeOutput, readVersion, type ToolKind, type TurnLog } from "../../../frame";
import { PRODUCT } from "../../../frame";


/** 세울 때 만드는 지시 파일: Claude Code가 CLAUDE.md와 함께 늘 싣는 개인 파일(0.391.0에 틀 session-files에서 이 구현으로 옮김) */
export const CLAUDE_LOCAL = "CLAUDE.local.md";
/** 세울 때 만드는 Claude 설정(훅·권한): Claude Code가 .claude/settings.json 위에 겹쳐 읽는 개인 설정이고 커밋하지 않는다 */
export const CLAUDE_SETTINGS_LOCAL = ".claude/settings.local.json";

/** 입구 설정(C)에 더하는 것: 디스패처 줄을 달 Claude 훅 이름 */
export const CLAUDE_CODE_CONF = { claudeEvents: CLAUDE_HOOK_EVENTS };

/**
 * 옛 판(v0.107.0까지)의 hoist가 이 저장소 훅을 글 그대로 옮겨 둔 것이 사용자 설정에 있나(순수). 설정 스크립트는 저장소마다 hoist를 부르는데,
 * 옛 판을 건 저장소는 디스패처 뒤에 제 훅을 또 옮겨 적는다. 그 저장소는 디스패처가 건너뛰어 두 번 돌지 않게 한다(2026-11-06 확인 스레드: 그 저장소의 시작 글이 두 번).
 * 디스패처 줄 끝의 표시(# dna-hoist-dispatch # dna-hoist:<root>)는 옛 것으로 치지 않는다. 훅 스크립트에 실리므로 바깥 상수를 쓰지 않는다
 */
export function oldHoisted(userSettings: string, repo: string): boolean {
  const mark = "# dna-hoist:" + repo + '"';
  for (let i = userSettings.indexOf(mark); i >= 0; i = userSettings.indexOf(mark, i + 1)) if (!userSettings.slice(0, i).endsWith("# dna-hoist-dispatch ")) return true;
  return false;
}

/**
 * 훅 명령이 이 자리 입구의 판정 하나를 부르는 꼴인가(순수): 세우기가 만든 꼴(예산 변수 하나 + 자리 루트/입구 + 판정 이름, hook-settings의 command)만 알아보고 { file, mode }를,
 * 다른 꼴(다른 변수가 붙음·셸 글·모르는 입구·모르는 판정)은 모두 null을 돌려준다. 루트는 "$CLAUDE_PROJECT_DIR"(dir로 푼다)나 홑따옴표 폴더(hookRoot)다.
 * 모르는 꼴을 짐작하지 않는다: null이면 부르는 쪽이 지금처럼 셸로 띄운다(principle:data.fail-loudly). 훅 스크립트에 실리므로 내장만 쓴다
 * @intent principle:meta.fix-at-source@1
 */
export function claudeInlineHookOf(command: string, dir: string, entries: readonly string[], modes: readonly string[]): { file: string; mode: string } | null {
  const m = /^DNA_HOOK_BUDGET=\d+ (?:"\$CLAUDE_PROJECT_DIR"|'([^']*)')\/(\S+) ([a-z]+)$/.exec(command.trim());
  if (!m) return null;
  const [, quoted, rel, mode] = m;
  if (!rel || !mode || !entries.includes(rel) || !modes.includes(mode)) return null;
  return { file: (quoted ?? dir).replace(/\/+$/, "") + "/" + rel, mode };
}

/**
 * 디스패처가 이 저장소 훅 하나의 주인인가(순수, 주인 하나). Claude에서 저장소 훅이 도는 길은 넷이다: 디스패처, 옛 판(~0.107) hoist가 사용자 설정에 글 그대로 옮긴 훅,
 * v0.107의 옆 저장소 디스패처(others), 세션이 그 저장소 자리에서 떠 Claude가 직접 읽는 저장소 설정의 훅. 옛 길은 옛 판 코드라 고칠 수 없어서,
 * 디스패처가 다른 길이 이 훅을 돌리는지 보고 비킨다. 그래서 판이 섞여도, 설정 스크립트의 hoist 차례가 어떻든 한 번만 돈다(2026-11-06 결정: 중복은 덧대지 말고 구조로 막는다).
 * user는 사용자 설정 글, skip은 저장소 설정에 적힌 그대로의 명령의 건너뛰기 갈래(틀의 hoistSkipOf(cmd)?.kind, 부르는 쪽이 넘긴다). 훅 스크립트에 실리므로 바깥 이름은 oldHoisted뿐이다
 */
export function dispatcherOwns(user: string, repo: string, projectDir: string, skip: "dispatch" | "mark" | undefined): boolean {
  const marked = (r: string) => user.includes("# dna-hoist:" + r + '"');
  // 옛 판이 글 그대로 옮긴 훅이 이 저장소 훅을 돌린다
  if (oldHoisted(user, repo)) return false;
  // v0.107 옆 저장소 디스패처: 세션 폴더 바로 아래 저장소 가운데, 표시된 저장소(root)가 표시되지 않은 옆 저장소를 돌린다
  const parent = repo.slice(0, repo.lastIndexOf("/"));
  if (projectDir === parent) for (const m of user.matchAll(/# dna-hoist-others:([^"]+)"/g)) if (m[1] !== repo && m[1]!.startsWith(parent + "/") && marked(m[1]!) && !marked(repo)) return false;
  // 세션이 이 저장소 자리에서 떴다: Claude가 저장소 설정의 훅을 직접 돌린다. 그 훅 앞머리가 디스패처를 보고 비키는 판일 때만 디스패처가 돌린다
  if (repo === projectDir) {
    if (skip === "dispatch") return marked(repo) || user.includes("# dna-hoist-dispatch");
    if (skip === "mark") return marked(repo);
    return false;
  }
  return true;
}



/** 입구 스크립트에 실을 순수 함수 */
/** Claude Code 도구 이름 → 종류(하네스 계약 TOOL_KINDS) */
export function claudeToolKind(name: string): ToolKind {
  if (name.startsWith("mcp__")) return "mcp";
  if (/^(Bash|BashOutput|KillShell|Monitor)$/.test(name)) return "bash";
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(name)) return "edit";
  if (/^(Read)$/.test(name)) return "read";
  if (/^(Grep|Glob|LS|ToolSearch)$/.test(name)) return "search";
  if (/^(WebFetch|WebSearch)$/.test(name)) return "web";
  if (/^(Task|Agent|SendMessage)$/.test(name)) return "agent";
  return "other";
}

/**
 * Claude transcript(jsonl 줄들) → 마지막 턴의 기록(하네스 계약 TurnLog). 턴은 사람이 말한 줄(promptId가 그 턴의 것, 없으면 마지막으로 사람이 쓴 글)부터 끝까지다.
 * 같은 응답(message.id)이 여러 줄로 오면 한 호출로 센다. 곁가지(isSidechain, 하위 에이전트)는 세지 않는다. 형식을 모르면(사람 줄을 못 찾으면) null: 0을 채우지 않는다.
 * 걸린 시간: 호출은 앞 입력(사람 말·도구 결과)이 온 때부터 응답 첫 줄까지, 도구는 부른 줄부터 결과 줄까지(줄의 timestamp)
 */
export function claudeTurnLogOf(lines: readonly string[], promptId?: string): TurnLog | null {
  const rows: Record<string, unknown>[] = [];
  for (const l of lines) { if (!l.trim()) continue; try { const j = JSON.parse(l); if (j && typeof j === "object") rows.push(j); } catch { /* 반쯤 쓴 줄은 건너뛴다 */ } }
  const human = (r: Record<string, unknown>) => {
    const m = r.message as { role?: string; content?: unknown } | undefined;
    if (r.type !== "user" || r.isMeta || r.isSidechain || !m) return false;
    return typeof m.content === "string" || (Array.isArray(m.content) && m.content.some((c: { type?: string }) => c?.type === "text"));
  };
  let start = -1;
  if (promptId) start = rows.findIndex((r) => r.promptId === promptId && r.type === "user");
  if (start < 0) for (let i = rows.length - 1; i >= 0; i--) if (human(rows[i]!)) { start = i; break; }
  if (start < 0) return null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0);
  const time = (r: Record<string, unknown>) => { const t = typeof r.timestamp === "string" ? Date.parse(r.timestamp) : NaN; return Number.isFinite(t) ? t : undefined; };
  const log: TurnLog = { calls: [], tools: [] };
  const byId: Record<string, number> = {};
  const toolAt: Record<string, { i: number; at?: number }> = {};
  let ready = time(rows[start]!);
  for (const r of rows.slice(start)) {
    if (typeof r.version === "string") log.version = r.version;
    if (r.isSidechain) continue;
    const m = r.message as { id?: string; model?: string; stop_reason?: unknown; usage?: Record<string, unknown>; content?: unknown } | undefined;
    const at = time(r);
    if (r.type === "user" && m && Array.isArray(m.content)) {
      for (const c of m.content as { type?: string; tool_use_id?: string; is_error?: unknown; content?: unknown }[]) {
        if (c?.type !== "tool_result" || !c.tool_use_id || !toolAt[c.tool_use_id]) continue;
        const t = log.tools[toolAt[c.tool_use_id]!.i]!;
        const text = typeof c.content === "string" ? c.content : Array.isArray(c.content) ? c.content.map((x: { text?: unknown }) => (typeof x?.text === "string" ? x.text : "")).join("") : "";
        t.result = text.length;
        if (c.is_error === true) t.error = true;
        const from = toolAt[c.tool_use_id]!.at;
        if (at !== undefined && from !== undefined && at >= from) t.ms = at - from;
      }
      if (at !== undefined) ready = at;
      continue;
    }
    if (r.type !== "assistant" || !m) continue;
    if (typeof m.model === "string" && m.model !== "<synthetic>") log.model = m.model;
    const id = String(m.id ?? r.uuid ?? log.calls.length);
    let i = byId[id];
    if (i === undefined) {
      const u = m.usage ?? {};
      i = byId[id] = log.calls.length;
      log.calls.push({ id, ...(typeof m.model === "string" && m.model !== "<synthetic>" ? { model: m.model } : {}), input: n(u.input_tokens), output: n(u.output_tokens), cacheRead: n(u.cache_read_input_tokens), cacheWrite: n(u.cache_creation_input_tokens), ...(at !== undefined && ready !== undefined && at >= ready ? { ms: at - ready } : {}) });
    }
    const call = log.calls[i]!;
    if (typeof m.stop_reason === "string") call.stop = m.stop_reason;
    for (const c of Array.isArray(m.content) ? (m.content as { type?: string; id?: string; name?: unknown; input?: unknown }[]) : []) {
      if (c?.type !== "tool_use" || !c.id || toolAt[c.id]) continue;
      const name = String(c.name ?? "");
      toolAt[c.id] = { i: log.tools.length, ...(at !== undefined ? { at } : {}) };
      log.tools.push({ id: c.id, name, kind: claudeToolKind(name), call: i });
    }
  }
  return log;
}

/**
 * Claude transcript(jsonl 줄들)의 from번째 줄부터 → 기억 뽑기가 읽는 글(사람 말·모델 말·도구 부름·도구 결과). 곁가지(하위 에이전트)와 메타 줄·생각은 뺀다.
 * 사람 말이 도구 결과로 오는 자리(전화 글을 read로 읽는 세션)도 있어 도구 결과를 싣되, 하나마다 tool만큼만 싣는다. 반쯤 쓴 줄은 건너뛴다
 * @intent principle:code.ports-adapters@1
 */
export function claudeTurnTextOf(lines: readonly string[], from = 0, tool = 1500): string {
  const cut = (t: string) => (t.length > tool ? `${t.slice(0, tool)}…(${t.length - tool}자 줄임)` : t);
  const textOf = (c: unknown): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x: { type?: string; text?: unknown }) => (x?.type === "text" && typeof x.text === "string" ? x.text : "")).join("") : "");
  const out: string[] = [];
  for (const l of lines.slice(from)) {
    if (!l.trim()) continue;
    let r: Record<string, unknown>;
    try { r = JSON.parse(l); } catch { continue; }
    if (!r || typeof r !== "object" || r.isSidechain || r.isMeta) continue;
    const m = r.message as { content?: unknown } | undefined;
    if (!m || (r.type !== "user" && r.type !== "assistant")) continue;
    if (typeof m.content === "string") { if (m.content.trim()) out.push(`[${r.type === "user" ? "사람" : "모델"}] ${m.content.trim()}`); continue; }
    for (const c of Array.isArray(m.content) ? (m.content as { type?: string; text?: unknown; name?: unknown; input?: unknown; content?: unknown }[]) : []) {
      if (c?.type === "text" && typeof c.text === "string" && c.text.trim()) out.push(`[${r.type === "user" ? "사람" : "모델"}] ${c.text.trim()}`);
      else if (c?.type === "tool_use") out.push(`[도구 부름 ${String(c.name ?? "")}] ${cut(JSON.stringify(c.input ?? {}))}`);
      else if (c?.type === "tool_result") { const t = textOf(c.content).trim(); if (t) out.push(`[도구 결과] ${cut(t)}`); }
    }
  }
  return out.join("\n");
}

/** 늘 띄우는 때(자리 입구가 훅이 없어도 판정·기록하는 때): 시작 훅 증거와 턴 끝 판정. 기기 줄은 이 때만 훅 표와 상관없이 모두 매치로 단다(placeLineIdle의 always와 같은 값) */
export const CLAUDE_ALWAYS_EVENTS: readonly string[] = [CLAUDE_EVENTS["session-start"], CLAUDE_EVENTS.stop];

/**
 * Claude 사용자 설정에 달 기기 디스패처 줄(순수, 스스로 완결: 입구에 옮겨 싣는다): 때(event)·기다림/async(bg)마다 이 자리 훅 표(table, .claude/settings.local.json)와
 * 사용자 설정(user)에 이미 있는 dna 줄의 matcher 합을 단다. 고를 훅이 없는 줄은 달지 않는다. 늘 띄우는 때(always)는 표와 상관없이 모두 매치("*")다.
 * 합은 맨 바깥 "|"로 나눈 갈래를 이미 단 줄 먼저 겹침 없이 잇고(자리마다 다시 달아도 글이 같고 늘지 않게), 빈 matcher·"*"·".*"가 하나라도 있으면 "*"다. 사용자 설정의 dna 줄 가운데 matcher 없는 줄(DEVICE_DISPATCH_REV 27까지와 클라우드 씨앗이 단 것)은
 * 합에서 뺀다: 넣으면 늘 모두 매치로 남는다. 옛 판 자리가 다시 달면 모두 매치로 돌아가는데, 그건 지금까지와 같은 값이라 잃는 훅은 없다.
 * 까닭: 줄마다 matcher가 없어 도구 한 번에 디스패처 node가 4개(Pre·Post × 기다림·async) 떴다(2026-12-23 Mac 재기, 전화 대화 8eb4f61abf17de483aea 차례 27, 설계 8c8464b4 걸음 6a)
 * @intent principle:meta.fix-at-source@1
 */
export function claudeDeviceLinesOf(events: readonly string[], always: readonly string[], table: unknown, user: unknown): { event: string; bg: boolean; matcher: string }[] {
  type G = { matcher?: unknown; hooks?: unknown };
  const groupsOf = (s: unknown, event: string): G[] => { const h = s && typeof s === "object" ? (s as { hooks?: unknown }).hooks : undefined; const g = h && typeof h === "object" ? (h as Record<string, unknown>)[event] : undefined; return Array.isArray(g) ? (g as G[]).filter((x) => x && typeof x === "object") : []; };
  const cmds = (g: G) => (Array.isArray(g.hooks) ? (g.hooks as { type?: unknown; command?: unknown; async?: unknown }[]).filter((h) => h && typeof h.command === "string") : []);
  // matcher를 맨 바깥 "|"로 나눈다(괄호·대괄호 안과 \\ 뒤는 나누지 않는다): ^(?:a|b)$는 a와 b의 합이라 나눠 합쳐도 뜻이 같다
  const alts = (m: string): string[] => { const out: string[] = []; let d = 0, cur = ""; for (let i = 0; i < m.length; i++) { const c = m[i]!; if (c === "\\") { cur += c + (m[i + 1] ?? ""); i++; continue; } if (c === "(" || c === "[") d++; else if ((c === ")" || c === "]") && d > 0) d--; if (c === "|" && d === 0) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out.map((x) => x.trim()).filter((x) => x !== ""); };
  const lines: { event: string; bg: boolean; matcher: string }[] = [];
  for (const event of events) for (const bg of [false, true]) {
    if (always.includes(event)) { lines.push({ event, bg, matcher: "*" }); continue; }
    const ms: string[] = [];
    for (const g of groupsOf(user, event)) if (typeof g.matcher === "string" && cmds(g).some((h) => String(h.command).includes("# dna-hoist-dispatch") && !!h.async === bg)) ms.push(g.matcher.trim());
    for (const g of groupsOf(table, event)) if (cmds(g).some((h) => h.type === "command" && !!h.async === bg)) ms.push(typeof g.matcher === "string" ? g.matcher.trim() : "");
    if (!ms.length) continue;
    const matcher = ms.some((m) => m === "" || m === "*" || m === ".*") ? "*" : [...new Set(ms.flatMap(alts))].join("|");
    lines.push({ event, bg, matcher });
  }
  return lines;
}

/**
 * 사용자 설정의 dna 줄이 바라는 줄(want, claudeDeviceLinesOf)을 다 덮나(순수, 스스로 완결): 줄마다 같은 때·기다림의 dna 줄이 모두 매치(matcher 없음·"*")거나 바라는 matcher의 갈래(맨 바깥 "|")를 모두 가지면 덮인다.
 * 덮이지 않으면 바라는 줄로 다시 달 디스패처 경로(이미 단 dna 줄의 명령에서 읽는다)를, 덮이거나 경로를 못 읽으면 null을 돌려준다.
 * 까닭: 설정 스크립트 뒤에 클론돼 hoist하지 않은 자리(2026-11-06 제보 3451bbec)는 다른 자리가 단 줄에 기댄다. matcher를 달면 그 자리의 도구 훅이 줄에서 빠질 수 있다
 */
export function claudeUncovered(want: readonly { event: string; bg: boolean; matcher: string }[], user: unknown): string | null {
  const hooks = user && typeof user === "object" ? (user as { hooks?: unknown }).hooks : undefined;
  const groups = (event: string): { matcher?: unknown; hooks?: unknown }[] => { const g = hooks && typeof hooks === "object" ? (hooks as Record<string, unknown>)[event] : undefined; return Array.isArray(g) ? g.filter((x) => x && typeof x === "object") : []; };
  const dna = (g: { hooks?: unknown }) => (Array.isArray(g.hooks) ? (g.hooks as { command?: unknown; async?: unknown }[]) : []).filter((h) => h && typeof h.command === "string" && h.command.includes("# dna-hoist-dispatch"));
  // matcher를 맨 바깥 "|"로 나눈다(괄호·대괄호 안과 \\ 뒤는 나누지 않는다): ^(?:a|b)$는 a와 b의 합이라 나눠 합쳐도 뜻이 같다
  const alts = (m: string): string[] => { const out: string[] = []; let d = 0, cur = ""; for (let i = 0; i < m.length; i++) { const c = m[i]!; if (c === "\\") { cur += c + (m[i + 1] ?? ""); i++; continue; } if (c === "(" || c === "[") d++; else if ((c === ")" || c === "]") && d > 0) d--; if (c === "|" && d === 0) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out.map((x) => x.trim()).filter((x) => x !== ""); };
  let path: string | null = null, covered = true;
  for (const l of want) {
    let ok = false;
    for (const g of groups(l.event)) for (const h of dna(g)) {
      if (!!h.async === l.bg && (typeof g.matcher !== "string" || g.matcher === "" || g.matcher === "*" || g.matcher === ".*" || (have => alts(l.matcher).every((a) => have.has(a)))(new Set(alts(g.matcher))))) ok = true;
    }
    if (!ok) covered = false;
  }
  if (covered) return null;
  for (const e of Object.keys(hooks && typeof hooks === "object" ? hooks : {})) for (const g of groups(e)) for (const h of dna(g)) { const m = /^node '((?:[^']|'\\'')*)' claude-code /.exec(String(h.command)); if (m?.[1] && path === null) path = m[1].split("'\\''").join("'"); }
  return path;
}

export const CLAUDE_CODE_FUNCTIONS = [oldHoisted, claudeDeviceLinesOf, claudeUncovered, dispatcherOwns, claudeInlineHookOf, claudeToolKind, claudeTurnLogOf, ...CALL_OBSERVATION_CALLER_FUNCTIONS];

/** 입구 스크립트 조각: 디스패처(dispatch)와 사용자 설정 올리기(hoistClaude), 하네스 표의 한 줄(CLAUDE_CODE). 입구의 공통 이름(read·at·root·say·fail·C 등)을 쓴다 */
export const CLAUDE_CODE_RUNTIME = `
// 훅 하나를 띄워 끝을 기다린다(spawnSync와 같은 끝: status·stdout·stderr). 한도(ms)가 지나면 끊고 status는 null이다(spawnSync의 timeout과 같다)
function runHookProcess(bin, args, opts, stdin, ms) {
  return new Promise((done) => {
    let out = "", err = "", cut = false, ended = false;
    const end = (status, why) => { if (ended) return; ended = true; clearTimeout(timer); done({ status: cut ? null : status, stdout: out, stderr: why ? (err ? err + "\\n" : "") + why : err }); };
    let p;
    try { p = spawn(bin, args, { ...opts, stdio: ["pipe", "pipe", "pipe"] }); } catch (e) { done({ status: null, stdout: "", stderr: String(e?.message ?? e) }); return; }
    const timer = later(() => { cut = true; try { p.kill("SIGTERM"); } catch {} }, ms);
    p.stdout.setEncoding("utf8").on("data", (x) => { if (out.length < (1 << 24)) out += x; });
    p.stderr.setEncoding("utf8").on("data", (x) => { if (err.length < (1 << 24)) err += x; });
    p.on("error", (e) => end(null, String(e?.message ?? e)));
    p.on("close", (code) => end(code));
    p.stdin.on("error", () => {});
    p.stdin.end(stdin);
  });
}
// 이 자리 훅 돌리기: 자리 d의 Claude 설정 훅 표에서 이 이벤트·도구에 맞는 훅을 그 자리에서 돌려 결과들(outs)을 받은 차례대로 돌려준다. 기다리는 훅과 따로 도는 훅(async)은 따로 불린다.
// 하네스처럼 한 때의 훅을 함께 돌리되, 자리 파일을 바꿀 수 있는 훅(먼저 혼자, hookWavesOf)이 끝난 뒤에 나머지를 함께 돌린다.
// 표는 돌 때 읽으므로 판이 바뀐 훅도 빠지지 않는다(2026-11-06 제보 3451bbec·e57e12c0). sessionDir은 세션을 연 폴더(저장소 훅이 직접 도는지 가르는 데 쓴다).
// inline(선택)은 부르는 입구가 이 프로세스에서 돌 수 있는 훅을 맡는 길이다(훅 명령 → (한도 ms) => 끝, 못 맡으면 null): 이 자리 훅에만 묻고, 맡은 훅은 자식을 띄우지 않는다.
// 이 하네스 돌리기는 판정 이름을 모른다(무엇을 맡나는 입구가 정한다)
async function runClaude(d, event, bg, sessionDir, inline) {
  const stdin = JSON.stringify(input), outs = [], outer = hookOuterOf(env, globalThis['performance'].timeOrigin);
  const user = read(join(env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json")) ?? "";
  // 세션 프로젝트가 정해졌으면 자리마다 그 자리 입구의 문(owned)을 지나게 돌린다: 저장소가 손으로 단 훅도 남의 자리에서 돌지 않는다(rule:dna.session-project).
  // 자리 검사 훅(시작 기준·고치기 직전·끝낼 때)은 남의 자리에서 돌아야 막으니 문 없이, 이미 문을 단 훅은 두 번 지나지 않게
  const gated = !!sessionContext(loadState(), pickProject(injected(openedCwdOfInput()))).project;
  // 자리 입구는 자리 폴더 이름이 판마다 다르다(C.placeEntries, 새 이름 먼저)
  const direct = (cmd) => C.placeEntries.some((e) => cmd.includes(e + " owned ") || ${JSON.stringify(CROSS_PLACE_MODES)}.some((m) => cmd.trim().endsWith(e + " " + m)));
  const entry = placeFileOf(d, C.placeEntries, existsSync) ?? join(d, C.agentFile);
  // 훅 표를 못 읽으면(없음·JSON이 아님) 끝까지 돌지 못한 한 줄로 센다: 돈 훅이 0개인 것과 갈라야 시작 훅 증거가 거저 나오지 않는다(contracts/start-proof)
  let s = {};
  try { s = JSON.parse(read(join(d, ".claude", "settings.local.json")) ?? ""); } catch { outs.push({ code: 1, out: "", err: "", hook: "settings" }); }
  const table = {};
  for (const [e, groups] of Object.entries(s.hooks ?? {})) table[e] = (Array.isArray(groups) ? groups : []).flatMap((g) => (g.hooks ?? []).filter((h) => h.type === "command" && typeof h.command === "string" && dispatcherOwns(user, d, sessionDir, hoistSkipOf(h.command)?.kind)).map((h) => ({ ...(g.matcher ? { matcher: g.matcher } : {}), command: hoistFree(h.command), ...(h.async ? { async: true } : {}), ...(h.timeout ? { timeout: h.timeout } : {}) })));
  // 이 입구 자리의 문은 이 프로세스에서 판정한다(같은 loadsHere): 훅마다 문 입구(node)를 하나씩 띄우던 것(멈춤 한 번에 8개, 2026-12-20). 남의 자리 입구의 문만 띄운다
  const here = resolve(d) === resolve(root), loads = here && gated ? loadsHere(loadState(), pickProject(injected(openedCwdOfInput())), C.project) : true;
  const picked = pickHooks(table, event, input).filter((h) => !!h.async === bg && (loads || direct(h.command)));
  // 호출 관측(공통 호출 관측 계약 0841b84d 판6, Codex 디스패처와 같은 v1 호출자): 기다리는 훅(동기)만, 켤 수 있을 때만 관측자를 둔다(observationPlanOf).
  // 물려받은 context·몫은 훅에 넘기지 않는다: 관측할 때만 자식마다 새로 준다(계약 2절). 관측의 실패는 훅 실행과 그 끝을 바꾸지 않는다
  const base = { ...env, CLAUDE_PROJECT_DIR: d };
  for (const k of [${JSON.stringify(CALL_OBSERVATION_CONTEXT_ENV)}, ${JSON.stringify(CALL_OBSERVATION_ALLOWANCE_ENV)}]) delete base[k];
  let observer = null;
  if (!bg) try {
    const plan = observationPlanOf(sessionConfigOf(env[C.sessionConfigEnv]), env, outer, Clock.now(), picked.map((h) => Number(h.timeout) || 60));
    if (plan.active) observer = callObserverOf(plan, { post: observationPostOf(plan, http), now: () => Clock.now(), iso: () => new Clock().toISOString(), uuid }, { event, session: sessionFingerprintOf(stdin, (b) => createHash("sha256").update(b).digest("hex")) });
  } catch {}
  const ends = [];
  for (const wave of hookWavesOf(picked.map((h) => h.command))) {
    await Promise.all(wave.map(async (i) => {
      const h = picked[i], hook = hookIdOf(h.command), via = gated && !here && !direct(h.command), own = here && inline ? inline(h.command, d) : null;
      const [bin, args] = via ? [execPath, [entry, "owned", "sh", "-c", h.command]] : ["sh", ["-c", h.command]];
      // 끊을 때를 훅에 알린다(hookRunOf): 제 한도와 이 때의 바깥 기한(디스패처가 준 것) 가운데 먼저 오는 것. 훅은 그 앞에 바깥 기다리기를 멈추고 가진 것으로 끝까지 돈다.
      // 바깥 기한이 다 됐으면 돌리지 않고 그렇다고 싣는다(돌려도 바깥이 끊어 끝 코드 없이 사라진다)
      const run = hookRunOf(Number(h.timeout) || 60, outer, Clock.now());
      if (!run) { ends[i] = { code: null, out: hookSkippedOutput(event, hook), err: "", hook }; if (observer) await observer.skipped(); return; }
      if (own) {
        // 이 프로세스에서 맡은 훅: 관측자가 있으면 자식 하나처럼 begin·end를 낸다(예약 줄은 없다)
        const at = () => hookRunOf(Number(h.timeout) || 60, outer, Clock.now()) ?? run;
        const r = observer ? await observer.run(hook, async () => { const e = await own(at().ms); return { status: e.code, signal: null, errorCode: null, stdout: e.out, stderr: e.err, frames: [] }; }).then((e) => ({ code: e.status, out: e.stdout, err: e.stderr })) : await own(run.ms);
        ends[i] = { code: r.code, out: String(r.out ?? ""), err: String(r.err ?? ""), hook };
        return;
      }
      if (observer) {
        // 관측하는 직접 자식은 문(owned)을 지나도 같은 자식이다: 문이 stderr·환경을 그대로 물려 예약 줄과 context가 닿는다.
        // begin을 낸 뒤 그때의 한도로 띄운다(관측 대기가 훅의 한도를 줄이지 않는다: 바깥 기한이 ΣH + W를 담는 것을 켤 때 봤다)
        const command = via ? [execPath, entry, "owned", "sh", "-c", h.command].map(shq).join(" ") : h.command;
        const r = await observer.run(hook, (extra, capture) => {
          const at = hookRunOf(Number(h.timeout) || 60, outer, Clock.now()) ?? run;
          return observedSpawn({ spawn, after: (ms, f) => { const t = later(f, ms); return () => clearTimeout(t); } }, command, { cwd: d, env: { ...base, ...at.env, ...extra }, input: stdin, ms: at.ms, maxBuffer: 1 << 24, capture });
        });
        ends[i] = { code: r.status, out: r.stdout, err: r.stderr, hook };
        return;
      }
      const r = await runHookProcess(bin, args, { cwd: d, env: { ...base, ...run.env } }, stdin, run.ms);
      ends[i] = { code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? ""), hook };
    }));
  }
  return [...outs, ...ends.filter(Boolean)];
}
// 옛 길(0.162.0까지 사용자 설정이 이 입구의 dispatch를 불렀다): 세션 자리의 ${PRODUCT} 저장소를 찾아(안에서 떴으면 그 저장소, 위 폴더에서 떴으면 그 아래 저장소 모두) 각자 돌린다.
// 지금 사용자 설정은 기기 디스패처를 부르고, 기기 디스패처가 자리마다 hooks 문으로 부른다
async function dispatch() {
  const event = argv[3] ?? "", bg = argv[4] === "async";
  const dir = env.CLAUDE_PROJECT_DIR || (typeof input.cwd === "string" ? input.cwd : "");
  if (!dir) return;
  const isRepo = (d) => placeFileOf(d, C.placeEntries, existsSync) !== null && existsSync(join(d, ".claude", "settings.local.json"));
  const repos = [];
  for (let d = dir; d && dirname(d) !== d; d = dirname(d)) if (isRepo(d)) { repos.push(d); break; }
  if (!repos.length) { try { for (const n of readdirSync(dir).sort()) if (isRepo(join(dir, n))) repos.push(join(dir, n)); } catch {} }
  const outs = [];
  for (const d of repos) outs.push(...(await runClaude(d, event, bg, env.CLAUDE_PROJECT_DIR ?? "")));
  const o = mergeHookOutputs(event, outs);
  if (o) say(o);
}
// Claude Code: 사용자 설정(기본 ~/.claude/settings.json, --to <파일>)에 기기 디스패처 부르기를 둔다. 읽기 전용 자리(Codex 클라우드의 ~/.claude 등)면 못 올린다
async function hoistClaude(dispatcher) {
  if (!repoHooksOf(CLAUDE_CODE.repoHooks)) return { ok: false, why: "이 저장소에 Claude 훅이 없어요(" + CLAUDE_CODE.repoHooks + ")" };
  const i = argv.indexOf("--to"), to = i > 0 ? argv[i + 1] : join(env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json"); // 받은 하네스 설정 폴더(세션 생성기가 격리한 곳)에만 쓴다
  const had = read(to);
  let user = null;
  try { user = had === null ? null : JSON.parse(had); } catch { fail("사용자 설정을 읽지 못했어요(고치지 않았어요): " + to); }
  try {
    mkdirSync(dirname(to), { recursive: true });
    // 줄마다 matcher를 단다(claudeDeviceLinesOf): 이 자리 훅 표와 이 기기에 이미 단 줄의 합이라, 같은 설정을 쓰는 다른 자리의 훅도 빠지지 않는다
    writeFileSync(to, JSON.stringify(deviceSettingsOf(user, dispatcher, "claude-code", claudeDeviceLinesOf(C.claudeEvents, ${JSON.stringify(CLAUDE_ALWAYS_EVENTS)}, repoHooksOf(CLAUDE_CODE.repoHooks), user), ${DISPATCH_TIMEOUT}), null, 2) + "\\n");
  } catch (e) { return { ok: false, why: "사용자 설정에 쓰지 못했어요(" + (e?.code ?? e) + "): " + to }; }
  say("Claude 사용자 설정에 기기 디스패처를 달았어요: " + to + " → " + dispatcher);
  return { ok: true, sealed: [{ path: to, what: "claude-code 사용자 설정(${PRODUCT} 훅 줄)" }, { path: join(root, ${JSON.stringify(CLAUDE_LOCAL)}), what: "claude-code 지시 글(준비가 세움, 세션 안에서 다시 쓰지 않음)" }] };
}
// 시작 때(기다리는 줄) 이 자리 훅 표가 기기 줄에 덮이나 본다(claudeUncovered): hoist하지 않은 자리(설정 스크립트 뒤에 클론됨)면 줄을 다시 달고 그렇다고 한 번 싣는다.
// Claude는 세션을 열 때 훅 설정을 읽으니 다시 단 줄은 다음 세션부터 돈다. 쓰지 못하면(가둔 설정 폴더 등) 그렇다고만 싣는다
function coverClaude() {
  const to = join(env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json");
  let user = null;
  try { user = JSON.parse(read(to) ?? "null"); } catch { return []; }
  const want = claudeDeviceLinesOf(C.claudeEvents, ${JSON.stringify(CLAUDE_ALWAYS_EVENTS)}, repoHooksOf(CLAUDE_CODE.repoHooks), user), path = claudeUncovered(want, user);
  if (path === null) return [];
  let note = "이 자리(" + root + ")의 도구 훅 일부가 Claude 사용자 설정의 ${PRODUCT} 줄에 없어 이 세션에는 돌지 않아요. ";
  try { writeFileSync(to, JSON.stringify(deviceSettingsOf(user, path, "claude-code", want, ${DISPATCH_TIMEOUT}), null, 2) + "\\n"); note += "줄을 다시 달았어요(다음 세션부터 돌아요): " + to; }
  catch (e) { note += "줄을 다시 달지 못했어요(" + (e?.code ?? e) + "): install-hooks를 한 번 돌려요"; }
  return [{ code: 0, out: JSON.stringify({ hookSpecificOutput: { hookEventName: CLAUDE_EVENTS["session-start"], additionalContext: note } }), err: "", hook: "device-lines" }];
}
// 하네스 표의 한 줄: 저장소 훅 파일(Claude 어댑터가 만든다), 그 훅 명령을 이 자리에서 돌릴 글로(옮겨 단 훅의 건너뛰기를 뗀다), 이 기기에 있나(사용자 설정은 늘 써 볼 수 있다), 올리기,
// 따로 도는 훅(async)을 기다리는 훅과 다른 줄로 함께 띄우나(splitsAsync: 자리 입구가 시작 때 두 줄을 차례로 잇는다), 세션 시작 때의 이름(시작 훅 증거가 본다)
const CLAUDE_CODE = HARNESS_HOOKS["claude-code"] = { repoHooks: ".claude/settings.local.json", bare: hoistFree, found: () => true, hoist: hoistClaude, splitsAsync: true, startEvent: CLAUDE_EVENTS["session-start"], stopEvent: CLAUDE_EVENTS.stop, run: async (event, bg, inline) => [...(event === CLAUDE_EVENTS["session-start"] && !bg ? coverClaude() : []), ...(await runClaude(root, event, bg, env.DNA_SESSION_DIR ?? env.CLAUDE_PROJECT_DIR ?? "", inline))], turnLog: claudeTurnLogOf };
`;
/**
 * Claude Code가 돌 때 쓰는 것(깐 하네스 표의 한 줄): 훅 입출력이 틀의 훅 글 모양(Claude 모양) 그대로라 그 번역을 쓴다.
 * 시작 훅 증거를 낸다(기기 디스패처가 자리 입구의 끝 코드를 그대로 본다). 호출 관측 v1을 받는다(자리 입구의 runClaude가 Codex 디스패처와 같은 호출자로 동기 훅마다 사실을 낸다). 세션 id는 CLAUDE_CODE_SESSION_ID, 클라우드 세션은 CLAUDE_CODE_REMOTE=true
 */
export const CLAUDE_CODE_HARNESS: HarnessRuntime = { id: "claude-code", factsOf: factsOfClaudeShape, outputOf: outputOfClaudeShape, turnText: claudeTurnTextOf, startProof: true, sessionEnv: "CLAUDE_CODE_SESSION_ID", cloud: { env: "CLAUDE_CODE_REMOTE", value: "true" }, hookObservation: { versions: [1] } };
/** 입구 스크립트에 싣는 몫(HarnessScript): 깐 하네스 표가 고른다 */
export const CLAUDE_CODE_SCRIPT: HarnessScript = { harness: CLAUDE_CODE_HARNESS, conf: CLAUDE_CODE_CONF, functions: CLAUDE_CODE_FUNCTIONS, runtime: CLAUDE_CODE_RUNTIME, hookTable: { file: CLAUDE_SETTINGS_LOCAL, always: CLAUDE_ALWAYS_EVENTS } };

/** 스스로 시험에 띄우고 읽는 법(contracts/selftest HarnessProbe) */
export const CLAUDE_CODE_PROBE = {
  id: "claude-code",
  bin: "claude",
  binEnv: "DNA_CLAUDE_BIN",
  sessionEnv: "CLAUDECODE",
  launch: (prompt: string) => ["-p", prompt],
  instructionFiles: ["CLAUDE.md", CLAUDE_LOCAL],
  userHooks: (env: Readonly<Record<string, string | undefined>>, home: string) => [`${env.CLAUDE_CONFIG_DIR || `${home}/.claude`}/settings.json`],
  hookInput: inputOfClaudeShape,
  hookOutput: readClaudeShapeOutput,
  requires: [
    { id: "version", title: "판", args: ["--version"], read: readVersion },
    { id: "login", title: "로그인", args: ["auth", "status"], read: readClaudeLogin, outsideSession: true },
  ],
  // 모델 대신 받는 곳으로: Claude Code는 ANTHROPIC_BASE_URL로 요청을 보내고, 열쇠가 env에 있으면 로그인을 묻지 않는다(2.1.322에서 잼, 조정 대화 6480ba3499862d705631 차례 20).
  // 자리표 값(진짜 열쇠 아님)이라 받는 곳 밖으로 나가지 않는다
  standIn: (url: string) => ({ ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: "dna-selftest-stand-in" }),
} as const;

/** Claude 로그인 읽기(순수): `claude auth status`의 JSON loggedIn. 모양이 다르면 빨강(짐작하지 않는다) */
export function readClaudeLogin(code: number | null, out: string): { ok: boolean; seen: string } {
  try {
    const j = JSON.parse(out) as { loggedIn?: unknown; authMethod?: unknown };
    if (j.loggedIn === true) return { ok: true, seen: `됨(${String(j.authMethod ?? "?")})` };
    if (j.loggedIn === false) return { ok: false, seen: "안 됨: 이 설정 폴더에서 claude auth login을 한 번 해요" };
  } catch {}
  return { ok: false, seen: `로그인 상태를 못 읽었어요(끝 코드 ${code})` };
}
