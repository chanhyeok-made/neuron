/** 항목 줄 사본: 안 바뀐 줄의 본문은 다시 받지 않고, 바뀐 줄은 늘 지금 것이다 @intent principle:code.only-changed@1 */
import { createHash } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { itemCopy } from "./item-copy";
import { itemHeads } from "./item-heads";
import { migrate } from "./migrate";
import type { Sql } from "./ports";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let app: Sql, close: () => Promise<void>;
/** 본문을 실어 온 줄 수(질의에 body가 있는 것만) */
let bodies = 0;
const spy = (s: Sql): Sql => ({
  ...s,
  query: async <T>(text: string, params?: readonly unknown[]) => { const r = await s.query<T>(text, params); if (/\bbody\b/.test(text) && /^\s*select/i.test(text)) bodies += r.length; return r; },
  tx: (fn) => s.tx((t) => fn(spy(t))),
});
beforeAll(async () => {
  const p = await engine.open();
  close = p.close;
  await migrate(p.owner);
  app = spy(await p.app());
});
afterAll(() => close());

const c = { org: "org-c" }, DB = "d1cccccccccccccccc", ROW = (i: number) => "a".repeat(18) + String(i).padStart(2, "0");
it("큰 데이터베이스를 다시 읽어도 바뀐 줄의 본문만 받고, 쓰기 바로 뒤 읽기는 새 글이다", async () => {
  const d = door(app);
  await d.createOrg(c.org);
  await d.putItem(c, { id: DB, kind: "doc", line: "제보", body: { revision: 1, body: "", fields: [], rowKind: "row" } });
  for (let i = 0; i < 20; i++) await d.putItem(c, { id: ROW(i), kind: "row", line: `줄 ${i}`, body: { doc: DB, body: `글 ${i}`, revision: 1, order: i, values: {} } });
  const read = async () => { bodies = 0; const a = await d.store(c, { op: "read", ref: DB, rows: true }); return (a.json as { rows: { id: string; body: string }[] }).rows; };
  expect(await read()).toHaveLength(20);
  const first = bodies;
  expect(first).toBeGreaterThanOrEqual(20);
  expect(await read()).toHaveLength(20);
  const again = bodies;
  // 머리처럼 하나씩 읽는 줄도 본문이 오지 않는다
  expect(again).toBe(0);
  expect((await d.store(c, { op: "setText", row: ROW(3), body: "새 글" })).json).not.toHaveProperty("error");
  expect((await read()).find((r) => r.id === ROW(3))?.body).toBe("새 글");
  // 바뀐 줄은 쓰는 거래가 이미 읽어 두었다
  expect(bodies).toBe(0);
});

it("되돌려진 쓰기 안에서 읽은 글은, 뒤에 같은 rev를 단 다른 글에 섞이지 않는다", async () => {
  const copy = itemCopy();
  const inOrg = <T>(fn: (s: Sql) => Promise<T>) => app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [c.org]); return fn(s); });
  const get = (s: Sql) => copy.rows(s, c.org, "org_id = $1 and id = $2", [ROW(5)]);
  const write = (s: Sql, line: string) => s.query("update items set line = $1, rev = rev + 1 where org_id = $2 and id = $3", [line, c.org, ROW(5)]);
  await expect(inOrg(async (s) => { await write(s, "버린 글"); expect((await get(s))[0]!.line).toBe("버린 글"); throw new Error("되돌림"); })).rejects.toThrow("되돌림");
  await inOrg((s) => write(s, "남은 글"));
  expect((await inOrg(get))[0]!.line).toBe("남은 글");
});

it("상한을 넘으면 오래 안 쓴 줄을 버리고, 답은 그대로다", async () => {
  const copy = itemCopy(1000);
  const all = () => app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [c.org]); return copy.rows(s, c.org, "org_id = $1 and kind = 'row' order by id", []); });
  expect(await all()).toHaveLength(20);
  expect(copy.chars()).toBeLessThanOrEqual(1000);
  expect(await all()).toHaveLength(20);
});

it("판 목록은 바뀐 묶음만 다시 받고, 고침·되돌림·빠짐 뒤에도 DB의 지금 목록과 같다", async () => {
  const heads = itemHeads();
  let got = 0;
  const count = (s: Sql): Sql => ({ ...s, query: async <T>(text: string, params?: readonly unknown[]) => { const r = await s.query<T>(text, params); if (/^select id, rev/.test(text)) got += r.length; return r; } });
  const inOrg = <T>(fn: (s: Sql) => Promise<T>) => app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [c.org]); return fn(s); });
  const read = (s: Sql) => { got = 0; return heads.read(count(s), c.org, "org_id = $1 and kind = $2", ["row"]); };
  const ids = async () => (await inOrg(read)).map((h) => h.id);
  const all = Array.from({ length: 20 }, (_, i) => ROW(i));
  const remove = (s: Sql, i: number) => s.query("update items set kind = $3 where org_id = $1 and id = $2", [c.org, ROW(i), "gone"]);
  expect(await ids()).toEqual(all);
  expect(got).toBe(20);
  expect(await ids()).toEqual(all);
  expect(got).toBe(0);
  // 되돌려진 빠짐 안에서 읽은 목록은 남지 않는다(앱 역할은 줄을 지우지 못해, 종류를 바꿔 조건에서 뺀다)
  await expect(inOrg(async (s) => { await remove(s, 7); expect(await read(s)).toHaveLength(19); throw new Error("되돌림"); })).rejects.toThrow("되돌림");
  expect(await ids()).toEqual(all);
  await inOrg((s) => s.query("update items set rev = 77 where org_id = $1 and id = $2", [c.org, ROW(8)]));
  expect((await inOrg(read)).find((h) => h.id === ROW(8))?.rev).toBe(77);
  expect(got).toBeGreaterThan(0);
  expect(got).toBeLessThan(20);
  await inOrg((s) => remove(s, 9));
  expect(await ids()).toEqual(all.filter((id) => id !== ROW(9)));
});

it("판 목록은 그대로면 지문도 0줄이고, 빈 답과 그대로를 섞지 않는다", async () => {
  const heads = itemHeads();
  let got = 0;
  const count = (s: Sql): Sql => ({ ...s, query: async <T>(text: string, params?: readonly unknown[]) => { const r = await s.query<T>(text, params); got += r.length; return r; } });
  const inOrg = <T>(fn: (s: Sql) => Promise<T>) => app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [c.org]); return fn(s); });
  const read = async () => { got = 0; return (await inOrg((s) => heads.read(count(s), c.org, "org_id = $1 and kind = $2", ["cue"]))).map((h) => h.id); };
  const kind = (id: string, k: string) => inOrg((s) => s.query("update items set kind = $3, rev = rev + 1 where org_id = $1 and id = $2", [c.org, id, k]));
  expect(await read()).toEqual([]);
  expect(await read()).toEqual([]);
  await kind(ROW(1), "cue");
  await kind(ROW(2), "cue");
  expect(await read()).toEqual([ROW(1), ROW(2)]);
  expect(await read()).toEqual([ROW(1), ROW(2)]);
  expect(got).toBe(0);
  await kind(ROW(1), "row");
  await kind(ROW(2), "row");
  expect(await read()).toEqual([]);
  await kind(ROW(1), "cue");
  expect(await read()).toEqual([ROW(1)]);
  await kind(ROW(1), "row");
});

it("데운 뒤에는 목록·문서·항목 하나·쓰기 앞 읽기가 바뀐 줄의 본문만 받고, 같은 줄을 길마다 따로 받지 않는다", async () => {
  const d = door(app), ask = { op: "read", ref: DB, rows: true };
  const wire = async () => JSON.parse((await d.listItemsJson(c, ["row", "doc"])).text) as { id: string; line: string }[];
  const count = async (fn: () => Promise<unknown>) => { bodies = 0; await fn(); return bodies; };
  const items = (await wire()).length;
  expect(await count(() => d.store(c, ask))).toBe(0);
  expect(await count(() => d.getItem(c, ROW(4)))).toBe(0);
  expect(await count(() => d.docItems(c))).toBe(0);
  const text = await wire();
  expect(text).toEqual(JSON.parse(JSON.stringify(await d.listItems(c, ["doc", "row"]))));
  // 고치는 쓰기도 앞 글은 사본에서 본다. 고친 줄은 다음 읽기가 한 번만 받는다
  expect(await count(() => d.putItem(c, { id: ROW(4), kind: "row", line: "고친 \"줄\"", body: { doc: DB, body: "é\n", revision: 2, order: 4, values: {} } }))).toBe(0);
  expect(await count(async () => { await wire(); await d.store(c, ask); await d.getItem(c, ROW(4)); })).toBe(1);
  const after = await wire();
  expect(after).toHaveLength(items);
  expect(after.find((i) => i.id === ROW(4))?.line).toBe("고친 \"줄\"");
});

it("색인의 글 지문은 글의 md5이고(달랄 때만), 묶음 판의 머리는 몸 없이 온다", async () => {
  const d = door(app), text = "한글 \"글\"\n";
  await d.putItem(c, { id: "file:a", kind: "file", line: "a.md", body: { path: "a.md", text } });
  expect(await d.index(c, "file", true)).toEqual([{ id: "file:a", kind: "file", line: "a.md", rev: 1, source: null, state: null, print: createHash("md5").update(text, "utf8").digest("hex") }]);
  expect((await d.index(c, "file"))[0]).not.toHaveProperty("print");
  expect(await d.publishBundle(c, "b", { pick: { ids: ["file:a"] }, note: "" })).toMatchObject({ ok: true, version: 1 });
  expect(await d.bundleHeads(c, "b", 1)).toEqual({ ok: true, items: [{ id: "file:a", rev: 1 }] });
  expect(await d.bundleHeads(c, "b", 2)).toEqual({ ok: false, blocked: true });
});
