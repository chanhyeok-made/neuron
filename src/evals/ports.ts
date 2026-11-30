/** 지시 글 재기의 포트: 모델 한 번 부르기. 어느 공급자(주소·열쇠·말 모양)인지는 어댑터만 안다 */
import type { EvalCall, Usage } from "./domain/eval";

/** 모델에 보일 도구(가짜 도구의 겉: 이름·설명·입력 모양) */
export type ModelTool = { readonly name: string; readonly description: string; readonly input: Readonly<Record<string, unknown>> };

/** 주고받은 말: 사람 말, 모델 말(도구 부름 포함, id는 어댑터가 준 것), 도구가 돌려준 글 */
export type ModelMessage =
  | { readonly role: "user"; readonly text: string }
  | { readonly role: "assistant"; readonly text: string; readonly calls: readonly (EvalCall & { readonly id: string })[] }
  | { readonly role: "tool"; readonly id: string; readonly text: string };

/** 모델 한 번의 답: 말, 도구 부름(없으면 끝낸 것), 쓴 양 */
export type ModelTurn = { readonly text: string; readonly calls: readonly (EvalCall & { readonly id: string })[]; readonly usage: Usage };

export interface EvalModel {
  /** 보고서에 적을 모델 이름(공급자가 받는 id 그대로) */
  readonly name: string;
  /** 한 번 부른다. 부르지 못하거나 답 모양이 다르면 까닭을 담아 던진다(인프라 실패로 세고 채점하지 않는다) */
  turn(req: { readonly system: string; readonly messages: readonly ModelMessage[]; readonly tools: readonly ModelTool[] }): Promise<ModelTurn>;
}
