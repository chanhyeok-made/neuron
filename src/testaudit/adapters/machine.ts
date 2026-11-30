/**
 * 시험 정리의 머신 바쁨: node:os의 CPU 수와 1분 평균 부하. Windows는 부하를 늘 0으로 내서 못 잰 것(null)으로 둔다(principle:data.fail-loudly)
 * @intent principle:data.fail-loudly@1
 */
import { availableParallelism, loadavg } from "node:os";
import type { MachineGauge } from "../ports";

export const osMachineGauge = (platform: NodeJS.Platform = process.platform): MachineGauge => ({
  cpus: availableParallelism(),
  load1: () => (platform === "win32" ? null : loadavg()[0] ?? null),
});
