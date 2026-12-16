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

/** 번호 책(대화마다 나눈 기억): 한 번호의 책끼리, 다른 번호의 책과 섞이지 않는다 @intent principle:code.server-judges@1 principle:data.no-loss@2 */
it("범위 열쇠와 번호 확인표는 제 책만 읽고 쓰고, 번호 책은 첫 사실에 생기며 대체는 지우지 않는다", async () => {
  const org = "org-a", n = "1436578f8e609129", other = "92edc15be0a56b01", ca = "aaaaaaaaaaaaaaaaaaaa", cb = "bbbbbbbbbbbbbbbbbbbb";
  const mine = `number:${n}.${ca}`, mine2 = `number:${n}.${cb}`, theirs = `number:${other}.${ca}`;
  const npc = { org, who: "npc", number: n, conv: ca };
  // 아직 쓰지 않은 번호 책은 빈 책
  expect(await d.memorySection(npc, mine)).toMatchObject({ ok: true, count: 0, text: "" });
  const a = await d.addFact(npc, mine, "이름은 미나");
  if (!a.ok) throw new Error(a.reason);
  expect(await d.addFact({ ...npc, conv: cb }, mine2, "다른 사람: 이름은 준")).toMatchObject({ ok: true });
  const b = await d.addFact(npc, mine, "좋아하는 것: 해파리", undefined);
  if (!b.ok) throw new Error(b.reason);
  const r = await d.addFact(npc, mine, "좋아하는 것: 문어", b.id);
  expect(r.ok).toBe(true);
  const got = await d.memorySection(npc, mine);
  expect(got.ok && got.text).toContain("이름은 미나");
  expect(got.ok && got.text).toContain("문어");
  expect(got.ok && got.text).not.toContain("해파리");
  expect(got.ok && got.text).not.toContain("준");
  // 대체한 사실은 행으로 남는다
  const old = await d.getItem({ org }, b.id);
  expect(old.ok && old.item.body).toMatchObject({ values: { 상태: "대체됨" } });
  expect(await d.addFact(npc, mine, "또", b.id)).toMatchObject({ ok: false });
  // 같은 번호라도 번호 단위 표(conv 없음)나 다른 대화의 표로는 닿지 않는다
  expect(await d.memorySection({ org, who: "npc", number: n }, mine)).toMatchObject({ ok: false, reason: expect.stringContaining("conv") });
  expect(await d.addFact({ org, who: "npc", number: n }, mine, "몰래")).toMatchObject({ ok: false });
  expect(await d.memorySection({ ...npc, conv: cb }, mine)).toMatchObject({ ok: false });
  await expect(d.importMemory({ ...npc, conv: cb }, mine, "", [])).rejects.toThrow("conv");
  // 다른 번호의 책, 모양이 틀린 번호 책은 막힌다
  expect(await d.memorySection(npc, theirs)).toMatchObject({ ok: false });
  expect(await d.addFact(npc, theirs, "몰래")).toMatchObject({ ok: false });
  expect(await d.memorySection(npc, `number:${n}`)).toMatchObject({ ok: false });
  expect(await d.memorySection(npc, `number:${n}.npc-mina`)).toMatchObject({ ok: false });
  await expect(d.importMemory(npc, theirs, "", [])).rejects.toThrow("그 번호만");
  // 확인표 없는 구성원 열쇠도 번호 책에는 못 닿고, 서비스 열쇠는 닿는다
  expect(await d.memorySection({ org, who: "someone" }, mine)).toMatchObject({ ok: false });
  expect(await d.memorySection({ org }, mine)).toMatchObject({ ok: true, count: 3 });
  // 범위 열쇠는 제 범위의 책만
  expect(await d.memorySection({ org, scope: "book-1" }, "book-1")).toMatchObject({ ok: true });
  expect(await d.memorySection({ org, scope: "book-1" }, "book-2")).toMatchObject({ ok: false });
  expect(await d.memoryLifecycle({ org, scope: "book-1" }, "book-2")).toMatchObject({ ok: false });
});
