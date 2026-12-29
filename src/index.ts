/**
 * 꾸러미의 본 문(선언의 입구, 꾸러미 "."): 선언 파일이 쓰는 것(defineConfig)과 다른 도구(코드 그래프 등)가 부르는 의도 계산.
 * defineConfig는 명령과 같은 고르기(src/door.ts)로 고른 문의 선언 파일의 문(door 칸 config)이 낸 것이다: 우리 층이 있는 꾸러미는 우리 원천 표로, 틀만 받은 트리는 보기 문의 표로 푼다.
 * 선언은 ESM으로만 읽혀서(bin/alias.mjs 머리말) 맨 위 await를 쓴다. 고르지 못하면 짐작하지 않고 멈춘다.
 * 내보내는 이름은 문과 상관없이 같다(defineConfig·intent, 타입 AgentId·NeuronConfig): 깔린 저장소의 선언이 받는 이름이다(index.test.ts)
 * @intent rule:neuron.abstract-first@1 principle:meta.layers@4 principle:data.fail-loudly@1
 */
import { doorAt, doorUrl } from "./door";
import type { defineConfigWith } from "./frame";

/** DnaConfig: 옛 이름 @until 2027-01-31 옛 이름 DnaConfig 내보내기 */
export { type AgentId, type DnaConfig, type NeuronConfig, intent } from "./frame";

const pick = doorAt();
if (!pick.ok) throw new Error(pick.message);
const door = (await import(doorUrl(pick.door.config))) as { defineConfig?: ReturnType<typeof defineConfigWith> };
if (typeof door.defineConfig !== "function") throw new Error(`neuron 문을 열지 못했어요: ${pick.door.config}가 defineConfig를 내지 않아요`);

/** 선언 파일의 문: 선언을 neuron이 쓰는 모양으로(원천은 고른 문의 조립이 아는 종류 표로 푼다). neuron이 읽는 곳(cli)도 같은 표로 다시 부른다 */
export const defineConfig: ReturnType<typeof defineConfigWith> = door.defineConfig;
/** 옛 이름: 옮기기 전 선언이 부른다 */
