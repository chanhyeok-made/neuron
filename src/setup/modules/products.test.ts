/** 제품 표 모듈: 주인이 하나인 표만 꾸러미 사본으로 싣고, 아니면 막는다 @intent concept:product@2 principle:code.decisive-checks@1 */
import { describe, expect, it } from "vitest";
import { PRODUCT_SCHEMA, PRODUCTS_COPY, PRODUCTS_JSON } from "../../directory";
import type { NeuronConfig } from "../domain/config";
import { PART_SCHEMAS } from "../domain/source-schema";
import { withProducts } from "../use-cases/init";
import { productsModule } from "./products";

const TABLE = "9148730e-fd74-4b9e-9cb5-ba83d6d55969";
const c: NeuronConfig = { project: { name: "dna" }, products: { table: TABLE } };
const seen = PART_SCHEMAS.products.fields.map((f) => ({ name: f.name, type: f.type, required: false, unique: false, noDecrease: false }));
const facts = (rows: { id: string; title: string; body: string; values: Record<string, string> }[]) => ({ docs: { [TABLE]: { revision: 4, body: "", fields: seen, rows } } }) as never;
const row = (title: string, values: Record<string, string>) => ({ id: title, title, body: "", values });

describe("제품 표 모듈", () => {
  it("선언에 products가 있을 때만 켜지고, 표 id가 uuid가 아니면 알린다", () => {
    expect(productsModule.enabled({ project: { name: "x" } })).toBe(false);
    expect(productsModule.enabled(c)).toBe(true);
    expect(productsModule.problems!({ ...c, products: { table: "표" } }, []).length).toBe(1);
  });
  it("주인이 하나씩이면 꾸러미 사본을 판과 함께 만든다", () => {
    const out = productsModule.contribute(c, facts([row("전화망", { 주인: "a1", "맡은 것": "글 주고받기" }), row("지시 글", { 주인: "b2", "기대는 제품": "전화망" })]));
    expect(out.needs).toEqual([]);
    const e = out.edits![0]!;
    expect(e.path).toBe(PRODUCTS_COPY);
    expect(e.what).toBe("제품 표 사본 ← 판 4");
    const text = e.next(null)!;
    expect(text).toContain(`원천 문서 ${TABLE} · 판 4`);
    expect(text).toContain("## 전화망\n- 맡은 것: 글 주고받기\n- 주인: a1\n\n## 지시 글\n- 주인: b2\n- 기대는 제품: 전화망");
    // 같은 판의 기계 사본은 행 id로 기댐을 잇는다(문지기·neuron owner가 읽는다)
    const json = out.edits![1]!;
    expect(json.path).toBe(PRODUCTS_JSON);
    expect(JSON.parse(json.next(null)).products[1]).toEqual({ id: "지시 글", name: "지시 글", owner: "b2", relies: ["전화망"], projects: [], does: "", resources: "" });
  });
  it("주인이 없거나 둘이면 사본을 만들지 않고 막는다", () => {
    const out = productsModule.contribute(c, facts([row("없음", {}), row("둘", { 주인: "a, b" })]));
    expect(out.edits).toBeUndefined();
    expect(out.needs!.filter((n) => n.blocks && n.packaged)).toHaveLength(2);
  });
  it("표의 칸이 명세와 다르면 알린다", () => {
    const out = productsModule.contribute(c, { docs: { [TABLE]: { revision: 1, body: "", fields: seen.filter((f) => f.name !== "주인"), rows: [] } } } as never);
    expect(out.needs!.some((n) => n.say.includes("주인"))).toBe(true);
  });
});

describe("표 계약과 스키마", () => {
  it("원천 스키마는 계약의 칸을 그대로 쓴다", () => {
    expect(PART_SCHEMAS.products.fields.map((f) => f.name)).toEqual(expect.arrayContaining(PRODUCT_SCHEMA.map((f) => f.name)));
  });
});

describe("products init의 선언 더하기", () => {
  it("끝 줄 앞에 products를 더하고, 이미 있으면 null", () => {
    const next = withProducts('export default defineConfig({\n  project: { name: "dna" },\n});\n', TABLE)!;
    expect(next).toContain(`products: { table: "${TABLE}" }`);
    expect(withProducts(next, TABLE)).toBeNull();
  });
});
