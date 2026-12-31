/** 문 안팎이 같이 쓰는 모양(한 곳): 부르는 쪽, 항목 id, 계정 이름 */

/** 부르는 쪽: who가 없는 열쇠는 조직의 서비스 열쇠(들이기·구성원 관리), 제안·표는 who가 있어야 한다. readOnly는 읽기만 허락한 확인표(scope read).
 * assertion은 그 요청에 실린 전화망 확인표 원문(확인한 것): 판정 때 Emer 조직을 그 구성원의 이름으로 읽는다(emer-org.ts). number는 확인표로 든 번호, conv는 확인표가 좁힌 대화, peer는 그 대화의 일대일 상대 번호(번호 책 판정이 본다) */
/** 읽기만 허락한 확인표가 쓰려 할 때의 거절 글(http의 403과 원천 요청 길의 쓰기 문이 같이 쓴다) */
export const READ_ONLY = "읽기만 허락한 확인표예요(scope read)";
/** kind: 확인표로 든 쪽의 종류(사람·에이전트). 열쇠로 든 쪽(서비스·범위 열쇠)에는 없다 */
export type Caller = { org: string; scope?: string; who?: string; number?: string; kind?: "person" | "agent"; conv?: string; peer?: string; readOnly?: true; assertion?: string; door?: string };
/** door: 문 열쇠가 여는 문서 id. 원천 요청 길(/v1/store)만 부르고, 그 문서와 바로 아래 행만 읽고, 그 아래에 새 행만 더한다 */
export const DOOR_ONLY = "문 열쇠는 원천 요청 길(/v1/store)에서 그 문서에 새 행 더하기와 읽기만 해요";
/** 문이 받지 않은 쓰기·판정(까닭은 밖에 내도 되는 우리 글): 문 밖(http)이 409로 답한다 */
export class Refused extends Error {}
/** 전화망 번호(16자리 16진) */
export const NUMBER = /^[0-9a-f]{16}$/;
/** 항목 id: 의도 id(principle:meta.one-source)와 원천 행 id(uuid, 숫자로 시작할 수 있다)를 그대로 받는다 */
export const ID = /^[a-z0-9][a-z0-9-]*(?::[a-z0-9][a-z0-9.-]*)*$/;
/** 계정(사람·에이전트) 이름 */
export const WHO = /^[a-z0-9][a-z0-9._-]{0,99}$/;
/** 기억 항목의 종류 */
export const MEMORY_KIND = "memory";
