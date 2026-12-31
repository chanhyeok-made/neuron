/**
 * 분류 표의 계약(순수, 모양만): 선반 배움(메모리 행)의 적용 조건에 쓰는 낱말. 행 하나가 낱말 하나이고 행 제목이 이름이다.
 * 축은 둘(영역: 어디서, 관심: 무엇을)이고, 낱말마다 위 낱말은 하나까지다(위의 위는 두지 않는다). 같은 말은 이 낱말로 읽는다.
 * 받는 줄의 태그가 위 낱말이면 그 아래 낱말을 단 배움에도 맞는다(domain/vocab). 표의 주인은 선반 주인이고, 적는 쪽은 표에 있는 낱말만 단다.
 * 설계 문서 694c2a01 2절(2026-12-19, 결정 대화 7273799c1b029bf96ec2 차례 2)
 * @intent principle:data.fixed-ids@1 principle:data.fail-loudly@1
 */

/** 분류 표 부분의 종류 이름(원천의 종류 칸 값, setup/adapters/part-store PART_LABELS) */
export const VOCAB_LABEL = "분류 표";
export const VOCAB_FIELDS = { axis: "축", parent: "위", means: "뜻", same: "같은 말" } as const;
export const VOCAB_AXES = { area: "영역", concern: "관심" } as const;

/** 분류 표 데이터베이스의 칸(행 제목이 낱말 이름). 같은 말은 쉼표로 여럿 */
/** 위 낱말은 이 표 자신을 가리키는 관계(행 id)다: 이름을 고쳐도 끊어지지 않는다. 원천은 관계 대상이 이미 데이터베이스여야 받아서 관계 칸을 뒤에 둔다 */
export const VOCAB_SCHEMA: readonly { name: string; type: "select" | "text" | "relation"; options?: readonly string[]; self?: true }[] = [
  { name: VOCAB_FIELDS.axis, type: "select", options: Object.values(VOCAB_AXES) },
  { name: VOCAB_FIELDS.means, type: "text" },
  { name: VOCAB_FIELDS.same, type: "text" },
  { name: VOCAB_FIELDS.parent, type: "relation", self: true },
];

/**
 * 배움을 놓친 까닭(learn missed): 적지 않음(배움 행이 없었다), 태그 안 맞음(행은 있는데 받는 줄에 닿지 않았다), 실렸는데 안 엶(열 때 줄이 실렸지만 열지 않았다).
 * 고칠 곳이 까닭마다 다르다(적는 때·분류·열 때 글, 설계 문서 694c2a01 5·6절)
 */
export const MISSED_WHY = { unwritten: "적지 않음", untagged: "태그 안 맞음", unopened: "실렸는데 안 엶" } as const;
/** 놓침 기록 한 줄의 머리(배움 행 본문 끝에 덧붙인다: 덧붙이기만 하는 키로도 적힌다) */
export const MISSED_HEAD = "놓침";
/** 걷은 배움 행 본문 끝에 덧붙이는 줄의 머리(learn drop): `- 걷음 <날> <까닭>` */
export const DROP_HEAD = "걷음";
