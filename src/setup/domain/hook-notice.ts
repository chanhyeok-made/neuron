/**
 * 처음 켜기 승인 바람 알리기(걸음 6d, 순수): neuron 훅 항목 가운데 실행 파일을 부르는데 사람의 처음 켜기 승인이 없는 것을 골라,
 * 사건 approval-wanted에 단 꾸러미 안 동작(ask-approval)으로 사람에게 허락을 한 번 부탁하게 한다.
 * - 틀은 "사람에게 허락을 부탁한다"(포트 ApprovalAsk)만 안다. 누구에게·어느 망으로는 조립의 구현이 정한다(대화 630a2a0ffa1e1b0a7581 차례 2)
 * - 부탁은 항목마다 한 번: 부탁한 기록(종류 hook-approval-ask)이 있으면 다시 하지 않는다. 승인은 조직에 하나라 자리마다 따로 묻지 않는다
 * - 판 올림(pin 바뀜)은 도구 주인 에이전트가 승인한다(대화 4eac891327358c8dbf65 차례 69): 이 알림은 처음 켜기만 본다
 * @intent principle:code.ports-adapters@1 principle:code.policy-as-data@1 principle:code.checked-at-boundary@1
 */
import { checkHookApproval, HOOK_APPROVAL_KIND } from "../../contracts/hook-approval";
import { checkHookItem, HOOK_ASK_KIND, HOOK_KIND, type HookItem, type ItemLike } from "./hook-items";

/** 꾸러미 안 동작: 사람에게 허락을 부탁한다 */
export const ASK_APPROVAL = "ask-approval";
/** 부탁한 기록의 id(항목마다 하나) */
export const askRecordId = (item: string) => `${HOOK_ASK_KIND}:${item}`;

/** 우리 층 항목: 승인 바람이 나면 사람에게 허락을 부탁한다(render sync가 판정 항목과 함께 들인다) */
export const NOTICE_ITEMS: readonly HookItem[] = [
  { id: "hook:notice.approval-wanted", moment: "approval-wanted", call: { builtin: ASK_APPROVAL }, onFail: "open", mayBlock: false, async: true },
];

/**
 * 지금 부탁할 항목(순수): 사건 훅(approval-wanted → ask-approval)이 있을 때만, 실행 파일을 부르는 훅 항목 가운데
 * 사람 승인도 부탁한 기록도 없는 것. 모양이 틀린 항목은 부탁하지 않는다(그리기가 받지 않는 항목이라)
 */
export function approvalsWanted(items: readonly ItemLike[]): string[] {
  const hooks = items.filter((x) => x.kind === HOOK_KIND).flatMap((x) => { const r = checkHookItem(x.id, x.body); return r.ok ? [r.item] : []; });
  if (!hooks.some((h) => h.moment === "approval-wanted" && "builtin" in h.call && h.call.builtin === ASK_APPROVAL)) return [];
  const approved = new Set(items.filter((x) => x.kind === HOOK_APPROVAL_KIND).flatMap((x) => { const r = checkHookApproval(x.body); return r.ok && r.approval.by.as === "person" ? [r.approval.item] : []; }));
  const asked = new Set(items.filter((x) => x.kind === HOOK_ASK_KIND).flatMap((x) => { const b = x.body as { item?: unknown } | null; return b && typeof b.item === "string" ? [b.item] : []; }));
  return hooks.filter((h) => "command" in h.call && !approved.has(h.id) && !asked.has(h.id)).map((h) => h.id).sort();
}

/** 허락 부탁 글(사람이 이 글만 보고 고른다). 허락 글을 옮겨 쓰는 판정(approvalOf)이 부탁 글에서 항목 id를 통째로 찾는다 */
export function approvalAskOf(ids: readonly string[], cli: string): { what: string; why: string; change: string } {
  return {
    what: `훅 항목 처음 켜기: ${ids.join(", ")}`,
    why: "도구가 neuron에 낸 훅 항목이에요. 실행 파일을 부르는 훅이라 사람이 한 번 켜야 자리가 세션에 달아요. 그 뒤의 판 올림은 도구 주인 에이전트가 승인해요.",
    change: `허락하면 이 번호의 세션이 \`${cli} render approve ${ids.join(" ")} --approval <이 대화>#<허락 차례>\`로 승인 기록을 써요. 허락하지 않으면 그 훅은 달리지 않아요.`,
  };
}
