/**
 * ikie를 세우는 어댑터(ikieAdmin)와 ikie 키 요청 몸(IKIE_KEY_BODIES): dna 말의 키 주문(domain key-shape)을 ikie 키 권한으로 옮긴다.
 * 옛 판(ikie 권한 모양을 도메인이 직접 짓던 repoKeyShape·setupKeyGaps·setupKeyAccess·standingKeyAccess)과 나란히 돌려 같은 몸·같은 빠짐을 낸다
 * @intent principle:code.ports-adapters@1 rule:dna.abstract-first@1 principle:code.side-by-side@1
 */
import { describe, expect, it } from "vitest";
import { keyShapeGaps, keySpaceOf, keyWants, repoKeyOrder, repoKeyWants, setupKeyOrder, standingKeyOrder, type DnaPlaces } from "../domain/key-shape";
import { ikieKeyView } from "../../source/adapters/ikie-key";
import type { Can } from "../../contracts/source";
import { IKIE_KEY_BODIES, IKIE_KEY_FIX, ikieAdmin, ikieKeyShapeOf, ikieMintGaps, newKeyBody, type IkieApi, type IssuerAccess, type KeyMint, type KeyPerms, type KeyShape } from "./ikie-setup";

const dna: DnaPlaces = { proposals: "dna-cal", proposalsPart: false, inbox: "dna-inbox", projects: "dna-projects" };
const W = { items: "write", docs: "write", propose: "write" };
const master: IssuerAccess = { all: W, picked: [{ id: "work", ...W }], docs: [{ id: "dna-inbox", access: "write" }, { id: "dna-projects", access: "write" }], makeSpace: W, makeKeys: true };

// @until 2026-12-15 옛 판(0.347.0 domain/key-shape)을 그대로 옮긴 것: 나란히 돌려 새 판과 같은지 본다. 이 판이 나간 뒤 어긋남이 없으면 걷는다
// 일부러 바꾼 것 하나: 제안함 캘린더의 문서 읽기를 뺐다(2026-11-22, 넣기만. 전화 대화 962b7670eada60672068 차례 12)
// 일부러 바꾼 것 둘: 설정 키 안에 드나(ikieMintGaps)는 고른 문서를 보지 않는다(ikie가 문서 사실로 본다, 2026-11-22 전화 대화 41d28184b607441e5d04 차례 2). 옛 판의 문서 줄은 빼고 견준다
const OLD = (() => {
  const WRITE: KeyPerms = { items: "write", docs: "write", propose: "none" };
  type OldPlaces = { calendar: string; inbox: string; projects: string };
  function repoKeyShape(work: string | undefined, dna: OldPlaces): KeyShape {
    return { calendars: [...(work ? [{ id: work, ...WRITE }] : []), { id: dna.calendar, items: "none", docs: "none", propose: "write" }], space: WRITE, docs: [{ id: dna.inbox, access: "append" }, { id: dna.projects, access: "read" }] };
  }
  const RANK: Record<string, number> = { none: 0, read: 1, write: 2 };
  const levelIn = (a: string, b: string) => (RANK[a] ?? 0) <= (RANK[b] ?? 0);
  const proposes = (p: KeyPerms) => p.propose === "write" || p.items === "write";
  const permsIn = (a: KeyPerms, b: KeyPerms) => levelIn(a.items, b.items) && levelIn(a.docs, b.docs) && (a.propose === "none" || proposes(b));
  const NONE: KeyPerms = { items: "none", docs: "none", propose: "none" };
  const say = (p: KeyPerms) => [p.items === "write" ? "항목 쓰기" : p.items === "read" ? "항목 읽기" : "", p.docs === "write" ? "문서 쓰기" : p.docs === "read" ? "문서 읽기" : "", p.propose === "write" ? "제안 쓰기" : ""].filter(Boolean).join("·");
  function setupKeyGaps(issuer: IssuerAccess, child: KeyShape): string[] {
    const at = (id: string) => issuer.picked.find((c) => c.id === id) ?? issuer.all ?? NONE;
    const docIn = (a: string, b: string) => b === "write" || a === b;
    return [
      ...(issuer.makeKeys ? [] : ["키 만들기"]),
      ...(issuer.makeSpace && permsIn(child.space, issuer.makeSpace) ? [] : [`공간 만들기(${say(child.space)})`]),
      ...(permsIn(child.space, issuer.all ?? NONE) ? [] : [`모든 캘린더 ${say(child.space)}(새 공간이 이 권한으로 덮여야 만든 키가 살아요)`]),
      ...child.calendars.filter((c) => !permsIn(c, at(c.id))).map((c) => `캘린더 ${c.id} ${say(c)}`),
      ...child.docs.filter((d) => !docIn(d.access, issuer.docs.find((x) => x.id === d.id)?.access ?? "none")).map((d) => `문서 ${d.id} ${d.access === "append" ? "넣기" : d.access === "read" ? "읽기" : "쓰기"}`),
    ];
  }
  function setupKeyAccess(work: string | undefined, dna: OldPlaces): IssuerAccess {
    const child = repoKeyShape(work, dna);
    return { all: child.space, picked: work ? [{ id: work, ...WRITE }] : [], docs: child.docs.map((d) => (d.id === dna.projects ? { id: d.id, access: "write" } : d)), makeSpace: child.space, makeKeys: true };
  }
  function standingKeyAccess(space: string, work: string | undefined, dna: OldPlaces, reads: readonly { id: string; access: "read" }[]) {
    const s = repoKeyShape(work, dna);
    return { picked: s.calendars, spaces: [{ id: space, ...s.space }], docs: [...s.docs, ...reads], makeSpace: null };
  }
  return { repoKeyShape, setupKeyGaps, setupKeyAccess, standingKeyAccess };
})();
const old: { calendar: string; inbox: string; projects: string } = { calendar: dna.proposals, inbox: dna.inbox, projects: dna.projects };

describe("옛 판과 나란히(ikie 키 권한 모양이 도메인에서 어댑터로 옮겨도 같다)", () => {
  const issuers: IssuerAccess[] = [
    master,
    { ...master, all: null, picked: [{ id: "work", ...W }, { id: "dna-cal", ...W }] },
    { ...master, docs: [], makeSpace: null },
    { ...master, makeKeys: false },
    { ...master, picked: [], all: { items: "write", docs: "write", propose: "none" } },
    { all: null, picked: [], docs: [{ id: "dna-inbox", access: "append" }], makeSpace: { items: "read", docs: "read", propose: "none" }, makeKeys: true },
  ];
  for (const work of ["work", undefined]) {
    it(`프로젝트 키 모양(작업 캘린더 ${work ?? "없음"})과 설정 키 안에 드나`, () => {
      const order = repoKeyOrder("x 원천 키", "x", 365, work, dna);
      expect(ikieKeyShapeOf(order)).toEqual(OLD.repoKeyShape(work, old));
      for (const i of issuers) expect(ikieMintGaps(i, ikieKeyShapeOf(order))).toEqual(OLD.setupKeyGaps(i, OLD.repoKeyShape(work, old)).filter((g) => !g.startsWith("문서 ")));
    });
    it(`설정 키 몸(작업 캘린더 ${work ?? "없음"})`, () => {
      expect(IKIE_KEY_BODIES.setup({ name: "설정", ...setupKeyOrder(work, dna) })).toEqual(newKeyBody({ name: "설정", expiry: "never", ...OLD.setupKeyAccess(work, old) }));
    });
    it(`선 프로젝트 키 몸(작업 캘린더 ${work ?? "없음"})`, () => {
      const reads = [{ id: "m-rules" }, { id: "m-context" }];
      const r = IKIE_KEY_BODIES.standing({ name: "x 원천 키", days: 90, ...standingKeyOrder("x", work, dna, reads) });
      const a = OLD.standingKeyAccess("x", work, old, reads.map((x) => ({ ...x, access: "read" as const })));
      expect(r).toEqual({ ok: true, body: newKeyBody({ name: "x 원천 키", expiry: 90, ...a }) });
    });
  }
});

describe("ikie 키 요청 몸", () => {
  it("설정 키 몸은 그 키로 만들 프로젝트 키를 품는다(빠진 권한이 없다)", () => {
    const body = IKIE_KEY_BODIES.setup({ name: "설정", ...setupKeyOrder("work", dna) }) as unknown as IssuerAccess;
    expect(ikieMintGaps(body, ikieKeyShapeOf(repoKeyOrder("x", "x", 365, "work", dna)))).toEqual([]);
    expect(body.picked.map((c) => c.id)).toEqual(["work"]);
    expect(body.docs).toContainEqual({ id: "dna-projects", access: "write" });
  });
  it("설정 키가 문서 하나씩 준 줄이 없어도 고른 문서는 빠졌다고 막지 않는다: 닿나는 ikie가 문서 사실로 본다(모든 캘린더 문서 쓰기로 읽히던 전역 문서 셋을 막았다, 2026-11-22)", () => {
    const withGlobals: DnaPlaces = { ...dna, globals: ["meta-doc", "principles-doc"], space: "dna-space" };
    const child = ikieKeyShapeOf(repoKeyOrder("x", "x", 365, "work", withGlobals));
    expect(child.docs).toContainEqual({ id: "meta-doc", access: "read" });
    expect(ikieMintGaps({ ...master, docs: [] }, child)).toEqual([]);
  });
  it("작업 캘린더 없는 설정 키 몸도 그 키로 만들 프로젝트 키(할 일 줄 없음)를 품는다", () => {
    const body = IKIE_KEY_BODIES.setup({ name: "설정", ...setupKeyOrder(undefined, dna) }) as unknown as IssuerAccess;
    expect(ikieMintGaps(body, ikieKeyShapeOf(repoKeyOrder("x", "x", 365, undefined, dna)))).toEqual([]);
    expect(body.picked).toEqual([]);
  });
  it("선 프로젝트 키 몸으로 받은 키는 check가 보는 프로젝트 키 모양과 맞는다(읽기는 넘쳐도 알리지 않는다)", () => {
    const r = IKIE_KEY_BODIES.standing({ name: "x 원천 키", days: 90, ...standingKeyOrder("x", "aikie", dna, [{ id: "m-rules" }]) });
    if (!r.ok) throw new Error(r.error);
    const b = r.body as { picked: unknown[]; spaces: { id: string }[]; docs: unknown[] };
    // 받은 키의 답(ikie agent/key 모양)을 원천 어댑터가 옮긴 모습으로 본다
    const v = ikieKeyView("x 원천 키", { picked: b.picked, spaces: b.spaces.map((s) => ({ ...s, name: "x" })), docs: b.docs });
    if (!v?.ok) throw new Error("키 답을 읽지 못했어요");
    expect(keyShapeGaps(keyWants({ space: "x", work: "aikie", dna }), v.key)).toEqual({ missing: [], extra: [] });
    expect(keySpaceOf(v.key)).toBe("x");
  });
  it("문서 하나의 바람을 ikie 문서 동작으로: 넣기만은 append, 덧붙이기만은 tail, 쓰기는 write. 덧붙이기에 다른 것이 같이 오면 넓히지 않고 실패한다", () => {
    const order = standingKeyOrder("x", undefined, dna, []);
    const want = (ref: string, can: Can[]) => ({ ref, name: "받는 문서", can, doc: true as const });
    const r = IKIE_KEY_BODIES.standing({ name: "x", days: 90, ...order, wants: [...order.wants, want("t", ["tail"]), want("a", ["add"]), want("w", ["read", "add", "write"])] });
    expect(r.ok && (r.body.docs as { id: string; access: string }[]).filter((d) => ["t", "a", "w"].includes(d.id))).toEqual([{ id: "t", access: "tail" }, { id: "a", access: "append" }, { id: "w", access: "write" }]);
    expect(IKIE_KEY_BODIES.standing({ name: "x", days: 90, ...order, wants: [...order.wants, want("t", ["tail", "read"])] })).toMatchObject({ ok: false, error: expect.stringContaining("tail") });
  });
});

/** ikie API 흉내: 키 자신의 답(calendars)과 만든 것 */
function fakeApi(over: Partial<Awaited<ReturnType<IkieApi["calendars"]>>> = {}, mint = true) {
  const asked: KeyMint[] = [];
  const made: { kind: string; at: unknown }[] = [];
  const api: IkieApi = {
    calendars: async () => ({ ok: true, calendars: [{ id: "work", name: "aikie", items: "write", docs: "write" }, { id: "half", name: "반", items: "read", docs: "write" }], wide: ["모든 캘린더"], space: { can: true, made: null }, proposeTo: ["dna-cal"], issuer: master, expiresAt: 5, ...over } as never),
    createSpace: async (name) => { made.push({ kind: "space", at: name }); return { ok: true, id: "sp" }; },
    createDoc: async (d) => { made.push({ kind: "doc", at: d }); return { ok: true, id: `d${made.length}` }; },
    saveFields: async () => ({ ok: true }),
    addOptions: async () => ({ ok: true }),
    setValues: async () => ({ ok: true }),
    ...(mint ? { mintKey: async (m: KeyMint) => { asked.push(m); return { ok: true as const, secret: "ikie_hk_x", space: { id: "sp", name: m.spaceName } }; } } : {}),
  };
  return { api, asked, made };
}

describe("ikieAdmin(SourceAdmin)", () => {
  it("서 있는 모습: 작업 기록은 항목·문서를 모두 쓰는 캘린더만, 넓은 쓰기·집·더하기·끝나는 때를 그대로", async () => {
    const r = await ikieAdmin(fakeApi().api).standing();
    if (!r.ok) throw new Error(r.error);
    expect(r.view).toMatchObject({ work: [{ id: "work", name: "aikie" }], wide: ["모든 캘린더"], home: { made: null, can: true }, adds: ["dna-cal"], expiresAt: 5, mint: { fix: IKIE_KEY_FIX } });
  });
  it("키 만들기는 설정 키 권한과 키를 만드는 길이 모두 있을 때만", async () => {
    const noIssuer = await ikieAdmin(fakeApi({ issuer: undefined }).api).standing();
    expect(noIssuer.ok && noIssuer.view.mint).toBeUndefined();
    const noMint = ikieAdmin(fakeApi({}, false).api);
    expect(noMint.mintKey).toBeUndefined();
    const v = await noMint.standing();
    expect(v.ok && v.view.mint).toBeUndefined();
  });
  it("키 주문을 ikie 키 권한으로 만들고, 받은 공간을 집으로 돌려준다", async () => {
    const f = fakeApi();
    const a = ikieAdmin(f.api);
    const order = repoKeyOrder("fresh 원천 키", "fresh", 365, "work", dna);
    const st = await a.standing();
    expect(st.ok && st.view.mint!.gaps(order)).toEqual([]);
    expect(await a.mintKey!(order)).toEqual({ ok: true, secret: "ikie_hk_x", home: { id: "sp", name: "fresh" } });
    expect(f.asked[0]).toEqual({ name: "fresh 원천 키", spaceName: "fresh", expiry: 365, ...OLD.repoKeyShape("work", old) });
  });
  it("집은 ikie 공간, 맨 위 문서는 그 공간 맨 위에", async () => {
    const f = fakeApi();
    const a = ikieAdmin(f.api);
    expect(await a.makeHome!("fresh")).toEqual({ ok: true, id: "sp" });
    await a.addTop("sp", "fresh", "글");
    expect(f.made).toEqual([{ kind: "space", at: "fresh" }, { kind: "doc", at: { title: "fresh", body: "글", spaceId: "sp" } }]);
  });
});

describe("dna 키 주문은 원천 종류를 모른다", () => {
  it("프로젝트 키 주문의 자리는 dna 말(작업 캘린더·제안함·제보함·목록)", () => {
    expect(repoKeyWants("work", dna).map((w) => w.name)).toEqual(["작업 캘린더", "제안함", "제보함", "프로젝트 목록"]);
  });
});
