import { expect, test } from "vitest";
import { mayLinkEmer, orgActs } from "./me";

// 내보내기·지우기 판정: 문과 화면(me.acts)이 같이 쓴다
test("orgActs: 서비스 열쇠는 내보내기만, 주인인 에이전트는 지우지 못하고, 범위 열쇠는 둘 다 못 한다", () => {
  expect(orgActs({ scoped: false, who: null, kind: null, role: null })).toEqual({ export: true, erase: false });
  expect(orgActs({ scoped: false, who: "bot", kind: "agent", role: "owner" })).toEqual({ export: true, erase: false });
  expect(orgActs({ scoped: false, who: "a", kind: "person", role: "owner" })).toEqual({ export: true, erase: true });
  expect(orgActs({ scoped: false, who: "a", kind: "person", role: "admin" })).toEqual({ export: false, erase: false });
  expect(orgActs({ scoped: true, who: "a", kind: "person", role: "owner" })).toEqual({ export: false, erase: false });
});

// Emer 조직 잇기 판정: 문(linkEmerOrg)이 쓴다
test("mayLinkEmer: 서비스 열쇠와 주인·admin 구성원만, 범위 열쇠·읽기만 받은 확인표·edit는 못 한다", () => {
  expect(mayLinkEmer({ scoped: false, readOnly: false, who: null, kind: null, role: null })).toBe(true);
  expect(mayLinkEmer({ scoped: false, readOnly: false, who: "a", kind: "person", role: "owner" })).toBe(true);
  expect(mayLinkEmer({ scoped: false, readOnly: false, who: "bot", kind: "agent", role: "admin" })).toBe(true);
  expect(mayLinkEmer({ scoped: false, readOnly: false, who: "bot", kind: "agent", role: "edit" })).toBe(false);
  expect(mayLinkEmer({ scoped: false, readOnly: true, who: "bot", kind: "agent", role: "admin" })).toBe(false);
  expect(mayLinkEmer({ scoped: true, readOnly: false, who: null, kind: null, role: null })).toBe(false);
});
