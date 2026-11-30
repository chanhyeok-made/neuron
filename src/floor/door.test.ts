/**
 * 검사 바닥 문의 낱말: 두 문(dna floor·dna-floor)이 같은 판정을 쓴다
 * @intent principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { floorArgs } from "./door";

describe("문의 낱말", () => {
  it("--ci --changed --report <파일>을 읽고, 함께 줄 수 없거나 값이 빠지거나 모르는 낱말은 까닭으로 멈춘다", () => {
    expect(floorArgs(["--ci", "--changed", "--report", "out.json"])).toEqual({ ci: true, all: false, changed: true, report: "out.json" });
    expect(floorArgs(["--changed", "--all"])).toEqual({ error: "--changed와 --all은 함께 줄 수 없어요(바뀐 경로로 고르기와 모두 고르기)" });
    expect(floorArgs(["--report"])).toEqual({ error: "--report에 결과를 쓸 파일 경로를 줘요" });
    expect(floorArgs(["--report", "--ci"])).toEqual({ error: "--report 다음에 파일 경로를 줘요(낱말 --ci가 왔어요)" });
    expect(floorArgs(["--fast"])).toEqual({ error: "모르는 낱말이에요: --fast" });
  });
});
