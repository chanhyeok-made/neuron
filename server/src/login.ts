/**
 * 사람 로그인(걸음 5a, 「Emer로 로그인」): 전화망 OIDC 공개 클라이언트로 code를 받아 id_token을 확인하고, 사람 번호를 짧은 세션 쿠키에 싣는다.
 * 계약의 정본은 전화망(agent-mailbox docs/contracts/login.md)이고, 여기는 받는 쪽이다(대화 a4f099830c72a5c266cb 차례 2):
 * - authorize는 PKCE(S256)·state가 꼭, nonce는 우리가 늘 싣고 돌아온 id_token에서 맞댄다. 클라이언트 비밀은 없다.
 * - token은 form(client_id·code·redirect_uri·code_verifier), code는 60초·한 번. id_token은 EdDSA, sub=사람 번호, sub_kind=human, aud=client_id, 5분.
 * 쿠키 둘은 모두 서버 비밀로 HMAC 서명하고 서버는 아무것도 저장하지 않는다:
 * - 로그인 중(neuron_login, /web/auth, 10분): state·nonce·code_verifier. 돌아오면 지운다(같은 돌아옴을 다시 쓰지 못한다)
 * - 세션(neuron_session, /, 1시간): 사람 번호와 기한. 구성원·조직은 부를 때마다 문(member_numbers)이 정한다(쿠키에 판단을 싣지 않는다)
 * 발급자와 말하는 일(JWKS·token)은 포트로 받는다(시험은 가짜 발급자, 서버는 fetch)
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1 principle:code.one-implementation@1
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { edJwt, isNumber, type JwksSource, live, type JwtFail, PHONE_ISSUER } from "./assertion";

/** 포트: token 주소에 form을 보내고 상태와 본문(JSON, 못 읽으면 undefined)을 받는다 */
export type TokenExchange = (form: Record<string, string>) => Promise<{ status: number; body: unknown }>;
export type LoginFail = JwtFail | "no_state" | "bad_state" | "issuer_error" | "no_code" | "exchange_failed" | "no_id_token" | "bad_aud" | "expired" | "bad_nonce" | "bad_sub" | "not_login";
export const LOGIN_COOKIE = "neuron_login", SESSION_COOKIE = "neuron_session";
/** 세션 수명(초): 짧게 두고 다시 로그인한다(되돌릴 곳 없는 서명 쿠키라 길게 두지 않는다) */
export const SESSION_SECONDS = 3600;
const LOGIN_SECONDS = 600;
/** 서버 비밀의 최소 길이 */
export const MIN_SECRET = 32;
/** 발급자의 길(계약 login.md) */
export const authorizeUrl = (iss: string) => `${iss}/n/oidc/authorize`;
export const tokenUrl = (iss: string) => `${iss}/n/oidc/token`;

export type LoginConfig = {
  clientId: string;
  redirectUri: string;
  /** 쿠키 서명 비밀(금고) */
  secret: string;
  iss?: string;
  jwks: JwksSource;
  exchange: TokenExchange;
  now?: () => number;
};

const b64 = (b: Buffer) => b.toString("base64url");
const cookie = (name: string, value: string, path: string, maxAge: number) =>
  `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
/** 쿠키 머리에서 이름 하나의 값 */
export function cookieOf(header: string | undefined, name: string): string | undefined {
  for (const kv of (header ?? "").split(";")) {
    const i = kv.indexOf("=");
    if (i > 0 && kv.slice(0, i).trim() === name) return kv.slice(i + 1).trim();
  }
  return undefined;
}

export function login(cfg: LoginConfig) {
  if (cfg.secret.length < MIN_SECRET) throw new Error(`세션 비밀이 ${MIN_SECRET}자보다 짧아요`);
  const iss = cfg.iss ?? PHONE_ISSUER, now = cfg.now ?? Date.now, jwt = edJwt({ iss, jwks: cfg.jwks, now });
  const mac = (s: string) => createHmac("sha256", cfg.secret).update(s).digest();
  /** 서명한 값: 본문(JSON) + 그 HMAC. t로 쿠키 종류를 갈라 한쪽을 다른 쪽으로 쓰지 못한다 */
  const seal = (o: Record<string, unknown>) => { const p = b64(Buffer.from(JSON.stringify(o))); return `${p}.${b64(mac(p))}`; };
  function open(v: string | undefined, t: string): Record<string, unknown> | undefined {
    const [p, m, extra] = (v ?? "").split(".");
    if (!p || !m || extra !== undefined) return undefined;
    const want = mac(p), got = Buffer.from(m, "base64url");
    if (got.length !== want.length || !timingSafeEqual(got, want)) return undefined;
    try {
      const o = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as Record<string, unknown>;
      return o.t === t && live(o, now()) ? o : undefined;
    } catch { return undefined; }
  }
  const clear = (name: string, path: string) => cookie(name, "", path, 0);

  return {
    /** 로그인 시작: 발급자 authorize로 보낼 주소와 로그인 중 쿠키 */
    start(): { location: string; cookie: string } {
      const state = b64(randomBytes(16)), nonce = b64(randomBytes(16)), verifier = b64(randomBytes(32));
      const q = new URLSearchParams({
        client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: "code", scope: "openid",
        code_challenge: b64(createHash("sha256").update(verifier).digest()), code_challenge_method: "S256", state, nonce,
      });
      const value = seal({ t: "l", state, nonce, verifier, exp: Math.floor(now() / 1000) + LOGIN_SECONDS });
      return { location: `${authorizeUrl(iss)}?${q}`, cookie: cookie(LOGIN_COOKIE, value, "/web/auth", LOGIN_SECONDS) };
    },
    /** 돌아옴: state를 맞대고 code를 바꿔 id_token을 확인한다. 됐든 안 됐든 로그인 중 쿠키는 지운다 */
    async finish(q: URLSearchParams, cookieHeader: string | undefined): Promise<{ ok: true; number: string; cookies: string[] } | { ok: false; reason: LoginFail; cookies: string[] }> {
      const cookies = [clear(LOGIN_COOKIE, "/web/auth")];
      const fail = (reason: LoginFail) => ({ ok: false as const, reason, cookies });
      const st = open(cookieOf(cookieHeader, LOGIN_COOKIE), "l");
      if (!st) return fail("no_state");
      if (q.get("state") !== st.state) return fail("bad_state");
      if (q.has("error")) return fail("issuer_error");
      const code = q.get("code");
      if (!code) return fail("no_code");
      const r = await cfg.exchange({ grant_type: "authorization_code", client_id: cfg.clientId, code, redirect_uri: cfg.redirectUri, code_verifier: st.verifier as string });
      if (r.status !== 200) return fail("exchange_failed");
      const idToken = (r.body as { id_token?: unknown } | undefined)?.id_token;
      if (typeof idToken !== "string") return fail("no_id_token");
      const j = await jwt(idToken);
      if (!j.ok) return fail(j.reason);
      const b = j.body;
      if (b.aud !== cfg.clientId) return fail("bad_aud");
      if (!live(b, now())) return fail("expired");
      if (b.nonce !== st.nonce) return fail("bad_nonce");
      if (!isNumber(b.sub) || b.sub_kind !== "human") return fail("bad_sub");
      // scope가 있으면 확인표(에이전트 부르기)다: 로그인으로 받지 않는다
      if (b.scope !== undefined) return fail("not_login");
      const session = seal({ t: "s", n: b.sub, exp: Math.floor(now() / 1000) + SESSION_SECONDS });
      return { ok: true, number: b.sub, cookies: [...cookies, cookie(SESSION_COOKIE, session, "/", SESSION_SECONDS)] };
    },
    /** 세션 쿠키의 사람 번호(없거나 틀리거나 지났으면 undefined) */
    session(cookieHeader: string | undefined): string | undefined {
      const n = open(cookieOf(cookieHeader, SESSION_COOKIE), "s")?.n;
      return isNumber(n) ? n : undefined;
    },
    logout: (): string[] => [clear(SESSION_COOKIE, "/")],
  };
}
export type Login = ReturnType<typeof login>;

/** 서버의 token 바꾸기(어댑터): 발급자에 form으로 보낸다 */
export const fetchToken = (iss = PHONE_ISSUER): TokenExchange => async (form) => {
  const r = await fetch(tokenUrl(iss), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form) });
  return { status: r.status, body: await r.json().catch(() => undefined) };
};
