/**
 * 제품 표(주인 지도): 원천의 제품 표 데이터베이스를 꾸러미 사본 둘(기계 사본 intents/products.json·사람 사본 intents/products.md)로 싣고, 주인이 하나인지 본다.
 * 칸·읽는 계약·판정은 따로 선 단위 src/directory 한 곳이 정하고(docs/directory.md), 표 DB는 `neuron products init`이 원천에 만든다. 어느 저장소에서든 `neuron owner`가 기계 사본을 키 없이 읽는다.
 * 원천 읽기는 의도와 같은 길(intent.source)이다. 표가 앞서도 막지 않는다(warn): 주인의 다음 apply가 사본을 들여온다.
 * 같은 원천·같은 판에서 기계 사본(intents/products.json, 행 id를 싣는다)도 함께 만든다: 문지기와 계약 선언(contracts 모듈)이 읽는다(모양은 contracts/product-contracts.ts)
 * @intent concept:product@2 principle:code.declared-implemented@1
 */
import { isSourceRef } from "../../contracts/source";
import { renderJson } from "../../contracts/product-contracts";
import { PRODUCTS_COPY, PRODUCTS_JSON, productProblems, productsJsonOf, productsOfRows, renderProductsCopy } from "../../directory";
import { snapshotOf } from "../../intent/format";
import { PART_SCHEMAS } from "../domain/source-schema";
import type { Facts } from "../domain/facts";
import type { CommitModule, Need } from "../domain/module";
import { notDatabase, shapeNeeds } from "../domain/source-shape";


export const productsModule: CommitModule = {
  id: "products",
  session: false,
  enabled: (c) => !!c.products,
  problems: (c) => (isSourceRef(c.products!.table) ? [] : ["products.table은 원천의 제품 표 데이터베이스 id예요"]),
  wants: (c) => (c.intent?.source ? { docs: [{ source: c.intent.source, ids: [c.products!.table] }] } : {}),
  contribute(c, f: Facts) {
    const table = c.products!.table;
    const d = f.docs?.[table];
    const needs: Need[] = [];
    if (f.docErrors?.[table]) return { needs: [{ by: "products", who: "human", say: `제품 표 ${table}를 잠깐 읽지 못했어요(네트워크, ${f.docErrors[table]}): 다음 검사가 다시 봐요`, packaged: true }] };
    if (!d) return {};
    const shape = notDatabase("제품 표", table, d);
    if (shape) return { needs: [{ by: "products", who: "agent", say: shape, packaged: true }] };
    if (d.fields?.length) needs.push(...shapeNeeds("products", `제품 표 ${table}`, PART_SCHEMAS.products, d.fields));
    const products = productsOfRows(d.rows ?? []);
    // 주인이 없거나 둘이면 사본을 만들지 않고 막는다: 틀린 표가 모든 저장소에 퍼지면 주인 핑퐁이 그대로 퍼진다(principle:code.decisive-checks)
    const problems = productProblems(products);
    for (const say of problems) needs.push({ by: "products", who: "agent", say: `제품 표: ${say}`, blocks: true, packaged: true });
    if (problems.length) return { needs };
    const json = productsJsonOf(table, d.revision, products);
    if (!json.ok) return { needs: [...needs, ...json.problems.map((say) => ({ by: "products", who: "agent" as const, say: `제품 표: ${say}`, blocks: true as const, packaged: true as const }))] };
    return { needs, edits: [
      { path: PRODUCTS_COPY, by: "products", packaged: true, what: `제품 표 사본 ← 판 ${d.revision}`, drift: "warn", next: () => snapshotOf(table, d.revision, renderProductsCopy(products)) },
      { path: PRODUCTS_JSON, by: "products", packaged: true, what: `제품 표 기계 사본 ← 판 ${d.revision}`, drift: "warn", next: () => renderJson(json.json) },
    ] };
  },
};
