/** 확인표 검증: 계약의 네 확인과 kid 다시 읽기를 손으로 만든 확인표로 본다 @intent principle:code.checked-at-boundary@1 */
import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertionVerifier, looksLikeAssertion, PHONE_ISSUER } from "./assertion";

const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { privateKey, jwk: publicKey.export({ format: "jwk" }) as { x: string } };
};
const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(key: ReturnType<typeof pair>, kid: string, body: Record<string, unknown>, alg = "EdDSA") {
  const hp = `${enc({ alg, typ: "JWT", kid })}.${enc(body)}`;
  return `${hp}.${sign(null, Buffer.from(hp), key.privateKey).toString("base64url")}`;
}
const NOW = 1_800_000_000_000;
const base = { iss: PHONE_ISSUER, aud: "neuron-staging", sub: "0123456789abcdef", sub_kind: "agent", scope: "write", iat: NOW / 1000, exp: NOW / 1000 + 300, jti: "j1" };

function setup() {
  const a = pair(), b = pair();
  const served = [{ kty: "OKP", crv: "Ed25519", kid: "ka", x: a.jwk.x }];
  let reads = 0, t = NOW;
  const check = assertionVerifier({ aud: "neuron-staging", now: () => t, jwks: async () => { reads++; return { keys: served }; } });
  return { a, b, served, check, reads: () => reads, at: (ms: number) => { t = ms; } };
}

describe("전화망 확인표", () => {
  it("맞는 확인표는 번호·종류·scope를 낸다. sub_kind가 없으면 사람", async () => {
    const s = setup();
    expect(await s.check(token(s.a, "ka", base))).toEqual({ ok: true, who: { number: "0123456789abcdef", kind: "agent", scope: "write" } });
    const { sub_kind: _k, ...bare } = base;
    expect(await s.check(token(s.a, "ka", { ...bare, scope: "read" }))).toEqual({ ok: true, who: { number: "0123456789abcdef", kind: "person", scope: "read" } });
  });
  it("conv 칸은 대화 id 모양일 때만 표에 실리고, 틀린 모양은 막는다", async () => {
    const s = setup();
    expect(await s.check(token(s.a, "ka", { ...base, conv: "2e744b524d13dad344dc" }))).toEqual({ ok: true, who: { number: "0123456789abcdef", kind: "agent", scope: "write", conv: "2e744b524d13dad344dc" } });
    expect(await s.check(token(s.a, "ka", { ...base, conv: "x" }))).toEqual({ ok: false, reason: "bad_conv" });
    expect(await s.check(token(s.a, "ka", { ...base, conv: 7 }))).toEqual({ ok: false, reason: "bad_conv" });
  });
  it("peer 칸은 conv와 함께, 번호 모양이고 자기 번호가 아닐 때만 표에 실린다", async () => {
    const s = setup();
    const conv = "2e744b524d13dad344dc", peer = "fedcba9876543210";
    expect(await s.check(token(s.a, "ka", { ...base, conv, peer }))).toEqual({ ok: true, who: { number: "0123456789abcdef", kind: "agent", scope: "write", conv, peer } });
    expect(await s.check(token(s.a, "ka", { ...base, peer }))).toEqual({ ok: false, reason: "bad_peer" });
    expect(await s.check(token(s.a, "ka", { ...base, conv, peer: "x" }))).toEqual({ ok: false, reason: "bad_peer" });
    expect(await s.check(token(s.a, "ka", { ...base, conv, peer: "0123456789abcdef" }))).toEqual({ ok: false, reason: "bad_peer" });
  });
  it("서명·발급자·받는 이름·기한·알고리즘·번호·scope가 어긋나면 그 까닭으로 막는다", async () => {
    const s = setup();
    const bad = async (t: string) => ((await s.check(t)) as { reason: string }).reason;
    expect(await bad(token(s.b, "ka", base))).toBe("bad_signature");
    expect(await bad(token(s.a, "ka", { ...base, iss: "https://evil" }))).toBe("bad_iss");
    expect(await bad(token(s.a, "ka", { ...base, aud: "gravitor" }))).toBe("bad_aud");
    expect(await bad(token(s.a, "ka", { ...base, exp: NOW / 1000 }))).toBe("expired");
    expect(await bad(token(s.a, "ka", base, "HS256"))).toBe("bad_alg");
    expect(await bad(token(s.a, "ka", { ...base, sub: "../x" }))).toBe("bad_sub");
    expect(await bad(token(s.a, "ka", { ...base, sub_kind: "robot" }))).toBe("bad_sub");
    expect(await bad(token(s.a, "ka", { ...base, scope: "admin" }))).toBe("bad_scope");
    // 로그인 id_token 꼴(scope 없음, nonce): 같은 열쇠·iss·aud라도 확인표로 받지 않는다
    const { scope: _s, jti: _j, ...idToken } = base;
    expect(await bad(token(s.a, "ka", { ...idToken, sub_kind: "human", nonce: "n1" }))).toBe("no_scope");
    expect(await bad(token(s.a, "ka", { ...base, scope: "" }))).toBe("no_scope");
    expect(await bad("a.b.c")).toBe("bad_form");
    expect(looksLikeAssertion("nk_abcdefghijklmnopqrstuvwxyz012345")).toBe(false);
  });
  it("orgs 칸은 있을 때만 내고(없으면 모름), 모양이 틀리면 막는다", async () => {
    const s = setup();
    const orgs = [{ id: "e1", role: "owner", members_rev: 3 }];
    expect(await s.check(token(s.a, "ka", { ...base, orgs }))).toMatchObject({ ok: true, who: { orgs } });
    expect(await s.check(token(s.a, "ka", { ...base, orgs: [] }))).toMatchObject({ ok: true, who: { orgs: [] } });
    expect(await s.check(token(s.a, "ka", { ...base, orgs: [{ id: "e1" }] }))).toEqual({ ok: false, reason: "bad_orgs" });
  });
  it("모르는 kid면 JWKS를 다시 읽어 새 키를 받되, 짧은 사이에 두 번은 읽지 않는다", async () => {
    const s = setup();
    await s.check(token(s.a, "ka", base));
    expect(s.reads()).toBe(1);
    s.served.push({ kty: "OKP", crv: "Ed25519", kid: "kb", x: s.b.jwk.x });
    s.at(NOW + 1000);
    expect((await s.check(token(s.b, "kb", base))).ok).toBe(false);
    expect(s.reads()).toBe(1);
    s.at(NOW + 31_000);
    expect((await s.check(token(s.b, "kb", { ...base, exp: (NOW + 60_000) / 1000 }))).ok).toBe(true);
    expect(s.reads()).toBe(2);
    expect(((await s.check(token(s.b, "kz", base))) as { reason: string }).reason).toBe("unknown_kid");
  });
});
