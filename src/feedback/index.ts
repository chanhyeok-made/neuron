/**
 * 제보(dna-tools 꾸러미의 feedback): 서비스가 고객·에이전트의 제보를 원천의 제보 데이터베이스에 행으로 내는 계약과 쓰임새.
 * 서비스 서버는 sendFeedback(httpFeedbackInbox(원천 주소, 서비스 키), 선언의 feedback.inbox, 제보)로 부른다(어댑터는 dna-tools 꾸러미의 feedback/http)
 */
export { FEEDBACK_FIELDS, FEEDBACK_KINDS, FEEDBACK_SCHEMA, FEEDBACK_STATES, type FeedbackKind, type FeedbackReport, reportProblems, reportRow } from "../contracts/feedback";
export type { FeedbackInbox } from "./ports";
export { sendFeedback } from "./use-cases";
