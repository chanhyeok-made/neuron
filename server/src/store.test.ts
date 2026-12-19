/** 원천 요청 길(door.store, 설계 95cb1896 11-2): 엔진 하나가 조직 항목 위에서 읽고 쓰며, 쓰기는 항목 쓰기 길과 같은 판정·바뀐 기록을 남긴다 @intent principle:code.same-check@1 principle:data.no-loss@2 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { neuronAnswerOf, neuronSend } from "../../src/source/adapters/neuron-wire";
import { storeSource } from "../../src/source/adapters/store-source";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, close: () => Promise<void>, base = "", key = "", stop = () => {}, owner: Awaited<ReturnType<typeof engine.open>>["owner"];
beforeAll(async () => {
  const p = await engine.open();
  owner = p.owner;
  await migrate(p.owner);
  d = door(await p.app());
  await d.createOrg("org-s");
  key = await d.issueKey({ org: "org-s" }, "svc");
  const srv = httpServer(d, async () => ({ ok: false, reason: "bad_signature" }));
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  stop = () => srv.close();
  close = p.close;
});
afterAll(async () => { stop(); await close(); });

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

it("클라이언트 neuron 원천 길: 원천 포트가 HTTP로 서버 엔진에 읽고 쓰며, 까닭이 바뀐 기록에 실리고, 틀린 열쇠는 refused로 다른 길로 가지 않는다", async () => {
  const src = storeSource({ send: neuronSend, at: { where: base, key, conf: { why: "클라이언트 시험" } }, waitMs: 0, name: "neuron 원천" });
  const made = await src.add(DB, { title: "셋째", body: "", values: { id: "rule:s.three", 종류: "규칙", 판: 1 } });
  if (!made.ok) throw new Error(made.error);
  const doc = await src.read(made.id);
  expect(doc).toMatchObject({ ok: true, revision: 1 });
  expect((await src.setText(made.id, { body: "고침", revision: 1 })).ok).toBe(true);
  expect(await d.getItem({ org: "org-s" }, "rule:s.three")).toMatchObject({ ok: true, item: { body: { text: "고침" } } });
  const why = await owner.tx(async (s) => {
    await s.query("set local role none");
    return s.query<{ why: string | null }>("select why from item_changes where org_id = $1 and item_id = $2 order by seq", ["org-s", "rule:s.three"]);
  });
  expect(why.map((r) => r.why)).toEqual(["클라이언트 시험", "클라이언트 시험"]);

  expect(await neuronSend({ where: base, key: "wrong-key", conf: {} }, { op: "all" }, 0)).toMatchObject({ refused: true });
  // 쓸 수 있나는 서버가 쓰기와 같은 판정으로 답한다(서비스 열쇠는 쓸 수 있다), 없는 문서는 못 쓴다
  expect(await src.writable(made.id)).toBe(true);
  expect(await src.writable("zzzzzzzzzzzzzzzzzz")).toBe(false);
  expect(neuronAnswerOf(200, JSON.stringify({ error: "없어요" }))).toEqual({ error: "없어요" });
  expect(neuronAnswerOf(200, "{}").error).toContain("json도 error도");
});

it("나란히 쓰기: 정본이 정한 id를 주면 서버 엔진이 그 id로 만들고, 같은 id를 다시 주면 덮지 않는다", async () => {
  const at = { where: base, key, conf: { why: "나란히 시험" } };
  const id = "0f0e0d0c-0b0a-4909-8807-060504030201";
  const call = { op: "add", ref: DB, row: { title: "넷째", body: "", values: { id: "rule:s.four", 종류: "규칙", 판: 1 } }, id };
  expect(await neuronSend(at, call, 0)).toMatchObject({ json: { id } });
  const src = storeSource({ send: neuronSend, at, waitMs: 0, name: "neuron 원천" });
  expect(await src.read(id)).toMatchObject({ ok: true, title: "넷째" });
  expect((await neuronSend(at, call, 0)).error).toContain("이미 있어요");
});

it("읽기만 허락한 확인표(scope read)는 원천 요청 길로 읽기만 한다: 읽기 할 일은 답하고, 쓰기 할 일은 아무것도 바꾸지 않고 거절한다", async () => {
  const ro = { org: "org-s", readOnly: true as const };
  expect((await d.store(ro, { op: "read", ref: DB, rows: true })).error).toBeUndefined();
  expect((await d.store(ro, { op: "rows", ref: DB })).json).toMatchObject({ rows: expect.arrayContaining([{ id: "u1aaaaaaaaaaaaaaaa", title: "첫째" }]) });
  expect((await d.store(ro, { op: "add", ref: DB, row: { title: "막힘", body: "", values: { id: "rule:s.ro", 종류: "규칙", 판: 1 } } })).error).toContain("읽기만 허락한 확인표예요");
  expect((await d.store(ro, { op: "setText", ref: "u1aaaaaaaaaaaaaaaa", body: "막힘", revision: 1 })).error).toContain("읽기만 허락한 확인표예요");
  expect(await d.getItem({ org: "org-s" }, "rule:s.ro")).toMatchObject({ ok: false });
  // 쓸 수 있나(space 답의 writable)는 쓰기 문과 같은 판정이다: 읽기만 허락한 확인표는 보이지만 못 쓴다
  expect((await d.store(ro, { op: "space", ref: "u1aaaaaaaaaaaaaaaa" })).json).toEqual({ space: DB, writable: false });
  expect(await d.getItem({ org: "org-s" }, "rule:s.one")).toMatchObject({ ok: true, item: { body: { text: "" } } });
});
