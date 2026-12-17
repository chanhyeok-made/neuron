/** 최근 맥락 창: 기간 안의 줄을 새 것부터 상한까지 @intent concept:context@1 */
import { expect, it } from "vitest";
import { contextLineProblem, recentContext } from "./context";

const now = "2026-12-17T07:00:00Z";
it("30일 안의 줄만 새 것부터, 상한을 넘는 줄부터는 싣지 않고 뺀 수를 밝힌다", () => {
  const lines = [
    { id: "a", at: "2026-11-01T00:00:00Z", line: "오래된 일" },
    { id: "b", at: "2026-12-10T00:00:00Z", line: "가운데 일" },
    { id: "c", at: "2026-12-16T00:00:00Z", line: "어제 일" },
    { id: "d", at: "2026-12-01T00:00:00Z", line: "열엿새 전 일" },
  ];
  expect(recentContext(lines, now)).toEqual({ text: "- 2026-12-16 어제 일\n- 2026-12-10 가운데 일\n- 2026-12-01 열엿새 전 일", shown: 3, hidden: 0, old: 1 });
  // "- 2026-12-16 어제 일"은 17자, 둘째 줄까지는 17+1+18=36자
  expect(recentContext(lines, now, 36)).toEqual({ text: "- 2026-12-16 어제 일\n- 2026-12-10 가운데 일", shown: 2, hidden: 1, old: 1 });
  expect(recentContext(lines, now, 35)).toMatchObject({ shown: 1, hidden: 2 });
});

it("맥락 줄은 한 줄, 300자까지", () => {
  expect(contextLineProblem("한 줄")).toBeNull();
  expect(contextLineProblem("두\n줄")).not.toBeNull();
  expect(contextLineProblem("가".repeat(301))).not.toBeNull();
});
