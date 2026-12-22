/**
 * 부분 집(제안함이 집의 부분이고 캘린더가 없는 dna 집, `dna home new`가 세운 모양)에서 ikie 키가 처음부터 끝까지 맞는다:
 * 키 주문 몸(설정 키·프로젝트 키·선 프로젝트 키)이 제안함 문서에 넣기만(ikie 덧붙이기, 쓰기가 아니다) 싣고, 그 몸으로 받은 키로 makeHome의 제안함 검사와 check의 키 모양(keyShapeGaps)이 통과한다.
 * 문서인지 캘린더인지는 제안함 표의 ikie 줄과 ikie 키 어댑터만 안다(조정 전화 대화 46bb7a577d098631af8f 차례 29)
 * @intent rule:dna.one-click@3 principle:code.same-check@1 rule:dna.abstract-first@1
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { homeBlockOf, dnaHomeParts } from "../domain/dna-home";
import { keyShapeGaps, keyWants, repoKeyOrder, setupKeyOrder, standingKeyOrder } from "../domain/key-shape";
import { httpIkieApi, ikieAdmin, ikieKeyShapeOf, IKIE_KEY_BODIES, type KeyShape } from "../adapters/ikie-setup";
import { ikieKeyView } from "../../source/adapters/ikie-key";
import { dnaPlacesAt, makeHome } from "./init";
import { withGrants } from "../domain/doc-grants";

afterEach(() => vi.unstubAllGlobals());

const parts = dnaHomeParts("acme", ["principles-code"]);
const home = homeBlockOf("acme-dna", parts.map((part, i) => ({ part, id: `${part.slot}-${i}` })));
const SWDID_LIKE = { ...home, calendar: "dna-cal" };
const W = { items: "write", docs: "write", propose: "none" };

/** 키 주문 모양으로 받은 키의 ikie agent/key 답(새 공간 sp를 만든 키) */
const accessOf = (s: KeyShape) => ({ picked: s.calendars.map((c) => ({ ...c, name: c.id })), spaces: [{ id: "sp", name: "새 집", ...s.space }], madeSpace: { id: "sp", name: "새 집" }, docs: s.docs.map((d) => ({ ...d, title: d.id })) });
const stub = (access: unknown) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ access })));

describe("부분 집의 ikie 키", () => {
  const places = dnaPlacesAt("ikie", home);
  it("dna 몫 자리: 제안함은 부분(문서 하나)이고 키도 그 문서에 건다", () => {
    expect(home.calendar).toBeUndefined();
    expect(places).toEqual({ proposals: home.proposals, proposalsPart: true, inbox: home.feedback, projects: home.projects, globals: [home.meta.doc, ...home.principles.map((p) => p.doc)], space: home.space });
  });

  it("키 주문 몸: 제안함 문서에 넣기만(ikie 덧붙이기, 쓰기를 주면 남의 제안을 고치고 끝낸다), 캘린더 제안 쓰기로는 싣지 않는다", () => {
    const order = repoKeyOrder("acme-app 원천 키", "acme-app", 365, "work", places);
    const shape = ikieKeyShapeOf(order);
    expect(shape.docs).toContainEqual({ id: home.proposals, access: "append" });
    expect(shape.calendars.map((c) => c.id)).toEqual(["work"]);
    // 설정 키는 새 키를 품는다: 같은 문서를 싣는다
    const setup = IKIE_KEY_BODIES.setup({ name: "설정 키", ...setupKeyOrder("work", places) }) as { docs: { id: string; access: string }[]; picked: { id: string }[] };
    expect(setup.docs).toContainEqual({ id: home.proposals, access: "append" });
    expect(setup.picked.map((c) => c.id)).not.toContain(home.proposals);
    // 선 프로젝트 키(키 요청 몸)도 같다
    const st = IKIE_KEY_BODIES.standing({ name: "선 키", days: 30, ...standingKeyOrder("sp", "work", places, []) });
    expect(st.ok && (st.body as { docs: { id: string }[] }).docs.map((d) => d.id)).toContain(home.proposals);
  });

  it("선언한 권한: 공간 줄은 고른 공간(spaces)에 선 공간 뒤로, 캘린더 줄은 고른 캘린더에, 일부 쓰기는 그 몫만 싣는다(전화 대화 962b7670eada60672068 차례 24)", () => {
    const line = (id: string, access: string, at: "calendar" | "space") => ({ id, access, at, why: "사람이 남김", approval: "751d164e83e37c0be961#22" }) as never;
    const order = standingKeyOrder("sp", "work", places, []);
    const w = withGrants(order.wants, [line("lab", "docs", "space"), line("team", "read", "space"), line("serve", "read-docs", "space"), line("all", "write", "space"), line("cal", "items", "calendar")]);
    if (!w.ok) throw new Error(w.error);
    const st = IKIE_KEY_BODIES.standing({ name: "선 키", days: 30, ...order, wants: w.wants });
    if (!st.ok) throw new Error(st.error);
    const body = st.body as { spaces: { id: string; items: string; docs: string; propose: string }[]; picked: { id: string; items: string; docs: string }[] };
    expect(body.spaces).toEqual([
      { id: "sp", items: "write", docs: "write", propose: "none" },
      { id: "lab", items: "none", docs: "write", propose: "none" },
      { id: "team", items: "read", docs: "read", propose: "none" },
      { id: "serve", items: "none", docs: "read", propose: "none" },
      { id: "all", items: "write", docs: "write", propose: "none" },
    ]);
    expect(body.picked).toContainEqual({ id: "cal", items: "write", docs: "read", propose: "none" });
    expect(body.picked.map((c) => c.id)).not.toContain("lab");
  });

  it("선언한 키 몫: 공간 만들기는 makeSpace(동작이 상한)로, 만든 공간은 readMade로 싣고, 선언이 없으면 makeSpace null·readMade 없음(전화 대화 962b7670eada60672068 차례 33)", () => {
    const line = (id: string, access: string, at: "new" | "made") => ({ id, access, at, why: "사람이 남김", approval: "751d164e83e37c0be961#22" }) as never;
    const order = standingKeyOrder("sp", "work", places, []);
    const w = withGrants(order.wants, [line("공간 만들기", "write", "new"), line("만든 공간", "read-docs", "made")]);
    if (!w.ok) throw new Error(w.error);
    const st = IKIE_KEY_BODIES.standing({ name: "선 키", days: 30, ...order, wants: w.wants });
    if (!st.ok) throw new Error(st.error);
    const body = st.body as { makeSpace: unknown; readMade?: unknown; spaces: { id: string }[]; picked: { id: string }[] };
    expect(body.makeSpace).toEqual({ items: "write", docs: "write", propose: "none" });
    expect(body.readMade).toBe(true);
    expect([...body.spaces, ...body.picked].map((x) => x.id)).not.toContain("공간 만들기");
    expect([...body.spaces, ...body.picked].map((x) => x.id)).not.toContain("만든 공간");
    const bare = IKIE_KEY_BODIES.standing({ name: "선 키", days: 30, ...order });
    if (!bare.ok) throw new Error(bare.error);
    expect(bare.body).toMatchObject({ makeSpace: null });
    expect(bare.body).not.toHaveProperty("readMade");
  });
  it("저장소 키를 만드는 ikie 몸에 넓은 문서 권한이 없다: 넓은 쪽이 이겨 덧붙이기만 준 제안함의 있는 행을 고치게 되므로(ikie 답 대화 a7756ce6543482b38d7d 차례 2)", async () => {
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(String(url).endsWith("/agent-keys/new") ? { key: { id: "k2" }, secret: "s" } : { id: "sp", error: null }));
    });
    const r = await ikieAdmin(httpIkieApi("https://ikie.test", "k")).mintKey!(repoKeyOrder("acme-app 원천 키", "acme-app", 365, "work", places));
    expect(r.ok).toBe(true);
    const body = sent[0] as { account: { docs: string }; all?: unknown; spaces?: unknown; picked: { id: string }[]; docs: { id: string; access: string }[] };
    expect(body.account.docs).toBe("none");
    expect(body.all).toBeUndefined();
    expect(body.spaces).toBeUndefined();
    expect(body.picked.map((c) => c.id)).not.toContain(home.space);
    expect(body.docs.filter((d) => d.id === home.proposals)).toEqual([{ id: home.proposals, access: "append" }]);
  });

  it("그 몸으로 받은 키: makeHome의 제안함 검사와 check의 키 모양이 통과한다", async () => {
    const access = accessOf(ikieKeyShapeOf(repoKeyOrder("acme-app 원천 키", "acme-app", 365, "work", places)));
    stub(access);
    const added: string[] = [];
    const admin = { ...ikieAdmin(httpIkieApi("https://ikie.test", "k")), addTop: async (_: string, title: string) => { added.push(title); return { ok: true as const, id: title }; } };
    const st = await admin.standing();
    expect(st.ok && st.view.adds).toContain(home.proposals);
    const h = await makeHome(admin, "acme-app", undefined, true, { places, space: home.space });
    expect(h).toMatchObject({ ok: true, space: { id: "sp" } });
    const view = ikieKeyView("acme-app 원천 키", access);
    if (!view?.ok) throw new Error("키 모습을 읽지 못했어요");
    expect(keyShapeGaps(keyWants({ space: "sp", work: "work", dna: places }), view.key)).toEqual({ missing: [], extra: [] });
  });

  it("캘린더 갈래 몸으로 받은 키(제안함을 캘린더 제안 쓰기로)는 부분 집에서 멈춘다", async () => {
    const calendarPlaces = dnaPlacesAt("ikie", SWDID_LIKE);
    expect(calendarPlaces).toMatchObject({ proposals: "dna-cal", proposalsPart: false });
    stub({ picked: [{ id: "work", name: "일", ...W }, { id: "dna-cal", name: "DNA", items: "none", docs: "read", propose: "write" }], spaces: [{ id: "sp", name: "새 집", ...W }], madeSpace: { id: "sp", name: "새 집" }, docs: [] });
    const h = await makeHome(ikieAdmin(httpIkieApi("https://ikie.test", "k")), "acme-app", undefined, true, { places, space: home.space });
    expect(h).toMatchObject({ ok: false, error: expect.stringMatching(/키가 neuron 제안함에 낼 수 없어요/) });
  });
});
