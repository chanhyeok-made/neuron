import { PRODUCT } from "./dna-package";
/**
 * 일감 추적을 잇는 계약(순수): 세션 생성기·하위 프로세스는 환경 변수 TRACE_ENV(`trace:span`)로, 커밋은 끝줄(TRACE_TRAILER)로 넘긴다.
 * 세션 시작 훅이 git 커밋 훅(prepare-commit-msg)을 세워 그 세션의 커밋에 끝줄을 붙이고, CI가 PR 머리 커밋의 끝줄을 읽어 일의 끝(ci.ran)을 같은 일감 아래 잇는다(2026-11-09 결정)
 */
export const TRACE_ENV = "DNA_TRACE";
export const AGENT_ID_ENV = "DNA_AGENT_ID";
export const TRACE_TRAILER = "Dna-Trace";

/** dna가 세운 커밋 훅의 표시: 이 줄이 있는 훅만 dna가 고친다 */
const TRACE_HOOK_MARK = "# dna-trace-hook";

/** 커밋 훅 글: 세션이 일감 추적을 받았을 때만 끝줄을 붙인다(합침·squash 메시지는 건드리지 않는다). 같은 끝줄이 있으면 바꾼다 */
export const traceHookText = (): string =>
  [
    "#!/bin/sh",
    `${TRACE_HOOK_MARK}: 커밋에 일감 추적(${TRACE_TRAILER})을 붙여요. ${PRODUCT}이 세워요(손으로 고치지 않아요)`,
    `[ -n "$${TRACE_ENV}" ] || exit 0`,
    'case "$2" in merge|squash) exit 0 ;; esac',
    `exec git interpret-trailers --in-place --if-exists replace --trailer "${TRACE_TRAILER}: $${TRACE_ENV}" "$1"`,
    "",
  ].join("\n");

/** 지금 훅 파일 → 할 일(순수, 스스로 완결: 입구 스크립트에도 싣는다). 없으면 세움, 같으면 그대로, dna 표시가 있으면 새 글로, 남의 훅이면 건드리지 않음 */
export function traceHookPlan(current: string | null, want: string): "write" | "same" | "foreign" {
  if (current === null) return "write";
  if (current === want) return "same";
  return current.includes("# dna-trace-hook") ? "write" : "foreign";
}

/** CI가 커밋의 일감 추적 끝줄을 읽는 셸 한 줄(값만, 없으면 빈 글). sha 자리는 부르는 쪽이 채운다 */
export const traceOfCommitShell = (sha: string): string => `git log -1 --format='%(trailers:key=${TRACE_TRAILER},valueonly)' ${sha} 2>/dev/null | head -n1`;
