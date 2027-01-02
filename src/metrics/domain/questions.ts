/**
 * 재기의 질문(순수): 무엇을 묻는지와 답의 모양을 데이터로 한 번 선언한다. 질문마다 답을 짓는 법은 answers(재기 싱크 질의 조합)에 있고,
 * 플랫폼을 바꿔도 질문 목록·인자·답의 모양은 그대로라 CLI·MCP·대시보드가 바뀌지 않는다
 * @intent principle:code.policy-as-data@1 principle:code.ports-adapters@1
 */
import { RULE_ID } from "./event";
import { PRODUCT } from "../../contracts/neuron-package";

export type QuestionArgs = { days: number; rule?: string };
export type Question = { id: string; title: string; needsRule?: boolean; columns: readonly string[] };
/** cut은 상한을 넘어 뺀 뒤쪽 줄 수(빼지 않았으면 없다) */
export type Answer = { columns: readonly string[]; rows: readonly (readonly (string | number | null)[])[]; cut?: number };

const QUESTION_LIST = [
  { id: "by-rule", title: "규칙마다 막은 횟수와 샌 횟수", columns: ["rule", "blocked", "leaked"] },
  { id: "leak-causes", title: "규칙마다 샌 까닭", columns: ["rule", "missing", "unfound", "misread", "ignored"] },
  // 뿌리(규칙 id)마다 고장 수와 반영까지 걸린 때(rule.leaked의 ref·happened·fixed): 같은 규칙·같은 ref는 고장 하나, ref가 없는 줄은 줄마다 하나.
  // 걸린 때는 샌 때(happened, --at)를 아는 고장만, 가장 이른 반영한 때(fixed_at, 없으면 적은 때) − 샌 때(시간). last는 가장 늦게 샌(모르면 적은) 때
  { id: "roots", title: "뿌리(규칙)마다 고장 수·반영함·열림과 샌 때부터 반영까지 걸린 시간(중앙값·최대)", columns: ["rule", "incidents", "fixed", "open", "median_h", "max_h", "last"] },
  // 돌아보기가 닫을 목록: ref가 있는데 반영(fixed)이 아직 없는 고장(같은 ref로 --fixed를 다시 적으면 닫힌다)
  { id: "roots-open", title: "반영이 아직 없는 고장(규칙·ref)", columns: ["rule", "ref", "happened", "recorded"] },
  { id: "by-rev", title: "규칙 하나의 판마다 막은 횟수와 샌 횟수", needsRule: true, columns: ["rev", "blocked", "leaked"] },
  { id: "by-repo", title: "저장소마다 막은 횟수와 샌 횟수", columns: ["repo", "blocked", "leaked"] },
  // 분모(schema 2의 세션·턴): 쓰는 만큼 쌓인 세션 흔적으로 비율을 낸다
  // asked: 교정 묻기 훅이 물은 횟수(샌 것으로 적힌 비율의 분모: 물었는데 적지 않은 교정이 얼마나 되나)
  { id: "rates", title: "저장소마다 세션·턴과 100세션당 막음·샘, 교정을 물은 횟수", columns: ["repo", "sessions", "turns", "blocked", "leaked", "blocked_per_100", "leaked_per_100", "asked"] },
  { id: "opened", title: "색인으로 실린 규칙마다 실린 세션과 본문을 연 횟수(열린 적 없으면 지우거나 접을 후보)", columns: ["rule", "exposed", "opened"] },
  { id: "context", title: `저장소·${PRODUCT} 판마다 늘 실리는 글자 수와 턴의 입력 토큰(비용)`, columns: ["repo", "dna", "sessions", "avg_chars", "turns", "avg_input_tokens"] },
  // 층마다 한 일과 결과(판 3 추적): 체크표 단계의 증빙이 이 질문들이다
  { id: "command-slips", title: `${PRODUCT} 명령이 준 말이 틀려 멈춘 까닭`, columns: ["command", "slip", "times"] },
  { id: "commands", title: `${PRODUCT} 명령마다 돈 횟수·실패·걸린 시간(0층)`, columns: ["command", "runs", "failed", "avg_ms", "max_ms"] },
  { id: "sources", title: "저장소마다 원천 읽기: 읽은 횟수·문서·행·못 읽은 까닭(2층)", columns: ["repo", "reads", "avg_docs", "avg_rows", "auth", "network", "missing"] },
  { id: "composed", title: "저장소마다 세운 맥락: 늘 싣는 의도·색인·경로 규칙·글자 수(3층)", columns: ["repo", "dna", "times", "avg_always", "avg_indexed", "avg_path_rules", "avg_chars"] },
  { id: "hooks", title: "훅 때마다 돈 횟수·막음·알림·죽음·걸린 시간(4층)", columns: ["hook", "runs", "block", "note", "crashed", "avg_ms", "max_ms"] },
  { id: "models", title: "모델마다 호출 수와 토큰(입력·출력·캐시 읽기·쓰기)과 지연(5층)", columns: ["model", "calls", "input", "output", "cache_read", "cache_write", "avg_ms"] },
  { id: "setup", title: "저장소마다 세우기 결과: 세움·같음·옛 글·실패·건너뜀(6층)", columns: ["repo", "made", "same", "stale", "failed", "skipped"] },
  // 새 그리기 나란히(걸음 2): 자리(neuron 프로젝트, 없으면 저장소)마다 견준 횟수와 결과, 그리고 가장 늦은 견줌의 다름 수. 기준은 자리마다 마지막이 success(다름 0)
  { id: "renders", title: "자리마다 새 그리기 견줌: 횟수·같음·다름·못 봄과 마지막 결과·다른 파일·다른 판정(걸음 2)", columns: ["seat", "runs", "success", "failure", "skipped", "last", "last_differ", "last_judge_differ", "last_at"] },
  // 자리 넘기기(걸음 4): 자리마다 prepare가 문서를 어디서 읽었나(via가 있는 setup.prepared만). neuron은 돌아가지 않고 다 읽은 것, fell_back은 neuron에서 읽다가 지금 원천으로 돌아간 것. 기준은 넘긴 자리의 fell_back 0. 걸음 8에 걷는다
  { id: "draw", title: "자리마다 그리기 길: neuron으로 다 읽음·돌아감·지금 길과 마지막 길·까닭(걸음 4)", columns: ["seat", "runs", "neuron", "fell_back", "now", "last_via", "last_fallback", "last_at"] },
  // 훅 판정 나란히(걸음 6b): 자리마다 분배기가 옛 표와 새 표(항목)로 판정한 때의 수, 두 표가 갈린 때(differ)와 새 표가 버린 막음(dropped). 기준은 자리마다 differ 0
  { id: "judged", title: "자리마다 훅 판정 나란히: 때 수·옛 표 막음·새 표 막음·갈린 때·버린 막음과 마지막 갈린 훅(걸음 6b)", columns: ["seat", "events", "block", "shadow_block", "differ", "dropped", "last_differ", "last_differ_at"] },
  // 나란히 쓰기(설계 95cb1896 9절 가): 자리마다 원천 쓰기를 neuron에도 보내 견준 수. 기준은 자리마다 differ·missed 0
  { id: "mirrored", title: "자리마다 나란히 쓰기: 명령 수·같음·다름·못 씀과 마지막 때(neuron 원천 옮기기)", columns: ["seat", "runs", "same", "differ", "missed", "last_at"] },
  // 어긋난 쓰기 줄(offs, 0.596.0부터)을 하나씩: 닫을 목록이다. 늦은 것부터
  { id: "mirrored-off", title: "나란히 쓰기에서 어긋난 쓰기 하나씩: 때·자리·요청·id·무엇(다른 부분이나 못 쓴 갈래)", columns: ["at", "seat", "op", "id", "what"] },
  { id: "ci", title: "저장소·CI 일마다 돈 횟수·성공·실패·합침", columns: ["repo", "job", "runs", "success", "failure", "merged"] },
  // 사람 말 판정(contracts/said): 그때 스스로 정한 것과 끝 훅이 알린 뒤 정한 것, 규칙 아님, 거르기가 놓친 것(cue 없이 원천에 간 것), 말한 때부터 정한 때까지(초)
  { id: "said", title: "저장소마다 사람 말 판정: 그때 정함·알린 뒤 정함·규칙 아님·거르기가 놓침·걸린 초(중앙값·최대)", columns: ["repo", "self", "hooked", "not_rule", "cue_missed", "median_s", "max_s"] },
  // 끝난 기준 셋째의 목록: 끝 훅이 알렸는데 아직 판정이 없는 사람 글(`대화#차례`)
  { id: "said-open", title: "끝 훅이 알렸는데 판정이 없는 사람 글(대화#차례)", columns: ["said", "repo", "nudged_at"] },
] as const satisfies readonly Question[];
export type QuestionId = (typeof QUESTION_LIST)[number]["id"];
export const QUESTIONS: readonly (Question & { id: QuestionId })[] = QUESTION_LIST;

export const DEFAULT_DAYS = 30;
export const MAX_DAYS = 3650;

export const questionOf = (id: string): Question | undefined => QUESTIONS.find((q) => q.id === id);

/** 질문과 인자의 틀린 곳(없으면 빈 목록). 어댑터는 검사를 지난 값만 받는다 */
export function askProblems(id: string, a: QuestionArgs): string[] {
  const q = questionOf(id);
  if (!q) return [`모르는 질문 ${id}(있는 것: ${QUESTIONS.map((x) => x.id).join(", ")})`];
  const out: string[] = [];
  if (!(Number.isInteger(a.days) && a.days > 0 && a.days <= MAX_DAYS)) out.push(`기간(days)은 1~${MAX_DAYS}일이에요: ${a.days}`);
  if (q.needsRule && !a.rule) out.push(`${id}는 규칙 id(rule)가 있어야 해요`);
  if (a.rule && a.rule !== "unknown" && !RULE_ID.test(a.rule)) out.push(`규칙 id 모양이 아니에요: ${a.rule}`);
  return out;
}

/** 답을 글 표로(CLI) */
export function renderAnswer(q: Question, a: QuestionArgs, ans: Answer): string {
  const head = `${q.title} · 최근 ${a.days}일${a.rule ? ` · ${a.rule}` : ""}`;
  if (!ans.rows.length) return `${head}\n(아직 없어요)`;
  const cells = [ans.columns.map(String), ...ans.rows.map((r) => r.map((v) => (v === null ? "-" : String(v))))];
  const widths = ans.columns.map((_, i) => Math.max(...cells.map((r) => (r[i] ?? "").length)));
  // 뺀 줄이 있으면 표보다 먼저 알린다: 말없이 빼면 보이는 줄을 전부로 읽는다
  const cut = ans.cut ? [`앞 ${ans.rows.length}줄만 보여요. 뒤 ${ans.cut}줄은 뺐어요(--days를 줄이면 줄 수가 줄어요)`] : [];
  return [head, ...cut, ...cells.map((r) => r.map((v, i) => v.padEnd(widths[i]!)).join("  ").trimEnd())].join("\n");
}
