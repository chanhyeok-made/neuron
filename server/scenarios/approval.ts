/**
 * 걸음 1c 정책 시나리오(설계 판 2 2절): 단계 넘어감, 기한, 맞는 줄 없음은 막음, 제안자는 세지 않음, 주인 대신 결정. 세 꼴이 같은 결과를 낸다.
 * 시나리오마다 새 범위와 새 계정을 만들어 그 범위에 정책을 (정책 고치기 제안으로) 건다. 조직 주인은 고정 계정 하나(서비스 꼴에서 여러 번 돌아도 같다)
 * @intent principle:code.policy-as-data@1 principle:code.declared-implemented@1
 */
import { randomBytes } from "node:crypto";
import type { TurnOut } from "../src/approval";
import type { Client, Opened } from "./forms";
import type { Scenario } from "./scenarios";

const hex = () => randomBytes(4).toString("hex");
const ORG_OWNER = "test-org-owner";
const origin = { kind: "hand" as const, ref: "scenario" };
type Team = { svc: Client; scope: string; ids: { p: string; a: string; b: string; so: string }; p: Client; a: Client; b: Client; so: Client; owner: Client };

/** 범위 하나와 계정 넷: 제안하는 p(에이전트), 승인자 a(에이전트)·b(사람, 범위의 관리), 범위 주인 so(에이전트, 범위의 주인 역할), 조직 주인 */
async function team(o: Opened): Promise<Team> {
  const svc = await o.org("org-a");
  const u = `t${hex()}`, scope = `s-${hex()}`;
  const ids = { p: `${u}-p`, a: `${u}-a`, b: `${u}-b`, so: `${u}-so` };
  await svc.member(ORG_OWNER, "person", [{ scope: "", role: "owner" }]);
  await svc.member(ids.p, "agent");
  await svc.member(ids.a, "agent");
  await svc.member(ids.so, "agent");
  await svc.scope(scope, null, ids.so);
  await svc.member(ids.b, "person", [{ scope, role: "admin" }]);
  await svc.member(ids.so, "agent", [{ scope, role: "owner" }]);
  const [p, a, b, so, owner] = await Promise.all([ids.p, ids.a, ids.b, ids.so, ORG_OWNER].map((w) => svc.as(w)));
  return { svc, scope, ids, p: p!, a: a!, b: b!, so: so!, owner: owner! };
}
/** 범위에 정책을 건다: p가 정책 고치기를 내고 범위 주인이 받는다(바닥 1: 정책 고치기도 지금 정책을 거친다) */
async function withPolicy(t: Team, lines: unknown[]): Promise<void> {
  const r = await t.p.propose({ action: "policy", scope: t.scope, lines, origin });
  if (!r.ok) throw new Error(`정책 제안이 막혔어요: ${JSON.stringify(r)}`);
  const v = await t.so.vote(r.id, { decision: "approve", why: "시나리오 정책" });
  if (!v.ok || v.turn.state !== "accepted") throw new Error(`정책이 받아지지 않았어요: ${JSON.stringify(v)}`);
}
const add = (t: Team, kind = "rule") => ({ action: "add" as const, scope: t.scope, item: { id: `${kind}:${hex()}`, kind, line: "새 항목" }, origin });
const turnOf = async (c: Client, id: string): Promise<TurnOut> => { const g = await c.proposal(id); return g.ok ? g.turn : { state: "blocked", reason: `읽기 막힘 ${g.status}` }; };

export const APPROVAL_SCENARIOS: readonly Scenario[] = [
  {
    name: "정책: 단계를 차례로 지나고, 지금 누구 차례인지 서버가 판정하며, 마지막 단계를 지나면 적용된다",
    async run(o, x) {
      const t = await team(o);
      await withPolicy(t, [{ id: "two", match: {}, steps: [{ approvers: { who: [t.ids.a] } }, { approvers: { role: "admin" } }] }]);
      const pr = add(t);
      const r = await t.p.propose(pr);
      x.eq(r.ok && r.turn.state === "waiting" && [r.turn.stage, r.turn.waitingOn], [0, [t.ids.a]], "단계 1은 a 차례");
      const early = await t.b.vote(r.ok ? r.id : "", { decision: "approve" });
      x.eq([early.status, early.ok], [409, false], "단계 1에 b가 표를 냄");
      x.eq((await t.a.inbox(true)).some((i) => i.proposal.id === (r.ok && r.id)), true, "a의 제안함에 있음");
      const one = await t.a.vote(r.ok ? r.id : "", { decision: "approve", why: "봤어요" });
      x.eq(one.ok && one.turn.state === "waiting" && [one.turn.stage, one.turn.waitingOn.includes(t.ids.b), one.turn.waitingOn.includes(t.ids.p)], [1, true, false], "단계 2는 관리 이상(제안자 빼고)");
      x.eq((await t.svc.get(pr.item.id)).status, 403, "받기 전에는 항목이 없음");
      const two = await t.b.vote(r.ok ? r.id : "", { decision: "approve" });
      x.eq(two.ok && two.turn.state, "accepted", "단계 2를 지나 받음");
      const got = await t.svc.get(pr.item.id);
      x.eq(got.ok && [got.item.scope, got.item.line], [t.scope, "새 항목"], "받은 뒤 그 범위에 적용");
      x.eq((await t.p.events(r.ok ? r.id : "")).map((e) => [e.kind, e.stage]), [["wanted", 0], ["wanted", 1], ["accepted", null]], "사건: 승인 바람 둘과 받음");
    },
  },
  {
    name: "정책: 기한이 지나면 줄이 적은 대로(다음 단계로·닫기·알리기만), 적지 않으면 기다린다",
    async run(o, x) {
      const t = await team(o);
      const nobody = { approvers: { who: ["nobody"] } };
      await withPolicy(t, [
        { id: "next", match: { kinds: ["k-next"] }, steps: [{ ...nobody, deadline: { seconds: 1, then: "next" } }, { approvers: { who: [t.ids.a] } }] },
        { id: "close", match: { kinds: ["k-close"] }, steps: [{ ...nobody, deadline: { seconds: 1, then: "close" } }] },
        { id: "notify", match: { kinds: ["k-notify"] }, steps: [{ ...nobody, deadline: { seconds: 1, then: "notify" } }] },
        { id: "wait", match: {}, steps: [nobody] },
      ]);
      const ids: string[] = [];
      for (const k of ["k-next", "k-close", "k-notify", "rule"]) { const r = await t.p.propose(add(t, k)); ids.push(r.ok ? r.id : ""); }
      // 기한은 DB의 벽시계로 판정하고 setTimeout은 흐른 시간을 재서, 벽시계가 뒤로 맞춰지면 한 번의 고정 대기로는 기한이 안 지났을 수 있다: 셋이 다 넘어갈 때까지 쓴다
      let wrote = 0;
      for (let i = 0; i < 20 && wrote < 3; i++) { await new Promise((ok) => setTimeout(ok, i ? 150 : 1050)); wrote += await t.p.tick(); }
      x.eq(wrote >= 3, true, "쓸기가 사건을 씀");
      const [n, c, w, plain] = await Promise.all(ids.map((id) => turnOf(t.p, id))) as [TurnOut, TurnOut, TurnOut, TurnOut];
      x.eq(n.state === "waiting" && [n.stage, n.waitingOn], [1, [t.ids.a]], "다음 단계로");
      x.eq(c.state, "closed", "닫기");
      x.eq(w.state === "waiting" && [w.stage, w.overdue], [0, true], "알리기만(계속 기다림)");
      x.eq(plain.state === "waiting" && [plain.stage, plain.overdue, plain.due], [0, false, null], "기한 없음은 기다림");
      x.eq((await t.p.events(ids[0])).map((e) => [e.kind, e.stage]), [["wanted", 0], ["wanted", 1]], "넘어간 단계에 승인 바람");
      x.eq((await t.p.events(ids[2])).map((e) => e.kind), ["wanted", "overdue"], "알리기만은 overdue 사건");
      x.eq((await t.a.vote(ids[1]!, { decision: "approve" })).status, 409, "닫힌 제안에 표");
    },
  },
  {
    name: "정책: 맞는 줄이 없으면 조용히 통과시키지 않고 막고, 범위 주인에게 사건을 낸다",
    async run(o, x) {
      const t = await team(o);
      await withPolicy(t, [{ id: "only-enable", match: { actions: ["enable"] }, steps: [] }]);
      const pr = add(t);
      const r = await t.p.propose(pr);
      x.eq([r.status, r.ok, !r.ok && r.reason?.startsWith("정책 없음")], [409, false, true], "맞는 줄 없음");
      x.eq((await t.svc.get(pr.item.id)).status, 403, "항목이 생기지 않음");
      const id = !r.ok ? r.id ?? "" : "";
      x.eq((await t.p.events(id)).map((e) => [e.kind, e.data.to]), [["no-policy", [t.ids.so]]], "범위 주인에게 정책 없음 사건");
      x.eq((await turnOf(t.p, id)).state, "blocked", "제안은 막힌 채 남음");
    },
  },
  {
    name: "정책: 제안한 쪽은 승인자로 세지 않는다(모두가 필요해도 제안자는 빼고 센다)",
    async run(o, x) {
      const t = await team(o);
      await withPolicy(t, [{ id: "all", match: {}, steps: [{ approvers: { who: [t.ids.p, t.ids.a, t.ids.b] }, need: "all" }] }]);
      const r = await t.p.propose(add(t));
      const id = r.ok ? r.id : "";
      x.eq(r.ok && r.turn.state === "waiting" && r.turn.waitingOn, [t.ids.a, t.ids.b].sort(), "기다리는 쪽에 제안자 없음");
      const self = await t.p.vote(id, { decision: "approve" });
      x.eq([self.status, !self.ok && self.reason], [409, "제안한 쪽은 그 제안의 승인자로 세지 않아요"], "제안자의 표");
      x.eq((await t.a.vote(id, { decision: "approve" })).ok && (await turnOf(t.p, id)).state, "waiting", "하나로는 모자람");
      x.eq((await t.b.vote(id, { decision: "approve" })).ok && (await turnOf(t.p, id)).state, "accepted", "제안자 빼고 모두");
    },
  },
  {
    name: "정책: 조직 주인은 아무도 못 지나는 단계를 대신 정하고, 그 사실이 기록에 남는다",
    async run(o, x) {
      const t = await team(o);
      await withPolicy(t, [{ id: "stuck", match: {}, steps: [{ approvers: { who: ["nobody"] } }] }]);
      const r = await t.p.propose(add(t));
      const id = r.ok ? r.id : "";
      x.eq((await t.a.vote(id, { decision: "approve", onBehalf: true })).status, 409, "조직 주인이 아닌 쪽의 대신 정하기");
      x.eq((await t.owner.vote(id, { decision: "approve" })).status, 409, "조직 주인도 대신 정하기라고 밝혀야 함");
      const v = await t.owner.vote(id, { decision: "approve", why: "꼬인 정책 풀기", onBehalf: true });
      x.eq(v.ok && v.turn.state, "accepted", "대신 정해 받음");
      const g = await t.p.proposal(id);
      x.eq(g.ok && g.votes.map((v) => [v.who, v.decision, v.onBehalf, v.why]), [[ORG_OWNER, "approve", true, "꼬인 정책 풀기"]], "기록");
    },
  },
  {
    name: "정책: 단계 0개면 바로 받고, 정책 고치기도 지금 정책을 거친다",
    async run(o, x) {
      const t = await team(o);
      await withPolicy(t, [
        { id: "own-memory", match: { kinds: ["memory"], byScopeOwner: true }, steps: [] },
        { id: "rest", match: {}, steps: [{ approvers: { scopeOwner: true } }] },
      ]);
      const mine = await t.so.propose(add(t, "memory"));
      x.eq(mine.ok && mine.turn.state, "accepted", "범위 주인이 자기 범위에 메모리: 단계 0개");
      const other = await t.p.propose(add(t, "memory"));
      x.eq(other.ok && other.turn.state === "waiting" && other.turn.waitingOn, [t.ids.so], "다른 쪽의 메모리는 범위 주인 차례");
      const pol = await t.p.propose({ action: "policy", scope: t.scope, lines: [{ id: "open", match: {}, steps: [] }], origin });
      x.eq(pol.ok && pol.turn.state === "waiting" && pol.turn.waitingOn, [t.ids.so], "정책 고치기도 지금 정책의 차례");
      x.eq((await t.p.policy(t.scope)).lines?.map((l) => l.id), ["own-memory", "rest"], "받기 전 정책은 그대로");
    },
  },
  {
    name: "정책: 새 범위는 조직의 기본 묶음을 물려받고, 다른 조직에서 온 것도 받는 조직의 정책을 쓴다(준 쪽 승인은 세지 않는다)",
    async run(o, x) {
      const t = await team(o);
      const pol = await t.p.policy(t.scope);
      x.eq([pol.scope, ["default", "default-enable", "default-policy"].every((id) => pol.lines?.some((l) => l.id === id))], ["", true], "조직의 기본 묶음");
      const r = await t.p.propose({ ...add(t), origin: { kind: "import", org: "other-org", approvals: [{ who: "their-owner", decision: "approve" }] } });
      x.eq(r.ok && r.turn.state === "waiting" && [r.turn.approvers, r.turn.waitingOn.includes(t.ids.b)], [{ role: "admin" }, true], "받는 조직의 관리 이상 차례");
      const g = await t.p.proposal(r.ok ? r.id : "");
      x.eq(g.ok && [g.proposal.origin.kind, g.proposal.origin.org], ["import", "other-org"], "어디서 왔나가 남음");
    },
  },
  {
    name: "정책: 다른 조직의 제안은 보지도 표를 내지도 못한다",
    needs: "multiOrg",
    async run(o, x) {
      const t = await team(o);
      const r = await t.p.propose(add(t));
      const id = r.ok ? r.id : "";
      const svcB = await o.org("org-b");
      await svcB.member(ORG_OWNER, "person", [{ scope: "", role: "owner" }]);
      const ownerB = await svcB.as(ORG_OWNER);
      x.eq((await ownerB.proposal(id)).status, 403, "B가 A의 제안을 읽음");
      x.eq((await ownerB.vote(id, { decision: "approve", onBehalf: true })).status, 403, "B의 조직 주인이 A의 제안을 대신 정함");
      x.eq((await ownerB.inbox()).some((i) => i.proposal.id === id), false, "B의 제안함에 A의 제안");
    },
  },
];
