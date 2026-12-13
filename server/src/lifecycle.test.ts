/** 수명 판정(걸음 7): 기본은 재기만, 정책이 닫은 행은 빼고, 수명 항목 모양이 틀리면 막는다 @intent principle:data.fail-loudly@1 principle:data.facts-only@3 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, close: () => Promise<void>;
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  d = door(await p.app());
  await d.createOrg("org-l");
  close = p.close;
});
afterAll(async () => { await close(); });

const c = { org: "org-l" };
const rows = [
  { id: "f-old", title: "오래된 사실", values: { 날짜: "2000-01-01" } },
  { id: "f-retired", title: "닫힌 사실", values: { 날짜: "2000-01-01" } },
  { id: "f-new", title: "새 사실", values: { 날짜: "2999-01-01" } },
];

it("수명 항목이 없으면 기본 90일로 재고 제안은 꺼 두며, 정책이 닫은 행은 후보가 아니다", async () => {
  await d.importMemory(c, "book-l", "소개", rows);
  const r = await d.getItem(c, "f-retired");
  if (!r.ok) throw new Error("행이 없어요");
  await d.putItem(c, { id: "f-retired", kind: "memory", line: "닫힌 사실", body: { ...r.item.body, state: "retired" }, scope: "book-l" });
  const g = await d.memoryLifecycle(c, "book-l");
  expect(g).toMatchObject({ ok: true, ttlDays: 90, propose: false, from: "default", over: false });
  expect(g.ok && g.expired).toEqual([{ id: "f-old", line: "오래된 사실", due: "2000-03-31" }]);
  expect(g.ok && g.queue.map((q) => q.id).sort()).toEqual(["f-new", "f-old"]);
});

it("수명 항목이 있으면 그 값을 쓰고, 모양이 틀리면 짐작하지 않고 까닭과 함께 막는다", async () => {
  await d.putItem(c, { id: "lifecycle:memory", kind: "lifecycle", line: "메모리 수명", body: { ttlDays: 10, propose: true } });
  expect(await d.memoryLifecycle(c, "book-l")).toMatchObject({ ok: true, ttlDays: 10, propose: true, from: "item", expired: [{ id: "f-old", due: "2000-01-11" }] });
  await d.putItem(c, { id: "lifecycle:memory", kind: "lifecycle", line: "메모리 수명", body: { ttlDays: 10 } });
  expect(await d.memoryLifecycle(c, "book-l")).toEqual({ ok: false, blocked: true, reason: "수명 항목 lifecycle:memory: propose는 true·false로 꼭 적어요(기본값 없음)" });
});
