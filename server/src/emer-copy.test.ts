/**
 * 조직 정본 걸음 4: 확인표 orgs 줄로 사본 맞추기(없음·빈 목록·줄에 없음·판 다름)와 주인 판정 때 읽기(대리 주인·읽기 실패·표 없음은 막음, 404·410).
 * Emer 읽기는 가짜 포트다
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { beforeEach, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import type { Asserted } from "./assertion";
import { door, EMER_MANAGED, NO_ORG } from "./door";
import { type Copied, GONE, NOT_NOW } from "./emer-copy";
import type { EmerMember, OrgClaim, OrgRead } from "./emer-org";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
const N1 = "0123456789abcdef", N2 = "1111111111111111", N3 = "2222222222222222", TOK = "a.b.c";
let d: ReturnType<typeof door>, org: string, reads: number, next: OrgRead, next2: OrgRead, copied: Copied[];
const emer = (rev: number, members: EmerMember[]): OrgRead => ({ ok: true, org: { id: "e1", name: "n", members_rev: rev, members } });
const person = (orgs?: OrgClaim[], number = N1): Asserted => ({ number, kind: "person", scope: "write", ...(orgs ? { orgs } : {}) });
const caller = async (a: Asserted, token: string | undefined = TOK) => d.callerOfAssertion(a, undefined, token);

beforeEach(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  reads = 0;
  next = emer(1, [{ number: N1, role: "owner", kind: "person" }]);
  copied = [];
  d = door(await p.app(), { emer: async (id, token) => { reads++; expect(token).toBe(TOK); return id === "e1" ? next : next2; }, onEmerCopied: (c) => copied.push(c) });
  const f = await d.foundOrg(N1, "이은 조직");
  if (!f.ok) throw new Error(f.reason);
  org = f.org;
  expect(await d.linkEmerOrg({ org }, "e1", TOK)).toEqual({ ok: true });
  reads = 0;
  copied = [];
});

it("잇기는 Emer 조직을 읽어 맞대고, Emer에 없는 번호 있는 구성원이 있으면 목록을 내고 잇지 않는다(줄·열쇠를 걷지 않는다)", async () => {
  const f = await d.foundOrg(N2, "아직 안 이은 조직");
  if (!f.ok) throw new Error(f.reason);
  const o2 = f.org;
  expect(await d.putMember({ org: o2 }, "bot", "agent", [{ scope: "org", role: "edit" }])).toMatchObject({ ok: true });
  expect(await d.memberNumber({ org: o2 }, "bot", N3)).toEqual({ ok: true });
  // 확인표 없이는 읽지 않고 잇지도 않는다
  expect(await d.linkEmerOrg({ org: o2 }, "e2")).toMatchObject({ ok: false, blocked: true });
  next2 = { ok: true, org: { id: "e2", name: "n", members_rev: 7, members: [{ number: N2, role: "owner", kind: "person" }] } };
  expect(await d.linkEmerOrg({ org: o2 }, "e2", TOK)).toMatchObject({ ok: false, blocked: true, missing: [{ who: "bot", number: N3 }] });
  // 잇지 않았으니 bot은 그대로 구성원이다
  expect(await d.callerOfAssertion({ number: N3, kind: "agent", scope: "write", orgs: [] }, undefined, TOK)).toMatchObject({ ok: true, caller: { org: o2, who: "bot" } });
  // Emer에 들이면 이어지고, 같은 잠금 안에서 사본을 맞춘다
  next2 = { ok: true, org: { id: "e2", name: "n", members_rev: 8, members: [{ number: N2, role: "owner", kind: "person" }, { number: N3, role: "admin", kind: "agent" }] } };
  expect(await d.linkEmerOrg({ org: o2 }, "e2", TOK)).toEqual({ ok: true });
  expect((await d.members({ org: o2 })).find((m) => m.who === "bot")).toMatchObject({ number: N3, role: "admin" });
  // 이은 뒤에는 번호를 손으로 잇지 않는다(다음 맞추기에 걷힐 줄이라), 화면은 me.org.emer로 그 말을 그린다
  expect(await d.memberNumber({ org: o2 }, "bot", N1)).toEqual({ ok: false, blocked: true, reason: EMER_MANAGED });
  expect((await d.me({ org: o2 })).org).toMatchObject({ emer: "e2" });
});

it("웹에서 만든 조직(서비스 열쇠 없음)은 주인·admin 구성원이 자기 확인표로 잇는다: edit·읽기만 받은 확인표·사람 세션(확인표 없음)은 못 한다", async () => {
  const f = await d.foundOrg(N2, "웹에서 만든 조직");
  if (!f.ok) throw new Error(f.reason);
  const o2 = f.org;
  expect(await d.putMember({ org: o2 }, "bot", "agent", [{ scope: "", role: "edit" }])).toMatchObject({ ok: true });
  expect(await d.memberNumber({ org: o2 }, "bot", N3)).toEqual({ ok: true });
  next2 = { ok: true, org: { id: "e2", name: "n", members_rev: 3, members: [{ number: N2, role: "owner", kind: "person" }, { number: N3, role: "admin", kind: "agent" }] } };
  const bot = async (scope: "write" | "read") => {
    const r = await d.callerOfAssertion({ number: N3, kind: "agent", scope }, undefined, TOK);
    if (!r.ok) throw new Error(r.reason);
    return r.caller;
  };
  expect(await d.linkEmerOrg(await bot("write"), "e2")).toMatchObject({ ok: false, blocked: true, reason: expect.stringContaining("주인·admin") });
  expect(await d.putMember({ org: o2 }, "bot", "agent", [{ scope: "", role: "admin" }])).toMatchObject({ ok: true });
  expect(await d.linkEmerOrg(await bot("read"), "e2")).toMatchObject({ ok: false, blocked: true });
  // 로그인한 사람 주인은 Emer를 읽을 확인표가 없어 읽지 않고 잇지 않는다(까닭을 말한다)
  expect(await d.linkEmerOrg({ org: o2, who: "owner", number: N2, kind: "person" }, "e2")).toMatchObject({ ok: false, blocked: true, reason: expect.stringContaining("확인표") });
  expect(reads).toBe(0);
  // admin 에이전트는 따로 주지 않아도 제 확인표로 Emer를 읽고 잇는다
  expect(await d.linkEmerOrg(await bot("write"), "e2")).toEqual({ ok: true });
  expect(reads).toBe(1);
  expect((await d.me({ org: o2 })).org).toMatchObject({ emer: "e2" });
});

it("잇기 전에 Emer에 없는 구성원은 서비스 열쇠로 빼고 이을 수 있다: 번호 줄·역할·열쇠를 걷고, 이은 뒤에는 빼지 않는다", async () => {
  const f = await d.foundOrg(N2, "뺄 구성원이 있는 조직");
  if (!f.ok) throw new Error(f.reason);
  const o2 = f.org;
  expect(await d.putMember({ org: o2 }, "bot", "agent", [{ scope: "org", role: "edit" }])).toMatchObject({ ok: true });
  expect(await d.memberNumber({ org: o2 }, "bot", N3)).toEqual({ ok: true });
  expect(await d.dropMember({ org: o2, who: "owner" }, "bot")).toMatchObject({ ok: false, blocked: true });
  expect(await d.dropMember({ org: o2 }, "nobody")).toMatchObject({ ok: false, blocked: true });
  expect(await d.dropMember({ org: o2 }, "bot")).toEqual({ ok: true });
  expect((await d.members({ org: o2 })).find((m) => m.who === "bot")).toMatchObject({ role: null, number: null });
  next2 = { ok: true, org: { id: "e2", name: "n", members_rev: 7, members: [{ number: N2, role: "owner", kind: "person" }] } };
  expect(await d.linkEmerOrg({ org: o2 }, "e2", TOK)).toEqual({ ok: true });
  expect(await d.dropMember({ org: o2 }, "owner")).toEqual({ ok: false, blocked: true, reason: EMER_MANAGED });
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
  // 맞춘 판마다 한 번 알린다(운영 로그 event emer_copy): 새 번호가 손 없이 첫 부르기에 구성원이 된 것을 본다
  expect(copied).toEqual([
    { org, emer: "e1", rev: 4, added: [{ who: N2, number: N2, kind: "agent" }], changed: [], dropped: [] },
    { org, emer: "e1", rev: 5, added: [{ who: N3, number: N3, kind: "person" }], changed: [], dropped: [] },
  ]);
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

  // Emer에 다시 들면 다음 판의 확인표로 사본에 돌아온다(이은 조직은 번호를 손으로 잇지 않는다)
  next = emer(2, [{ number: N1, role: "owner", kind: "person" }]);
  expect(await caller(person([{ id: "e1", role: "owner", members_rev: 2 }]))).toMatchObject({ ok: true });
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

it("로그인 orgs 맞대기: 이은 조직만 내고, 사본이 마지막으로 읽은 판(잇기 때 읽은 판부터)과 같은지 낸다", async () => {
  const claim = (rev: number): OrgClaim[] => [{ id: "e1", role: "owner", members_rev: rev }, { id: "e-other", role: "member", members_rev: 3 }];
  expect(await d.compareLoginOrgs(claim(4))).toEqual([{ emer: "e1", org, claim: 4, copy: 1, same: false }]);
  next = emer(4, [{ number: N1, role: "owner", kind: "person" }]);
  await caller(person([{ id: "e1", role: "owner", members_rev: 4 }]));
  expect(await d.compareLoginOrgs(claim(4))).toEqual([{ emer: "e1", org, claim: 4, copy: 4, same: true }]);
  expect(await d.compareLoginOrgs(claim(5))).toEqual([{ emer: "e1", org, claim: 5, copy: 4, same: false }]);
});
