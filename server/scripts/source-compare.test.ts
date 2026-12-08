/** 걸음 1b 나란히 보기(원천 행): 행 → 항목·관계 줄 → 행이 같은 자료와 같은 판정으로 돈다 @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { DocField } from "../../src/contracts/source";
import { type ItemOut, judgeOf, type LinkOut, rowKey, rowsFromNeuron, rowsToNeuron, type RowsDoc } from "./source-compare";

const text = (name: string): DocField => ({ name, type: "text", required: false, unique: false, noDecrease: false });
const products: RowsDoc = {
  id: "d1", title: "제품 표", fields: [text("주인"), text("기대는 제품")],
  rows: [
    { id: "p1", title: "전화망", body: "", revision: 1, values: { 주인: "aaaa" } },
    { id: "p2", title: "Silo", body: "", revision: 2, values: { 주인: "bbbb", "기대는 제품": "전화망, dna" } },
    { id: "p3", title: "dna", body: "", revision: 1, values: { 주인: "cccc, dddd", "기대는 제품": "전화망" } },
  ],
};
const asNeuron = (items: ItemOut[], links: Map<string, { name: string; to: string; rev: null }[]>): LinkOut[] =>
  items.flatMap((i) => links.get(i.id)!.map((l) => ({ from: i.id, ...l })));

describe("원천 행 → neuron → 원천 행", () => {
  it("제품 표: 기대는 제품 이름이 행 id 관계 줄이 되고, 되돌린 행이 같은 자료·같은 판정", () => {
    const { items, links, refs } = rowsToNeuron(products, "product");
    expect(refs).toBe(3);
    expect(links.get("p2")).toEqual([{ name: "기대는 제품", to: "p1", rev: null }, { name: "기대는 제품", to: "p3", rev: null }]);
    expect(items[1]!.body).toEqual({ doc: "d1", body: "", revision: 2, values: { 주인: "bbbb" }, order: 1 });
    const back = rowsFromNeuron(items, asNeuron(items, links), "product");
    expect(back.map((r) => rowKey("product", r))).toEqual(products.rows.map((r) => rowKey("product", r)));
    expect(judgeOf("product", back)).toEqual(judgeOf("product", products.rows));
    expect(judgeOf("product", products.rows)).toEqual(['제품 "dna"의 주인이 2이에요(cccc, dddd): 하나만 둬요. 여럿이 쓰는 것은 그 도구 행의 "자원과 고치는 길"에 적어요']);
  });
  it("관계 줄 하나를 잃으면 자료도 판정도 달라진다", () => {
    const { items, links } = rowsToNeuron(products, "product");
    const lost = asNeuron(items, links).filter((l) => !(l.from === "p2" && l.to === "p3"));
    const back = rowsFromNeuron(items, lost, "product");
    expect(rowKey("product", back[1]!)).not.toBe(rowKey("product", products.rows[1]!));
    expect(judgeOf("product", back.filter((r) => r.id !== "p3"))).not.toEqual(judgeOf("product", products.rows.filter((r) => r.id !== "p3")));
  });
  it("바뀐 기록: 의도 칸이 의도 id 관계 줄이 된다", () => {
    const log: RowsDoc = { id: "d2", title: "바뀐 기록", fields: [text("의도"), text("바뀜")], rows: [{ id: "c1", title: "처음 기록", body: "몸", revision: 1, values: { 의도: "principle:meta.one-source", 바뀜: "처음 기록" } }] };
    const { items, links } = rowsToNeuron(log, "change");
    expect(links.get("c1")).toEqual([{ name: "의도", to: "principle:meta.one-source", rev: null }]);
    expect(rowsFromNeuron(items, asNeuron(items, links), "change").map((r) => rowKey("change", r))).toEqual([rowKey("change", log.rows[0]!)]);
  });
  it("바뀐 기록: 항목 id가 아닌 의도 칸(목록 칸 바꿈)은 글 그대로 둔다", () => {
    const log: RowsDoc = { id: "d2", title: "바뀐 기록", fields: [text("의도")], rows: [{ id: "c2", title: "더하기", body: "", revision: 1, values: { 의도: "목록:455b/받는 문서" } }] };
    const { items, links, refs } = rowsToNeuron(log, "change");
    expect([refs, links.get("c2"), (items[0]!.body as { values: unknown }).values]).toEqual([0, [], { 의도: "목록:455b/받는 문서" }]);
    expect(rowsFromNeuron(items, [], "change").map((r) => rowKey("change", r))).toEqual([rowKey("change", log.rows[0]!)]);
  });
  it("원천 관계 칸은 값마다 줄 하나(가리킨 행을 못 읽어도 id로), 표에 없는 이름은 멈춘다", () => {
    const rel: RowsDoc = { id: "d3", title: "허락", fields: [{ ...text("근거"), type: "relation" }], rows: [{ id: "r1", title: "x", body: "", revision: 1, values: { 근거: [{ id: "t1", title: "a", values: {} }, { id: "t2", title: "b", values: {} }] } }] };
    expect(rowsToNeuron(rel, "permission").refs).toBe(2);
    const unread: RowsDoc = { ...rel, rows: [{ ...rel.rows[0]!, values: { 근거: [{ id: "t1", title: "", values: {}, unread: { error: "못 봄" } }] } }] };
    expect(rowsToNeuron(unread, "permission").links.get("r1")).toEqual([{ name: "근거", to: "t1", rev: null }]);
    const missing: RowsDoc = { ...products, rows: [{ ...products.rows[1]!, values: { "기대는 제품": "없는 것" } }] };
    expect(() => rowsToNeuron(missing, "product")).toThrow("없는 것");
  });
  it("프로젝트 목록: 관계 칸(읽는 프로젝트)이 관계 줄이 되고, 되돌린 행이 같은 자료(관계 id 포함)", () => {
    const list: RowsDoc = { id: "d4", title: "프로젝트", fields: [text(".dna"), { ...text("읽는 프로젝트"), type: "relation" }], rows: [
      { id: "a1", title: "dna", body: "", revision: 1, values: { ".dna": "h1" } },
      { id: "a2", title: "gravitor", body: "", revision: 3, values: { ".dna": "h2", "읽는 프로젝트": [{ id: "a1", title: "dna", values: {} }] } },
    ] };
    const { items, links, refs } = rowsToNeuron(list, "project");
    expect(refs).toBe(1);
    const back = rowsFromNeuron(items, asNeuron(items, links), "project");
    expect(back.map((r) => rowKey("project", r))).toEqual(list.rows.map((r) => rowKey("project", r)));
    expect(rowKey("project", rowsFromNeuron(items, [], "project")[1]!)).not.toBe(rowKey("project", list.rows[1]!));
  });
});
