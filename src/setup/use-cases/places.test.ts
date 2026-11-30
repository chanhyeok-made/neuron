/** @intent principle:code.tests-earn-place@1 principle:data.fail-loudly@1 */
import { expect, it } from "vitest";
import type { PlacesObservation, PlacesPorts } from "../domain/trusted-places";
import { resolvePlaces } from "./places";
const input = { version: 1, inventory: { id: "host", revision: "r1", capturedAt: "2026-11-28T10:00:00Z" }, own: { root: "/a", projectId: "a" }, registrations: [{ id: "first", root: "/a", projectId: "a" }, { id: "second", root: "/b", projectId: "a" }], previous: [], resolutions: [] };
const observation: PlacesObservation = { ok: true, listStamp: "one", projects: [{ id: "a", project: "alpha", space: "space", home: "home" }] };
const ports = (observe: PlacesPorts["observe"]): PlacesPorts => ({ canonicalRoot: (r) => r, observe, now: () => "2026-11-28T10:00:01Z" });
it("유일한 자기 행과 같은 id의 별도 root를 두고 원천 근거를 낸다", async () => {
  const result = await resolvePlaces(input, "/a", { project: "alpha" }, ports(async () => observation));
  expect(result).toMatchObject({ ok: true, places: [{ root: "/a", id: "a", project: "alpha", space: "space" }, { root: "/b", id: "a", project: "alpha", space: "space" }], evidence: [{ projectId: "a", home: "home", sourceRef: "home" }] });
});
it("관측 중 원천이 바뀌거나 두 번째 조회가 실패하면 부분 목록을 내지 않는다", async () => {
  for (const second of [{ ...observation, listStamp: "two" }, { ok: false, issues: [{ code: "source-unavailable", reason: "network" }] }] as PlacesObservation[]) {
    let n = 0;
    const result = await resolvePlaces(input, "/a", undefined, ports(async () => n++ ? second : observation));
    expect(result).toMatchObject({ ok: false }); expect(result).not.toHaveProperty("places");
  }
});
it("실제 준비 root가 다르면 원천을 읽기 전에 실패한다", async () => {
  const result = await resolvePlaces(input, "/else", undefined, ports(async () => { throw new Error("원천을 읽으면 안 됨"); }));
  expect(result).toMatchObject({ issues: [{ code: "root-binding-missing" }] });
});
