import { expect, test } from "vitest";
import { orgActs } from "./me";

// 내보내기·지우기 판정: 문과 화면(me.acts)이 같이 쓴다
test("orgActs: 서비스 열쇠는 내보내기만, 주인인 에이전트는 지우지 못하고, 범위 열쇠는 둘 다 못 한다", () => {
  expect(orgActs({ scoped: false, who: null, kind: null, role: null })).toEqual({ export: true, erase: false });
  expect(orgActs({ scoped: false, who: "bot", kind: "agent", role: "owner" })).toEqual({ export: true, erase: false });
  expect(orgActs({ scoped: false, who: "a", kind: "person", role: "owner" })).toEqual({ export: true, erase: true });
  expect(orgActs({ scoped: false, who: "a", kind: "person", role: "admin" })).toEqual({ export: false, erase: false });
  expect(orgActs({ scoped: true, who: "a", kind: "person", role: "owner" })).toEqual({ export: false, erase: false });
});
