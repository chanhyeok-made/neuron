/**
 * neuron이 만드는 모든 데이터베이스(규칙·스펙·맥락, 제보함, 메모리)가 함께 갖는 칸(순수, 모양만): 정의는 여기 한 곳이고 각 스키마가 펼쳐 쓴다.
 * 생성시각은 원천이 행을 만들 때 적는 계산하는 칸이라 아무도 값을 보내지 않는다(언제 생겼나를 목록·돌아보기·메모리 날짜가 본다).
 * 2026-11-07에 메모리와 제보함의 생성 시각이 한 곳에서 오나를 물었을 때 드러난 일: 둘이 따로 적고 규칙·스펙에는 없던 일
 * @intent rule:neuron.source-copy@1 principle:code.one-implementation@1
 */
import { NEURON_CLI } from "./cli-name";

export const CREATED_FIELD = { name: "생성시각", type: "created_time" } as const;
/** 모든 neuron 데이터베이스의 공통 칸 */
export const COMMON_FIELDS: readonly { name: string; type: "created_time" }[] = [CREATED_FIELD];
/** 이미 있는 neuron 데이터베이스에 부분 스키마의 빠진 칸·선택지를 더하는 명령(여러 번 돌려도 같다: 원천은 칸을 이름으로 맞춰 둔다) */
export const FIELDS_COMMAND = `${NEURON_CLI} fields`;
