/**
 * 원천 사본 정책: 세션을 띄우는 차례(requires → prepare → install-hooks)의 걸음마다 원천이 잠깐 막히면 지난 사본으로 연다.
 * 2026-11-13 install-hooks가 이 길에서 빠져, 자리가 띄우기 전에 프로젝트 목록 429로 세 번 멈췄다(전화 대화 f2601768f9659125f5a4 차례 18)
 * @intent principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { LAUNCH_COMMANDS, SNAPSHOT_FRESH, snapshotPolicyOf } from "./source-snapshot";

describe("원천 사본 정책", () => {
  it.each(["requires", "prepare", "install-hooks"])("띄우는 차례의 %s는 사본으로 답하고, 원천이 막히면 지난 사본으로 연다", (cmd) => {
    expect(LAUNCH_COMMANDS).toContain(cmd);
    const p = snapshotPolicyOf(cmd, new Set(["list"]));
    expect([p.staleOnFailure, p.freshFor("list"), p.freshFor("rules")]).toEqual([true, SNAPSHOT_FRESH.stable, SNAPSHOT_FRESH.content]);
  });

  it("다른 명령(apply·check·init)은 늘 원천에서 읽고, 막혀도 사본으로 돌아가지 않는다", () => {
    for (const cmd of ["apply", "check", "init", undefined]) expect(snapshotPolicyOf(cmd, new Set(["list"]))).toMatchObject({ staleOnFailure: false });
  });
});
