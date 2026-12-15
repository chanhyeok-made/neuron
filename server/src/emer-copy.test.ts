/**
 * 조직 정본 걸음 4: 확인표 orgs 줄로 사본 맞추기(없음·빈 목록·줄에 없음·판 다름)와 주인 판정 때 읽기(대리 주인·읽기 실패·표 없음은 막음, 404·410).
 * Emer 읽기는 가짜 포트다
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { beforeEach, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import type { Asserted } from "./assertion";
import { door, NO_ORG } from "./door";
import { GONE, NOT_NOW } from "./emer-copy";
import type { EmerMember, OrgClaim, OrgRead } from "./emer-org";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
const N1 = "0123456789abcdef", N2 = "1111111111111111", N3 = "2222222222222222", TOK = "a.b.c";
let d: ReturnType<typeof door>, org: string, reads: number, next: OrgRead;
const emer = (rev: number, members: EmerMember[]): OrgRead => ({ ok: true, org: { id: "e1", name: "n", members_rev: rev, members } });
const person = (orgs?: OrgClaim[], number = N1): Asserted => ({ number, kind: "person", scope: "write", ...(orgs ? { orgs } : {}) });
const caller = async (a: Asserted, token: string | undefined = TOK) => d.callerOfAssertion(a, undefined, token);

beforeEach(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  reads = 0;
  next = emer(1, [{ number: N1, role: "owner", kind: "person" }]);
  d = door(await p.app(), { emer: async (id, token) => { reads++; expect([id, token]).toEqual(["e1", TOK]); return next; } });
  const f = await d.foundOrg(N1, "이은 조직");
  if (!f.ok) throw new Error(f.reason);
  org = f.org;
  expect(await d.linkEmerOrg({ org }, "e1")).toEqual({ ok: true });
});

it("orgs 칸이 없으면 모름이라 사본을 두고, 빈 목록이면 이 번호의 구성원 줄을 걷는다(구성원 행은 남는다)", async () => {
  expect(await caller(person())).toMatchObject({ ok: true, caller: { org, who: "owner", assertion: TOK } });
  expect(reads).toBe(0);
  expect(await caller(person([]))).toEqual({ ok: false, reason: NO_ORG });
  expect(await d.members({ org })).toEqual([{ who: "owner", kind: "person", role: null, number: null }]);
});

it("판이 다르면 다시 읽어 사본을 맞춘다: 새 구성원은 번호 이름으로 더하고 역할을 옮긴다. 판이 같으면 읽지 않는다", async () => {
  next = emer(4, [{ number: N1, role: "owner", kind: "person" }, { number: N2, role: "member", kind: "agent" }]);
  expect(await caller(person([{ id: "e1", role: "owner", members_rev: 4 }]))).toMatchObject({ ok: true });
  expect(reads).toBe(1);
  expect(await d.members({ org })).toEqual([
    { who: "owner", kind: "person", role: "owner", number: N1 },
    { who: N2, kind: "agent", role: "edit", number: N2 },
  ]);
  await caller(person([{ id: "e1", role: "owner", members_rev: 4 }]));
  expect(reads).toBe(1);
  // 아직 사본에 번호가 없는 새 구성원도 제 확인표의 줄로 들어온다
  next = emer(5, [{ number: N1, role: "owner", kind: "person" }, { number: N2, role: "member", kind: "agent" }, { number: N3, role: "admin", kind: "person" }]);
  expect(await caller(person([{ id: "e1", role: "admin", members_rev: 5 }], N3))).toMatchObject({ ok: true, caller: { org, who: N3 } });
});

it("주인 판정은 그때 읽은 Emer 주인(대리 포함)으로: 사본 표의 주인이 아니어도 대리 주인이 대신 정한다", async () => {
  next = emer(2, [{ number: N1, role: "admin", kind: "person" }, { number: N3, role: "admin", kind: "person", acting: "owner" }]);
  const c1 = await caller(person([{ id: "e1", role: "admin", members_rev: 2 }]));
  const c3 = await caller(person([{ id: "e1", role: "admin", members_rev: 2 }], N3));
  if (!c1.ok || !c3.ok) throw new Error("부르는 쪽");
  const p = await d.propose(c1.caller, { action: "add", item: { id: "x", kind: "note" }, origin: { kind: "hand" } });
  if (!p.ok) throw new Error(p.reason);
  const got = await d.proposal(c3.caller, p.id);
  expect(got.ok && got.you.onBehalf).toBe(true);
  // 사본 표는 N1을 admin으로 맞췄다: 지우기는 Emer 주인만
  expect(await d.eraseOrg(c1.caller, org)).toMatchObject({ ok: false, blocked: true });
});

it("읽기가 실패하거나 읽을 표가 없으면 판정을 막고 사본으로 돌아가지 않는다", async () => {
  const c = await caller(person());
  if (!c.ok) throw new Error(c.reason);
  next = { ok: false, reason: "failed", why: "503" };
  const r = await d.propose(c.caller, { action: "add", item: { id: "x", kind: "note" }, origin: { kind: "hand" } });
  expect(r).toMatchObject({ ok: false, blocked: true, reason: expect.stringContaining(NOT_NOW) });
  expect(await d.eraseOrg(c.caller, org)).toMatchObject({ ok: false, reason: expect.stringContaining(NOT_NOW) });
  const { assertion: _a, ...web } = c.caller;
  expect(await d.vote(web, "p-x", { decision: "approve" })).toMatchObject({ ok: false, reason: expect.stringContaining(NOT_NOW) });
  await expect(d.tick(web)).rejects.toThrow(NOT_NOW);
});

it("구성원 표의 404는 그 구성원 줄만 걷고, 410(지움)은 데이터를 두고 들어오기를 막는다", async () => {
  const c = await caller(person());
  if (!c.ok) throw new Error(c.reason);
  next = { ok: false, reason: "no_org" };
  expect(await d.proposal(c.caller, "p-x")).toMatchObject({ ok: false, blocked: true });
  expect(await caller(person())).toEqual({ ok: false, reason: NO_ORG });
  expect(await d.members({ org })).toHaveLength(1);

  await d.memberNumber({ org }, "owner", N1);
  next = { ok: false, reason: "deleted" };
  expect(await d.eraseOrg({ ...c.caller }, org)).toMatchObject({ ok: false, reason: GONE });
  expect(await caller(person())).toEqual({ ok: false, reason: GONE });
});

it("잇지 않은 조직은 그대로 사본 표로 판정하고 Emer를 읽지 않는다", async () => {
  const f = await d.foundOrg(N2, "잇지 않은 조직");
  if (!f.ok) throw new Error(f.reason);
  const r = await d.propose({ org: f.org, who: "owner" }, { action: "add", item: { id: "x", kind: "note" }, origin: { kind: "hand" } });
  expect(r.ok).toBe(true);
  expect(reads).toBe(0);
});

it("로그인 orgs 맞대기: 이은 조직만 내고, 사본이 아직 읽지 않았으면 copy가 null, 읽은 뒤에는 같은 판인지 낸다", async () => {
  const claim = (rev: number): OrgClaim[] => [{ id: "e1", role: "owner", members_rev: rev }, { id: "e-other", role: "member", members_rev: 3 }];
  expect(await d.compareLoginOrgs(claim(4))).toEqual([{ emer: "e1", org, claim: 4, copy: null, same: false }]);
  next = emer(4, [{ number: N1, role: "owner", kind: "person" }]);
  await caller(person([{ id: "e1", role: "owner", members_rev: 4 }]));
  expect(await d.compareLoginOrgs(claim(4))).toEqual([{ emer: "e1", org, claim: 4, copy: 4, same: true }]);
  expect(await d.compareLoginOrgs(claim(5))).toEqual([{ emer: "e1", org, claim: 5, copy: 4, same: false }]);
});
