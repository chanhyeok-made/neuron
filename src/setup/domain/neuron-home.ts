/**
 * neuron 집의 부분(순수): 빈 곳에 neuron 집을 세울 때 만드는 문서와 그 칸. 조직 값 home(contracts/org)의 칸마다 하나이고,
 * 칸 정의는 그 부분을 읽는 쪽과 같은 정의(의도·제안함·제보·제품 표·프로젝트 목록)를 쓴다(principle:meta.one-source).
 * 원천을 모른다: 어디에 어떻게 두는지는 세우기 포트(SourceAdmin)와 원천 포트의 칸 더하기가 맡는다
 * @intent principle:meta.one-source@3 rule:neuron.abstract-first@1
 */
import type { FieldDef, RowsAre } from "../../contracts/source";
import type { Org } from "../../contracts/org";
import { PROPOSAL_SCHEMA } from "./source-config";
import { PART_SCHEMAS, PROJECT_LIST_SCHEMA, seedFields } from "./source-schema";

/** 조직 값 home의 문서 칸(공간 밖) */
export type HomeSlot = "meta" | "principles" | "proposals" | "feedback" | "products" | "projects";
/** 세울 문서 하나: 어느 칸인가, 전역 원칙이면 그 주제, 제목·글, 칸 */
export type HomePart = { slot: HomeSlot; topic?: string; title: string; body: string; fields: readonly FieldDef[]; rows: RowsAre };

const intentFields = seedFields(PART_SCHEMAS.principles), intentRows = PART_SCHEMAS.principles.rows;

/** 집의 부분 목록(순수): 메타, 전역 원칙(주제마다), 제안함, 제보함, 제품 표, 프로젝트 목록 */
export function neuronHomeParts(name: string, topics: readonly string[]): HomePart[] {
  return [
    { slot: "meta", title: "메타 규칙", body: `${name}의 메타 규칙이에요: 어떤 일을 하든 참인 원칙이에요. neuron을 쓰는 모든 저장소의 지시 글에 실려요. 의도 하나가 행 하나예요.`, fields: intentFields, rows: intentRows },
    ...topics.map((topic): HomePart => ({ slot: "principles", topic, title: `원칙: ${topic}`, body: `${name}의 전역 원칙(${topic})이에요: 어느 제품에서나 참인 판단이에요. 의도 하나가 행 하나예요.`, fields: intentFields, rows: intentRows })),
    { slot: "proposals", title: "neuron 제안함", body: `이식한 저장소가 전역 문서(메타·전역 원칙) 고침을 내는 곳이에요. 제안 하나가 행 하나이고, neuron이 끝내면 상태를 바꿔요.`, fields: PROPOSAL_SCHEMA, rows: "row" },
    { slot: "feedback", title: "neuron 제보함", body: `neuron에 들어온 제보(고객·에이전트)예요. 제보 하나가 행 하나이고, 처리하면 상태를 바꿔요.`, fields: seedFields(PART_SCHEMAS.feedback), rows: PART_SCHEMAS.feedback.rows },
    { slot: "products", title: "제품 표", body: `${name}의 제품 표예요: 제품 하나가 행 하나이고(행 제목이 제품 이름), 주인은 번호 하나예요.`, fields: seedFields(PART_SCHEMAS.products), rows: PART_SCHEMAS.products.rows },
    { slot: "projects", title: "프로젝트", body: `${name}의 프로젝트 목록이에요: 프로젝트 하나가 행 하나이고, .dna 칸이 그 프로젝트의 부분 자리예요.`, fields: PROJECT_LIST_SCHEMA, rows: "row" },
  ];
}

/** 세운 문서(칸 → id)와 공간 → 조직 값 home(순수). 새 집은 캘린더 칸이 없다: 제안함은 집의 부분이다. 예전 id는 없다 */
export function homeBlockOf(space: string, made: readonly { part: HomePart; id: string }[]): Org["home"] {
  const one = (slot: HomeSlot) => made.find((m) => m.part.slot === slot)!.id;
  return {
    meta: { doc: one("meta") },
    principles: made.filter((m) => m.part.slot === "principles").map((m) => ({ topic: m.part.topic!, doc: m.id })),
    proposals: one("proposals"),
    space,
    feedback: one("feedback"),
    products: one("products"),
    projects: one("projects"),
  };
}
