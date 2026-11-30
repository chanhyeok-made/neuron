/** 스스로 시험의 포트: 이 기기와 자리에서 관찰을 모은다. 어떤 하네스가 있는지, 어떻게 띄우고 훅을 부르는지는 어댑터만 안다 */
import type { HookCallFacts, Observation } from "../contracts/selftest";
import type { Moment } from "../contracts/harness";

/** 하네스처럼 부를 훅 하나(칸 id로 결과를 돌려받는다) */
export type HookCall = { id: string; moment: Moment; run: string; facts: HookCallFacts };

export interface SelftestPlace {
  /** 하네스 없이 보는 사실(판·자리)과 자리에서 돌린 명령들(칸 id → 명령) */
  base(commands: readonly { id: string; command: string }[]): Promise<Observation>;
  /** 이 어댑터가 아는 하네스 id */
  harnesses(): readonly string[];
  /**
   * 하네스 하나의 관찰. launch면 새 세션을 한 턴 띄워 그 작업 기록까지, hooks는 시험 세션 하나에서 차례로 부른다.
   * carry면 모델 대신 이 기기의 받는 곳으로 한 턴 띄워 모델에 보내려던 글을 모은다(토큰이 들지 않아 launch와 따로 켠다)
   */
  observe(harness: string, opts: { launch: boolean; hooks: readonly HookCall[]; carry?: boolean }): Promise<NonNullable<Observation["harness"]>>;
}
