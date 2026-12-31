/**
 * 에이전트의 주인 확인 어댑터: 주인의 정본은 전화망이라 그때마다 묻고 담아 두지 않는다: 하나는 GET {base}/org/{Emer 조직}/members/{에이전트}/owner/{사람}, 여럿은 한 번에 GET {base}/org/{Emer 조직}/owner/{사람}.
 * 누른 구성원의 확인표로 묻는다: 전화망은 그 구성원 자신에 대해서만 답한다. 답을 못 얻으면 아님으로 짐작하지 않고 모름이다
 * @intent principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import type { Owned } from "./pack";
import type { OwnsAgent, OwnsAgents } from "./packs";
import type { Caller } from "./shapes";

const NOT_LINKED: Owned = { ok: false, code: "org_not_linked", reason: "이 조직의 주인 정보를 읽도록 아직 이어지지 않았어요" };
const NOT_MEMBER: Owned = { ok: false, code: "not_member", reason: "이 조직의 에이전트가 아니에요" };
const unknown = (why: string): Owned => ({ ok: false, code: "owner_unknown", reason: `이 에이전트의 주인을 지금 확인할 수 없어요: ${why}` });

const objectIn = (x: unknown) => (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
const refused = (status: number, body: unknown): Owned =>
  unknown(status === 200 ? "답의 모양이 달라요" : status === 404 && objectIn(body).error === "no_org" ? "보는 사람이 계정 층에서 이 조직의 구성원이 아니에요" : `전화망 답 ${status}`);

/** 전화망의 답 → 주인인가. 구성원의 표로 물은 404 no_org는 누른 사람이 그 조직의 구성원이 아니라는 뜻이지 조직이 안 이어졌다는 뜻이 아니다 */
export function ownedIn(status: number, body: unknown): Owned {
  const b = objectIn(body);
  if (status === 200 && typeof b.owned === "boolean") return { ok: true, owned: b.owned };
  return status === 404 && b.error === "no_member" ? NOT_MEMBER : refused(status, body);
}

/** 한 번에 물은 답 → 넣은 차례대로 주인인가. 목록에 없으면 그 조직의 에이전트가 아니고, owned가 null이면 그 에이전트만 모름이다. 번호를 못 읽는 줄이 있으면 없다고 가를 수 없어 모두 모름이다 */
export function ownedAllIn(status: number, body: unknown, agents: readonly string[]): Owned[] {
  const rows = status === 200 ? objectIn(body).agents : undefined;
  const list = Array.isArray(rows) ? rows.map(objectIn) : null;
  if (!list || list.some((r) => typeof r.number !== "string")) { const no = refused(status, body); return agents.map(() => no); }
  const by = new Map(list.map((r) => [r.number, r.owned]));
  return agents.map((a) => {
    if (!by.has(a)) return NOT_MEMBER;
    const owned = by.get(a);
    return typeof owned === "boolean" ? { ok: true, owned } : unknown("전화망도 이 에이전트의 주인을 확인하지 못했어요");
  });
}

/** 물었는데 답을 못 얻을 때마다 한 번(운영 로그로 세려고). agents는 모름인 에이전트들 */
type OnUnknown = (r: { org: string; agents: string[]; why: string }) => void;
/** 묻는 길 하나: 물을 수 없으면 묻지 않고 그 까닭을, 물었으면 read가 읽은 답을 준다. 답은 agents의 차례대로다 */
const asking = (base: string, onUnknown: OnUnknown | undefined, timeoutMs: number) =>
  async (c: Caller, linked: string | null, agents: readonly string[], rest: string[], read: (status: number, body: unknown) => Owned[]): Promise<Owned[]> => {
    const all = (o: Owned) => agents.map(() => o);
    if (linked === null) return all(NOT_LINKED);
    if (!c.assertion) return all(unknown("전화망 확인표로 불러 주세요"));
    const path = ["org", linked, ...rest].map(encodeURIComponent).join("/");
    const got = await fetch(`${base.replace(/\/$/, "")}/${path}`, { headers: { authorization: `Bearer ${c.assertion}` }, signal: AbortSignal.timeout(timeoutMs) })
      .then(async (r) => read(r.status, await r.json().catch(() => null)), () => all(unknown("전화망에 닿지 못했어요")));
    const lost = got.flatMap((o, i) => (!o.ok && o.code === "owner_unknown" ? [{ agent: agents[i]!, why: o.reason }] : []));
    if (lost[0]) onUnknown?.({ org: c.org, agents: lost.map((l) => l.agent), why: lost[0].why });
    return got;
  };

export const fetchOwnsAgent = (base: string, onUnknown?: OnUnknown, timeoutMs = 3000): OwnsAgent => {
  const ask = asking(base, onUnknown, timeoutMs);
  return async (c, agent, person, linked) => (await ask(c, linked, [agent], ["members", agent, "owner", person], (status, body) => [ownedIn(status, body)]))[0]!;
};
/** 에이전트가 몇이든 한 번 묻는다. 물을 에이전트가 없으면 묻지 않는다 */
export const fetchOwnsAgents = (base: string, onUnknown?: OnUnknown, timeoutMs = 3000): OwnsAgents => {
  const ask = asking(base, onUnknown, timeoutMs);
  return async (c, agents, person, linked) => (agents.length ? ask(c, linked, agents, ["owner", person], (status, body) => ownedAllIn(status, body, agents)) : []);
};
