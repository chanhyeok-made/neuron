/**
 * 작업 기록 부분의 계약(순수, 모양만): 행 하나가 부탁 하나다(제목은 부탁, 본문은 작업 문서).
 * neuron은 이 행만 알고, 원천 어댑터가 제 방식으로 그린다: 기본 원천은 작업 캘린더의 할 일과 그 아래 작업 문서로 그린다(구성도 문서 14df4ee6 8절, 2026-11-09 결정: 작업 기록도 부분의 하나로).
 * 작업 기록 흐름(시작·결과 링크·끝내기)은 4층 판정 worklog가 맡는다
 */
import { COMMON_FIELDS } from "./fields";

/** 상태: 하는 중, 사람·다른 일을 기다림, 끝냄 */
export const WORKLOG_STATES = { doing: "하는 중", waiting: "기다림", done: "끝냄" } as const;
export const WORKLOG_FIELDS = { state: "상태", thread: "스레드", results: "결과", doc: "작업 문서" } as const;

/** 작업 기록 행의 칸: 스레드는 일한 대화 주소, 결과는 PR·배포·문서 링크(한 줄에 하나), 작업 문서는 그 부탁의 긴 글 자리 */
export const WORKLOG_SCHEMA: readonly { name: string; type: "select" | "url" | "text" | "created_time"; required?: boolean; options?: readonly string[] }[] = [
  { name: WORKLOG_FIELDS.state, type: "select", required: true, options: Object.values(WORKLOG_STATES) },
  { name: WORKLOG_FIELDS.thread, type: "url" },
  { name: WORKLOG_FIELDS.results, type: "text" },
  { name: WORKLOG_FIELDS.doc, type: "text" },
  ...COMMON_FIELDS,
];
