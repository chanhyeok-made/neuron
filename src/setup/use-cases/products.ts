/**
 * 제품 표 고치기(쓰임새): 표의 행을 읽고, 고침을 미리 판정하고(contracts/products planProductEdit), 맞을 때만 원천에 쓴다. 원천이 무엇인지는 포트(SourceStore)만 안다
 * @intent concept:product@2 principle:code.ports-adapters@1
 */
import { PRODUCT_PUBLISH_NOTE } from "../../contracts/products";
import { planProductEdit } from "../../directory";
import type { SourceStore } from "../domain/source-schema";

export type ProductEditInput = { kind: "set"; product: string; field: string; value: string } | { kind: "add"; product: string; owner: string };

export async function editProduct(source: SourceStore, table: string, edit: ProductEditInput): Promise<{ ok: true; say: string } | { ok: false; error: string }> {
  const rows = await source.rows(table);
  if (!rows.ok) return { ok: false, error: `제품 표(${table})를 읽지 못했어요: ${rows.error}` };
  const plan = planProductEdit(rows.rows, edit);
  if (!plan.ok) return plan;
  const w = plan.row ? await source.set(plan.row, plan.values) : await source.add(table, { title: plan.title, values: plan.values });
  if (!w.ok) return { ok: false, error: `제품 표(${table})에 쓰지 못했어요: ${w.error}` };
  const what = Object.entries(plan.values).map(([k, v]) => `${k} = ${v || "(빈 값)"}`).join(", ");
  return { ok: true, say: `${plan.row ? "고쳤어요" : "더했어요"}: "${plan.title}" ${what}\n${PRODUCT_PUBLISH_NOTE}` };
}
