/**
 * 도장 찍기(순수): 초안을 검사하고 도장(id·시각·저장소·세션·neuron 판·프로젝트·에이전트 id)을 찍는다. 보내기·쌓기·쌓는 곳이 버린 수를 알릴 때가 같이 쓴다
 * @intent principle:code.one-implementation@1
 */
import { type EventDraft, eventProblems, METRIC_SCHEMA, type RuleEvent, SHAPE } from "./event";

/**
 * 이벤트마다 찍는 도장: 고유 id·지금 시각(시계·난수는 바깥이다)과 어디서 났나(저장소·세션·neuron 판·neuron 프로젝트·에이전트 id).
 * relay: 넘겨받은 추적(TRACE_ENV, relayOf가 읽은 것). 있으면 그 trace를 잇고 그 span을 위로 둔다
 */
export type Stamp = { next(): { id: string; at: string }; repo: string; session?: string; dna?: string; project?: string; agentId?: string; relay?: { trace: string; parent: string } };

/** 초안을 검사하고 도장을 찍는다. 하나라도 어긋나면 아무것도 찍지 않고 까닭 */
export function stamped(stamp: Stamp, drafts: readonly EventDraft[]): { events: RuleEvent[]; problems: string[] } {
  const problems = drafts.flatMap((d) => eventProblems(d).map((p) => `${d.rule ?? d.kind}: ${p}`));
  if (problems.length) return { events: [], problems };
  const fits = (re: string, v: string | undefined) => (v && new RegExp(re).test(v) ? v : undefined);
  const project = fits(SHAPE.project, stamp.project), agentId = fits(SHAPE.token, stamp.agentId);
  const events: RuleEvent[] = drafts.map((d) => ({ ...(stamp.dna ? { dna: stamp.dna } : {}), ...(project ? { project } : {}), ...(agentId ? { agentId } : {}), ...d, schema: METRIC_SCHEMA, ...stamp.next(), repo: stamp.repo, ...(stamp.session ? { session: stamp.session } : {}) }));
  return { events, problems: [] };
}
