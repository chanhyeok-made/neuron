/** 원천 요청 길(door.store, 설계 95cb1896 11-2): 엔진 하나가 조직 항목 위에서 읽고 쓰며, 쓰기는 항목 쓰기 길과 같은 판정·바뀐 기록을 남긴다 @intent principle:code.same-check@1 principle:data.no-loss@2 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { neuronAnswerOf, neuronSend } from "../../src/source/adapters/neuron-wire";
import { storeSource } from "../../src/source/adapters/store-source";
import { ENGINES } from "../scenarios/engines";
import { door, type OwnerRefused, type QueryMeter, queryWhat } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";
import type { Written } from "./watch";

const engine = ENGINES.find((e) => e.name === "pglite")!;
const refusedLog: OwnerRefused[] = [], writtenLog: Written[] = [];
let d: ReturnType<typeof door>, close: () => Promise<void>, base = "", key = "", stop = () => {}, owner: Awaited<ReturnType<typeof engine.open>>["owner"];
beforeAll(async () => {
  const p = await engine.open();
  owner = p.owner;
  await migrate(p.owner);
  d = door(await p.app(), { onOwnerRefused: (r) => refusedLog.push(r), onWritten: (w) => writtenLog.push(w) });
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

  writtenLog.length = 0;
  expect((await d.store(c, { op: "append", row: rowId, text: "덧" })).error).toBeUndefined();
  // 느림 줄이 저장 단계를 DB와 앱 계산으로 가르게, 넘긴 질의 재기에 이 부름의 질의 수를 센다
  const meter: QueryMeter = { n: 0, ms: 0 };
  const read = await d.store(c, { op: "read", ref: DB, rows: true }, undefined, meter);
  // 행 쓰기는 그 데이터베이스 id로 한 번 알리고, 읽기는 쓰기 깨움을 부르지 않는다
  expect(writtenLog).toEqual([{ org: "org-s", docs: ["rule:s.two", DB] }]);
  expect(meter.n).toBeGreaterThan(0);
  expect(meter.top?.what).toBeTruthy();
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

it("프로젝트 단위 쓰기: 에이전트 확인표는 남의 주인 자리에 못 쓰고(열어 둔 문은 새 행만), 제 자리와 주인 없는 공용은 쓰며, 쓸 수 있나도 같은 판정이고 쓴 번호가 남는다", async () => {
  const org = "org-s", svc = { org };
  const N1 = "1111111111111111", N2 = "2222222222222222";
  const own = { org, who: "p1", number: N1, kind: "agent" as const }, other = { org, who: "p2", number: N2, kind: "agent" as const };
  const P = "p1aaaaaaaaaaaaaaaa", F = "f1aaaaaaaaaaaaaaaa", R = "r1aaaaaaaaaaaaaaaa", COMMON = "c0aaaaaaaaaaaaaaaa";
  await d.putItem(svc, { id: P, kind: "doc", line: "프로젝트 p1", body: { revision: 1, body: "", parent: null, owner: N1 } });
  await d.putItem(svc, { id: F, kind: "doc", line: "제보", body: { revision: 1, body: "", parent: P, fields: [field("메모")], rowKind: "row", open: "add" } });
  await d.putItem(svc, { id: R, kind: "row", line: "있던 제보", body: { doc: F, revision: 1, order: 0, values: {}, text: "" } });
  await d.putItem(svc, { id: COMMON, kind: "doc", line: "공용", body: { revision: 1, body: "", parent: null } });

  // 남: 열어 둔 문(제보 DB)에 새 행은 되고, 있던 행·프로젝트 문서·그 아래 새 문서는 막힌다
  expect((await d.store(other, { op: "add", ref: F, row: { title: "남의 제보", body: "", values: { 메모: "a" } } })).error).toBeUndefined();
  expect((await d.store(other, { op: "set", row: R, values: { 메모: "고침" } })).error).toContain(`주인 ${N1}에게 부탁하거나 제안으로 내요`);
  expect((await d.store(other, { op: "setText", row: P, body: "고침", revision: 1 })).error).toContain(`주인 ${N1}`);
  expect((await d.store(other, { op: "addDoc", parent: P, title: "끼어듦", body: "" })).error).toContain(`주인 ${N1}`);
  expect(await d.putItem(other, { id: "x1aaaaaaaaaaaaaaaa", kind: "doc", line: "옮김", body: { parent: P } }).catch((e: Error) => e.message)).toContain(`주인 ${N1}`);
  // 주인 표시는 에이전트가 바꾸지 못한다(주인 없는 공용 자리를 제 것으로 만들지 못하게)
  expect(await d.putItem(other, { id: COMMON, kind: "doc", line: "공용", body: { revision: 1, body: "", parent: null, owner: N2 } }).catch((e: Error) => e.message)).toContain("주인 표시");
  // 막은 쓰기는 하나씩 알린다(하루 거절을 세려고): 다섯 번 막았다
  expect(refusedLog.map((r) => [r.number, r.item])).toEqual([[N2, R], [N2, P], [N2, expect.any(String)], [N2, "x1aaaaaaaaaaaaaaaa"], [N2, COMMON]]);
  // 쓸 수 있나(space 답의 writable)도 같은 판정이다. 묻기는 거절로 세지 않는다
  expect((await d.store(other, { op: "space", ref: R })).json).toEqual({ space: P, writable: false });
  expect((await d.store(own, { op: "space", ref: R })).json).toEqual({ space: P, writable: true });
  expect(refusedLog).toHaveLength(5);
  // 몰려 오는 할 일이라 질의 수를 못 박는다: 줄마다 판 한 번(셋: 행·데이터베이스·프로젝트), 관계 줄과 같은 줄 다시 읽기는 없다(2026-12-29, 앞은 같은 줄을 거듭 물었다)
  const asked: QueryMeter = { n: 0, ms: 0 };
  await d.store(own, { op: "space", ref: R }, undefined, asked);
  expect(asked.n).toBe(3);

  // 제 자리와 주인 없는 공용은 쓴다
  expect((await d.store(own, { op: "set", row: R, values: { 메모: "주인이 고침" } })).error).toBeUndefined();
  expect((await d.store(own, { op: "addDoc", parent: P, title: "제 문서", body: "" })).error).toBeUndefined();
  expect((await d.store(other, { op: "setText", row: COMMON, body: "공용 고침", revision: 1 })).error).toBeUndefined();

  // 메모리 길(사실 더하기)도 같은 판정이다: 남의 프로젝트 책에는 더하지 못한다
  const BOOK = "b1aaaaaaaaaaaaaaaa";
  await d.putItem(svc, { id: BOOK, kind: "memory-book", line: "메모리", body: { intro: "", parent: P }, scope: BOOK });
  expect(await d.addFact(other, BOOK, "남의 사실")).toMatchObject({ ok: false, reason: expect.stringContaining(`주인 ${N1}`) });
  expect(await d.addFact(own, BOOK, "제 사실")).toMatchObject({ ok: true });
  expect(refusedLog.at(-1)).toEqual({ org, number: N2, item: BOOK, reason: expect.stringContaining(`주인 ${N1}`) });

  // 쓴 이: 확인표로 쓴 바꿈에 그 번호가 남는다
  const by = await owner.tx(async (s) => {
    await s.query("set local role none");
    return s.query<{ by_number: string | null }>("select by_number from item_changes where org_id = $1 and item_id = $2 order by seq desc limit 1", [org, R]);
  });
  expect(by[0]?.by_number).toBe(N1);
});

it("행마다 주인을 적는 표(rowOwner): 칸에 적힌 번호는 자기 행만 고치고, 남의 행·새 행·표 자신·제 번호로 바꿔 갖기는 막힌다", async () => {
  const org = "org-s", svc = { org };
  const N1 = "1111111111111111", N2 = "2222222222222222";
  const other = { org, who: "p2", number: N2, kind: "agent" as const };
  const T = "t2aaaaaaaaaaaaaaaa", PLAIN = "t3aaaaaaaaaaaaaaaa", MINE = "m2aaaaaaaaaaaaaaaa", THEIRS = "h2aaaaaaaaaaaaaaaa", UNMARKED = "n2aaaaaaaaaaaaaaaa";
  const table = { revision: 1, body: "", parent: null, owner: N1, fields: [field("담당"), field("메모")], rowKind: "row" };
  await d.putItem(svc, { id: T, kind: "doc", line: "표", body: { ...table, rowOwner: "담당" } });
  await d.putItem(svc, { id: PLAIN, kind: "doc", line: "표시 없는 표", body: table });
  const row = (doc: string, who: string) => ({ doc, revision: 1, order: 0, values: { 담당: who }, text: "" });
  await d.putItem(svc, { id: MINE, kind: "row", line: "내 줄", body: row(T, N2) });
  await d.putItem(svc, { id: THEIRS, kind: "row", line: "남의 줄", body: row(T, "3333333333333333") });
  await d.putItem(svc, { id: UNMARKED, kind: "row", line: "표시 없는 표의 줄", body: row(PLAIN, N2) });

  expect((await d.store(other, { op: "space", ref: MINE })).json).toMatchObject({ writable: true });
  expect((await d.store(other, { op: "set", row: MINE, values: { 메모: "주인이 고침" } })).error).toBeUndefined();
  expect(await d.getItem(svc, MINE)).toMatchObject({ ok: true, item: { body: { values: { 담당: N2, 메모: "주인이 고침" } } } });

  const refused = `주인 ${N1}에게 부탁하거나 제안으로 내요`;
  expect((await d.store(other, { op: "space", ref: THEIRS })).json).toMatchObject({ writable: false });
  expect((await d.store(other, { op: "set", row: THEIRS, values: { 담당: N2 } })).error).toContain(refused);
  expect((await d.store(other, { op: "set", row: UNMARKED, values: { 메모: "a" } })).error).toContain(refused);
  expect((await d.store(other, { op: "add", ref: T, row: { title: "새 줄", body: "", values: { 담당: N2 } } })).error).toContain(refused);
  expect((await d.store(other, { op: "setText", row: T, body: "고침", revision: 1 })).error).toContain(refused);
  expect(await d.putItem(other, { id: MINE, kind: "row", line: "내 줄", body: row(PLAIN, N2) }).catch((e: Error) => e.message)).toContain(refused);
});

it("문 열쇠는 원천 요청 길에서 그 문서와 바로 아래 행만 읽고, 그 아래에 새 행만 더한다", async () => {
  const org = "org-s", c = { org }, FB = "fbaaaaaaaaaaaaaaaa", OTHER = "obaaaaaaaaaaaaaaaa";
  await d.putItem(c, { id: FB, kind: "doc", line: "제보", body: { revision: 1, body: "", fields: [field("종류")] } });
  await d.putItem(c, { id: OTHER, kind: "doc", line: "남의 것", body: { revision: 1, body: "", fields: [field("종류")] } });
  const { createHash } = await import("node:crypto");
  const raw = "door-test-raw-value-1234567890abcdef";
  const hash = createHash("sha256").update(raw).digest("hex");
  // 서비스 열쇠만 등록하고, 값은 받지 않고 해시만 받는다
  expect((await d.doorKey({ org, who: "npc" }, "hub-fb", FB, hash)).ok).toBe(false);
  expect((await d.doorKey(c, "hub-fb", "nodocaaaaaaaaaaaaa", hash)).ok).toBe(false);
  const reg = await fetch(`${base}/v1/keys`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ id: "hub-fb", door: FB, keyHash: hash }) });
  expect(reg.status).toBe(201);
  const call = async (body: unknown) => (await (await fetch(`${base}/v1/store`, { method: "POST", headers: { authorization: `Bearer ${raw}`, "content-type": "application/json" }, body: JSON.stringify({ call: body }) })).json()) as { json?: unknown; error?: string };

  const id = "fbr1aaaaaaaaaaaaaa";
  const added = await call({ op: "add", ref: FB, id, row: { title: "제보 하나", values: { 종류: "bug" } } });
  expect(added.error).toBeUndefined();
  expect((await call({ op: "doc", ref: FB })).error).toBeUndefined();
  expect(((await call({ op: "doc", ref: id })).json as { id?: string } | null)?.id).toBe(id);
  // 같은 id로 다시 더하기·다른 문서에 더하기·다른 문서 읽기·고치기는 막힌다
  expect((await call({ op: "add", ref: FB, id, row: { title: "덮기", values: {} } })).error).toBeDefined();
  expect((await call({ op: "add", ref: OTHER, row: { title: "x", values: {} } })).error).toBeDefined();
  expect((await call({ op: "doc", ref: OTHER })).error).toBeDefined();
  expect((await call({ op: "append", row: id, text: "덧" })).error).toBeDefined();
  expect((await d.getItem(c, OTHER))).toMatchObject({ ok: true, item: { line: "남의 것" } });
  // 다른 길은 부르지 못한다
  expect((await fetch(`${base}/v1/items`, { headers: { authorization: `Bearer ${raw}` } })).status).toBe(403);

  // 끊기도 서비스 열쇠만: 끊으면 그 값은 곧바로 막히고, 두 번 끊지 않는다
  expect((await d.revokeKey({ org, who: "npc" }, "hub-fb")).ok).toBe(false);
  expect((await d.revokeKey({ org, door: FB }, "hub-fb")).ok).toBe(false);
  const read = () => fetch(`${base}/v1/store`, { method: "POST", headers: { authorization: `Bearer ${raw}`, "content-type": "application/json" }, body: JSON.stringify({ call: { op: "doc", ref: FB } }) });
  expect((await read()).status).toBe(200);
  const cut = () => fetch(`${base}/v1/keys/hub-fb`, { method: "DELETE", headers: { authorization: `Bearer ${key}` } });
  const first = await cut();
  expect(first.status).toBe(200);
  expect(await first.json()).toMatchObject({ ok: true, key: { id: "hub-fb", door: FB, revokedAt: expect.any(String) } });
  expect((await read()).status).toBe(401);
  expect((await cut()).status).toBe(409);
});

it("새 행을 받지 않는 문서(open closed)는 더하기와 옮겨 오기를 누구에게나 막고, 읽기와 있던 행 고치기는 그대로다", async () => {
  const org = "org-s", c = { org }, BOX = "cbaaaaaaaaaaaaaaaa", R = "cbr1aaaaaaaaaaaaaa", ELSE = "ceaaaaaaaaaaaaaaaa", door = { org, door: BOX };
  const body = { revision: 1, body: "", fields: [field("종류")] };
  for (const id of [BOX, ELSE]) await d.putItem(c, { id, kind: "doc", line: "함", body: { ...body, rowKind: "row" } });
  expect((await d.store(door, { op: "add", ref: BOX, id: R, row: { title: "앞", values: { 종류: "bug" } } })).error).toBeUndefined();
  expect((await d.store(c, { op: "add", ref: ELSE, id: "cer1aaaaaaaaaaaaaa", row: { title: "딴 곳", values: {} } })).error).toBeUndefined();
  await d.putItem(c, { id: BOX, kind: "doc", line: "함", body: { ...body, rowKind: "row", open: "closed" } });

  for (const who of [door, c]) expect((await d.store(who, { op: "add", ref: BOX, row: { title: "뒤", values: {} } })).error).toContain("새 행을 받지 않아요");
  const other = await d.getItem(c, "cer1aaaaaaaaaaaaaa");
  if (!other.ok) throw new Error("행이 없어요");
  const { scope: _none, ...moved } = other.item;
  await expect(d.putItem(c, { ...moved, body: { ...moved.body, doc: BOX } })).rejects.toThrow("새 행을 받지 않아요");
  expect((await d.store(c, { op: "set", row: R, values: { 종류: "wish" } })).error).toBeUndefined();
  expect((await d.store(door, { op: "read", ref: BOX })).json).toMatchObject({ children: [R], rows: [{ id: R, title: "앞", values: { 종류: "wish" } }] });
});

it("가장 느린 질의의 이름표는 조직 조건 뒤 찾는 조건 40자예요(값 없이 자리표만)", () => {
  expect(queryWhat("select id from items where org_id = $1 and body->'row'->>'id' = $2 and kind = any($3::text[])")).toBe("body->'row'->>'id' = $2 and kind = any($");
  expect(queryWhat("select set_config('neuron.org', $1, true)")).toBe("select set_config('neuron.org', $1, true");
});
