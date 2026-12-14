/**
 * 훅 항목 처음 켜기 승인(걸음 6c 쓰임새): 사람이 허락 부탁에 누른 허락 글(대화#차례)을 읽어, 부탁 글에 든 훅 항목마다 그 항목의 지금 pin으로 승인 기록(종류 hook-approval)을 neuron에 쓴다.
 * 허락하는 사람은 조직의 사람(approvers)이고, 부탁 글에 항목 id가 통째로 있어야 그 항목의 허락이다(intent의 approvalOf와 같은 판정).
 * 승인 기록에 허락 원문(누가·언제·부탁 글)을 베낀다: 전화망은 글을 30일만 쥔다. 읽지 못하거나 항목이 틀리면 아무것도 쓰지 않고 분명히 실패한다
 * @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 principle:meta.worklog@3
 */
import { approvalOf, approvalRef } from "../../intent/changes";
import { checkHookItem, HOOK_APPROVAL_KIND, HOOK_KIND, type HookApproval } from "../domain/hook-items";
import type { ItemOut } from "../domain/neuron-rows";
import { GLOBAL_APPROVERS } from "../modules/intent";
import type { Approvals, NeuronStore, NoPhone } from "../ports";

/** 승인 기록의 id: 항목과 pin마다 하나(같은 승인을 다시 넣어도 한 줄) */
export const hookApprovalId = (item: string, pin: Readonly<Record<string, string>>) => {
  const key = Object.keys(pin).sort().map((k) => `${k}=${pin[k]}`).join(",");
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return `hook-approval:${item}:${h.toString(16).padStart(8, "0")}`;
};

export async function approveHooks(store: Pick<NeuronStore, "items" | "putItem">, approvals: Approvals | NoPhone, ids: readonly string[], approval: string, approvers: readonly string[] = GLOBAL_APPROVERS): Promise<{ ok: true; wrote: string[] } | { ok: false; problems: string[] }> {
  const ref = approvalRef(approval);
  if (!ref) return { ok: false, problems: [`--approval은 <대화 id 20자리>#<차례>예요(받은 것 ${approval})`] };
  if (!ids.length) return { ok: false, problems: ["켤 훅 항목 id를 하나 이상 줘요"] };
  if ("missing" in approvals) return { ok: false, problems: [`허락을 확인할 전화기가 없어요(${approvals.missing}): 자리가 띄운 세션에서 돌려요`] };
  const r = await approvals.read(ref.conv);
  if (!r.ok) return { ok: false, problems: [r.error] };
  const from = r.messages.find((m) => m.seq === ref.seq)?.from;
  const all = await store.items([HOOK_KIND]);
  const problems: string[] = [], out: ItemOut[] = [];
  for (const id of ids) {
    const x = all.find((i) => i.id === id && i.kind === HOOK_KIND);
    if (!x) { problems.push(`${id}: neuron에 종류 ${HOOK_KIND} 항목이 없어요`); continue; }
    const c = checkHookItem(id, x.body);
    if (!c.ok) { problems.push(`${id}: ${c.errors.join(", ")}`); continue; }
    if (!c.item.pin) { problems.push(`${id}: 꾸러미 안 판정(builtin)은 승인 없이 그려요`); continue; }
    const v = approvalOf(ref, r.messages, id, approvers, r.labels, r.gone);
    if (!v.ok) { problems.push(v.problem); continue; }
    const body: HookApproval & { approval: { ref: string; at: string; ask: string } } = { item: id, pin: c.item.pin, by: { number: from!, as: "person" }, approval: { ref: v.approved.ref, at: v.approved.at, ask: v.approved.ask } };
    out.push({ id: hookApprovalId(id, c.item.pin), kind: HOOK_APPROVAL_KIND, line: `${id} 처음 켜기 · ${v.approved.by}`, body });
  }
  if (problems.length) return { ok: false, problems };
  for (const it of out) await store.putItem(it, `훅 항목 ${(it.body as { item: string }).item} 처음 켜기 승인(대화 ${ref.conv} 차례 ${ref.seq})`);
  return { ok: true, wrote: out.map((i) => i.id) };
}
