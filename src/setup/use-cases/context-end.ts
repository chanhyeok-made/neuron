/**
 * 맥락 쌓기 쓰임새(끝 훅 memory end, concept:context): 새 대화 기록 → 최근 맥락 읽기 → 모델 한 번 → 겹침 거르기 → 맥락 책에 한 줄.
 * 받는 곳은 맥락 책 하나뿐이다: 기억(concept:memory)에 쓰는 문은 이 쓰임새의 포트에 없다.
 * 어느 책(서버 번호 책·프로젝트 책)인지는 포트가 안다(principle:code.ports-adapters). 실패는 까닭과 함께 돌려주고 세션은 막지 않는다
 * @intent concept:context@1 principle:meta.check-over-memory@2 principle:code.contain-failure@1 principle:data.fail-loudly@1
 */
import { EXTRACT_MIN, EXTRACT_SYSTEM, extractPrompt, lineOf, staleLine } from "../domain/context-extract";

/** 쓴 양(공급자가 준 그대로, 돈을 모르면 null) */
export type Usage = { inputTokens: number; outputTokens: number; costUsd: number | null };
/** 뽑는 모델(포트): 말 한 번 보내고 답 글과 쓴 양을 받는다. 어느 공급자인지는 잇는 쪽이 안다(지시 글 재기의 EvalModel이 이 모양을 채운다) */
export type ExtractModel = { turn(req: { system: string; messages: { role: "user"; text: string }[]; tools: [] }): Promise<{ text: string; usage: Usage }> };

/** 맥락 책 하나: 최근 맥락(시작 훅에 싣는 글)과 한 줄 더하기 */
export type ContextSink = {
  recent(): Promise<{ ok: true; text: string } | { ok: false; why: string }>;
  add(line: string): Promise<{ ok: true; id: string } | { ok: false; why: string }>;
};

export type ContextEndReport =
  | { kind: "short"; chars: number }
  | { kind: "failed"; why: string; usage?: Usage }
  | { kind: "empty"; usage: Usage }
  | { kind: "skipped"; line: string; why: string; usage: Usage }
  | { kind: "done"; line: string; id: string; usage: Usage };

/** 다음 끝에 이 기록을 다시 보지 않아도 되나(커서를 옮겨도 되나): 모델이 판정을 낸 끝만. 짧은 기록은 다음 차례와 모아 보고, 못 읽거나 못 쓴 것은 다음 끝에 다시 본다 */
export const settled = (r: ContextEndReport) => r.kind === "empty" || r.kind === "skipped" || r.kind === "done";

export async function contextEnd(transcript: string, sink: ContextSink, model: ExtractModel): Promise<ContextEndReport> {
  const chars = transcript.trim().length;
  if (chars < EXTRACT_MIN) return { kind: "short", chars };
  const recent = await sink.recent();
  if (!recent.ok) return { kind: "failed", why: `최근 맥락을 읽지 못했어요: ${recent.why}` };
  let turn;
  try { turn = await model.turn({ system: EXTRACT_SYSTEM, messages: [{ role: "user", text: extractPrompt(recent.text, transcript) }], tools: [] }); } catch (e) { return { kind: "failed", why: `뽑는 모델을 부르지 못했어요: ${e instanceof Error ? e.message : String(e)}` }; }
  const got = lineOf(turn.text);
  if (!got.ok) return { kind: "failed", why: got.why, usage: turn.usage };
  if (got.line === null) return { kind: "empty", usage: turn.usage };
  const stale = staleLine(got.line, recent.text);
  if (stale) return { kind: "skipped", line: got.line, why: stale, usage: turn.usage };
  const r = await sink.add(got.line);
  return r.ok ? { kind: "done", line: got.line, id: r.id, usage: turn.usage } : { kind: "failed", why: `맥락 책에 쓰지 못했어요: ${r.why}`, usage: turn.usage };
}

/** 보고 한 줄(훅 stderr에 싣는다): 쓴 토큰과 돈이 재기의 흔적이다(principle:meta.measure) */
export function contextEndLine(r: ContextEndReport): string {
  const cost = (u?: Usage) => (u ? ` (입력 ${u.inputTokens}·출력 ${u.outputTokens} 토큰${u.costUsd !== null ? `, $${u.costUsd.toFixed(5)}` : ""})` : "");
  switch (r.kind) {
    case "short": return `맥락: 새 기록이 ${r.chars}자라 적지 않았어요`;
    case "failed": return `맥락을 적지 못했어요: ${r.why}${cost(r.usage)}`;
    case "empty": return `맥락: 적을 일이 없었어요${cost(r.usage)}`;
    case "skipped": return `맥락: 겹쳐서 적지 않았어요(${r.why}): ${r.line}${cost(r.usage)}`;
    case "done": return `맥락을 적었어요: ${r.line} (${r.id})${cost(r.usage)}`;
  }
}
