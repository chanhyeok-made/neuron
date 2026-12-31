/**
 * 선언의 칸을 두 층으로 가른다(순수): 프로젝트(의도 쪽, 정본은 원천의 프로젝트 팩)와 자리(구현 쪽, 이 저장소에만 맞는 값).
 * 지금은 한 파일(선언)에 둘이 섞여 있어, 뒤 단계(프로젝트 팩을 원천으로, 세션의 프로젝트 주입)가 이 경계를 기준으로 옮긴다.
 * 칸 표는 선언의 칸마다 꼭 하나의 층을 갖게 매핑 타입으로 묶는다: 선언에 새 칸을 더하고 층을 정하지 않으면 타입 검사에서 멈춘다(기억 대신 검사).
 * 설계: 도식 "dna 프로젝트와 바인딩" 순서 3(2026-11-07)
 * @intent rule:neuron.seven-layers@1 rule:neuron.checks-guard@1 rule:neuron.abstract-first@1
 */
import type { NeuronConfig } from "./config";

export type ConfigLayer = "project" | "place";

type IntentKeys = keyof Required<NonNullable<NeuronConfig["intent"]>>;

/** 맨 위 칸마다 층(intent는 안쪽 칸마다). Required로 선택 칸까지 모두 적게 한다 */
export const CONFIG_LAYERS: { readonly [K in Exclude<keyof Required<NeuronConfig>, "intent">]: ConfigLayer } & { readonly intent: { readonly [K in IntentKeys]: ConfigLayer } } = {
  project: "project",
  intent: {
    source: "project",
    docs: "project",
    principles: "project",
    agentRules: "project",
    contexts: "project",
    owns: "project",
    home: "project",
    space: "project",
    changelog: "project",
    // 받는 선반·빼기 줄은 원천의 목록 칸이 정본인 프로젝트 쪽이다(조립이 채운다)
    shelves: "project",
    excludes: "project",
    // 켠 묶음은 이 에이전트의 고름이 정본이고(neuron 서버) 조립이 채운다. 하네스도 자리도 모르는 값이라 프로젝트 쪽에 둔다
    packs: "project",
    // 이 저장소에 맞는 적용 조건과 그 조건이 걸리는 경로, 사본 폴더, 표시를 찾을 코드는 구현 쪽이다
    when: "place",
    whenPaths: "place",
    dir: "place",
    code: "place",
  },
  worklog: "project",
  feedback: "project",
  products: "project",
  // 어느 경로가 어느 제품의 계약인가는 이 저장소의 파일 배치에 딸린다(제품과 기댐은 원천의 표가 정본)
  contracts: "place",
  pushers: "place",
  // 어느 폴더에 꾸러미 사본을 두나는 이 저장소의 빌드에 딸린다
  copy: "place",
  vault: "project",
  session: "project",
  metrics: "project",
  // 에이전트가 이 자리에서 묻지 않고 하는 일(명령 허락)은 자리의 실행 환경에 딸린다
  permissions: "place",
  // 저장소 없는 자리인지는 그 자리의 사실이다
  bare: "place",
  agents: "place",
  context: "place",
  ci: "place",
  runner: "place",
  tools: "place",
  derive: "place",
  guards: "place",
  // 무엇을 검사로 삼나와 그 검사가 닿는 경로는 그 저장소(자리)의 코드에 딸린다
  floor: "place",
  // 받을 스킬은 그 프로젝트(제품)의 역할에 딸린다: 어느 자리에서 열든 같다
  skills: "project",
};

type Part = Record<string, unknown>;

/** 선언을 두 층으로 가른다. 값은 그대로 옮기고(복사하지 않음), 빈 층의 intent는 빼고, 표에 없는 칸은 실패로 알린다 */
export function splitConfig(c: NeuronConfig): { project: Part; place: Part; unknown: string[] } {
  const project: Part = {};
  const place: Part = {};
  const unknown: string[] = [];
  const to = (l: ConfigLayer) => (l === "project" ? project : place);
  for (const [k, v] of Object.entries(c)) {
    if (v === undefined) continue;
    if (k === "intent") {
      const parts: Record<ConfigLayer, Part> = { project: {}, place: {} };
      for (const [ik, iv] of Object.entries(v as Part)) {
        const l = (CONFIG_LAYERS.intent as Record<string, ConfigLayer>)[ik];
        if (!l) { unknown.push(`intent.${ik}`); continue; }
        if (iv !== undefined) parts[l][ik] = iv;
      }
      for (const l of ["project", "place"] as const) if (Object.keys(parts[l]).length) to(l).intent = parts[l];
      continue;
    }
    const l = (CONFIG_LAYERS as unknown as Record<string, ConfigLayer>)[k];
    if (!l) { unknown.push(k); continue; }
    to(l)[k] = v;
  }
  return { project, place, unknown };
}

/** 두 층을 다시 한 선언으로(가르기의 역): 뒤 단계에서 원천의 프로젝트 팩과 저장소의 자리 선언을 합쳐 지금 모듈에 넘길 때 쓴다 */
export function joinConfig(project: Part, place: Part): NeuronConfig {
  const intent = project.intent || place.intent ? { ...(project.intent as Part), ...(place.intent as Part) } : undefined;
  return { ...project, ...place, ...(intent ? { intent } : {}) } as NeuronConfig;
}
