/** 항목 줄 사본: 안 바뀐 줄의 본문은 다시 받지 않고, 바뀐 줄은 늘 지금 것이다 @intent principle:code.only-changed@1 */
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
  // 머리 한 줄처럼 하나씩 읽는 것만 남는다: 줄 20개의 본문은 오지 않는다
  expect(again).toBeLessThan(5);
  expect((await d.store(c, { op: "setText", row: ROW(3), body: "새 글" })).json).not.toHaveProperty("error");
  expect((await read()).find((r) => r.id === ROW(3))?.body).toBe("새 글");
  expect(bodies).toBe(again + 1);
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
