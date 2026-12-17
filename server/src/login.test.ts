/** 사람 로그인: 가짜 발급자(PKCE·code 한 번·EdDSA id_token)로 돌아옴의 확인과 세션 쿠키로 부르기를 본다 @intent principle:code.checked-at-boundary@1 */
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { PHONE_ISSUER } from "./assertion";
import { door } from "./door";
import { httpServer } from "./http";
import { AGENTS_COOKIE, authorizeUrl, login, LOGIN_COOKIE, SESSION_COOKIE, type TokenExchange, type UserInfo } from "./login";
import { migrate } from "./migrate";

const NOW = 1_800_000_000_000, PERSON = "0123456789abcdef", CLIENT = "neuron-web", REDIRECT = "https://neuron.swdid.app/web/auth/callback";
const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** 가짜 발급자: authorize가 code를 내고, token이 PKCE를 맞대 code를 한 번만 바꾼다. claims로 id_token 칸을 바꿔 본다 */
function fakeIssuer() {
  const good = generateKeyPairSync("ed25519"), evil = generateKeyPairSync("ed25519");
  const jwk = good.publicKey.export({ format: "jwk" }) as { x: string };
  const codes = new Map<string, { challenge: string; nonce: string; scope: string; used: boolean }>();
  /** access_token → 그 사람(agents scope로 받은 것만 userinfo를 연다) */
  const tokens = new Map<string, string>();
  let claims: Record<string, unknown> = {}, key = good.privateKey, n = 0, owned: Record<string, unknown[]> = {}, infoSub: string | undefined, orgs: unknown;
  const idToken = (body: Record<string, unknown>) => {
    const hp = `${enc({ alg: "EdDSA", typ: "JWT", kid: "k1" })}.${enc(body)}`;
    return `${hp}.${sign(null, Buffer.from(hp), key).toString("base64url")}`;
  };
  const exchange: TokenExchange = async (f) => {
    const c = codes.get(f.code!);
    if (!c || c.used || f.client_id !== CLIENT || f.redirect_uri !== REDIRECT) return { status: 400, body: { error: "invalid_grant" } };
    if (createHash("sha256").update(f.code_verifier!).digest("base64url") !== c.challenge) return { status: 400, body: { error: "invalid_grant" } };
    c.used = true;
    const body = { iss: PHONE_ISSUER, aud: CLIENT, sub: PERSON, sub_kind: "human", nonce: c.nonce, iat: NOW / 1000, exp: NOW / 1000 + 300, ...claims };
    const access = `at-${f.code}`;
    if (c.scope.split(" ").some((x) => x === "agents" || x === "orgs")) tokens.set(access, body.sub as string);
    return { status: 200, body: { id_token: idToken(body), access_token: access } };
  };
  /** userinfo: agents를 받은 토큰만 열고, 그 사람이 주인인 에이전트를 준다 */
  const userinfo: UserInfo = async (t) => {
    const sub = tokens.get(t);
    if (!sub) return { status: 401, body: { error: "invalid_token" } };
    return { status: 200, body: { sub: infoSub ?? sub, agents: owned[sub] ?? [], ...(orgs !== undefined ? { orgs } : {}) } };
  };
  return {
    exchange,
    userinfo,
    jwks: async () => ({ keys: [{ kty: "OKP", crv: "Ed25519", kid: "k1", x: jwk.x }] }),
    /** 사람이 authorize에서 허락한 셈: 돌아올 주소의 물음 */
    authorize(location: string): URLSearchParams {
      const u = new URL(location);
      expect(`${u.origin}${u.pathname}`).toBe(authorizeUrl(PHONE_ISSUER));
      expect(u.searchParams.get("code_challenge_method")).toBe("S256");
      const code = `c${++n}`;
      codes.set(code, { challenge: u.searchParams.get("code_challenge")!, nonce: u.searchParams.get("nonce")!, scope: u.searchParams.get("scope")!, used: false });
      return new URLSearchParams({ code, state: u.searchParams.get("state")! });
    },
    set(c: Record<string, unknown>) { claims = c; },
    /** 사람마다 번호 망의 에이전트 목록 */
    own(sub: string, agents: unknown[]) { owned[sub] = agents; },
    /** userinfo가 다른 사람의 sub를 답하게 한다(어긋난 답) */
    lie(sub: string | undefined) { infoSub = sub; },
    /** userinfo의 orgs 칸(undefined면 칸 없음) */
    orgs(v: unknown) { orgs = v; },
    forge() { key = evil.privateKey; },
  };
}
const value = (setCookie: string) => setCookie.split(";")[0]!;

function setup() {
  const iss = fakeIssuer();
  const l = login({ clientId: CLIENT, redirectUri: REDIRECT, secret: "s".repeat(32), jwks: iss.jwks, exchange: iss.exchange, userinfo: iss.userinfo, now: () => NOW });
  /** 시작 → 허락 → 돌아옴 */
  const run = async (o: { agents?: boolean } = {}) => {
    const s = l.start(o);
    return l.finish(iss.authorize(s.location), value(s.cookie));
  };
  return { iss, l, run };
}

describe("사람 로그인 돌아옴", () => {
  it("userinfo의 orgs 줄을 낸다: 칸이 없거나 모양이 틀리거나 다른 사람이면 모름(없음)이고 로그인은 막지 않는다", async () => {
    const s = setup();
    s.iss.orgs([{ id: "o_1", role: "owner", members_rev: 7 }]);
    expect(await s.run()).toMatchObject({ ok: true, orgs: [{ id: "o_1", role: "owner", members_rev: 7 }] });
    s.iss.orgs([]);
    expect(await s.run()).toMatchObject({ ok: true, orgs: [] });
    for (const bad of [undefined, [{ id: "o_1", role: "edit", members_rev: 7 }]]) {
      s.iss.orgs(bad);
      const r = await s.run();
      expect(r.ok && "orgs" in r).toBe(false);
      expect(r.ok).toBe(true);
    }
    s.iss.orgs([{ id: "o_1", role: "owner", members_rev: 7 }]);
    s.iss.lie("9999999999999999");
    const other = await s.run();
    expect(other.ok && "orgs" in other).toBe(false);
  });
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
  it("에이전트 목록 로그인은 agents scope를 청하고, 그 사람의 목록을 세션과 묶인 쿠키에 싣는다. 어긋난 userinfo는 막는다", async () => {
    const s = setup();
    expect(new URL(s.l.start().location).searchParams.get("scope")).toBe("openid orgs");
    expect(new URL(s.l.start({ agents: true }).location).searchParams.get("scope")).toBe("openid agents orgs");
    // 평소 로그인은 목록 쿠키를 싣지 않는다
    expect((await s.run()).cookies.some((c) => c.startsWith(`${AGENTS_COOKIE}=`))).toBe(false);
    s.iss.own(PERSON, [{ number: "aaaaaaaaaaaaaaaa", name: "리뷰 봇", listed: true }, { number: "bbbbbbbbbbbbbbbb", name: "svc", listed: false }]);
    const r = await s.run({ agents: true });
    expect(r.ok && r.agents).toBe(true);
    const header = r.cookies.map(value).join("; ");
    expect(s.l.agents(header)).toEqual({ agents: [{ number: "aaaaaaaaaaaaaaaa", name: "리뷰 봇", listed: true }, { number: "bbbbbbbbbbbbbbbb", name: "svc", listed: false }] });
    // 다른 사람의 세션과 함께 내면 목록이 아니다
    s.iss.set({ sub: "9999999999999999" });
    const other = await s.run();
    const otherSession = value(other.cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!);
    expect(s.l.agents(`${otherSession}; ${value(r.cookies.find((c) => c.startsWith(`${AGENTS_COOKIE}=`))!)}`)).toBeUndefined();
    s.iss.set({});
    // userinfo가 다른 사람을 답하거나 모양이 틀리면 막는다
    s.iss.lie("9999999999999999");
    expect(await s.run({ agents: true })).toMatchObject({ ok: false, reason: "bad_userinfo" });
    s.iss.lie(undefined);
    s.iss.own(PERSON, [{ number: "xyz", name: "틀림", listed: true }]);
    expect(await s.run({ agents: true })).toMatchObject({ ok: false, reason: "bad_userinfo" });
    // userinfo를 달지 않은 로그인은 목록 로그인을 시작하지 않는다
    const bare = login({ clientId: CLIENT, redirectUri: REDIRECT, secret: "s".repeat(32), jwks: s.iss.jwks, exchange: s.iss.exchange, now: () => NOW });
    expect(bare.agentsOn).toBe(false);
    expect(() => bare.start({ agents: true })).toThrow();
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
    const l = login({ clientId: CLIENT, redirectUri: REDIRECT, secret: "s".repeat(32), jwks: iss.jwks, exchange: iss.exchange, userinfo: iss.userinfo, now: () => NOW });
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
    expect(await before.json()).toEqual({ error: "이 번호가 이어진 조직·구성원이 없어요", login: "/web/auth/login", found: "/web/auth/org" });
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
  /** 번호 sub로 로그인한 세션 쿠키 */
  const sessionOf = async (sub: string) => {
    iss.set({ sub });
    const go = await fetch(`${base}/web/auth/login`, { redirect: "manual" });
    const back = await fetch(`${base}/web/auth/callback?${iss.authorize(go.headers.get("location")!)}`, { redirect: "manual", headers: { cookie: value(go.headers.get("set-cookie")!) } });
    iss.set({});
    return value(back.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))!);
  };
  it("어느 조직에도 없는 번호는 새 조직을 하나 만들어 그 주인으로 읽고 쓰며, 남의 조직은 열지 못한다", async () => {
    const stranger = "fedcba9876543210";
    const svc = { authorization: `Bearer ${serviceKey}`, "content-type": "application/json" };
    expect((await fetch(`${base}/v1/items/secret-1`, { method: "PUT", headers: svc, body: JSON.stringify({ kind: "note", line: "org-a 것" }) })).status).toBe(200);
    const session = await sessionOf(stranger);
    const found = (headers: Record<string, string>, name: unknown = "회사") => fetch(`${base}/web/auth/org`, { method: "POST", headers: { cookie: session, "content-type": "application/json", ...headers }, body: JSON.stringify({ name }) });
    // 다른 사이트의 폼(머리 없음)·로그인 없음·이상한 이름은 만들지 못한다
    expect((await found({})).status).toBe(403);
    expect((await fetch(`${base}/web/auth/org`, { method: "POST", headers: { "neuron-web": "1" }, body: "{}" })).status).toBe(401);
    expect((await found({ "neuron-web": "1" }, "a\nb")).status).toBe(409);
    const made = await found({ "neuron-web": "1" });
    expect(made.status).toBe(201);
    const { org } = (await made.json()) as { org: string };
    expect(org).toMatch(/^o-[0-9a-f]{12}$/);
    const read = (path: string, headers: Record<string, string> = {}) => fetch(`${base}${path}`, { headers: { cookie: session, ...headers } });
    // 새 조직은 비어 있고, 남의 항목은 없는 것과 같이 막힌다
    expect(await (await read("/v1/index")).json()).toEqual({ lines: [] });
    // 머리와 첫 길은 서버가 낸다: 조직 이름·나·주인, 할 일 셋은 아직 하나도 안 했다
    expect(await (await read("/v1/me")).json()).toEqual({
      org: { id: org, name: "회사", emer: null }, who: "owner", kind: "person", role: "owner", roles: [{ scope: "", role: "owner" }],
      first: [{ id: "items", done: false }, { id: "agent", done: false }, { id: "people", done: false }],
      give: ["admin", "edit", "read"], propose: true,
      // 스스로 만든 조직은 개인 무료 플랜으로 시작하고, 만든 사람 하나가 사람 자리 하나를 쓴다
      plan: { id: "free", name: "개인 무료", known: true, reached: [], lines: [
        { id: "people", used: 1, limit: 3, reached: false }, { id: "agentKeys", used: 0, limit: 5, reached: false },
        { id: "items", used: 0, limit: 1000, reached: false }, { id: "renders", used: 0, limit: 5000, reached: false }] },
      // 주인인 사람은 조직을 내보내고 지울 수 있다
      acts: { export: true, erase: true },
    });
    expect((await read("/v1/items/secret-1")).status).toBe(403);
    expect((await read("/v1/index", { "neuron-org": "org-a" })).status).toBe(401);
    // 주인이라 쓴다(자기 조직 안에서만)
    expect((await fetch(`${base}/v1/items/mine-1`, { method: "PUT", headers: { cookie: session, "neuron-web": "1", "content-type": "application/json" }, body: JSON.stringify({ kind: "note" }) })).status).toBe(200);
    expect(((await (await fetch(`${base}/v1/index`, { headers: { authorization: `Bearer ${serviceKey}` } })).json()) as { lines: { id: string }[] }).lines.map((l) => l.id)).not.toContain("mine-1");
    // 항목이 생기면 첫 할 일이 체크된다(저장한 표시가 아니라 있는 항목에서)
    expect(((await (await read("/v1/me")).json()) as { first: { id: string; done: boolean }[] }).first.map((s) => s.done)).toEqual([true, false, false]);
    // 번호 하나에 스스로 만든 조직은 하나까지, 이미 이어진 번호는 만들지 못한다
    expect((await found({ "neuron-web": "1" }, "또")).status).toBe(409);
    const member = await sessionOf(PERSON);
    expect((await fetch(`${base}/web/auth/org`, { method: "POST", headers: { cookie: member, "neuron-web": "1", "content-type": "application/json" }, body: JSON.stringify({ name: "x" }) })).status).toBe(409);
  });
  it("주인이 낮은 역할로 초대하고, 로그인한 사람이 초대 글로 그 계정이 되며, 받은·거둔 초대는 다시 못 쓴다", async () => {
    const owner = await sessionOf("1111111111111111");
    const web = (session: string, method: string, path: string, body?: unknown, h: Record<string, string> = {}) =>
      fetch(`${base}${path}`, { method, headers: { cookie: session, "neuron-web": "1", "content-type": "application/json", ...h }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const { org } = (await (await web(owner, "POST", "/web/auth/org", { name: "팀" })).json()) as { org: string };
    // 주인은 주인을 줄 수 없고, 모양이 아닌 이름·이미 있는 구성원은 막힌다
    expect((await web(owner, "POST", "/v1/invites", { who: "minji", role: "owner" })).status).toBe(409);
    expect((await web(owner, "POST", "/v1/invites", { who: "Min Ji", role: "edit" })).status).toBe(409);
    expect((await web(owner, "POST", "/v1/invites", { who: "owner", role: "edit" })).status).toBe(409);
    const made = await web(owner, "POST", "/v1/invites", { who: "minji", role: "edit" });
    expect(made.status).toBe(201);
    const { token, invite } = (await made.json()) as { token: string; invite: { id: string; state: string; expiresAt: string } };
    expect(token).toMatch(/^ni_/);
    expect(invite.state).toBe("open");
    expect(new Date(invite.expiresAt).getTime() - Date.now()).toBeGreaterThan(6 * 86_400_000);
    expect(((await (await web(owner, "GET", "/v1/invites")).json()) as { invites: { who: string; state: string }[] }).invites.map((i) => [i.who, i.state])).toEqual([["minji", "open"]]);
    // 받는 쪽: 머리 없는 폼·틀린 글은 막히고, 맞는 글이면 minji(고치기)로 든다
    const guest = await sessionOf("2222222222222222");
    expect((await fetch(`${base}/web/auth/invite`, { method: "POST", headers: { cookie: guest }, body: JSON.stringify({ token }) })).status).toBe(403);
    expect((await web(guest, "POST", "/web/auth/invite", { token: "ni_x" })).status).toBe(409);
    const took = await web(guest, "POST", "/web/auth/invite", { token });
    expect(await took.json()).toEqual({ ok: true, org, who: "minji" });
    const meOf = async (session: string) => (await (await fetch(`${base}/v1/me`, { headers: { cookie: session } })).json()) as { who: string; role: string; give: string[]; first: { done: boolean }[] };
    expect(await meOf(guest)).toMatchObject({ who: "minji", role: "edit", give: [] });
    expect((await web(guest, "GET", "/v1/invites")).status).toBe(409);
    expect((await meOf(owner)).first.map((s) => s.done)).toEqual([false, false, true]);
    expect(await (await web(guest, "GET", "/v1/members")).json()).toEqual({ members: [{ who: "minji", kind: "person", role: "edit", number: "2222222222222222" }, { who: "owner", kind: "person", role: "owner", number: "1111111111111111" }] });
    // 받은 초대는 다시 못 받는다
    expect(((await (await web(await sessionOf("3333333333333333"), "POST", "/web/auth/invite", { token })).json()) as { reason: string }).reason).toBe("이미 받은 초대예요");
    // 거둔 초대는 받지 못하고, 거둔 것을 또 거두지 못한다
    const second = (await (await web(owner, "POST", "/v1/invites", { who: "jun", role: "read" })).json()) as { token: string; invite: { id: string } };
    const revoked = await web(owner, "DELETE", `/v1/invites/${second.invite.id}`);
    expect(((await revoked.json()) as { invite: { state: string } }).invite.state).toBe("revoked");
    expect((await web(owner, "DELETE", `/v1/invites/${second.invite.id}`)).status).toBe(409);
    expect(((await (await web(await sessionOf("3333333333333333"), "POST", "/web/auth/invite", { token: second.token })).json()) as { reason: string }).reason).toBe("거둔 초대예요");
    // 이미 다른 조직(org-a의 han)에 든 번호도 받을 수 있고, 그 뒤로는 든 조직들을 알려 고르게 한다
    const third = (await (await web(owner, "POST", "/v1/invites", { who: "han", role: "admin" })).json()) as { token: string };
    const han = await sessionOf(PERSON);
    expect((await web(han, "POST", "/web/auth/invite", { token: third.token })).status).toBe(200);
    const both = await fetch(`${base}/v1/me`, { headers: { cookie: han } });
    expect(both.status).toBe(401);
    expect(((await both.json()) as { orgs: { id: string; name: string | null }[] }).orgs).toEqual(expect.arrayContaining([{ id: "org-a", name: null }, { id: org, name: "팀" }]));
    expect(await (await fetch(`${base}/v1/me`, { headers: { cookie: han, "neuron-org": org } })).json()).toMatchObject({ who: "han", role: "admin", give: ["edit", "read"] });
  });
  it("주인이 웹에서 에이전트를 잇고 열쇠를 한 번 받으며, 끊은 열쇠는 곧바로 막힌다(걸음 5g)", async () => {
    const owner = await sessionOf("4444444444444444");
    const web = (session: string, method: string, path: string, body?: unknown) =>
      fetch(`${base}${path}`, { method, headers: { cookie: session, "neuron-web": "1", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const bearer = (k: string, path: string) => fetch(`${base}${path}`, { headers: { authorization: `Bearer ${k}` } });
    const { org } = (await (await web(owner, "POST", "/web/auth/org", { name: "에이전트 팀" })).json()) as { org: string };
    // 주인 역할은 못 주고, 모양이 아닌 이름·이미 있는 구성원은 막힌다
    expect((await web(owner, "POST", "/v1/agents", { who: "bot", role: "owner" })).status).toBe(409);
    expect((await web(owner, "POST", "/v1/agents", { who: "Bot A", role: "edit" })).status).toBe(409);
    expect((await web(owner, "POST", "/v1/agents", { who: "owner", role: "edit" })).status).toBe(409);
    const made = await web(owner, "POST", "/v1/agents", { who: "bot", role: "edit" });
    expect(made.status).toBe(201);
    const first = (await made.json()) as { agent: unknown; key: string; keyId: string };
    expect(first.agent).toEqual({ who: "bot", kind: "agent", role: "edit" });
    expect(first.key).toMatch(/^nk_/);
    // 받은 열쇠로 그 에이전트가 부른다
    expect(await (await bearer(first.key, "/v1/me")).json()).toMatchObject({ org: { id: org }, who: "bot", kind: "agent", role: "edit", give: [], acts: { export: false, erase: false } });
    expect((await web(owner, "GET", "/v1/me").then((r) => r.json()) as { first: { id: string; done: boolean }[] }).first.find((s) => s.id === "agent")?.done).toBe(true);
    // 열쇠를 더 내고, 목록에는 원문 없이 둘이 보인다. 사람의 열쇠는 웹에서 내지 않는다
    const more = (await (await web(owner, "POST", "/v1/members/bot/keys")).json()) as { key: string; keyId: string };
    expect(more.key).toMatch(/^nk_/);
    expect((await web(owner, "POST", "/v1/members/owner/keys")).status).toBe(409);
    const listed = (await (await web(owner, "GET", "/v1/keys")).json()) as { keys: { id: string; who: string; revokedAt: string | null }[] };
    expect(listed.keys.map((k) => [k.id, k.who, k.revokedAt]).sort()).toEqual([[first.keyId, "bot", null], [more.keyId, "bot", null]].sort());
    expect(JSON.stringify(listed)).not.toContain(first.key);
    // 끊은 열쇠는 곧바로 막히고 다른 열쇠는 그대로, 또 끊지 못한다
    const cut = await web(owner, "DELETE", `/v1/keys/${first.keyId}`);
    expect(((await cut.json()) as { key: { revokedAt: string | null } }).key.revokedAt).not.toBeNull();
    expect((await bearer(first.key, "/v1/me")).status).toBe(401);
    expect((await bearer(more.key, "/v1/me")).status).toBe(200);
    expect((await web(owner, "DELETE", `/v1/keys/${first.keyId}`)).status).toBe(409);
    // 고치기 역할의 에이전트는 에이전트를 잇거나 열쇠를 보지 못한다
    const asBot = (method: string, path: string, body?: unknown) => fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${more.key}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    expect((await asBot("POST", "/v1/agents", { who: "bot2", role: "read" })).status).toBe(409);
    expect((await asBot("GET", "/v1/keys")).status).toBe(409);
    expect((await asBot("POST", "/v1/members/bot/keys")).status).toBe(409);
    expect((await asBot("DELETE", `/v1/keys/${more.keyId}`)).status).toBe(409);
  });
  it("주인이 번호 망의 내 에이전트를 골라 번호로 잇고(열쇠 없음), 열쇠로 이었던 같은 에이전트는 번호를 더해 하나로 합친다", async () => {
    const OWNER = "6666666666666666", A = "aaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbb", C = "cccccccccccccccc";
    iss.own(OWNER, [{ number: A, name: "리뷰 봇", listed: true }, { number: B, name: "keeper", listed: true }]);
    const plain = await sessionOf(OWNER);
    const web = (cookie: string, method: string, path: string, body?: unknown) =>
      fetch(`${base}${path}`, { method, headers: { cookie, "neuron-web": "1", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    await web(plain, "POST", "/web/auth/org", { name: "번호 팀" });
    // 목록을 받기 전에는 목록이 없고, 받으러 갈 길을 알린다
    expect(await (await web(plain, "GET", "/v1/agents/owned")).json()).toEqual({ agents: null, linked: [{ number: OWNER, who: "owner" }], pick: "/web/auth/login?agents=1" });
    // 목록 로그인: agents scope로 다녀오면 사람 화면으로 돌아오고 목록 쿠키가 실린다
    iss.set({ sub: OWNER });
    const go = await fetch(`${base}/web/auth/login?agents=1`, { redirect: "manual" });
    expect(new URL(go.headers.get("location")!).searchParams.get("scope")).toBe("openid agents orgs");
    const back = await fetch(`${base}/web/auth/callback?${iss.authorize(go.headers.get("location")!)}`, { redirect: "manual", headers: { cookie: value(go.headers.get("set-cookie")!) } });
    iss.set({});
    expect(back.headers.get("location")).toBe("/web#/people");
    const cookie = back.headers.getSetCookie().map(value).join("; ");
    expect(((await (await web(cookie, "GET", "/v1/agents/owned")).json()) as { agents: unknown }).agents).toEqual([{ number: A, name: "리뷰 봇", listed: true }, { number: B, name: "keeper", listed: true }]);
    // 고른 번호로 잇는다: 열쇠는 내지 않는다. 내 목록에 없는 번호·이미 이어진 번호는 막는다
    const made = await web(cookie, "POST", "/v1/agents", { number: A, who: "review-bot", role: "edit" });
    expect(made.status).toBe(201);
    expect(await made.json()).toEqual({ ok: true, agent: { who: "review-bot", kind: "agent", role: "edit", number: A }, joined: false });
    expect((await web(cookie, "POST", "/v1/agents", { number: C, who: "other", role: "edit" })).status).toBe(409);
    expect(((await (await web(cookie, "POST", "/v1/agents", { number: A, who: "again", role: "edit" })).json()) as { reason: string }).reason).toBe("이 번호는 이미 구성원 review-bot로 이어져 있어요");
    // 목록 쿠키 없이(평소 세션) 번호로 잇지 못한다
    expect((await web(plain, "POST", "/v1/agents", { number: B, who: "keeper", role: "admin" })).status).toBe(409);
    // 열쇠로 이었던 keeper에 B를 고르면 새로 만들지 않고 번호를 더한다(역할 그대로)
    expect((await web(cookie, "POST", "/v1/agents", { who: "keeper", role: "admin" })).status).toBe(201);
    expect(await (await web(cookie, "POST", "/v1/agents", { number: B, who: "keeper", role: "read" })).json()).toEqual({ ok: true, agent: { who: "keeper", kind: "agent", role: "admin", number: B }, joined: true });
    // 사람 구성원에는 잇지 못한다
    expect(((await (await web(cookie, "POST", "/v1/agents", { number: B, who: "owner", role: "edit" })).json()) as { ok: boolean }).ok).toBe(false);
    expect(await (await web(cookie, "GET", "/v1/members")).json()).toEqual({ members: [
      { who: "owner", kind: "person", role: "owner", number: OWNER },
      { who: "keeper", kind: "agent", role: "admin", number: B },
      { who: "review-bot", kind: "agent", role: "edit", number: A },
    ] });
    expect(((await (await web(cookie, "GET", "/v1/agents/owned")).json()) as { linked: unknown }).linked).toEqual([{ number: B, who: "keeper" }, { number: OWNER, who: "owner" }, { number: A, who: "review-bot" }]);
    // 번호로 이은 에이전트에는 열쇠가 없다
    expect(((await (await web(cookie, "GET", "/v1/keys")).json()) as { keys: { who: string }[] }).keys.map((k) => k.who)).toEqual(["keeper"]);
  });
  it("웹에서 고치기·더하기는 제안이 되고, 서버가 정한 차례(you)대로 받거나 돌려보낸다(걸음 5c)", async () => {
    const owner = await sessionOf("5555555555555555");
    const web = (session: string, method: string, path: string, body?: unknown) =>
      fetch(`${base}${path}`, { method, headers: { cookie: session, "neuron-web": "1", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    await web(owner, "POST", "/web/auth/org", { name: "제안 팀" });
    expect(((await (await web(owner, "GET", "/v1/me")).json()) as { propose: boolean }).propose).toBe(true);
    const { key } = (await (await web(owner, "POST", "/v1/agents", { who: "keeper", role: "admin" })).json()) as { key: string };
    const bot = (method: string, path: string, body?: unknown) => fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    type Row = { proposal: { id: string }; turn: { waitingOn: string[] }; you: { vote: boolean; onBehalf: boolean; why: string | null } };
    const list = async (call: typeof bot, mine = false) => ((await (await call("GET", `/v1/proposals${mine ? "?mine=1" : ""}`)).json()) as { proposals: Row[] }).proposals;
    // 주인이 웹에서 더하기를 내면 바로 쓰지 않고 기다린다. 주인은 자기 제안을 정하지 못하고, 관리 에이전트의 차례다
    const add = (await (await web(owner, "POST", "/v1/proposals", { action: "add", item: { id: "rule:one", kind: "rule", line: "하나", body: { why: "까닭" } }, origin: { kind: "hand" } })).json()) as { id: string; turn: { state: string } };
    expect(add.turn.state).toBe("waiting");
    expect((await web(owner, "GET", "/v1/items/rule:one")).status).not.toBe(200);
    expect((await list(web.bind(null, owner) as typeof bot)).map((x) => [x.proposal.id, x.you])).toEqual([[add.id, { vote: false, onBehalf: false, why: "제안한 쪽은 그 제안의 승인자로 세지 않아요" }]]);
    expect((await list(bot, true)).map((x) => [x.proposal.id, x.turn.waitingOn, x.you])).toEqual([[add.id, ["keeper"], { vote: true, onBehalf: false, why: null }]]);
    expect((await web(owner, "POST", `/v1/proposals/${add.id}/votes`, { decision: "approve", onBehalf: true })).status).toBe(409);
    expect(((await (await bot("POST", `/v1/proposals/${add.id}/votes`, { decision: "approve" })).json()) as { turn: { state: string } }).turn.state).toBe("accepted");
    expect(((await (await web(owner, "GET", "/v1/items/rule:one")).json()) as { item: { line: string; body: unknown } }).item).toMatchObject({ line: "하나", body: { why: "까닭" } });
    // 에이전트가 고치기를 내면 주인의 차례: 돌려보내면 항목은 그대로이고 열린 제안에서 빠진다
    const edit = (await (await bot("POST", "/v1/proposals", { action: "edit", item: { id: "rule:one", kind: "rule", line: "둘", body: {} }, origin: { kind: "hand" } })).json()) as { id: string };
    const got = (await (await web(owner, "GET", `/v1/proposals/${edit.id}`)).json()) as { you: Row["you"] };
    expect(got.you).toEqual({ vote: true, onBehalf: true, why: null });
    expect(((await (await bot("GET", `/v1/proposals/${edit.id}`)).json()) as { you: Row["you"] }).you.vote).toBe(false);
    expect(((await (await web(owner, "POST", `/v1/proposals/${edit.id}/votes`, { decision: "reject", why: "아직" })).json()) as { turn: { state: string } }).turn.state).toBe("rejected");
    expect(((await (await web(owner, "GET", "/v1/items/rule:one")).json()) as { item: { line: string } }).item.line).toBe("하나");
    expect(await list(bot)).toEqual([]);
    // 정책 고치기도 제안: 주인 줄이라 다른 주인이 없으면 제안한 주인이 혼자 정하고(바닥 3의 예외), 사건 기록에 혼자 정함이 남는다
    const lines = [{ id: "default", match: {}, steps: [] }, { id: "default-policy", match: { actions: ["policy"] }, steps: [{ approvers: { role: "owner" }, need: 1 }] }];
    const pol = (await (await web(owner, "POST", "/v1/proposals", { action: "policy", scope: "", lines, origin: { kind: "hand" } })).json()) as { id: string; turn: { state: string; waitingOn: string[]; solo?: boolean } };
    const me = ((await (await web(owner, "GET", "/v1/me")).json()) as { who: string }).who;
    expect([pol.turn.state, pol.turn.waitingOn, pol.turn.solo]).toEqual(["waiting", [me], true]);
    expect(((await (await web(owner, "GET", `/v1/proposals/${pol.id}`)).json()) as { you: Row["you"] }).you).toEqual({ vote: true, onBehalf: false, why: null, solo: true });
    expect((await web(owner, "POST", `/v1/proposals/${pol.id}/votes`, { decision: "approve", onBehalf: true })).status).toBe(409);
    expect(((await (await web(owner, "POST", `/v1/proposals/${pol.id}/votes`, { decision: "approve" })).json()) as { turn: { state: string } }).turn.state).toBe("accepted");
    const events = ((await (await web(owner, "GET", "/v1/events")).json()) as { events: { kind: string; proposal: string; data: { who?: string } }[] }).events;
    expect(events.filter((e) => e.proposal === pol.id && e.kind === "solo").map((e) => e.data.who)).toEqual([me]);
  });
  it("틀린 돌아옴은 400이고 로그인 중 쿠키를 지운다", async () => {
    const r = await fetch(`${base}/web/auth/callback?code=x&state=y`, { redirect: "manual" });
    expect(r.status).toBe(400);
    expect(r.headers.get("set-cookie")).toContain(`${LOGIN_COOKIE}=; Path=/web/auth; Max-Age=0`);
  });
});
