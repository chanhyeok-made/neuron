/**
 * 원천 모양 하나: neuron이 사실을 읽고 쓰는 원천(의도·제보·허락·메모리)은 모두 데이터베이스다(사실 하나 = 행 하나). 순수.
 * 모듈마다 따로 보던 "데이터베이스가 아니에요"를 한 판정으로 둔다. 2026-11-03 원천을 데이터베이스로 옮길 때 메모리만 문서로 남았고 아무 검사도 몰랐다(2026-11-06)
 * @intent rule:neuron.checks-guard@1 principle:code.one-implementation@1
 */
import { FIELDS_COMMAND } from "../../contracts/fields";
import type { SourceDoc } from "./facts";
import type { Need } from "./module";
import { type PartSchema, type SeenField, shapeProblems } from "./source-schema";

/** 데이터베이스가 아니면 알릴 말, 맞으면 null */
export function notDatabase(what: string, id: string, d: SourceDoc): string | null {
  return d.fields?.length ? null : `${what}(${id})이 데이터베이스가 아니에요(칸이 없어요)`;
}

/**
 * 칸 모양 지적 → 할 것(모든 모듈이 같은 판정·같은 말): 더하기만 하면 맞는 것은 `dna fields`가 더한다(apply가 스스로 돌린다), 나머지는 알리기만.
 * ours: 이 저장소가 고치는 데이터베이스인가(`dna fields`가 닿는 곳, init의 fieldTargetsOf). 아니면 더하라고 하지 않는다
 * @intent principle:code.one-implementation@1
 */
export function shapeNeeds(by: string, where: string, schema: PartSchema, fields: readonly SeenField[], ours = true): Need[] {
  return shapeProblems(schema, fields).map((p): Need => (p.add && ours ? { by, who: "agent", say: `${where}: ${p.say}. \`${FIELDS_COMMAND}\`로 더해요`, run: FIELDS_COMMAND } : { by, who: "agent", say: `${where}: ${p.say}` }));
}
