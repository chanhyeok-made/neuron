/**
 * 조직 안 묶음(지식 화면의 「묶음」)의 판정(순수): 요청 모양, 누가 무엇을 하나, 에이전트가 지금 쓰는 버전과 기다리는 버전, 두 버전에서 무엇이 바뀌었나.
 * 밖에 내는 공개 묶음(bundle.ts)과 다르다: 조직 안에서만 읽고, 버전은 든 글이 바뀔 때마다 저절로 오른다(023_packs.sql).
 * 쓰는 버전·기다림은 저장하지 않고 버전과 고름을 순서대로 접어 계산한다. 문(packs.ts)은 읽고 쓰기만 한다.
 * @intent principle:code.pure-largest@1 principle:code.server-judges@1 principle:data.facts-only@1 principle:code.checked-at-boundary@1
 */
import { MEMORY_FIELDS, MEMORY_STATES } from "../../src/contracts/memory";
import { RETIRED } from "../../src/intent/changes";
import { INTENT_KINDS } from "../../src/intent/vocabulary";
import type { Role } from "./policy";
import { ID, MEMORY_KIND } from "./shapes";

/** 한 묶음에 담는 항목 수의 위: 넘으면 자르지 않고 막는다 */
export const PACK_MAX_ITEMS = 500;
/** 받는 법: 자동으로 받기(다음 세션부터 새 버전)·직접 확인하고 받기(누를 때까지 쓰던 버전) */
export type Take = "auto" | "check";
/** 새 에이전트의 처음 받는 법 */
export const FIRST_TAKE: Take = "auto";

/** 켠 묶음을 읽는 법: 늘 읽기(세션마다 전문)·필요할 때 찾기(제목만 싣고 전문은 찾아 읽는다) */
export type Read = "always" | "find";
export const READS = ["always", "find"] as const satisfies readonly Read[];
/** 고르지 않고 켠 묶음의 읽는 법 */
export const FIRST_READ: Read = "always";

/** 지식의 종류 셋 */
export type Sort = "principle" | "guide" | "memory";
/** 항목 종류가 어느 지식인가. 지식이 아닌 항목(파일·승인 목록 따위)은 null이고 묶음에 담지 않는다 */
export const sortOf = (kind: string): Sort | null =>
  kind === "principle" ? "principle" : kind === MEMORY_KIND ? "memory" : kind in INTENT_KINDS ? "guide" : null;
export const SORTS = ["principle", "guide", "memory"] as const satisfies readonly Sort[];
/** 지식인 항목 종류들(sort를 주면 그 지식만): sortOf를 거꾸로 */
export const kindsOf = (sort?: Sort): string[] => [...Object.keys(INTENT_KINDS), MEMORY_KIND].filter((k) => sort === undefined || sortOf(k) === sort);

/** 버전에 든 글 하나(바뀐 기록의 그때 모습) */
export type PackText = { id: string; kind: string; line: string; body: Record<string, unknown> };
/** 버린 글인가: 안 쓰기로 한 의도, 대체된 기억. 묶음의 줄은 남지만 뺀 것으로 친다 */
export function dropped(t: PackText): boolean {
  const b = t.body as { attrs?: Record<string, unknown>; values?: Record<string, unknown>; state?: unknown };
  if (b.state === "retired") return true;
  return t.kind === MEMORY_KIND ? b.values?.[MEMORY_FIELDS.state] === MEMORY_STATES.replaced : b.attrs?.["상태"] === RETIRED;
}
/** 그 버전에서 실제로 쓰는 글(id 차례) */
export const liveOf = (texts: readonly PackText[]): PackText[] => texts.filter((t) => !dropped(t)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

export type ChangeLine = { id: string; sort: Sort; line: string };
export type Changes = { added: ChangeLine[]; changed: ChangeLine[]; removed: ChangeLine[] };
/** 열쇠 차례와 상관없는 글 하나(jsonb는 열쇠 차례를 지키지 않는다) */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) =>
  x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x);
const head = (t: PackText): ChangeLine => ({ id: t.id, sort: sortOf(t.kind) ?? "guide", line: t.line });
/** 두 버전 사이에 더한 것·바뀐 것·뺀 것. 제목은 새 버전의 것(뺀 것은 옛 버전의 것) */
export function changesOf(from: readonly PackText[], to: readonly PackText[]): Changes {
  const old = new Map(liveOf(from).map((t) => [t.id, t])), now = liveOf(to), ids = new Set(now.map((t) => t.id));
  return {
    added: now.filter((t) => !old.has(t.id)).map(head),
    changed: now.filter((t) => { const o = old.get(t.id); return o !== undefined && canon([o.kind, o.line, o.body]) !== canon([t.kind, t.line, t.body]); }).map(head),
    removed: [...old.values()].filter((t) => !ids.has(t.id)).map(head),
  };
}

/** 버전 하나가 선 일과 고름 하나. seq는 둘이 나눠 쓰는 순서다 */
export type VersionRow = { pack: string; version: number; seq: number };
export type MoveRow = { seq: number; move: "on" | "off" | "take" | "update" | "skip" | "back"; pack: string | null; version: number | null; take: Take | null; /** on에만: 고른 읽는 법(고르지 않았으면 null) */ read: Read | null };
/** 기본 묶음을 고친 일 하나: 그때의 목록 전체 */
export type FirstRow = { seq: number; packs: readonly string[] };
/** 켠 묶음 하나의 지금: 읽는 법, 쓰는 버전, 되돌리면 갈 버전, 건너뛴 버전, 마지막 버전 */
export type Using = { read: Read; used: number; prev: number | null; skipped: number | null; latest: number };
/** rev는 이 상태를 정한 마지막 일(고름, 고른 적이 없으면 기본 묶음을 고친 일, 그것도 없으면 0)의 차례: 화면이 읽은 상태가 그대로인지 본다 */
export type AgentPacks = { rev: number; /** 고른 적이 없어 기본 묶음을 따르는 중인가 */ follows: boolean; take: Take; packs: Map<string, Using> };

/**
 * 버전과 고름을 순서대로 접어 에이전트의 지금을 낸다. 고름이 맞는지는 쓸 때 본다(refusal).
 * 처음 고르기 전까지는 기본 묶음(firsts)이 켜지고 꺼지는 대로 따라가고, 고른 뒤에는 기본 묶음이 바뀌어도 그대로다.
 * 자동이면 새 버전이 서는 때 쓰는 버전이 따라가고, 되돌리거나 건너뛴 버전에는 다음 버전이 설 때까지 다시 가지 않는다
 */
export function agentPacks(versions: readonly VersionRow[], moves: readonly MoveRow[], firsts: readonly FirstRow[] = []): AgentPacks {
  const latest = new Map<string, number>(), packs = new Map<string, Using>();
  let take: Take = FIRST_TAKE;
  const go = (u: Using, v: number) => { u.prev = u.used; u.used = v; u.skipped = null; };
  const chose = moves.reduce((n, m) => Math.min(n, m.seq), Infinity), before = firsts.filter((f) => f.seq < chose);
  const start = (id: string, read: Read) => { const v = latest.get(id)!; packs.set(id, { read, used: v, prev: null, skipped: null, latest: v }); };
  const steps = [...versions.map((v) => ({ seq: v.seq, v })), ...before.map((f) => ({ seq: f.seq, f })), ...moves.map((m) => ({ seq: m.seq, m }))].sort((a, b) => a.seq - b.seq);
  for (const e of steps) {
    if ("v" in e) {
      latest.set(e.v.pack, e.v.version);
      const u = packs.get(e.v.pack);
      if (u) { u.latest = e.v.version; if (take === "auto") go(u, e.v.version); }
      continue;
    }
    if ("f" in e) {
      for (const id of packs.keys()) if (!e.f.packs.includes(id)) packs.delete(id);
      for (const id of e.f.packs) if (!packs.has(id)) start(id, FIRST_READ);
      continue;
    }
    const m = e.m;
    if (m.move === "take") {
      take = m.take!;
      if (take === "auto") for (const u of packs.values()) if (waits(u)) go(u, u.latest);
      continue;
    }
    const id = m.pack!;
    if (m.move === "off") { packs.delete(id); continue; }
    if (m.move === "on") {
      const had = packs.get(id);
      if (!had) start(id, m.read ?? FIRST_READ);
      else if (m.read) had.read = m.read; // 이미 켠 묶음은 읽는 법만 바뀌고 쓰는 버전은 그대로다
      continue;
    }
    const u = packs.get(id)!;
    if (m.move === "update") go(u, m.version!);
    else if (m.move === "skip") u.skipped = m.version;
    else { u.skipped = u.used; u.used = u.prev!; u.prev = null; }
  }
  return { rev: [...before, ...moves].reduce((n, m) => Math.max(n, m.seq), 0), follows: moves.length === 0, take, packs };
}
/** 새 버전이 기다리나: 마지막 버전을 쓰지도 건너뛰지도 않았다 */
export const waits = (u: Using): boolean => u.used !== u.latest && u.skipped !== u.latest;

/** 에이전트의 묶음을 바꾸는 요청. base는 화면이 읽은 rev, seen은 화면에서 본 버전이다(update·skip은 새 버전, back은 쓰는 버전). 이미 켠 묶음에 read를 주어 켜면 읽는 법만 바뀐다 */
export type AgentMove = { do: "on"; base: number; packs: string[]; read?: Read } | { do: "off"; base: number; packs: string[] } | { do: "take"; base: number; take: Take } | { do: "update" | "skip" | "back"; seen: Record<string, number> };
/** 막은 까닭: code는 화면이 제 말로 옮길 고정 이름, reason은 사람이 읽는 글. stale이면 다시 읽으면 된다 */
export type RefusalCode =
  | "not_owner" | "not_member" | "org_not_linked" | "owner_unknown" | "cannot_make" | "cannot_edit" | "not_org_owner"
  | "no_pack" | "pack_in_use" | "first_no_tags" | "not_taken" | "agent_changed" | "first_changed" | "pack_changed" | "used_changed" | "newer_version" | "already_latest" | "no_back"
  | "items_missing" | "items_conversation" | "items_kind" | "items_dropped" | "items_no_record";
export type Refusal = { code: RefusalCode; reason: string; stale?: true };
/** 이 요청을 지금 받을 수 있나. 여러 묶음이면 모두 되거나 하나도 안 된다. 본 버전이 지금과 다르면 stale(다시 읽으라) */
export function refusal(now: AgentPacks, v: AgentMove, known: ReadonlySet<string>): Refusal | null {
  if ("base" in v && v.base !== now.rev) return { code: "agent_changed", reason: "그새 이 에이전트의 묶음이 바뀌었어요", stale: true };
  if (v.do === "take") return null;
  for (const id of "packs" in v ? v.packs : Object.keys(v.seen)) {
    if (!known.has(id)) return { code: "no_pack", reason: `없는 묶음이에요: ${id}` };
    if (!("seen" in v)) continue;
    const u = now.packs.get(id), seen = v.seen[id];
    if (!u) return { code: "not_taken", reason: `이 에이전트가 받지 않는 묶음이에요: ${id}`, stale: true };
    if (v.do === "back") {
      if (seen !== u.used) return { code: "used_changed", reason: `그새 쓰는 버전이 바뀌었어요: ${id}`, stale: true };
      if (u.prev === null) return { code: "no_back", reason: `되돌릴 앞 버전이 없어요: ${id}` };
    } else {
      if (seen !== u.latest) return { code: "newer_version", reason: `그새 더 새 버전이 나왔어요: ${id}`, stale: true };
      if (u.used === u.latest) return { code: "already_latest", reason: `이미 새 버전을 쓰고 있어요: ${id}`, stale: true };
    }
  }
  return null;
}
/** 남길 고름 줄(이미 그대로인 켜기·끄기·받는 법은 남기지 않는다) */
export function movesOf(now: AgentPacks, v: AgentMove): Omit<MoveRow, "seq">[] {
  if (v.do === "take") return v.take === now.take ? [] : [{ move: "take", pack: null, version: null, take: v.take, read: null }];
  if (v.do === "off") return v.packs.filter((p) => now.packs.has(p)).map((pack) => ({ move: v.do, pack, version: null, take: null, read: null }));
  if (v.do === "on") return v.packs.filter((p) => { const u = now.packs.get(p); return !u || (v.read !== undefined && v.read !== u.read); }).map((pack) => ({ move: v.do, pack, version: null, take: null, read: v.read ?? null }));
  return Object.entries(v.seen).map(([pack, version]) => ({ move: v.do, pack, version, take: null, read: null }));
}

/** 부르는 쪽의 사실(문이 읽어 준다): number는 부르는 구성원의 전화망 번호 */
export type PackCaller = { scoped: boolean; who: string | null; number: string | null; person: boolean; role: Role | null };
/** 이 사람이 그 에이전트의 주인인가. 답을 못 얻었으면 아님과 섞지 않고 까닭을 준다: 그 조직의 에이전트가 아님·조직이 아직 이어지지 않음·지금 확인할 수 없음 */
export type Owned = { ok: true; owned: boolean } | { ok: false; code: "not_member" | "org_not_linked" | "owner_unknown"; reason: string };
/** 에이전트의 묶음은 그 에이전트의 주인(사람)만 바꾼다. 조직 관리자·서비스 열쇠·에이전트 자신도 못 하고, 주인을 모르면 막는다 @intent principle:data.fail-loudly@1 */
export function agentRefusal(owned: Owned): Refusal | null {
  return !owned.ok ? { code: owned.code, reason: owned.reason } : owned.owned ? null : { code: "not_owner", reason: "이 에이전트의 주인만 바꿔요" };
}
/** 새 버전이 기다리는 에이전트들의 주인 확인 → 보는 사람의 것이 하나라도 기다리나. 주인인 것이 없는데 모르는 것이 남으면 없다고 하지 않고 모름(null)과 까닭 @intent principle:data.fail-loudly@1 */
export function mineWaiting(owned: readonly Owned[]): { waiting: boolean | null; code: RefusalCode | null; why: string | null } {
  if (owned.some((o) => o.ok && o.owned)) return { waiting: true, code: null, why: null };
  const unknown = owned.find((o) => !o.ok && o.code !== "not_member");
  return unknown && !unknown.ok ? { waiting: null, code: unknown.code, why: unknown.reason } : { waiting: false, code: null, why: null };
}
/** 주인인지 물어볼 사람의 번호. 사람이 아니거나 번호가 없으면 null(물을 것도 없이 주인이 아니다) */
export const askAs = (c: PackCaller): string | null => (!c.scoped && c.person ? c.number : null);
/** 묶음 만들기: 조직의 글을 고칠 수 있는 구성원과 조직의 서비스 열쇠 */
export const makeRefusal = (c: PackCaller): Refusal | null =>
  !c.scoped && (c.who === null || (c.role !== null && c.role !== "read")) ? null : { code: "cannot_make", reason: "묶음은 조직의 글을 고칠 수 있는 구성원만 만들어요" };
/** 묶음 고치기: 만든 이와 조직 주인·관리자, 조직의 서비스 열쇠. 기본 묶음에 든 것(first)은 고르지 않은 모든 에이전트에게 가므로 조직 주인만 */
export const editRefusal = (c: PackCaller, by: string | null, first: boolean): Refusal | null =>
  makeRefusal(c) ?? (first ? firstRefusal(c) : c.who === null || c.who === by || c.role === "owner" || c.role === "admin" ? null : { code: "cannot_edit", reason: "묶음은 만든 이와 조직 주인·관리자만 고쳐요" });
/** 기본 묶음 고치기: 고른 적 없는 모든 에이전트가 받는 글이 바뀌므로 조직 주인(사람)만 한다 */
export const firstRefusal = (c: PackCaller): Refusal | null =>
  !c.scoped && c.person && c.role === "owner" ? null : { code: "not_org_owner", reason: "기본 묶음은 조직 주인만 바꿔요" };
/** 기본 묶음에는 저절로 담는 태그를 걸지 못한다: 글을 쓰는 누구나 모든 에이전트에게 새 글을 보내게 된다(모두에게 가는 것은 조직 주인이 하나씩 고른다) */
export const firstTagRefusal = (pack: string, first: boolean, tags: readonly string[]): Refusal | null =>
  first && tags.length ? { code: "first_no_tags", reason: `기본 묶음에는 저절로 담는 태그를 걸지 않아요: ${pack}` } : null;
/** 묶음 치우기: 고칠 수 있는 이가 하고, 기본 묶음(first)이거나 받는 에이전트(taking)가 하나라도 있으면 막는다 */
export const removeRefusal = (c: PackCaller, by: string | null, taking: number, first: boolean): Refusal | null =>
  editRefusal(c, by, false) ?? (first ? { code: "pack_in_use", reason: "새 에이전트가 켠 채 시작하는 기본 묶음이에요" } : taking > 0 ? { code: "pack_in_use", reason: `이 묶음을 받는 에이전트가 ${taking}개 있어요` } : null);

const LINE = /^[^\n\r]{1,100}$/;
/** tags는 저절로 담는 태그: 이 가운데 하나라도 새로 붙은 글이 들어온다 */
export type PackIn = { line: string; items: string[]; tags?: string[] };
/** 고치기: base는 읽은 버전, lineBase는 읽은 이름, tagsBase는 읽은 tagsRev(그새 바뀌었으면 막는다). 바꾸는 칸만 온다. 이름과 태그는 버전을 올리지 않아 읽은 바탕을 따로 견준다. lineBase는 이 칸을 모르는 화면이 있어 없어도 된다 */
export type PackEdit = { base: number; line?: string; lineBase?: string; items?: string[]; tags?: string[]; tagsBase?: number };
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const lineIn = (v: unknown): string | null => (typeof v === "string" && LINE.test(v.trim()) ? v.trim() : null);
const idsIn = (v: unknown): string[] | null =>
  Array.isArray(v) && v.length > 0 && v.length <= PACK_MAX_ITEMS && v.every((i) => typeof i === "string" && ID.test(i)) ? [...new Set(v as string[])].sort() : null;
const NO_LINE = "line은 한 줄 100자까지의 이름이에요", NO_ITEMS = `items는 항목 id 1~${PACK_MAX_ITEMS}개예요`;
/** 한 묶음에 거는 태그 수의 위 */
export const PACK_MAX_TAGS = 10;
const NO_TAGS = `tags는 100자까지의 태그 이름 ${PACK_MAX_TAGS}개까지예요(없으면 빈 목록)`;
const tagsIn = (v: unknown): string[] | null => {
  if (!Array.isArray(v) || !v.every((t): t is string => typeof t === "string" && LINE.test(t.trim()))) return null;
  const tags = [...new Set(v.map((t) => t.trim()))];
  return tags.length <= PACK_MAX_TAGS ? tags : null;
};
const isVersion = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) < 2 ** 31;

export function packIn(v: unknown): PackIn | string {
  const o = obj(v), line = lineIn(o?.line), items = idsIn(o?.items), tags = o?.tags === undefined ? undefined : tagsIn(o.tags);
  return line === null ? NO_LINE : items === null ? NO_ITEMS : tags === null ? NO_TAGS : { line, items, ...(tags ? { tags } : {}) };
}
export function packEdit(v: unknown): PackEdit | string {
  const o = obj(v);
  if (!isVersion(o?.base)) return "base는 읽은 버전이에요";
  if (o!.line === undefined && o!.items === undefined && o!.tags === undefined) return "바꿀 칸(line·items·tags)을 줘요";
  const line = o!.line === undefined ? undefined : lineIn(o!.line), items = o!.items === undefined ? undefined : idsIn(o!.items), tags = o!.tags === undefined ? undefined : tagsIn(o!.tags);
  const lineBase = line === undefined || o!.lineBase === undefined ? undefined : lineIn(o!.lineBase);
  if (lineBase === null) return "lineBase는 읽은 이름(line)이에요";
  if (tags && !(Number.isSafeInteger(o!.tagsBase) && (o!.tagsBase as number) >= 0)) return "tags를 바꿀 때는 tagsBase(읽은 tagsRev)를 줘요";
  return line === null ? NO_LINE : items === null ? NO_ITEMS : tags === null ? NO_TAGS : { base: o!.base as number, ...(line !== undefined ? { line } : {}), ...(lineBase !== undefined ? { lineBase } : {}), ...(items ? { items } : {}), ...(tags ? { tags, tagsBase: o!.tagsBase as number } : {}) };
}
/** 기본 묶음 고치기: base는 읽은 first.rev, packs는 새 목록 전체(비우면 기본 묶음 없음) */
export type FirstIn = { base: number; packs: string[] };
export function firstIn(v: unknown): FirstIn | string {
  const o = obj(v), packs = Array.isArray(o?.packs) && o.packs.length === 0 ? [] : idsIn(o?.packs);
  if (!(Number.isSafeInteger(o?.base) && (o!.base as number) >= 0)) return "base는 읽은 first.rev예요";
  return packs ? { base: o!.base as number, packs } : "packs는 묶음 id 목록이에요(없으면 빈 목록)";
}
export function agentMove(v: unknown): AgentMove | string {
  const o = obj(v), base = o?.base;
  if ((o?.do === "take" || o?.do === "on" || o?.do === "off") && !(Number.isSafeInteger(base) && (base as number) >= 0)) return "base는 읽은 rev예요";
  switch (o?.do) {
    case "take": return o.take === "auto" || o.take === "check" ? { do: "take", base: base as number, take: o.take } : "take는 auto나 check예요";
    case "on": case "off": {
      const packs = idsIn(o.packs), read = o.read;
      if (!packs) return "packs는 묶음 id 목록이에요";
      if (read === undefined) return { do: o.do, base: base as number, packs };
      return o.do === "on" && (READS as readonly unknown[]).includes(read) ? { do: "on", base: base as number, packs, read: read as Read } : `read는 켤 때(on)만 주고 ${READS.join("이나 ")}예요`;
    }
    case "update": case "skip": case "back": {
      const seen = obj(o.seen), all = Object.entries(seen ?? {});
      return all.length > 0 && all.length <= PACK_MAX_ITEMS && all.every(([id, n]) => ID.test(id) && isVersion(n)) ? { do: o.do, seen: seen as Record<string, number> } : "seen은 { 묶음 id: 화면에서 본 버전 }이에요";
    }
    default: return "do는 on·off·take·update·skip·back 가운데 하나예요";
  }
}

/** 한 번에 거를 태그 수의 위 */
export const FIND_MAX_TAGS = 10;
/** 묶음에 담을 항목 찾기: q는 제목·id에 든 말, tags는 모두 맞아야 하는 태그, untagged는 태그 없는 것만, after는 앞 쪽의 next */
export type PackFind = { q?: string; sort?: Sort; tags?: string[]; untagged?: true; after?: string };
/** 종류 하나(비우면 모두). 찾기와 태그 세기가 같이 읽는다 */
export function sortIn(p: URLSearchParams): { sort?: Sort } | string {
  const sort = p.get("sort");
  if (sort !== null && !(SORTS as readonly string[]).includes(sort)) return `sort는 ${SORTS.join("·")} 가운데 하나예요`;
  return sort !== null ? { sort: sort as Sort } : {};
}
export function packFind(p: URLSearchParams): PackFind | string {
  const q = p.get("q")?.trim(), sort = sortIn(p), after = p.get("after"), tags = [...new Set(p.getAll("tag").map((t) => t.trim()).filter(Boolean))], untagged = p.get("untagged");
  if (q && q.length > 100) return "q는 100자까지예요";
  if (typeof sort === "string") return sort;
  if (tags.length > FIND_MAX_TAGS || tags.some((t) => t.length > 100)) return `tag는 100자까지, ${FIND_MAX_TAGS}개까지예요`;
  if (untagged !== null && untagged !== "1") return "untagged는 1이에요";
  if (untagged !== null && tags.length) return "tag와 untagged는 같이 쓰지 않아요";
  if (after !== null && !ID.test(after)) return "after는 앞 답의 next예요";
  return { ...(q ? { q } : {}), ...sort, ...(tags.length ? { tags } : {}), ...(untagged !== null ? { untagged: true } : {}), ...(after !== null ? { after } : {}) };
}
