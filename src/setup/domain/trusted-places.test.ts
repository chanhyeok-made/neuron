/** @intent principle:code.tests-earn-place@1 principle:code.one-owner@2 */
import { describe, expect, it } from "vitest";
import type { PlacesInput, ResolvedPlace } from "../../contracts/places";
import { placesInputOf, placesJudgment, registrationIssues } from "./trusted-places";
const base = (): PlacesInput => ({ version: 1, inventory: { id: "device", revision: "r1", capturedAt: "2026-11-28T10:00:00Z" }, own: { root: "/a", projectId: "a" }, registrations: [], previous: [], resolutions: [] });
const places: ResolvedPlace[] = [{ root: "/a", id: "a", project: "alpha", space: "s1" }, { root: "/b", id: "b", project: "beta", space: "s2" }];
describe("보호된 등록과 종전 범위", () => {
  it("빈 previous도 명시하고 모르는 칸·판·처분은 거절한다", () => {
    const missing = { ...base(), previous: undefined };
    for (const v of [missing, { ...base(), version: 2 }, { ...base(), typo: [] }, { ...base(), resolutions: [{ root: "/b", decision: "delete", evidence: "e" }] }]) expect(placesInputOf(v)).toMatchObject({ ok: false, issues: [{ code: "invalid-input" }] });
  });
  it.each(["id", "root"] as const)("등록 %s 중복을 막는다", (field) => {
    const input = base(); input.registrations = [{ id: "one", root: "/b", projectId: "b" }, { id: field === "id" ? "one" : "two", root: field === "root" ? "/b" : "/c", projectId: "b" }];
    expect(registrationIssues(input).map((i) => i.code)).toEqual(["conflict"]);
  });
  it.each(["registered", "retired", "outside-scope"] as const)("%s의 연결·상충을 막는다", (decision) => {
    const input = base(); input.previous = [{ root: "/b" }]; input.resolutions = [{ root: "/b", decision, evidence: "owner/1" }];
    if (decision !== "registered") input.registrations = [{ id: "b1", root: "/b", projectId: "b" }];
    expect(registrationIssues(input).map((i) => i.code)).toEqual(["conflict"]);
  });
  it("같은 root의 처분 중복과 비교 대상 없는 처분은 거절한다", () => {
    const input = base(); input.resolutions = [{ root: "/gone", decision: "retired", evidence: "e" }, { root: "/gone", decision: "outside-scope", evidence: "e" }];
    expect(registrationIssues(input)).toHaveLength(3);
  });
  it("누락·옛 정체성 치환은 처분 근거가 있을 때만 닫는다", () => {
    const input = base(); input.previous = [{ root: "/b", projectId: "old", project: "old beta", space: "old-space" }, { root: "/gone" }];
    expect(placesJudgment(input, places)).toMatchObject({ ok: false, issues: [{ code: "drift" }, { code: "coverage-gap" }], differences: [{ root: "/b" }, { root: "/gone" }] });
    input.registrations = [{ id: "b1", root: "/b", projectId: "b" }];
    input.resolutions = [{ root: "/b", decision: "registered", evidence: "owner/change/1" }, { root: "/gone", decision: "retired", evidence: "owner/retire/2" }];
    expect(placesJudgment(input, places)).toBeUndefined();
  });
  it.each([{ project: "changed" }, { project: "alpha", id: "wrong" }, { project: "alpha", space: "wrong" }])("자기 선언 drift는 보정하지 않는다: %j", (declared) => {
    expect(placesJudgment(base(), places, declared)).toMatchObject({ issues: [{ code: "drift" }] });
  });
  it.each([
    { root: "/b", id: "b", project: "beta", space: "s1" },
    { root: "/b", id: "b", project: "alpha", space: "s2" },
    { root: "/b", id: "a", project: "beta", space: "s2" },
  ])("기존 space/name/id 충돌을 보존한다: %j", (other) => {
    expect(placesJudgment(base(), [places[0]!, other])?.issues.some((i) => i.code === "conflict")).toBe(true);
  });
  it("동일 프로젝트의 독립 root 둘과 자기 한 행만 있는 목록은 유효하다", () => {
    expect(placesJudgment(base(), [places[0]!, { ...places[0]!, root: "/second" }])).toBeUndefined();
    expect(placesJudgment(base(), [places[0]!])).toBeUndefined();
  });
});
