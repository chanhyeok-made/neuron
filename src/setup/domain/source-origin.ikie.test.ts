/**
 * 원천 주소 고르기: 원천을 부르는 모든 길(CLI·세션 스크립트·에이전트 훅·받은함)이 같은 함수로 고른다
 */
import { describe, expect, it } from "vitest";
import { IKIE_ORIGIN, IKIE_ORIGIN_ENV } from "../../source/adapters/ikie-kind";
import { sourceOriginEnv, sourceOriginOf } from "../../__fixtures__/example-assembly";

describe("원천 주소", () => {
  it("ikie 원천은 선언에 originEnv가 없어도 IKIE_ORIGIN으로 바꿔 받는다(자리 창구)", () => {
    expect(sourceOriginEnv({ keyEnv: "K", origin: IKIE_ORIGIN })).toBe(IKIE_ORIGIN_ENV);
    expect(sourceOriginEnv({ keyEnv: "K", origin: IKIE_ORIGIN + "/" })).toBe(IKIE_ORIGIN_ENV);
    expect(sourceOriginOf({ keyEnv: "K", origin: IKIE_ORIGIN }, { IKIE_ORIGIN: "http://127.0.0.1:9/o/x" })).toBe("http://127.0.0.1:9/o/x");
    expect(sourceOriginOf({ keyEnv: "K", origin: IKIE_ORIGIN }, {})).toBe(IKIE_ORIGIN);
    expect(sourceOriginOf({ keyEnv: "K", origin: IKIE_ORIGIN }, { IKIE_ORIGIN: "" })).toBe(IKIE_ORIGIN);
  });
  it("선언이 적은 originEnv가 먼저고, ikie가 아닌 원천은 적은 것만 본다", () => {
    expect(sourceOriginOf({ keyEnv: "K", origin: IKIE_ORIGIN, originEnv: "SRC" }, { SRC: "http://a", IKIE_ORIGIN: "http://b" })).toBe("http://a");
    expect(sourceOriginEnv({ keyEnv: "K", origin: "https://src.test" })).toBeNull();
    expect(sourceOriginOf({ keyEnv: "K", origin: "https://src.test" }, { IKIE_ORIGIN: "http://b" })).toBe("https://src.test");
  });
});
