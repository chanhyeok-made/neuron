/** 시험 정리의 포트: 시험 도구를 돌려 결과를 받고, 돌연변이 보고서를 읽고, 머신의 바쁨을 잰다. 어떤 도구(vitest·node:test·go test·swift test·xcodebuild·Stryker)인지는 어댑터만 안다 */
import type { MutationSummary, TestRun } from "./domain/audit";

export interface TestRunner {
  /** 보고서에 적을 도구 이름(vitest 등) */
  readonly name: string;
  /** 씨앗으로 차례를 섞지 못하는 도구면 그 까닭(XCTest·node:test 등). 있으면 seed를 주지 않는다 */
  readonly cannotShuffle?: string;
  /** 시험을 돌려 결과를 낸다. seed면 그 씨앗으로 차례를 섞고, files면 그 파일만, serial이면 시험을 하나씩 차례로(시간을 다시 잴 때). 결과를 못 내면 까닭을 담아 던진다 */
  run(opts: { seed?: number; files?: readonly string[]; serial?: boolean }): Promise<TestRun>;
}

export interface MutationSource {
  /** 돌연변이 보고서를 읽어 요약한다. 모양이 다르면 까닭을 담아 던진다 */
  read(): Promise<MutationSummary>;
}

export interface MachineGauge {
  /** 시험을 돌리는 CPU 수 */
  readonly cpus: number;
  /** 지금의 1분 평균 부하. 재지 못하는 곳이면 null */
  load1(): number | null;
}
