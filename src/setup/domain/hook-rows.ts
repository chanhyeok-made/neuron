/** 꾸러미가 정본인 훅 항목(판정·승인 바람 알리기)을 neuron 항목 꼴로: 배포 뒤 맞추기(server/scripts/frame-sync.ts)와 render sync가 같은 함수로 고른다 @intent principle:code.one-implementation@1 */
import { HOOK_KIND, JUDGE_ITEMS } from "./hook-items";
import { NOTICE_ITEMS } from "./hook-notice";
import { JUDGES } from "./judges";
import { canon, type ItemOut } from "./neuron-rows";

export const PACKAGE_HOOK_ITEMS: readonly ItemOut[] = [...JUDGE_ITEMS, ...NOTICE_ITEMS].map(({ id, ...body }) => (
  { id, kind: HOOK_KIND, line: `${body.judge ? JUDGES[body.judge as keyof typeof JUDGES].say : "승인 바람 알리기"} · ${body.moment}`, body }));

/** 순수: 지금 항목과 달라 새로 쓸 훅 항목 */
export function newHookItems(now: readonly ItemOut[]): ItemOut[] {
  const by = new Map(now.map((i) => [i.id, i]));
  return PACKAGE_HOOK_ITEMS.filter((it) => { const b = by.get(it.id); return !(b && b.kind === it.kind && b.line === it.line && canon(b.body) === canon(it.body)); });
}
