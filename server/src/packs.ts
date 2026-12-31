/**
 * 조직 안 묶음의 문(읽고 쓰기만, 판정은 pack.ts): 묶음 만들기·고치기·읽기와 에이전트마다 받는 법.
 * 쓰기는 모두 항목 쓰기 잠금 안에서 한다: 든 글이 바뀌어 저절로 오르는 버전(023 트리거)과 한 줄로 서야 본 버전 확인이 맞는다
 * @intent principle:code.one-owner@1 principle:code.server-judges@1 principle:code.same-check@1
 */
import { randomBytes } from "node:crypto";
import { fullPacks, PACKS_FULL_MAX, packBodyText, packSize } from "../../src/contracts/pack-load";
import { MEMORY_FIELDS } from "../../src/contracts/memory";
import { VOCAB_FIELDS, VOCAB_LABEL } from "../../src/contracts/vocab";
import { lockItemWrites } from "./item-lock";
import { itemAccess, NUMBER_BOOK_PREFIX, numberBookOf } from "./memory-access";
import { type AgentMove, type AgentPacks, agentPacks, agentRefusal, askAs, type Changes, changesOf, dropped, editRefusal, type FirstIn, firstRefusal, type FirstRow, firstTagRefusal, kindsOf, liveOf, makeRefusal, mineWaiting, type MoveRow, movesOf, type Owned, PACK_MAX_ITEMS, type PackCaller, type PackEdit, type PackFind, type PackIn, type PackText, type Read, type Refusal, type RefusalCode, refusal, removeRefusal, type Sort, sortOf, type Take, type VersionRow, waits } from "./pack";
import { hasTags, newlyTagged, type TagLine, tagLines, tagsOf, type Words } from "./pack-tags";
import { wordRules } from "./store-entry";
import type { Role } from "./policy";
import type { Sql } from "./ports";
import type { Caller } from "./shapes";

/** 이 사람(번호)이 그 에이전트의 주인인지 그때 묻는 자리(주인은 neuron이 갖지도 담아 두지도 않는다). linked는 이은 Emer 조직 id(잇지 않았으면 null). 달지 않으면 모름이라 바꾸기를 막는다 */
export type OwnsAgent = (c: Caller, agent: string, person: string, linked: string | null) => Promise<Owned>;
/** 여러 에이전트의 주인을 한 번에 묻는 자리(답은 넣은 차례대로). 하나씩 묻기를 되풀이해 채우지 않는다: 목록을 읽을 때마다 바깥에 에이전트 수만큼 물음이 간다. 달지 않으면 목록과 알림은 모름이다 */
export type OwnsAgents = (c: Caller, agents: readonly string[], person: string, linked: string | null) => Promise<readonly Owned[]>;
const FAILED: Owned = { ok: false, code: "owner_unknown", reason: "이 에이전트의 주인을 지금 확인할 수 없어요" };
const NO_OWNERS: Owned = { ok: false, code: "owner_unknown", reason: "이 에이전트의 주인을 아직 확인할 수 없어요" };

export type Counts = Record<Sort, number>;
/** 이 답의 조직: neuron 조직 id와 이은 Emer 조직 id(잇지 않았으면 null). 묶음은 조직 하나에 딸리고 한 답에는 한 조직의 것만 든다 */
export type OrgOut = { id: string; linked: string | null };
/** by는 만든 구성원의 이름, byNumber는 그 전화망 번호(열쇠로 만들었으면 null) */
export type PackLine = { id: string; line: string; by: string | null; byNumber: string | null; version: number; updatedAt: string; counts: Counts; /** 마지막 버전의 전문 글자 수: 늘 읽기로 켜면 느는 읽는 양 */ size: number; /** 고른 적이 있는 에이전트 가운데 지금 이 묶음을 받는 수 */ agents: number; /** 기본 묶음인가 */ first: boolean; /** 저절로 담는 태그 */ tags: string[]; /** 태그를 고친 횟수(고칠 때 tagsBase로 돌려준다) */ tagsRev: number; /** 담을 수 있는 수가 다 차 더 들어오지 않나 */ full: boolean; canEdit: boolean };
export type PackOut = PackLine & { items: { id: string; sort: Sort; line: string }[]; versions: { version: number; by: string | null; byNumber: string | null; at: string; tagged: boolean }[] };
export type PacksOut = { org: OrgOut; can: { make: boolean; code: RefusalCode | null; why: string | null }; packs: PackLine[] };
export type FoundOut = { items: { id: string; sort: Sort; line: string; tags: string[] }[]; /** 더 있으면 after에 넣을 값 */ next: string | null };
/** 담을 수 있는 항목의 태그마다 몇 개인가. none은 태그 없는 항목 수 */
export type TagsOut = { tags: TagLine[]; none: number };
export type PackVersionOut = { id: string; line: string; version: number; at: string; items: (PackText & { sort: Sort })[]; /** 견준 앞 버전(첫 버전이면 null) */ from: number | null; changes: Changes };
/** 바꿀 수 있나: 못 하면 code·why에 까닭 */
export type Can = { change: boolean; code: RefusalCode | null; why: string | null };
export type UsingOut = { id: string; line: string; /** 저절로 담는 태그(PackLine과 같다) */ tags: string[]; /** 늘 읽기인가 필요할 때 찾기인가 */ read: Read; used: number; latest: number; /** 새 버전이 기다리나 */ waiting: boolean; skipped: boolean; /** 되돌리면 갈 버전(없으면 null) */ back: number | null };
type AgentHead = { agent: string; /** on·off·take의 base로 돌려줄 값 */ rev: number; take: Take; /** 새 버전이 기다리는 묶음 수 */ waiting: number; can: Can };
export type AgentLine = AgentHead & { packs: (UsingOut & { /** 기다리는 버전에서 바뀐 수(기다리지 않으면 null) */ counts: Record<keyof Changes, number> | null })[] };
/** 고름을 남긴 적이 없는 에이전트의 값. packs는 기본 묶음, can은 기본 묶음을 바꿀 수 있나 */
export type FirstOut = { rev: number; take: Take; packs: string[]; can: Can };
/** first는 고름을 남긴 적이 없어 agents에 없는 에이전트의 값 */
export type AgentsOut = { org: OrgOut; first: FirstOut; agents: AgentLine[] };
export type AgentOut = AgentHead & { /** 고른 적이 없어 기본 묶음을 따르는 중인가 */ follows: boolean; /** 「늘 읽기」 묶음의 전문을 더한 글자 수와 한 세션에 전문으로 싣는 상한 */ reading: { size: number; max: number }; packs: (UsingOut & { /** 쓰는 버전의 전문 글자 수 */ size: number; /** 늘 읽기인데 상한에 밀려 제목만 실리나 */ over: boolean; /** 기다리는 버전에서 바뀐 것(기다리지 않으면 null) */ changes: Changes | null })[] };
/** 보는 사람이 주인인 에이전트 가운데 새 버전이 기다리는 것이 있나. null은 주인인지 몰라 답할 수 없음(까닭은 code·why) */
export type WaitingOut = { org: OrgOut } & ReturnType<typeof mineWaiting>;
export type PackBlocked = { ok: false; blocked: true } & Refusal;

/** 항목 찾기 한 쪽의 수 */
export const FIND_PAGE = 50;
/** 태그를 보려고 한 번에 읽는 줄 수 */
const TAG_READ = 2000;
const no = (r: Refusal): PackBlocked => ({ ok: false, blocked: true, ...r });
const iso = (d: Date) => new Date(d).toISOString();
type ItemRow = PackText & { scope: string | null; seq: string | number | null };
/** 묶음에 든 글의 읽는 양(글자 수): 세션이 싣는 것과 같은 셈이다 @intent principle:code.same-check@1 */
const sizeOf = (items: readonly PackText[]): number => packSize(items.map((t) => { const sort = sortOf(t.kind)!; return { id: t.id, sort, line: t.line, text: packBodyText(sort, t.body) }; }));
/** 몸에서 버렸나와 태그를 아는 칸만 */
const light = (body: string) => `jsonb_strip_nulls(jsonb_build_object('attrs', ${body}->'attrs', 'values', ${body}->'values', 'state', ${body}->'state'))`;
const ITEM_ROW = `select t.id, t.kind, t.line, ${light("t.body")} as body, t.scope_id as scope,
  (select h.seq from item_changes h where h.org_id = t.org_id and h.item_id = t.id and h.after ? 'rev' order by h.seq desc limit 1) as seq from items t`;
/** 담지 못하는 까닭과 그 말(먼저 볼 것부터) */
const UNFIT = [
  ["items_missing", "없는 항목이에요"], ["items_conversation", "대화 기억은 묶음에 담지 않아요"], ["items_kind", "원칙·지침·기억만 담아요"],
  ["items_dropped", "이제 쓰지 않는 글이에요"], ["items_no_record", "바뀐 기록이 없어 버전에 담을 수 없어요"],
] as const satisfies readonly (readonly [RefusalCode, string])[];
/** 이 항목을 묶음에 담을 수 있나(찾기와 담기가 같이 쓴다). 볼 수 없는 항목은 없는 것과 같은 말로 답한다(있다는 것도 알리지 않는다) @intent principle:code.same-check@1 */
const unfit = (c: Caller, r: ItemRow): (typeof UNFIT)[number][0] | null =>
  itemAccess(c, r.id, r.scope) !== null ? "items_missing" : numberBookOf(r.id, r.scope) !== null ? "items_conversation"
    : sortOf(r.kind) === null ? "items_kind" : dropped(r) ? "items_dropped" : r.seq === null ? "items_no_record" : null;
type TextRow = PackText & { pack: string; version: number; scope: string | null };

export function packs(asOrg: <T>(org: string, fn: (s: Sql) => Promise<T>) => Promise<T>, roleOf: (s: Sql, org: string, who: string) => Promise<Role | null>, ownsAgent?: OwnsAgent, ownsAgents?: OwnsAgents) {
  const callerOf = async (s: Sql, c: Caller): Promise<PackCaller> => {
    const [m] = c.who === undefined ? [] : await s.query<{ kind: string; number: string | null }>(
      "select m.kind, n.number from members m left join member_numbers n on n.org_id = m.org_id and n.who = m.who where m.org_id = $1 and m.who = $2", [c.org, c.who]);
    return {
      scoped: c.scope !== undefined || c.door !== undefined || (c.who === undefined && c.number !== undefined),
      who: c.who ?? null, number: c.number ?? m?.number ?? null, person: m?.kind === "person" && c.kind !== "agent",
      role: c.who === undefined ? null : await roleOf(s, c.org, c.who),
    };
  };
  /** 부르는 쪽이 이 에이전트를 바꿀 수 있나. 바깥(전화망)에 묻는 동안 거래도 잠금도 쥐지 않는다 */
  type Asker = { person: string | null; linked: string | null };
  const ownedBy = async (c: Caller, agent: string, by: Asker): Promise<Owned> => {
    if (by.person === null) return { ok: true, owned: false };
    if (!ownsAgent) return NO_OWNERS;
    try { return await ownsAgent(c, agent, by.person, by.linked); } catch { return FAILED; }
  };
  /** 여러 에이전트의 주인(넣은 차례대로). 못 물어도 목록은 선다 @intent principle:code.contain-failure@1 */
  const ownedByAll = async (c: Caller, agents: readonly string[], by: Asker): Promise<Owned[]> => {
    const { person, linked } = by;
    if (person === null) return agents.map(() => ({ ok: true, owned: false }));
    if (!ownsAgents) return agents.map(() => NO_OWNERS);
    const got = await ownsAgents(c, agents, person, linked).catch((): readonly Owned[] => []);
    return agents.map((_, i) => got[i] ?? FAILED);
  };
  const canFrom = (r: Refusal | null): Can => ({ change: r === null, code: r?.code ?? null, why: r?.reason ?? null });
  const orgOf = async (s: Sql, org: string): Promise<OrgOut> => ({ id: org, linked: (await s.query<{ linked: string | null }>("select emer_org as linked from orgs where id = $1", [org]))[0]?.linked ?? null });
  const askerOf = (c: Caller): Promise<Asker> => asOrg(c.org, async (s) => ({ person: askAs(await callerOf(s, c)), linked: (await orgOf(s, c.org)).linked }));
  /**
   * 버전들에 든 글. 볼 수 없는 책으로 옮겨 간 항목은 빼고 준다(지금 자리로 판정한다). brief면 몸은 버렸나를 아는 칸만 온다
   */
  const textsOf = async (s: Sql, c: Caller, want: readonly { pack: string; version: number }[], brief = false): Promise<(pack: string, version: number) => PackText[]> => {
    // 같은 버전을 여럿이 물어도(에이전트마다 같은 묶음) 한 번만 읽는다
    const uniq = [...new Map(want.map((w) => [`${w.pack}@${w.version}`, w])).values()];
    const rows = uniq.length ? await s.query<TextRow>(
      `select i.pack_id as pack, i.version, i.item_id as id, h.after->>'kind' as kind, h.after->>'line' as line, t.scope_id as scope,
         ${brief ? light("(h.after->'body')") : "h.after->'body'"} as body
       from unnest($2::text[], $3::int[]) as w(pack, version)
         join pack_version_items i on i.org_id = $1 and i.pack_id = w.pack and i.version = w.version
         join item_changes h on h.org_id = i.org_id and h.seq = i.change_seq
         join items t on t.org_id = i.org_id and t.id = i.item_id
       order by i.item_id`, [c.org, uniq.map((w) => w.pack), uniq.map((w) => w.version)]) : [];
    const by = new Map<string, PackText[]>();
    for (const r of rows) {
      if (numberBookOf(r.id, r.scope) !== null || itemAccess(c, r.id, r.scope) !== null) continue;
      const k = `${r.pack}@${r.version}`;
      by.set(k, [...(by.get(k) ?? []), { id: r.id, kind: r.kind, line: r.line, body: r.body }]);
    }
    return (pack, version) => by.get(`${pack}@${version}`) ?? [];
  };
  /** 기본 묶음을 고친 일들(차례대로) */
  const firstsOf = async (s: Sql, org: string): Promise<FirstRow[]> =>
    (await s.query<{ seq: string | number; packs: string[] }>("select seq, packs from pack_firsts where org_id = $1 order by seq", [org])).map((f) => ({ packs: f.packs, seq: Number(f.seq) }));
  /** 지금 기본 묶음에 들었나 */
  const isFirst = async (s: Sql, org: string, id: string): Promise<boolean> => (await firstsOf(s, org)).at(-1)?.packs.includes(id) ?? false;
  const versionsOf = async (s: Sql, org: string, ids: readonly string[]): Promise<VersionRow[]> =>
    (ids.length ? await s.query<{ pack: string; version: number; seq: string | number }>("select pack_id as pack, version, seq from pack_versions where org_id = $1 and pack_id = any($2::text[])", [org, ids]) : []).map((v) => ({ ...v, seq: Number(v.seq) }));
  /** 고른 적이 없는 에이전트의 지금 */
  const firstOf = async (s: Sql, org: string): Promise<AgentPacks> => { const firsts = await firstsOf(s, org); return agentPacks(await versionsOf(s, org, [...new Set(firsts.flatMap((f) => f.packs))]), [], firsts); };
  const firstOut = async (s: Sql, c: Caller): Promise<FirstOut> => { const { rev, take, packs: on } = await firstOf(s, c.org); return { rev, take, packs: [...on.keys()].sort(), can: canFrom(firstRefusal(await callerOf(s, c))) }; };
  /** 에이전트 하나의 지금(고른 적이 없으면 처음 값) */
  const stateOf = async (s: Sql, org: string, agent: string): Promise<AgentPacks> => (await statesOf(s, org, agent)).get(agent) ?? await firstOf(s, org);
  /** 에이전트들의 지금(고름을 남긴 적이 있는 에이전트, only면 그 하나) */
  const statesOf = async (s: Sql, org: string, only?: string): Promise<Map<string, AgentPacks>> => {
    const moves = await s.query<{ agent: string; seq: string | number; move: MoveRow["move"]; pack: string | null; version: number | null; take: Take | null; read: Read | null }>(
      "select agent, seq, move, pack_id as pack, version, take, read from pack_moves where org_id = $1 and ($2::text is null or agent = $2) order by seq", [org, only ?? null]);
    if (moves.length === 0) return new Map();
    const firsts = await firstsOf(s, org), versions = await versionsOf(s, org, [...new Set([...moves.flatMap((m) => m.pack ?? []), ...firsts.flatMap((f) => f.packs)])]);
    const by = new Map<string, MoveRow[]>();
    for (const { agent, ...m } of moves) by.set(agent, [...(by.get(agent) ?? []), { ...m, seq: Number(m.seq) }]);
    return new Map([...by].map(([agent, ms]) => [agent, agentPacks(versions, ms, firsts)]));
  };
  const usingOf = (now: AgentPacks, lines: ReadonlyMap<string, { line: string; tags: string[] }>): UsingOut[] => [...now.packs].map(([id, u]) => ({
    id, line: lines.get(id)?.line ?? "", tags: lines.get(id)?.tags ?? [], read: u.read, used: u.used, latest: u.latest, waiting: waits(u), skipped: u.used !== u.latest && u.skipped === u.latest, back: u.prev,
  })).sort((a, b) => a.line.localeCompare(b.line, "ko") || (a.id < b.id ? -1 : 1));
  const linesOf = async (s: Sql, org: string) => new Map((await s.query<{ id: string; line: string; tags: string[] }>("select id, line, tags from packs where org_id = $1 and removed_at is null", [org])).map((p) => [p.id, p]));

  const packLines = async (s: Sql, c: Caller, only?: string): Promise<(PackLine & { items: PackText[] })[]> => {
    const rows = await s.query<{ id: string; line: string; by: string | null; byNumber: string | null; version: number; at: Date; tags: string[]; tagsRev: number }>(
      `select distinct on (p.id) p.id, p.line, p.tags, p.tags_rev as "tagsRev", p.by, p.by_number as "byNumber", v.version, v.at from packs p join pack_versions v on v.org_id = p.org_id and v.pack_id = p.id
       where p.org_id = $1 and p.removed_at is null and ($2::text is null or p.id = $2) order by p.id, v.version desc`, [c.org, only ?? null]);
    const texts = await textsOf(s, c, rows.map((r) => ({ pack: r.id, version: r.version })));
    const using = [...(await statesOf(s, c.org)).values()], first = (await firstsOf(s, c.org)).at(-1)?.packs ?? [], who = await callerOf(s, c);
    return rows.map((r) => {
      const items = liveOf(texts(r.id, r.version)), counts: Counts = { principle: 0, guide: 0, memory: 0 };
      for (const t of items) { const k = sortOf(t.kind); if (k) counts[k]++; }
      return { id: r.id, line: r.line, by: r.by, byNumber: r.byNumber, version: r.version, updatedAt: iso(r.at), counts, size: sizeOf(items), agents: using.filter((u) => u.packs.has(r.id)).length, first: first.includes(r.id), tags: r.tags, tagsRev: r.tagsRev, full: items.length >= PACK_MAX_ITEMS, canEdit: editRefusal(who, r.by, first.includes(r.id)) === null, items };
    });
  };
  /** 조직의 분류 표(여럿이면 한데 읽는다). 표가 없거나 틀린 줄이 있어도 찾기는 선다: 태그를 글자 그대로 맞댄다 @intent principle:code.contain-failure@1 */
  const vocabIn = async (s: Sql, org: string): Promise<Words> => {
    const rules = await wordRules();
    const rows = await s.query<{ id: string; line: string; values: Record<string, unknown> | null; up: string[] | null }>(
      `select w.id, w.line, w.body->'values' as values, (select array_agg(l.to_id) from links l where l.org_id = w.org_id and l.from_id = w.id and l.name = $3) as up
       from items d join items w on w.org_id = d.org_id and w.body_doc = d.id
       where d.org_id = $1 and d.kind = 'doc' and d.body->'row'->>'종류' = $2 and w.kind = 'row' order by d.id, w.body->'order', w.id`, [org, VOCAB_LABEL, VOCAB_FIELDS.parent]);
    return { rules, vocab: rules.vocabOf(rows.map((r) => ({ id: r.id, title: r.line, values: { ...r.values, [VOCAB_FIELDS.parent]: r.up ?? [] } }))).vocab };
  };
  /** 담을 수 있는 항목을 id 차례로 size줄씩 읽는다. last는 이어 읽을 자리(끝이면 null) */
  type Fit = { items: ItemRow[]; last: string | null };
  const fitRows = async (s: Sql, c: Caller, f: PackFind, after: string, size: number): Promise<Fit> => {
    const rows = await s.query<ItemRow>(
      `${ITEM_ROW} where t.org_id = $1 and t.kind = any($2::text[]) and t.id > $3 and ($4 = '' or strpos(lower(t.line), lower($4)) > 0 or strpos(t.id, lower($4)) > 0)
         and not starts_with(t.id, $5) and not starts_with(coalesce(t.scope_id, ''), $5)
         and (not $7::boolean or t.body->'values'->>$8 <> '' or t.body->'attrs'->>$8 <> '') order by t.id limit $6`, [c.org, kindsOf(f.sort), after, f.q ?? "", NUMBER_BOOK_PREFIX, size, f.tags !== undefined, MEMORY_FIELDS.when]);
    return { items: rows.filter((r) => unfit(c, r) === null), last: rows.length < size ? null : rows.at(-1)!.id };
  };
  /** 담을 항목마다 마지막 글을 남긴 줄. 담을 수 없는 것이 하나라도 있으면 까닭 */
  const pick = async (s: Sql, c: Caller, ids: readonly string[]): Promise<{ ok: true; rows: { id: string; seq: string | number }[] } | ({ ok: false } & Refusal)> => {
    const rows = await s.query<ItemRow>(`${ITEM_ROW} where t.org_id = $1 and t.id = any($2::text[])`, [c.org, ids]);
    const why = new Map(rows.map((r) => [r.id, unfit(c, r)]));
    const some = (xs: readonly string[]) => `${xs.slice(0, 5).join(", ")}${xs.length > 5 ? ` 외 ${xs.length - 5}개` : ""}`;
    for (const [code, say] of UNFIT) {
      const bad = ids.filter((i) => (why.has(i) ? why.get(i) : "items_missing") === code);
      if (bad.length) return { ok: false, code, reason: `${say}: ${some(bad)}` };
    }
    return { ok: true, rows: rows.map((r) => ({ id: r.id, seq: r.seq! })) };
  };
  const putVersion = async (s: Sql, c: Pick<Caller, "org" | "who" | "number">, pack: string, version: number, rows: readonly { id: string; seq: string | number }[], tagged = false) => {
    await s.query("insert into pack_versions(org_id, pack_id, version, by, by_number, tagged) values ($1, $2, $3, $4, $5, $6)", [c.org, pack, version, c.who ?? null, c.number ?? null, tagged]);
    await s.query("insert into pack_version_items(org_id, pack_id, version, item_id, change_seq) select $1, $2, $3, i, q from unnest($4::text[], $5::bigint[]) as w(i, q)",
      [c.org, pack, version, rows.map((r) => r.id), rows.map((r) => String(r.seq))]);
  };
  const agentOut = async (s: Sql, c: Caller, agent: string, can: Can): Promise<AgentOut> => {
    const now = await stateOf(s, c.org, agent);
    const using = usingOf(now, await linesOf(s, c.org));
    const texts = await textsOf(s, c, using.flatMap((u) => [{ pack: u.id, version: u.used }, ...(u.waiting ? [{ pack: u.id, version: u.latest }] : [])]));
    const sizes = new Map(using.map((u) => [u.id, sizeOf(liveOf(texts(u.id, u.used)))]));
    const always = using.filter((u) => u.read === "always").map((u) => ({ id: u.id, size: sizes.get(u.id)! })), full = fullPacks(always);
    return { agent, rev: now.rev, follows: now.follows, take: now.take, waiting: using.filter((u) => u.waiting).length, can, reading: { size: always.reduce((n, p) => n + p.size, 0), max: PACKS_FULL_MAX },
      packs: using.map((u) => ({ ...u, size: sizes.get(u.id)!, over: u.read === "always" && !full.has(u.id), changes: u.waiting ? changesOf(texts(u.id, u.used), texts(u.id, u.latest)) : null })) };
  };

  return {
    /**
     * 이번 거래가 쓴 글 가운데 저절로 담는 태그가 새로 붙은 것을 그 묶음의 새 버전에 담는다. 항목을 쓰는 길이 여럿이라 모두가 지나는 거래 끝(door.ts asOrg)에서 한 번 부른다.
     * 새 버전은 든 글의 마지막 글을 모두 담으므로, 같은 거래가 든 글도 고쳤어도 트리거(023)가 버전을 하나 더 올리지 않는다. 수가 차면 찬 데까지만 담고 묶음이 full로 알린다
     * @intent principle:code.one-implementation@1 principle:code.only-changed@1
     */
    takeTagged: async (s: Sql, org: string): Promise<void> => {
      const watching = await s.query<{ id: string; tags: string[]; version: number }>(
        `select p.id, p.tags, (select max(v.version) from pack_versions v where v.org_id = p.org_id and v.pack_id = p.id) as version
         from packs p where p.org_id = $1 and p.removed_at is null and p.tags <> '{}' order by p.id`, [org]);
      if (watching.length === 0) return;
      const wrote = await s.query<{ id: string; before: PackText | null; after: PackText; by: string | null; number: string | null }>(
        `select item_id as id, before, after, by, by_number as number from item_changes where org_id = $1 and at = now() and after ? 'rev' order by seq`, [org]);
      if (wrote.length === 0) return;
      const by = { org, who: wrote.at(-1)!.by ?? undefined, number: wrote.at(-1)!.number ?? undefined };
      // 한 거래가 같은 글을 여러 번 썼으면 처음의 앞과 마지막의 뒤를 견준다
      const changed = new Map<string, { before: PackText | null; after: PackText }>();
      for (const w of wrote) changed.set(w.id, { before: changed.has(w.id) ? changed.get(w.id)!.before : w.before, after: w.after });
      const c: Caller = { org }, words = await vocabIn(s, org);
      for (const p of watching) {
        const come = [...changed].filter(([, x]) => newlyTagged(words, x.before, x.after, p.tags)).map(([id]) => id);
        if (come.length === 0) continue;
        const had = (await textsOf(s, c, [{ pack: p.id, version: p.version }], true))(p.id, p.version).map((t) => t.id);
        const rows = await s.query<ItemRow>(`${ITEM_ROW} where t.org_id = $1 and t.id = any($2::text[]) order by t.id`, [org, [...had, ...come]]);
        const fit = rows.filter((r) => unfit(c, r) === null), kept = fit.filter((r) => had.includes(r.id));
        const add = fit.filter((r) => !had.includes(r.id)).slice(0, Math.max(0, PACK_MAX_ITEMS - kept.length));
        if (add.length) await putVersion(s, by, p.id, p.version + 1, [...kept, ...add].map((r) => ({ id: r.id, seq: r.seq! })), true);
      }
    },
    /** 묶음 표: 이름·종류마다 몇 개·마지막 버전·받는 에이전트 수 */
    packs: (c: Caller): Promise<PacksOut> => asOrg(c.org, async (s) => {
      const r = makeRefusal(await callerOf(s, c));
      return { org: await orgOf(s, c.org), can: { make: r === null, code: r?.code ?? null, why: r?.reason ?? null }, packs: (await packLines(s, c)).map(({ items: _, ...p }) => p) };
    }),
    /** 묶음에 담을 수 있는 항목 찾기(id 차례로 한 쪽씩) */
    findItems: (c: Caller, f: PackFind): Promise<FoundOut> => asOrg(c.org, async (s) => {
      const found: FoundOut["items"] = [], v = await vocabIn(s, c.org);
      // 태그로 거르면 맞는 것이 드물어 한 번에 많이 읽는다
      const size = f.tags || f.untagged ? TAG_READ : FIND_PAGE * 4;
      for (let after = f.after ?? "";;) {
        const rows = await fitRows(s, c, f, after, size);
        for (const r of rows.items) {
          const tags = tagsOf(v, r);
          if (f.untagged ? tags.length > 0 : f.tags && !hasTags(v, tags, f.tags)) continue;
          if (found.length === FIND_PAGE) return { items: found, next: found.at(-1)!.id };
          found.push({ id: r.id, sort: sortOf(r.kind)!, line: r.line, tags });
        }
        if (rows.last === null) return { items: found, next: null };
        after = rows.last;
      }
    }),
    /** 담을 수 있는 항목의 태그마다 몇 개인가(찾기와 같은 판정) */
    itemTags: (c: Caller, sort?: Sort): Promise<TagsOut> => asOrg(c.org, async (s) => {
      const v = await vocabIn(s, c.org), all: string[][] = [];
      for (let after: string | null = ""; after !== null;) {
        const rows: Fit = await fitRows(s, c, sort ? { sort } : {}, after, TAG_READ);
        all.push(...rows.items.map((r) => tagsOf(v, r)));
        after = rows.last;
      }
      return tagLines(v, all);
    }),
    /** 묶음 하나: 마지막 버전에 든 것의 제목과 버전들(새것부터) */
    pack: (c: Caller, id: string): Promise<PackOut | null> => asOrg(c.org, async (s) => {
      const [p] = await packLines(s, c, id);
      if (!p) return null;
      const versions = await s.query<{ version: number; by: string | null; byNumber: string | null; at: Date; tagged: boolean }>("select version, by, by_number as \"byNumber\", at, tagged from pack_versions where org_id = $1 and pack_id = $2 order by version desc", [c.org, id]);
      return { ...p, items: p.items.map((t) => ({ id: t.id, sort: sortOf(t.kind)!, line: t.line })), versions: versions.map((v) => ({ ...v, at: iso(v.at) })) };
    }),
    /** 버전 하나의 글과, from(비우면 바로 앞) 버전에서 바뀐 것. 옛 버전도 그때 글 그대로 */
    packVersion: (c: Caller, id: string, version: number, from?: number): Promise<PackVersionOut | null> => asOrg(c.org, async (s) => {
      const prev = from ?? (version > 1 ? version - 1 : null);
      const rows = await s.query<{ version: number; line: string; at: Date }>(
        "select v.version, p.line, v.at from pack_versions v join packs p on p.org_id = v.org_id and p.id = v.pack_id where v.org_id = $1 and v.pack_id = $2 and p.removed_at is null and v.version = any($3::int[])", [c.org, id, [version, ...(prev === null ? [] : [prev])]]);
      const v = rows.find((r) => r.version === version);
      if (!v || (prev !== null && !rows.some((r) => r.version === prev))) return null;
      const texts = await textsOf(s, c, rows.map((r) => ({ pack: id, version: r.version }))), now = texts(id, version);
      return { id, line: v.line, version, at: iso(v.at), items: liveOf(now).map((t) => ({ ...t, sort: sortOf(t.kind)! })), from: prev, changes: changesOf(prev === null ? [] : texts(id, prev), now) };
    }),
    /** 묶음 만들기(버전 1) */
    makePack: (c: Caller, v: PackIn): Promise<{ ok: true; id: string; version: number } | PackBlocked> => asOrg(c.org, async (s) => {
      const denied = makeRefusal(await callerOf(s, c));
      if (denied) return no(denied);
      await lockItemWrites(s, c.org);
      const got = await pick(s, c, v.items);
      if (!got.ok) return no({ code: got.code, reason: got.reason });
      const id = `pack-${randomBytes(8).toString("hex")}`;
      await s.query("insert into packs(org_id, id, line, by, by_number, tags) values ($1, $2, $3, $4, $5, $6)", [c.org, id, v.line, c.who ?? null, c.number ?? null, v.tags ?? []]);
      await putVersion(s, c, id, 1, got.rows);
      return { ok: true, id, version: 1 };
    }),
    /** 묶음 고치기: 든 것이 달라지면 버전이 하나 오르고, 이름만 바꾸면 오르지 않는다 */
    editPack: (c: Caller, id: string, v: PackEdit): Promise<{ ok: true; id: string; version: number } | PackBlocked> => asOrg(c.org, async (s) => {
      await lockItemWrites(s, c.org);
      const [p] = await s.query<{ line: string; by: string | null; version: number; tagsRev: number }>(
        "select p.line, p.by, p.tags_rev as \"tagsRev\", (select max(v.version) from pack_versions v where v.org_id = p.org_id and v.pack_id = p.id) as version from packs p where p.org_id = $1 and p.id = $2 and p.removed_at is null", [c.org, id]);
      if (!p) return no({ code: "no_pack", reason: `없는 묶음이에요: ${id}` });
      const first = await isFirst(s, c.org, id), denied = editRefusal(await callerOf(s, c), p.by, first) ?? firstTagRefusal(id, first, v.tags ?? []);
      if (denied) return no(denied);
      if (v.base !== p.version || (v.lineBase !== undefined && v.lineBase !== p.line) || (v.tags && v.tagsBase !== p.tagsRev)) return no({ code: "pack_changed", reason: "그새 묶음이 바뀌었어요", stale: true });
      let version = p.version;
      if (v.items) {
        const got = await pick(s, c, v.items);
        if (!got.ok) return no({ code: got.code, reason: got.reason });
        const had = liveOf((await textsOf(s, c, [{ pack: id, version }], true))(id, version)).map((t) => t.id);
        if (had.join("\n") !== v.items.join("\n")) await putVersion(s, c, id, ++version, got.rows);
      }
      if (v.line !== undefined) await s.query("update packs set line = $3 where org_id = $1 and id = $2", [c.org, id, v.line]);
      if (v.tags) await s.query("update packs set tags = $3, tags_rev = tags_rev + 1 where org_id = $1 and id = $2", [c.org, id, v.tags]);
      return { ok: true, id, version };
    }),
    /** 묶음 치우기: 줄과 버전은 남기고 어디에도 보이지 않게 한다. 받는 에이전트가 있으면 막는다(그 에이전트가 받는 글은 주인만 바꾼다). 켜기와 같은 잠금 안에서 본다 @intent principle:data.no-loss@1 */
    removePack: (c: Caller, id: string): Promise<{ ok: true; id: string } | PackBlocked> => asOrg(c.org, async (s) => {
      await lockItemWrites(s, c.org);
      const [p] = await s.query<{ by: string | null }>("select by from packs where org_id = $1 and id = $2 and removed_at is null", [c.org, id]);
      if (!p) return no({ code: "no_pack", reason: `없는 묶음이에요: ${id}` });
      const denied = removeRefusal(await callerOf(s, c), p.by, [...(await statesOf(s, c.org)).values()].filter((u) => u.packs.has(id)).length, await isFirst(s, c.org, id));
      if (denied) return no(denied);
      await s.query("update packs set removed_at = clock_timestamp(), removed_by = $3, removed_by_number = $4 where org_id = $1 and id = $2", [c.org, id, c.who ?? null, c.number ?? null]);
      return { ok: true, id };
    }),
    /** 고름을 남긴 적이 있는 에이전트마다 받는 법과 묶음의 읽는 법, 쓰는·기다리는 버전, 바꿀 수 있나, 기다리는 버전에서 바뀐 수 */
    agentsPacks: async (c: Caller): Promise<AgentsOut> => {
      const read = await asOrg(c.org, async (s) => {
        const lines = await linesOf(s, c.org), states = [...(await statesOf(s, c.org))].map(([agent, now]) => ({ agent, now, using: usingOf(now, lines) }));
        const texts = await textsOf(s, c, states.flatMap(({ using }) => using.filter((u) => u.waiting).flatMap((u) => [{ pack: u.id, version: u.used }, { pack: u.id, version: u.latest }])));
        const countsOf = (u: UsingOut) => { const d = changesOf(texts(u.id, u.used), texts(u.id, u.latest)); return { added: d.added.length, changed: d.changed.length, removed: d.removed.length }; };
        return { org: await orgOf(s, c.org), first: await firstOut(s, c), agents: states.map(({ agent, now, using }) => ({
          agent, rev: now.rev, take: now.take, waiting: using.filter((u) => u.waiting).length, packs: using.map((u) => ({ ...u, counts: u.waiting ? countsOf(u) : null })),
        })) };
      });
      const owned = await ownedByAll(c, read.agents.map((a) => a.agent), await askerOf(c));
      const agents = read.agents.map((a, i): AgentLine => ({ ...a, can: canFrom(agentRefusal(owned[i]!)) }));
      return { org: read.org, first: read.first, agents: agents.sort((a, b) => (a.agent < b.agent ? -1 : 1)) };
    },
    /** 기본 묶음 고치기: 아직 고른 적이 없는 에이전트가 다음 세션부터 받는다. 이미 고른 에이전트는 그대로다. 치우기와 같은 잠금 안에서 본다 */
    setFirst: (c: Caller, v: FirstIn): Promise<{ ok: true; first: FirstOut } | PackBlocked> => asOrg(c.org, async (s) => {
      const denied = firstRefusal(await callerOf(s, c));
      if (denied) return no(denied);
      await lockItemWrites(s, c.org);
      const now = await firstOut(s, c), known = await linesOf(s, c.org), missing = v.packs.find((p) => !known.has(p));
      if (v.base !== now.rev) return no({ code: "first_changed", reason: "그새 기본 묶음이 바뀌었어요", stale: true });
      if (missing !== undefined) return no({ code: "no_pack", reason: `없는 묶음이에요: ${missing}` });
      const tagged = (await s.query<{ id: string; tags: string[] }>("select id, tags from packs where org_id = $1 and id = any($2::text[]) order by id", [c.org, v.packs])).map((p) => firstTagRefusal(p.id, true, p.tags)).find((r) => r !== null);
      if (tagged) return no(tagged);
      if ([...new Set(v.packs)].sort().join("\n") === now.packs.join("\n")) return { ok: true, first: now };
      await s.query("insert into pack_firsts(org_id, packs, by, by_number) values ($1, $2, $3, $4)", [c.org, v.packs, c.who ?? null, c.number ?? null]);
      return { ok: true, first: await firstOut(s, c) };
    }),
    /** 홈의 알림 한 줄: 보는 사람의 에이전트에 새 버전이 기다리나. 기다리는 에이전트의 주인만 묻는다 */
    packsWaiting: async (c: Caller): Promise<WaitingOut> => {
      const { org, agents } = await asOrg(c.org, async (s) => ({ org: await orgOf(s, c.org), agents: [...(await statesOf(s, c.org))].filter(([, now]) => [...now.packs.values()].some(waits)).map(([agent]) => agent) }));
      return { org, ...mineWaiting(agents.length ? await ownedByAll(c, agents, await askerOf(c)) : []) };
    },
    /** 에이전트 하나의 받는 법·쓰는 버전·기다리는 버전과 거기서 바뀐 것. 고른 적이 없으면 처음 값 */
    agentPacks: async (c: Caller, agent: string): Promise<AgentOut> => {
      const can = canFrom(agentRefusal(await ownedBy(c, agent, await askerOf(c))));
      return asOrg(c.org, (s) => agentOut(s, c, agent, can));
    },
    /**
     * 에이전트의 묶음 바꾸기: 켜기(읽는 법)·끄기·받는 법·업데이트·건너뛰기·되돌리기. 여럿이면 모두 되거나 하나도 안 된다. 답은 바뀐 뒤의 지금
     * @intent principle:data.fail-loudly@1
     */
    moveAgent: async (c: Caller, agent: string, v: AgentMove): Promise<{ ok: true; now: AgentOut } | PackBlocked> => {
      const denied = agentRefusal(await ownedBy(c, agent, await askerOf(c)));
      if (denied) return no(denied);
      return asOrg(c.org, async (s) => {
        await lockItemWrites(s, c.org);
        const now = await stateOf(s, c.org, agent);
        const bad = refusal(now, v, new Set((await linesOf(s, c.org)).keys()));
        if (bad) return no(bad);
        for (const m of movesOf(now, v))
          await s.query("insert into pack_moves(org_id, agent, move, pack_id, version, take, read, by, by_number) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)", [c.org, agent, m.move, m.pack, m.version, m.take, m.read, c.who ?? null, c.number ?? null]);
        return { ok: true, now: await agentOut(s, c, agent, canFrom(null)) };
      });
    },
  };
}
