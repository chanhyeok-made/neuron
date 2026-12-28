/**
 * 재기 싱크 어댑터(싱크를 모른다): 깐 보내는 길(MetricWire)로 이벤트를 한 번에 받는 수씩 차례로 보낸다(훅 스크립트와 같은 함수).
 * 하나라도 못 보내면 실패로 돌려 모두 쌓게 한다(먼저 간 묶음을 다시 보내도 같은 uuid는 한 번만 센다)
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1 rule:neuron.abstract-first@1
 */
import type { RuleEvent } from "../domain/event";
import { COUNT_FIELDS } from "../domain/wire";
import type { MetricSink, MetricWire } from "../ports";

/** 보낼 곳·키(조립 지점이 env와 함께 읽는다) */
export { METRIC_SINK } from "../domain/wire";

export function wireSink(wire: MetricWire, host: string, key: string, fetchImpl: typeof fetch = fetch, max: number = wire.batchMax): MetricSink {
  return {
    async send(events: readonly RuleEvent[]) {
      for (const body of wire.bodiesOf(events, max, COUNT_FIELDS)) {
        const q = wire.requestOf(host, key, body);
        const res = await fetchImpl(q.url, q.init);
        if (!res.ok) return { ok: false, error: `재기 싱크 ${res.status}` };
      }
      return { ok: true };
    },
  };
}
