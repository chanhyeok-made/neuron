/**
 * 원천 요청 길의 엔진 싣기(포트 하나): 항목 위 문서 저장(neuron-store)·엔진(storeAnswer)·원천 문서인 항목 종류(DOC_ITEM_KINDS)를 실행 때 가져온다.
 * 꾸러미 src(세우기 쪽)는 이미지 묶음에 넣지 않는다(server/scripts/build.ts): door-entry와 같이 늦게(동적 import) tsx로 가져온다
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1
 */
import type { WireAnswer } from "../../src/contracts/source";
import type { ItemsPort } from "../../src/setup/adapters/neuron-store";
import type * as Rows from "../../src/setup/domain/neuron-rows";
import type { StoreCall } from "../../src/source/adapters/store-wire";

export type StoreEngine = { docKinds: readonly string[]; rows: Pick<typeof Rows, "isRowOf" | "memoryTargets" | "asTarget">; answer(port: ItemsPort, place: string, call: StoreCall): Promise<WireAnswer> };

export async function storeEngine(): Promise<StoreEngine> {
  const { neuronDocStore } = await import("../../src/setup/adapters/neuron-store");
  const { storeAnswer } = await import("../../src/source/adapters/store-wire");
  const { DOC_ITEM_KINDS, isRowOf, memoryTargets, asTarget } = await import("../../src/setup/domain/neuron-rows");
  return { docKinds: DOC_ITEM_KINDS, rows: { isRowOf, memoryTargets, asTarget }, answer: (port, place, call) => storeAnswer(neuronDocStore(port, place), call) };
}
