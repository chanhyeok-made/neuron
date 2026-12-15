/**
 * 조직 정본 걸음 4: 조직(구성원·역할)의 정본은 Emer 계정 층(전화망 /org, agent-mailbox docs/contracts/org.md)이고 neuron은 사본을 둔다.
 * - 사본 맞추기: 확인표의 orgs 줄([{id, role, members_rev}])로 맞춘다. 줄에 없는 조직은 그 구성원 줄을 걷고, 칸이 없으면 모름이라 두고,
 *   판이 다르면 GET /org/{id}로 다시 읽는다. 404 no_org면 데이터는 지우지 않고 "Emer에서 지움"으로 둔다(principle:data.no-loss).
 * - 주인 판정(승인자 고르기·혼자 정함·차례 계산·조직 지우기)은 판정 때 읽은 GET /org/{id}의 주인(대리 주인 포함)으로 한다.
 *   읽기가 실패하거나 읽을 표가 없으면 판정을 막는다: 사본으로 돌아가지 않는다(principle:data.fail-loudly).
 * 이 파일의 위는 순수(모양 확인·주인·맞추기 계획), 아래는 읽기 포트와 그 어댑터(fetch)다
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1 principle:data.no-loss@2 principle:code.pure-largest@1
 */
import type { MemberKind, Role } from "./policy";
import { NUMBER } from "./shapes";

/** 확인표 orgs 줄 하나 */
export type OrgClaim = { id: string; role: EmerRole; members_rev: number };
export const EMER_ROLES = ["owner", "admin", "member"] as const;
export type EmerRole = (typeof EMER_ROLES)[number];
/** GET /org/{id}의 구성원 하나. acting은 연 번호의 주인이 없을 때 이어받은 대리 주인, closed는 번호가 닫힌 구성원(Emer가 부를 때 계산, 판을 올리지 않음. 수명을 모름(null)은 칸 없음으로 읽는다) */
export type EmerMember = { number: string; role: EmerRole; kind: MemberKind; acting?: "owner"; closed?: true };
export type EmerOrg = { id: string; name: string; members_rev: number; members: EmerMember[] };

/** Emer 조직 id 모양(계약은 글이라고만 한다: 한 줄, 길이 상한) */
export const EMER_ORG_ID = /^[A-Za-z0-9_-]{1,100}$/;
const isRev = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/**
 * 확인표의 orgs 칸: 없으면 undefined(모름: 사본을 그대로 둔다), []이면 든 조직이 없음. 모양이 틀리면 까닭(짐작하지 않는다)
 */
export function orgsClaimIn(v: unknown): OrgClaim[] | undefined | string {
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) return "orgs는 목록이에요";
  const out: OrgClaim[] = [];
  for (const [i, x] of v.entries()) {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || typeof o.id !== "string" || !EMER_ORG_ID.test(o.id)) return `orgs[${i}].id 모양이 아니에요`;
    if (!(EMER_ROLES as readonly unknown[]).includes(o.role)) return `orgs[${i}].role은 ${EMER_ROLES.join("·")}예요`;
    if (!isRev(o.members_rev)) return `orgs[${i}].members_rev는 0 이상의 정수예요`;
    out.push({ id: o.id, role: o.role as EmerRole, members_rev: o.members_rev });
  }
  return out;
}

/** GET /org/{id}의 본문. 사람은 계약에서 human, neuron에서는 person이다 */
export function emerOrgIn(v: unknown): EmerOrg | string {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || Array.isArray(o)) return "본문이 JSON 객체가 아니에요";
  if (typeof o.id !== "string" || !EMER_ORG_ID.test(o.id)) return "id 모양이 아니에요";
  if (!isRev(o.members_rev)) return "members_rev는 0 이상의 정수예요";
  if (!Array.isArray(o.members)) return "members는 목록이에요";
  const members: EmerMember[] = [];
  for (const [i, x] of o.members.entries()) {
    const m = x as Record<string, unknown> | null;
    if (!m || typeof m !== "object" || typeof m.number !== "string" || !NUMBER.test(m.number)) return `members[${i}].number 모양이 아니에요`;
    if (!(EMER_ROLES as readonly unknown[]).includes(m.role)) return `members[${i}].role은 ${EMER_ROLES.join("·")}예요`;
    const kind = m.kind === "human" ? "person" : m.kind === "agent" ? "agent" : undefined;
    if (!kind) return `members[${i}].kind는 human이나 agent예요`;
    if (m.acting !== undefined && m.acting !== "owner") return `members[${i}].acting은 owner만 있어요`;
    // closed: 칸 없음=열림, true=번호 닫힘, null=Emer가 수명을 확인하지 못함(agent-mailbox PR 2910). null은 닫혔다고 짐작하지 않고 칸 없음과 같이 둔다(주인으로 센다)
    if (m.closed !== undefined && m.closed !== null && typeof m.closed !== "boolean") return `members[${i}].closed는 참·거짓·null이에요`;
    members.push({ number: m.number, role: m.role as EmerRole, kind, ...(m.acting === "owner" ? { acting: "owner" as const } : {}), ...(m.closed === true ? { closed: true as const } : {}) });
  }
  return { id: o.id, name: typeof o.name === "string" ? o.name : "", members_rev: o.members_rev, members };
}

/** Emer 역할 → neuron 조직 범위 역할 */
export const ROLE_OF: Record<EmerRole, Role> = { owner: "owner", admin: "admin", member: "edit" };

/** 지금 주인으로 일하는 번호: 번호가 닫히지 않은 owner와 대리 주인(acting owner). 계약 org.md(readers 판) */
export function ownersOf(o: EmerOrg): string[] {
  return o.members.filter((m) => !m.closed && (m.role === "owner" || m.acting === "owner")).map((m) => m.number);
}

/** 사본 한 줄: 구성원과 이어진 번호(없으면 열쇠로만 들어오는 에이전트), 조직 범위 역할 */
export type CopyMember = { who: string; kind: MemberKind; number: string | null; role: Role | null };
export type CopyPlan = {
  /** Emer에 새로 든 번호: who는 번호 그대로 */
  add: { who: string; number: string; kind: MemberKind; role: Role }[];
  /** 역할·종류가 바뀐 구성원 */
  change: { who: string; kind: MemberKind; role: Role }[];
  /** Emer에 없는 번호의 구성원: 번호 줄·역할·열쇠를 걷는다(구성원 행과 기록은 둔다) */
  drop: { who: string }[];
};
/**
 * 사본을 Emer에 맞추는 계획(순수). 번호가 없는 구성원(열쇠로만 들어오는 에이전트)은 Emer가 모르는 것이라 건드리지 않는다
 * @intent principle:code.pure-largest@1
 */
export function copyPlan(copy: readonly CopyMember[], emer: EmerOrg): CopyPlan {
  const byNumber = new Map(copy.filter((c) => c.number).map((c) => [c.number!, c]));
  const taken = new Set(copy.map((c) => c.who));
  const plan: CopyPlan = { add: [], change: [], drop: [] };
  const seen = new Set<string>();
  for (const m of emer.members) {
    seen.add(m.number);
    const role = ROLE_OF[m.role], c = byNumber.get(m.number);
    if (!c) {
      if (taken.has(m.number)) throw new Error(`번호와 같은 이름의 구성원이 번호 없이 있어요: ${m.number}`);
      plan.add.push({ who: m.number, number: m.number, kind: m.kind, role });
    } else if (c.role !== role || c.kind !== m.kind) plan.change.push({ who: c.who, kind: m.kind, role });
  }
  for (const c of copy) if (c.number && !seen.has(c.number)) plan.drop.push({ who: c.who });
  return plan;
}

/**
 * 읽기 결과: 조직, no_org(404: 구성원 표면 그 번호가 구성원이 아님 — 지움으로 읽지 않는다), deleted(410 org_deleted: 읽는 번호가 이어져 있던 동안 지워짐),
 * 실패(그 밖 모두: 까닭을 남긴다)
 */
export type OrgRead = { ok: true; org: EmerOrg } | { ok: false; reason: "no_org" } | { ok: false; reason: "deleted" } | { ok: false; reason: "failed"; why: string };
/**
 * 포트: Emer 조직 하나를 읽는다. token은 그 요청에 실린 구성원의 확인표다.
 * 서비스 읽기 길(aud=org scope=read)이 생기면 표 없는 판정(웹 세션·쓸기·서비스 열쇠)도 읽도록 어댑터만 바꾼다
 */
export type OrgReader = (emerOrg: string, token: string) => Promise<OrgRead>;

/** 어댑터: GET {base}/org/{id}, Bearer 구성원 확인표. 기다림은 timeoutMs까지 */
export const fetchOrgReader = (base: string, timeoutMs = 3000): OrgReader => async (emerOrg, token) => {
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/org/${encodeURIComponent(emerOrg)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs) });
    const body = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (r.status === 404 && body?.error === "no_org") return { ok: false, reason: "no_org" };
    if (r.status === 410 && body?.error === "org_deleted") return { ok: false, reason: "deleted" };
    if (!r.ok) return { ok: false, reason: "failed", why: `${r.status} ${String(body?.error ?? "")}${body?.why ? ` ${String(body.why)}` : ""}`.trim() };
    const o = emerOrgIn(body);
    if (typeof o === "string") return { ok: false, reason: "failed", why: `모양: ${o}` };
    if (o.id !== emerOrg) return { ok: false, reason: "failed", why: `다른 조직이 왔어요: ${o.id}` };
    return { ok: true, org: o };
  } catch (e) {
    return { ok: false, reason: "failed", why: (e as Error).message };
  }
};
