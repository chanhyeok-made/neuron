/**
 * 틀의 문 가운데 재기 묶음 몫(타입만, 노드 없음): 지시 글 재기(neuron eval)의 묶음 파일이 내는 모양.
 * 꾸러미의 "./frame/eval" 길로 따로 낸다: 틀의 문(src/frame.ts)은 노드 코드(명령·자리 읽기)까지 끌어와, 노드 형(@types/node)이 없는 저장소의 tsc는 그 문의 형을 읽지 못한다.
 * 이 문과 이 문이 가져오는 파일은 노드에 닿지 않는다(검사 src/frame-door.test.ts가 노드 형 없이 tsc로 읽는다). src/frame.ts가 이것을 그대로 다시 낸다. 이름마다의 뜻은 docs/frame-door.md
 * 가져오는 길에 .js를 붙인다: 받는 저장소가 moduleResolution nodenext여도 읽게(붙이지 않으면 TS2835, bundler는 .js를 .ts로 푼다). 타입만이라 돌 때는 지워진다
 * 대화 165e17cb0c8d66e09a3f 차례 1(노드 형 없는 저장소의 tsc가 TS2307·TS2580으로 깨짐)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:meta.layers@4 principle:meta.one-source@3
 */
export type { EvalCall, EvalScenario, EvalSuite, EvalTool, Transcript } from "./domain/eval.js";
