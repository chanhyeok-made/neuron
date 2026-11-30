/** @intent principle:code.tests-earn-place@1 principle:data.fail-loudly@1 */
import { expect, it } from "vitest";
import type { DocSource } from "../ports";
import { PROJECT_LIST_FIELDS } from "../domain/source-schema";
import { sourcePlaces } from "./source-places";
const source = (): DocSource => ({
  read: async (ref, options) => {
    expect(options?.fresh).toBe(true);
    return ref === "list" ? { ok: true, revision: 1, body: "", rows: [{ id: "a", title: "alpha", body: "", revision: 1, values: { [PROJECT_LIST_FIELDS.home]: "home" } }] } : { ok: true, revision: 2, body: "" };
  },
  stamps: async (ids) => new Map(ids.map((id) => [id, { stamp: id === "list" ? "r1" : null, space: "space" }])),
});
it("원천 종류를 모르고 목록 행과 home metadata로 풀며 매 관측은 새 연결이다", async () => {
  let calls = 0;
  const observe = sourcePlaces(() => { calls++; return source(); }, "list");
  expect(await observe(["a"])).toEqual({ ok: true, listStamp: "r1", projects: [{ id: "a", project: "alpha", home: "home", space: "space" }] });
  await observe(["a"]); expect(calls).toBe(2);
});
it.each(["network", "auth"] as const)("목록 조회 %s 실패를 없음/빈 목록으로 바꾸지 않는다", async (cause) => {
  const r = await sourcePlaces(() => ({ ...source(), read: async () => ({ ok: false, cause, error: "unread" }) }), "list")(["a"]);
  expect(r).toEqual({ ok: false, issues: [{ code: cause === "network" ? "source-unavailable" : "not-found-or-denied", reason: "unread" }] });
});
it("목록에서 빠진 id가 하나라도 있으면 부분 projects가 없다", async () => {
  expect(await sourcePlaces(source, "list")(["a", "missing"])).toEqual({ ok: false, issues: [{ code: "not-found-or-denied", projectId: "missing", reason: "원천 목록에서 유일한 이름/home을 확인하지 못했어요" }] });
});
it("목록 읽기 권한으로 home 읽기 권한을 대신하지 않는다", async () => {
  const s = source(), read = s.read;
  s.read = async (ref, opts) => ref === "home" ? { ok: false, cause: "auth", error: "not found" } : read(ref, opts);
  expect(await sourcePlaces(() => s, "list")(["a"])).toMatchObject({ ok: false, issues: [{ code: "not-found-or-denied", projectId: "a" }] });
});
it.each([null, undefined])("space %s는 성공의 빈 space가 아니다", async (space) => {
  const s = source(); s.stamps = async (ids) => new Map(ids.map((id) => [id, { stamp: null, space }]));
  expect(await sourcePlaces(() => s, "list")(["a"])).toMatchObject({ ok: false, issues: [{ code: "space-unknown" }] });
});
it("목록을 읽는 동안 표가 바뀌면 그 관측을 거절한다", async () => {
  const s = source(); let n = 0; s.stamps = async (ids) => new Map(ids.map((id) => [id, { stamp: String(n++), space: "space" }]));
  expect(await sourcePlaces(() => s, "list")(["a"])).toMatchObject({ ok: false, issues: [{ code: "snapshot-changed" }] });
});
