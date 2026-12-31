import { answerOf, type EventKind, type EventRow, type Filter, type MetricQuery, type PairAsk, type PairValue, type QuestionArgs, type QuestionId, type TrendAsk, type TrendReader } from "../../frame";
/**
 * tracer 읽기 어댑터: neuron 프로젝트를 read 범위 키(금고 tracer-read-neuron, 환경 변수 NEURON_TRACER_QUERY_KEY)로 읽는다.
 * 질의 하나가 `POST /v1/query.trends`(기간 전체 한 칸 `interval: "all"`, tracer #182) 하나이고, 원본 줄은 `POST /v1/query.events`를 쪽(1000건)마다 이어 읽는다.
 * 답은 들어오는 이 경계에서 모양을 한 번 보고, 어긋나거나 실패하면 던진다(묻기가 받아 알린다). 질문마다 답을 짓는 법은 domain/answers에 있다
 * @intent principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */

/** tracer가 한 번에 주는 원본 줄 수(넘기면 400). 한 질문이 읽는 쪽의 상한: 그 넘게 쌓이면 기간을 줄이라고 알린다 */
export const EVENTS_PAGE = 1000;
export const EVENTS_PAGES_MAX = 200;
/**
 * 한 질문의 질의를 한 번에 몇 개까지 함께 보내나. 명령을 여럿 함께 띄우면 그 수만큼 곱해진다:
 * 6이던 2026-12-30 03:06Z에 명령 13개가 질의 392개를 한꺼번에 보냈고, 그 27초에 tracer의 수집 응답 180건이 1초를 넘었다(전화 대화 0e08986c78b0381e5a64 차례 3)
 */
export const PARALLEL = 2;

type Window = { from: string; to: string };
type Post = (path: string, body: unknown) => Promise<unknown>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const wireFilters = (fs: readonly Filter[] | undefined) => (fs?.length ? { filters: fs } : {});

/** 줄 하나의 값(기간 전체 한 칸이라 칸이 하나가 아니면 어긋난 것이다) */
function valueOf(points: unknown): number | null {
  if (!Array.isArray(points) || points.length !== 1) throw new Error("tracer query.trends 답의 줄에 칸이 하나가 아니에요");
  const v = isObj(points[0]) ? points[0].value : undefined;
  if (!(v === null || typeof v === "number")) throw new Error(`tracer query.trends 값이 수가 아니에요: ${JSON.stringify(v)}`);
  return v;
}

/** query.trends 답 → 나눈 값마다 값 하나 */
export function trendOf(j: unknown): Map<string, number | null> {
  if (!isObj(j) || !Array.isArray(j.series)) throw new Error("tracer query.trends 답에 series가 없어요");
  const out = new Map<string, number | null>();
  for (const s of j.series) {
    if (!isObj(s) || typeof s.label !== "string") throw new Error("tracer query.trends 답의 줄에 label이 없어요");
    out.set(s.label, valueOf(s.points));
  }
  return out;
}

/** 두 속성으로 나눈 query.trends 답 → 짝마다 값 하나. 짝은 labels로만 가른다(label은 이은 글이라 다른 짝이 같을 수 있다). labels가 없으면 breakdowns를 모르는 서버라 던진다 */
export function pairsOf(j: unknown): PairValue[] {
  if (!isObj(j) || !Array.isArray(j.series)) throw new Error("tracer query.trends 답에 series가 없어요");
  return j.series.map((s) => {
    const labels = isObj(s) ? s.labels : undefined;
    if (!isObj(s) || !Array.isArray(labels) || labels.length !== 2 || typeof labels[0] !== "string" || typeof labels[1] !== "string") throw new Error("tracer query.trends 답에 labels(나눈 값 둘)가 없어요");
    return { labels: [labels[0], labels[1]], value: valueOf(s.points) };
  });
}

/** query.events 답 → 원본 줄 */
export function eventsOf(j: unknown): EventRow[] {
  if (!isObj(j) || !Array.isArray(j.events)) throw new Error("tracer query.events 답에 events가 없어요");
  return j.events.map((e) => {
    if (!isObj(e) || typeof e.uuid !== "string" || typeof e.timestamp !== "string" || !isObj(e.properties)) throw new Error("tracer query.events 줄 모양이 달라요(uuid·timestamp·properties)");
    return { uuid: e.uuid, timestamp: e.timestamp, properties: e.properties };
  });
}

/** 함께 도는 수를 묶는다(한 질문이 질의를 수십 개 낼 때 tracer를 한꺼번에 두드리지 않게) */
function limited(n: number): <T>(run: () => Promise<T>) => Promise<T> {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async (run) => {
    if (busy >= n) await new Promise<void>((go) => waiting.push(go));
    busy++;
    try { return await run(); } finally { busy--; waiting.shift()?.(); }
  };
}

/** 기간 하나를 쥔 읽는 곳 */
export function tracerReader(post: Post, w: Window): TrendReader {
  const trends = (a: Omit<TrendAsk, "by">, by: { breakdown: string } | { breakdowns: readonly string[] }) =>
    post("query.trends", { event: a.event, from: w.from, to: w.to, interval: "all", measure: a.measure, ...by, ...(a.property ? { property: a.property } : {}), ...wireFilters(a.filters) });
  return {
    trend: async (a: TrendAsk) => trendOf(await trends(a, { breakdown: a.by })),
    pairs: async (a: PairAsk) => pairsOf(await trends(a, { breakdowns: a.by })),
    // 쪽마다 가장 늦은 줄의 시각부터 다시 읽고(시각이 같은 줄이 걸칠 수 있어) uuid로 겹친 것을 거른다. 한 쪽이 모두 같은 시각이면 더 나아가지 못해 알린다
    async events(event: EventKind, filters?: readonly Filter[]) {
      const seen = new Map<string, EventRow>();
      let from = w.from;
      for (let page = 0; page < EVENTS_PAGES_MAX; page++) {
        const rows = eventsOf(await post("query.events", { event, from, to: w.to, order: "asc", limit: EVENTS_PAGE, ...wireFilters(filters) }));
        for (const r of rows) seen.set(r.uuid, r);
        if (rows.length < EVENTS_PAGE) return [...seen.values()];
        const last = rows[rows.length - 1]!.timestamp;
        if (last === from) throw new Error(`${event} 사건이 ${from} 한 시각에 ${EVENTS_PAGE}건 넘게 있어 쪽을 넘기지 못해요`);
        from = last;
      }
      throw new Error(`${event} 사건이 ${EVENTS_PAGE * EVENTS_PAGES_MAX}건을 넘어요: 기간(days)을 줄여요`);
    },
  };
}

/** 질문에 답하는 곳: 질문마다 그때의 시각(now)에서 최근 N일 기간을 잡는다 */
export function tracerQuery(host: string, key: string, fetchImpl: typeof fetch = fetch, now: () => Date = () => new Date()): MetricQuery {
  const base = host.replace(/\/$/, "");
  return {
    async ask(id: QuestionId, args: QuestionArgs) {
      const gate = limited(PARALLEL);
      const post: Post = (path, body) => gate(async () => {
        const res = await fetchImpl(`${base}/v1/${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
        const j: unknown = await res.json().catch(() => null);
        if (isObj(j) && j.error === "result_too_large") throw new Error(`tracer ${path} ${res.status}: 나눈 값이 ${String(j.series)}개라 상한 ${String(j.limit)}개를 넘어요. 기간(days)을 줄여요`);
        if (!res.ok) throw new Error(`tracer ${path} ${res.status}${isObj(j) && typeof j.message === "string" ? `: ${j.message.slice(0, 300)}` : ""}`);
        return j;
      });
      const to = now();
      const w = { from: new Date(to.getTime() - args.days * 86_400_000).toISOString(), to: to.toISOString() };
      try {
        return { ok: true, answer: await answerOf(tracerReader(post, w), id, args) };
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    },
  };
}
