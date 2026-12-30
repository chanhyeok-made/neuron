/**
 * 검사 바닥 문의 낱말: 두 문(neuron floor·neuron-floor)이 같은 판정을 쓴다
 * @intent principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { type FloorArgs, floorArgs, scopeOfArgs } from "./door";

describe("문의 낱말", () => {
  it("--ci --changed --report <파일>을 읽고, 함께 줄 수 없거나 값이 빠지거나 모르는 낱말은 까닭으로 멈춘다", () => {
    expect(floorArgs(["--ci", "--changed", "--report", "out.json"])).toEqual({ ci: true, all: false, changed: true, report: "out.json" });
    expect(floorArgs(["--changed", "--all"])).toEqual({ error: "--changed와 --all은 함께 줄 수 없어요(바뀐 경로로 고르기와 모두 고르기)" });
    expect(floorArgs(["--report"])).toEqual({ error: "--report에 결과를 쓸 파일 경로를 줘요" });
    expect(floorArgs(["--report", "--ci"])).toEqual({ error: "--report 다음에 파일 경로를 줘요(낱말 --ci가 왔어요)" });
    expect(floorArgs(["--ci", "--plan", "--report", "a.json"])).toEqual({ error: "--plan과 --report는 함께 줄 수 없어요(--plan은 돌리지 않아 검사별 결과가 없어요)" });
    expect(floorArgs(["--fast"])).toEqual({ error: "모르는 낱말이에요: --fast" });
  });
  it("--only·--except는 여러 번·쉼표로 받고, 함께 주거나 값이 빠지면 까닭으로 멈춘다", () => {
    const a = floorArgs(["--ci", "--only", "test-seat,test-phone", "--only", "bounds"]);
    expect(a).toEqual({ ci: true, all: false, changed: false, only: ["test-seat,test-phone", "bounds"] });
    expect(scopeOfArgs(a as FloorArgs)).toEqual({ only: ["test-seat", "test-phone", "bounds"] });
    expect(scopeOfArgs(floorArgs(["--except", "test-seat"]) as FloorArgs)).toEqual({ except: ["test-seat"] });
    expect(floorArgs(["--only", "a", "--except", "b"])).toEqual({ error: "--only와 --except는 함께 줄 수 없어요(이것만 맡기와 이것 빼고 맡기)" });
    expect(floorArgs(["--only", "--ci"])).toEqual({ error: "--only 다음에 검사 id를 줘요(낱말 --ci가 왔어요)" });
    expect(floorArgs(["--except"])).toEqual({ error: "--except에 검사 id를 쉼표로 이어 줘요(빈 id 없이, 예: --except test-seat,test-phone)" });
    expect(floorArgs(["--only", "a,,b"])).toEqual({ error: "--only에 검사 id를 쉼표로 이어 줘요(빈 id 없이, 예: --only test-seat,test-phone)" });
  });
});
