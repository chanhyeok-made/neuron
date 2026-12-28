/**
 * 장소에 넣을 것(`dna env`): 켠 기능이 바란 것(requires)을 모으고, 클라우드 환경의 칸으로 옮긴 것까지 함께 돌려준다
 * @intent rule:neuron.one-click@1 rule:neuron.source-copy@1
 */
import { requirementsOf } from "../compose";
import type { NeuronConfig } from "../domain/config";
import type { Gzip64 } from "../domain/cloud-boot";
import { type CloudEnv, cloudEnvOf } from "../domain/places";
import type { HarnessScript } from "../domain/script";
import type { Requirement } from "../domain/requirement";

export function environmentOf(c: NeuronConfig, gzip64: Gzip64, harnesses: readonly HarnessScript[]): { requirements: Requirement[]; cloud: CloudEnv } {
  const requirements = requirementsOf(c);
  return { requirements, cloud: cloudEnvOf(requirements, gzip64, harnesses) };
}
