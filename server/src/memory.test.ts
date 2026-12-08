/** 메모리 들이기는 제 칸만 바꾼다: 다른 들이기가 책·행에 더한 칸(문서 머리의 제목·판, 행 글·판)을 다시 들여도 지우지 않는다 @intent principle:data.no-loss@2 */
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
  await d.createOrg("org-a");
  close = p.close;
});
afterAll(async () => { await close(); });

it("다시 들여도 책의 제목·더한 칸과 행의 더한 칸은 그대로, 제 칸(소개·값·차례)은 새 값", async () => {
  const c = { org: "org-a" };
  await d.importMemory(c, "book-1", "소개", [{ id: "m-1", title: "사실 하나", values: { 상태: "쓰는 중" } }]);
  await d.putItem(c, { id: "book-1", kind: "memory-book", line: "메모리", body: { intro: "소개", revision: 3 }, scope: "book-1" });
  const row = await d.getItem(c, "m-1");
  if (!row.ok) throw new Error("행이 없어요");
  await d.putItem(c, { id: "m-1", kind: "memory", line: "사실 하나", body: { ...row.item.body, revision: 2 }, scope: "book-1" });
  await d.importMemory(c, "book-1", "새 소개", [{ id: "m-1", title: "사실 하나", values: { 상태: "대체됨" } }]);
  const book = await d.getItem(c, "book-1"), m = await d.getItem(c, "m-1");
  expect(book.ok && book.item).toMatchObject({ line: "메모리", body: { intro: "새 소개", revision: 3 } });
  expect(m.ok && m.item).toMatchObject({ body: { values: { 상태: "대체됨" }, order: 0, revision: 2 } });
});

it("범위를 말하지 않는 쓰기는 있던 범위를 두고, 범위가 빈 같은 id는 메모리 들이기가 책 범위로 거둔다", async () => {
  const c = { org: "org-a" };
  await d.importMemory(c, "book-2", "소개", [{ id: "m-2", title: "둘", values: {} }]);
  await d.putItem(c, { id: "m-2", kind: "memory", line: "둘", body: { values: {} } });
  const kept = await d.getItem(c, "m-2");
  expect(kept.ok && kept.item.scope).toBe("book-2");
  await d.putItem(c, { id: "m-3", kind: "memory", line: "셋", body: { values: {} } });
  await d.importMemory(c, "book-2", "소개", [{ id: "m-2", title: "둘", values: {} }, { id: "m-3", title: "셋", values: {} }]);
  const adopted = await d.getItem(c, "m-3");
  expect(adopted.ok && adopted.item.scope).toBe("book-2");
  await d.putItem(c, { id: "m-4", kind: "memory", line: "넷", body: {}, scope: "book-x" });
  await expect(d.importMemory(c, "book-2", "소개", [{ id: "m-4", title: "넷", values: {} }])).rejects.toThrow("다른 범위");
});
