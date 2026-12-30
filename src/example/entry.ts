/**
 * 보기 문의 입구(층 표가 하나도 없는 트리가 도는 문, contracts/door.ts EXAMPLE_DOOR): 조직 값의 기본값을 두지 않는다(null).
 * 그래서 조직 값(NEURON_ORG·.dna/org.json)을 주기 전에는 home new만 열리고, 다른 명령은 조직 값을 달라고 멈춘다(src/frame.ts runUnset).
 * 사본 뿌리는 이 꾸러미 자신(입구가 주지 않으면 틀 꾸러미의 폴더)
 * @intent principle:data.fail-loudly@1 rule:neuron.abstract-first@1
 */
import type { CliEntry } from "../frame";

const EXAMPLE_ENTRY: CliEntry = { org: null, assembly: async () => (await import("./assembly")).PUBLIC_ASSEMBLY };
export default EXAMPLE_ENTRY;
