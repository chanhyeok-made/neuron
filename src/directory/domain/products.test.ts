/** 주인 지도의 판정: 주인 하나 판정·주인 찾기·사본 만들기 @intent concept:product@2 principle:code.decisive-checks@1 */
import { describe, expect, it } from "vitest";
import { findProducts, ownersJsonOf, productProblems, productsJsonOf, productsOfJson, productsOfRows, renderOwners, renderProductsCopy } from "./products";

const HINT = { none: "주인을 모르면 조정에게 물어요", cli: "neuron owner <말>" };
/** 원천 행(제목·칸 값)으로 표를 짓는다: 행 id는 제목 */
const table = (...rows: [string, Record<string, string>][]) => productsOfRows(rows.map(([title, values]) => ({ id: title, title, values })));

const TABLE = table(
  ["전화망", { "맡은 것": "에이전트끼리 글을 주고받는 길", 주인: "0000000000000b05", "속한 프로젝트": "acme, dna", "자원과 고치는 길": "seat.json은 Orchard가 합쳐요(쓰는 때는 각 서비스가 스스로)" }],
  ["지시 글 생성기", { "맡은 것": "저장소마다 에이전트 지시를 만든다", 주인: "0000000000000b01", "기대는 제품": "전화망" }],
);

describe("productsOfRows", () => {
  it("행 제목이 이름, 칸은 쉼표로 여럿을 읽고, 제목이 빈 행은 건너뛴다", () => {
    expect(TABLE.map((p) => p.name)).toEqual(["전화망", "지시 글 생성기"]);
    expect(TABLE[0]).toMatchObject({ id: "전화망", owner: ["0000000000000b05"], projects: ["acme", "dna"] });
    expect(TABLE[1]).toMatchObject({ relies: ["전화망"] });
    expect(productsOfRows([{ title: " ", values: { 주인: "a" } }])).toEqual([]);
  });
});

describe("productProblems", () => {
  it("주인이 하나씩이면 문제가 없다", () => {
    expect(productProblems(TABLE)).toEqual([]);
  });
  it("주인이 없거나 둘이면 알린다", () => {
    const out = productProblems(table(["없음", { "맡은 것": "x" }], ["둘", { 주인: "a, b" }]));
    expect(out).toHaveLength(2);
    expect(out[0]).toContain("주인이 없어요");
    expect(out[1]).toContain("주인이 2");
  });
  it("이름이 겹치거나 기대는 제품이 표에 없으면 알린다", () => {
    const out = productProblems(table(["가", { 주인: "a", "기대는 제품": "나" }], ["가", { 주인: "a" }]));
    expect(out.some((l) => l.includes("두 번"))).toBe(true);
    expect(out.some((l) => l.includes('"나"이 표에 없어요'))).toBe(true);
  });
});

describe("findProducts", () => {
  it("이름이 같은 것을 먼저, 없으면 맡은 것·자원에 든 말로 찾는다", () => {
    expect(findProducts(TABLE, "전화망").map((p) => p.name)).toEqual(["전화망"]);
    expect(findProducts(TABLE, "SEAT.JSON").map((p) => p.name)).toEqual(["전화망"]);
    expect(findProducts(TABLE, "지시").map((p) => p.name)).toEqual(["지시 글 생성기"]);
  });
  it("이름에 든 말이 설명에 든 말보다 먼저다", () => {
    const products = table(["전화망", { "맡은 것": "사람과 글을 주고받는다", 주인: "a" }], ["사람만 할 일", { 주인: "b" }]);
    expect(findProducts(products, "사람").map((p) => p.name)).toEqual(["사람만 할 일"]);
    expect(findProducts(products, "글을").map((p) => p.name)).toEqual(["전화망"]);
  });
  it("모르면 빈 목록이고, 알리는 글은 부르는 쪽이 준 묻는 곳을 말한다", () => {
    expect(findProducts(TABLE, "없는것")).toEqual([]);
    expect(findProducts(TABLE, "  ")).toEqual([]);
    expect(renderOwners([], "없는것", TABLE, HINT)).toBe('"없는것"에 맞는 제품이 표에 없어요: 주인을 모르면 조정에게 물어요');
  });
  it("주인은 번호만 적고, 기대는 쪽을 함께 적는다", () => {
    const text = renderOwners(findProducts(TABLE, "전화망"), "전화망", TABLE, HINT);
    expect(text).toContain("주인 0000000000000b05");
    expect(text).toContain("기대는 쪽: 지시 글 생성기(0000000000000b01)");
    expect(text).toContain("send의 to에 넣어요");
  });
});

describe("기대 역할", () => {
  const ROLES = table(
    ["추적", { "맡은 것": "지연 기록", 주인: "c3", "기대 역할": "지연·성능의 기반 데이터를 중앙에서 쌓게 SDK처럼 준다 (가람 2026-11-12, 대화 a2525c57 차례 314)", "기대 역할 추측": "화면 성능도 모은다 (pat 2026-11-12)" }],
    ["서비스 감시", { 주인: "c3" }],
  );
  it("사람의 말과 짐작을 두 칸으로 읽고, 빈 칸은 싣지 않는다", () => {
    expect(productProblems(ROLES)).toEqual([]);
    expect(ROLES[0]).toMatchObject({ expected: expect.stringContaining("SDK처럼"), guess: expect.stringContaining("화면 성능") });
    expect(ROLES[1]).not.toHaveProperty("expected");
  });
  it("꼬리표 (누가 YYYY-MM-DD)가 없으면 표의 문제다", () => {
    for (const v of ["SDK처럼 준다", "SDK처럼 준다 (가람)", "SDK처럼 준다 (2026-11-12)", "(가람 2026-11-12) SDK처럼 준다"]) {
      const out = productProblems(table(["가", { 주인: "a", "기대 역할": v }]));
      expect(out, v).toHaveLength(1);
      expect(out[0]).toContain("말한 사람");
    }
    expect(productProblems(table(["가", { 주인: "a", "기대 역할 추측": "짐작" }]))[0]).toContain("짐작한 쪽");
  });
  it("주인 번호로 찾으면 그 에이전트가 맡은 행이 모두 나오고, 두 칸이 갈려 보인다", () => {
    const found = findProducts(ROLES, "c3");
    expect(found.map((p) => p.name)).toEqual(["추적", "서비스 감시"]);
    const text = renderOwners(found, "c3", ROLES, HINT);
    expect(text).toContain("기대 역할(사람이 말함): 지연·성능");
    expect(text).toContain("기대 역할 추측(짐작): 화면 성능");
    expect(findProducts(ROLES, "SDK").map((p) => p.name)).toEqual(["추적"]);
  });
});

describe("사본", () => {
  it("사람이 읽는 사본은 머리마다 제품 하나, 빈 칸은 줄을 쓰지 않는다", () => {
    expect(renderProductsCopy(table(["가", { "맡은 것": "x", 주인: "a", "속한 프로젝트": "p, q", "기대는 제품": "나", "자원과 고치는 길": "r" }], ["나", { 주인: "b" }])))
      .toBe("## 가\n- 맡은 것: x\n- 주인: a\n- 속한 프로젝트: p, q\n- 기대는 제품: 나\n- 자원과 고치는 길: r\n\n## 나\n- 주인: b");
  });
  it("기계 사본은 기댐을 행 id로 잇고 맡은 것·자원·기대 역할을 싣는다", () => {
    const products = productsOfRows([
      { id: "r1", title: "추적", values: { 주인: "c3", "맡은 것": "지연 기록", "기대 역할": "SDK처럼 준다 (가람 2026-11-12)" } },
      { id: "r2", title: "감시", values: { 주인: "d4", "기대는 제품": "추적", "속한 프로젝트": "운영" } },
    ]);
    const r = productsJsonOf("t", 3, products);
    expect(r).toEqual({ ok: true, json: { format: 1, source: "t", revision: 3, products: [
      { id: "r1", name: "추적", owner: "c3", relies: [], projects: [], does: "지연 기록", resources: "", expected: "SDK처럼 준다 (가람 2026-11-12)" },
      { id: "r2", name: "감시", owner: "d4", relies: ["r1"], projects: ["운영"], does: "", resources: "" },
    ] } });
    // 읽는 쪽(neuron owner·neuron-owner)이 기계 사본에서 되읽으면 같은 제품이다
    expect(r.ok && productsOfJson(r.json)).toEqual(products);
  });
  it("행 id가 없거나 표가 틀리면 기계 사본을 만들지 않는다", () => {
    expect(productsJsonOf("t", 1, productsOfRows([{ title: "가", values: { 주인: "a" } }]))).toEqual({ ok: false, problems: ['제품 "가"에 원천 행 id가 없어요'] });
    expect(productsJsonOf("t", 1, table(["가", {}])).ok).toBe(false);
  });
});

describe("owner --json (기계가 읽는 주인 찾기)", () => {
  it("이름이 통째로 같은 제품의 주인 번호와 맡은 것·기대는 쪽을 준다", () => {
    const r = ownersJsonOf(findProducts(TABLE, "전화망", { exact: true }), "전화망", TABLE, HINT);
    expect(r).toEqual({ ok: true, json: { format: 1, query: "전화망", products: [{ name: "전화망", owner: "0000000000000b05", does: "에이전트끼리 글을 주고받는 길", resources: "seat.json은 Orchard가 합쳐요(쓰는 때는 각 서비스가 스스로)", projects: ["acme", "dna"], relies: [], users: [{ name: "지시 글 생성기", owner: "0000000000000b01" }] }] } });
  });
  it("주인 번호가 같으면 그 번호가 맡은 행을 모두 준다", () => {
    const r = ownersJsonOf(findProducts(TABLE, "0000000000000b01", { exact: true }), "0000000000000b01", TABLE, HINT);
    expect(r.ok && r.json.products.map((p) => p.name)).toEqual(["지시 글 생성기"]);
  });
  it("비슷한 이름·설명에 든 말로는 짐작하지 않고 분명히 실패한다", () => {
    for (const q of ["전화", "지시", "SEAT.JSON", "없는것", " "]) {
      const r = ownersJsonOf(findProducts(TABLE, q, { exact: true }), q, TABLE, HINT);
      expect(r.ok, q).toBe(false);
      expect(!r.ok && r.error, q).toContain("짐작하지 않아요");
    }
  });
  it("맞은 제품의 주인이 하나가 아니면 실패한다", () => {
    const two = table(["가", { 주인: "a, b" }]);
    const r = ownersJsonOf(findProducts(two, "가", { exact: true }), "가", two, HINT);
    expect(!r.ok && r.error).toContain("하나가 아니에요");
  });
});

describe("옛 이름", () => {
  const renamed = table(["망", { 주인: "a", "옛 이름": "전화망, 우편" }], ["생성기", { 주인: "b", "기대는 제품": "전화망" }]);
  it("기대는 제품에 옛 이름으로 적힌 것을 지금 이름으로 읽는다", () => {
    expect(productProblems(renamed)).toEqual([]);
    expect(renamed[1]).toMatchObject({ relies: ["망"] });
    expect(renamed[0]).toMatchObject({ former: ["전화망", "우편"] });
  });
  it("옛 이름으로도 찾고(--json도), 기대는 쪽이 그대로 보인다", () => {
    expect(findProducts(renamed, "전화망", { exact: true }).map((p) => p.name)).toEqual(["망"]);
    const r = ownersJsonOf(findProducts(renamed, "우편", { exact: true }), "우편", renamed, HINT);
    expect(r.ok && r.json.products[0]).toMatchObject({ name: "망", former: ["전화망", "우편"], users: [{ name: "생성기", owner: "b" }] });
    expect(renderOwners(findProducts(renamed, "전화망"), "전화망", renamed, HINT)).toContain("옛 이름: 전화망, 우편");
  });
  it("옛 이름이 다른 이름과 겹치면 표의 문제다", () => {
    expect(productProblems(table(["망", { 주인: "a", "옛 이름": "생성기" }], ["생성기", { 주인: "b" }])).join()).toContain("옛 이름 \"생성기\"");
  });
  it("기계 사본에 옛 이름이 실리고, 거꾸로 읽어도 같다", () => {
    const r = productsJsonOf("src", 1, renamed);
    expect(r.ok && r.json.products[0]).toMatchObject({ name: "망", former: ["전화망", "우편"] });
    expect(r.ok && r.json.products[1]).toMatchObject({ relies: ["망"] });
    expect(r.ok && productsOfJson(r.json)[0]).toMatchObject({ former: ["전화망", "우편"] });
    expect(renderProductsCopy(renamed)).toContain("- 옛 이름: 전화망, 우편");
  });
});
