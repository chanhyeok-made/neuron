/**
 * 전화망 확인표(assertion) 검증(걸음 2.5, 에이전트 로그인). 계약의 정본은 전화망(agent-mailbox docs/contracts/routes.md)이고,
 * 여기는 받는 쪽의 네 확인(서명·발급자·받는 이름·기한)을 같은 뜻으로 한다: EdDSA(Ed25519) JWT, 키는 kid로 JWKS에서 고르고,
 * 모르는 kid면 JWKS를 한 번 다시 읽는다(전화망이 키를 갈면 지금 키와 앞 키를 같이 싣는다). 열쇠 모양(점 둘)이 아니면 확인표가 아니다.
 * JWKS를 읽는 일은 포트로 받는다(시험은 가짜, 서버는 fetch)
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { createPublicKey, type KeyObject, verify } from "node:crypto";
import { type OrgClaim, orgsClaimIn } from "./emer-org";

/** 전화망 발급자(운영) */
export const PHONE_ISSUER = "https://agent-mailbox.zxccxz620.workers.dev";
/** 확인표의 scope: 늘 한 값. 없거나 빈 표는 확인표가 아니다(같은 열쇠로 서명한 로그인 id_token을 가르는 표지, 망 계약 login.md) */
export const ASSERTION_SCOPES = ["read", "write"] as const;
export type AssertionScope = (typeof ASSERTION_SCOPES)[number];
/** 확인한 확인표: 누가(번호)·사람인가 에이전트인가·무엇까지 */
/** orgs: 확인표의 Emer 조직 줄(받는 이름이 orgs 칸을 켰을 때만 온다). 없으면 모름 */
/** conv: 확인표를 그 대화 하나로 좁힌 칸(자리가 대화마다 나눈 기억을 읽고 쓸 때만 싣는다). 없으면 번호 단위 표 */
/** peer: 그 대화가 일대일일 때 상대 번호(전화망이 대화 멤버에서 정하고, 부르는 쪽은 고르지 못한다). 없으면 상대를 모름 */
export type Asserted = { number: string; kind: "person" | "agent"; scope: AssertionScope; orgs?: OrgClaim[]; conv?: string; peer?: string };
export type AssertionFail = JwtFail | "bad_aud" | "expired" | "bad_sub" | "bad_scope" | "no_scope" | "bad_orgs" | "bad_conv" | "bad_peer";
/** 전화망 대화 id(20자리 16진) */
export const isConv = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{20}$/.test(v);
/** 포트: JWKS 본문(JSON)을 읽는다 */
export type JwksSource = () => Promise<unknown>;

const b64 = (s: string) => Buffer.from(s, "base64url");
const part = (s: string): Record<string, unknown> | undefined => {
  try { const v = JSON.parse(b64(s).toString("utf8")) as unknown; return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined; } catch { return undefined; }
};
/** 열쇠와 가르는 모양: base64url 세 토막 */
export const looksLikeAssertion = (raw: string) => /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw);

/** EdDSA JWT의 공통 확인(모양·알고리즘·kid·서명·발급자)에서 막힌 까닭 */
export type JwtFail = "bad_form" | "bad_alg" | "unknown_kid" | "bad_signature" | "bad_iss";
/**
 * 발급자 하나의 EdDSA JWT 확인: 확인표와 로그인 id_token이 같은 이 한 곳을 쓴다(principle:code.one-implementation).
 * 받는 이름·기한·sub 같은 칸의 뜻은 부르는 쪽이 본다. JWKS를 다시 읽는 것은 minRefetchMs에 한 번까지
 * (모르는 kid를 마구 보내 전화망을 두드리게 하지 않는다)
 */
export function edJwt(o: { iss?: string; jwks: JwksSource; now?: () => number; minRefetchMs?: number }) {
  const iss = o.iss ?? PHONE_ISSUER, now = o.now ?? Date.now, gap = o.minRefetchMs ?? 30_000;
  let keys = new Map<string, KeyObject>();
  let readAt = -Infinity;
  async function load(): Promise<void> {
    readAt = now();
    const body = (await o.jwks()) as { keys?: unknown } | null;
    const next = new Map<string, KeyObject>();
    for (const k of Array.isArray(body?.keys) ? body.keys : []) {
      const j = k as Record<string, unknown>;
      if (j.kty !== "OKP" || j.crv !== "Ed25519" || typeof j.kid !== "string" || typeof j.x !== "string") continue;
      next.set(j.kid, createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: j.x }, format: "jwk" }));
    }
    keys = next;
  }
  async function keyOf(kid: string): Promise<KeyObject | undefined> {
    if (!keys.has(kid) && now() - readAt >= gap) await load();
    return keys.get(kid);
  }
  return async function claims(token: string): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; reason: JwtFail }> {
    const [h, p, s] = token.split(".");
    if (!looksLikeAssertion(token)) return { ok: false, reason: "bad_form" };
    const head = part(h!), body = part(p!);
    if (!head || !body) return { ok: false, reason: "bad_form" };
    if (head.alg !== "EdDSA") return { ok: false, reason: "bad_alg" };
    if (typeof head.kid !== "string") return { ok: false, reason: "unknown_kid" };
    const key = await keyOf(head.kid);
    if (!key) return { ok: false, reason: "unknown_kid" };
    if (!verify(null, Buffer.from(`${h}.${p}`), key, b64(s!))) return { ok: false, reason: "bad_signature" };
    if (body.iss !== iss) return { ok: false, reason: "bad_iss" };
    return { ok: true, body };
  };
}
/** 기한 칸(exp, 초)이 지금보다 뒤인가 */
export const live = (body: Record<string, unknown>, nowMs: number) => typeof body.exp === "number" && nowMs < body.exp * 1000;
/** 사람·에이전트 번호(16자리 16진) */
export const isNumber = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{16}$/.test(v);

/** 받는 쪽 하나: aud는 이 서버의 이름(neuron·neuron-staging) */
export function assertionVerifier(o: { aud: string; iss?: string; jwks: JwksSource; now?: () => number; minRefetchMs?: number }) {
  const now = o.now ?? Date.now, jwt = edJwt(o);
  return async function check(token: string): Promise<{ ok: true; who: Asserted } | { ok: false; reason: AssertionFail }> {
    const j = await jwt(token);
    if (!j.ok) return j;
    const body = j.body;
    if (body.aud !== o.aud) return { ok: false, reason: "bad_aud" };
    if (!live(body, now())) return { ok: false, reason: "expired" };
    if (!isNumber(body.sub)) return { ok: false, reason: "bad_sub" };
    // scope가 없으면 로그인 id_token이다: 확인표로 받지 않는다(망 verifyAssertion의 no_scope와 같은 뜻)
    if (body.scope === undefined || body.scope === "") return { ok: false, reason: "no_scope" };
    const scope = body.scope;
    if (!(ASSERTION_SCOPES as readonly unknown[]).includes(scope)) return { ok: false, reason: "bad_scope" };
    // sub_kind가 없으면 사람 확인표다(계약). 모르는 값은 짐작하지 않는다
    const kind = body.sub_kind === undefined || body.sub_kind === "human" ? "person" : body.sub_kind === "agent" ? "agent" : undefined;
    if (!kind) return { ok: false, reason: "bad_sub" };
    // orgs 칸: 없으면 모름(사본을 그대로 둔다), 모양이 틀리면 짐작하지 않고 막는다
    const orgs = orgsClaimIn(body.orgs);
    if (typeof orgs === "string") return { ok: false, reason: "bad_orgs" };
    // conv 칸: 없으면 번호 단위 표, 모양이 틀리면 좁힌 뜻을 짐작하지 않고 막는다
    if (body.conv !== undefined && !isConv(body.conv)) return { ok: false, reason: "bad_conv" };
    const conv = body.conv as string | undefined;
    // peer 칸: 대화로 좁힌 표에만 뜻이 있다(일대일 대화의 상대). conv 없이 오거나 모양이 틀리거나 자기 번호면 짐작하지 않고 막는다
    if (body.peer !== undefined && (!isNumber(body.peer) || !conv || body.peer === body.sub)) return { ok: false, reason: "bad_peer" };
    const peer = body.peer as string | undefined;
    return { ok: true, who: { number: body.sub, kind, scope: scope as AssertionScope, ...(orgs ? { orgs } : {}), ...(conv ? { conv } : {}), ...(peer ? { peer } : {}) } };
  };
}
export type AssertionCheck = ReturnType<typeof assertionVerifier>;

/** 서버의 JWKS 읽기(어댑터): 실패는 숨기지 않고 던진다 */
export const fetchJwks = (iss = PHONE_ISSUER): JwksSource => async () => {
  const r = await fetch(`${iss}/.well-known/jwks.json`);
  if (!r.ok) throw new Error(`전화망 JWKS를 못 읽었어요: ${r.status}`);
  return r.json();
};
