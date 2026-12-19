/**
 * Emer 조직 사본의 DB 쪽(조직 정본 걸음 4): 확인표 orgs 줄로 사본 맞추기, 판정 때 주인 읽기, 조직 잇기.
 * 판단(모양·주인·맞추기 계획)은 emer-org.ts(순수)가 하고, 여기는 사실을 읽어 주고 계획을 쓴다
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2 principle:code.ports-adapters@1 principle:code.one-implementation@1
 */
import { copyPlan, type CopyMember, type CopyPlan, EMER_ORG_ID, type EmerOrg, type OrgClaim, type OrgReader, ownersOf } from "./emer-org";
import { ORG_SCOPE, type MemberKind, type Role } from "./policy";
import type { Sql } from "./ports";
import type { Caller } from "./shapes";
import { orgRole } from "./me";

/** 판정 때 읽은 주인: owners가 null이면 Emer에 잇지 않은 조직(사본 표로 판정) */
export type LiveOwners = { ok: true; owners: string[] | null } | { ok: false; reason: string };
type AsOrg = <T>(org: string, fn: (s: Sql) => Promise<T>) => Promise<T>;
type Link = { emer: string; rev: number | null; gone: boolean };

/** 판정을 막는 까닭(밖에 내는 글) */
export const NOT_NOW = "지금 정할 수 없어요";
export const GONE = "Emer에서 지운 조직이에요: 데이터는 그대로 있고 내보내기는 서비스 열쇠로 해요";

/** 사본을 맞춘 뒤(커밋 뒤) 무엇이 바뀌었나: 새 번호가 첫 부르기에 구성원이 된 것을 운영 로그로 보게 */
export type Copied = { org: string; emer: string; rev: number; added: { who: string; number: string; kind: MemberKind }[]; changed: string[]; dropped: string[] };

export function emerCopy(sql: Sql, asOrg: AsOrg, reader?: OrgReader, onCopied?: (c: Copied) => void) {
  const tell = (org: string, emer: string, rev: number, plan: CopyPlan | undefined) => {
    if (!onCopied || !plan || (!plan.add.length && !plan.change.length && !plan.drop.length)) return;
    onCopied({ org, emer, rev, added: plan.add.map((a) => ({ who: a.who, number: a.number, kind: a.kind })), changed: plan.change.map((c) => c.who), dropped: plan.drop.map((d) => d.who) });
  };
  const linkIn = async (s: Sql, org: string): Promise<Link | null> => {
    const [r] = await s.query<{ emer_org: string | null; emer_rev: string | number | null; emer_gone_at: unknown }>("select emer_org, emer_rev, emer_gone_at from orgs where id = $1", [org]);
    return r?.emer_org ? { emer: r.emer_org, rev: r.emer_rev === null ? null : Number(r.emer_rev), gone: !!r.emer_gone_at } : null;
  };
  const linkOf = (org: string) => asOrg(org, (s) => linkIn(s, org));
  const markGone = (org: string) => asOrg(org, (s) => s.query("update orgs set emer_gone_at = coalesce(emer_gone_at, clock_timestamp()) where id = $1", [org]));

  /** 구성원 하나의 조직 줄을 걷는다: 번호 줄·역할·열쇠. 구성원 행과 그가 남긴 기록(제안·표·바뀐 기록)은 둔다 */
  async function dropWho(s: Sql, org: string, who: string): Promise<void> {
    await s.query("delete from member_numbers where org_id = $1 and who = $2", [org, who]);
    await s.query("delete from roles where org_id = $1 and who = $2", [org, who]);
    await s.query("update keys set revoked_at = clock_timestamp() where org_id = $1 and who = $2 and revoked_at is null", [org, who]);
  }
  const dropNumber = (org: string, number: string) => asOrg(org, async (s) => {
    const [r] = await s.query<{ who: string }>("select who from member_numbers where org_id = $1 and number = $2", [org, number]);
    if (r) await dropWho(s, org, r.who);
  });

  /** 사본 구성원(번호·역할 포함)을 읽는다 */
  async function copyIn(s: Sql, org: string): Promise<CopyMember[]> {
    const ms = await s.query<{ who: string; kind: MemberKind; number: string | null }>(
      "select m.who, m.kind, n.number from members m left join member_numbers n on n.org_id = m.org_id and n.who = m.who where m.org_id = $1", [org]);
    const rs = await s.query<{ who: string; scope: string; role: Role }>("select who, scope, role from roles where org_id = $1", [org]);
    return ms.map((m) => ({ who: m.who, kind: m.kind, number: m.number ?? null, role: orgRole(rs.filter((r) => r.who === m.who)) }));
  }
  /** 맞추기 계획을 쓰고 판을 적는다(잠금·판 비교는 부르는 쪽) */
  async function writePlan(s: Sql, org: string, plan: CopyPlan, rev: number): Promise<void> {
    const putRole = (who: string, role: Role) => s.query("insert into roles(org_id, scope, who, role) values ($1, $2, $3, $4) on conflict (org_id, scope, who) do update set role = excluded.role", [org, ORG_SCOPE, who, role]);
    for (const a of plan.add) {
      await s.query("insert into members(org_id, who, kind) values ($1, $2, $3) on conflict (org_id, who) do update set kind = excluded.kind", [org, a.who, a.kind]);
      await s.query("insert into member_numbers(org_id, number, who) values ($1, $2, $3) on conflict do nothing", [org, a.number, a.who]);
      await putRole(a.who, a.role);
    }
    for (const c of plan.change) { await s.query("update members set kind = $3 where org_id = $1 and who = $2", [org, c.who, c.kind]); await putRole(c.who, c.role); }
    for (const d of plan.drop) await dropWho(s, org, d.who);
    await s.query("update orgs set emer_rev = $2 where id = $1", [org, rev]);
  }
  const lock = (s: Sql, org: string) => s.query("select pg_advisory_xact_lock(hashtext($1))", [`neuron.emer:${org}`]);

  /** 사본을 읽은 Emer 조직에 맞춘다. 사본 판보다 새 판일 때만(동시에 둘이 맞춰도 한 번, 옛 판으로 되돌리지 않는다) */
  const apply = async (org: string, e: EmerOrg) => tell(org, e.id, e.members_rev, await asOrg(org, async (s) => {
    await lock(s, org);
    const link = await linkIn(s, org);
    if (!link || link.emer !== e.id || (link.rev !== null && link.rev >= e.members_rev)) return undefined;
    const plan = copyPlan(await copyIn(s, org), e);
    await writePlan(s, org, plan, e.members_rev);
    return plan;
  }));

  /** 읽고 맞추기. 읽은 조직, 아니면 막는 까닭 */
  async function readApply(org: string, emer: string, token: string, number?: string): Promise<{ ok: true; org: EmerOrg } | { ok: false; reason: string }> {
    if (!reader) return { ok: false, reason: `${NOT_NOW}: 이 서버는 Emer 조직을 읽지 않아요` };
    const r = await reader(emer, token);
    if (r.ok) { await apply(org, r.org); return r; }
    // 구성원 표로 읽은 404는 그 번호가 구성원이 아니라는 뜻이다(지움 아님): 그 구성원 줄만 걷는다
    if (r.reason === "no_org") { if (number) await dropNumber(org, number); return { ok: false, reason: "이 번호는 Emer에서 이 조직의 구성원이 아니에요" }; }
    if (r.reason === "deleted") { await markGone(org); return { ok: false, reason: GONE }; }
    return { ok: false, reason: `${NOT_NOW}: Emer 조직을 못 읽었어요(${r.why})` };
  }

  return {
    /**
     * 확인표 orgs 줄로 이 번호의 사본을 맞춘다(확인표가 올 때마다). claims가 undefined면 모름이라 아무것도 하지 않는다.
     * 이은 조직이 줄에 없으면 이 번호의 구성원 줄을 걷고, 판이 다르면 다시 읽는다. 읽기 실패는 여기서 막지 않는다(판정이 그때 읽고 막는다)
     */
    async syncClaims(number: string, claims: readonly OrgClaim[] | undefined, token: string): Promise<void> {
      if (claims === undefined) return;
      const rows = await sql.tx(async (s) => {
        await s.query("select set_config('neuron.number', $1, true)", [number]);
        return s.query<{ org_id: string }>("select org_id from member_numbers where number = $1", [number]);
      });
      const done = new Set<string>();
      for (const { org_id } of rows) {
        const link = await linkOf(org_id);
        if (!link || link.gone) continue;
        done.add(link.emer);
        const c = claims.find((x) => x.id === link.emer);
        if (!c) await dropNumber(org_id, number);
        else if (link.rev !== c.members_rev) await readApply(org_id, link.emer, token, number);
      }
      // 사본에 아직 이 번호가 없는 이은 조직(Emer에서 새로 든 구성원)
      for (const c of claims) {
        if (done.has(c.id)) continue;
        const [r] = await sql.tx((s) => s.query<{ org: string | null }>("select neuron_org_of_emer($1) as org", [c.id]));
        if (!r?.org) continue;
        const link = await linkOf(r.org);
        if (link && !link.gone && link.rev !== c.members_rev) await readApply(r.org, c.id, token, number);
      }
    },
    /** Emer에서 지운 조직인가(들어오기를 막는다) */
    gone: async (org: string) => !!(await linkOf(org))?.gone,
    /**
     * 판정 때의 주인(계정 이름): 이은 조직은 이 요청의 확인표로 GET /org/{id}를 읽고(판이 다르면 사본도 맞춘다), 대리 주인을 포함한 주인을 낸다.
     * 읽을 표가 없거나 읽기가 실패하면 막는다(사본으로 돌아가지 않는다)
     * @until 2027-02-15 서비스 읽기 길(readers)이 서면 어댑터를 바꿔 표 없는 판정(웹 세션·쓸기·서비스 열쇠)도 읽고, 이 막힘을 걷는다
     */
    async ownersFor(c: Caller): Promise<LiveOwners> {
      const link = await linkOf(c.org);
      if (!link) return { ok: true, owners: null };
      if (link.gone) return { ok: false, reason: GONE };
      if (!c.assertion) return { ok: false, reason: `${NOT_NOW}: 이 조직의 주인은 Emer에서 그때 읽어요. 전화망 확인표로 불러 주세요` };
      const number = c.who ? (await asOrg(c.org, (s) => s.query<{ number: string }>("select number from member_numbers where org_id = $1 and who = $2", [c.org, c.who])))[0]?.number : undefined;
      const r = await readApply(c.org, link.emer, c.assertion, number);
      if (!r.ok) return r;
      const nums = ownersOf(r.org);
      const whos = await asOrg(c.org, (s) => s.query<{ who: string }>("select who from member_numbers where org_id = $1 and number = any($2::text[]) order by who", [c.org, nums]));
      return { ok: true, owners: whos.map((w) => w.who) };
    },
    /** 이 조직이 Emer에 이어졌나(표 없는 쓸기가 미룰 조직을 가른다) */
    linked: async (org: string) => (await linkOf(org)) !== null,
    /** 구성원 하나의 조직 줄(번호·역할·열쇠)을 걷는다. 구성원이 아니면 false */
    dropMember: (org: string, who: string) => asOrg(org, async (s) => {
      if (!(await s.query("select 1 from members where org_id = $1 and who = $2", [org, who])).length) return false;
      await dropWho(s, org, who);
      return true;
    }),
    /**
     * 사람 로그인의 userinfo orgs 줄을 사본과 맞댄다(로그에 남겨 두 읽기 길이 같은 판을 싣는지 본다). 이은 조직만 낸다.
     * rev는 사본이 마지막으로 GET /org/{id}에서 읽은 members_rev(아직 안 읽었으면 null)
     */
    async compareClaims(claims: readonly OrgClaim[]): Promise<{ emer: string; org: string; claim: number; copy: number | null; same: boolean }[]> {
      const out: { emer: string; org: string; claim: number; copy: number | null; same: boolean }[] = [];
      for (const c of claims) {
        const [r] = await sql.tx((s) => s.query<{ org: string | null }>("select neuron_org_of_emer($1) as org", [c.id]));
        if (!r?.org) continue;
        const link = await linkOf(r.org);
        if (!link || link.gone) continue;
        out.push({ emer: c.id, org: r.org, claim: c.members_rev, copy: link.rev, same: link.rev === c.members_rev });
      }
      return out;
    },
    /**
     * 조직을 Emer 조직에 잇는다(서비스 열쇠만). 잇기 전에 assertion(그 Emer 조직 구성원의 전화망 확인표)으로 조직을 읽어 사본과 맞대고,
     * 번호 있는 지금 구성원 가운데 Emer 조직에 없는 이가 있으면 그 목록을 내고 잇지 않는다(이으면 그 줄·역할·열쇠가 걷히기 때문이다).
     * 모두 있으면 이으면서 같은 잠금 안에서 사본을 맞춘다
     */
    async link(c: Caller, emer: string, assertion?: string): Promise<{ ok: true } | { ok: false; blocked: true; reason: string; missing?: { who: string; number: string }[] }> {
      if (c.who !== undefined || c.scope !== undefined) return { ok: false, blocked: true, reason: "Emer 조직 잇기는 조직의 서비스 열쇠로만 해요" };
      if (!EMER_ORG_ID.test(emer)) return { ok: false, blocked: true, reason: `Emer 조직 id 모양이 아니에요: ${emer}` };
      const [taken] = await sql.tx((s) => s.query<{ org: string | null }>("select neuron_org_of_emer($1) as org", [emer]));
      if (taken?.org && taken.org !== c.org) return { ok: false, blocked: true, reason: "그 Emer 조직은 다른 neuron 조직에 이어져 있어요" };
      if (!assertion) return { ok: false, blocked: true, reason: "잇기 전에 Emer 조직을 읽어 지금 구성원과 맞대요: assertion에 그 조직 구성원의 전화망 확인표를 실어요" };
      if (!reader) return { ok: false, blocked: true, reason: `${NOT_NOW}: 이 서버는 Emer 조직을 읽지 않아요` };
      const r = await reader(emer, assertion);
      if (!r.ok) return { ok: false, blocked: true, reason: `${NOT_NOW}: Emer 조직을 못 읽었어요(${r.reason === "failed" ? r.why : r.reason})` };
      const done = await asOrg(c.org, async (s) => {
        await lock(s, c.org);
        const copy = await copyIn(s, c.org);
        const plan = copyPlan(copy, r.org);
        if (plan.drop.length) {
          const missing = plan.drop.map((d) => ({ who: d.who, number: copy.find((m) => m.who === d.who)!.number! }));
          return { ok: false as const, blocked: true as const, missing,
            reason: `Emer 조직에 없는 지금 구성원이 ${missing.length}이에요: 이으면 그 줄·역할·열쇠가 걷혀서 잇지 않았어요. Emer 조직에 들이거나 neuron에서 먼저 빼고 다시 이어요` };
        }
        await s.query("update orgs set emer_org = $2, emer_rev = null, emer_gone_at = null where id = $1", [c.org, emer]);
        await writePlan(s, c.org, plan, r.org.members_rev);
        return { ok: true as const, plan };
      });
      if (!done.ok) return done;
      tell(c.org, emer, r.org.members_rev, done.plan);
      return { ok: true as const };
    },
  };
}
export type EmerCopy = ReturnType<typeof emerCopy>;
