/**
 * 처음 켜기 승인 바람 알리기(걸음 6d 쓰임새): 자리가 세션을 열며 받은 훅 항목에서 부탁할 것을 골라(domain/hook-notice) 사람에게 한 번 허락을 부탁하고,
 * 항목마다 부탁한 기록(종류 hook-approval-ask)을 neuron에 남긴다. 다음 자리는 그 기록을 보고 다시 부탁하지 않는다.
 * 부탁이 실패하면 기록을 쓰지 않는다(다음 세션이 다시 부탁한다). 세션은 막지 않는다: 부르는 쪽이 상한을 두고 까닭만 남긴다
 * @intent principle:code.contain-failure@1 principle:data.facts-only@1 principle:meta.trigger-over-timer@1
 */
import { approvalAskOf, approvalsWanted, askRecordId } from "../domain/hook-notice";
import { HOOK_ASK_KIND, type ItemLike } from "../domain/hook-items";
import type { ApprovalAsk, NeuronStore } from "../ports";

/** 세션 시작에서 부탁에 쓰는 상한(부탁 한 번 + 기록 쓰기) */
export const NOTICE_MS = 5000;

export type HookNotice = { asked: string[]; conv?: string } | { asked: []; error: string };

export async function noticeHookApprovals(items: readonly ItemLike[], ask: ApprovalAsk, store: Pick<NeuronStore, "putItem">, cli: string, now: () => string = () => new Date().toISOString()): Promise<HookNotice> {
  const ids = approvalsWanted(items);
  if (!ids.length) return { asked: [] };
  const r = await ask.ask(approvalAskOf(ids, cli));
  if (!r.ok) return { asked: [], error: r.error };
  const at = now();
  for (const id of ids) await store.putItem({ id: askRecordId(id), kind: HOOK_ASK_KIND, line: `${id} 처음 켜기 허락 부탁`, body: { item: id, conv: r.conv, at } }, `훅 항목 ${id}의 처음 켜기 허락을 부탁했어요(대화 ${r.conv})`);
  return { asked: ids, conv: r.conv };
}
