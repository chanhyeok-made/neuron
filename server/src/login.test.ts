/** 사람 로그인: 가짜 발급자(PKCE·code 한 번·EdDSA id_token)로 돌아옴의 확인과 세션 쿠키로 부르기를 본다 @intent principle:code.checked-at-boundary@1 */
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { PHONE_ISSUER } from "./assertion";
import { door } from "./door";
import { httpServer } from "./http";
import { authorizeUrl, login, LOGIN_COOKIE, SESSION_COOKIE, type TokenExchange } from "./login";
import { migrate } from "./migrate";

const NOW = 1_800_000_000_000, PERSON = "0123456789abcdef", CLIENT = "neuron-web", REDIRECT = "https://neuron.swdid.app/web/auth/callback";
const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** 가짜 발급자: authorize가 code를 내고, token이 PKCE를 맞대 code를 한 번만 바꾼다. claims로 id_token 칸을 바꿔 본다 */
function fakeIssuer() {
  const good = generateKeyPairSync("ed25519"), evil = generateKeyPairSync("ed25519");
  const jwk = good.publicKey.export({ format: "jwk" }) as { x: string };
  const codes = new Map<string, { challenge: string; nonce: string; used: boolean }>();
  let claims: Record<string, unknown> = {}, key = good.privateKey, n = 0;
  const idToken = (body: Record<string, unknown>) => {
    const hp = `${enc({ alg: "EdDSA", typ: "JWT", kid: "k1" })}.${enc(body)}`;
    return `${hp}.${sign(null, Buffer.from(hp), key).toString("base64url")}`;
  };
  const exchange: TokenExchange = async (f) => {
    const c = codes.get(f.code!);
    if (!c || c.used || f.client_id !== CLIENT || f.redirect_uri !== REDIRECT) return { status: 400, body: { error: "invalid_grant" } };
    if (createHash("sha256").update(f.code_verifier!).digest("base64url") !== c.challenge) return { status: 400, body: { error: "invalid_grant" } };
    c.used = true;
    return { status: 200, body: { id_token: idToken({ iss: PHONE_ISSUER, aud: CLIENT, sub: PERSON, sub_kind: "human", nonce: c.nonce, iat: NOW / 1000, exp: NOW / 1000 + 300, ...claims }) } };
  };
  return {
    exchange,
    jwks: async () => ({ keys: [{ kty: "OKP", crv: "Ed25519", kid: "k1", x: jwk.x }] }),
    /** 사람이 authorize에서 허락한 셈: 돌아올 주소의 물음 */
    authorize(location: string): URLSearchParams {
      const u = new URL(location);
      expect(`${u.origin}${u.pathname}`).toBe(authorizeUrl(PHONE_ISSUER));
      expect(u.searchParams.get("code_challenge_method")).toBe("S256");
      const code = `c${++n}`;
      codes.set(code, { challenge: u.searchParams.get("code_challenge")!, nonce: u.searchParams.get("nonce")!, used: false });
      return new URLSearchParams({ code, state: u.searchParams.get("state")! });
    },
    set(c: Record<string, unknown>) { claims = c; },
    forge() { key = evil.privateKey; },
  };
}
const value = (setCookie: string) => setCookie.split(";")[0]!;

function setup() {
  const iss = fakeIssuer();
  const l = login({ clientId: CLIENT, redirectUri: REDIRECT, secret: "s".repeat(32), jwks: iss.jwks, exchange: iss.exchange, now: () => NOW });
  /** 시작 → 허락 → 돌아옴 */
  const run = async () => {
    const s = l.start();
    return l.finish(iss.authorize(s.location), value(s.cookie));
  };
  return { iss, l, run };
}

describe("사람 로그인 돌아옴", () => {
  it("맞는 돌아옴은 사람 번호와 세션 쿠키를 낸다. 세션 쿠키는 HttpOnly이고 번호로 읽힌다", async () => {
    const s = setup();
    const r = await s.run();
    expect(r.ok && r.number).toBe(PERSON);
    const session = r.cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
    expect(session).toContain("HttpOnly");
    expect(session).toContain("Max-Age=3600");
    expect(s.l.session(value(session))).toBe(PERSON);
  });
  it("서명·받는 이름·기한·nonce·사람 아님·확인표가 어긋나면 그 까닭으로 막는다", async () => {
    const bad = async (claims: Record<string, unknown>, forge = false) => {
      const s = setup();
      s.iss.set(claims);
      if (forge) s.iss.forge();
      const r = await s.run();
      return r.ok ? "ok" : r.reason;
    };
    expect(await bad({}, true)).toBe("bad_signature");
    expect(await bad({ aud: "neuron" })).toBe("bad_aud");
    expect(await bad({ exp: NOW / 1000 })).toBe("expired");
    expect(await bad({ nonce: "other" })).toBe("bad_nonce");
    expect(await bad({ sub_kind: "agent" })).toBe("bad_sub");
    expect(await bad({ iss: "https://evil" })).toBe("bad_iss");
    expect(await bad({ scope: "write" })).toBe("not_login");
  });
  it("같은 code를 다시 쓰면 바꾸지 못하고, state가 다르거나 로그인 중 쿠키가 없으면 막는다", async () => {
    const s = setup();
    const start = s.l.start(), q = s.iss.authorize(start.location);
    expect((await s.l.finish(q, value(start.cookie))).ok).toBe(true);
    expect(await s.l.finish(q, value(start.cookie))).toMatchObject({ ok: false, reason: "exchange_failed" });
    const other = s.l.start();
    expect(await s.l.finish(s.iss.authorize(other.location), value(start.cookie))).toMatchObject({ ok: false, reason: "bad_state" });
    expect(await s.l.finish(q, undefined)).toMatchObject({ ok: false, reason: "no_state" });
  });
  it("다른 비밀로 서명했거나 로그인 중 쿠키를 세션으로 내면 세션이 아니다", async () => {
    const s = setup();
    const r = await s.run();
    const session = value(r.cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!);
    const other = login({ clientId: CLIENT, redirectUri: REDIRECT, secret: "t".repeat(32), jwks: s.iss.jwks, exchange: s.iss.exchange, now: () => NOW });
    expect(other.session(session)).toBeUndefined();
    const pending = value(s.l.start().cookie).replace(LOGIN_COOKIE, SESSION_COOKIE);
    expect(s.l.session(pending)).toBeUndefined();
  });
});

describe("HTTP 로그인 길", () => {
  const engine = ENGINES.find((e) => e.name === "pglite")!;
  const iss = fakeIssuer();
  let base = "", serviceKey = "", close: () => Promise<void>, stop: () => void;
  beforeAll(async () => {
    const p = await engine.open();
    await migrate(p.owner);
    const d = door(await p.app());
    await d.createOrg("org-a");
    serviceKey = await d.issueKey({ org: "org-a" }, "svc");
    const l = login({ clientId: CLIENT, redirectUri: REDIRECT, secret: "s".repeat(32), jwks: iss.jwks, exchange: iss.exchange, now: () => NOW });
    const s = httpServer(d, undefined, undefined, l);
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    close = p.close;
    stop = () => s.close();
  });
  afterAll(async () => { stop(); await close(); });

  it("로그인 → 돌아옴 → 세션 쿠키로 구성원이 부르고, 쓰기는 neuron-web 머리가 있어야 한다", async () => {
    const go = await fetch(`${base}/web/auth/login`, { redirect: "manual" });
    expect(go.status).toBe(302);
    const pending = value(go.headers.get("set-cookie")!);
    const back = await fetch(`${base}/web/auth/callback?${iss.authorize(go.headers.get("location")!)}`, { redirect: "manual", headers: { cookie: pending } });
    expect(back.status).toBe(302);
    expect(back.headers.get("location")).toBe("/web");
    const session = value(back.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))!);
    // 번호가 구성원에 이어지기 전에는 부르지 못한다(가입은 걸음 5b). 로그인을 단 서버의 401은 로그인 길을 알린다
    const before = await fetch(`${base}/v1/proposals`, { headers: { cookie: session } });
    expect(before.status).toBe(401);
    expect(await before.json()).toEqual({ error: "이 번호가 이어진 조직·구성원이 없어요", login: "/web/auth/login" });
    const svc = (method: string, path: string, body: unknown) => fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${serviceKey}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await svc("PUT", "/v1/members/han", { kind: "person", roles: [{ role: "edit" }] })).status).toBe(200);
    expect((await svc("PUT", "/v1/members/han/number", { number: PERSON })).status).toBe(200);
    expect((await fetch(`${base}/v1/proposals`, { headers: { cookie: session } })).status).toBe(200);
    const put = (headers: Record<string, string>) => fetch(`${base}/v1/items/note-1`, { method: "PUT", headers: { cookie: session, "content-type": "application/json", ...headers }, body: JSON.stringify({ kind: "note" }) });
    expect((await put({})).status).toBe(401);
    expect((await put({ "neuron-web": "1" })).status).toBe(200);
    const out = await fetch(`${base}/web/auth/logout`, { method: "POST" });
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
  });
  it("틀린 돌아옴은 400이고 로그인 중 쿠키를 지운다", async () => {
    const r = await fetch(`${base}/web/auth/callback?code=x&state=y`, { redirect: "manual" });
    expect(r.status).toBe(400);
    expect(r.headers.get("set-cookie")).toContain(`${LOGIN_COOKIE}=; Path=/web/auth; Max-Age=0`);
  });
});
