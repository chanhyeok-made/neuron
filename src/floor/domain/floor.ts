/**
 * 검사 바닥의 판정(순수): 바뀐 경로로 검사를 고르고, 세는 검사를 기준 판의 수와 견주고, 막는 글을 짓는다. git·파일·셸은 모른다(포트가 준 값만 읽는다).
 * - 고르기: 바뀐 경로가 그 검사의 닿는 경로에 닿으면 고르고, 고른 검사가 끄는 검사(with)도 고른다. 늘 고르는 경로(선언 파일·always)나, unclaimed가 있을 때 모르는 경로(가져가는 검사·quiet에 닿지 않는 경로)가 바뀌면 모두.
 *   경로 판정은 맡는 길 판정(contracts/owns, "!" 빼기)과 하나다: 묶음 표의 맡는 길을 그대로 옮겨 적는다.
 * - 차례: after가 앞이고(선언 차례를 지키는 위상 정렬), 앞 검사가 막히거나 멈췄으면 돌지 않는다(skipped).
 * - 견주기: 기준 판에서 같은 선언으로 센 수가 기준선이다. 늘면 막고, 같거나 줄면 통과(줄면 내려간 기준선을 알린다). 기준 판이 없으면(첫 커밋 전) 견줄 것이 없어 통과하고 그렇다고 적는다.
 * - 준비 안 됨: needs에 적은 경로가 없거나 명령을 찾지 못했으면(셸의 126·127) 어긋남이 아니라 준비 안 됨이다. 막기는 같고, 글은 왜·근거·대신(어긋남의 까닭) 대신 무엇을 먼저 준비할지를 보인다
 * - 통과 적기: 검사의 입력(선언·그 검사를 고르게 하는 파일의 지문·기준 판)이 지난 통과와 같으면 다시 돌지 않는다. 입력을 글 하나로 묶는 것은 여기, 지문을 내는 것은 어댑터
 * @intent principle:code.decisive-checks@1 principle:data.facts-only@3 principle:code.pure-largest@1 principle:meta.check-over-memory@2
 */
import { ownsMatcher } from "../../contracts/owns";
import { type FloorCheck, type FloorCount, type FloorDecl, type FloorNarrow, type FloorReport, type FloorReportCheck, type FloorRunCheck, type FloorScope, floorPaths } from "../contract";

/** 어긋난 자리 하나 */
export type Hit = { file: string; line: number; text: string };

/** 글 하나에서 어긋남을 센다: 줄마다 pattern이 맞고, 바로 윗줄이 unlessAbove에 맞지 않으면 */
export function hitsIn(file: string, text: string, count: FloorCount): Hit[] {
  const re = new RegExp(count.pattern), unless = count.unlessAbove ? new RegExp(count.unlessAbove) : null;
  const lines = text.split(/\r?\n/), out: Hit[] = [];
  lines.forEach((l, i) => {
    if (!re.test(l)) return;
    if (unless && i > 0 && unless.test(lines[i - 1]!)) return;
    out.push({ file, line: i + 1, text: l.trim() });
  });
  return out;
}

/** 글롭 목록에 닿는 경로("!" 앞머리는 빼기, 맡는 길 판정과 하나) */
export const matching = (globs: readonly string[], paths: readonly string[]): string[] => {
  const m = ownsMatcher(globs);
  return paths.filter(m);
};

type SelectRules = { declared?: readonly string[]; unclaimed?: FloorDecl["unclaimed"] };

/**
 * 검사마다 그 검사를 고르게 하는 경로인지(순수): 제 닿는 경로, 끄는 검사(with, 끌린 검사가 또 끈다)의 닿는 경로, 공용 파일(declared: 선언의 always),
 * unclaimed가 있으면 모르는 경로(quiet에도, 가져가는 검사 by(없으면 모두)의 경로 어디에도 닿지 않는 경로).
 * 고르기(selectChecks)와 통과 기록의 입력(runFloor)이 이 판정 하나를 쓴다: 따로 두면 고르게 한 파일이 입력에서 빠져 옛 통과를 다시 쓴다(대화 5df881e2bf5c84c280d2 차례 33)
 */
export function selectors(checks: Readonly<Record<string, FloorCheck>>, o: SelectRules = {}): ReadonlyMap<string, (path: string) => boolean> {
  const ids = Object.keys(checks);
  const touch = new Map(ids.map((id) => [id, ownsMatcher(floorPaths(checks[id]!))] as const));
  const shared = ownsMatcher(o.declared ?? []);
  const quiet = ownsMatcher(o.unclaimed?.quiet ?? []);
  const by = (o.unclaimed?.by ?? ids).map((id) => touch.get(id)!);
  const unknown = (p: string) => o.unclaimed !== undefined && !quiet(p) && !by.some((t) => t(p));
  return new Map(ids.map((id) => {
    const pulls = new Set([id]);
    for (const x of pulls) for (const w of checks[x]!.with ?? []) if (touch.has(w)) pulls.add(w);
    const own = [...pulls].map((x) => touch.get(x)!);
    return [id, (p: string) => own.some((t) => t(p)) || shared(p) || unknown(p)] as const;
  }));
}

/**
 * 바뀐 경로로 고른 검사(선언 차례): 그 검사를 고르게 하는 경로(selectors)가 하나라도 바뀌었으면. 선언 파일(always: 문이 더한다)이 바뀌었으면 모두.
 * always와 declared는 따로 판정한다: 선언의 빼기(!<제품>.config.ts 등)가 선언 파일을 빼지 않게(대화 56b67d4025c5ced44396 차례 4)
 */
export function selectChecks(checks: Readonly<Record<string, FloorCheck>>, changed: readonly string[], o: { always?: readonly string[] } & SelectRules = {}): string[] {
  const ids = Object.keys(checks);
  if (matching(o.always ?? [], changed).length > 0) return ids;
  const by = selectors(checks, o);
  return ids.filter((id) => changed.some(by.get(id)!));
}

/**
 * 이 판이 맡는 검사 id(순수, 선언 차례). 맡은 검사의 앞 검사(after)도 맡는다(끌린 것이 또 끈다): 나눈 일에서도 앞 검사가 막히면 뒤 검사가 돌지 않는 차례를 지키게.
 * 그래서 앞 검사는 여러 일에서 돌 수 있다(합치는 쪽은 어느 하나라도 막히면 막힘). 선언에 없는 id는 짐작하지 않고 까닭을 돌려준다
 */
export function scopeOf(checks: Readonly<Record<string, FloorCheck>>, scope: FloorScope): { ids: string[] } | { error: string } {
  const named = "only" in scope ? scope.only : scope.except;
  const unknown = named.filter((id) => !(id in checks));
  if (unknown.length) return { error: `선언에 없는 검사예요: ${unknown.join(", ")}(있는 검사: ${Object.keys(checks).join(", ")})` };
  const held = new Set("only" in scope ? scope.only : Object.keys(checks).filter((id) => !scope.except.includes(id)));
  if (!held.size) return { error: "--except가 모든 검사를 뺐어요: 맡을 검사가 없어요" };
  for (let grew = true; grew;) {
    grew = false;
    for (const id of [...held]) for (const a of checks[id]!.after ?? []) if (!held.has(a)) { held.add(a); grew = true; }
  }
  return { ids: Object.keys(checks).filter((id) => held.has(id)) };
}

/** 도는 차례(순수): after가 앞이고, 그 밖에는 선언 차례. 선언이 고리 없이 맞다고 본 뒤에 부른다 */
export function runOrder(checks: Readonly<Record<string, FloorCheck>>): string[] {
  const out: string[] = [], done = new Set<string>();
  const put = (id: string) => { if (done.has(id)) return; done.add(id); for (const a of checks[id]!.after ?? []) if (a in checks) put(a); out.push(id); };
  for (const id of Object.keys(checks)) put(id);
  return out;
}

/** 세는 검사의 판정: 지금 수와 기준 판의 수(없으면 null) */
export type CountVerdict =
  | { kind: "grew"; now: number; base: number }
  | { kind: "held"; now: number; base: number }
  | { kind: "lowered"; now: number; base: number }
  | { kind: "no-base"; now: number };
export function judgeCount(now: number, base: number | null): CountVerdict {
  if (base === null) return { kind: "no-base", now };
  return now > base ? { kind: "grew", now, base } : now < base ? { kind: "lowered", now, base } : { kind: "held", now, base };
}

/** 검사 하나의 입력을 글 하나로(순수): 선언, 그 검사를 고르게 하는 파일과 그 지문(경로 차례), 세는 검사는 기준 판까지, env를 적은 검사는 그 환경값까지(없으면 null). 어댑터가 이 글의 지문을 통과 기록에 적는다 */
export function inputOf(id: string, check: FloorCheck, files: readonly (readonly [string, string])[], base: string | null, env: (name: string) => string | null = () => null): string {
  const sorted = [...files].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return JSON.stringify({ v: 1, id, check, files: sorted, ...(check.count || check.base ? { base } : {}), ...(check.run !== undefined && check.env ? { env: check.env.map((n) => [n, env(n)]) } : {}) });
}

/** 좁은 명령 한 줄: 뒤에 기준 커밋을 붙인다 */
export const narrowCommand = (n: FloorNarrow, base: string): string => `${n.run} ${base}`;

/** 좁은 통과의 입력 글: 고르는 결과는 그 검사가 닿는 경로 밖의 바뀜으로도 달라져, 검사의 입력에 기준 커밋과 일터의 모든 파일을 더한다 */
export const narrowInputOf = (input: string, base: string, tree: ReadonlyMap<string, string>): string => JSON.stringify({ input, narrow: base, tree: [...tree].sort((a, b) => (a[0] < b[0] ? -1 : 1)) });

/** 검사 하나가 돈 결과. narrow: 좁게 돌았다, wide: narrow가 있는데 전체를 돈 까닭 */
export type CheckResult =
  | { id: string; kind: "untouched" }
  | { id: string; kind: "cached"; narrow?: true }
  | { id: string; kind: "skipped"; after: readonly string[] }
  | { id: string; kind: "elsewhere" }
  | { id: string; kind: "count"; verdict: CountVerdict; hits: readonly Hit[] }
  | { id: string; kind: "run"; ok: boolean; code: number; tail: string; ms: number; remembered?: true; narrow?: true; wide?: string }
  | { id: string; kind: "unready"; missing: readonly { path: string; by: string }[]; code?: number; tail?: string };

/** 셸이 명령을 찾지 못하거나(127) 돌리지 못했을 때(126)의 끝 코드: 검사가 어긋남을 찾은 것이 아니라 일터가 준비되지 않은 것이다 */
export const NOT_FOUND_CODES: readonly number[] = [126, 127];

/** 돌리기 전 준비: needs에 적은 경로 가운데 일터에 없는 것(차례대로) */
export const missingNeeds = (c: FloorRunCheck, present: (path: string) => boolean): { path: string; by: string }[] =>
  Object.entries(c.needs ?? {}).filter(([p]) => !present(p)).map(([path, by]) => ({ path, by }));

/** 돌린 명령의 결과: 명령을 찾지 못했으면 준비 안 됨, 아니면 끝 코드 0이 통과 */
export function judgeRun(id: string, x: { code: number; tail: string; ms: number }): CheckResult {
  return NOT_FOUND_CODES.includes(x.code) ? { id, kind: "unready", missing: [], code: x.code, tail: x.tail } : { id, kind: "run", ok: x.code === 0, ...x };
}

/** 막나: 센 수가 늘었거나 돌린 명령이 실패했거나 준비가 안 됐다(준비 안 됨도 통과라고 하지 않는다) */
export const blocks = (r: CheckResult): boolean => (r.kind === "count" && r.verdict.kind === "grew") || (r.kind === "run" && !r.ok) || r.kind === "unready";

/** 막는 글에 싣는 어긋난 자리의 수 */
export const HITS_SHOWN = 20;

/** 결과를 사람 말로(순수): 막힌 것은 까닭·근거·대신 쓸 것과 자리를 그 자리에서 보여 준다 */
export function renderFloor(checks: Readonly<Record<string, FloorCheck>>, results: readonly CheckResult[], o: { base: string; changed: number | null; scope?: readonly string[] | null }): string {
  const out: string[] = [`기준 판: ${o.base}${o.changed === null ? " · 모든 검사" : ` · 바뀐 경로 ${o.changed}개`}${o.scope ? ` · 맡은 검사 ${o.scope.length}개(${o.scope.join(", ")})` : ""}`];
  for (const r of results) {
    const c = checks[r.id]!;
    if (r.kind === "untouched") { out.push(`⚪ ${r.id}: 바뀐 경로가 닿지 않아 돌지 않았어요`); continue; }
    if (r.kind === "cached") { out.push(`🟢 ${r.id}: 같은 입력으로 지난번에 통과해서 다시 돌지 않았어요${!r.narrow ? "" : "(바뀐 것에 닿는 시험만, 전체는 CI가 돌려요)"}`); continue; }
    if (r.kind === "elsewhere") { out.push(`↪️ ${r.id}: 이 판이 맡지 않았어요(--only·--except, 다른 판에서 돌아요)`); continue; }
    if (r.kind === "skipped") { out.push(`⏸️ ${r.id}: 앞 검사(${r.after.join("·")})가 막혀 돌지 않았어요(통과가 아니에요)`); continue; }
    if (r.kind === "unready") {
      out.push(`🟡 ${r.id}: 준비가 안 돼 막았어요(어긋남이 아니에요)`);
      for (const m of r.missing) out.push(`  없음: ${m.path} · 먼저: \`${m.by}\``);
      if (r.code !== undefined) {
        out.push(`  \`${c.run}\`가 ${r.code}로 끝났어요: 명령을 찾지 못했어요. 의존을 깔거나 명령 이름을 고쳐요(돌기 전에 보려면 needs에 경로와 만드는 명령을 적어요)`);
        if (r.tail?.trim()) out.push("  출력 끝:", ...r.tail.trimEnd().split("\n").map((l) => `    ${l}`));
      }
      continue;
    }
    if (r.kind === "run") {
      if (r.wide) out.push(`↔️ ${r.id}: 닿는 시험만 고르지 못해 전체를 돌렸어요(${r.wide})`);
      out.push(r.ok ? `🟢 ${r.id}: 통과(${Math.round(r.ms / 100) / 10}초${!r.narrow ? "" : ", 바뀐 것에 닿는 시험만, 전체는 CI가 돌려요"})` : r.remembered ? `🔴 ${r.id}: 같은 입력으로 지난번에 \`${c.run}\`가 ${r.code}로 끝나 다시 돌지 않았어요(지난 결과예요. 고친 뒤 부르면 다시 돌고, 고침 없이 다시 돌리려면 --again)` : `🔴 ${r.id}: \`${c.run}\`가 ${r.code}로 끝났어요`);
      if (!r.ok) { out.push(...why(c)); if (r.tail.trim()) out.push("  출력 끝:", ...r.tail.trimEnd().split("\n").map((l) => `    ${l}`)); }
      continue;
    }
    const v = r.verdict;
    if (v.kind === "grew") {
      out.push(`🔴 ${r.id}: 어긋남이 기준선 ${v.base}개에서 ${v.now}개로 늘었어요(늘 때만 막아요)`, ...why(c));
      out.push(`  지금 자리(${r.hits.length}개${r.hits.length > HITS_SHOWN ? `, 앞 ${HITS_SHOWN}개` : ""}):`, ...r.hits.slice(0, HITS_SHOWN).map((h) => `    ${h.file}:${h.line}  ${h.text}`));
    } else if (v.kind === "lowered") out.push(`🟢 ${r.id}: 어긋남 ${v.now}개(기준선 ${v.base}개에서 줄었어요. 합치면 그 판이 다음 기준선이에요)`);
    else if (v.kind === "held") out.push(`🟢 ${r.id}: 어긋남 ${v.now}개(기준선 그대로)`);
    else out.push(`🟢 ${r.id}: 어긋남 ${v.now}개(기준 판이 없어 견주지 않았어요: 첫 커밋 뒤부터 늘면 막아요)`);
  }
  const unready = results.filter((r) => r.kind === "unready").length, broke = results.filter(blocks).length - unready;
  const said = [...(broke ? [`어긋남 ${broke}개 검사`] : []), ...(unready ? [`준비 안 됨 ${unready}개 검사(준비한 뒤 다시 돌려요)`] : [])];
  out.push(said.length ? `막혔어요: ${said.join(" · ")}` : "통과했어요");
  return out.join("\n");
}

/** 결과를 검사별 결과(계약 FloorReport)로(순수): 선언의 검사마다 한 칸, 돌지 않은 것까지 */
export function reportOf(checks: Readonly<Record<string, FloorCheck>>, results: readonly CheckResult[], o: { base: string | null; changed: number | null; scope?: readonly string[] | null }): FloorReport {
  const one = (r: CheckResult): FloorReportCheck => {
    const kind = checks[r.id]!.count ? "count" : "run";
    if (r.kind === "untouched" || r.kind === "cached" || r.kind === "elsewhere") return { result: r.kind, kind };
    if (r.kind === "skipped") return { result: "skipped", kind, after: r.after };
    if (r.kind === "unready") return { result: "unready", kind: "run", missing: r.missing.map((m) => m.path), code: r.code ?? null };
    if (r.kind === "run") return { result: r.ok ? "pass" : "fail", kind: "run", code: r.code, ms: Math.round(r.ms), ...(r.narrow ? { narrow: true as const } : {}) };
    return { result: blocks(r) ? "fail" : "pass", kind: "count", now: r.verdict.now, base: r.verdict.kind === "no-base" ? null : r.verdict.base };
  };
  return { v: 3, ok: !results.some(blocks), base: o.base, select: o.changed === null ? "all" : "changed", changed: o.changed, scope: o.scope ?? null, checks: Object.fromEntries(results.map((r) => [r.id, one(r)])) };
}

const why = (c: FloorCheck): string[] => [
  ...(c.why?.trim() ? [`  왜: ${c.why.trim()}`] : []),
  ...(c.link?.trim() ? [`  근거: ${c.link.trim()}`] : []),
  ...(c.instead?.trim() ? [`  대신: ${c.instead.trim()}`] : []),
];
