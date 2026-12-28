/**
 * 의도의 층: 범위(전역·조직·제품·저장소) × 성격(원칙·스펙·규칙·맥락) × 대상(우리·사용자).
 * 원천 문서(데이터베이스) 하나에 층 하나이고, 메타·전역 원칙·조직 규칙은 조직 값, 나머지는 선언(intent.docs의 layer) 한 곳이 정한다. 옛 역할 목록(agentRules·principles·contexts)은 layer를 적지 않은 문서에만 읽는다.
 * 검사(순수): 관계는 아래 층에서 위 층으로만 가리킨다(맥락은 가리키기만 한다)
 * @intent rule:neuron.seven-layers@1 rule:neuron.upper-no-names@1
 */
import type { Intent } from "./format";
import { type Finding, mentionsIn } from "./trace";

/** 위에서 아래로(차례가 곧 위계). 메타·전역 원칙·조직 규칙은 조직 값에서 정해 프로젝트 선언에 적지 않는다 */
export const LAYERS = {
  meta: "메타",
  principle: "전역 원칙",
  "org-rule": "조직 규칙",
  "product-principle": "제품 원칙",
  spec: "제품 스펙",
  guide: "제품 안내",
  rule: "저장소 규칙",
  context: "맥락",
} as const;
export type Layer = keyof typeof LAYERS;
/** 선언(intent.docs의 layer)에 적을 수 있는 층 */
export const DECLARED_LAYERS = ["product-principle", "spec", "guide", "rule", "context"] as const satisfies readonly Layer[];
export const isLayer = (s: string): s is Layer => Object.hasOwn(LAYERS, s);

/** 층을 정하는 선언의 모양: 문서마다 layer, 그리고 옛 역할 목록(받기만 한다) */
export type LayerDecl = { docs: readonly { topic: string; layer?: string }[]; principles?: readonly string[]; agentRules?: readonly string[]; contexts?: readonly string[] };
/** 옛 역할 목록 → 그 목록이 정하던 층 */
export const LEGACY_ROLES = { agentRules: "rule", contexts: "context", principles: "principle" } as const satisfies Record<string, Layer>;

/**
 * 선언이 정한 문서의 층(순수): docs의 layer가 정본이고, 적지 않은 문서만 옛 역할 목록에서 읽는다. 모르면 undefined.
 * 메타·전역 원칙(neuron이 주인)은 부르는 쪽이 먼저 가린다
 */
export function declaredLayer(i: LayerDecl, topic: string): Layer | undefined {
  const declared = i.docs.find((x) => x.topic === topic)?.layer;
  if (declared && isLayer(declared)) return declared;
  for (const [key, layer] of Object.entries(LEGACY_ROLES) as [keyof typeof LEGACY_ROLES, Layer][]) if (i[key]?.includes(topic)) return layer;
  return undefined;
}

/**
 * 옛 모양(순수): 역할 목록에 건 문서마다 옮기는 법 한 줄. 전역 원칙(isGlobal)은 neuron이 알아 목록에서 빼기만 하고,
 * layer가 이미 같으면 빼기만, 아니면 그 층을 layer로 적고 뺀다(같은 층을 두 곳에 적지 않게, rule:neuron.source-copy)
 */
export function legacyRoleMoves(i: LayerDecl, isGlobal: (topic: string) => boolean): string[] {
  const out: string[] = [];
  for (const [key, layer] of Object.entries(LEGACY_ROLES) as [keyof typeof LEGACY_ROLES, Layer][]) {
    for (const topic of i[key] ?? []) {
      const declared = i.docs.find((x) => x.topic === topic)?.layer;
      if (isGlobal(topic) || declared) out.push(`intent.${key}의 "${topic}": 목록에서 빼요(${isGlobal(topic) ? `전역 원칙은 neuron이 알아요` : `layer ${declared}로 이미 정했어요`})`);
      else if (layer === "principle") out.push(`intent.${key}의 "${topic}": 목록에서 빼고, 그 제품만의 원칙이면 docs에 layer: "product-principle"로 적어요(전역 원칙은 neuron이 정해요)`);
      else out.push(`intent.${key}의 "${topic}": 목록에서 빼고 docs에 layer: "${layer}"로 적어요`);
    }
  }
  return out;
}
const RANK = Object.fromEntries(Object.keys(LAYERS).map((k, i) => [k, i])) as Record<Layer, number>;
/** 위 층: 모든 저장소에 실리는 글(아래 층의 이름을 몰라야 한다) */
export const UPPER: readonly Layer[] = ["meta", "principle"];

type Located = Intent & { file: string };

/** 관계 방향: 아래 층 → 위 층(같은 층도 된다). 맥락을 가리키는 것은 맥락뿐. 층을 모르는 쪽(선언 없음, 다른 저장소)은 보지 않는다 */
export function layerFindings(intents: readonly Located[], layerOf: (file: string) => Layer | undefined): Finding[] {
  const byId = new Map(intents.map((x) => [x.id, x]));
  const out: Finding[] = [];
  for (const x of intents) {
    const from = layerOf(x.file);
    if (!from) continue;
    for (const l of x.links) {
      const t = byId.get(l.to);
      const to = t && layerOf(t.file);
      if (!to) continue;
      const bad = to === "context" ? from !== "context" : RANK[to] > RANK[from];
      if (bad) out.push({ level: "error", intent: x.id, code: "layer-down", message: `${LAYERS[from]}가 ${to === "context" ? "맥락" : `아래 층(${LAYERS[to]})`}을 가리켜요: "${l.relation}" → ${l.to}. 관계는 아래 층에서 위 층으로만 가리키고, 맥락은 가리키기만 해요(rule:neuron.seven-layers)` });
    }
    // 글 속 이름(관계 칸이 아닌 백틱 id)도 아래 층을 가리키면 다시 볼 것으로(제보 9b4c4e37). 맥락을 이름으로 부르는 것은 막지 않는다(어디 있나를 알려 주는 글)
    for (const id of mentionsIn(x.text)) {
      if (id === x.id || x.links.some((l) => l.to === id)) continue;
      const t = byId.get(id);
      const to = t && layerOf(t.file);
      if (to && to !== "context" && RANK[to] > RANK[from]) out.push({ level: "warn", intent: x.id, code: "layer-down-mention", message: `다시 볼 것: ${LAYERS[from]} 글이 아래 층(${LAYERS[to]}) ${id}를 이름으로 불러요. 위 층은 아래 층을 몰라야 해요: 그 글을 아래 층으로 옮기거나 이름을 빼요(rule:neuron.seven-layers)` });
    }
  }
  return out;
}

