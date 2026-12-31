/**
 * 에이전트의 주인 확인 어댑터: 주인의 정본은 전화망이라 그때마다 GET {base}/org/{Emer 조직}/members/{에이전트}/owner/{사람}에 묻고 담아 두지 않는다.
 * 누른 구성원의 확인표로 묻는다: 전화망은 그 구성원 자신에 대해서만 답한다. 답을 못 얻으면 아님으로 짐작하지 않고 모름이다
 * @intent principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import type { Owned } from "./pack";
import type { OwnsAgent } from "./packs";

const NOT_LINKED: Owned = { ok: false, code: "org_not_linked", reason: "이 조직의 주인 정보를 읽도록 아직 이어지지 않았어요" };
const NOT_MEMBER: Owned = { ok: false, code: "not_member", reason: "이 조직의 에이전트가 아니에요" };
const unknown = (why: string): Owned => ({ ok: false, code: "owner_unknown", reason: `이 에이전트의 주인을 지금 확인할 수 없어요: ${why}` });

/** 전화망의 답 → 주인인가. 구성원의 표로 물은 404 no_org는 누른 사람이 그 조직의 구성원이 아니라는 뜻이지 조직이 안 이어졌다는 뜻이 아니다 */
export function ownedIn(status: number, body: unknown): Owned {
  const b = (body && typeof body === "object" ? body : {}) as { owned?: unknown; error?: unknown };
  if (status === 200) return typeof b.owned === "boolean" ? { ok: true, owned: b.owned } : unknown("답의 모양이 달라요");
  if (status === 404 && b.error === "no_member") return NOT_MEMBER;
  if (status === 404 && b.error === "no_org") return unknown("보는 사람이 계정 층에서 이 조직의 구성원이 아니에요");
  return unknown(`전화망 답 ${status}`);
}

/** onUnknown: 물었는데 답을 못 얻을 때마다 한 번(운영 로그로 세려고) */
export const fetchOwnsAgent = (base: string, onUnknown?: (r: { org: string; agent: string; why: string }) => void, timeoutMs = 3000): OwnsAgent => async (c, agent, person, linked) => {
  if (linked === null) return NOT_LINKED;
  if (!c.assertion) return unknown("전화망 확인표로 불러 주세요");
  const path = ["org", linked, "members", agent, "owner", person].map(encodeURIComponent).join("/");
  const owned = await fetch(`${base.replace(/\/$/, "")}/${path}`, { headers: { authorization: `Bearer ${c.assertion}` }, signal: AbortSignal.timeout(timeoutMs) })
    .then(async (r) => ownedIn(r.status, await r.json().catch(() => null)), () => unknown("전화망에 닿지 못했어요"));
  if (!owned.ok && owned.code === "owner_unknown") onUnknown?.({ org: c.org, agent, why: owned.reason });
  return owned;
};
