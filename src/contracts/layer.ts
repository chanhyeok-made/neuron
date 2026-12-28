/**
 * 층 하나의 모양과 지적(순수, 모양만): neuron의 층(프로젝트·선언, 원천의 부분, 맥락 조합, 훅 판정, 하네스 어댑터, 세우기·세션 경계)은 모두 같은 네 칸을 갖는다.
 * 요구(이 프로젝트에서 갖춰야 할 것)와 만들기(아래 층 결과 → 이 층 결과)는 순수, 보기(지금 실제 상태)는 어댑터, 대조는 순수.
 * "있나"는 요구 × 본 것, "같나"는 만든 것 × 본 것: 인터페이스 값끼리 비교라 글을 어림으로 읽지 않는다.
 * 검사 문(judge)은 층을 모르고 이 모양만 돌린다(설계 문서 14df4ee6, 2026-11-09 승인)
 * @intent principle:code.ports-adapters@1 principle:code.pure-largest@1 rule:neuron.checks-guard@1
 */

/** 층 여섯(아래에서 위로)과 그 이름 */
export const LAYERS = [
  { id: "project", name: "1층 프로젝트·선언" },
  { id: "parts", name: "2층 원천의 부분" },
  { id: "context", name: "3층 맥락 조합" },
  { id: "hooks", name: "4층 훅 판정" },
  { id: "harness", name: "5층 하네스 어댑터" },
  { id: "boundary", name: "6층 세우기·세션 경계" },
] as const;
export type LayerId = (typeof LAYERS)[number]["id"];
/** 지적 한 줄을 사람 말로: 어느 층의 지적인지, 고치는 길까지 */
export function findingLine(f: Finding): string {
  const at = LAYERS.find((l) => l.id === f.layer)?.name ?? f.layer;
  return `[${at}] ${f.say}${f.fix ? `. 고치는 길: ${f.fix}` : ""}`;
}

/** 지적의 무게: error는 막고, warn은 알리고, note는 적어 둔다 */
export type Level = "error" | "warn" | "note";

/**
 * 지적 하나(모든 층·검사가 같은 모양). key는 지적의 자리(검사 문이 엄격해진 검사를 앞말로 알아본다), value는 잰 값(상한을 넘은 크기)이다
 */
export type Finding = FindingRule & {
  /** 낸 층(id) */
  layer: string;
  /** 사람이 읽는 한 줄: 무엇이 어긋났나 */
  say: string;
  /** 고치는 길(명령이나 손일 한 줄) */
  fix?: string;
  key?: string;
  value?: number;
};

/**
 * 무게와 지키는 의도 id(재기가 막은 횟수를 규칙에 붙인다). 막는 지적(error)은 규칙 id가 꼭 있다: 없으면 재기가 막음을 unknown에 쌓아
 * 어느 규칙이 막았는지 모른다(2026-12-08 30일 막음 278건이 unknown, 전화 대화 0a514fc9afabd47b6e5b 걸음 0.5)
 */
export type FindingRule = { level: "error"; rule: string } | { level: Exclude<Level, "error">; rule?: string };

/**
 * 의도 id가 없는 검사가 막을 때 규칙 자리에 다는 id: 막은 검사(모듈·스스로 시험)의 이름. 의도 종류(principle·rule…)와 겹치지 않게 check: 앞말을 단다.
 * 이름이 id 모양이 아니면 재기 쪽(blockedOf)이 unknown으로 둔다
 */
export const checkRuleOf = (by: string): string => `check:${by}`;

/** 층을 붙이기 전의 지적: 검사는 이것을 내고, 검사 목록이 그 검사의 층을 붙인다 */
export type FindingBody = Finding extends infer F ? (F extends Finding ? Omit<F, "layer"> : never) : never;

/**
 * 층 하나. In: 아래 층 결과와 선언, Need: 요구, Built: 이 층 결과, Seen: 보기 어댑터가 읽은 지금 상태.
 * compare는 요구·만든 것·본 것만 받는다: 층은 보기 어댑터를 모르고, 보기 어댑터는 판단하지 않는다
 */
export interface Layer<In, Need, Built, Seen> {
  readonly id: string;
  requires(input: In): Need;
  build(input: In): Built;
  compare(need: Need, built: Built, seen: Seen): Finding[];
}

/** 여러 층의 지적을 모아 무게 순으로(error 먼저), 같은 무게는 층 차례로. 막을지는 error가 있나로 */
export function gather(findings: readonly (readonly Finding[])[]): { findings: Finding[]; blocks: boolean } {
  const order: Record<Level, number> = { error: 0, warn: 1, note: 2 };
  const layer = (f: Finding) => { const i = LAYERS.findIndex((l) => l.id === f.layer); return i < 0 ? LAYERS.length : i; };
  const all = findings.flat().sort((a, b) => order[a.level] - order[b.level] || layer(a) - layer(b));
  return { findings: all, blocks: all.some((f) => f.level === "error") };
}
