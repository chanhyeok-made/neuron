/** 제품 표 고치기: 맞는 고침만 원천에 쓰고, 표를 틀리게 하는 고침은 막는다 @intent concept:product@2 principle:code.same-check@1 */
import { describe, expect, it } from "vitest";
import { PRODUCT_PUBLISH_NOTE } from "../../contracts/products";
import { planProductEdit, productFieldNamed } from "../../directory";
import { memorySource } from "../adapters/memory-source";
import { PART_SCHEMAS } from "../domain/source-schema";
import { editProduct } from "./products";

async function table() {
  const s = memorySource();
  const t = await s.provision(PART_SCHEMAS.products, "dna", "products");
  if (!t.ok) throw new Error(t.error);
  await s.add(t.ref, { title: "전화망", values: { 주인: "a1" } });
  await s.add(t.ref, { title: "Orchard", values: { 주인: "a1", "기대는 제품": "전화망" } });
  return { s, ref: t.ref };
}
const valuesOf = async (s: Awaited<ReturnType<typeof table>>["s"], ref: string, title: string) => {
  const r = await s.rows(ref);
  return r.ok ? r.rows.find((x) => x.title === title)?.values : undefined;
};

describe("editProduct", () => {
  it("칸 하나를 고치고, 사본이 나가는 길을 답에 적는다", async () => {
    const { s, ref } = await table();
    const r = await editProduct(s, ref, { kind: "set", product: "Orchard", field: "주인", value: "b2" });
    expect(r.ok).toBe(true);
    expect(r.ok && r.say).toContain(PRODUCT_PUBLISH_NOTE);
    expect(await valuesOf(s, ref, "Orchard")).toMatchObject({ 주인: "b2", "기대는 제품": "전화망" });
  });
  it("영문 열쇠로도 칸을 고른다", async () => {
    const { s, ref } = await table();
    expect((await editProduct(s, ref, { kind: "set", product: "Orchard", field: "does", value: "자리" })).ok).toBe(true);
    expect(await valuesOf(s, ref, "Orchard")).toMatchObject({ "맡은 것": "자리" });
  });
  it("기대 역할은 (누가 날짜) 꼬리표가 있을 때만 쓴다", async () => {
    const { s, ref } = await table();
    expect((await editProduct(s, ref, { kind: "set", product: "Orchard", field: "expected", value: "자리를 세운다" })).ok).toBe(false);
    expect((await editProduct(s, ref, { kind: "set", product: "Orchard", field: "기대 역할", value: "자리를 세운다 (가람 2026-11-12)" })).ok).toBe(true);
    expect((await editProduct(s, ref, { kind: "set", product: "Orchard", field: "guess", value: "열쇠도 싣는다 (dna 2026-11-12, 대화 088af696)" })).ok).toBe(true);
    expect(await valuesOf(s, ref, "Orchard")).toMatchObject({ "기대 역할": "자리를 세운다 (가람 2026-11-12)", "기대 역할 추측": "열쇠도 싣는다 (dna 2026-11-12, 대화 088af696)" });
  });
  it("주인을 비우거나 둘로 만드는 고침은 쓰지 않는다", async () => {
    const { s, ref } = await table();
    for (const value of ["", "a1, b2"]) {
      const r = await editProduct(s, ref, { kind: "set", product: "Orchard", field: "주인", value });
      expect(r.ok).toBe(false);
    }
    expect(await valuesOf(s, ref, "Orchard")).toMatchObject({ 주인: "a1" });
  });
  it("표에 없는 기대는 제품을 적는 고침도 막는다", async () => {
    const { s, ref } = await table();
    const r = await editProduct(s, ref, { kind: "set", product: "Orchard", field: "기대는 제품", value: "없는 제품" });
    expect(!r.ok && r.error).toContain("없는 제품");
  });
  it("새 제품은 주인 하나로 더하고, 있는 이름은 더하지 않는다", async () => {
    const { s, ref } = await table();
    expect((await editProduct(s, ref, { kind: "add", product: "온실", owner: "a1" })).ok).toBe(true);
    expect(await valuesOf(s, ref, "온실")).toMatchObject({ 주인: "a1" });
    expect((await editProduct(s, ref, { kind: "add", product: "온실", owner: "a1" })).ok).toBe(false);
    expect((await editProduct(s, ref, { kind: "add", product: "새것", owner: "a, b" })).ok).toBe(false);
  });
  it("없는 제품·모르는 칸은 분명히 실패한다", async () => {
    const { s, ref } = await table();
    expect((await editProduct(s, ref, { kind: "set", product: "없음", field: "주인", value: "a" })).ok).toBe(false);
    expect((await editProduct(s, ref, { kind: "set", product: "Orchard", field: "담당자", value: "a" })).ok).toBe(false);
  });
  it("이름을 바꾸면 지금 이름이 옛 이름 칸에 남고, 옛 이름으로 적은 기댐·고침이 그대로 같은 행을 가리킨다", async () => {
    const { s, ref } = await table();
    const r = await editProduct(s, ref, { kind: "rename", product: "전화망", to: "망" }, s);
    expect(r.ok && r.say).toContain('"전화망" → "망"');
    expect(await valuesOf(s, ref, "망")).toMatchObject({ "옛 이름": "전화망" });
    expect((await editProduct(s, ref, { kind: "set", product: "전화망", field: "맡은 것", value: "글 길" })).ok).toBe(true);
    expect(await valuesOf(s, ref, "망")).toMatchObject({ "맡은 것": "글 길" });
    expect((await editProduct(s, ref, { kind: "set", product: "Orchard", field: "주인", value: "b2" })).ok).toBe(true);
    expect((await editProduct(s, ref, { kind: "rename", product: "망", to: "전화망" }, s)).ok).toBe(true);
    expect(await valuesOf(s, ref, "전화망")).toMatchObject({ "옛 이름": "망" });
  });
  it("이름 바꾸기는 다른 이름과 겹치거나 제목을 쓸 길이 없으면 쓰지 않는다", async () => {
    const { s, ref } = await table();
    expect((await editProduct(s, ref, { kind: "rename", product: "전화망", to: "Orchard" }, s)).ok).toBe(false);
    expect((await editProduct(s, ref, { kind: "rename", product: "전화망", to: "망" })).ok).toBe(false);
    expect(await valuesOf(s, ref, "전화망")).toBeDefined();
  });
});

describe("planProductEdit", () => {
  it("고치기 전부터 있던 문제는 그 고침 탓으로 막지 않는다", () => {
    const rows = [{ id: "1", title: "가", values: {} }, { id: "2", title: "나", values: { 주인: "b" } }];
    expect(planProductEdit(rows, { kind: "set", product: "나", field: "맡은 것", value: "x" }).ok).toBe(true);
    expect(planProductEdit(rows, { kind: "set", product: "가", field: "주인", value: "a" }).ok).toBe(true);
  });
  it("칸 이름", () => {
    expect(productFieldNamed("owner")).toBe("주인");
    expect(productFieldNamed("자원과 고치는 길")).toBe("자원과 고치는 길");
    expect(productFieldNamed("x")).toBeUndefined();
  });
});
