/**
 * 맥락 뽑기(순수, concept:context): 차례가 끝날 때 새 대화 기록을 모델이 일화 한 줄("누구와·무엇을·어떻게 끝났나")로 적는다.
 * 모델이 기억 도구를 부르지 않아도 맥락이 쌓이게 하는 길이고, 어느 세션이든 같은 길이다(사람 상대·일 세션을 모른다, principle:code.know-nothing-now).
 * 기억(concept:memory)에는 쓰지 않는다: 여기서 낸 줄은 맥락 책에만 가고, 기억이 되는 길은 올리기 하나다.
 * 대화 기록은 하네스마다 모양이 달라 하네스 표(turnText)가 글로 옮겨 오고, 여기는 글만 받는다(principle:code.ports-adapters).
 * @intent concept:context@1 principle:meta.check-over-memory@2 principle:code.pure-largest@1 principle:data.fail-loudly@1
 */
import { CONTEXT_LINE_MAX } from "../../contracts/context";
import { sameFact, similarFact } from "../../contracts/memory";

/** 한 번에 모델에 보이는 대화 기록의 상한(글자): 넘으면 앞을 잘라 가장 최근 것을 본다 */
export const EXTRACT_WINDOW = 24_000;
/** 이보다 짧은 새 기록은 적지 않는다(인사·짧은 확인만 오간 차례에 모델을 부르지 않는다) */
export const EXTRACT_MIN = 400;
/** 뽑기에 쓰는 기본 모델(<공급자>:<모델 id>): 끝 훅마다 부르니 싼 모델로 둔다. 잰 값은 PR·작업 문서에 */
export const EXTRACT_MODEL = "openrouter:anthropic/claude-haiku-5.5";
/** 뽑기 모델을 바꾸는 환경 변수 */
export const EXTRACT_MODEL_ENV = "NEURON_MEMORY_EXTRACT_MODEL";

export const EXTRACT_SYSTEM = [
  "너는 대화 한 토막을 일화 한 줄로 적는 기록자야. 다음 세션은 이 대화를 보지 못하고, 최근 일화 줄들만 본다.",
  "한 줄에 담을 것: 누구와(상대 이름이나 번호), 무엇을 이야기하거나 했고, 어떻게 끝났나(정한 것·남은 것·다음에 하기로 한 것).",
  "상대가 자기에 대해 알려 준 사실(좋아하는 것·이름·사정·정한 값)은 줄이거나 다른 말로 바꾸지 말고 상대가 한 말 그대로 담는다. 다음 세션이 그 사실을 물으면 이 줄만 보고 답한다.",
  "적지 않을 것: 날짜(장치가 붙인다), 도구 이름·사용법, 규칙·지시문, 비밀 값(열쇠·토큰·비밀번호), 최근 일화에 이미 있는 같은 일.",
  `${CONTEXT_LINE_MAX}자 안의 한 문장. 인사·점검만 오가 적을 일이 없으면 빈 글이 맞다.`,
  '답은 JSON 하나만: {"line": "…"} (적을 일이 없으면 {"line": ""}).',
].join("\n");

/** 모델에 줄 말 한 덩이: 최근 일화(시작 훅에 실린 것과 같은 글)와 새 대화 기록 */
export function extractPrompt(recent: string, transcript: string): string {
  const t = transcript.length > EXTRACT_WINDOW ? `…(앞 ${transcript.length - EXTRACT_WINDOW}자 줄임)\n${transcript.slice(-EXTRACT_WINDOW)}` : transcript;
  return [`## 최근 일화\n\n${recent.trim() || "(없어요)"}`, `## 새 대화 기록\n\n${t.trim()}`].join("\n\n");
}

/** 모델 답의 일화 줄(빈 글이면 null). 모양이 틀리면 까닭과 함께 실패한다: 짐작해 줄을 지어내지 않는다 */
export function lineOf(answer: string): { ok: true; line: string | null } | { ok: false; why: string } {
  const at = answer.indexOf("{"), end = answer.lastIndexOf("}");
  if (at < 0 || end < at) return { ok: false, why: `답에 JSON이 없어요: ${answer.slice(0, 120)}` };
  let j: unknown;
  try { j = JSON.parse(answer.slice(at, end + 1)); } catch { return { ok: false, why: `답의 JSON을 읽지 못했어요: ${answer.slice(at, at + 120)}` }; }
  const line = j && typeof j === "object" ? (j as { line?: unknown }).line : undefined;
  if (typeof line !== "string") return { ok: false, why: "답의 line이 글이 아니에요" };
  const l = line.replace(/\s+/g, " ").trim();
  return { ok: true, line: l || null };
}

/**
 * 더할지(순수): 줄 상한을 넘거나 최근 일화의 줄과 같거나 닮았으면 까닭, 더하면 null.
 * 최근 일화 줄의 머리(`- 날짜 `)는 떼고 견준다
 */
export function staleLine(line: string, recent: string): string | null {
  if (line.length > CONTEXT_LINE_MAX) return `${CONTEXT_LINE_MAX}자를 넘어요`;
  const have = recent.split("\n").map((l) => l.replace(/^\s*-\s*(\d{4}-\d{2}-\d{2}\s+)?/, "").trim()).filter(Boolean);
  const twin = have.find((h) => sameFact(h, line) || similarFact(h, line));
  return twin ? `최근 일화에 이미 있어요: ${twin.slice(0, 60)}` : null;
}
