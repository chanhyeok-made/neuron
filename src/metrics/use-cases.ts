/** 재기의 쓰임새: 초안을 검사하고 도장을 찍어 보낸다. 보내기가 실패해도 부른 일(check·명령)을 실패로 치지 않는다(재기 때문에 일을 막지 않는다) */
import type { EventDraft } from "./domain/event";
import { stamped } from "./domain/stamp";
import { type Answer, askProblems, type Question, type QuestionArgs, type QuestionId, questionOf } from "./domain/questions";
import type { MetricQuery, MetricQueue, MetricSink, RecordResult, Stamp, RunTrace } from "./ports";

export type { RecordResult };

export async function record(sink: MetricSink, stamp: Stamp, drafts: readonly EventDraft[]): Promise<RecordResult> {
  const { events, problems } = stamped(stamp, drafts);
  if (problems.length || !events.length) return { sent: 0, problems };
  const r = await sink.send(events).catch((e: Error) => ({ ok: false as const, error: e.message }));
  return r.ok ? { sent: events.length, problems: [] } : { sent: 0, problems: [], error: r.error };
}

/** 재기가 꺼졌을 때의 추적: 받기만 하고 버린다(층의 코드는 켜고 끔을 모른다). link가 비어 아래 일에 넘기지 않는다 */
export const offRunTrace: RunTrace = { trace: "off", link: "", event() {}, span: (_d, run) => run(), close: () => ({ sent: 0, problems: [] }) };

/**
 * 모았다가 끝에 한 번 쌓는 추적. 시계는 바깥에서 받는다(ms를 잰다).
 * 뿌리 span(이 실행) 하나를 두고 안의 일은 그것을 위로 둔다. 넘겨받은 trace(stamp.relay)가 있으면 그 trace를 잇고 뿌리의 위는 넘겨준 span이다(일감 하나 = trace 하나)
 */
export function runTraceOf(queue: MetricQueue, stamp: Stamp, clock: () => number): RunTrace {
  const trace = stamp.relay?.trace ?? stamp.next().id;
  const root = stamp.next().id, t0 = clock();
  const drafts: EventDraft[] = [];
  const ms = (from: number) => Math.max(0, Math.round(clock() - from));
  return {
    trace,
    link: `${trace}:${root}`,
    event(d) { drafts.push({ trace, parent: root, ...d }); },
    async span(d, run) {
      const span = stamp.next().id, from = clock();
      const done = () => drafts.push({ trace, parent: root, ...d, span, ms: ms(from) });
      try { const v = await run(); done(); return v; } catch (e) { done(); throw e; }
    },
    close(d) {
      const { events, problems } = stamped(stamp, [...drafts.splice(0), { ...d, trace, span: root, ...(stamp.relay ? { parent: stamp.relay.parent } : {}), ms: ms(t0) }]);
      return problems.length ? { sent: 0, problems } : { sent: queue.queue(events), problems: [] };
    },
  };
}

/** 문이 알릴 한 줄(보낼 것이 없으면 빈 글) */
export const recordLine = (r: RecordResult) => (r.error ? `재기: 보내지 못했어요(${r.error})` : r.sent ? `재기: 이벤트 ${r.sent}개를 보냈어요` : "");

/** 묻기: 인자를 검사하고 읽는 곳에 묻는다. 틀리거나 못 읽으면 까닭 */
export async function ask(query: MetricQuery, id: string, args: QuestionArgs): Promise<{ ok: true; question: Question; answer: Answer } | { ok: false; error: string }> {
  const bad = askProblems(id, args);
  if (bad.length) return { ok: false, error: bad.join("\n") };
  const question = questionOf(id)!;
  const r = await query.ask(id as QuestionId, args).catch((e: Error) => ({ ok: false as const, error: e.message }));
  return r.ok ? { ok: true, question, answer: r.answer } : r;
}
