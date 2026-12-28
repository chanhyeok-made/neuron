/**
 * 의도 키트의 어휘: 어느 프로젝트에나 같은 틀. 무엇이 참이어야 하나를 원칙·개념·명령·규칙으로 적고, 그 사이 관계와 코드의 구현 표시로 잇는다.
 * - 원칙(principle): 프로젝트를 건너 통하는 메타 원칙. 프로젝트 규칙이 그것을 구체화한다
 * - 개념(concept)·명령(command)·규칙(rule): 한 프로젝트의 영역 언어(DDD의 개념·명령·불변식)
 * - 맥락(context): 그 프로젝트를 일하려면 알아야 할 설명(구조·데이터·흐름). 규칙이 아니라 규칙을 따르는 자리를 알려 준다
 * 관계는 문서의 목록 머리말로 적고, 모두 "기댄다"(가리킨 것이 바뀌면 이 의도가 영향을 받는다)
 */
export const INTENT_KINDS = { principle: "원칙", concept: "개념", command: "명령", rule: "규칙", context: "맥락" } as const;
export type IntentKind = keyof typeof INTENT_KINDS;
/**
 * 종류가 아닌 옛 id 앞머리: id는 고정이라 이미 있는 것은 그대로 읽고(종류는 행의 종류 칸, 사본에서는 `## 규칙` 같은 묶음 머리), 새 의도에는 쓰지 못한다.
 * 2026-11-10에 층 이름(spec)으로 시작하는 id가 들어왔고, 사본 읽기가 종류를 앞머리로만 알아 그 의도를 버렸다(전화 대화 f90a1604c631a2a9c931)
 * @intent principle:data.fixed-ids@1
 */
export const OLD_ID_PREFIXES = ["spec"] as const;
/** id 앞머리로 읽는 말(정규식 조각): 종류와 옛 앞머리 */
export const ID_PREFIX = [...Object.keys(INTENT_KINDS), ...OLD_ID_PREFIXES].join("|");

/** 머리말 → 엣지 이름·종류. to가 의도 종류가 아니면(field 등) 그 프로젝트의 다른 원천을 가리킨다 */
export const INTENT_RELATIONS = {
  "모델 칸": { edge: "holds", from: "concept", to: "field" },
  "속한 개념": { edge: "partOf", from: "concept", to: "concept" },
  "바꾸는 개념": { edge: "changes", from: "command", to: "concept" },
  "지키는 규칙": { edge: "governedBy", from: "command", to: "rule" },
  "걸리는 개념": { edge: "about", from: "rule", to: "concept" },
  "구체화하는 원칙": { edge: "specializes", from: "rule", to: "principle" },
  // 아래 층의 규칙(안내·저장소 규칙)이 위 층의 규칙(제품 스펙)에 기댄다(meta.layers: 관계는 아래에서 위로만, 방향은 dna check가 본다)
  "기대는 규칙": { edge: "dependsOn", from: "rule", to: "rule" },
  "따르는 규칙": { edge: "follows", from: "context", to: "rule" },
  "따르는 원칙": { edge: "followsPrinciple", from: "context", to: "principle" },
  "속한 맥락": { edge: "within", from: "context", to: "context" },
  "함께 보는 맥락": { edge: "seeAlso", from: "context", to: "context" },
  "설명하는 맥락": { edge: "explainedBy", from: "concept", to: "context" },
} as const;
export type IntentRelation = keyof typeof INTENT_RELATIONS;
export const INTENT_EDGES = Object.values(INTENT_RELATIONS).map((r) => r.edge);

/**
 * 의도에 붙는 속성(관계가 아닌 칸): 행의 칸이고, 사본에서는 관계와 같은 `- 이름: 값` 줄(원칙은 그 목록 줄 아래 들여 쓴 줄)이다.
 * 뜻이 아니라 어디에·언제 싣나를 정한다. 없으면 줄도 없어 예전 사본과 글자 하나 다르지 않다
 */
export const INTENT_ATTRS = {
  "한 줄": { key: "summary", options: null },
  "실리는 때": { key: "load", options: ["늘", "경로", "부를 때"] },
  "경로": { key: "paths", options: null },
  "지키는 것": { key: "guard", options: null },
  // 이 의도가 기대는 저장소 자리(경로·글롭): 아무 파일에도 안 맞으면 check가 다시 볼 것으로 알린다(코드가 옮겨져 행이 낡은 것)
  "참조": { key: "refs", options: null },
  // 초안: 원천에서 다듬는 중(neuron이 사본에 싣지 않고, 사본에 그 의도가 있으면 지난 것을 둔다)
  "상태": { key: "state", options: ["쓰는 중", "안 씀", "초안"] },
  "적용 조건": { key: "when", options: null },
  // 안 쓰게 된 의도를 이은 의도(`id`): 옛 id를 가리킨 관계·표시를 neuron이 이 의도로 읽는다. 원천에서 행을 합치거나 옮겨도 가리키는 쪽을 손으로 고치지 않게
  "옮긴 곳": { key: "movedTo", options: null },
} as const;
export type IntentAttr = keyof typeof INTENT_ATTRS;
export type IntentAttrs = Partial<Record<IntentAttr, string>>;

/** 아래 마디를 잇는 관계(가리킨 쪽이 부모): 의도를 마디로 쪼갤 때 쓴다. 부르면 부모의 본문과 아래 마디의 이름·한 줄까지만 나온다(한 단계씩) */
export const PARENT_RELATIONS: ReadonlySet<IntentRelation> = new Set<IntentRelation>(["속한 개념", "속한 맥락"]);
