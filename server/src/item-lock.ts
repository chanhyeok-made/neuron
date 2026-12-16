/**
 * 항목 쓰기 잠금(조직마다 하나, 트랜잭션 끝에 풀린다): 항목·관계를 쓰는 모든 길(공용 쓰기·메모리 들이기·사실 쓰기·관계 쓰기·제안 접수·표·쓸기)이
 * 판정에 쓸 행을 읽기 전에 잡는다. 그래서 판정이 본 행이 곧 쓰는 행이다: 다른 쓰기가 읽기와 쓰기 사이에 그 행을 처음 만들거나 범위를 바꾸고 커밋하지 못한다.
 * 잠금 차례는 늘 이것이 먼저, 제안 잠금이 뒤다(교착이 생기지 않게). 읽기만 하는 길은 잡지 않는다
 * @intent principle:code.same-check@1 principle:code.one-owner@1
 */
import type { Sql } from "./ports";

export const lockItemWrites = (s: Sql, org: string) => s.query("select pg_advisory_xact_lock(hashtext($1))", [`neuron-items:${org}`]);
