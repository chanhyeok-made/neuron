/**
 * 승인의 문 쪽(문 door가 이 방법들을 그대로 싣는다): 구성원·역할·범위, 제안·표·정책 읽기, 사건과 기한 쓸기.
 * 판정은 모두 policy.ts(순수)가 한다. 여기는 사실을 읽어 주고, 판정이 낸 것만 쓴다(받음이면 바꿈을 적용, 사건, 다음 기한).
 * 바닥 넷(설계 판 2 2절): 정책 고치기도 제안으로(동작 policy) · 조직 주인은 어느 단계든 대신 결정(기록에 남음) · 제안한 쪽은 승인자로 세지 않음 · 다른 조직에서 온 것도 이 조직 정책(준 쪽 승인은 origin에 글로만 남고 세지 않음)
 * @intent principle:code.one-facade@1 principle:code.server-judges@1 principle:data.facts-only@1 principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { randomBytes } from "node:crypto";
import {
  type Action, ACTIONS, type Approvers, approversOf, chooseLine, type ChainLink, DEFAULT_LINES, type Line, linesIn, type MemberKind, needOf,
  ORG_SCOPE, orgOwners, type People, type Role, ROLES, soloOf, type Turn, turnOf, type Vote,
} from "./policy";
import { HOOK_APPROVAL_KIND } from "../../src/contracts/hook-approval";
import type { Sql } from "./ports";
import type { LiveOwners } from "./emer-copy";
import { type Caller, ID, Refused, WHO } from "./shapes";
import { numberBookOf, proposalIds } from "./memory-access";
import { lifecycleRetire, type ServerMaker } from "./lifecycle";
import { lockItemWrites } from "./item-lock";

export const ORIGIN_KINDS = ["said", "memory", "feedback", "hand", "import"] as const;
/** 어디서 왔나(꼭 있다): 사람 말이면 대화와 차례(ref), 다른 조직에서 왔으면 그 조직(org)과 거기서 받은 승인(글로만 남고 세지 않는다) */
export type Origin = { kind: (typeof ORIGIN_KINDS)[number]; ref?: string; org?: string; approvals?: unknown };
export type ItemDraft = { id: string; kind: string; line?: string; body?: Record<string, unknown> };
export type ProposalIn = { action: Action; scope?: string; item?: ItemDraft; id?: string; to?: string; from?: string[]; lines?: unknown; tags?: string[]; origin: Origin };
export type TurnOut =
  | { state: "waiting"; stage: number; since: string; approvers: Approvers; need: number | "all"; have: string[]; waitingOn: string[]; due: string | null; overdue: boolean; solo?: true }
  | { state: "accepted" | "rejected" | "closed"; stage: number | null; at: string }
  | { state: "blocked"; reason: string };
export type ProposalOut = { id: string; scope: string; action: Action; kind: string; tags: string[]; by: string; origin: Origin; payload: Record<string, unknown>; policyScope: string | null; line: Line | null; createdAt: string };
export type VoteOut = { stage: number; who: string; decision: "approve" | "reject"; why: string | null; onBehalf: boolean; at: string };
type Blocked = { ok: false; blocked: true; reason?: string };
export type Proposed = { ok: true; id: string; turn: TurnOut } | (Blocked & { id?: string });
export type Voted = { ok: true; turn: TurnOut } | Blocked;
/** 부르는 계정이 지금 이 제안에 낼 수 있는 것(표: 받음·돌려보냄, 대신 정하기)과 못 내면 그 까닭. 표와 화면이 같은 판정을 쓴다 */
export type Right = { vote: boolean; onBehalf: boolean; why: string | null; solo?: true };
export type ProposalGot = { ok: true; proposal: ProposalOut; turn: TurnOut; votes: VoteOut[]; you: Right } | Blocked;
export type EventOut = { seq: number; kind: string; proposal: string; stage: number | null; data: Record<string, unknown>; at: string };

type PRow = { id: string; scope: string; action: Action; kind: string; tags: string[]; payload: Record<string, unknown>; origin: Origin; by: string; maker: ServerMaker | null; policy_scope: string | null; line: Line | null; blocked: string | null; created_at: Date | string };
type VRow = { stage: number; who: string; decision: "approve" | "reject"; why: string | null; on_behalf: boolean; need: number | null; at: Date | string };
type IRow = { id: string; kind: string; line: string; body: Record<string, unknown>; scope_id: string | null; rev: number };

const date = (v: Date | string) => (v instanceof Date ? v : new Date(v));
const iso = (d: Date) => d.toISOString();
const blocked = (reason?: string): Blocked => (reason ? { ok: false, blocked: true, reason } : { ok: false, blocked: true });
const PROPOSAL_COLS = "id, scope, action, kind, tags, payload, origin, by, maker, policy_scope, line, blocked, created_at";
const TERMINAL = ["accepted", "rejected", "closed"];

function proposalOut(r: PRow): ProposalOut {
  return { id: r.id, scope: r.scope, action: r.action, kind: r.kind, tags: r.tags, by: r.by, origin: r.origin, payload: r.payload, policyScope: r.policy_scope, line: r.line, createdAt: iso(date(r.created_at)) };
}
const votesOf = (vs: VRow[]): Vote[] => vs.map((v) => ({ stage: v.stage, who: v.who, decision: v.decision, onBehalf: v.on_behalf, need: v.need ?? Infinity, at: date(v.at) }));
function turnOutOf(t: Turn, people: People, by: string, votes: readonly VRow[]): TurnOut {
  if (t.state !== "waiting") return { state: t.state, stage: t.stage, at: iso(t.at) };
  const voted = new Set(votes.filter((v) => v.stage === t.stage).map((v) => v.who));
  const solo = soloOf(t.approvers, people, by);
  return { state: "waiting", stage: t.stage, since: iso(t.since), approvers: t.approvers, need: t.need, have: t.have, waitingOn: (solo ? [by] : approversOf(t.approvers, people, by)).filter((w) => !voted.has(w)), due: t.due ? iso(t.due) : null, overdue: t.overdue, ...(solo ? { solo: true as const } : {}) };
}

const NOT_APPROVER = "이 단계의 승인자가 아니에요";
/**
 * 지금 표를 낼 수 있나(순수): 기다리는 단계가 있고, 제안한 쪽이 아니고(혼자 정함이면 제안한 쪽도), 이 단계에 아직 표가 없을 때.
 * 표는 이 단계의 승인자만, 대신 정하기는 조직 주인(사람)만. 표(vote)와 화면(you)이 이 하나를 쓴다
 * @intent principle:code.same-check@1
 */
export function rightOf(t: Turn, p: { by: string; line: Line | null }, people: People, who: string | undefined, votes: readonly { stage: number; who: string }[]): Right {
  const no = (why: string): Right => ({ vote: false, onBehalf: false, why });
  if (!who) return no("표는 계정이 있는 열쇠로 내요");
  if (t.state !== "waiting") return no(`이미 끝난 제안이에요: ${t.state}`);
  if (votes.some((x) => x.stage === t.stage && x.who === who)) return no("이 단계에 이미 표를 냈어요");
  if (who === p.by) return soloOf(p.line!.steps[t.stage]!.approvers, people, p.by) ? { vote: true, onBehalf: false, why: null, solo: true } : no("제안한 쪽은 그 제안의 승인자로 세지 않아요");
  const vote = approversOf(p.line!.steps[t.stage]!.approvers, people, p.by).includes(who);
  const onBehalf = orgOwners(people).includes(who);
  return { vote, onBehalf, why: vote || onBehalf ? null : NOT_APPROVER };
}

/** 바깥에서 온 제안의 모양(문에서 한 번 더 본다: 파일 하나 꼴은 HTTP를 지나지 않는다) */
export function proposalIn(v: unknown): ProposalIn | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "본문이 JSON 객체가 아니에요";
  const o = v as Record<string, unknown>;
  if (!(ACTIONS as readonly string[]).includes(o.action as string)) return `action은 ${ACTIONS.join("·")} 가운데 하나예요`;
  const out: ProposalIn = { action: o.action as Action, origin: undefined as unknown as Origin };
  for (const k of ["scope", "id", "to"] as const) {
    if (o[k] === undefined || o[k] === null) continue;
    // 범위 둘(scope·to)은 빈 글이 조직 범위다
    if (typeof o[k] !== "string" || !(ID.test(o[k] as string) || (k !== "id" && o[k] === ORG_SCOPE))) return `${k} 모양이 아니에요`;
    out[k] = o[k] as string;
  }
  if (o.item !== undefined) {
    const it = o.item as Record<string, unknown> | null;
    if (!it || typeof it !== "object" || typeof it.id !== "string" || !ID.test(it.id)) return "item.id 모양이 아니에요";
    if (typeof it.kind !== "string" || !ID.test(it.kind)) return "item.kind 모양이 아니에요";
    if (it.line !== undefined && typeof it.line !== "string") return "item.line은 글이어야 해요";
    if (it.body !== undefined && (typeof it.body !== "object" || it.body === null || Array.isArray(it.body))) return "item.body는 객체여야 해요";
    out.item = { id: it.id, kind: it.kind, ...(it.line !== undefined ? { line: it.line as string } : {}), ...(it.body ? { body: it.body as Record<string, unknown> } : {}) };
  }
  for (const k of ["from", "tags"] as const) {
    if (o[k] === undefined) continue;
    if (!Array.isArray(o[k]) || !(o[k] as unknown[]).every((x) => typeof x === "string" && (k === "tags" ? /^[^\s`]{1,100}$/ : ID).test(x))) return `${k}는 글 목록이어야 해요`;
    out[k] = [...new Set(o[k] as string[])];
  }
  if (o.lines !== undefined) out.lines = o.lines;
  const g = o.origin as Record<string, unknown> | null | undefined;
  if (!g || typeof g !== "object" || !(ORIGIN_KINDS as readonly string[]).includes(g.kind as string)) return `origin(어디서 왔나)이 꼭 있어요: kind는 ${ORIGIN_KINDS.join("·")}`;
  if (g.ref !== undefined && typeof g.ref !== "string") return "origin.ref는 글이어야 해요";
  if (g.kind === "import" && (typeof g.org !== "string" || !g.org)) return "다른 조직에서 온 것은 origin.org가 있어요";
  out.origin = { kind: g.kind as Origin["kind"], ...(typeof g.ref === "string" ? { ref: g.ref } : {}), ...(typeof g.org === "string" ? { org: g.org } : {}), ...(g.approvals !== undefined ? { approvals: g.approvals } : {}) };
  const need: Record<Action, (keyof ProposalIn)[]> = { add: ["item"], edit: ["item"], merge: ["item", "from"], retire: ["id"], promote: ["id", "to"], enable: ["id"], policy: ["lines"] };
  for (const k of need[out.action]) if (out[k] === undefined) return `${out.action} 제안에는 ${k}가 있어요`;
  if (out.action === "policy") { const l = linesIn(out.lines); if (typeof l === "string") return l; out.lines = l; }
  return out;
}

/** 판정 때 주인 읽기(포트): 이은 조직은 Emer에서 그때 읽고, 잇지 않은 조직은 null(사본 표로) */
export type OwnersFor = (c: Caller) => Promise<LiveOwners>;
/** 주인 읽기를 달지 않은 문(시험·파일 하나 꼴): 모두 사본 표로 */
const TABLE_OWNERS: OwnersFor = async () => ({ ok: true, owners: null });

export function approval(sql: Sql, asOrg: <T>(org: string, fn: (s: Sql) => Promise<T>) => Promise<T>, ownersFor: OwnersFor = TABLE_OWNERS, linked: (org: string) => Promise<boolean> = async () => false) {
  const service = (c: Caller) => c.who === undefined && c.scope === undefined;
  const now = async (s: Sql) => date((await s.query<{ t: Date | string }>("select clock_timestamp() as t"))[0]!.t);

  /** 범위 사슬(가까운 것부터 조직까지)과 그 범위의 주인. 모르는 범위면 undefined */
  async function chainOf(s: Sql, org: string, scope: string): Promise<{ chain: string[]; owner: string | null } | undefined> {
    if (scope === ORG_SCOPE) return { chain: [ORG_SCOPE], owner: null };
    const rows = await s.query<{ id: string; parent_id: string | null; owner: string | null }>("select id, parent_id, owner from scopes where org_id = $1", [org]);
    const by = new Map(rows.map((r) => [r.id, r]));
    const start = by.get(scope);
    if (!start) return undefined;
    const chain: string[] = [];
    for (let at: typeof start | undefined = start; at; at = at.parent_id ? by.get(at.parent_id) : undefined) {
      if (chain.includes(at.id)) throw new Error(`범위가 돌아요: ${chain.join(" → ")}`);
      chain.push(at.id);
    }
    return { chain: [...chain, ORG_SCOPE], owner: start.owner };
  }
  /**
   * 판정의 사람들. live가 있으면(Emer에 이은 조직) 조직 주인은 사본 표가 아니라 판정 때 읽은 주인이다: 승인자 고르기·혼자 정함·차례 계산이 모두 이것을 쓴다.
   * live가 null이면 잇지 않은 조직이라 사본 표로 판정한다
   * @until 2027-02-15 swdid 조직을 Emer에 잇고 나면 사본 표의 주인으로 판정하는 길(live null)을 걷는다
   */
  async function peopleOf(s: Sql, org: string, chain: readonly string[], owner: string | null, live: string[] | null): Promise<People> {
    const members = await s.query<{ who: string; kind: MemberKind }>("select who, kind from members where org_id = $1 order by who", [org]);
    const table = await s.query<{ scope: string; who: string; role: Role }>("select scope, who, role from roles where org_id = $1 and scope = any($2::text[])", [org, [...chain]]);
    const roles = live === null ? table : [...table.filter((r) => !(r.scope === ORG_SCOPE && r.role === "owner")), ...live.map((who) => ({ scope: ORG_SCOPE, who, role: "owner" as Role }))];
    const p: People = { members, roles, scopeOwners: [] };
    return { ...p, scopeOwners: chain[0] === ORG_SCOPE ? orgOwners(p) : owner ? [owner] : [] };
  }
  /** 기본 정책 묶음: 조직을 만들 때 넣는다. 1c 전에 만든 조직은 처음 제안할 때 넣는다(policy_at이 비어 있으면 한 번) */
  async function ensureDefaults(s: Sql, org: string): Promise<void> {
    const [o] = await s.query<{ policy_at: unknown }>("select policy_at from orgs where id = $1", [org]);
    if (!o || o.policy_at) return;
    for (const l of DEFAULT_LINES) await s.query("insert into policy_lines(org_id, scope, id, match, steps) values ($1, '', $2, $3, $4) on conflict do nothing", [org, l.id, JSON.stringify(l.match), JSON.stringify(l.steps)]);
    await s.query("update orgs set policy_at = clock_timestamp() where id = $1", [org]);
  }
  async function linesAt(s: Sql, org: string, scope: string): Promise<Line[]> {
    return (await s.query<{ id: string; match: Line["match"]; steps: Line["steps"] }>("select id, match, steps from policy_lines where org_id = $1 and scope = $2 order by id", [org, scope])).map((r) => ({ id: r.id, match: r.match, steps: r.steps }));
  }
  async function event(s: Sql, org: string, kind: string, proposal: string, stage: number, data: Record<string, unknown> = {}): Promise<boolean> {
    return (await s.query("insert into events(org_id, kind, proposal_id, stage, data) values ($1, $2, $3, $4, $5) on conflict do nothing returning seq", [org, kind, proposal, stage, JSON.stringify(data)])).length > 0;
  }
  const item = async (s: Sql, org: string, id: string) => (await s.query<IRow>("select id, kind, line, body, scope_id, rev from items where org_id = $1 and id = $2", [org, id]))[0];
  async function writeItem(s: Sql, org: string, it: { id: string; kind: string; line: string; body: Record<string, unknown> }, scope: string, why: string, by: string): Promise<void> {
    const before = await item(s, org, it.id);
    const [row] = await s.query<IRow>(
      `insert into items(org_id, id, kind, line, body, scope_id) values ($1, $2, $3, $4, $5, $6)
       on conflict (org_id, id) do update set kind = excluded.kind, line = excluded.line, body = excluded.body, scope_id = excluded.scope_id, rev = items.rev + 1, updated_at = now()
       returning id, kind, line, body, scope_id, rev`,
      [org, it.id, it.kind, it.line, JSON.stringify(it.body), scope || null],
    );
    const out = (r: IRow) => JSON.stringify({ id: r.id, kind: r.kind, line: r.line, body: r.body, scope: r.scope_id, rev: r.rev });
    await s.query("insert into item_changes(org_id, item_id, before, after, why, by) values ($1, $2, $3, $4, $5, $6)", [org, it.id, before ? out(before) : null, out(row!), why, by]);
  }
  /** 받은 제안의 바꿈을 적용한다(한 번만: 받음 사건을 처음 쓴 쪽만 부른다). 지우지 않는다: 버리기는 상태 retired */
  async function apply(s: Sql, org: string, p: PRow): Promise<void> {
    const why = `제안 ${p.id}`, pay = p.payload;
    const draft = pay.item as ItemDraft | undefined;
    const setState = async (id: string, state: string, scope?: string) => {
      const b = await item(s, org, id);
      if (!b) throw new Error(`적용할 항목이 없어요: ${id}`);
      await writeItem(s, org, { id, kind: b.kind, line: b.line, body: state ? { ...b.body, state } : b.body }, scope ?? b.scope_id ?? ORG_SCOPE, why, p.by);
    };
    if (p.action === "add" || p.action === "edit" || p.action === "merge") {
      await writeItem(s, org, { id: draft!.id, kind: draft!.kind, line: draft!.line ?? "", body: draft!.body ?? {} }, p.scope, why, p.by);
      if (p.action === "merge") for (const f of pay.from as string[]) if (f !== draft!.id) await setState(f, "retired");
    } else if (p.action === "retire") await setState(pay.id as string, "retired");
    else if (p.action === "enable") await setState(pay.id as string, "on");
    else if (p.action === "promote") await setState(pay.id as string, "", pay.to as string);
    else if (p.action === "policy") {
      const before = await linesAt(s, org, p.scope);
      await s.query("delete from policy_lines where org_id = $1 and scope = $2", [org, p.scope]);
      for (const l of pay.lines as Line[]) await s.query("insert into policy_lines(org_id, scope, id, match, steps) values ($1, $2, $3, $4, $5)", [org, p.scope, l.id, JSON.stringify(l.match), JSON.stringify(l.steps)]);
      await s.query("insert into item_changes(org_id, item_id, before, after, why, by) values ($1, $2, $3, $4, $5, $6)", [org, `policy:${p.scope || "org"}`, JSON.stringify({ lines: before }), JSON.stringify({ lines: pay.lines }), why, p.by]);
    }
  }
  /**
   * 적용 때의 번호 책 경계(접수 뒤 기다리는 동안 행·범위가 바뀌었을 수 있어 적용 직전에 다시 본다): 건드리는 행이 지금 속한 책, 쓸 범위, 올릴 곳이 모두 책 밖이면 받는다.
   * 책에 닿으면 수명 쓸기가 그 책에 낸 버리기(lifecycleRetire: 낸 쪽·꼬리표·출처)만, 그것도 접수 때 정한 범위(그 책)와 지금 행의 책이 같을 때만 받는다.
   * 저장된 제안을 적용할 때 보므로 예전에 받아 둔 바깥 제안도 여기서 닫힌다. 부르는 쪽(settle)은 항목 쓰기 잠금 안이라 본 행이 곧 쓸 행이다. 막히면 까닭
   * @intent principle:code.same-check@1 principle:data.no-loss@2
   */
  async function crossing(s: Sql, org: string, p: PRow): Promise<string | null> {
    const draft = p.payload.item as ItemDraft | undefined;
    const now = await Promise.all(proposalIds(p.payload).map(async (id) => numberBookOf(id, (await item(s, org, id))?.scope_id)));
    const into = p.action === "promote" ? numberBookOf("", p.payload.to as string) : numberBookOf(draft?.id ?? "", p.scope);
    if (now.every((b) => b === null) && into === null) return null;
    if (into !== null && lifecycleRetire(p, into) && now.every((b) => b === into)) return null;
    return `번호 책(대화 기억) 경계를 넘는 제안이라 적용하지 않고 닫아요: ${p.id}`;
  }
  /**
   * 판정을 따라 쓰기: 차례가 오면 "승인 바람"(wanted) 사건, 기한이 지나 알리기만이면 overdue, 받음이면 적용과 accepted, 끝나면 그 사건, 다음 기한.
   * 사건은 (제안, 종류, 단계)마다 한 번이라 여러 번 불러도 같다
   */
  async function settle(s: Sql, org: string, p: PRow, live: string[] | null): Promise<TurnOut> {
    const vs = await s.query<VRow>("select stage, who, decision, why, on_behalf, need, at from proposal_votes where org_id = $1 and proposal_id = $2 order by seq", [org, p.id]);
    const t = turnOf(date(p.created_at), p.line!.steps, votesOf(vs), await now(s));
    const c = await chainOf(s, org, p.scope);
    const people = await peopleOf(s, org, c?.chain ?? [ORG_SCOPE], c?.owner ?? null, live);
    let out = turnOutOf(t, people, p.by, vs);
    if (out.state === "waiting") {
      await event(s, org, "wanted", p.id, out.stage, { to: out.waitingOn, approvers: out.approvers, need: out.need });
      if (out.overdue) await event(s, org, "overdue", p.id, out.stage, { to: out.waitingOn });
    } else if (out.state === "accepted") {
      // 받았어도 적용 때 경계를 넘으면 적용하지 않고 닫는다(닫힘은 끝 사건이라 제안함에서 빠지고, 보기는 이 사건을 따른다)
      const why = await crossing(s, org, p);
      if (why === null) { if (await event(s, org, "accepted", p.id, -1)) await apply(s, org, p); }
      else { await event(s, org, "closed", p.id, -1, { reason: why }); out = { state: "closed", stage: out.stage, at: out.at }; }
    }
    else await event(s, org, out.state, p.id, -1);
    await s.query("delete from proposal_due where org_id = $1 and proposal_id = $2", [org, p.id]);
    if (out.state === "waiting" && out.due && !out.overdue) await s.query("insert into proposal_due(org_id, proposal_id, due_at) values ($1, $2, $3)", [org, p.id, out.due]);
    return out;
  }
  const lock = (s: Sql, org: string, id: string) => s.query("select pg_advisory_xact_lock(hashtext($1))", [`neuron-proposal:${org}:${id}`]);
  const proposalRow = async (s: Sql, org: string, id: string) => (await s.query<PRow>(`select ${PROPOSAL_COLS} from proposals where org_id = $1 and id = $2`, [org, id]))[0];

  async function tickOrg(org: string, live: string[] | null): Promise<number> {
    return asOrg(org, async (s) => {
      await lockItemWrites(s, org);
      const open = await s.query<PRow>(`select ${PROPOSAL_COLS} from proposals p where org_id = $1 and blocked is null and not exists (select 1 from events e where e.org_id = p.org_id and e.proposal_id = p.id and e.kind = any($2::text[]))`, [org, TERMINAL]);
      const [{ n: before }] = await s.query<{ n: number }>("select count(*)::int as n from events where org_id = $1", [org]) as [{ n: number }];
      for (const p of open) { await lock(s, org, p.id); await settle(s, org, p, live); }
      const [{ n: after }] = await s.query<{ n: number }>("select count(*)::int as n from events where org_id = $1", [org]) as [{ n: number }];
      return after - before;
    });
  }

  /** 판정 전 주인 읽기: 막히면 그 까닭 */
  const liveOf = async (c: Caller): Promise<{ ok: true; live: string[] | null } | Blocked> => {
    const o = await ownersFor(c);
    return o.ok ? { ok: true, live: o.owners } : blocked(o.reason);
  };

  return {
    /** 기본 정책 묶음을 넣는다(조직을 만들 때) */
    installDefaults: (org: string) => asOrg(org, (s) => ensureDefaults(s, org)),
    /** 구성원과 그 역할(서비스 열쇠만: 가입·초대가 생기기 전까지의 길). 역할은 이 계정의 것을 통째로 바꾼다 */
    async putMember(c: Caller, who: string, kind: MemberKind, roles: readonly { scope: string; role: Role }[]): Promise<{ ok: true } | Blocked> {
      if (!service(c)) return blocked("구성원은 조직의 서비스 열쇠로만 바꿔요");
      if (!WHO.test(who)) throw new Error(`계정 모양이 아니에요: ${who}`);
      for (const r of roles) if (!(ROLES as readonly string[]).includes(r.role) || (r.scope !== ORG_SCOPE && !ID.test(r.scope))) throw new Error(`역할 모양이 아니에요: ${r.scope}/${r.role}`);
      return asOrg(c.org, async (s) => {
        await s.query("insert into members(org_id, who, kind) values ($1, $2, $3) on conflict (org_id, who) do update set kind = excluded.kind", [c.org, who, kind]);
        await s.query("delete from roles where org_id = $1 and who = $2", [c.org, who]);
        for (const r of roles) await s.query("insert into roles(org_id, scope, who, role) values ($1, $2, $3, $4)", [c.org, r.scope, who, r.role]);
        return { ok: true } as const;
      });
    },
    /** 범위 하나(위 범위·주인). 서비스 열쇠만 */
    async putScope(c: Caller, id: string, parent: string | null, owner: string | null): Promise<{ ok: true } | Blocked> {
      if (!service(c)) return blocked("범위는 조직의 서비스 열쇠로만 바꿔요");
      if (!ID.test(id) || (parent !== null && !ID.test(parent)) || (owner !== null && !WHO.test(owner))) throw new Error(`범위 모양이 아니에요: ${id}`);
      return asOrg(c.org, async (s) => {
        if (parent !== null && !(await s.query("select 1 from scopes where org_id = $1 and id = $2", [c.org, parent])).length) return blocked(`위 범위가 없어요: ${parent}`);
        await s.query("insert into scopes(org_id, id, parent_id, owner) values ($1, $2, $3, $4) on conflict (org_id, id) do update set parent_id = excluded.parent_id, owner = excluded.owner", [c.org, id, parent, owner]);
        if (await chainOf(s, c.org, id).catch(() => undefined) === undefined) throw new Error(`범위가 돌아요: ${id}`);
        return { ok: true } as const;
      });
    },
    /**
     * 제안: 바뀌는 범위를 정하고(올리기는 받는 넓은 범위), 그 범위의 정책에서 줄 하나를 골라 그 줄을 제안에 그대로 적는다.
     * 맞는 줄이 없으면 조용히 통과시키지 않고 막고(제안은 막힌 까닭과 함께 남고 범위 주인에게 사건), 단계 0개면 바로 받아 적용한다
     */
    async propose(c: Caller, input: ProposalIn, maker: ServerMaker | null = null): Promise<Proposed> {
      const v = proposalIn(input);
      if (typeof v === "string") throw new Error(v);
      if (!c.who) return blocked("제안은 계정이 있는 열쇠로 내요(서비스 열쇠는 계정이 없어요)");
      // 훅 승인 기록은 그 자체가 승인이라 제안의 받음으로 쓰지 않는다: 쓴 이 판정(contracts/hook-approval)을 지나는 PUT 한 길로만 쓴다
      if (v.item?.kind === HOOK_APPROVAL_KIND) return blocked(`${HOOK_APPROVAL_KIND}은 제안으로 내지 않고 PUT /v1/items로 써요(서버가 쓴 이를 확인해요)`);
      const who = c.who;
      const l = await liveOf(c);
      if (!l.ok) return l;
      return asOrg(c.org, async (s) => {
        // 접수 판정(있나·범위)과 바로 받아 적용하는 쓰기가 같은 행을 보게: 항목 쓰기 잠금이 먼저, 제안 잠금은 뒤
        await lockItemWrites(s, c.org);
        await ensureDefaults(s, c.org);
        let scope: string, kind: string;
        const payload: Record<string, unknown> = {};
        if (v.action === "add" || v.action === "merge") {
          scope = v.scope ?? c.scope ?? ORG_SCOPE; kind = v.item!.kind; payload.item = v.item;
          if (v.action === "add" && (await item(s, c.org, v.item!.id))) return blocked(`이미 있는 항목이에요(고치기로): ${v.item!.id}`);
          if (v.action === "merge") { for (const f of v.from!) if (!(await item(s, c.org, f))) return blocked(); payload.from = v.from; }
        } else if (v.action === "policy") {
          scope = v.scope ?? ORG_SCOPE; kind = "policy"; payload.lines = v.lines;
        } else {
          const target = v.item?.id ?? v.id!;
          const b = await item(s, c.org, target);
          if (!b) return blocked();
          scope = b.scope_id ?? ORG_SCOPE; kind = v.action === "edit" ? v.item!.kind : b.kind;
          if (v.action === "edit") payload.item = v.item; else payload.id = target;
          if (v.action === "promote") {
            const from = await chainOf(s, c.org, scope);
            if (!from || !from.chain.slice(1).includes(v.to!)) return blocked(`올리기는 지금 범위(${scope || "조직"})의 위 범위로만 가요: ${v.to || "조직"}`);
            scope = v.to!; payload.to = scope;
          }
        }
        const ch = await chainOf(s, c.org, scope);
        const id = `p-${randomBytes(6).toString("hex")}`;
        const tags = v.tags ?? [];
        const base = [c.org, id, scope, v.action, kind, JSON.stringify(tags), JSON.stringify(payload), JSON.stringify(v.origin), who, maker] as const;
        const insert = (policyScope: string | null, line: Line | null, why: string | null) =>
          s.query<PRow>(`insert into proposals(org_id, id, scope, action, kind, tags, payload, origin, by, maker, policy_scope, line, blocked) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning ${PROPOSAL_COLS}`, [...base, policyScope, line ? JSON.stringify(line) : null, why]);
        if (!ch) return blocked(`범위가 없어요: ${scope}`);
        const people = await peopleOf(s, c.org, ch.chain, ch.owner, l.live);
        const chain: ChainLink[] = [];
        for (const sc of ch.chain) chain.push({ scope: sc, lines: await linesAt(s, c.org, sc) });
        const chosen = chooseLine(chain, { scope, action: v.action, kind, tags, byScopeOwner: people.scopeOwners.includes(who) });
        if (!chosen.ok) {
          await insert(null, null, chosen.reason);
          await event(s, c.org, "no-policy", id, -1, { to: people.scopeOwners, reason: chosen.reason });
          return { ...blocked(chosen.reason), id };
        }
        const [row] = await insert(chosen.scope, chosen.line, null);
        return { ok: true, id, turn: await settle(s, c.org, row!, l.live) } as const;
      });
    },
    /**
     * 표 하나: 지금 단계의 승인자만(제안한 쪽은 세지 않음, 혼자 정함은 예외), 조직 주인은 onBehalf로 어느 단계든 대신 정한다(기록에 남음).
     * 받음이 되면 같은 트랜잭션에서 적용한다
     */
    async vote(c: Caller, id: string, v: { decision: "approve" | "reject"; why?: string; onBehalf?: boolean }): Promise<Voted> {
      if (v.decision !== "approve" && v.decision !== "reject") throw new Error("decision은 approve나 reject예요");
      if (!c.who) return blocked("표는 계정이 있는 열쇠로 내요");
      const who = c.who;
      const l = await liveOf(c);
      if (!l.ok) return l;
      return asOrg(c.org, async (s) => {
        // 받음이 되면 이 트랜잭션에서 적용한다: 적용 판정(crossing)이 본 행이 곧 쓰는 행이게 항목 쓰기 잠금을 먼저 잡는다
        await lockItemWrites(s, c.org);
        await lock(s, c.org, id);
        const p = await proposalRow(s, c.org, id);
        if (!p) return blocked();
        if (p.blocked) return blocked(`막힌 제안이에요: ${p.blocked}`);
        const vs = await s.query<VRow>("select stage, who, decision, why, on_behalf, need, at from proposal_votes where org_id = $1 and proposal_id = $2 order by seq", [c.org, id]);
        const t = turnOf(date(p.created_at), p.line!.steps, votesOf(vs), await now(s));
        const ch = await chainOf(s, c.org, p.scope);
        const people = await peopleOf(s, c.org, ch?.chain ?? [ORG_SCOPE], ch?.owner ?? null, l.live);
        const r = rightOf(t, p, people, who, vs);
        if (v.onBehalf && !r.onBehalf) return blocked(r.why && r.why !== NOT_APPROVER ? r.why : "대신 정하기는 조직 주인(사람)만 해요");
        if (!v.onBehalf && !r.vote) return blocked(r.why ?? NOT_APPROVER);
        if (t.state !== "waiting") throw new Error("기다리는 제안만 표를 받아요");
        const step = p.line!.steps[t.stage]!;
        // 혼자 정함은 그 한 표로 단계를 지나고(need 1), 사건 기록에 solo로 남는다
        const need = r.solo && !v.onBehalf ? 1 : needOf(step, people, p.by);
        await s.query("insert into proposal_votes(org_id, proposal_id, stage, who, decision, why, on_behalf, need) values ($1, $2, $3, $4, $5, $6, $7, $8)",
          [c.org, id, t.stage, who, v.decision, v.why ?? null, !!v.onBehalf, Number.isFinite(need) ? need : null]);
        if (r.solo && !v.onBehalf) await event(s, c.org, "solo", id, t.stage, { who, decision: v.decision });
        return { ok: true, turn: await settle(s, c.org, p, l.live) } as const;
      });
    },
    /** 제안 하나와 지금 차례(읽기는 쓰지 않는다: 사건은 표·쓸기가 쓴다) */
    async proposal(c: Caller, id: string): Promise<ProposalGot> {
      const l = await liveOf(c);
      if (!l.ok) return l;
      return asOrg(c.org, async (s) => {
        const p = await proposalRow(s, c.org, id);
        if (!p) return blocked();
        const vs = await s.query<VRow>("select stage, who, decision, why, on_behalf, need, at from proposal_votes where org_id = $1 and proposal_id = $2 order by seq", [c.org, id]);
        const votes = vs.map((x): VoteOut => ({ stage: x.stage, who: x.who, decision: x.decision, why: x.why, onBehalf: x.on_behalf, at: iso(date(x.at)) }));
        if (p.blocked) return { ok: true, proposal: proposalOut(p), turn: { state: "blocked", reason: p.blocked }, votes, you: { vote: false, onBehalf: false, why: `막힌 제안이에요: ${p.blocked}` } } as const;
        const ch = await chainOf(s, c.org, p.scope);
        const people = await peopleOf(s, c.org, ch?.chain ?? [ORG_SCOPE], ch?.owner ?? null, l.live);
        const t = turnOf(date(p.created_at), p.line!.steps, votesOf(vs), await now(s));
        let turn = turnOutOf(t, people, p.by, vs);
        // 받음이어도 적용 때 경계로 닫았으면(settle의 crossing) 닫힘이 사실이다
        if (turn.state === "accepted") {
          const [shut] = await s.query<{ at: Date | string }>("select at from events where org_id = $1 and proposal_id = $2 and kind = 'closed'", [c.org, id]);
          if (shut) turn = { state: "closed", stage: turn.stage, at: iso(date(shut.at)) };
        }
        return { ok: true, proposal: proposalOut(p), turn, votes, you: rightOf(t, p, people, c.who, vs) } as const;
      });
    },
    /** 제안함: 아직 기다리는 제안과 지금 누구 차례인가, 부르는 계정이 낼 수 있는 것(you). mine이면 부르는 계정이 지금 표를 낼 수 있는 것만 */
    async proposals(c: Caller, mine = false): Promise<{ proposal: ProposalOut; turn: TurnOut; you: Right }[]> {
      const l = await liveOf(c);
      if (!l.ok) throw new Refused(l.reason!);
      return asOrg(c.org, async (s) => {
        const rows = await s.query<PRow>(`select ${PROPOSAL_COLS} from proposals p where org_id = $1 and blocked is null and not exists (select 1 from events e where e.org_id = p.org_id and e.proposal_id = p.id and e.kind = any($2::text[])) order by created_at, id`, [c.org, TERMINAL]);
        const at = await now(s);
        const out: { proposal: ProposalOut; turn: TurnOut; you: Right }[] = [];
        for (const p of rows) {
          const vs = await s.query<VRow>("select stage, who, decision, why, on_behalf, need, at from proposal_votes where org_id = $1 and proposal_id = $2 order by seq", [c.org, p.id]);
          const ch = await chainOf(s, c.org, p.scope);
          const people = await peopleOf(s, c.org, ch?.chain ?? [ORG_SCOPE], ch?.owner ?? null, l.live);
          const t = turnOf(date(p.created_at), p.line!.steps, votesOf(vs), at);
          const turn = turnOutOf(t, people, p.by, vs), you = rightOf(t, p, people, c.who, vs);
          if (turn.state !== "waiting" || (mine && !you.vote)) continue;
          out.push({ proposal: proposalOut(p), turn, you });
        }
        return out;
      });
    },
    /** 이 범위의 바꿈에 쓰이는 정책(줄이 붙은 가장 가까운 범위와 그 줄) */
    async policy(c: Caller, scope: string = ORG_SCOPE): Promise<{ ok: true; scope: string | null; lines: Line[] } | Blocked> {
      return asOrg(c.org, async (s) => {
        await ensureDefaults(s, c.org);
        const ch = await chainOf(s, c.org, scope);
        if (!ch) return blocked(`범위가 없어요: ${scope}`);
        for (const sc of ch.chain) { const lines = await linesAt(s, c.org, sc); if (lines.length) return { ok: true, scope: sc, lines } as const; }
        return { ok: true, scope: null, lines: [] } as const;
      });
    },
    /** 사건(이 조직, after 뒤의 것). 사람·에이전트에게 닿게 하는 쪽이 읽는다 */
    async events(c: Caller, after = 0, proposal?: string): Promise<EventOut[]> {
      const rows = await asOrg(c.org, (s) => s.query<{ seq: string | number; kind: string; proposal_id: string; stage: number; data: Record<string, unknown>; at: Date | string }>(
        "select seq, kind, proposal_id, stage, data, at from events where org_id = $1 and seq > $2 and ($3::text is null or proposal_id = $3) order by seq", [c.org, after, proposal ?? null]));
      return rows.map((r) => ({ seq: Number(r.seq), kind: r.kind, proposal: r.proposal_id, stage: r.stage < 0 ? null : r.stage, data: r.data, at: iso(date(r.at)) }));
    },
    /** 이 조직의 열린 제안을 지금 시각으로 다시 판정해 사건·다음 기한을 쓴다. 새로 쓴 사건 수 */
    async tick(c: Caller): Promise<number> {
      const l = await liveOf(c);
      if (!l.ok) throw new Refused(l.reason!);
      return tickOrg(c.org, l.live);
    },
    /**
     * 기한 쓸기(서버가 주기로 부른다): 기한이 지난 제안이 있는 조직만 골라 tick. 시각이 와야 일어나는 일이라 시각으로 깨운다(설계: 기한)
     * @intent principle:meta.trigger-over-timer@1
     */
    async sweep(): Promise<number> {
      const orgs = await sql.tx((s) => s.query<{ org_id: string }>("select distinct org_id from proposal_due where due_at <= clock_timestamp()"));
      let n = 0;
      // 표 없는 쓸기는 Emer에 이은 조직의 차례를 정하지 못한다: 미루고(표가 실린 부르기·표가 정한다) 잇지 않은 조직만 쓴다
      // @until 2027-02-15 서비스 읽기 길(readers)로 쓸기도 주인을 읽게 되면 이 미룸을 걷는다
      for (const o of orgs) if (!(await linked(o.org_id))) n += await tickOrg(o.org_id, null);
      return n;
    },
  };
}
