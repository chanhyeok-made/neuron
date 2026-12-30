import type { MetricWire, RuleEvent } from "../../frame";
/**
 * tracer 보내는 길(구현 예): 이벤트를 /v1/ingest.events로 보낸다(ingest 키는 넣기만 되는 키). 틀은 이 길을 MetricWire 모양으로만 받는다(우리 층 src/our/metrics.ts가 깐다).
 * 함수는 스스로 완결되어 훅 스크립트에도 글로 옮겨 싣는다(uses)
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1
 */

/**
 * tracer가 받는 모양(순수): POST /v1/ingest.events {batch:[{event, distinct_id, properties, timestamp, uuid}]}. 같은 uuid는 한 번만 센다(다시 보내도 안전).
 * distinct_id는 세션(없으면 저장소), 때는 timestamp로, 나머지 칸은 properties에(2026-11-14 전화 대화 b680c57a177880bd3e6e 차례 2).
 * flat에 든 칸(정해진 키의 수 묶음: tokens·unread 등)은 `칸_키`로 펴서 맨 위에 둔다: tracer는 사건 속성의 맨 위 키만 읽어 안쪽 칸으로 묶거나 더하지 못한다(2026-11-15 전화 대화 4cf6401b3251a278e480 차례 15)
 */
export function tracerBatchOf(events: readonly RuleEvent[], flat: readonly string[] = []): { batch: Record<string, unknown>[] } {
  return {
    batch: events.map(({ id, at, kind, ...rest }) => {
      const properties: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rest)) {
        if (flat.includes(k) && v && typeof v === "object" && !Array.isArray(v)) for (const [n, c] of Object.entries(v)) properties[`${k}_${n}`] = c;
        else properties[k] = v;
      }
      return { event: kind, distinct_id: String(rest.session ?? rest.repo ?? "unknown"), properties, timestamp: at, uuid: id };
    }),
  };
}

/** 한 번에 받는 수(max)씩 나눈 본문들(순수): 빈 목록이면 보낼 것이 없다 */
export function tracerBatchesOf(events: readonly RuleEvent[], max: number, flat: readonly string[] = []): { batch: Record<string, unknown>[] }[] {
  const out: { batch: Record<string, unknown>[] }[] = [];
  for (let i = 0; i < events.length; i += max) out.push(tracerBatchOf(events.slice(i, i + max), flat));
  return out;
}

/** 본문 하나를 보낼 요청: 넣기 키는 Bearer 머리에 */
export function tracerRequestOf(host: string, key: string, body: unknown): { url: string; init: { method: string; headers: Record<string, string>; body: string } } {
  return { url: host.replace(/\/$/, "") + "/v1/ingest.events", init: { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + key }, body: JSON.stringify(body) } };
}

/**
 * batchMax: tracer가 한 번에 받는 수(1000, 2026-11-15 전화 대화 4cf6401b3251a278e480 차례 11). 쌓인 것은 1MB(약 3천 건)까지 한 번에 나가서 나눠 보낸다.
 * env: 깔린 저장소·금고 사본이 읽는 이름(0.388.0 앞에는 틀의 METRIC_SINK에 있었다, 이름은 그대로)
 */
export const TRACER_WIRE: MetricWire = { bodiesOf: tracerBatchesOf, requestOf: tracerRequestOf, batchMax: 1000, env: { key: "NEURON_TRACER_KEY", host: "NEURON_TRACER_HOST", queryKey: "NEURON_TRACER_QUERY_KEY" }, uses: [tracerBatchOf] };
