/**
 * ikie를 세우는 어댑터(ikieAdmin)와 ikie 키 요청 몸(IKIE_KEY_BODIES): neuron 말의 키 주문(domain key-shape)을 ikie 키 권한으로 옮긴다.
 * 옛 판(도메인이 ikie 권한 모양을 직접 짓던 0.347.0)과 나란히 돌린 시험은 2026-12-08에 걷었다(그 뒤 어긋남 없음).
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1
 */
import { describe, expect, it } from "vitest";
import { keyShapeGaps, keySpaceOf, keyWants, repoKeyOrder, repoKeyWants, setupKeyOrder, standingKeyOrder, type NeuronPlaces } from "../domain/key-shape";
import { ikieKeyView } from "../../source/adapters/ikie-key";
import type { Can } from "../../contracts/source";
import { IKIE_KEY_BODIES, IKIE_KEY_FIX, ikieAdmin, ikieKeyShapeOf, ikieMintGaps, type IkieApi, type IssuerAccess, type KeyMint } from "./ikie-setup";

const dna: NeuronPlaces = { proposals: "dna-cal", proposalsPart: false, inbox: "dna-inbox", projects: "dna-projects" };
const W = { items: "write", docs: "write", propose: "write" };
const master: IssuerAccess = { all: W, picked: [{ id: "work", ...W }], docs: [{ id: "dna-inbox", access: "write" }, { id: "dna-projects", access: "write" }], makeSpace: W, makeKeys: true };

describe("ikie 키 요청 몸", () => {
  it("설정 키 몸은 그 키로 만들 프로젝트 키를 품는다(빠진 권한이 없다)", () => {
    const body = IKIE_KEY_BODIES.setup({ name: "설정", ...setupKeyOrder("work", dna) }) as unknown as IssuerAccess;
    expect(ikieMintGaps(body, ikieKeyShapeOf(repoKeyOrder("x", "x", 365, "work", dna)))).toEqual([]);
    expect(body.picked.map((c) => c.id)).toEqual(["work"]);
    expect(body.docs).toContainEqual({ id: "dna-projects", access: "write" });
  });
  it("설정 키가 문서 하나씩 준 줄이 없어도 고른 문서는 빠졌다고 막지 않는다: 닿나는 ikie가 문서 사실로 본다(모든 캘린더 문서 쓰기로 읽히던 전역 문서 셋을 막았다, 2026-11-22)", () => {
    const withGlobals: NeuronPlaces = { ...dna, globals: ["meta-doc", "principles-doc"], space: "dna-space" };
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
    expect(keyShapeGaps(keyWants({ space: "x", work: "aikie", places: dna }), v.key)).toEqual({ missing: [], extra: [] });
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
    expect(f.asked[0]).toEqual({ name: "fresh 원천 키", spaceName: "fresh", expiry: 365, ...ikieKeyShapeOf(order) });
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
