/** 원천 요청 길(door.store, 설계 95cb1896 11-2): 엔진 하나가 조직 항목 위에서 읽고 쓰며, 쓰기는 항목 쓰기 길과 같은 판정·바뀐 기록을 남긴다 @intent principle:code.same-check@1 principle:data.no-loss@2 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, close: () => Promise<void>, owner: Awaited<ReturnType<typeof engine.open>>["owner"];
beforeAll(async () => {
  const p = await engine.open();
  owner = p.owner;
  await migrate(p.owner);
  d = door(await p.app());
  await d.createOrg("org-s");
  close = p.close;
});
afterAll(async () => { await close(); });

const field = (name: string, type = "text", options?: string[]) => ({ name, type, required: false, unique: false, noDecrease: false, ...(options ? { options } : {}) });
const DB = "d6aaaaaaaaaaaaaaaa";

it("의도 데이터베이스에 행을 더하고 고치면 의도 항목·관계 줄로 남고, 바뀐 기록에 까닭이 실리며, 엔진으로 되읽힌다", async () => {
  const c = { org: "org-s" };
  await d.putItem(c, { id: DB, kind: "doc", line: "원칙", body: { revision: 1, body: "", fields: [field("id"), field("종류", "select", ["규칙"]), field("판", "number"), field("기대는 규칙", "relation")], rowKind: "intent" } });
  await d.putItem(c, { id: "rule:s.one", kind: "rule", line: "첫째", body: { version: 1, text: "", row: { doc: DB, id: "u1aaaaaaaaaaaaaaaa", revision: 1, order: 0, values: {} } } });

  const added = await d.store(c, { op: "add", ref: DB, row: { title: "둘째", body: "글", values: { id: "rule:s.two", 종류: "규칙", 판: 1, "기대는 규칙": ["u1aaaaaaaaaaaaaaaa"] } } }, "시험 더하기");
  expect(added.error).toBeUndefined();
  const rowId = (added.json as { id: string }).id;
  const two = await d.getItem(c, "rule:s.two");
  expect(two).toMatchObject({ ok: true, item: { kind: "rule", line: "둘째", body: { version: 1, text: "글", row: { id: rowId, doc: DB, order: 1 } } } });
  expect(await d.links(c, "rule:s.two")).toEqual([{ from: "rule:s.two", name: "기대는 규칙", to: "rule:s.one", rev: null }]);

  expect((await d.store(c, { op: "append", row: rowId, text: "덧" })).error).toBeUndefined();
  const read = await d.store(c, { op: "read", ref: DB, rows: true });
  const rows = (read.json as { rows: { id: string; title: string; body: string; revision: number }[] }).rows;
  expect(rows.map((r) => [r.id, r.title, r.body, r.revision])).toEqual([["u1aaaaaaaaaaaaaaaa", "첫째", "", 1], [rowId, "둘째", "글\n\n덧", 2]]);

  const why = await owner.tx(async (s) => {
    await s.query("set local role none");
    return s.query<{ why: string | null }>("select why from item_changes where org_id = $1 and item_id = $2 order by seq", ["org-s", "rule:s.two"]);
  });
  expect(why.map((r) => r.why)).toEqual(["시험 더하기", "시험 더하기", "source store"]);
});

it("판정은 항목 쓰기 길과 같다: 볼 수 없는 번호 책의 항목은 읽지도 쓰지도 못하고, 모르는 것은 까닭으로 답한다", async () => {
  const org = "org-s", n = "1436578f8e609129", conv = "cccccccccccccccccccc";
  await d.putMember({ org }, "npc", "agent", [{ scope: "", role: "owner" }]);
  const book = `number:${n}.${conv}`;
  const f = await d.addFact({ org, who: "npc", number: n, conv }, book, "이름은 미나");
  if (!f.ok) throw new Error(f.reason);
  const other = { org, who: "npc", number: n, conv: "dddddddddddddddddddd" };
  expect((await d.store(other, { op: "all" })).json).toEqual({ ids: expect.not.arrayContaining([book]) });
  expect((await d.store({ org }, { op: "doc", ref: "zzzzzzzzzzzzzzzzzz" })).error).toContain("없어요");
  expect((await d.store({ org }, { op: "add", ref: DB, row: { title: "x", values: { id: "rule:s.x", 종류: "모름", 판: 1 } } })).error).toContain("선택지");
});
