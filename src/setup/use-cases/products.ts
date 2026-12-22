/**
 * 제품 표 고치기(쓰임새): 표의 행을 읽고, 고침을 미리 판정하고(contracts/products planProductEdit), 맞을 때만 원천에 쓴다. 원천이 무엇인지는 포트(SourceStore)만 안다
 * @intent concept:product@2 principle:code.ports-adapters@1
 */
import { PRODUCT_PUBLISH_NOTE } from "../../contracts/products";
import { planProductEdit, type ProductEditInput } from "../../directory";
import type { Source, SourceStore } from "../domain/source-schema";

export type { ProductEditInput };

/** text는 행 제목을 쓰는 길(이름 바꾸기에만 쓴다). 없으면 이름 바꾸기를 막는다 */
export async function editProduct(source: SourceStore, table: string, edit: ProductEditInput, text?: Pick<Source, "setText">): Promise<{ ok: true; say: string } | { ok: false; error: string }> {
  const rows = await source.rows(table);
  if (!rows.ok) return { ok: false, error: `제품 표(${table})를 읽지 못했어요: ${rows.error}` };
  const plan = planProductEdit(rows.rows, edit);
  if (!plan.ok) return plan;
  if (plan.retitle) {
    // 옛 이름을 먼저 적고 제목을 바꾼다: 사이에 멈춰도 지금 이름이 옛 이름 칸과 겹칠 뿐 아무 이름도 잃지 않는다(다시 돌리면 끝난다)
    if (!text) return { ok: false, error: `제품 표(${table})의 행 제목을 쓰는 길이 이 자리에 없어요: 이름을 바꾸지 않았어요` };
    const f = await source.set(plan.row!, plan.values);
    if (!f.ok) return { ok: false, error: `제품 표(${table})에 쓰지 못했어요: ${f.error}` };
    // 칸을 쓰면 행의 판이 오르니 제목은 다시 읽은 판으로 쓴다
    const again = await source.rows(table);
    const revision = again.ok ? again.rows.find((r) => r.id === plan.row)?.revision : undefined;
    if (revision === undefined) return { ok: false, error: `제품 표(${table})의 행 판을 다시 읽지 못했어요(옛 이름 칸은 썼어요): 같은 명령을 다시 돌려요` };
    const t = await text.setText(plan.row!, { title: plan.title, revision });
    if (!t.ok) return { ok: false, error: `제품 표(${table})의 행 제목을 바꾸지 못했어요(옛 이름 칸은 썼어요): ${t.error}` };
    return { ok: true, say: `이름을 바꿨어요: "${edit.product.trim()}" → "${plan.title}" (옛 이름: ${Object.values(plan.values)[0]})\n${PRODUCT_PUBLISH_NOTE}` };
  }
  const w = plan.row ? await source.set(plan.row, plan.values) : await source.add(table, { title: plan.title, values: plan.values });
  if (!w.ok) return { ok: false, error: `제품 표(${table})에 쓰지 못했어요: ${w.error}` };
  const what = Object.entries(plan.values).map(([k, v]) => `${k} = ${v || "(빈 값)"}`).join(", ");
  return { ok: true, say: `${plan.row ? "고쳤어요" : "더했어요"}: "${plan.title}" ${what}\n${PRODUCT_PUBLISH_NOTE}` };
}
