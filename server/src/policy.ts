/**
 * 승인 정책의 판정(순수, 설계 판 2 2절): 어느 줄이 맞나, 지금 누구 차례인가, 누가 승인자인가. DB도 시계도 모른다(부르는 쪽이 사실과 지금 시각을 준다).
 * 웹 제안함과 에이전트 API가 같은 판정을 받도록 판정은 여기 하나뿐이다. 틀은 우리 조직·사람 이름을 모른다(우리 조직의 첫 정책은 데이터로 따로 둔다).
 * @intent principle:code.pure-largest@1 principle:code.same-check@1 principle:code.server-judges@1 principle:data.fail-loudly@1 principle:data.facts-only@1
 */

/** 동작: 더하기·고치기·합치기·버리기·올리기·켜기와 정책 고치기 */
export const ACTIONS = ["add", "edit", "merge", "retire", "promote", "enable", "policy"] as const;
export type Action = (typeof ACTIONS)[number];
/** 조직 범위(맨 위): 범위 표에 행이 없고 빈 글로 적는다 */
export const ORG_SCOPE = "";
export const MEMBER_KINDS = ["person", "agent"] as const;
export type MemberKind = (typeof MEMBER_KINDS)[number];
export const ROLES = ["owner", "admin", "edit", "read"] as const;
export type Role = (typeof ROLES)[number];

/** 승인자 묶음: 계정(사람·에이전트를 가리지 않음), 역할(이 범위의 관리 이상·주인), 이 범위의 주인, 아무 사람·아무 에이전트 */
export type Approvers = { who: string[] } | { role: "admin" | "owner" } | { scopeOwner: true } | { any: MemberKind };
/** 기한이 지나면: 다음 단계로, 알리기만(계속 기다림), 닫기. 적지 않으면 기다린다 */
export type Deadline = { seconds: number; then: "next" | "notify" | "close" };
export type Step = { approvers: Approvers; need: number | "all"; deadline?: Deadline };
/** 맞추기: here는 이 범위 자신의 바꿈만(아래 범위는 빼고), byScopeOwner는 그 범위의 주인이 낸 제안만. 적은 칸이 많을수록 좁다 */
export type Match = { here?: true; kinds?: string[]; actions?: Action[]; tags?: string[]; byScopeOwner?: true };
export type Line = { id: string; match: Match; steps: Step[] };

/** 정책을 고를 때 묻는 것: 바뀌는 범위·동작·종류·태그와, 제안한 쪽이 그 범위의 주인인가 */
export type Asked = { scope: string; action: Action; kind: string; tags: readonly string[]; byScopeOwner: boolean };
/** 범위 사슬의 한 칸: 가까운 범위부터 조직까지, 그 범위에 붙은 줄 */
export type ChainLink = { scope: string; lines: readonly Line[] };
export type Chosen = { ok: true; scope: string; line: Line } | { ok: false; reason: string };

const LINE_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
const WORD = /^[^\s`]{1,100}$/;
const KEYS: Record<string, true> = { here: true, kinds: true, actions: true, tags: true, byScopeOwner: true };

/** 바깥에서 온 정책 줄 하나의 모양을 본다(쓰는 때에 막는다: 마지막 단계의 "다음 단계로"는 갈 곳이 없어 받지 않는다) */
export function lineIn(v: unknown): Line | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "정책 줄이 객체가 아니에요";
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || !LINE_ID.test(o.id)) return `정책 줄 id 모양이 아니에요: ${String(o.id)}`;
  const m = o.match ?? {};
  if (typeof m !== "object" || Array.isArray(m) || m === null) return `${o.id}: match는 객체여야 해요`;
  const mo = m as Record<string, unknown>;
  for (const k of Object.keys(mo)) if (!KEYS[k]) return `${o.id}: 모르는 맞추기 칸이에요: ${k}`;
  const match: Match = {};
  if (mo.here !== undefined) { if (mo.here !== true) return `${o.id}: here는 true만 돼요`; match.here = true; }
  if (mo.byScopeOwner !== undefined) { if (mo.byScopeOwner !== true) return `${o.id}: byScopeOwner는 true만 돼요`; match.byScopeOwner = true; }
  for (const k of ["kinds", "actions", "tags"] as const) {
    const a = mo[k];
    if (a === undefined) continue;
    if (!Array.isArray(a) || !a.length || !a.every((x) => typeof x === "string" && WORD.test(x))) return `${o.id}: ${k}는 빈 칸 없는 글 목록이어야 해요`;
    if (k === "actions" && !a.every((x) => (ACTIONS as readonly string[]).includes(x as string))) return `${o.id}: 모르는 동작이에요: ${a.join(", ")}`;
    (match as Record<string, unknown>)[k] = [...new Set(a as string[])];
  }
  if (!Array.isArray(o.steps)) return `${o.id}: steps는 목록이어야 해요(단계 0개는 빈 목록)`;
  const steps: Step[] = [];
  for (const [i, s] of o.steps.entries()) {
    const at = `${o.id} 단계 ${i + 1}`;
    if (!s || typeof s !== "object") return `${at}: 객체가 아니에요`;
    const so = s as Record<string, unknown>;
    const a = approversIn(so.approvers);
    if (typeof a === "string") return `${at}: ${a}`;
    const need = so.need ?? 1;
    if (!(need === "all" || (Number.isInteger(need) && (need as number) >= 1))) return `${at}: need는 1 이상의 정수나 "all"이에요`;
    const step: Step = { approvers: a, need: need as number | "all" };
    if (so.deadline !== undefined) {
      const d = so.deadline as Record<string, unknown> | null;
      if (!d || typeof d !== "object" || !Number.isInteger(d.seconds) || (d.seconds as number) < 1) return `${at}: deadline.seconds는 1 이상의 정수예요`;
      if (d.then !== "next" && d.then !== "notify" && d.then !== "close") return `${at}: deadline.then은 next·notify·close예요`;
      if (d.then === "next" && i === o.steps.length - 1) return `${at}: 마지막 단계는 기한이 지나도 넘어갈 다음 단계가 없어요(notify나 close로)`;
      step.deadline = { seconds: d.seconds as number, then: d.then };
    }
    steps.push(step);
  }
  return { id: o.id, match, steps };
}

function approversIn(v: unknown): Approvers | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "approvers가 객체가 아니에요";
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== 1) return "approvers는 who·role·scopeOwner·any 가운데 하나만 적어요";
  if (Array.isArray(o.who)) return o.who.length && o.who.every((w) => typeof w === "string" && WORD.test(w)) ? { who: [...new Set(o.who as string[])] } : "who는 빈 칸 없는 계정 목록이에요";
  if (o.role === "admin" || o.role === "owner") return { role: o.role };
  if (o.scopeOwner === true) return { scopeOwner: true };
  if (o.any === "person" || o.any === "agent") return { any: o.any };
  return `모르는 승인자 묶음이에요: ${JSON.stringify(o)}`;
}

/** 한 범위의 줄 목록: id가 겹치면 받지 않는다 */
export function linesIn(v: unknown): Line[] | string {
  if (!Array.isArray(v)) return "lines는 목록이어야 해요";
  const out: Line[] = [];
  for (const x of v) { const l = lineIn(x); if (typeof l === "string") return l; out.push(l); }
  if (new Set(out.map((l) => l.id)).size !== out.length) return "정책 줄 id가 겹쳐요";
  return out;
}

const fits = (m: Match, a: Asked, at: string) =>
  (!m.here || a.scope === at) && (!m.kinds || m.kinds.includes(a.kind)) && (!m.actions || m.actions.includes(a.action)) &&
  (!m.tags || m.tags.every((t) => a.tags.includes(t))) && (!m.byScopeOwner || a.byScopeOwner);
const narrowness = (m: Match) => [m.here, m.kinds, m.actions, m.tags, m.byScopeOwner].filter((x) => x !== undefined).length;

/**
 * 어느 줄이 쓰이나: 가까운 범위부터 줄이 하나라도 붙은 첫 범위가 그 바꿈의 정책이다(없으면 위 범위 것을 물려받는다).
 * 그 정책에서 가장 좁게 맞는 줄 하나. 맞는 줄이 없거나 가장 좁은 줄이 둘 이상이면 조용히 고르지 않고 막는다
 */
export function chooseLine(chain: readonly ChainLink[], asked: Asked): Chosen {
  const at = chain.find((c) => c.lines.length);
  if (!at) return { ok: false, reason: "정책 없음: 이 범위와 위 범위에 정책 줄이 없어요" };
  const fit = at.lines.filter((l) => fits(l.match, asked, at.scope));
  if (!fit.length) return { ok: false, reason: `정책 없음: ${at.scope || "조직"} 범위의 정책에 ${asked.action}·${asked.kind}에 맞는 줄이 없어요` };
  const top = Math.max(...fit.map((l) => narrowness(l.match)));
  const best = fit.filter((l) => narrowness(l.match) === top);
  if (best.length > 1) return { ok: false, reason: `정책 줄이 겹쳐요(같은 좁기): ${best.map((l) => l.id).join(", ")}` };
  return { ok: true, scope: at.scope, line: best[0]! };
}

/** 승인자를 가릴 때 쓰는 사실: 조직 구성원, 바뀌는 범위 사슬 위의 역할, 그 범위의 주인 */
export type People = {
  members: readonly { who: string; kind: MemberKind }[];
  roles: readonly { scope: string; who: string; role: Role }[];
  /** 바뀌는 범위의 주인(조직 범위면 조직 주인들) */
  scopeOwners: readonly string[];
};
/** 조직 주인: 조직 범위에서 주인 역할인 사람(바닥 2: 어느 단계든 대신 결정한다) */
export const orgOwners = (p: People) => {
  const persons = new Set(p.members.filter((m) => m.kind === "person").map((m) => m.who));
  return p.roles.filter((r) => r.scope === ORG_SCOPE && r.role === "owner" && persons.has(r.who)).map((r) => r.who);
};
/** 묶음에 드는 계정들(제안한 쪽은 빼고: 바닥 3) */
export function approversOf(a: Approvers, p: People, proposer: string): string[] {
  const all = "who" in a ? a.who
    : "role" in a ? p.roles.filter((r) => r.role === "owner" || (a.role === "admin" && r.role === "admin")).map((r) => r.who)
    : "scopeOwner" in a ? [...p.scopeOwners]
    : p.members.filter((m) => m.kind === a.any).map((m) => m.who);
  return [...new Set(all)].filter((w) => w !== proposer).sort();
}
/**
 * 혼자 정함(바닥 3의 예외): 이 단계에 제안한 쪽 말고 승인자가 없고, 대신 정할 다른 조직 주인도 없고, 제안한 쪽이 조직 주인(사람)일 때만 참.
 * 다른 승인자나 다른 주인이 생기면 곧 거짓이 되어 예외가 꺼진다(대화 4eac891327358c8dbf65 차례 109)
 * @intent principle:code.same-check@1
 */
export function soloOf(a: Approvers, p: People, proposer: string): boolean {
  const owners = orgOwners(p);
  return owners.includes(proposer) && owners.every((w) => w === proposer) && approversOf(a, p, proposer).length === 0;
}
/** 그 단계를 지나는 데 필요한 수: "all"은 지금 묶음의 모두(제안한 쪽 빼고). 묶음이 비면 0이 아니라 지날 수 없음(Infinity) */
export function needOf(s: Step, p: People, proposer: string): number {
  const n = approversOf(s.approvers, p, proposer).length;
  return s.need === "all" ? (n || Infinity) : s.need;
}

export type Vote = { stage: number; who: string; decision: "approve" | "reject"; onBehalf: boolean; need: number; at: Date };
export type Turn =
  | { state: "waiting"; stage: number; since: Date; approvers: Approvers; need: number | "all"; have: string[]; due: Date | null; overdue: boolean }
  | { state: "accepted" | "rejected" | "closed"; stage: number | null; at: Date };

/**
 * 지금 누구 차례인가: 사실(만든 시각, 고른 줄의 단계, 표 하나하나, 지금 시각)에서만 계산한다(상태를 저장하지 않는다).
 * 표마다 그때 필요한 수(need)를 함께 적어 두어, 묶음이 나중에 바뀌어도 지난 판정이 그대로 되살아난다.
 * 단계 0개면 만든 때 받음. 돌려보냄 하나면 닫힘. 대신 결정(조직 주인)은 그 단계를 한 번에 정한다.
 * 기한이 지나면 줄이 적은 대로: next는 기한 시각에 다음 단계로, close는 기한 시각에 닫힘, notify는 계속 기다리며 overdue
 */
export function turnOf(createdAt: Date, steps: readonly Step[], votes: readonly Vote[], now: Date): Turn {
  let since = createdAt;
  for (const [i, step] of steps.entries()) {
    const due = step.deadline ? new Date(since.getTime() + step.deadline.seconds * 1000) : null;
    const have = new Set<string>();
    let passed: Date | null = null;
    for (const v of votes.filter((v) => v.stage === i).sort((a, b) => a.at.getTime() - b.at.getTime())) {
      if (v.decision === "reject") return { state: "rejected", stage: i, at: v.at };
      have.add(v.who);
      if (v.onBehalf || have.size >= v.need) { passed = v.at; break; }
    }
    if (passed) { since = passed; continue; }
    if (due && now >= due) {
      if (step.deadline!.then === "next") { since = due; continue; }
      if (step.deadline!.then === "close") return { state: "closed", stage: i, at: due };
    }
    return { state: "waiting", stage: i, since, approvers: step.approvers, need: step.need, have: [...have].sort(), due, overdue: !!due && now >= due };
  }
  return { state: "accepted", stage: steps.length ? steps.length - 1 : null, at: since };
}

/** 기본 정책 묶음(새 조직에 처음 들어가는 값, 조직이 정책 고치기로 바꾼다): 빈 곳이 없게 모든 바꿈에 줄이 있다 */
export const DEFAULT_LINES: readonly Line[] = [
  { id: "default", match: {}, steps: [{ approvers: { role: "admin" }, need: 1 }] },
  { id: "default-enable", match: { actions: ["enable"] }, steps: [{ approvers: { any: "person" }, need: 1 }] },
  { id: "default-policy", match: { actions: ["policy"] }, steps: [{ approvers: { role: "owner" }, need: 1 }] },
];
