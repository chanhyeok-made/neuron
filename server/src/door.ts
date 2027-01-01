/**
 * 문 하나(파사드): 웹·CLI·MCP·파일 하나 꼴이 모두 이 길만 부른다. 모든 읽기·쓰기는 조직을 정한 트랜잭션 안에서 돌고,
 * 조직 경계는 이 코드가 아니라 DB 행 보안이 막는다(여기서 org_id로 거르는 것은 뜻을 드러낼 뿐이다).
 * 못 보는 항목은 빈 답이 아니라 막힘으로 답한다(없는 것과 남의 것을 가르지 않아 있는지도 새지 않는다)
 * @intent principle:code.one-facade@1 principle:code.one-api@1
 */
import { createHash, randomBytes } from "node:crypto";
import { approvalWriterProblem, HOOK_APPROVAL_KIND } from "../../src/contracts/hook-approval";
import { MEMORY_FIELDS, MEMORY_STATES, type MemoryRow, memoryIndex, REMEMBER_MAX, rowTag } from "../../src/contracts/memory";
import { CONTEXT_KIND, contextLineProblem, type RecentContext, recentContext } from "../../src/contracts/context";
import { bookMove, isNumberBook, itemAccess, memoryAccess, numberBookOf, OPEN_ADD, OPEN_CLOSED, OPEN_MARK, OWNER_MARK, type OwnerAt, ownerRefusal, payloadIdsOnly, proposalIds, ROW_OWNER_MARK, writeRefusal } from "./memory-access";
import { approval, type ProposalGot, type ProposalIn, type Proposed } from "./approval";
import { type CopyRow, itemCopy } from "./item-copy";
import { lockItemWrites, sameTx, wroteItems } from "./item-lock";
import type { Written } from "./watch";
import type { WireAnswer } from "../../src/contracts/source";
import type { DocHeadBody, ItemOut } from "../../src/setup/domain/neuron-rows";
import type { ItemsPort } from "../../src/setup/adapters/neuron-store";
import type { StoreCall } from "../../src/source/adapters/store-wire";
import { INTENT_KINDS } from "../../src/intent/vocabulary";
import { CHANGE_FIELDS, RETIRED } from "../../src/intent/changes";
import { changelogOf, EDIT_ATTRS, editRefusal, type IntentEdit } from "./intent-edit";
import { intentEngine, storeEngine } from "./store-entry";
import { DEFAULT_TTL_DAYS, type Lifecycle, LIFECYCLE_ID, LIFECYCLE_KIND, LIFECYCLE_PROPOSER, lifecycleIn, lifecycleOf, type LifecycleOut, type LifeRow } from "./lifecycle";
import type { Sql } from "./ports";
import type { Asserted } from "./assertion";
import { type Copied, emerCopy, GONE } from "./emer-copy";
import type { OrgClaim, OrgReader } from "./emer-org";
import { type BundleCopy, type BundleOut, FILE_KIND, type FileSource, type FirstReceipt, mayManageBundles, pickItems, PUBLIC_NOTICE, type ItemRow, type PublishIn, type ReceiptOut, type RenderFiles, renderFilesOf, resolveReceipt } from "./bundle";
import type { Fill } from "./fill";
import { type OwnsAgent, type OwnsAgents, packs } from "./packs";
import { EXPORT_TABLES, exportOf, type ExportTable, type OrgExport } from "./export";
import { INVITE_DAYS, invitable, inviteState, type InviteState } from "./invite";
import { firstPath, mayLinkEmer, type Me, orgActs, orgRole } from "./me";
import { type DbDoc, type DbRow, isProjectList, type OrgSummary, orgSummary } from "./summary";
import { planUse, plans, RENDER_DAYS } from "./plan";
import { ORG_SCOPE, type Role } from "./policy";
import { type Caller, DOOR_ONLY, ID, MEMORY_KIND, NUMBER, READ_ONLY, Refused, WHO } from "./shapes";

export { type Caller, ID, MEMORY_KIND, Refused } from "./shapes";
export type ItemIn = { id: string; kind: string; line?: string; body?: Record<string, unknown>; scope?: string };
export type Item = Required<Omit<ItemIn, "scope">> & { scope: string | null; rev: number };
/**
 * 색인 한 줄. 항목 칸 둘은 아직 body 안의 이름으로 둔다(설계 판 2의 항목 칸 출처·상태, 걸음 1b에서 칸으로 올린다):
 * source = 어디서 왔나(저장소·커밋·경로·라이선스·저작권 표시), state = "off"면 켜지지 않은 것(실행되는 것은 승인 정책을 지나야 켠다)
 */
export type IndexLine = { id: string; kind: string; line: string; rev: number; source: unknown; state: string | null; /** 글(body.text)의 md5: 달라고 할 때만 */ print?: string | null };
export type Got ={ ok: true; item: Item } | { ok: false; blocked: true };
/** 관계 줄 하나: 관계 이름과 어디로(id), 기대는 판(rev, 없으면 판을 따지지 않음). 틀은 관계 이름의 뜻을 모른다 */
export type Link = { name: string; to: string; rev: number | null };
export type LinkLine = Link & { from: string };
/** 한 항목에서 나가는 줄의 차례: 쓸 때 준 차례, 차례가 없는 옛 줄은 그 뒤에 이름·가리킨 id 차례로 */
const linkRank = (t = "") => `${t}position nulls last, ${t}name, ${t}to_id`;
const LINK_RANK = linkRank();
const INTENT_ITEM_KINDS = Object.keys(INTENT_KINDS);
export type LinksPut = { ok: true; added: number; removed: number; count: number } | { ok: false; blocked: true };
/** 관계 이름·어디로의 모양: 한 줄, 길이 상한(관계 이름은 원천의 칸 이름 그대로라 한글이 온다) */
export const LINK_NAME = /^[^\n\r`]{1,100}$/, LINK_TO = /^[^\s`]{1,200}$/;

/** 열쇠 원문의 최소 길이(짧은 값은 추측으로 뚫린다) */
export const MIN_KEY = 32;
/** 번호가 어느 조직에도 이어지지 않았을 때의 막힘(웹이 이 까닭일 때만 「새 조직 만들기」를 그린다) */
export const NO_ORG = "이 번호가 이어진 조직·구성원이 없어요";
/** Emer에 이은 조직에서 번호 잇기를 막는 까닭: 번호 구성원의 정본은 Emer 조직이라 손으로 이은 줄은 다음 맞추기에 걷힌다 */
export const EMER_MANAGED = "이 조직의 구성원은 Emer 조직에서 관리해요: 에이전트를 Emer 조직에 들이면 첫 부르기에 저절로 구성원이 돼요";
/** 스스로 만든 조직의 첫 구성원 이름 */
export const FOUNDER = "owner";
/** 조직 이름: 한 줄, 60자까지 */
export const ORG_NAME = /^[^\n\r]{1,60}$/;
/** 초대 하나(만든 사람·조직 주인이 본다): 상태는 사실에서 계산한다(invite.ts) */
export type InviteOut = { id: string; who: string; role: Role; by: string | null; createdAt: string; expiresAt: string; usedAt: string | null; state: InviteState };
type InviteRow = { id: string; who: string; role: Role; by: string | null; created_at: Date | string; expires_at: Date | string; used_at: Date | string | null; revoked_at: Date | string | null; now: Date | string };
const iso = (v: Date | string) => new Date(v).toISOString();
const inviteOut = (r: InviteRow): InviteOut => ({ id: r.id, who: r.who, role: r.role, by: r.by, createdAt: iso(r.created_at), expiresAt: iso(r.expires_at), usedAt: r.used_at ? iso(r.used_at) : null, state: inviteState(r, new Date(r.now)) });
const INVITE_COLS = "id, who, role, by, created_at, expires_at, used_at, revoked_at, clock_timestamp() as now";
type Blocked = { ok: false; blocked: true; reason: string };
/** 에이전트 열쇠 하나(원문 없음): 언제 냈나·끊었나 */
export type AgentKey = { id: string; who: string; createdAt: string; revokedAt: string | null };
/** 끊은 문 열쇠: 구성원이 아니라 문서 하나에 매인다 */
export type DoorKey = { id: string; door: string; createdAt: string; revokedAt: string };
/** 조직의 서비스 열쇠로 부른 것인가: 문 열쇠의 등록과 끊기가 같은 판정을 쓴다 */
const orgService = (c: Caller): boolean => c.who === undefined && c.scope === undefined && c.number === undefined && c.door === undefined;
const keyOut = (r: { id: string; who: string; created_at: Date | string; revoked_at: Date | string | null }): AgentKey => ({ id: r.id, who: r.who, createdAt: iso(r.created_at), revokedAt: r.revoked_at ? iso(r.revoked_at) : null });
/** 받지 못한 초대의 까닭(상태마다) */
const NOT_OPEN: Record<Exclude<InviteState, "open">, string> = { used: "이미 받은 초대예요", revoked: "거둔 초대예요", expired: "기한이 지난 초대예요: 초대한 사람에게 새 초대를 부탁해요" };
/** 메모리 항목의 종류: 행 하나가 memory, 책(소개 글)이 memory-book. 책 id가 행들의 범위다 */
export const MEMORY_BOOK_KIND = "memory-book";
/**
 * 메모리 행 하나를 항목으로(걸음 1a): id·제목·칸 값은 원천 그대로, order는 원천이 낸 차례(색인의 줄 차례와 새로움 동률을 이것으로 가른다).
 * 기한(expires)은 칸만 두고 들일 때 비운다: 원천에 기한이 없고, 짐작으로 채우지 않는다(설계 판 2 5절, 기한은 수명 걸음 7이 정한다)
 */
export type MemoryItemBody = { values: Record<string, unknown>; order: number; expires: string | null };
export type MemoryImport = { added: number; changed: number; same: number; missing: number; count: number };
/** 값 같음: jsonb는 객체 칸 차례를 바꿔 돌려주므로 칸 이름을 정렬해 견준다 */
const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canon(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
export const hashKey = (raw: string) => createHash("sha256").update(raw).digest("hex");

type Row = CopyRow;
const itemOf = (r: Row): Item => ({ id: r.id, kind: r.kind, line: r.line, body: r.body, scope: r.scope_id, rev: r.rev });

/**
 * 판 붙은 사본 두기: 열쇠마다 마지막으로 지은 값 하나를 판과 함께 두고, 같은 판이면 다시 짓지 않는다. 같은 판을 함께 짓는 부름은 한 번 짓기를 나눠 받는다.
 * 판은 지은 값보다 먼저 읽어야 한다(그사이 쓰기가 들면 새 값이 옛 판에 붙을 뿐, 다음 부름이 새 판을 보고 다시 짓는다). 가장 오래 안 쓴 것부터 max를 넘으면 버린다.
 * weight를 주면 지은 값의 무게 합도 weight.max 안으로 둔다(방금 지은 것은 남긴다): 수로만 묶으면 값 하나가 클 때 수 안에서도 메모리가 넘친다
 */
export function versionedCache<T>(max: number, weight?: { of: (t: T) => number; max: number }) {
  type E = { v: string; p: Promise<T>; w: number };
  const m = new Map<string, E>();
  let total = 0;
  const drop = (key: string) => { const e = m.get(key); if (e) { total -= e.w; m.delete(key); } };
  return {
    get(key: string, v: string, build: () => Promise<T>): Promise<T> {
      const hit = m.get(key);
      if (hit && hit.v === v) { m.delete(key); m.set(key, hit); return hit.p; }
      drop(key);
      const p = build();
      const e: E = { v, p, w: 0 };
      m.set(key, e);
      p.then((t) => {
        if (!weight || m.get(key) !== e) return;
        e.w = weight.of(t);
        total += e.w;
        for (const k of m.keys()) { if (total <= weight.max) break; if (k !== key) drop(k); }
      }, () => { if (m.get(key) === e) drop(key); });
      while (m.size > max) drop(m.keys().next().value!);
      return p;
    },
    size: () => m.size,
    weight: () => total,
  };
}
/**
 * GET /v1/items 글 사본의 수(조직·종류 묶음마다 하나, 조직 항목은 10MB까지): 세션이 함께 뜨면 같은 목록을 잇달아 불러, 부름마다 Postgres가
 * 10MB JSON을 새로 지으며 줄을 서 1초를 넘었다(운영 2026-12-15 02:56Z 5번). 판은 조직 조각 모음(itemPieces)의 세대다
 */
const ITEMS_JSON_CACHE_MAX = 16;
/**
 * GET /v1/items 글 사본 무게 합의 위(글자 수, 조각 글 + 다 이은 글): 열쇠가 부르는 쪽마다 갈리자 16개 안에서 10MB 사본이 쌓여 파드가 메모리 한도
 * 256Mi에서 OOM으로 잇달아 죽었다(운영 2026-12-16 10:00~11:20Z, 대화 78ac651241a7e937a810). 글자는 2바이트까지라 많아야 96MB쯤이다
 */
const ITEMS_JSON_CACHE_CHARS = 48_000_000;
/** 지은 사본의 무게: 조각 글에 다 이은 글(text, 부를 때 짓는다)까지 셈해 두 배 */
const itemsJsonChars = (j: ItemsJson) => 2 * j.parts.reduce((n, p) => n + p.text.length, 0);
/** 지은 항목 목록: 같은 판이면 같은 값(참조)이라, 문 밖에서 이 값에 기대 더 지은 것(압축 등)을 둘 수 있다. text는 배열 글, parts는 그 배열의 안을 조각으로(쉼표로 이으면 text의 안) */
export type ItemsJson = { readonly text: string; readonly parts: readonly { key: string; text: string }[] };
/** 조각 끝 고르기: id의 해시로 끝을 정해(평균 PART_EVERY개) 항목을 더하거나 빼도 다른 조각의 끝이 밀리지 않는다 */
const PART_EVERY = 32;
const partEnd = (id: string) => { let h = 0x811c9dc5; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193); return (h >>> 0) % PART_EVERY === 0; };

/**
 * 조직 항목 JSON 조각 모음: 조각을 (id, 판 표시)로 두고, 새로 볼 때마다 판 목록(item-heads.ts가 바뀐 묶음만 받는다)만 견주어 바뀐 행만 다시 받는다.
 * 항목을 쓰면 판 표시가 늘 바뀌니 목록이 같으면 조각도 같다. 바뀐 기록 번호(seq)로 판을 잡으면 번호가 커밋 차례와
 * 어긋날 때(번호 10이 11보다 늦게 커밋) 10을 영영 놓친다(2026-12-15 #815의 빈틈): 행의 판 표시는 그렇지 않다.
 * 판이 바뀐 뒤 첫 부름이 10MB 전체를 다시 짓던 것(운영 05:23Z·05:40Z 1초 넘음)을 바뀐 행만 받게 줄인다. 같은 모음의 새로 보기는 한 줄로 서고,
 * 기다리는 동안 온 부름은 다음 한 번을 나눠 받는다. 모음은 조직과 부르는 종류 묶음마다 하나다: 조직 전체로 두면 아무도 부르지 않는 종류(대화 맥락·파일, 약 5.7M자)까지
 * 새 파드마다 받았다(2026-12-28)
 */
type See = (id: string, scope: string | null) => boolean;
type PieceHead = { readonly id: string; readonly v: string };
type PieceRow = PieceHead & { readonly kind: string; readonly j: string; readonly scope?: string | null };
export type PieceSource = { heads(org: string, kinds: readonly string[]): Promise<readonly PieceHead[]>; rows(org: string, want: readonly PieceHead[]): Promise<readonly PieceRow[]> };
export function itemPieces(read: PieceSource, max = ITEMS_JSON_CACHE_MAX) {
  type Org = { pieces: Map<string, PieceRow>; order: string[]; gen: number; books?: { gen: number; ids: string[] }; running?: Promise<void>; queued?: Promise<void> };
  const orgs = new Map<string, Org>();
  let gens = 0;
  const refresh = async (org: string, kinds: readonly string[], o: Org) => {
    const ids = await read.heads(org, kinds);
    const stale = ids.filter(({ id, v }) => o.pieces.get(id)?.v !== v);
    const keep = new Set(ids.map(({ id }) => id));
    const gone = [...o.pieces.keys()].filter((id) => !keep.has(id));
    const order = ids.map(({ id }) => id);
    const changedOrder = order.length !== o.order.length || order.some((id, i) => id !== o.order[i]);
    if (!stale.length && !gone.length && !changedOrder) return;
    const rows = stale.length ? await read.rows(org, stale) : [];
    for (const id of gone) o.pieces.delete(id);
    for (const r of rows) o.pieces.set(r.id, r);
    // 두 읽기 사이에 지워진 행은 조각이 없다: 목록에서 뺀다(다음 새로 보기가 다시 맞춘다)
    o.order = order.filter((id) => o.pieces.has(id));
    o.gen = ++gens;
  };
  const start = (org: string, kinds: readonly string[], o: Org): Promise<void> => {
    const p = refresh(org, kinds, o).finally(() => { if (o.running === p) o.running = undefined; });
    o.running = p;
    return p;
  };
  return {
    /** 새로 본 뒤의 조각 모음(같은 모음의 새로 보기는 한 줄로). kinds를 비우면 모든 종류 */
    /** see: 부르는 쪽이 볼 수 있는 항목인가(id, 범위). 없으면 모두 */
    /** books: 이 판에 있는 번호 책 id(겹치지 않게, 차례대로). 볼 수 있는 책이 같은 부르는 쪽은 같은 목록을 받는다(사본 열쇠는 이것으로) */
    async fresh(org: string, only?: readonly string[]): Promise<{ gen: number; books: readonly string[]; text: (see?: See) => string; parts: (see?: See) => { key: string; text: string }[] }> {
      const kinds = [...new Set(only ?? [])].sort(), key = JSON.stringify([org, kinds]);
      // 세대는 모음을 버렸다 다시 지어도 겹치지 않게 모두가 하나를 센다(글 사본이 세대를 판으로 쓴다)
      const cur: Org = orgs.get(key) ?? { pieces: new Map(), order: [], gen: ++gens };
      orgs.delete(key);
      orgs.set(key, cur);
      while (orgs.size > max) orgs.delete(orgs.keys().next().value!);
      if (cur.queued) await cur.queued;
      else if (cur.running) {
        const q: Promise<void> = cur.running.catch(() => {}).then(() => { if (cur.queued === q) cur.queued = undefined; return start(org, kinds, cur); });
        cur.queued = q;
        await q;
      } else await start(org, kinds, cur);
      const gen = cur.gen, order = cur.order, pieces = cur.pieces;
      if (cur.books?.gen !== gen) {
        const set = new Set<string>();
        for (const id of order) { const b = numberBookOf(id, pieces.get(id)?.scope ?? null); if (b !== null) set.add(b); }
        cur.books = { gen, ids: [...set].sort() };
      }
      return {
        gen,
        books: cur.books.ids,
        text: (see) => {
          const parts: string[] = [];
          for (const id of order) { const p = pieces.get(id); if (p && (!see || see(id, p.scope ?? null))) parts.push(p.j); }
          return `[${parts.join(",")}]`;
        },
        parts: (see) => {
          const out: { key: string; text: string }[] = [];
          let keys: string[] = [], texts: string[] = [];
          const close = () => { if (texts.length) out.push({ key: keys.join(","), text: texts.join(",") }); keys = []; texts = []; };
          for (const id of order) {
            const p = pieces.get(id);
            if (p && (!see || see(id, p.scope ?? null))) { keys.push(`${id}@${p.v}`); texts.push(p.j); }
            if (partEnd(id)) close();
          }
          close();
          return out;
        },
      };
    },
  };
}

/** 조직의 수명 설정: 항목이 없으면 틀의 기본(재기만), 있으면 그 값, 모양이 틀리면 까닭 */
function lifecycleNow(r: Row | undefined): Lifecycle | string {
  if (!r) return { ttlDays: DEFAULT_TTL_DAYS, propose: false, from: "default" };
  const v = lifecycleIn(r.body);
  return typeof v === "string" ? `수명 항목 ${LIFECYCLE_ID}: ${v}` : { ...v, from: "item" };
}

/** 한 번 쓸기에 조직마다 낼 버리기 제안 수의 위: 승인자의 받은함이 한꺼번에 차지 않게. 남은 것은 다음 쓸기가 낸다(잃지 않는다) */
export const LIFECYCLE_PROPOSE_MAX = 20;

/** 문의 배포 값: 새 조직의 첫 받는 줄(코드에 조직 이름을 두지 않고 배포 값 한 곳에) */
/** emer: Emer 조직 읽기(포트). 없으면 Emer에 이은 조직의 주인 판정은 막힌다 */
/** onWritten: 항목 쓰기(putItem·store)가 확정된 뒤 한 번, 바뀐 항목과 그 부모 문서의 id(쓰기 깨움 watch.ts) */
/** onOwnerRefused: 주인 표시로 쓰기를 막을 때마다(쓸 수 있나 묻기는 빼고) 한 번. 남의 자리에 쓰다 막히는 곳을 세려고 둔다 */
export type OwnerRefused = { org: string; number: string | null; item: string; reason: string };
export type DoorOpts = { ownsAgent?: OwnsAgent; ownsAgents?: OwnsAgents; firstReceipts?: readonly FirstReceipt[]; emer?: OrgReader; onEmerCopied?: (c: Copied) => void; onOwnerRefused?: (r: OwnerRefused) => void; onWritten?: (w: Written) => void };

/**
 * 질의 재기: 한 부름 안의 질의 수와 질의를 기다린 때(ms) 합. 느림 줄이 저장 단계의 때가 DB에 든 것인지 앱 계산에 든 것인지 가르게 단다
 * (풀 대기 0인 op=read가 몰림 때 ~1초씩 걸렸는데 로그만으로 못 갈랐다, 2026-12-24)
 */
export type QueryMeter = { n: number; ms: number; top?: { ms: number; rows: number; what: string } };
/** 질의 글의 이름표: where 뒤 첫 조건 40자(값 없이 자리표만이라 로그에 남겨도 된다). 가장 느린 질의가 어느 찾기인지 가른다(질의 합만으로는 DB가 느린지 앱이 느린지 못 갈랐다, 2026-12-25) */
export const queryWhat = (text: string): string => (/\bwhere\b\s+(?:org_id\s*=\s*\$1\s+and\s+)?([\s\S]*)/i.exec(text)?.[1] ?? text).replace(/\s+/g, " ").trim().slice(0, 40);
const metered = (s: Sql, m: QueryMeter): Sql => sameTx({
  ...s,
  query: async <T>(text: string, params?: readonly unknown[]) => {
    const t = performance.now();
    let rows = 0;
    try { const r = await s.query<T>(text, params); rows = r.length; return r; } finally {
      const ms = performance.now() - t;
      m.n++; m.ms += ms;
      if (!m.top || ms > m.top.ms) m.top = { ms, rows, what: queryWhat(text) };
    }
  },
}, s);

/**
 * 원천 읽기(op=read)가 몸의 길로 찾는 조건. 몸의 길은 저장 생성 칸(022)으로 찾는다: 앱 역할은 행 보안 아래라
 * jsonb 함수(->>) 조건은 색인 조건이 못 되고 조직 항목을 모두 훑는다(운영 DB 로그 1줄 찾기 200~250ms, 2026-12-25).
 * 시험(floor.test)이 앱 역할로 이 조건의 계획을 본다. 읽기는 모두 줄 사본(item-copy.ts)으로 바뀐 줄만 받는다
 */
export const STORE_READ_WHERE = {
  byStoreIds: "org_id = $1 and ((id = any($2::text[]) and kind = any($3::text[])) or (body_row_id = any($2::text[]) and kind = any($4::text[])))",
  under: `org_id = $1 and kind = any($3::text[])
             and (body_parent = $2 or body_doc = $2 or body_row_doc = $2 or (kind = $4 and scope_id = $2))`,
} as const;

/** 종류로 고르는 조건(비우면 조직 모두): 차례가 달라도 같은 묶음이면 판 목록을 같이 쓴다 */
const ofKinds = (kinds?: readonly string[]): [string, readonly unknown[]] =>
  kinds?.length ? ["org_id = $1 and kind = any($2::text[])", [[...new Set(kinds)].sort()]] : ["org_id = $1", []];

export function door(sql: Sql, opts: DoorOpts = {}) {
  /** 항목을 본문째 읽는 길이 모두 함께 쓰는 줄 사본: 바뀐 줄만 DB에서 받는다 */
  const copy = itemCopy();
  /**
   * 원천 요청 하나(거래 하나) 안에서 이미 읽은 줄: 같은 줄을 엔진·쓸 수 있나·주인 사슬이 따로 묻지 않게 한다.
   * 쓰기 할 일은 잠금(tx)을 잡을 때 버리고 담지 않는다(쓴 뒤 다시 읽는 것이 새 값을 봐야 한다). 거래가 끝나면 함께 사라진다
   */
  const readOnce = new WeakMap<Sql, Map<string, Row>>();
  /** 항목 하나. 본문은 사본과 판이 다를 때만 온다(잠금을 잡은 거래 안에서도 볼 줄과 판은 DB가 그 자리에서 정한다) */
  const rowAt = async (s: Sql, org: string, id: string): Promise<Row | undefined> => {
    const once = readOnce.get(s), had = once?.get(id);
    if (had) return had;
    const r = (await copy.rows(s, org, "org_id = $1 and id = $2", [id]))[0];
    if (r) once?.set(id, r);
    return r;
  };
  const itemsJsonCache = versionedCache<ItemsJson>(ITEMS_JSON_CACHE_MAX, { of: itemsJsonChars, max: ITEMS_JSON_CACHE_CHARS });
  const pieces = itemPieces({
    heads: (org, kinds) => asOrg(org, (s) => copy.heads(s, org, ...ofKinds(kinds))),
    rows: (org, want) => asOrg(org, (s) => copy.pieces(s, org, want)),
  });
  /** 항목 목록 글 사본: 볼 수 있는 책(visible, 모두면 "*")과 종류로 나눈다. 부를 때(listItemsJson)와 데울 때(warmItems)가 같은 열쇠를 쓴다 */
  const itemsJsonOf = (org: string, now: Awaited<ReturnType<typeof pieces.fresh>>, kinds: readonly string[] | undefined, visible: "*" | readonly string[], see: ((id: string, scope: string | null) => boolean) | undefined) =>
    itemsJsonCache.get(JSON.stringify([org, [...(kinds ?? [])].sort(), visible]), String(now.gen), async () => { let text: string | undefined; return { get text() { return text ??= now.text(see); }, parts: now.parts(see) }; });
  const asOrg = <T>(org: string, fn: (s: Sql) => Promise<T>) =>
    sql.tx(async (s) => {
      await s.query("select set_config('neuron.org', $1, true)", [org]);
      const out = await fn(s);
      // 항목을 쓰는 모든 길이 여기를 지난다: 태그가 새로 붙은 글을 그 태그를 건 묶음에 같은 거래로 담는다
      if (wroteItems(s)) await takeTagged(s, org);
      return out;
    });
  /** 부르는 쪽이 이 항목을 볼 수 있나(번호 책 판정 itemAccess 한 곳). 공용 길은 모두 이것으로 거른다 */
  const sees = (c: Caller) => (id: string, scope: string | null) => itemAccess(c, id, scope) === null;
  /** 관계 줄의 양 끝(id)의 범위: 번호 책 판정에 쓴다 */
  const scopesOf = async (s: Sql, org: string, ids: readonly string[]) =>
    new Map((ids.length ? await s.query<{ id: string; scope_id: string | null }>("select id, scope_id from items where org_id = $1 and id = any($2::text[])", [org, [...new Set(ids)]]) : []).map((r) => [r.id, r.scope_id]));
  /** 항목의 위 문서(원천 문서 id): 메모리·맥락은 범위(책), 의도는 원천 행 자리의 doc, 행은 몸의 doc, 머리는 몸의 parent(neuron-store의 parentOfItem과 같은 뜻) */
  const parentOfRow = (kind: string, body: unknown, scope: string | null | undefined): string | null => {
    const b = (body ?? {}) as { parent?: unknown; doc?: unknown; row?: { doc?: unknown } };
    if (kind === MEMORY_KIND || kind === CONTEXT_KIND) return scope ?? null;
    const p = (INTENT_ITEM_KINDS.includes(kind) ? b.row?.doc : undefined) ?? b.doc ?? b.parent;
    return typeof p === "string" ? p : null;
  };
  /** 쓰기 하나가 닿은 문서: 그 항목과 부모 문서 */
  const docsOf = (it: { id: string; kind: string; body: unknown; scope?: string | null }): string[] => {
    const up = parentOfRow(it.kind, it.body, it.scope ?? null);
    return up === null ? [it.id] : [it.id, up];
  };
  const markOf = (body: unknown, k: string): unknown => (body && typeof body === "object" ? (body as Record<string, unknown>)[k] : undefined);
  /** 부모 사슬을 위로 걸어 가장 가까운 주인 번호(없으면 null). 돌거나 너무 깊으면 멈춘다 */
  const ownerUp = async (s: Sql, org: string, start: string | null): Promise<{ owner: string | null; top: Row | undefined }> => {
    let id = start, top: Row | undefined;
    const seen = new Set<string>();
    while (id && !seen.has(id) && seen.size < 32) {
      seen.add(id);
      const r = await rowAt(s, org, id);
      if (!r) break;
      top ??= r;
      const o = markOf(r.body, OWNER_MARK);
      if (typeof o === "string") return { owner: o, top };
      id = parentOfRow(r.kind, r.body, r.scope_id);
    }
    return { owner: null, top };
  };
  /** 한 쓰기의 주인 자리(ownerRefusal이 판정한다): 있던 자리는 자기부터, 쓸 자리는 부모부터 본다(새 몸에 적은 owner로 제 것이 되지 않게) */
  const ownerAt = async (s: Sql, org: string, it: { kind: string; body?: unknown; scope?: string | null }, before: Row | undefined): Promise<OwnerAt> => {
    const beforeOwner = before ? (typeof markOf(before.body, OWNER_MARK) === "string" ? markOf(before.body, OWNER_MARK) as string : (await ownerUp(s, org, parentOfRow(before.kind, before.body, before.scope_id))).owner) : null;
    const up = await ownerUp(s, org, parentOfRow(it.kind, it.body, it.scope ?? before?.scope_id ?? null));
    const changed = (k: string) => JSON.stringify(markOf(before?.body, k) ?? null) !== JSON.stringify(markOf(it.body, k) ?? null);
    // 행이 적은 주인: 있던 몸의 칸에서만 읽는다(새 몸에 제 번호를 적어 남의 행을 갖지 못하게). 다른 문서로 옮기는 쓰기와 제 owner 표시가 있는 행은 보통 판정을 따른다
    const field = markOf(up.top?.body, ROW_OWNER_MARK);
    const stays = before !== undefined && before.kind === it.kind && parentOfRow(before.kind, before.body, before.scope_id) === up.top?.id && typeof markOf(before.body, OWNER_MARK) !== "string";
    const named = stays && typeof field === "string" ? markOf(markOf(before.body, "values"), field) : undefined;
    return { isNew: !before, beforeOwner, afterOwner: up.owner, openAdd: markOf(up.top?.body, OPEN_MARK) === OPEN_ADD, rowOwner: typeof named === "string" ? named : null, markChanged: changed(OWNER_MARK) || changed(OPEN_MARK) || changed(ROW_OWNER_MARK) };
  };
  /** 책에 쓰기(메모리 길): 책 자리의 가장 가까운 주인(책 자기부터)을 항목 쓰기와 같은 판정으로 본다 */
  const bookOwnerDenied = async (s: Sql, c: Caller, book: string): Promise<string | null> =>
    c.kind === "agent" ? ownerRefusal(c, { isNew: false, beforeOwner: (await ownerUp(s, c.org, book)).owner, afterOwner: null, openAdd: false, rowOwner: null, markChanged: false }) : null;
  /**
   * 닫은 자리 판정(쓰기 전): 바로 위 문서가 새 행을 받지 않으면(open "closed") 거기에 새로 두거나 옮겨 오는 쓰기를 누구에게나 막는다.
   * 쓰기 잠금을 잡은 거래 안에서 읽고 표시도 같은 잠금 안에서 달린다: 표시가 저장되면 앞서 받은 더하기는 이미 끝났고 뒤의 더하기는 모두 거절된다(뒤늦게 저장되는 행이 없다)
   * @intent principle:code.same-check@1 principle:data.no-loss@2
   */
  const closedDenied = async (s: Sql, org: string, it: { kind: string; body?: unknown; scope?: string | null }, before: Row | undefined): Promise<string | null> => {
    const up = parentOfRow(it.kind, it.body, it.scope ?? before?.scope_id ?? null);
    if (up === null || (before && parentOfRow(before.kind, before.body, before.scope_id) === up)) return null;
    return markOf((await rowAt(s, org, up))?.body, OPEN_MARK) === OPEN_CLOSED ? `문서 ${up}는 새 행을 받지 않아요(닫은 자리)` : null;
  };
  /** 주인 판정(쓰기 전): 확인표로 든 에이전트만 사슬을 건다(사람·열쇠는 판정이 받으니 읽지 않는다) */
  const ownerDenied = async (s: Sql, c: Caller, it: { kind: string; body?: unknown; scope?: string | null }, before: Row | undefined): Promise<string | null> =>
    c.kind === "agent" ? ownerRefusal(c, await ownerAt(s, c.org, it, before)) : null;
  /** 쓰기 길의 주인 거절을 알린다(쓸 수 있나 묻기는 부르지 않는다): 하루 거절 수를 세서 남의 자리에 조용히 막히는 훅을 찾는다 @intent principle:meta.measure@3 */
  const refusedAt = <T extends string | null>(c: Caller, item: string, reason: T): T => {
    if (reason !== null) opts.onOwnerRefused?.({ org: c.org, number: c.number ?? null, item, reason });
    return reason;
  };
  /**
   * 항목 하나 쓰기의 몸(잠금을 잡은 거래 안에서): 누가 닿나·승인 기록 쓴 이·번호 책 경계를 판정하고, 쓰고, 바뀐 기록을 남긴다.
   * 항목 쓰기 길(PUT /v1/items)과 원천 요청 길(POST /v1/store)이 이 하나를 같이 쓴다(같은 판정)
   * @intent principle:code.same-check@1 principle:data.no-loss@2
   */
  const putItemIn = async (s: Sql, c: Caller, it: ItemIn, why?: string): Promise<Item> => {
    if (!ID.test(it.id)) throw new Error(`항목 id 모양이 아니에요: ${it.id}`);
    const deniedNew = itemAccess(c, it.id, it.scope ?? c.scope ?? null);
    if (deniedNew) throw new Refused(deniedNew);
    // 승인 기록(걸음 6c): 쓴 이가 그 승인을 쓸 수 있나는 서버가 판정한다(계약 contracts/hook-approval, 자리와 같은 판정)
    if (it.kind === HOOK_APPROVAL_KIND) {
      const number = (it.body?.by as { number?: unknown } | undefined)?.number;
      const [approver] = typeof number === "string" && NUMBER.test(number)
        ? await s.query<{ who: string; kind: string }>("select m.who, m.kind from member_numbers n join members m on m.org_id = n.org_id and m.who = n.who where n.org_id = $1 and n.number = $2", [c.org, number])
        : [];
      const why = approvalWriterProblem(it.body, c, approver ?? null);
      if (why) throw new Refused(why);
    }
    const before = await rowAt(s, c.org, it.id);
    // 있던 행이 번호 책에 있으면(범위 칸을 비워 보내도 범위는 남는다) 그 책의 판정을 따르고, 범위를 말하지 않으면 있던 범위가 남는다(아래 coalesce):
    // 그 결과가 번호 책 경계를 넘으면 막는다. 쓰기 전에 막아 아무것도 바꾸지 않는다(쓸 수 있나 묻기와 같은 판정)
    const refused = writeRefusal(c, it.id, before ? { scope: before.scope_id } : null, it.scope ?? c.scope);
    if (refused) throw new Refused(refused);
    // 프로젝트 단위 쓰기(주인 표시): 에이전트는 남의 주인 자리에 쓰지 못한다(쓸 수 있나 묻기와 같은 판정)
    const notOwner = refusedAt(c, it.id, await ownerDenied(s, c, { kind: it.kind, body: it.body, scope: it.scope ?? c.scope ?? null }, before));
    if (notOwner) throw new Refused(notOwner);
    const closed = await closedDenied(s, c.org, { kind: it.kind, body: it.body, scope: it.scope ?? c.scope ?? null }, before);
    if (closed) throw new Refused(closed);
    const [row] = await s.query<Row>(
      `insert into items(org_id, id, kind, line, body, scope_id) values ($1, $2, $3, $4, $5, $6)
       on conflict (org_id, id) do update set kind = excluded.kind, line = excluded.line, body = excluded.body, scope_id = coalesce(excluded.scope_id, items.scope_id), rev = items.rev + 1, updated_at = now()
       returning id, kind, line, body, scope_id, rev`,
      [c.org, it.id, it.kind, it.line ?? "", JSON.stringify(it.body ?? {}), it.scope ?? c.scope ?? null],
    );
    const after = itemOf(row!);
    await s.query("insert into item_changes(org_id, item_id, before, after, why, by, by_number) values ($1, $2, $3, $4, $5, $6, $7)", [c.org, it.id, before ? JSON.stringify(itemOf(before)) : null, JSON.stringify(after), why ?? null, c.scope ?? c.who ?? null, c.number ?? null]);
    return after;
  };
  /** 한 항목에서 나가는 관계 줄 바꾸기의 몸(잠금을 잡은 거래 안에서). 관계 줄 길(PUT /v1/links)과 원천 요청 길이 같이 쓴다 */
  const putLinksIn = async (s: Sql, c: Caller, from: string, links: readonly Link[], why?: string, ownerJudged = false): Promise<LinksPut> => {
    if (!ID.test(from)) throw new Error(`항목 id 모양이 아니에요: ${from}`);
    for (const l of links) if (!LINK_NAME.test(l.name) || !LINK_TO.test(l.to)) throw new Error(`관계 줄 모양이 아니에요: ${l.name} → ${l.to}`);
    const key = (l: Link) => `${l.name}\u0000${l.to}`;
    const want = new Map(links.map((l) => [key(l), l]));
    if (want.size !== links.length) throw new Error(`같은 관계 줄이 두 번 있어요: ${from}`);
    const f = await rowAt(s, c.org, from);
    if (!f || !sees(c)(from, f.scope_id)) return { ok: false, blocked: true } as const;
    // 관계 줄도 그 항목의 몫이다: 남의 주인 자리 항목의 줄은 바꾸지 않는다(항목 쓰기와 같은 판정)
    // 같은 거래에서 방금 그 항목을 쓴 길(원천 요청의 put)은 쓰기 때 이미 판정했다(열어 둔 문으로 더한 새 행의 줄도 그 쓰기의 몫이다)
    const notOwner = ownerJudged ? null : refusedAt(c, from, await ownerDenied(s, c, { kind: f.kind, body: f.body, scope: f.scope_id }, f));
    if (notOwner) throw new Refused(notOwner);
    const rows = await s.query<{ name: string; to_id: string; to_rev: number | null; position: number | null }>(`select name, to_id, to_rev, position from links where org_id = $1 and from_id = $2 order by ${LINK_RANK}`, [c.org, from]);
    const at = await scopesOf(s, c.org, [...links.map((l) => l.to), ...rows.map((r) => r.to_id)]);
    const seen = (to: string) => sees(c)(to, at.get(to) ?? null);
    // 볼 수 없는 번호 책 행으로 가는 줄은 달지 않고(줄이 그 행이 있다는 것을 알린다), 있던 그런 줄은 이 쓰기의 몫이 아니라 지우거나 알리지 않고 둔다
    if (links.some((l) => !seen(l.to))) return { ok: false, blocked: true } as const;
    const old = rows.filter((r) => seen(r.to_id)).map((r): Link => ({ name: r.name, to: r.to_id, rev: r.to_rev }));
    const had = new Map(rows.map((r) => [key({ name: r.name, to: r.to_id, rev: r.to_rev }), r]));
    const gone = old.filter((l) => !want.has(key(l)));
    // 준 차례가 곧 이 줄의 자리: 판이나 자리가 다르면 다시 쓴다
    const put = links.map((l, position) => ({ ...l, position })).filter((l) => { const h = had.get(key(l)); return !h || h.to_rev !== l.rev || h.position !== l.position; });
    for (const l of gone) await s.query("delete from links where org_id = $1 and from_id = $2 and name = $3 and to_id = $4", [c.org, from, l.name, l.to]);
    for (const l of put) await s.query("insert into links(org_id, from_id, name, to_id, to_rev, position) values ($1, $2, $3, $4, $5, $6) on conflict (org_id, from_id, name, to_id) do update set to_rev = excluded.to_rev, position = excluded.position", [c.org, from, l.name, l.to, l.rev, l.position]);
    if (gone.length || put.length) await s.query("insert into item_changes(org_id, item_id, before, after, why, by, by_number) values ($1, $2, $3, $4, $5, $6, $7)", [c.org, from, JSON.stringify({ links: old }), JSON.stringify({ links }), why ?? null, c.scope ?? c.who ?? null, c.number ?? null]);
    return { ok: true, added: put.filter((l) => !had.has(key(l))).length, removed: gone.length, count: links.length } as const;
  };
  /**
   * 제안을 부르는 쪽에 보일 모양으로(보기·제안함·내보내기가 같이 쓰는 한 곳): 범위·대상 행·올릴 곳 가운데 볼 수 없는 번호 책이 있으면 몸을 id만 남긴다(승인자 예외, payloadIdsOnly)
   * @intent principle:code.same-check@1
   */
  const shownProposals = async <P extends { scope: string | null; payload: Record<string, unknown> }>(s: Sql, c: Caller, ps: readonly P[]): Promise<P[]> => {
    const see = sees(c), at = await scopesOf(s, c.org, ps.flatMap((p) => proposalIds(p.payload)));
    const hidden = (p: P) => !see("", p.scope) || (typeof p.payload.to === "string" && !see("", p.payload.to)) || proposalIds(p.payload).some((id) => !see(id, at.get(id) ?? null));
    return ps.map((p) => (hidden(p) ? { ...p, payload: payloadIdsOnly(p.payload) } : p));
  };
  /** 책 하나의 수명 판정(GET lifecycle과 수명 쓸기가 같이 쓰는 한 곳). 책이 없으면 막고, 수명 항목이나 기억 행 몸이 틀리면 까닭과 함께 막는다 @intent principle:code.contain-failure@1 principle:data.fail-loudly@1 */
  const bookLife = async (s: Sql, org: string, book: string): Promise<({ ok: true } & LifecycleOut) | { ok: false; blocked: true; reason?: string }> => {
    const rows = await copy.set(s, org, "org_id = $1 and (id = $2 or scope_id = $2 or id = $3)", [book, LIFECYCLE_ID]);
    const head = rows.find((r) => r.id === book && r.kind === MEMORY_BOOK_KIND);
    if (!head) return { ok: false, blocked: true } as const;
    const life = lifecycleNow(rows.find((r) => r.id === LIFECYCLE_ID && r.kind === LIFECYCLE_KIND));
    if (typeof life === "string") return { ok: false, blocked: true, reason: life } as const;
    const [{ today }] = await s.query<{ today: string }>("select to_char(current_date, 'YYYY-MM-DD') as today") as [{ today: string }];
    const mem = rows.filter((r) => r.kind === MEMORY_KIND && r.scope_id === book).map((r) => ({ r, b: r.body as unknown as MemoryItemBody & { state?: unknown } })).sort((x, y) => x.b.order - y.b.order);
    // 공용 putItem은 memory 몸을 보지 않으니, 몸이 틀린 행 하나가 판정(그리고 수명 쓸기 전체)을 TypeError로 죽이지 않게 까닭과 함께 이 책만 막는다
    const bad = mem.find(({ b }) => !b || typeof b.values !== "object" || b.values === null || Array.isArray(b.values));
    if (bad) return { ok: false, blocked: true, reason: `기억 행 ${bad.r.id}: 몸에 values(칸 값 객체)가 없어요` } as const;
    const lifeRows: LifeRow[] = mem.map(({ r, b }) => ({ id: r.id, title: r.line, values: b.values, expires: typeof b.expires === "string" ? b.expires : null, retired: b.state === "retired" }));
    return { ok: true, ...lifecycleOf(String(head.body.intro ?? ""), lifeRows, life, today) } as const;
  };
  /**
   * 조직 항목 위의 저장 포트(거래 하나 안): 읽기는 부르는 쪽이 볼 수 있는 항목만, 쓰기는 항목·관계 줄 쓰기의 몸(putItemIn·putLinksIn)이고 쓴 문서를 written에 모은다.
   * 원천 요청(store)과 웹의 의도 고치기(changeIntent)가 같이 쓴다
   * @intent principle:code.one-implementation@1 principle:code.same-check@1
   */
  const itemsPort = (s: Sql, c: Caller, DOC_ITEM_KINDS: readonly string[], why: string, written: Set<string>): ItemsPort => {
    const see = sees(c);
    // 문 열쇠는 그 문서와 바로 아래 행만 본다(부모 사슬 한 칸)
    const door = c.door;
    const inDoor = (r: { id: string; kind: string; body: unknown; scope_id: string | null }) => door === undefined || r.id === door || parentOfRow(r.kind, r.body, r.scope_id) === door;
    const out = (rows: readonly Row[]): ItemOut[] => rows.filter((r) => see(r.id, r.scope_id) && inDoor(r)).map((r) => ({ id: r.id, kind: r.kind, line: r.line, body: r.body, scope: r.scope_id }));
    // 문 열쇠의 쓰기: 그 문서 바로 아래의 새 행만, 관계 줄 없이(있던 행·문서 자체·다른 자리는 막는다)
    const doorRefusal = async (it: ItemOut, links: readonly unknown[] | null) => {
      if (parentOfRow(it.kind, it.body, it.scope ?? null) !== door || it.id === door || (links !== null && links.length > 0)) return true;
      return (await s.query("select 1 from items where org_id = $1 and id = $2", [c.org, it.id])).length > 0;
    };
    // 원천 id로: 항목 id 그대로가 먼저, 아니면 의도 항목의 원천 행 id(몸의 row.id)
    const byStoreIds = async (ids: readonly string[]): Promise<ItemOut[]> => {
      if (!ids.length) return [];
      const once = readOnce.get(s);
      // 항목 id가 맞는 문서 줄이 먼저라, 이미 읽은 그런 줄은 다시 묻지 않는다. 의도의 원천 행 id는 줄 id가 아니라 늘 묻는다
      const known = ids.flatMap((id) => { const r = once?.get(id); return r && DOC_ITEM_KINDS.includes(r.kind) ? [r] : []; });
      const have = new Set(known.map((r) => r.id)), ask = ids.filter((id) => !have.has(id));
      const got = ask.length ? await copy.rows(s, c.org, STORE_READ_WHERE.byStoreIds, [ask, DOC_ITEM_KINDS, INTENT_ITEM_KINDS]) : [];
      for (const r of got) once?.set(r.id, r);
      const rows = out([...known, ...got]);
      const byId = new Map(rows.filter((r) => DOC_ITEM_KINDS.includes(r.kind)).map((r) => [r.id, r] as const));
      const byRow = new Map(rows.filter((r) => INTENT_ITEM_KINDS.includes(r.kind)).map((r) => [(r.body as { row?: { id?: string } } | null)?.row?.id, r] as const));
      return ids.flatMap((id) => { const r = byId.get(id) ?? byRow.get(id); return r ? [r] : []; });
    };
    return {
      item: async (id) => { const r = await rowAt(s, c.org, id); return r ? out([r])[0] : undefined; },
      byStoreId: async (id) => (await byStoreIds([id]))[0],
      itemsOf: async (ids) => (ids.length ? out(await copy.rows(s, c.org, "org_id = $1 and id = any($2::text[])", [[...ids]])) : []),
      byStoreIds,
      under: async (parent) => out(await copy.set(s, c.org,
        STORE_READ_WHERE.under, [parent, DOC_ITEM_KINDS, MEMORY_KIND])),
      docs: async () => out(await copy.set(s, c.org, ...ofKinds(DOC_ITEM_KINDS))),
      links: async (from) => {
        if (!from.length) return [];
        const rows = await s.query<{ from_id: string; name: string; to_id: string; to_rev: number | null }>(`select from_id, name, to_id, to_rev from links where org_id = $1 and from_id = any($2::text[]) order by from_id, ${LINK_RANK}`, [c.org, [...from]]);
        if (door !== undefined) return [];
        const at = await scopesOf(s, c.org, rows.map((r) => r.to_id));
        return rows.filter((r) => see(r.to_id, at.get(r.to_id) ?? null)).map((r) => ({ from: r.from_id, name: r.name, to: r.to_id, rev: r.to_rev }));
      },
      put: async (it, links) => {
        if (c.readOnly) throw new Refused(READ_ONLY);
        if (door !== undefined && (await doorRefusal(it, links))) throw new Refused(DOOR_ONLY);
        await putItemIn(s, c, { id: it.id, kind: it.kind, line: it.line, body: it.body, ...(it.scope ? { scope: it.scope } : {}) }, why);
        for (const id of docsOf(it)) written.add(id);
        if (!links) return;
        const r = await putLinksIn(s, c, it.id, links.map((l) => ({ ...l, rev: null })), why, true);
        if (!r.ok) throw new Refused(`${it.id}의 관계 줄이 볼 수 없는 항목을 가리켜요`);
      },
      // 쓸 수 있나(space 답의 writable): 쓰기 문(put)과 같은 판정이다. 읽기만 허락한 확인표는 못 쓰고, 있던 행을 그 범위 그대로 쓸 때의 판정(writeRefusal)을 본다
      writable: async (it) => {
        if (c.readOnly || writeRefusal(c, it.id, { scope: it.scope ?? null }, it.scope ?? c.scope) !== null) return false;
        if (door !== undefined) return !(await doorRefusal(it, null));
        const before = await rowAt(s, c.org, it.id);
        return (await ownerDenied(s, c, { kind: it.kind, body: it.body, scope: it.scope ?? null }, before)) === null;
      },
      // 읽기만 허락한 확인표(scope read)는 쓰기 할 일을 시작하지 못한다(쓰기는 모두 잠금 tx 안에서 put으로 간다)
      tx: async (work) => { if (c.readOnly) throw new Refused(READ_ONLY); await lockItemWrites(s, c.org); readOnce.delete(s); return work(); },
    };
  };
  /**
   * 이 의도를 부르는 사람이 화면에서 바로 고칠 수 있나와, 고치는 데 드는 것(원천 문서·바뀐 기록·전역 원칙인가). 보기(intentEdit)와 쓰기(editIntent)가 같이 쓴다.
   * null은 없거나 볼 수 없는 항목
   * @intent principle:code.same-check@1 principle:code.server-judges@1
   */
  const intentAt = async (s: Sql, c: Caller, id: string) => {
    const r = await rowAt(s, c.org, id);
    if (!r || !sees(c)(r.id, r.scope_id)) return null;
    const b = (r.body ?? {}) as { attrs?: Record<string, string>; row?: { doc?: string } };
    const doc = INTENT_ITEM_KINDS.includes(r.kind) ? b.row?.doc : undefined;
    // 엔진은 원천에 든 의도에만 연다: 다른 항목의 화면이 그리기 쪽(조직 값·조립)에 기대지 않게
    const engine = doc === undefined ? null : await intentEngine();
    const global = !!engine && engine.isGlobal(doc!);
    const [m] = c.who ? await s.query<{ kind: "person" | "agent" }>("select kind from members where org_id = $1 and who = $2", [c.org, c.who]) : [];
    const approver = global && !!c.who && (await s.query("select 1 from member_numbers where org_id = $1 and who = $2 and number = any($3::text[])", [c.org, c.who, [...engine!.approvers]])).length > 0;
    const no = editRefusal(
      { scoped: c.scope !== undefined, who: c.who ?? null, kind: m?.kind ?? null, role: c.who ? await roleOf(s, c.org, c.who) : null, readOnly: !!c.readOnly, door: c.door !== undefined },
      { sourced: doc !== undefined, retired: b.attrs?.["상태"] === RETIRED, global, approver });
    if (no !== null || doc === undefined || !engine) return { ok: false as const, reason: no ?? "", rev: r.rev };
    const [head] = await s.query<{ parent: string | null }>("select body->>'parent' as parent from items where org_id = $1 and id = $2", [c.org, doc]);
    const parent = head?.parent ?? null;
    const beside = parent === null ? [] : await s.query<{ id: string }>("select id from items where org_id = $1 and kind = 'doc' and body->>'parent' = $2 and body->>'rowKind' = 'change'", [c.org, parent]);
    const wroteIt = parent !== null ? [] : await s.query<{ doc: string }>("select distinct body->>'doc' as doc from items where org_id = $1 and kind = 'change' and body->'values'->>$2 = $3", [c.org, CHANGE_FIELDS.doc, doc]);
    const log = changelogOf(parent !== null, beside.map((x) => x.id), wroteIt.map((x) => x.doc));
    return log.ok ? { ok: true as const, rev: r.rev, doc, changelog: log.doc, global, engine } : { ok: false as const, reason: log.reason, rev: r.rev };
  };
  /** 부르는 쪽이 줄 수 있는 역할(사람 초대·에이전트 잇기, 조직 역할에서, 범위 열쇠는 없음) */
  const mayGive = async (s: Sql, c: Caller): Promise<Role[]> => {
    if (c.scope !== undefined) return [];
    if (c.who === undefined) return invitable(null, true);
    const roles = await s.query<{ scope: string; role: Role }>("select scope, role from roles where org_id = $1 and who = $2", [c.org, c.who]);
    return invitable(orgRole(roles), false);
  };
  /** 한 구성원의 조직 역할 */
  const roleOf = async (s: Sql, org: string, who: string): Promise<Role | null> =>
    orgRole(await s.query<{ scope: string; role: Role }>("select scope, role from roles where org_id = $1 and who = $2", [org, who]));
  const emer = emerCopy(sql, asOrg, opts.emer, opts.onEmerCopied);
  const { takeTagged, ...packDoor } = packs(asOrg, roleOf, opts.ownsAgent, opts.ownsAgents);
  const { installDefaults: policyDefaults, ...approvals } = approval(sql, asOrg, emer.ownersFor, emer.linked);
  /**
   * 새 조직의 기본: 정책 묶음과 첫 받는 줄(배포 값). 받는 줄은 따라 받기로 두고 묶음이 있나는 보지 않는다:
   * 아직 없으면 받는 줄의 problem으로 드러나 그리기가 분명히 그리지 않는다(빈 원칙으로 조용히 그리지 않는다). 제 조직의 묶음은 받지 않는다
   * @intent principle:data.fail-loudly@1
   */
  const installDefaults = async (org: string) => {
    await policyDefaults(org);
    const first = (opts.firstReceipts ?? []).filter((r) => r.from !== org);
    if (first.length) await asOrg(org, async (s) => {
      for (const r of first) await s.query("insert into bundle_receipts(org_id, from_org, bundle_id, pin) values ($1, $2, $3, null) on conflict (org_id, from_org, bundle_id) do nothing", [org, r.from, r.bundle]);
    });
  };
  /** 받는 줄들과 지금 받는 판(계산) */
  const receiptsIn = async (s: Sql, org: string): Promise<ReceiptOut[]> => {
    const rs = await s.query<{ from_org: string; bundle_id: string; pin: number | null; by: string | null; set_at: Date; versions: number[] | null }>(
      `select r.from_org, r.bundle_id, r.pin, r.by, r.set_at,
         (select array_agg(v.version) from bundle_versions v where v.org_id = r.from_org and v.bundle_id = r.bundle_id) as versions
       from bundle_receipts r where r.org_id = $1 order by r.from_org, r.bundle_id`, [org]);
    return rs.map((r) => {
      const versions = r.versions ?? [];
      const got = resolveReceipt(r.pin, versions);
      const base = { from: r.from_org, bundle: r.bundle_id, pin: r.pin, latest: versions.length ? Math.max(...versions) : null, by: r.by, setAt: new Date(r.set_at).toISOString() };
      return got.ok ? { ...base, version: got.version } : { ...base, version: null, problem: got.reason };
    });
  };

  return {
    /** 조직 만들기(가입이 부른다): 기본 정책 묶음이 함께 들어간다. 이미 있으면 그대로 */
    /** 주입 요청 하나를 센다(그리기를 받을 때): 오늘 줄에 하나 더한다. 플랜 한도의 주입 요청 수는 이 줄들의 최근 합이다 */
    async countRender(c: Caller): Promise<void> {
      await asOrg(c.org, (s) => s.query("insert into render_days(org_id, day, n) values ($1, current_date, 1) on conflict (org_id, day) do update set n = render_days.n + 1", [c.org]));
    },
    /** 조직의 플랜 바꾸기(서비스 길, 결제가 붙기 전에는 운영이 손으로): plans.json에 없는 플랜은 짐작하지 않고 막는다 */
    async setPlan(org: string, plan: string): Promise<{ ok: true } | Blocked> {
      if (!Object.hasOwn(plans, plan)) return { ok: false, blocked: true, reason: `모르는 플랜이에요: ${plan} (있는 것: ${Object.keys(plans).join("·")})` };
      const r = await asOrg(org, (s) => s.query<{ id: string }>("update orgs set plan = $2 where id = $1 returning id", [org, plan]));
      return r.length ? { ok: true } : { ok: false, blocked: true, reason: `없는 조직이에요: ${org}` };
    },
    async createOrg(org: string, plan = "free"): Promise<void> {
      if (!ID.test(org)) throw new Error(`조직 id 모양이 아니에요: ${org}`);
      await asOrg(org, (s) => s.query("insert into orgs(id, plan) values ($1, $2) on conflict (id) do nothing", [org, plan]));
      await installDefaults(org);
    },
    /**
     * 스스로 조직 만들기(걸음 5b, 로그인한 사람): 어느 조직에도 이어지지 않은 번호만 새 조직을 하나 만들고 그 주인이 된다.
     * 이미 이어진 번호는 막는다(번호 하나에 스스로 만든 조직은 하나까지: 아무나 빈 조직을 쌓지 못한다). id는 서버가 지어 남의 조직 id와 겹치거나 고를 수 없다.
     * 번호 잠금 안에서 세고 만든다(같은 번호의 동시 만들기가 둘을 만들지 못한다)
     * @intent principle:code.server-judges@1 principle:data.fail-loudly@1
     */
    async foundOrg(number: string, name: string): Promise<{ ok: true; org: string } | { ok: false; blocked: true; reason: string }> {
      if (!NUMBER.test(number)) return { ok: false, blocked: true, reason: `번호 모양이 아니에요: ${number}` };
      const nm = name.trim();
      if (!ORG_NAME.test(nm)) return { ok: false, blocked: true, reason: "조직 이름은 한 줄 60자까지예요" };
      const org = `o-${randomBytes(6).toString("hex")}`;
      const made = await sql.tx(async (s) => {
        await s.query("select set_config('neuron.number', $1, true), set_config('neuron.org', $2, true)", [number, org]);
        await s.query("select pg_advisory_xact_lock(hashtext('neuron.found:' || $1))", [number]);
        if ((await s.query("select 1 from member_numbers where number = $1", [number])).length) return false;
        await s.query("insert into orgs(id, plan, name) values ($1, 'free', $2)", [org, nm]);
        await s.query("insert into members(org_id, who, kind) values ($1, $2, 'person')", [org, FOUNDER]);
        await s.query("insert into roles(org_id, scope, who, role) values ($1, '', $2, 'owner')", [org, FOUNDER]);
        await s.query("insert into member_numbers(org_id, number, who) values ($1, $2, $3)", [org, number, FOUNDER]);
        return true;
      });
      if (!made) return { ok: false, blocked: true, reason: "이 번호는 이미 조직에 들어 있어요" };
      await installDefaults(org);
      return { ok: true, org };
    },
    ...approvals,
    /**
     * 제안 내기(공용 길): 번호 책 행을 건드리는 제안(고치기·버리기·올리기·합치기·더하기)은 그 책을 볼 수 있는 쪽만 낸다.
     * 서버 안의 수명 쓸기는 approvals.propose를 바로 부른다(그 책의 사실을 버리자고만 하고, 받을지는 승인자가 정한다)
     */
    async propose(c: Caller, input: ProposalIn): Promise<Proposed> {
      // 수명 쓸기의 이름은 서버만 쓴다(적용 때 번호 책 행의 버리기를 받는 유일한 낸 쪽이라, 바깥 열쇠가 그 이름으로 내지 못하게)
      if (c.who === LIFECYCLE_PROPOSER) return { ok: false, blocked: true, reason: `${LIFECYCLE_PROPOSER}는 서버의 수명 쓸기만 쓰는 이름이에요` };
      const ids = [input.id, input.item?.id, ...(input.from ?? [])].filter((x): x is string => typeof x === "string");
      const at = await asOrg(c.org, (s) => scopesOf(s, c.org, ids));
      // 새 항목이 들어갈 범위(더하기·합치기·정책), 올릴 곳, 건드리는 행마다 있던 범위 가운데 번호 책이 있으면 누구의 제안이든 받지 않는다:
      // 대화 기억은 그 대화로 좁힌 표가 메모리 길로 바로 쓰고, 제안은 그 표가 아닌 승인자가 받아 적용하므로 경계를 넘는다
      const books = [numberBookOf(input.item?.id ?? "", input.scope ?? c.scope ?? null), numberBookOf("", input.to), ...ids.map((id) => numberBookOf(id, at.get(id) ?? null))];
      if (books.some((b) => b !== null)) return { ok: false, blocked: true, reason: "번호 책(대화 기억) 행은 제안으로 바꾸지 않아요: 그 대화로 좁힌 표가 메모리 길(/v1/memory)로 써요" };
      return approvals.propose(c, input);
    },
    /** 제안 하나(볼 수 없는 번호 책에 닿으면 몸은 id만) */
    async proposal(c: Caller, id: string): Promise<ProposalGot> {
      const got = await approvals.proposal(c, id);
      if (!got.ok) return got;
      const [proposal] = await asOrg(c.org, (s) => shownProposals(s, c, [got.proposal]));
      return { ...got, proposal: proposal! };
    },
    /** 제안함(볼 수 없는 번호 책에 닿으면 몸은 id만). 사건(events)의 data는 차례·승인자·까닭만 실어 행의 글·값이 없다 */
    async proposals(c: Caller, mine = false) {
      const xs = await approvals.proposals(c, mine);
      const ps = await asOrg(c.org, (s) => shownProposals(s, c, xs.map((x) => x.proposal)));
      return xs.map((x, i) => ({ ...x, proposal: ps[i]! }));
    },
    /**
     * 열쇠 내기: 원문은 이때 한 번만 돌려주고 DB에는 해시만 둔다. raw를 주면 그 원문의 해시만 저장한다(금고가 만든 값을 안 보고 등록하는 길).
     * c.who를 주면 그 계정의 열쇠(제안·표를 낸다), 없으면 조직의 서비스 열쇠
     */
    async issueKey(c: Caller, id: string, raw = `nk_${randomBytes(24).toString("base64url")}`): Promise<string> {
      if (raw.length < MIN_KEY) throw new Error(`열쇠 원문이 ${MIN_KEY}자보다 짧아요`);
      await asOrg(c.org, (s) => s.query("insert into keys(org_id, id, key_hash, scope_id, who) values ($1, $2, $3, $4, $5)", [c.org, id, hashKey(raw), c.scope ?? null, c.who ?? null]));
      return raw;
    },
    /**
     * 문 열쇠 등록: 조직의 서비스 열쇠만, 있는 문서 하나에. 원문은 받지 않고 금고가 만든 값의 sha256만 받는다(값이 neuron·전화를 지나지 않게).
     * 문 열쇠는 원천 요청 길에서 그 문서와 바로 아래 행만 읽고, 그 아래에 새 행만 더한다(store의 문 판정)
     * @intent principle:code.server-judges@1 principle:data.fail-loudly@1
     */
    async doorKey(c: Caller, id: string, door: string, keyHash: string): Promise<{ ok: true; key: { id: string; door: string } } | Blocked> {
      if (!orgService(c)) return { ok: false, blocked: true, reason: "문 열쇠는 조직의 서비스 열쇠로만 등록해요" };
      if (!ID.test(id) || !ID.test(door)) return { ok: false, blocked: true, reason: "열쇠 id·문서 id 모양이 아니에요" };
      if (!/^[0-9a-f]{64}$/.test(keyHash)) return { ok: false, blocked: true, reason: "keyHash는 열쇠 값의 sha256(소문자 hex 64자)이에요" };
      return asOrg(c.org, async (s) => {
        const [d] = await s.query<{ kind: string }>("select kind from items where org_id = $1 and id = $2", [c.org, door]);
        if (!d) return { ok: false, blocked: true, reason: `없는 문서예요: ${door}` } as const;
        if ((await s.query("select 1 from keys where org_id = $1 and id = $2", [c.org, id])).length) return { ok: false, blocked: true, reason: `이미 있는 열쇠 id예요: ${id}` } as const;
        await s.query("insert into keys(org_id, id, key_hash, door) values ($1, $2, $3, $4)", [c.org, id, keyHash, door]);
        return { ok: true, key: { id, door } } as const;
      });
    },
    /**
     * 구성원의 열쇠 더 내기: 조직의 서비스 열쇠는 어느 구성원에게나, 주인·관리는 내가 줄 수 있는 역할의 에이전트에게만(걸음 5g).
     * 사람의 열쇠는 웹에서 내지 않는다(사람은 로그인으로 든다). 원문은 이때 한 번만 돌려준다
     * @intent principle:code.server-judges@1
     */
    async memberKey(c: Caller, who: string): Promise<{ ok: true; key: string; keyId: string } | Blocked> {
      if (c.scope !== undefined) return { ok: false, blocked: true, reason: "범위 열쇠로는 열쇠를 내지 않아요" };
      const raw = `nk_${randomBytes(24).toString("base64url")}`;
      return asOrg(c.org, async (s) => {
        const [m] = await s.query<{ kind: "person" | "agent" }>("select kind from members where org_id = $1 and who = $2", [c.org, who]);
        if (!m) return { ok: false, blocked: true, reason: `구성원이 아니에요: ${who}` } as const;
        if (c.who !== undefined) {
          const may = await mayGive(s, c);
          if (!may.length) return { ok: false, blocked: true, reason: "열쇠는 조직의 주인·관리만 내요" } as const;
          if (m.kind !== "agent") return { ok: false, blocked: true, reason: "사람의 열쇠는 내지 않아요: 사람은 로그인으로 들어와요" } as const;
          const role = await roleOf(s, c.org, who);
          if (!role || !may.includes(role)) return { ok: false, blocked: true, reason: `이 계정은 ${may.join("·")} 역할의 에이전트에게만 열쇠를 내요` } as const;
        }
        const keyId = `${m.kind === "agent" ? "agent" : "member"}-${who}-${randomBytes(4).toString("hex")}`;
        await s.query("insert into keys(org_id, id, key_hash, who) values ($1, $2, $3, $4)", [c.org, keyId, hashKey(raw), who]);
        return { ok: true, key: raw, keyId } as const;
      });
    },
    /**
     * 에이전트 잇기(걸음 5g): 주인·관리가 내 역할보다 낮은 역할의 에이전트 구성원을 만들고 첫 열쇠를 낸다. 원문은 이때 한 번만 돌려주고 해시만 둔다.
     * 이미 있는 계정 이름은 막는다(있는 구성원을 바꾸지 않는다)
     * @intent principle:code.server-judges@1 principle:data.fail-loudly@1
     */
    async addAgent(c: Caller, who: string, role: Role): Promise<{ ok: true; agent: { who: string; kind: "agent"; role: Role }; key: string; keyId: string } | Blocked> {
      if (!WHO.test(who)) return { ok: false, blocked: true, reason: `계정 이름 모양이 아니에요(영문 소문자·숫자로 시작, . _ - 까지): ${who}` };
      const raw = `nk_${randomBytes(24).toString("base64url")}`, keyId = `agent-${who}-${randomBytes(4).toString("hex")}`;
      return asOrg(c.org, async (s) => {
        const may = await mayGive(s, c);
        if (!may.length) return { ok: false, blocked: true, reason: "에이전트는 조직의 주인·관리만 이어요" } as const;
        if (!may.includes(role)) return { ok: false, blocked: true, reason: `이 계정은 ${may.join("·")} 역할로만 에이전트를 이어요` } as const;
        if ((await s.query("select 1 from members where org_id = $1 and who = $2", [c.org, who])).length) return { ok: false, blocked: true, reason: `이미 구성원인 계정 이름이에요: ${who}` } as const;
        if ((await s.query("select 1 from invites where org_id = $1 and who = $2 and used_at is null and revoked_at is null and expires_at > clock_timestamp()", [c.org, who])).length) return { ok: false, blocked: true, reason: `열린 초대가 있는 계정 이름이에요: ${who}` } as const;
        await s.query("insert into members(org_id, who, kind) values ($1, $2, 'agent')", [c.org, who]);
        await s.query("insert into roles(org_id, scope, who, role) values ($1, $2, $3, $4)", [c.org, ORG_SCOPE, who, role]);
        await s.query("insert into keys(org_id, id, key_hash, who) values ($1, $2, $3, $4)", [c.org, keyId, hashKey(raw), who]);
        return { ok: true, agent: { who, kind: "agent", role }, key: raw, keyId } as const;
      });
    },
    /**
     * 번호로 에이전트 잇기: 번호 망에서 부르는 사람이 주인인 에이전트(owned, 로그인이 받은 그때의 목록)를 번호로 묶는다. 열쇠는 내지 않는다(그 에이전트는 확인표로 들어온다).
     * who가 이미 번호 없는 에이전트 구성원이면 새로 만들지 않고 그 구성원에 번호를 더한다(열쇠로 이었던 같은 에이전트를 하나로 합친다, 역할은 그대로).
     * 한 번호는 한 조직에 한 구성원, 한 구성원에는 번호 하나: 이미 이어진 번호·번호가 있는 구성원은 막는다(바꾸지 않는다)
     * @intent principle:data.fixed-ids@1 principle:meta.one-source@1 principle:code.server-judges@1 principle:data.fail-loudly@1
     */
    async connectAgentNumber(c: Caller, owned: readonly string[], number: string, who: string, role: Role): Promise<{ ok: true; agent: { who: string; kind: "agent"; role: Role | null; number: string }; joined: boolean } | Blocked> {
      if (!NUMBER.test(number)) return { ok: false, blocked: true, reason: `번호 모양이 아니에요: ${number}` };
      if (!WHO.test(who)) return { ok: false, blocked: true, reason: `계정 이름 모양이 아니에요(영문 소문자·숫자로 시작, . _ - 까지): ${who}` };
      if (!owned.includes(number)) return { ok: false, blocked: true, reason: "내가 주인인 에이전트 번호가 아니에요(목록을 다시 받아 골라요)" };
      if (await emer.linked(c.org)) return { ok: false, blocked: true, reason: EMER_MANAGED };
      return asOrg(c.org, async (s) => {
        const may = await mayGive(s, c);
        if (!may.length) return { ok: false, blocked: true, reason: "에이전트는 조직의 주인·관리만 이어요" } as const;
        const [used] = await s.query<{ who: string }>("select who from member_numbers where org_id = $1 and number = $2", [c.org, number]);
        if (used) return { ok: false, blocked: true, reason: `이 번호는 이미 구성원 ${used.who}로 이어져 있어요` } as const;
        const [m] = await s.query<{ kind: string }>("select kind from members where org_id = $1 and who = $2", [c.org, who]);
        if (m) {
          if (m.kind !== "agent") return { ok: false, blocked: true, reason: `사람 구성원에는 에이전트 번호를 잇지 않아요: ${who}` } as const;
          if ((await s.query("select 1 from member_numbers where org_id = $1 and who = $2", [c.org, who])).length) return { ok: false, blocked: true, reason: `이미 번호가 이어진 구성원이에요: ${who}` } as const;
          const has = await roleOf(s, c.org, who);
          if (!has || !may.includes(has)) return { ok: false, blocked: true, reason: `이 계정은 ${may.join("·")} 역할의 에이전트에만 번호를 이어요` } as const;
          await s.query("insert into member_numbers(org_id, number, who) values ($1, $2, $3)", [c.org, number, who]);
          return { ok: true, agent: { who, kind: "agent", role: has, number }, joined: true } as const;
        }
        if (!may.includes(role)) return { ok: false, blocked: true, reason: `이 계정은 ${may.join("·")} 역할로만 에이전트를 이어요` } as const;
        if ((await s.query("select 1 from invites where org_id = $1 and who = $2 and used_at is null and revoked_at is null and expires_at > clock_timestamp()", [c.org, who])).length) return { ok: false, blocked: true, reason: `열린 초대가 있는 계정 이름이에요: ${who}` } as const;
        await s.query("insert into members(org_id, who, kind) values ($1, $2, 'agent')", [c.org, who]);
        await s.query("insert into roles(org_id, scope, who, role) values ($1, $2, $3, $4)", [c.org, ORG_SCOPE, who, role]);
        await s.query("insert into member_numbers(org_id, number, who) values ($1, $2, $3)", [c.org, number, who]);
        return { ok: true, agent: { who, kind: "agent", role, number }, joined: false } as const;
      });
    },
    /** 이 조직에 이어진 번호들(번호 → 구성원): 고르는 화면이 이미 이어진 번호를 가린다 */
    async linkedNumbers(c: Caller): Promise<{ number: string; who: string }[]> {
      return asOrg(c.org, (s) => s.query<{ number: string; who: string }>("select number, who from member_numbers where org_id = $1 order by who", [c.org]));
    },
    /** 에이전트의 열쇠들(새것부터 100개, 주인·관리만 본다): 원문은 없고 언제 냈나·끊었나만 */
    async agentKeys(c: Caller): Promise<{ ok: true; keys: AgentKey[] } | Blocked> {
      return asOrg(c.org, async (s) => {
        if (!(await mayGive(s, c)).length) return { ok: false, blocked: true, reason: "에이전트 열쇠는 조직의 주인·관리만 봐요" } as const;
        const rows = await s.query<{ id: string; who: string; created_at: Date | string; revoked_at: Date | string | null }>(
          `select k.id, k.who, k.created_at, k.revoked_at from keys k join members m on m.org_id = k.org_id and m.who = k.who
           where k.org_id = $1 and m.kind = 'agent' order by k.created_at desc, k.id limit 100`, [c.org]);
        return { ok: true, keys: rows.map(keyOut) } as const;
      });
    },
    /**
     * 열쇠 끊기: 에이전트 열쇠는 내가 줄 수 있는 역할의 것만, 문 열쇠는 등록과 같이 조직의 서비스 열쇠로만.
     * 끊은 때를 사실로 적는다(끊은 열쇠는 곧바로 막힌다)
     */
    async revokeKey(c: Caller, id: string): Promise<{ ok: true; key: AgentKey | DoorKey } | Blocked> {
      return asOrg(c.org, async (s) => {
        const may = await mayGive(s, c);
        if (!may.length) return { ok: false, blocked: true, reason: "에이전트 열쇠는 조직의 주인·관리만 끊어요" } as const;
        const [k] = await s.query<{ who: string | null; door: string | null; kind: string | null; revoked_at: Date | string | null }>(
          "select k.who, k.door, m.kind, k.revoked_at from keys k left join members m on m.org_id = k.org_id and m.who = k.who where k.org_id = $1 and k.id = $2 for update of k", [c.org, id]);
        if (k?.door) {
          if (!orgService(c)) return { ok: false, blocked: true, reason: "문 열쇠는 조직의 서비스 열쇠로만 끊어요" } as const;
          if (k.revoked_at) return { ok: false, blocked: true, reason: "이미 끊은 열쇠예요" } as const;
          const [r] = await s.query<{ id: string; door: string; created_at: Date | string; revoked_at: Date | string }>(
            "update keys set revoked_at = clock_timestamp() where org_id = $1 and id = $2 returning id, door, created_at, revoked_at", [c.org, id]);
          return { ok: true, key: { id: r!.id, door: r!.door, createdAt: iso(r!.created_at), revokedAt: iso(r!.revoked_at) } } as const;
        }
        if (!k || k.kind !== "agent" || !k.who) return { ok: false, blocked: true, reason: `없는 에이전트 열쇠예요: ${id}` } as const;
        const role = await roleOf(s, c.org, k.who);
        if (!role || !may.includes(role)) return { ok: false, blocked: true, reason: `이 계정은 ${may.join("·")} 역할의 에이전트 열쇠만 끊어요` } as const;
        if (k.revoked_at) return { ok: false, blocked: true, reason: "이미 끊은 열쇠예요" } as const;
        const [r] = await s.query<{ id: string; who: string; created_at: Date | string; revoked_at: Date | string | null }>(
          "update keys set revoked_at = clock_timestamp() where org_id = $1 and id = $2 returning id, who, created_at, revoked_at", [c.org, id]);
        return { ok: true, key: keyOut(r!) } as const;
      });
    },
    /** 열쇠 → 부르는 쪽. 끊었거나 모르는 열쇠는 undefined */
    async callerOfKey(raw: string): Promise<Caller | undefined> {
      const h = hashKey(raw);
      return sql.tx(async (s) => {
        await s.query("select set_config('neuron.key', $1, true)", [h]);
        const [r] = await s.query<{ org_id: string; scope_id: string | null; who: string | null; door: string | null }>("select org_id, scope_id, who, door from keys where key_hash = $1 and revoked_at is null", [h]);
        return r ? { org: r.org_id, ...(r.scope_id ? { scope: r.scope_id } : {}), ...(r.who ? { who: r.who } : {}), ...(r.door ? { door: r.door } : {}) } : undefined;
      });
    },
    /** 구성원의 전화망 번호 잇기(서비스 열쇠만): 그 번호의 확인표가 이 조직의 그 구성원으로 부른다 */
    async memberNumber(c: Caller, who: string, number: string): Promise<{ ok: true } | { ok: false; blocked: true; reason: string }> {
      if (c.who !== undefined || c.scope !== undefined) return { ok: false, blocked: true, reason: "번호는 조직의 서비스 열쇠로만 이어요" };
      if (!NUMBER.test(number)) return { ok: false, blocked: true, reason: `번호 모양이 아니에요: ${number}` };
      if (await emer.linked(c.org)) return { ok: false, blocked: true, reason: EMER_MANAGED };
      const done = await asOrg(c.org, async (s) => {
        if (!(await s.query("select 1 from members where org_id = $1 and who = $2", [c.org, who])).length) return false;
        await s.query("delete from member_numbers where org_id = $1 and (who = $2 or number = $3)", [c.org, who, number]);
        await s.query("insert into member_numbers(org_id, number, who) values ($1, $2, $3)", [c.org, number, who]);
        return true;
      });
      return done ? { ok: true } : { ok: false, blocked: true, reason: `구성원이 아니에요: ${who}` };
    },
    /**
     * 구성원 빼기(서비스 열쇠만): 번호 줄·역할을 걷고 열쇠를 끊는다. 구성원 행과 그가 남긴 기록은 둔다(Emer 사본이 걷는 것과 같은 걸음).
     * 이은 조직은 Emer가 구성원을 정하니 막는다
     */
    async dropMember(c: Caller, who: string): Promise<{ ok: true } | { ok: false; blocked: true; reason: string }> {
      if (c.who !== undefined || c.scope !== undefined) return { ok: false, blocked: true, reason: "구성원은 조직의 서비스 열쇠로만 빼요" };
      if (await emer.linked(c.org)) return { ok: false, blocked: true, reason: EMER_MANAGED };
      return (await emer.dropMember(c.org, who)) ? { ok: true } : { ok: false, blocked: true, reason: `구성원이 아니에요: ${who}` };
    },
    /**
     * 확인표 → 부르는 쪽: 번호가 이어진 조직이 하나면 그 조직, 여럿이면 org로 골라야 한다(짐작하지 않는다).
     * 확인표의 사람·에이전트가 구성원의 종류와 다르면 막는다. scope read면 읽기만.
     * token(확인표 원문)이 있으면 먼저 그 orgs 줄로 Emer 조직 사본을 맞추고(조직 정본 걸음 4), 부르는 쪽에 실어 판정 때 Emer를 읽게 한다.
     * Emer에서 지운 조직은 막는다(데이터는 그대로)
     */
    async callerOfAssertion(a: Asserted, org?: string, token?: string): Promise<{ ok: true; caller: Caller } | { ok: false; reason: string; code?: "no_neuron_org" }> {
      if (token) await emer.syncClaims(a.number, a.orgs, token);
      const rows = await sql.tx(async (s) => {
        await s.query("select set_config('neuron.number', $1, true)", [a.number]);
        return s.query<{ org_id: string; who: string }>("select org_id, who from member_numbers where number = $1", [a.number]);
      });
      const hit = org === undefined ? rows : rows.filter((r) => r.org_id === org);
      // 고른 조직이 이 확인표가 든 Emer 조직인데 이은 neuron 조직이 없으면 그렇다고 가른다. 확인표에 없는 조직은 가르지 않는다(남의 조직이 이어졌는지 알리지 않게)
      if (!hit.length && org !== undefined && a.orgs?.some((o) => o.id === org) && (await sql.tx((s) => s.query<{ org: string | null }>("select neuron_org_of_emer($1) as org", [org])))[0]?.org == null)
        return { ok: false, code: "no_neuron_org", reason: "이 조직은 아직 neuron과 이어지지 않았어요" };
      if (!rows.length) return { ok: false, reason: NO_ORG };
      if (!hit.length) return { ok: false, reason: "이 번호는 고른 조직의 구성원이 아니에요" };
      if (hit.length > 1) return { ok: false, reason: "이 번호는 여러 조직의 구성원이에요: neuron-org 머리로 조직을 골라요" };
      const { org_id, who } = hit[0]!;
      const [m] = await asOrg(org_id, (s) => s.query<{ kind: string }>("select kind from members where org_id = $1 and who = $2", [org_id, who]));
      if (m?.kind !== a.kind) return { ok: false, reason: `확인표는 ${a.kind}인데 구성원 ${who}는 ${m?.kind ?? "없음"}이에요` };
      if (await emer.gone(org_id)) return { ok: false, reason: GONE };
      return { ok: true, caller: { org: org_id, who, number: a.number, kind: a.kind, ...(a.conv ? { conv: a.conv } : {}), ...(a.peer ? { peer: a.peer } : {}), ...(a.scope === "read" ? { readOnly: true as const } : {}), ...(token ? { assertion: token } : {}) } };
    },
    /**
     * 이 조직을 Emer 조직에 잇는다(조직 정본 걸음 4): 이으면 구성원 사본은 확인표가 맞추고 주인 판정은 Emer에서 그때 읽는다.
     * 누가 잇나는 mayLinkEmer 하나가 정한다(서비스 열쇠나 주인·admin 구성원). Emer 조직을 읽을 확인표를 따로 주지 않으면 부르는 쪽의 확인표로 읽는다
     */
    async linkEmerOrg(c: Caller, emerOrg: string, assertion?: string) {
      const role = c.who === undefined ? null : await asOrg(c.org, (s) => roleOf(s, c.org, c.who!));
      if (!mayLinkEmer({ scoped: c.scope !== undefined || c.door !== undefined, readOnly: c.readOnly === true, who: c.who ?? null, kind: c.kind ?? null, role }))
        return { ok: false as const, blocked: true as const, reason: "Emer 조직 잇기는 조직의 서비스 열쇠나 주인·admin 구성원(읽기만 받은 확인표가 아닌)이 해요" };
      return emer.link(c, emerOrg, assertion ?? c.assertion);
    },
    /** 사람 로그인의 userinfo orgs 줄과 사본이 GET /org/{id}에서 읽은 판을 맞댄다(이은 조직만) */
    compareLoginOrgs(claims: readonly OrgClaim[]) {
      return emer.compareClaims(claims);
    },
    /** 범위를 말하지 않는 쓰기(범위 없는 열쇠·범위 칸 없는 PUT)는 있던 범위를 둔다: 범위는 몸이 아니라 누가 읽나를 가르는 사실이라 말없이 지우지 않는다
     * @intent principle:data.no-loss@2 */
    async putItem(c: Caller, it: ItemIn, why?: string): Promise<Item> {
      if (!ID.test(it.id)) throw new Error(`항목 id 모양이 아니에요: ${it.id}`);
      const deniedNew = itemAccess(c, it.id, it.scope ?? c.scope ?? null);
      if (deniedNew) throw new Refused(deniedNew);
      const put = await asOrg(c.org, async (s) => {
        // 판정에 쓸 행(before)을 읽기 전에 잡는다: 다른 쓰기가 그 사이에 행을 만들거나 옮겨도 판정이 본 행이 곧 쓰는 행이다
        await lockItemWrites(s, c.org);
        return putItemIn(s, c, it, why);
      });
      opts.onWritten?.({ org: c.org, docs: docsOf(put) });
      return put;
    },
    async getItem(c: Caller, id: string): Promise<Got> {
      const r = await asOrg(c.org, (s) => rowAt(s, c.org, id));
      // 볼 수 없는 번호 책 행은 없는 행과 같게 답한다(있는지도 알리지 않는다)
      return r && sees(c)(r.id, r.scope_id) ? { ok: true, item: itemOf(r) } : { ok: false, blocked: true };
    },
    /**
     * 메모리 들이기(나란히 도는 동안 세션마다 부른다): 행마다 id 그대로 넣고, 바뀐 행만 판을 올리고 바뀐 기록을 남긴다(같으면 건드리지 않는다).
     * 원천에 없는 행은 지우지 않고 missing으로 센다(데이터를 잃지 않는다). count는 들인 뒤 이 책의 행 수다. 이 길이 쓰지 않는 몸 칸·책 제목은 둔다
     * @intent principle:data.no-loss@2 principle:code.side-by-side@1
     */
    async importMemory(c: Caller, book: string, intro: string, rows: readonly MemoryRow[], why = "memory import"): Promise<MemoryImport> {
      for (const id of [book, ...rows.map((r) => r.id)]) if (!ID.test(id)) throw new Error(`항목 id 모양이 아니에요: ${id}`);
      const denied = memoryAccess(c, book);
      if (denied) throw new Refused(denied);
      return asOrg(c.org, async (s) => {
        await lockItemWrites(s, c.org);
        const notOwner = refusedAt(c, book, await bookOwnerDenied(s, c, book));
        if (notOwner) throw new Refused(notOwner);
        // 책은 범위이기도 하다: 행의 버리기·고치기 제안이 이 범위의 정책 사슬(책 → 조직)을 찾는다. 이미 있으면(주인·위 범위를 정했으면) 두고, 없을 때만 조직 바로 아래에 둔다
        await s.query("insert into scopes(org_id, id, parent_id, owner) values ($1, $2, null, null) on conflict (org_id, id) do nothing", [c.org, book]);
        const old = new Map((await copy.rows(s, c.org, "org_id = $1 and (id = $2 or scope_id = $2 or id = any($3))", [book, rows.map((r) => r.id)])).map((r) => [r.id, r]));
        // 이 길이 쓰지 않는 칸(문서 머리로 더한 제목·판·칸, 행 글·행 판)은 두고 이 길의 칸만 바꾼다: 다른 들이기가 더한 사실을 지우지 않는다
        const kept = (id: string) => old.get(id)?.body ?? {};
        const want: ItemIn[] = [
          { id: book, kind: MEMORY_BOOK_KIND, line: old.get(book)?.line ?? "", body: { ...kept(book), intro }, scope: book },
          ...rows.map((r, order): ItemIn => ({ id: r.id, kind: MEMORY_KIND, line: r.title, body: { ...kept(r.id), values: { ...r.values }, order, expires: (old.get(r.id)?.body as Partial<MemoryItemBody> | undefined)?.expires ?? null } satisfies MemoryItemBody, scope: book })),
        ];
        const n = { added: 0, changed: 0, same: 0 };
        for (const it of want) {
          const b = old.get(it.id);
          if (b && b.kind === it.kind && b.line === it.line && b.scope_id === it.scope && same(b.body, it.body)) { if (it.kind === MEMORY_KIND) n.same++; continue; }
          // 범위가 비어 있는 같은 id는 이 책이 거둔다(범위 없는 쓰기가 비운 것을 되돌린다), 다른 범위에 있으면 막는다
          if (b && b.scope_id !== null && b.scope_id !== it.scope) throw new Error(`id ${it.id}가 이미 다른 범위(${b.scope_id ?? "없음"})에 있어요`);
          // 범위가 빈 공용 행을 번호 책이 거두면 남의 눈에서 사라진다: 번호 책 경계를 넘는 거둠은 막는다(책 id로 시작하는 행은 같은 책이라 거둔다)
          const moved = b ? bookMove(it.id, b.scope_id, it.scope) : null;
          if (moved) throw new Refused(moved);
          const [row] = await s.query<Row>(
            `insert into items(org_id, id, kind, line, body, scope_id) values ($1, $2, $3, $4, $5, $6)
             on conflict (org_id, id) do update set kind = excluded.kind, line = excluded.line, body = excluded.body, scope_id = excluded.scope_id, rev = items.rev + 1, updated_at = now()
             returning id, kind, line, body, scope_id, rev`,
            [c.org, it.id, it.kind, it.line, JSON.stringify(it.body), book],
          );
          await s.query("insert into item_changes(org_id, item_id, before, after, why, by, by_number) values ($1, $2, $3, $4, $5, $6, $7)", [c.org, it.id, b ? JSON.stringify(itemOf(b)) : null, JSON.stringify(itemOf(row!)), why, c.scope ?? null, c.number ?? null]);
          if (it.kind === MEMORY_KIND) n[b ? "changed" : "added"]++;
        }
        const ids = new Set(rows.map((r) => r.id));
        const mine = [...old.values()].filter((r) => r.kind === MEMORY_KIND);
        return { ...n, missing: mine.filter((r) => !ids.has(r.id)).length, count: mine.length + n.added };
      });
    },
    /** 메모리 절의 몸(새 길): 들인 행을 원천 차례로 되살려 지금 길과 같은 함수(memoryIndex)로 그린다. 책이 없으면 막힘 */
    async memorySection(c: Caller, book: string): Promise<({ ok: true; count: number } & ReturnType<typeof memoryIndex>) | { ok: false; blocked: true; reason?: string }> {
      const denied = memoryAccess(c, book);
      if (denied) return { ok: false, blocked: true, reason: denied };
      const rows = await asOrg(c.org, (s) => copy.set(s, c.org, "org_id = $1 and (id = $2 or scope_id = $2)", [book]));
      const head = rows.find((r) => r.id === book && r.kind === MEMORY_BOOK_KIND);
      // 번호 책은 첫 사실을 쓸 때 생긴다: 아직 없으면 빈 책이다(띄우는 쪽이 처음 만난 상대마다 막히지 않게)
      if (!head) return isNumberBook(book) ? { ok: true, count: 0, ...memoryIndex("", []) } : { ok: false, blocked: true };
      const mem = rows.filter((r) => r.kind === MEMORY_KIND).map((r) => ({ r, b: r.body as unknown as MemoryItemBody })).sort((x, y) => x.b.order - y.b.order);
      const back: MemoryRow[] = mem.map(({ r, b }) => ({ id: r.id, title: r.line, values: b.values }));
      return { ok: true, count: back.length, ...memoryIndex(String(head.body.intro ?? ""), back) };
    },
    /**
     * 사실 하나 쓰기(책 전체를 다시 들이지 않고): 책이 없으면 만들고, 새 행을 쓰는 중으로 맨 뒤에 둔다.
     * replaces는 같은 책의 쓰는 중인 사실이어야 하고, 그 행은 지우지 않고 대체됨으로 둔다
     * @intent principle:data.no-loss@2 principle:code.server-judges@1
     */
    async addFact(c: Caller, book: string, title: string, replaces?: string, why = "memory fact"): Promise<{ ok: true; id: string } | { ok: false; blocked: true; reason: string }> {
      if (!ID.test(book)) throw new Error(`책 id 모양이 아니에요: ${book}`);
      const denied = memoryAccess(c, book);
      if (denied) return { ok: false, blocked: true, reason: denied };
      const line = title.trim();
      if (!line || /\n/.test(line)) return { ok: false, blocked: true, reason: "title은 빈칸이 아닌 한 줄이에요" };
      if (line.length > REMEMBER_MAX) return { ok: false, blocked: true, reason: `title은 ${REMEMBER_MAX}자까지예요` };
      return asOrg(c.org, async (s) => {
        await lockItemWrites(s, c.org);
        const notOwner = refusedAt(c, book, await bookOwnerDenied(s, c, book));
        if (notOwner) return { ok: false, blocked: true, reason: notOwner } as const;
        const rows = await copy.set(s, c.org, "org_id = $1 and (id = $2 or scope_id = $2)", [book]);
        const head = rows.find((r) => r.id === book);
        if (head && head.kind !== MEMORY_BOOK_KIND) return { ok: false, blocked: true, reason: `id ${book}는 메모리 책이 아니에요` } as const;
        const mem = rows.filter((r) => r.kind === MEMORY_KIND && r.scope_id === book);
        // replaces는 행 id 그대로나 색인 줄에 실린 짧은 id(rowTag): 짧은 id가 이 책의 행 둘 이상에 맞으면 고르지 않는다
        const tagged = replaces === undefined ? [] : mem.filter((r) => r.id === replaces || rowTag(r.id) === replaces);
        const old = tagged.length === 1 ? tagged[0] : undefined;
        if (replaces !== undefined && (!old || ((old.body as Partial<MemoryItemBody>).values?.[MEMORY_FIELDS.state] ?? MEMORY_STATES.live) !== MEMORY_STATES.live)) return { ok: false, blocked: true, reason: `replaces ${replaces}는 이 책의 쓰는 중인 사실이 아니에요` } as const;
        const put = async (it: ItemIn & { scope: string }, before: Row | undefined) => {
          const [row] = await s.query<Row>(
            `insert into items(org_id, id, kind, line, body, scope_id) values ($1, $2, $3, $4, $5, $6)
             on conflict (org_id, id) do update set line = excluded.line, body = excluded.body, rev = items.rev + 1, updated_at = now()
             returning id, kind, line, body, scope_id, rev`,
            [c.org, it.id, it.kind, it.line ?? "", JSON.stringify(it.body ?? {}), it.scope],
          );
          await s.query("insert into item_changes(org_id, item_id, before, after, why, by, by_number) values ($1, $2, $3, $4, $5, $6, $7)", [c.org, it.id, before ? JSON.stringify(itemOf(before)) : null, JSON.stringify(itemOf(row!)), why, c.scope ?? null, c.number ?? null]);
        };
        if (!head) {
          await s.query("insert into scopes(org_id, id, parent_id, owner) values ($1, $2, null, null) on conflict (org_id, id) do nothing", [c.org, book]);
          await put({ id: book, kind: MEMORY_BOOK_KIND, line: "", body: { intro: "" }, scope: book }, undefined);
        }
        const [{ now }] = await s.query<{ now: string }>("select to_char(now() at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') as now") as [{ now: string }];
        if (old) {
          const b = old.body as unknown as MemoryItemBody;
          await put({ id: old.id, kind: MEMORY_KIND, line: old.line, body: { ...b, values: { ...b.values, [MEMORY_FIELDS.state]: MEMORY_STATES.replaced } }, scope: book }, old);
        }
        const id = `${book}:f-${randomBytes(6).toString("hex")}`;
        const order = mem.reduce((m, r) => Math.max(m, (r.body as Partial<MemoryItemBody>).order ?? -1), -1) + 1;
        const values = { [MEMORY_FIELDS.state]: MEMORY_STATES.live, [MEMORY_FIELDS.date]: now.slice(0, 10), [MEMORY_FIELDS.created]: now };
        await put({ id, kind: MEMORY_KIND, line, body: { values, order, expires: null } satisfies MemoryItemBody, scope: book }, undefined);
        return { ok: true, id } as const;
      });
    },
    /**
     * 맥락 한 줄 더하기(concept:context): 기억 책 id를 열쇠로 한 짝 책에, 기억 행과 다른 종류(CONTEXT_KIND)로 쌓는다. 기억 색인·수명·들이기는 memory 종류만 보니 섞이지 않는다.
     * 판정(누가 닿나)은 기억 책과 같은 memoryAccess 하나다. 기억 책 머리는 만들지 않는다(맥락만 쌓인 책을 기억이 있는 책으로 보이지 않게)
     * @intent concept:context@1 principle:code.same-check@1 principle:data.no-loss@2
     */
    async addContext(c: Caller, book: string, text: string, why = "memory context"): Promise<{ ok: true; id: string } | { ok: false; blocked: true; reason: string }> {
      if (!ID.test(book)) throw new Error(`책 id 모양이 아니에요: ${book}`);
      const denied = memoryAccess(c, book);
      if (denied) return { ok: false, blocked: true, reason: denied };
      const bad = contextLineProblem(text);
      if (bad) return { ok: false, blocked: true, reason: bad };
      const line = text.trim();
      return asOrg(c.org, async (s) => {
        await lockItemWrites(s, c.org);
        const notOwner = refusedAt(c, book, await bookOwnerDenied(s, c, book));
        if (notOwner) return { ok: false, blocked: true, reason: notOwner } as const;
        const head = await rowAt(s, c.org, book);
        if (head && head.kind !== MEMORY_BOOK_KIND) return { ok: false, blocked: true, reason: `id ${book}는 메모리 책이 아니에요` } as const;
        await s.query("insert into scopes(org_id, id, parent_id, owner) values ($1, $2, null, null) on conflict (org_id, id) do nothing", [c.org, book]);
        const [{ now }] = await s.query<{ now: string }>("select to_char(now() at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') as now") as [{ now: string }];
        const id = `${book}:c-${randomBytes(6).toString("hex")}`;
        const [row] = await s.query<Row>(
          "insert into items(org_id, id, kind, line, body, scope_id) values ($1, $2, $3, $4, $5, $6) returning id, kind, line, body, scope_id, rev",
          [c.org, id, CONTEXT_KIND, line, JSON.stringify({ at: now }), book],
        );
        await s.query("insert into item_changes(org_id, item_id, before, after, why, by, by_number) values ($1, $2, null, $3, $4, $5, $6)", [c.org, id, JSON.stringify(itemOf(row!)), why, c.scope ?? null, c.number ?? null]);
        return { ok: true, id } as const;
      });
    },
    /**
     * 최근 맥락(시작 훅이 기억 색인 아래 싣는 것): 창(상한·기간) 판정은 계약의 recentContext 하나이고, 오늘은 DB 시계다
     * @intent concept:context@1 principle:code.server-judges@3
     */
    async contextSection(c: Caller, book: string): Promise<({ ok: true; count: number } & RecentContext) | { ok: false; blocked: true; reason?: string }> {
      const denied = memoryAccess(c, book);
      if (denied) return { ok: false, blocked: true, reason: denied };
      return asOrg(c.org, async (s) => {
        const rows = await copy.set(s, c.org, "org_id = $1 and scope_id = $2 and kind = $3", [book, CONTEXT_KIND]);
        const [{ now }] = await s.query<{ now: string }>("select to_char(now() at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') as now") as [{ now: string }];
        const lines = rows.map((r) => ({ id: r.id, line: r.line, at: String((r.body as { at?: unknown }).at ?? "") }));
        return { ok: true, count: lines.length, ...recentContext(lines, now) } as const;
      });
    },
    /**
     * 수명 판정(걸음 7): 책 하나의 기한 지난 사실·물금·돌아보기 차례. 판정은 lifecycle.ts 하나이고, 오늘은 DB 시계다.
     * 수명 항목(lifecycle:memory)이 없으면 틀의 기본 일수로 재고 제안은 꺼 둔다. 항목 모양이 틀리면 짐작하지 않고 막는다
     * @intent principle:data.fail-loudly@1 principle:code.one-implementation@1
     */
    async memoryLifecycle(c: Caller, book: string): Promise<({ ok: true } & LifecycleOut) | { ok: false; blocked: true; reason?: string }> {
      const denied = memoryAccess(c, book);
      if (denied) return { ok: false, blocked: true, reason: denied };
      return asOrg(c.org, (s) => bookLife(s, c.org, book));
    },
    /**
     * 수명 쓸기(서버가 주기로 부른다): 수명 항목에 propose를 켠 조직에서만, 기한 지난 사실마다 버리기(retire) 제안을 낸다.
     * 버릴지는 정책의 승인자가 정한다(쓸기는 제안만). 같은 사실에 그 기한 날 뒤로 낸 버리기 제안이 있으면 다시 내지 않는다:
     * 돌려보낸 사실은 확인되어 기한이 밀려야 다시 후보가 된다. 기한은 시각이 와야 지나는 일이라 시각으로 깨운다
     * @intent principle:meta.trigger-over-timer@1 principle:code.server-judges@1 principle:data.no-loss@2
     */
    async lifecycleSweep(): Promise<number> {
      const orgs = await sql.tx((s) => s.query<{ org_id: string }>("select org_id from items where kind = $1 and id = $2 and body->>'propose' = 'true' order by org_id", [LIFECYCLE_KIND, LIFECYCLE_ID]));
      let n = 0;
      for (const { org_id: org } of orgs) {
        const due = await asOrg(org, async (s) => {
          const books = await s.query<{ id: string }>("select id from items where org_id = $1 and kind = $2 order by id", [org, MEMORY_BOOK_KIND]);
          const out: { id: string; due: string; book: string }[] = [];
          for (const b of books) {
            const g = await bookLife(s, org, b.id);
            if (!g.ok || !g.propose) continue;
            for (const e of g.expired) {
              // 번호 책 행은 쓸기가 낸 제안(maker)만 적용되니, 이미 냈나도 그것만 센다: 적용 때 닫힐 옛 바깥 제안이 정상 수명 제안을 막지 않게
              const had = await s.query(`select 1 from proposals where org_id = $1 and action = 'retire' and payload->>'id' = $2 and created_at >= $3::date${isNumberBook(b.id) ? " and maker = 'lifecycle'" : ""}`, [org, e.id, e.due]);
              if (!had.length) out.push({ id: e.id, due: e.due, book: b.id });
            }
          }
          return out.slice(0, LIFECYCLE_PROPOSE_MAX);
        });
        for (const e of due) {
          const p = await approvals.propose({ org, who: LIFECYCLE_PROPOSER }, { action: "retire", id: e.id, tags: [LIFECYCLE_KIND], origin: { kind: "memory", ref: `${LIFECYCLE_ID}#${e.book}@${e.due}` } }, "lifecycle");
          if (p.ok || p.id) n++;
        }
      }
      return n;
    },
    /**
     * 색인(늘 싣는 쪽): 본문 없이 id·종류·한 줄·판과, 항목 칸 둘(출처 body.source, 상태 body.state)만 준다. 전문은 getItem으로 하나씩.
     * 종류를 모른다: 어느 종류든 같은 길이고, kind를 주면 그 종류만. print를 주면 몸의 글(body.text) 지문(md5)도 준다: 글이 같은지 보려고 글을 모두 받지 않게
     * @intent principle:meta.lean-context@1 principle:code.one-engine@1
     */
    async index(c: Caller, kind?: string, print = false): Promise<IndexLine[]> {
      const rows = await asOrg(c.org, (s) => s.query<{ id: string; kind: string; line: string; rev: number; source: unknown; state: unknown; scope_id: string | null; print?: string | null }>(
        `select id, kind, line, rev, body->'source' as source, body->>'state' as state, scope_id${print ? ", md5(body->>'text') as print" : ""} from items where org_id = $1 and ($2::text is null or kind = $2) order by kind, id`,
        [c.org, kind ?? null],
      ));
      const see = sees(c);
      return rows.filter((r) => see(r.id, r.scope_id)).map((r) => ({ id: r.id, kind: r.kind, line: r.line, rev: r.rev, source: r.source ?? null, state: typeof r.state === "string" ? r.state : null, ...(print ? { print: r.print ?? null } : {}) }));
    },
    /**
     * 한 항목에서 나가는 관계 줄을 통째로 바꾼다(원천의 관계 칸이 정본: 들일 때마다 그 칸 그대로). 바뀐 것이 있을 때만 바뀐 기록 한 줄.
     * 항목이 이 조직에 없으면 막힘(남의 항목에 줄을 달지 못한다)
     * @intent principle:data.fixed-ids@1 principle:data.one-meaning@1
     */
    async putLinks(c: Caller, from: string, links: readonly Link[], why?: string): Promise<LinksPut> {
      return asOrg(c.org, async (s) => {
        // 줄 양 끝의 범위 판정이 쓰는 때의 행을 보게
        await lockItemWrites(s, c.org);
        return putLinksIn(s, c, from, links, why);
      });
    },
    /**
     * 원천 요청 하나(설계 95cb1896 11-2 길 A′): 원천 길이 ikie·파일에 보내던 요청(StoreCall)을 엔진 하나(storeAnswer)로 조직 항목 위에서 한다.
     * 읽기는 부르는 쪽이 볼 수 있는 항목만, 쓰기는 항목·관계 줄 쓰기 길과 같은 몸(putItemIn·putLinksIn: 같은 판정·같은 바뀐 기록)으로 잠금 하나 안에서 한다
     * @intent principle:code.one-implementation@1 principle:code.same-check@1 principle:data.no-loss@2
     */
    async store(c: Caller, call: StoreCall, why = "source store", meter?: QueryMeter): Promise<WireAnswer> {
      const engine = await storeEngine();
      const written = new Set<string>();
      const answer = await asOrg(c.org, async (raw) => {
        const s = meter ? metered(raw, meter) : raw;
        readOnce.set(s, new Map());
        return engine.answer(itemsPort(s, c, engine.docKinds, why, written), `조직 ${c.org}`, call);
      });
      if (written.size) opts.onWritten?.({ org: c.org, docs: [...written] });
      return answer;
    },
    /** 화면에서 이 의도를 바로 고칠 수 있나(GET /v1/intents/<id>): 못 고치면 까닭. 화면은 이것으로 바로 고치기와 제안을 가른다 */
    async intentEdit(c: Caller, id: string): Promise<{ ok: true; direct: true; attrs: typeof EDIT_ATTRS } | { ok: true; direct: false; reason: string } | { ok: false; blocked: true }> {
      const at = await asOrg(c.org, (s) => intentAt(s, c, id));
      if (!at) return { ok: false, blocked: true };
      return at.ok ? { ok: true, direct: true, attrs: EDIT_ATTRS } : { ok: true, direct: false, reason: at.reason };
    },
    /**
     * 사람이 화면에서 원천 의도를 바로 고치거나 버린다(POST /v1/intents/<id>): 명령(intent edit·retire)과 같은 쓰임새로 행을 쓰고 바뀐 기록(무엇·왜·누가)을 남긴다.
     * 한 거래라 기록을 못 남기면 고친 것도 되돌린다. 화면이 읽은 뒤 바뀐 항목이면 막는다(덮어쓰지 않는다)
     * @intent principle:code.one-implementation@1 principle:code.same-check@1 principle:data.no-loss@2 principle:code.agent-parity@1
     */
    async editIntent(c: Caller, id: string, e: IntentEdit): Promise<{ ok: true; item: Item } | { ok: false; blocked: true; reason?: string }> {
      const { docKinds } = await storeEngine();
      const written = new Set<string>();
      const done = await asOrg(c.org, async (s) => {
        await lockItemWrites(s, c.org);
        const at = await intentAt(s, c, id);
        if (!at) return { ok: false, blocked: true } as const;
        if (!at.ok) return { ok: false, blocked: true, reason: at.reason } as const;
        if (at.rev !== e.rev) throw new Refused(`그새 바뀐 의도예요(읽은 판 ${e.rev}, 지금 ${at.rev}): 다시 열어 고쳐 주세요`);
        const r = await at.engine.change(itemsPort(s, c, docKinds, e.why, written), `조직 ${c.org}`, { doc: at.doc, changelog: at.changelog },
          e.op === "retire" ? { op: "retire", id } : { op: "edit", id, ...e.patch },
          { why: e.why, ...(e.link ? { link: e.link } : {}), by: `${c.who}(neuron 웹)`, ...(at.global ? { direct: { by: c.who!, at: new Date().toISOString() } } : {}) });
        if (!r.ok) throw new Refused(r.lines.join("\n"));
        const row = await rowAt(s, c.org, id);
        return { ok: true, item: itemOf(row!) } as const;
      });
      if (written.size) opts.onWritten?.({ org: c.org, docs: [...written] });
      return done;
    },
    /**
     * 문서 몇 개분만(GET /v1/docs): refs는 머리·행·그 행에서 나가는 관계 줄·가리킨 항목(글은 뺀다), heads는 머리만. 받는 쪽이 되읽는 데(docOfNeuron) 드는 것 그대로다.
     * 모르거나 볼 수 없는 문서는 머리가 빠진 채로 온다(되읽는 쪽이 문서 없음으로 실패한다). 행 고르기는 되읽기와 같은 함수(isRowOf)
     * @intent principle:meta.lean-context@1 principle:code.one-implementation@1 principle:code.same-check@1
     */
    async docs(c: Caller, refs: readonly string[], heads: readonly string[]): Promise<{ items: ItemOut[]; links: LinkLine[] }> {
      const { docKinds, rows: { isRowOf, memoryTargets, asTarget } } = await storeEngine();
      const see = sees(c);
      return asOrg(c.org, async (s) => {
        const out = (rows: readonly Row[]): ItemOut[] => rows.filter((r) => see(r.id, r.scope_id)).map((r) => ({ id: r.id, kind: r.kind, line: r.line, body: r.body, scope: r.scope_id }));
        const byIds = async (ids: readonly string[]) => (ids.length ? out(await copy.rows(s, c.org, "org_id = $1 and id = any($2::text[]) and kind = any($3::text[])", [ids, docKinds])) : []);
        const items = new Map((await byIds([...new Set([...refs, ...heads])])).map((i) => [i.id, i]));
        const linked: string[] = [], targets = new Set<string>();
        for (const ref of new Set(refs)) {
          const kind = (items.get(ref)?.body as DocHeadBody | undefined)?.rowKind;
          if (!kind) continue;
          for (const r of out(await copy.set(s, c.org, STORE_READ_WHERE.under, [ref, docKinds, MEMORY_KIND])).filter((i) => isRowOf(ref, kind, i))) {
            items.set(r.id, r);
            if (kind === "memory") for (const t of memoryTargets(r)) targets.add(t);
            else if (kind !== "doc") linked.push(r.id);
          }
        }
        const rows = linked.length ? await s.query<{ from_id: string; name: string; to_id: string; to_rev: number | null }>(`select from_id, name, to_id, to_rev from links where org_id = $1 and from_id = any($2::text[]) order by from_id, ${LINK_RANK}`, [c.org, linked]) : [];
        const at = await scopesOf(s, c.org, rows.map((r) => r.to_id));
        const links = rows.filter((r) => see(r.to_id, at.get(r.to_id) ?? null)).map((r) => ({ from: r.from_id, name: r.name, to: r.to_id, rev: r.to_rev }));
        for (const l of links) targets.add(l.to);
        for (const t of await byIds([...targets].filter((id) => !items.has(id)))) items.set(t.id, asTarget(t));
        return { items: [...items.values()], links };
      });
    },
    /** 관계 줄(from을 주면 그 항목에서 나가는 것만), 이 조직 안에서만 */
    async links(c: Caller, from?: string): Promise<LinkLine[]> {
      const rows = await asOrg(c.org, (s) => s.query<{ from_id: string; name: string; to_id: string; to_rev: number | null; from_scope: string | null; to_scope: string | null }>(
        `select l.from_id, l.name, l.to_id, l.to_rev, f.scope_id as from_scope, t.scope_id as to_scope from links l
         left join items f on f.org_id = l.org_id and f.id = l.from_id left join items t on t.org_id = l.org_id and t.id = l.to_id
         where l.org_id = $1 and ($2::text is null or l.from_id = $2) order by l.from_id, ${linkRank("l.")}`, [c.org, from ?? null]));
      const see = sees(c);
      return rows.filter((r) => see(r.from_id, r.from_scope) && see(r.to_id, r.to_scope)).map((r) => ({ from: r.from_id, name: r.name, to: r.to_id, rev: r.to_rev }));
    },
    /** 나와 내 조직(머리·첫 길): 조직 이름, 부르는 계정과 역할, 첫 길의 할 일과 한 것. 판정은 me.ts의 순수 함수 */
    async me(c: Caller): Promise<Me> {
      return asOrg(c.org, async (s) => {
        const [o] = await s.query<{ name: string | null; emer_org: string | null }>("select name, emer_org from orgs where id = $1", [c.org]);
        const [n] = await s.query<{ items: number | string; agents: number | string; people: number | string; agent_keys: number | string; renders: number | string; plan: string }>(
          `select (select count(*) from items where org_id = $1) as items,
                  (select count(*) from members where org_id = $1 and kind = 'agent') as agents,
                  (select count(*) from members where org_id = $1 and kind = 'person') as people,
                  (select count(*) from keys k join members m on m.org_id = k.org_id and m.who = k.who
                    where k.org_id = $1 and m.kind = 'agent' and k.revoked_at is null) as agent_keys,
                  (select coalesce(sum(n), 0) from render_days where org_id = $1 and day > current_date - $2::int) as renders,
                  (select plan from orgs where id = $1) as plan`, [c.org, RENDER_DAYS]);
        const [m] = c.who ? await s.query<{ kind: "person" | "agent" }>("select kind from members where org_id = $1 and who = $2", [c.org, c.who]) : [];
        const roles = c.who ? await s.query<{ scope: string; role: Role }>("select scope, role from roles where org_id = $1 and who = $2 order by scope, role", [c.org, c.who]) : [];
        return {
          org: { id: c.org, name: o?.name ?? null, emer: o?.emer_org ?? null },
          who: c.who ?? null, kind: m?.kind ?? null, role: orgRole(roles), roles,
          first: firstPath({ items: Number(n!.items), agents: Number(n!.agents), people: Number(n!.people) }),
          give: await mayGive(s, c),
          propose: !!c.who && !c.readOnly,
          plan: planUse(n!.plan, { people: Number(n!.people), agentKeys: Number(n!.agent_keys), items: Number(n!.items), renders: Number(n!.renders) }),
          acts: orgActs({ scoped: c.scope !== undefined, who: c.who ?? null, kind: m?.kind ?? null, role: orgRole(roles) }),
        };
      });
    },
    /**
     * 사람 초대 만들기(걸음 5b): 내 조직 역할보다 낮은 역할만, 아직 구성원이 아닌 계정 이름으로. 초대 글(원문)은 이때 한 번만 돌려주고 해시만 둔다.
     * 끝나는 때는 만들 때 사실로 적는다(INVITE_DAYS). 받기 전까지 구성원은 생기지 않는다
     * @intent principle:code.server-judges@1 principle:data.facts-only@1
     */
    async invite(c: Caller, who: string, role: Role): Promise<{ ok: true; invite: InviteOut; token: string } | Blocked> {
      if (!WHO.test(who)) return { ok: false, blocked: true, reason: `계정 이름 모양이 아니에요(영문 소문자·숫자로 시작, . _ - 까지): ${who}` };
      const token = `ni_${randomBytes(24).toString("base64url")}`;
      return asOrg(c.org, async (s) => {
        const may = await mayGive(s, c);
        if (!may.length) return { ok: false, blocked: true, reason: "초대는 조직의 주인·관리만 해요" } as const;
        if (!may.includes(role)) return { ok: false, blocked: true, reason: `이 계정은 ${may.join("·")} 역할로만 초대해요` } as const;
        if ((await s.query("select 1 from members where org_id = $1 and who = $2", [c.org, who])).length) return { ok: false, blocked: true, reason: `이미 구성원인 계정 이름이에요: ${who}` } as const;
        const [r] = await s.query<InviteRow>(
          `insert into invites(org_id, id, token_hash, who, role, by, expires_at) values ($1, $2, $3, $4, $5, $6, clock_timestamp() + make_interval(days => $7)) returning ${INVITE_COLS}`,
          [c.org, `i-${randomBytes(6).toString("hex")}`, hashKey(token), who, role, c.who ?? null, INVITE_DAYS]);
        return { ok: true, invite: inviteOut(r!), token } as const;
      });
    },
    /** 이 조직의 초대(새것부터 50개, 초대할 수 있는 계정만 본다) */
    async invites(c: Caller): Promise<{ ok: true; invites: InviteOut[] } | Blocked> {
      return asOrg(c.org, async (s) => {
        if (!(await mayGive(s, c)).length) return { ok: false, blocked: true, reason: "초대는 조직의 주인·관리만 봐요" } as const;
        const rows = await s.query<InviteRow>(`select ${INVITE_COLS} from invites where org_id = $1 order by created_at desc, id limit 50`, [c.org]);
        return { ok: true, invites: rows.map(inviteOut) } as const;
      });
    },
    /** 초대 거두기: 열린 것만(받은 것을 거두지 않는다). 거둔 때를 사실로 적는다 */
    async revokeInvite(c: Caller, id: string): Promise<{ ok: true; invite: InviteOut } | Blocked> {
      return asOrg(c.org, async (s) => {
        if (!(await mayGive(s, c)).length) return { ok: false, blocked: true, reason: "초대는 조직의 주인·관리만 거둬요" } as const;
        const [r] = await s.query<InviteRow>(`select ${INVITE_COLS} from invites where org_id = $1 and id = $2 for update`, [c.org, id]);
        if (!r) return { ok: false, blocked: true, reason: `없는 초대예요: ${id}` } as const;
        const st = inviteState(r, new Date(r.now));
        if (st !== "open") return { ok: false, blocked: true, reason: NOT_OPEN[st] } as const;
        const [after] = await s.query<InviteRow>(`update invites set revoked_at = clock_timestamp() where org_id = $1 and id = $2 returning ${INVITE_COLS}`, [c.org, id]);
        return { ok: true, invite: inviteOut(after!) } as const;
      });
    },
    /**
     * 초대 받기(로그인한 사람): 열린 초대면 그 번호를 초대가 정한 계정 이름·역할의 사람 구성원으로 잇고 받은 때를 적는다.
     * 이미 그 조직에 든 번호, 그사이 생긴 같은 계정 이름은 막는다(짐작해 다른 이름으로 넣지 않는다). 초대 줄 잠금 안에서 한 번만 받는다
     * @intent principle:code.server-judges@1 principle:data.fail-loudly@1
     */
    async acceptInvite(number: string, token: string): Promise<{ ok: true; org: string; who: string } | Blocked> {
      if (!NUMBER.test(number)) return { ok: false, blocked: true, reason: `번호 모양이 아니에요: ${number}` };
      return sql.tx(async (s) => {
        await s.query("select set_config('neuron.invite', $1, true), set_config('neuron.number', $2, true)", [hashKey(token), number]);
        const [r] = await s.query<InviteRow & { org_id: string }>(`select org_id, ${INVITE_COLS} from invites where token_hash = $1 for update`, [hashKey(token)]);
        if (!r) return { ok: false, blocked: true, reason: "초대가 맞지 않아요" } as const;
        const st = inviteState(r, new Date(r.now));
        if (st !== "open") return { ok: false, blocked: true, reason: NOT_OPEN[st] } as const;
        await s.query("select set_config('neuron.org', $1, true)", [r.org_id]);
        if ((await s.query("select 1 from member_numbers where org_id = $1 and number = $2", [r.org_id, number])).length) return { ok: false, blocked: true, reason: "이 번호는 이미 이 조직에 들어 있어요" } as const;
        if ((await s.query("select 1 from members where org_id = $1 and who = $2", [r.org_id, r.who])).length) return { ok: false, blocked: true, reason: `계정 이름 ${r.who}이 그사이 생겼어요: 초대한 사람에게 새 초대를 부탁해요` } as const;
        await s.query("insert into members(org_id, who, kind) values ($1, $2, 'person')", [r.org_id, r.who]);
        await s.query("insert into roles(org_id, scope, who, role) values ($1, $2, $3, $4)", [r.org_id, ORG_SCOPE, r.who, r.role]);
        await s.query("insert into member_numbers(org_id, number, who) values ($1, $2, $3)", [r.org_id, number, r.who]);
        await s.query("update invites set used_at = clock_timestamp(), used_by = $3 where org_id = $1 and id = $2", [r.org_id, r.id, number]);
        return { ok: true, org: r.org_id, who: r.who } as const;
      });
    },
    /** 이 조직의 구성원(계정·종류·조직 역할): 구성원이면 누구나 본다 */
    /**
     * 묶음 내기(공개 묶음 1): 고른 항목의 지금 모습을 묶음의 새 판 사본으로 둔다. 판 번호는 묶음 줄을 잠가 줄 세워 1부터 하나씩 올린다.
     * 사본은 고치지 않는다(받는 쪽이 판을 고정해 받게). 조직 주인·관리자·서비스 열쇠만(mayManageBundles)
     * @intent principle:code.server-judges@1 principle:data.facts-only@1
     */
    async publishBundle(c: Caller, bundle: string, v: PublishIn): Promise<{ ok: true; version: number; count: number; notice: typeof PUBLIC_NOTICE } | Blocked> {
      if (!ID.test(bundle)) return { ok: false, blocked: true, reason: `묶음 id 모양이 아니에요: ${bundle}` };
      return asOrg(c.org, async (s) => {
        const role = c.who === undefined ? null : await roleOf(s, c.org, c.who);
        if (!mayManageBundles({ scoped: c.scope !== undefined, who: c.who ?? null, role })) return { ok: false, blocked: true, reason: "묶음은 조직 주인·관리자만 내요" } as const;
        const rows = "scope" in v.pick
          ? await s.query<ItemRow>("select id, kind, line, body, rev, scope_id from items where org_id = $1 and scope_id = $2", [c.org, v.pick.scope])
          : await s.query<ItemRow>("select id, kind, line, body, rev, scope_id from items where org_id = $1 and id = any($2)", [c.org, v.pick.ids]);
        // 번호 책(대화마다 나눈 기억)은 공개 묶음으로 내지 않는다: 묶음은 누구나 읽는다
        if (rows.some((r) => numberBookOf(r.id, r.scope_id) !== null)) return { ok: false, blocked: true, reason: "번호 책(대화 기억) 항목은 묶음으로 내지 않아요" } as const;
        const picked = pickItems(v.pick, rows);
        if (!picked.ok) return { ok: false, blocked: true, reason: picked.reason } as const;
        await s.query("insert into bundles(org_id, id, line) values ($1, $2, $3) on conflict (org_id, id) do nothing", [c.org, bundle, v.line ?? ""]);
        await s.query("select id from bundles where org_id = $1 and id = $2 for update", [c.org, bundle]);
        const [{ next }] = await s.query<{ next: number }>("select coalesce(max(version), 0) + 1 as next from bundle_versions where org_id = $1 and bundle_id = $2", [c.org, bundle]) as [{ next: number }];
        const version = Number(next);
        await s.query("insert into bundle_versions(org_id, bundle_id, version, note, by) values ($1, $2, $3, $4, $5)", [c.org, bundle, version, v.note, c.who ?? null]);
        for (const it of picked.items)
          await s.query("insert into bundle_items(org_id, bundle_id, version, item_id, kind, line, body, rev) values ($1, $2, $3, $4, $5, $6, $7, $8)",
            [c.org, bundle, version, it.id, it.kind, it.line, JSON.stringify(it.body), it.rev]);
        return { ok: true, version, count: picked.items.length, notice: PUBLIC_NOTICE } as const;
      });
    },
    /** 한 조직이 낸 묶음과 판들. from을 비우면 제 조직, 주면 그 조직(묶음은 공개라 어느 조직이든 읽는다) */
    async bundles(c: Caller, from = c.org): Promise<BundleOut[]> {
      return asOrg(c.org, async (s) => {
        const bs = await s.query<{ id: string; line: string; created_at: Date }>("select id, line, created_at from bundles where org_id = $1 order by id", [from]);
        const vs = await s.query<{ bundle_id: string; version: number; note: string; by: string | null; published_at: Date; count: number }>(
          `select v.bundle_id, v.version, v.note, v.by, v.published_at, (select count(*)::int from bundle_items i where i.org_id = v.org_id and i.bundle_id = v.bundle_id and i.version = v.version) as count
           from bundle_versions v where v.org_id = $1 order by v.bundle_id, v.version desc`, [from]);
        return bs.map((b) => ({ id: b.id, line: b.line, createdAt: new Date(b.created_at).toISOString(), versions: vs.filter((v) => v.bundle_id === b.id).map((v) => ({ version: v.version, note: v.note, ...(from === c.org ? { by: v.by } : {}), publishedAt: new Date(v.published_at).toISOString(), count: v.count })) }));
      });
    },
    /** 판 하나에 든 항목의 id와 판만(없는 묶음·판이면 막힘): 지금 항목과 같은지 보는 데 몸은 들지 않는다 */
    async bundleHeads(c: Caller, bundle: string, version: number, from = c.org): Promise<{ ok: true; items: { id: string; rev: number }[] } | { ok: false; blocked: true }> {
      return asOrg(c.org, async (s) => {
        const items = await s.query<{ id: string; rev: number }>("select item_id as id, rev from bundle_items where org_id = $1 and bundle_id = $2 and version = $3 order by item_id", [from, bundle, version]);
        return items.length ? { ok: true, items } as const : { ok: false, blocked: true } as const;
      });
    },
    /** 판 하나의 사본(항목 몸까지). from을 비우면 제 조직의 묶음. 없으면 막힘 */
    async bundleVersion(c: Caller, bundle: string, version: number, from = c.org): Promise<{ ok: true; copy: BundleCopy } | { ok: false; blocked: true }> {
      return asOrg(c.org, async (s) => {
        const [v] = await s.query<{ note: string; by: string | null; published_at: Date }>("select note, by, published_at from bundle_versions where org_id = $1 and bundle_id = $2 and version = $3", [from, bundle, version]);
        if (!v) return { ok: false, blocked: true } as const;
        const items = await s.query<{ item_id: string; kind: string; line: string; body: Record<string, unknown>; rev: number }>(
          "select item_id, kind, line, body, rev from bundle_items where org_id = $1 and bundle_id = $2 and version = $3 order by item_id", [from, bundle, version]);
        return { ok: true, copy: { bundle, version, note: v.note, ...(from === c.org ? { by: v.by } : {}), publishedAt: new Date(v.published_at).toISOString(), count: items.length, items: items.map((i) => ({ id: i.item_id, kind: i.kind, line: i.line, body: i.body, rev: i.rev })) } } as const;
      });
    },
    /**
     * 받는 줄 두기(공개 묶음 2): 다른 조직의 묶음을 판 고정(pin)이나 따라 받기(null)로 받는다. 같은 묶음이면 줄을 바꾼다.
     * 묶음이 있어야 하고, 고정하면 그 판이 있어야 한다. 제 조직의 묶음은 받지 않는다(제 항목이 이미 있다). 조직 주인·관리자·서비스 열쇠만
     * @intent principle:code.server-judges@1 principle:data.fail-loudly@1
     */
    async receive(c: Caller, from: string, bundle: string, pin: number | null): Promise<{ ok: true; receipt: ReceiptOut } | Blocked> {
      if (!ID.test(from) || !ID.test(bundle)) return { ok: false, blocked: true, reason: "조직·묶음 id 모양이 아니에요" };
      if (from === c.org) return { ok: false, blocked: true, reason: "제 조직의 묶음은 받지 않아요" };
      return asOrg(c.org, async (s) => {
        const role = c.who === undefined ? null : await roleOf(s, c.org, c.who);
        if (!mayManageBundles({ scoped: c.scope !== undefined, who: c.who ?? null, role })) return { ok: false, blocked: true, reason: "묶음 받기는 조직 주인·관리자만 정해요" } as const;
        const versions = (await s.query<{ version: number }>("select version from bundle_versions where org_id = $1 and bundle_id = $2", [from, bundle])).map((r) => r.version);
        const got = resolveReceipt(pin, versions);
        if (!got.ok) return { ok: false, blocked: true, reason: got.reason } as const;
        const [r] = await s.query<{ set_at: Date }>(
          `insert into bundle_receipts(org_id, from_org, bundle_id, pin, by) values ($1, $2, $3, $4, $5)
           on conflict (org_id, from_org, bundle_id) do update set pin = excluded.pin, by = excluded.by, set_at = clock_timestamp() returning set_at`,
          [c.org, from, bundle, pin, c.who ?? null]);
        return { ok: true, receipt: { from, bundle, pin, version: got.version, latest: Math.max(...versions), by: c.who ?? null, setAt: new Date(r!.set_at).toISOString() } } as const;
      });
    },
    /** 받는 줄 걷기. 없는 줄이면 막힘 */
    async unreceive(c: Caller, from: string, bundle: string): Promise<{ ok: true } | Blocked> {
      return asOrg(c.org, async (s) => {
        const role = c.who === undefined ? null : await roleOf(s, c.org, c.who);
        if (!mayManageBundles({ scoped: c.scope !== undefined, who: c.who ?? null, role })) return { ok: false, blocked: true, reason: "묶음 받기는 조직 주인·관리자만 정해요" } as const;
        const gone = await s.query("delete from bundle_receipts where org_id = $1 and from_org = $2 and bundle_id = $3 returning 1", [c.org, from, bundle]);
        return gone.length ? { ok: true } as const : { ok: false, blocked: true, reason: "받는 줄이 없어요" } as const;
      });
    },
    /** 이 조직의 받는 줄들과 지금 받는 판(계산): 받을 판을 못 찾으면 problem에 까닭(구성원이면 누구나 본다) */
    async receipts(c: Caller): Promise<ReceiptOut[]> {
      return asOrg(c.org, (s) => receiptsIn(s, c.org));
    },
    /**
     * 그리기 파일(공개 묶음 3): 제 조직의 파일 항목과 받는 줄이 가리키는 판 사본의 파일 항목을 모은다.
     * 낸 조직은 제 묶음을 받지 못하므로 제 파일 항목(낼 때 사본을 뜨는 그 항목)으로 그린다: 조직 이름으로 가르지 않는 한 규칙이다
     * @intent principle:code.server-judges@1 principle:data.fail-loudly@1
     */
    async renderFiles(c: Caller): Promise<RenderFiles> {
      return asOrg(c.org, async (s) => {
        // 볼 수 없는 번호 책의 파일 항목은 그리기 입력에 넣지 않는다(공용 길과 같은 판정)
        const see = sees(c);
        const own = (await copy.set(s, c.org, ...ofKinds([FILE_KIND])))
          .filter((r) => see(r.id, r.scope_id)).map(({ id, kind, body }) => ({ id, kind, body }));
        const sources: FileSource[] = [{ at: "제 조직", items: own }];
        for (const r of await receiptsIn(s, c.org)) {
          const at = `${r.from}/${r.bundle}`;
          if (r.version === null) { sources.push({ at, problem: r.problem ?? "받을 판이 없어요" }); continue; }
          const items = await s.query<{ id: string; kind: string; body: Record<string, unknown> }>(
            "select item_id as id, kind, body from bundle_items where org_id = $1 and bundle_id = $2 and version = $3 and kind = $4 order by item_id", [r.from, r.bundle, r.version, FILE_KIND]);
          sources.push({ at: `${at}@${r.version}`, items });
        }
        return renderFilesOf(sources);
      });
    },
    // 조직 안 묶음의 버전과 에이전트마다 받는 법(packs.ts)
    ...packDoor,
    /** 그리기 하나가 받은 묶음 없이·못 읽어 그리지 않은 것을 오늘 줄에 센다 */
    async countFill(c: Caller, fill: Fill): Promise<void> {
      await asOrg(c.org, (s) => s.query("insert into render_fills(org_id, day, fill, n) values ($1, current_date, $2, 1) on conflict (org_id, day, fill) do update set n = render_fills.n + 1", [c.org, fill]));
    },
    /**
     * 조직 내보내기(걸음 9a): 조직이 가진 행을 표마다 모두 낸다(비밀 칸은 뺀다). 조직의 서비스 열쇠나 조직 주인만, 범위 열쇠는 막는다.
     * 한 트랜잭션에서 읽어 표끼리 같은 때의 모습이다
     * @intent principle:code.server-judges@1
     */
    async exportOrg(c: Caller): Promise<{ ok: true; export: OrgExport } | Blocked> {
      if (c.scope !== undefined) return { ok: false, blocked: true, reason: "범위 열쇠로는 조직을 내보내지 않아요" };
      return asOrg(c.org, async (s) => {
        const role = c.who === undefined ? null : await roleOf(s, c.org, c.who);
        if (!orgActs({ scoped: false, who: c.who ?? null, kind: null, role }).export) return { ok: false, blocked: true, reason: "조직 주인만 내보내요" } as const;
        const rows = { orgs: await s.query<Record<string, unknown>>("select * from orgs where id = $1", [c.org]) } as Record<ExportTable, Record<string, unknown>[]>;
        for (const t of EXPORT_TABLES) rows[t] = await s.query<Record<string, unknown>>(`select * from ${t} where org_id = $1`, [c.org]);
        // 번호 책 행과 그 바뀐 기록·관계 줄은 그 책을 볼 수 있는 쪽만 낸다(조직 주인이라도 남의 대화 기억은 memoryAccess가 막는 것과 같다)
        const see = sees(c), scope = new Map(rows.items.map((r) => [String(r.id), (r.scope_id ?? null) as string | null]));
        const ok = (id: unknown) => see(String(id), scope.get(String(id)) ?? null);
        rows.items = rows.items.filter((r) => ok(r.id));
        // 관계를 바꾼 기록은 줄 목록(before/after의 links)을 싣는다: 볼 수 없는 행으로 가는 줄은 기록에서도 뺀다(지운 행은 id 머리로 판정)
        const linksSeen = (v: unknown) => {
          const o = v as { links?: unknown } | null;
          return o && typeof o === "object" && Array.isArray(o.links) ? { ...o, links: o.links.filter((l: { to?: unknown }) => ok(l?.to)) } : v;
        };
        // 바뀐 기록은 지금 행의 범위와 함께 그때의 사본(before/after)이 있던 범위도 본다: 지금은 책 밖이라도 그때 책 안이던 사본은 그 책을 볼 수 있는 쪽만
        const snapSeen = (id: unknown, v: unknown) => {
          const o = v as { scope?: unknown } | null;
          return !o || typeof o !== "object" || !("scope" in o) || see(String(id), typeof o.scope === "string" ? o.scope : null);
        };
        rows.item_changes = rows.item_changes.filter((r) => ok(r.item_id) && snapSeen(r.item_id, r.before) && snapSeen(r.item_id, r.after)).map((r) => ({ ...r, before: linksSeen(r.before), after: linksSeen(r.after) }));
        rows.links = rows.links.filter((r) => ok(r.from_id) && ok(r.to_id));
        // 제안은 보기·제안함과 같은 모양으로(볼 수 없는 번호 책에 닿으면 몸은 id만)
        rows.proposals = await shownProposals(s, c, rows.proposals as { scope: string | null; payload: Record<string, unknown> }[]);
        const [{ at }] = await s.query<{ at: string }>("select to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') as at") as [{ at: string }];
        return { ok: true, export: exportOf(c.org, at, rows) } as const;
      });
    },
    /**
     * 조직 지우기(걸음 9b): 조직 주인(사람)만, 조직 id를 다시 적어야 조직의 모든 행을 지운다. 서비스·범위 열쇠는 막는다(새어 나간 열쇠로 조직이 사라지지 않게).
     * 지우기는 DB 함수 neuron_erase_org 하나만 한다(앱 역할은 행을 지우지 못하고, 함수는 이 트랜잭션의 조직만 지운다). 지우기 전에 내보내기(GET /v1/export)를 권한다
     * @intent principle:code.server-judges@1
     */
    async eraseOrg(c: Caller, confirm: string): Promise<{ ok: true; erased: number } | Blocked> {
      const ownerOnly = { ok: false, blocked: true, reason: "조직 지우기는 조직 주인(사람)만 해요" } as const;
      if (c.scope !== undefined || c.who === undefined) return ownerOnly;
      const who = c.who;
      // 이은 조직의 주인은 Emer에서 그때 읽는다(읽기가 막히면 지우지 않는다)
      const live = await emer.ownersFor(c);
      if (!live.ok) return { ok: false, blocked: true, reason: live.reason } as const;
      return asOrg(c.org, async (s) => {
        const [m] = await s.query<{ kind: "person" | "agent" }>("select kind from members where org_id = $1 and who = $2", [c.org, who]);
        const role = live.owners === null ? await roleOf(s, c.org, who) : live.owners.includes(who) ? "owner" : null;
        if (!orgActs({ scoped: false, who, kind: m?.kind ?? null, role }).erase) return ownerOnly;
        if (confirm !== c.org) return { ok: false, blocked: true, reason: `지울 조직 id를 confirm에 그대로 적어요(${c.org})` } as const;
        const [{ n }] = await s.query<{ n: number }>("select neuron_erase_org() as n") as [{ n: number }];
        return { ok: true, erased: Number(n) } as const;
      });
    },
    /** 구성원과 조직 역할, 이어진 번호(없으면 null: 열쇠로만 들어오는 에이전트) */
    async members(c: Caller): Promise<{ who: string; kind: "person" | "agent"; role: Role | null; number: string | null }[]> {
      return asOrg(c.org, async (s) => {
        const ms = await s.query<{ who: string; kind: "person" | "agent"; number: string | null }>(
          "select m.who, m.kind, n.number from members m left join member_numbers n on n.org_id = m.org_id and n.who = m.who where m.org_id = $1 order by m.kind desc, m.who", [c.org]);
        const rs = await s.query<{ who: string; scope: string; role: Role }>("select who, scope, role from roles where org_id = $1", [c.org]);
        return ms.map((m) => ({ ...m, number: m.number ?? null, role: orgRole(rs.filter((r) => r.who === m.who)) }));
      });
    },
    /**
     * 주소의 조직 id → neuron 조직 id: Emer 조직 id(이은 조직)면 그 neuron 조직, 아니면 그대로(neuron 조직 id로 본다).
     * 조직 요약 길이 전화망의 조직 id로도 불리게 한다. 들어올 수 있나는 이 뒤의 부르는 쪽 찾기가 판정한다
     */
    async orgOfId(id: string): Promise<string> {
      const [r] = await sql.tx((s) => s.query<{ org: string | null }>("select neuron_org_of_emer($1) as org", [id]));
      return r?.org ?? id;
    },
    /**
     * 조직 요약(GET /v1/orgs/{조직}/summary): 부르는 쪽이 볼 수 있는 항목만 센다(번호 책 판정 sees 한 곳). 셈은 summary.ts의 순수 함수.
     * 제안을 못 읽으면(열쇠에 계정이 없음 등) 그 칸에만 까닭을 두고 나머지는 그대로 준다
     * @intent principle:code.contain-failure@1 principle:code.same-check@1
     */
    async orgSummary(c: Caller): Promise<OrgSummary> {
      const see = sees(c);
      const read = await asOrg(c.org, async (s) => {
        const [o] = await s.query<{ name: string | null; emer_org: string | null; plan: string; at: string | Date }>("select name, emer_org, plan, now() as at from orgs where id = $1", [c.org]);
        const ms = await s.query<{ kind: string; n: number | string }>("select kind, count(*) as n from members where org_id = $1 group by kind", [c.org]);
        const items = (await s.query<{ id: string; kind: string; scope_id: string | null }>("select id, kind, scope_id from items where org_id = $1", [c.org])).filter((r) => see(r.id, r.scope_id));
        const docs = (await s.query<{ id: string; line: string; scope_id: string | null; fields: unknown }>(
          "select id, line, scope_id, body->'fields' as fields from items where org_id = $1 and kind = 'doc' and jsonb_typeof(body->'fields') = 'array'", [c.org]))
          .filter((r) => see(r.id, r.scope_id))
          .map((r): DbDoc => ({ id: r.id, title: r.line, fields: (r.fields as { name?: unknown }[]).flatMap((f) => (typeof f?.name === "string" ? [f.name] : [])) }))
          .filter(isProjectList);
        const rows = docs.length ? (await s.query<{ id: string; line: string; scope_id: string | null; doc: string; values: unknown }>(
          "select id, line, scope_id, body->>'doc' as doc, body->'values' as values from items where org_id = $1 and body_doc = any($2::text[])", [c.org, docs.map((d) => d.id)]))
          .filter((r) => see(r.id, r.scope_id))
          .map((r): DbRow => ({ id: r.id, doc: r.doc, title: r.line, values: r.values && typeof r.values === "object" ? r.values as Record<string, unknown> : {} })) : [];
        return { o, ms, items, docs, rows };
      });
      const proposals = await approvals.proposals(c).then(
        (xs) => ({ waiting: xs.length, overdue: xs.filter((x) => x.turn.state === "waiting" && x.turn.overdue).length }),
        (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }));
      const n = (k: string) => Number(read.ms.find((m) => m.kind === k)?.n ?? 0);
      return orgSummary({
        org: { id: c.org, name: read.o?.name ?? null, linked: read.o?.emer_org ?? null, plan: read.o?.plan ?? "" },
        at: new Date(read.o?.at ?? Date.now()).toISOString(),
        members: { people: n("person"), agents: n("agent") },
        kinds: read.items.map((i) => i.kind), docs: read.docs, rows: read.rows, proposals,
      });
    },
    /** 번호가 든 조직들(이름과 함께): 여러 조직에 든 사람이 고를 때 화면에 그린다 */
    async numberOrgs(number: string): Promise<{ id: string; name: string | null }[]> {
      if (!NUMBER.test(number)) return [];
      const rows = await sql.tx(async (s) => {
        await s.query("select set_config('neuron.number', $1, true)", [number]);
        return s.query<{ org_id: string }>("select org_id from member_numbers where number = $1 order by org_id", [number]);
      });
      return Promise.all(rows.map(async ({ org_id }) => ({ id: org_id, name: (await asOrg(org_id, (s) => s.query<{ name: string | null }>("select name from orgs where id = $1", [org_id])))[0]?.name ?? null })));
    },
    /** 항목 모두(몸까지). kinds를 주면 그 종류만(자리가 시작 때 훅 항목만 받는다, 걸음 6c) */
    async listItems(c: Caller, kinds?: readonly string[]): Promise<Item[]> {
      const see = sees(c);
      return (await asOrg(c.org, (s) => copy.set(s, c.org, ...ofKinds(kinds)))).filter((r) => see(r.id, r.scope_id)).map(itemOf);
    },
    /** 문서 되읽기(docOfNeuron)에 드는 항목 모두: 서버 그리기가 쓴다. 파일·대화 맥락은 문서가 아니라 읽지 않는다 */
    async docItems(c: Caller): Promise<Item[]> {
      return this.listItems(c, (await storeEngine()).docKinds);
    },
    /**
     * listItems와 같은 항목 목록을 JSON 글(배열)로: 조각은 받은 몸 글을 풀지 않고 잇고(itemPieces, 바뀐 행만), 잇기는 판마다 한 번(글은 부를 때, 조각은 늘). 조직 항목은 10MB까지 커서, 행마다 몸을 JS로 풀고 다시 묶으면
     * 그동안 이벤트 루프가 막혀 같은 때의 다른 길까지 1초를 넘었다(운영 지연 재기 2026-12-13~14). 칸 이름은 itemOf와 같다
     */
    async listItemsJson(c: Caller, kinds?: readonly string[]): Promise<ItemsJson> {
      // 부르는 쪽마다 다른 것은 볼 수 있는 번호 책뿐이라(itemAccess는 책 하나로 정해진다) 사본은 볼 수 있는 책 목록으로 나눈다. 부르는 쪽(대화)마다 나누면
      // 세션마다 10MB 사본을 새로 지어 메모리가 넘쳐 파드가 잇달아 다시 떴다(운영 2026-12-16 09:55Z~10:56Z, 고장 대화 4f803620b2610b711818)
      const now = await pieces.fresh(c.org, kinds);
      const visible = now.books.filter((b) => itemAccess(c, b, b) === null);
      return itemsJsonOf(c.org, now, kinds, visible.length === now.books.length ? "*" : visible, visible.length === now.books.length ? undefined : sees(c));
    },
    /**
     * 데우기: 항목이 있는 조직마다 문서 종류의 조각을 읽고 모두 보이는 목록 글을 지어 둔다(세션 시작이 부르는 그 목록이다. 종류 없이 부르는 쪽은 7일 동안 없었다, 2026-12-28). 새 파드는 이것을 마친 뒤에 받는다:
     * 배포 직후 첫 GET /v1/items가 DB 읽기와 첫 짓기로 1초를 넘었다(운영 2026-12-17 16:42Z).
     * 배포마다 되풀이되는 전체 읽기다. 크기: 한 번에 많아야 19MB·약 1초(새 파드의 첫 5분에 DB에서 받은 항목 본문·머리, 그사이 요청 몫도 섞인 값) × 하루 22번 = 많아야 0.42GB(운영 2026-12-31, event db_read와 "데웠어요" 줄)
     * @intent principle:code.only-changed@2
     */
    async warmItems(): Promise<ItemsJson[]> {
      const orgs = await sql.tx((s) => s.query<{ org: string }>("select neuron_item_orgs() as org"));
      const { docKinds } = await storeEngine();
      const out: ItemsJson[] = [];
      for (const { org } of orgs) out.push(await itemsJsonOf(org, await pieces.fresh(org, docKinds), docKinds, "*", undefined));
      return out;
    },
  };
}
export type Door = ReturnType<typeof door>;
