/**
 * 원천 요청 길의 엔진 싣기(포트 하나): 항목 위 문서 저장(neuron-store)·엔진(storeAnswer)·원천 문서인 항목 종류(DOC_ITEM_KINDS)를 실행 때 가져온다.
 * 꾸러미 src(세우기 쪽)는 이미지 묶음에 넣지 않는다(server/scripts/build.ts): door-entry와 같이 늦게(동적 import) tsx로 가져온다
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1
 */
import type { WireAnswer } from "../../src/contracts/source";
import type { ItemsPort } from "../../src/setup/adapters/neuron-store";
import type { ChangeRequest } from "../../src/intent/changes";
import type { ChangeArgs } from "../../src/setup/use-cases/intent-change";
import type * as Rows from "../../src/setup/domain/neuron-rows";
import type * as Words from "../../src/setup/domain/vocab";
import type { StoreCall } from "../../src/source/adapters/store-wire";

export type StoreEngine = { docKinds: readonly string[]; rows: Pick<typeof Rows, "isRowOf" | "memoryTargets" | "asTarget">; answer(port: ItemsPort, place: string, call: StoreCall): Promise<WireAnswer> };

export async function storeEngine(): Promise<StoreEngine> {
  const { neuronDocStore } = await import("../../src/setup/adapters/neuron-store");
  const { storeAnswer } = await import("../../src/source/adapters/store-wire");
  const { DOC_ITEM_KINDS, isRowOf, memoryTargets, asTarget } = await import("../../src/setup/domain/neuron-rows");
  return { docKinds: DOC_ITEM_KINDS, rows: { isRowOf, memoryTargets, asTarget }, answer: (port, place, call) => storeAnswer(neuronDocStore(port, place), call) };
}

/** 분류 표의 낱말 판정(표 읽기·같은 말·위 낱말 펼치기): 배움 선반이 쓰는 것과 같은 함수 */
export type WordRules = Pick<typeof Words, "vocabOf" | "expandedTags" | "tagName">;
export async function wordRules(): Promise<WordRules> {
  const { vocabOf, expandedTags, tagName } = await import("../../src/setup/domain/vocab");
  return { vocabOf, expandedTags, tagName };
}

/** 의도 하나를 바꾸는 엔진: 명령(intent edit·retire)과 같은 쓰임새를 조직 항목 위에서 돌린다. 원천 읽기·쓰기보다 싣는 것이 많아 따로 가져온다 */
export type IntentEngine = {
  /** 모두에게 실리는 원칙(메타·전역 원칙)인가 */
  isGlobal(doc: string): boolean;
  /** 그 원칙을 허락하는 사람 번호 */
  approvers: readonly string[];
  change(port: ItemsPort, place: string, at: { doc: string; changelog: string }, req: ChangeRequest, a: ChangeArgs): Promise<{ ok: boolean; lines: string[] }>;
};

export async function intentEngine(): Promise<IntentEngine> {
  const [{ changeIntent }, { GLOBAL_APPROVERS, GLOBAL_DOCS, isGlobalPrinciple }, { storeSource }, { storeAnswer }, { neuronDocStore }] = await Promise.all([
    import("../../src/setup/use-cases/intent-change"), import("../../src/setup/modules/intent"), import("../../src/source/adapters/store-source"),
    import("../../src/source/adapters/store-wire"), import("../../src/setup/adapters/neuron-store"),
  ]);
  return {
    isGlobal: isGlobalPrinciple,
    approvers: GLOBAL_APPROVERS,
    change(port, place, at, req, a) {
      const source = storeSource({ send: (_at, call) => storeAnswer(neuronDocStore(port, place), call), at: { where: "", conf: {} }, waitMs: 0, name: place });
      const topic = GLOBAL_DOCS.find((g) => g.doc === at.doc)?.topic ?? at.doc;
      // 고치는 원천은 이 문서 하나: 주인(owns)도 이것뿐이라 다른 전역 문서는 읽기만 한다
      return changeIntent({ source: { origin: "", docPath: "", header: "", keyEnv: "" }, dir: "", code: { roots: [], test: "" }, docs: [{ topic, doc: at.doc }], owns: [topic], changelog: at.changelog },
        { docs: source, writes: source, approvals: { missing: "서버 화면에는 전화기가 없어요" } }, req, a);
    },
  };
}
