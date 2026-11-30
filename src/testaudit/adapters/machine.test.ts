/**
 * 머신 바쁨 어댑터: CPU 수는 1 이상, 부하는 Windows면 못 잰 것(null)
 * @intent principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { osMachineGauge } from "./machine";

describe("osMachineGauge", () => {
  it("CPU 수와 1분 부하를 내고, Windows는 부하를 0으로 속이지 않고 null로 낸다", () => {
    const here = osMachineGauge("darwin"), win = osMachineGauge("win32");
    expect([here.cpus >= 1, typeof here.load1(), win.load1()]).toEqual([true, "number", null]);
  });
});
