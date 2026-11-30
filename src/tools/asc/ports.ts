/** App Store Connect 포트(모양만). 쓰임새는 이것만 알고, HTTP 구현은 adapters/에, 키는 조립 지점이 넘긴다 */
import type { Build, Platform, Snapshot } from "./domain/model";

export interface AscPort {
  /** 판 하나의 사실 전부. 판이 없으면 null */
  snapshot(app: string, platform: Platform, version: string, opts: { appClip: boolean }): Promise<Snapshot | null>;
  findBuild(app: string, platform: Platform, number: string): Promise<Build | null>;
  attachBuild(versionId: string, buildId: string): Promise<void>;
  /** 열린(아직 내지 않은) 제출을 다시 쓰거나 만들고, 판을 넣고, 낸다 */
  submit(app: string, platform: Platform, versionId: string): Promise<void>;
  cancelSubmission(submissionId: string): Promise<void>;
  /** 승인되어 출시를 기다리는 판을 출시한다 */
  release(versionId: string): Promise<void>;
}
