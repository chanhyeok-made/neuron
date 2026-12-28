/**
 * 받는 함을 원천 포트(Source) 위에: 행 넣기는 넣기만 하는 길(appendOnly), 상태 바꾸기는 칸 값 바꾸기, 본문 덧붙이기는 덧붙이기다.
 * 원천 종류는 모른다: 조립 지점이 선언의 종류로 고른 원천을 준다(기본 원천이면 httpFeedbackInbox가 기본 원천 어댑터로 부른다)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */
import type { Source } from "../../contracts/source";
import type { FeedbackInbox } from "../ports";

export function sourceInbox(source: Pick<Source, "add" | "set" | "append">): FeedbackInbox {
  return {
    // 넣기만: 남의 함(neuron 제보함)에도 넣기 권한만 받은 키로 넣는다
    add: (inbox, row) => source.add(inbox, row, { appendOnly: true }),
    setValues: async (row, values) => { const r = await source.set(row, values); return r.ok ? { ok: true } : r; },
    appendBody: async (row, text) => { const r = await source.append(row, text); return r.ok ? { ok: true } : r; },
  };
}
