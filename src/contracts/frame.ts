/**
 * 틀의 문 가운데 core 꾸러미 몫(순수, 타입만): core 꾸러미(contracts 등)에 드는 구현은 cli 꾸러미의 문(src/frame.ts)을 가져올 수 없어 이 문으로 닿는다.
 * 조직 값과 제품 표 사본의 모양만 낸다. 원천 계약은 tools 몫(src/source/frame.ts)이 낸다: 원천 구현이 닿는 길이 조직 값 모양에 닿지 않게(내보내는 경로는 조직 값에 닿지 않는다, src/release.test.ts).
 * src/frame.ts가 이것을 그대로 다시 낸다. 이름마다의 뜻은 계약 글 docs/frame-door.md에 있다(검사 src/frame-door.test.ts)
 * 조정 전화 대화 efd9925c32c1a7ef9414 차례 3(문은 이름이 적힌 약속)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:meta.layers@4
 */
export type { Org } from "./org-shape";
export { type DirectoryReader, PRODUCT_KEYS, type ProductsJson } from "../directory";
