/**
 * 항목 쓰기 잠금(조직마다 하나, 트랜잭션 끝에 풀린다): 항목·관계를 쓰는 모든 길(공용 쓰기·메모리 들이기·사실 쓰기·관계 쓰기·제안 접수·표·쓸기)이
 * 판정에 쓸 행을 읽기 전에 잡는다. 그래서 판정이 본 행이 곧 쓰는 행이다: 다른 쓰기가 읽기와 쓰기 사이에 그 행을 처음 만들거나 범위를 바꾸고 커밋하지 못한다.
 * 잠금 차례는 늘 이것이 먼저, 제안 잠금이 뒤다(교착이 생기지 않게). 읽기만 하는 길은 잡지 않는다
 * @intent principle:code.same-check@1 principle:code.one-owner@1
 */
import type { Sql } from "./ports";

const locked = new WeakSet<Sql>(), rootOf = new WeakMap<Sql, Sql>();
/** 같은 거래를 감싼 손잡이(질의 재기)로 잡은 잠금도 그 거래의 것으로 센다 */
export const sameTx = (wrapped: Sql, tx: Sql): Sql => { rootOf.set(wrapped, tx); return wrapped; };
export const lockItemWrites = (s: Sql, org: string) => { locked.add(rootOf.get(s) ?? s); return s.query("select pg_advisory_xact_lock(hashtext($1))", [`neuron-items:${org}`]); };
/** 이 거래가 항목 쓰기 잠금을 잡았나: 쓰기 뒤에 할 일(묶음에 저절로 담기)이 읽기만 한 거래를 지나친다 */
export const wroteItems = (s: Sql): boolean => locked.has(s);
