/**
 * 기본 조직이 없는 입구(org: null)에 가짜 조립 그대로(원천 종류 plain: 어댑터·세우기를 부르면 멈춘다): 초안 조직 값(home 없이 neuron 조직만)의 home new 시험이 띄운다.
 * 조직 값 계약을 가져오면 기본 조직이 없어 멈추고, 선언의 원천을 지으면 plain이 멈춘다: 초안 길이 조직 값을 읽지 않고 neuron 정본으로만 세운다는 증거
 */
import { runCli } from "../frame";
import { FAKE_ASSEMBLY } from "./fake-assembly";

await runCli({ org: null, assembly: async () => FAKE_ASSEMBLY });
