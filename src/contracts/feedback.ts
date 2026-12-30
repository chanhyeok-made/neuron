/**
 * 제보(feedback)의 계약(순수, 모양만): 서비스마다 원천 공간에 두는 "제보" 데이터베이스의 칸과 제보 하나의 모양.
 * 창구(고객 앱의 의견 보내기, 서비스 MCP의 제보 도구)는 각 서비스의 기능이고 neuron은 제품 이름을 모른다. 제보는 그 서비스에 로그인한 사람이 하고,
 * 서비스 서버가 자기 키로 행 하나를 더한다. 모든 서비스가 같은 칸이라 원천 한 곳에서 모아 보고 처리한다(2026-11-02)
 * 조직 값(contracts/org)을 부르지 않는다: 이 명세는 쓰는 저장소에 사본(선언 copy)으로 실려, 부르면 조직의 문서 id가 함께 실린다. neuron 집의 함(NEURON_INBOX·NEURON_FEEDBACK_INBOX)은 contracts/org가 둔다
 */
import { COMMON_FIELDS, CREATED_FIELD } from "./fields";
import { NEURON_CLI } from "./cli-name";
import { PRODUCT } from "./neuron-package";

/** 데이터베이스 칸 정의 하나(원천에 칸을 둘 때의 모양) */
export type FeedbackField = { name: string; type: "text" | "select" | "url" | "created_time"; required?: boolean; options?: readonly string[] };

/**
 * 종류. request(작업 요청)는 제보가 아니라 남의 프로젝트에 맡기는 일이다: 한 세션의 일은 한 프로젝트의 것이라(rule:neuron.session-project),
 * 남의 자리에 바꿀 일이 생기면 그 프로젝트 받은함(이 제보함을 넓힌 것)에 일 자체를 넣고 주인이 판단해 한다(2026-11-07 결정: 남의 자리에는 고칠 일 자체를 부탁한다)
 */
export const FEEDBACK_KINDS = { bug: "버그", wish: "바람", question: "질문", other: "기타", request: "작업 요청" } as const;
export type FeedbackKind = keyof typeof FEEDBACK_KINDS;
/** 제보로 내는 종류(지시 글의 내기 명령이 고르는 것). 작업 요청은 따로 낸다 */
export const REPORT_KINDS = ["bug", "wish", "question", "other"] as const satisfies readonly FeedbackKind[];
/** 처리 상태: 새 행은 "새로"로 들어가고, 처리하는 사람(에이전트)이 바꾼다 */
export const FEEDBACK_STATES = { new: "새로", looking: "보는 중", fixed: "고침", dropped: "안 함" } as const;
export type FeedbackState = keyof typeof FEEDBACK_STATES;
export const FEEDBACK_FIELDS = { kind: "종류", state: "상태", from: "보낸 곳", by: "보낸 사람", link: "링크", created: CREATED_FIELD.name } as const;

/** 제보 데이터베이스의 칸(제목은 행 제목, 내용은 행 본문). 모든 서비스가 같다 */
export const FEEDBACK_SCHEMA: readonly FeedbackField[] = [
  { name: FEEDBACK_FIELDS.kind, type: "select", required: true, options: Object.values(FEEDBACK_KINDS) },
  { name: FEEDBACK_FIELDS.state, type: "select", required: true, options: Object.values(FEEDBACK_STATES) },
  { name: FEEDBACK_FIELDS.from, type: "text", required: true },
  { name: FEEDBACK_FIELDS.by, type: "text" },
  { name: FEEDBACK_FIELDS.link, type: "url" },
  // 들어온 때(생성시각): 모든 neuron 데이터베이스의 공통 칸(contracts/fields). 창구는 값을 보내지 않는다
  ...COMMON_FIELDS,
];

/**
 * 제보 하나. from: 어디서 왔나(서비스 앱·MCP·저장소 owner/name). by: 그 서비스의 계정 id(연락처는 고객이 고를 때만 body에).
 * link: 스레드·PR·화면 주소(https)
 */
export type FeedbackReport = { title: string; body?: string; kind: FeedbackKind; from: string; by?: string; link?: string };

/** 몸 검사(보내기 전에, 원천도 같은 칸 검사를 한다) */
export function reportProblems(r: Partial<FeedbackReport>): string[] {
  const out: string[] = [];
  if (!r.title?.trim()) out.push("제목이 없어요");
  else if (r.title.length > 200) out.push("제목은 200자까지예요");
  // 제 열쇠만 본다(toString 같은 물려받은 이름은 종류가 아니다). 입구 스크립트에 옮겨 싣는 함수라 contracts/own을 부르지 않고 Object.hasOwn을 바로 쓴다
  if (typeof r.kind !== "string" || !Object.hasOwn(FEEDBACK_KINDS, r.kind)) out.push(`종류를 골라요(${Object.keys(FEEDBACK_KINDS).join("·")})`);
  if (!r.from?.trim()) out.push("보낸 곳(서비스·저장소)이 없어요");
  if (r.link !== undefined && !/^https:\/\/\S+$/.test(r.link)) out.push("링크는 https 주소예요");
  // 작업 요청은 주인이 맥락 없이도 판단하게 부모 일(링크)과 무엇·왜·끝난 기준(본문)을 꼭 둔다
  if (r.kind === "request") {
    if (!r.link) out.push("작업 요청에는 이 일(부모 일)의 링크가 있어야 해요");
    if (!r.body?.trim()) out.push("작업 요청에는 무엇·왜·끝난 기준을 본문에 적어요");
  }
  return out;
}

/** 새 행: 제목·본문과 칸 값(칸 이름 → 값, 선택은 선택지 이름). 상태는 늘 "새로"로 시작한다 */
export function reportRow(r: FeedbackReport): { title: string; body: string; values: Record<string, string> } {
  const values: Record<string, string> = { [FEEDBACK_FIELDS.kind]: FEEDBACK_KINDS[r.kind], [FEEDBACK_FIELDS.state]: FEEDBACK_STATES.new, [FEEDBACK_FIELDS.from]: r.from.trim() };
  if (r.by?.trim()) values[FEEDBACK_FIELDS.by] = r.by.trim();
  if (r.link) values[FEEDBACK_FIELDS.link] = r.link;
  return { title: r.title.trim(), body: r.body ?? "", values };
}

/** 제보 내기 명령(지시 글의 한 줄과 안내가 같은 글) */
export const FEEDBACK_COMMAND = `${NEURON_CLI} feedback "<제목>" --kind <${REPORT_KINDS.join("|")}> [--link <스레드·PR>] [--notes <글>]`;

/** 제보 명세를 사본으로 받는 이름(받을 수 있는 이름의 정본은 setup/domain/copy.ts의 copyablePaths, 시험이 맞댄다) */
export const FEEDBACK_COPY = `${PRODUCT}-tools/feedback`;

/** 제보를 열린 일 도구가 받는 조직: 남은 옛 제보함을 보고 닫는 법만(내는 법은 그 도구의 글이 앞에 온다) */
export const FEEDBACK_LEFT_HELP: readonly string[] = [
  `처리할 제보(${FEEDBACK_STATES.new}·${FEEDBACK_STATES.looking}) 보기: ${NEURON_CLI} feedback list [--all] (한 줄씩), 본문은 ${NEURON_CLI} feedback show <행 id>`,
  "보기 시작하면 " + NEURON_CLI + " feedback set <행 id> looking, 처리하면 " + NEURON_CLI + " feedback set <행 id> fixed|dropped --link <고친 PR|change:<바뀐 기록 행 id>> --notes <까닭>(PR 없이 규칙·원천을 고쳤으면 change:로 바뀐 기록 행을 가리켜요. 본문 끝에 덧붙고, 링크 칸은 제보자 것 그대로).",
];

/** `npx neuron feedback`(인자 없이): 제보를 처리하거나 창구를 만들 때 부르는 안내 */
export const FEEDBACK_HELP: readonly string[] = [
  `내기: ${FEEDBACK_COMMAND}. ${PRODUCT} 자체(지시 글·훅·${PRODUCT} 명령)의 문제는 --to ${PRODUCT}을 붙여 이 조직 ${PRODUCT} 집(${PRODUCT}을 세운 원천)의 제보함에 내요(저장소 키에 ${PRODUCT} 제보함 넣기가 있어야 해요)`,
  ...FEEDBACK_LEFT_HELP,
  "버그를 고침으로 닫을 때는 --rule <샌 규칙 id> --cause <missing|unfound|misread|ignored> [--fixed-at <고친 PR이 합쳐진 때>]를 함께 줘요: 샌 줄(ref feedback:<행 id>)이 같이 남아 metrics roots에 재발 수·걸린 때로 읽혀요",
  `서비스의 창구(앱의 의견 보내기, MCP의 제보 도구)는 ${PRODUCT} 제보 명세의 sendFeedback으로 서비스 키를 써서 넣어요(같은 칸·같은 검사). 명세는 선언의 copy에 \`${FEEDBACK_COPY}\`을 적으면 ${PRODUCT}이 저장소에 사본으로 써요(꾸러미를 받지 않아도 빌드돼요).`,
];
