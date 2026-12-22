/**
 * 원천 부분마다 스키마(순수): 의도(규칙·스펙·맥락·안내)·메모리·제보의 칸 정의를 원천 계약(FieldDef) 하나로 모은다.
 * 칸의 정본은 그대로 각 계약(intent/rows, contracts/memory, contracts/feedback, contracts/fields)이고, 여기는 부분 → 칸으로 잇기만 한다
 * @intent rule:dna.source-copy@1 principle:code.one-implementation@1
 */
import { FEEDBACK_SCHEMA } from "../../contracts/feedback";
import { COMMON_FIELDS } from "../../contracts/fields";
import { MEMORY_SCHEMA } from "../../contracts/memory";
import { VOCAB_SCHEMA } from "../../contracts/vocab";
import { WORKLOG_SCHEMA } from "../../contracts/worklog";
import { PERMISSION_SCHEMA } from "../../contracts/permissions";
import { CHANGE_SCHEMA } from "../../intent/changes";
import { PRODUCT_SCHEMA } from "../../directory";
import type { FieldDef, PartId, PartSchema } from "../../contracts/source";
/** 바깥 층(포트·어댑터)은 계약을 이 영역 층으로 받는다(층 규칙: 어댑터는 영역·포트만 안다) */
export { PART_IDS, WAIVABLE_PARTS, seedFields, shapeProblems, type FieldDef, type FoundPart, type ProjectParts, type ShapeProblem, type PartId, type PartRef, type PartSchema, type Result, type SeenField, type SourceRow, type SourceStore, type Source, type NewRow, type ReadFailure, type Can, type Grant, type KeyProbe, type KeyView, type SourceAccess, type SourceSpace, type KeyWant, type KeyGrants, type KeyOrder, type NamedSpace, type AdminView, type SourceAdmin, type KeyBodies } from "../../contracts/source";
import { INTENT_SCHEMA } from "../../intent/rows";
import { INTENT_RELATIONS, type IntentRelation } from "../../intent/vocabulary";

/** 고칠 때 바로 쓰는 속성 칸(처음부터 둔다). 실리는 때·경로 같은 나머지는 쓸 때 더한다 */
const FIRST_ATTRS = new Set(["상태", "옮긴 곳"]);
/**
 * 의도 관계 칸이 가리키는 부분(관계 하나에 대상 하나, principle:data.one-meaning). 개념·명령은 스펙에, 맥락은 맥락에 있고,
 * 기대는 규칙은 위 층(스펙)을, 맥락이 따르는 규칙은 저장소 규칙을, 명령을 지키는 규칙은 그 명령과 같은 부분을 가리킨다. 원칙(전역 문서)·모델 칸은 대상 없이
 */
export const RELATION_TARGETS: Readonly<Record<IntentRelation, PartId | "self" | null>> = {
  "모델 칸": null,
  "속한 개념": "spec",
  "바꾸는 개념": "spec",
  "지키는 규칙": "self",
  "걸리는 개념": "spec",
  "구체화하는 원칙": null,
  "기대는 규칙": "spec",
  "따르는 규칙": "rules",
  "따르는 원칙": null,
  "속한 맥락": "context",
  "함께 보는 맥락": "context",
  "설명하는 맥락": "context",
};
/** 부분 part에서 관계 칸의 대상: 그 부분 자신이면 self */
const targetIn = (part: PartId, name: IntentRelation): FieldDef["to"] => {
  const t = RELATION_TARGETS[name];
  return t === null ? undefined : t === "self" || t === part ? "self" : t;
};
/**
 * 의도 행의 칸: 필수 칸만 있어야 하고, 관계·속성 칸은 쓸 때 더한다(FIRST_ATTRS와 규칙이 쓰는 관계는 처음 만들 때 둔다).
 * 다른 부분을 가리키는 관계는 처음에 두지 않는다(그 부분이 아직 없을 수 있다): 쓸 때 더하고, 그때 그 부분이 없으면 어댑터가 분명히 실패한다
 */
const intentFields = (part: PartId): readonly FieldDef[] => INTENT_SCHEMA.map((f): FieldDef => {
  const base: FieldDef = { name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.unique ? { unique: true } : {}), ...(f.noDecrease ? { noDecrease: true } : {}), ...(f.options ? { options: f.options } : {}) };
  if (f.type === "relation") {
    const name = f.name as IntentRelation;
    const to = targetIn(part, name);
    const seed = INTENT_RELATIONS[name].from === "rule" && (to === undefined || to === "self");
    return { ...base, optional: true, ...(seed ? { seed: true as const } : {}), ...(to ? { to } : {}) };
  }
  return f.required ? base : { ...base, optional: true, ...(FIRST_ATTRS.has(f.name) ? { seed: true as const } : {}) };
});

const common: readonly FieldDef[] = COMMON_FIELDS.map((f) => ({ name: f.name, type: f.type }));
const memoryFields: readonly FieldDef[] = MEMORY_SCHEMA.map((f) => ({ name: f.name, type: f.type, ...(f.options ? { options: f.options } : {}), ...(f.self ? { to: "self" as const } : {}), ...(f.later ? { optional: true as const, seed: true as const } : {}) }));
const feedbackFields: readonly FieldDef[] = FEEDBACK_SCHEMA.map((f) => ({ name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.options ? { options: f.options } : {}) }));

/** 의도 층의 행 종류: 행이 의도다. 맥락 층(context)만 의도 항목이 아닌 일반 행으로 둔다(부분 세우기와 들이기 syncParts가 같이 쓴다) */
export const intentRowsOf = (layer: string | undefined): "row" | "intent" => (layer === "context" ? "row" : "intent");
const intentPart = (part: PartId): PartSchema => ({ part, fields: [...intentFields(part), ...common], rows: intentRowsOf(part) });
/**
 * dna가 이 저장소에서 고치지 않는 의도 문서(전역 원칙 등)의 모양: 공통 칸 없이 의도 칸만, 선택지는 보지 않는다(그 주인이 쓰는 종류만 두면 되고, 여기서 더할 수 없다)
 */
export const FOREIGN_INTENT_SCHEMA: PartSchema = { part: "rules", fields: intentFields("rules").map(({ options: _o, to: _t, ...f }) => f), rows: "intent" };

/** 부분 → 스키마. 메모리·제보 스키마에는 공통 칸이 이미 들어 있고, 허락은 규칙·종류 칸만(까닭은 행 제목) */
export const PART_SCHEMAS: Readonly<Record<PartId, PartSchema>> = {
  rules: intentPart("rules"),
  principles: intentPart("principles"),
  spec: intentPart("spec"),
  context: intentPart("context"),
  guide: intentPart("guide"),
  memory: { part: "memory", fields: memoryFields, rows: "memory" },
  worklog: { part: "worklog", fields: WORKLOG_SCHEMA.map((f) => ({ name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.options ? { options: f.options } : {}) })), rows: "row" },
  feedback: { part: "feedback", fields: feedbackFields, rows: "row" },
  permissions: { part: "permissions", fields: PERMISSION_SCHEMA.map((f) => ({ name: f.name, type: f.type, required: true, ...("options" in f ? { options: f.options } : {}) })), rows: "permission" },
  vault: { part: "vault", fields: common, rows: "row" },
  changelog: { part: "changelog", fields: [...CHANGE_SCHEMA.map((f) => ({ name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.options ? { options: f.options } : {}) })), ...common], rows: "change" },
  vocab: { part: "vocab", fields: [...VOCAB_SCHEMA.map((f) => ({ name: f.name, type: f.type, ...(f.options ? { options: f.options } : {}), ...(f.self ? { to: "self" as const } : {}) })), ...common], rows: "row" },
  products: { part: "products", fields: [...PRODUCT_SCHEMA.map((f) => ({ name: f.name, type: f.type })), ...common], rows: "product" },
};

export type { ProjectId, ProjectRecord, ProjectStore, DocGrant, Receive, RuleExclude } from "../../contracts/project";
/** 프로젝트 목록의 칸 이름(dna 말): 행 제목이 이름, .dna가 부분 DB 자리, 저장소, 번호, 읽는 프로젝트(목록 안 관계), 받는 문서(글 칸, 한 줄에 `<문서 id>:<동작>`),
 * 종류(글 칸, 비면 프로젝트·"선반"이면 선반), 받는 선반(글 칸, 줄마다 `<선반 행 id>:<깊이>…`, domain/receives) */
export const PROJECT_LIST_FIELDS = { home: ".dna", repo: "저장소", number: "번호", reads: "읽는 프로젝트", grants: "받는 문서", kind: "종류", receives: "받는 선반" } as const;
/** 프로젝트 목록이 처음부터 갖는 칸(dna 집을 세울 때, 목록 어댑터가 읽는 칸과 같다) */
export const PROJECT_LIST_SCHEMA: readonly FieldDef[] = [
  { name: PROJECT_LIST_FIELDS.home, type: "text" },
  { name: PROJECT_LIST_FIELDS.repo, type: "text" },
  { name: PROJECT_LIST_FIELDS.number, type: "text" },
  { name: PROJECT_LIST_FIELDS.reads, type: "relation", to: "self" },
  { name: PROJECT_LIST_FIELDS.grants, type: "text" },
  { name: PROJECT_LIST_FIELDS.kind, type: "text" },
  { name: PROJECT_LIST_FIELDS.receives, type: "text" },
];
