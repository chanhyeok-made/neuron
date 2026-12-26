/** 문서 몇 개분만 주는 길(GET /v1/docs): 되읽은 문서가 원천 모양 그대로고, 딴 문서 것은 싣지 않는다 @intent principle:meta.lean-context@1 principle:code.one-implementation@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { neuronGet, neuronSource } from "../../src/setup/adapters/neuron-source";
import { type DbDoc, docHead, intentItemsOf, memoryHead } from "../../src/setup/domain/neuron-rows";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
const c = { org: "org-d" };
let close: () => Promise<void>, stop = () => {}, base = "", key = "";
const field = (name: string, type: "text" | "select" | "number" | "relation" = "text") => ({ name, type, required: false, unique: false, noDecrease: false });
const one = { id: "rule:d.one", 종류: "규칙", 판: 1 };
// 의도 문서 둘: ruleB의 행이 ruleA의 행에 기댄다(가리킨 행은 딴 문서 것)
const ruleA: DbDoc = { id: "doc-a", title: "가", revision: 1, body: "", parent: "home", row: { 종류: "규칙" }, fields: [field("id"), field("종류", "select"), field("판", "number")],
  rows: [{ id: "row-a1", title: "첫째", body: "가리킨 쪽의 긴 글", revision: 1, values: one }] };
const ruleB: DbDoc = { id: "doc-b", title: "나", revision: 3, body: "머리말", parent: "home", row: { 종류: "규칙" }, fields: [field("id"), field("종류", "select"), field("판", "number"), field("기대는 규칙", "relation")],
  rows: [{ id: "row-b1", title: "둘째", body: "글", revision: 2, values: { id: "rule:d.two", 종류: "규칙", 판: 2, "기대는 규칙": [{ id: "row-a1", title: "첫째", values: one }] } }] };
// 메모리 행의 판은 원천에서 왔을 때만 있고, 바로 들인 행은 0이다
const mem: DbDoc = { id: "mem", title: "메모리", revision: 9, body: "소개", parent: "home", row: { 종류: "메모리" }, fields: [field("묶는 것", "relation")],
  rows: [{ id: "m2", title: "묶음", body: "", revision: 0, values: { "묶는 것": [{ id: "m1", title: "사실", values: {} }] } }, { id: "m1", title: "사실", body: "", revision: 0, values: {} }] };
const home: DbDoc = { id: "home", title: ".dna", revision: 1, body: "", parent: null, fields: [field("종류", "select")],
  rows: [{ id: "doc-a", title: "가", body: "", revision: 1, values: { 종류: "규칙" } }, { id: "doc-b", title: "나", body: "머리말", revision: 3, values: { 종류: "규칙" } }, { id: "mem", title: "메모리", body: "소개", revision: 9, values: { 종류: "메모리" } }] };

beforeAll(async () => {
  const p = await engine.open();
  close = p.close;
  await migrate(p.owner);
  const d = door(await p.app());
  await d.createOrg(c.org);
  key = await d.issueKey(c, "svc");
  const srv = httpServer(d, async () => ({ ok: false, reason: "bad_signature" }));
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  stop = () => srv.close();
  await d.importMemory(c, "mem", "소개", [{ id: "m2", title: "묶음", body: "", values: { "묶는 것": ["m1"] } }, { id: "m1", title: "사실", body: "", values: {} }] as never);
  const book = await d.getItem(c, "mem");
  if (!book.ok) throw new Error("메모리 책이 없어요");
  for (const it of [docHead(home, "doc"), docHead(ruleA, "intent", 0), docHead(ruleB, "intent", 1), memoryHead(mem, book.item as never, 2)]) await d.putItem(c, it as never);
  for (const doc of [ruleA, ruleB]) {
    const { items, links } = intentItemsOf(doc, new Map());
    for (const it of items) { await d.putItem(c, it as never); await d.putLinks(c, it.id, links.get(it.id) ?? []); }
  }
}, 60_000);
afterAll(async () => { stop(); await close(); });
const raw = (path: string, enc = "identity") => fetch(`${base}${path}`, { headers: { authorization: `Bearer ${key}`, "accept-encoding": enc } });

it("의도·메모리·아래 문서 머리 행을 원천이 준 모양 그대로 되읽고, 모르는 문서는 문서 없음이다", async () => {
  const s = neuronSource(neuronGet(base, async () => key));
  const [b, m, h, none, only] = await Promise.all([s.read("doc-b"), s.read("mem"), s.read("home"), s.read("모르는 문서"), s.read("doc-a", { rows: false })]);
  const { id: _b, ...wantB } = ruleB, { id: _m, ...wantM } = mem, { id: _h, ...wantH } = home, { id: _a, ...wantA } = ruleA;
  expect(b).toEqual({ ok: true, ...wantB });
  expect(m).toEqual({ ok: true, ...wantM });
  expect(h).toEqual({ ok: true, ...wantH });
  expect(none).toEqual({ ok: false, error: "neuron에 모르는 문서 문서가 없어요(들이지 않은 문서)" });
  expect(only).toEqual({ ok: true, ...wantA, rows: [] });
});

it("물은 문서 것만 싣고, 가리켜지기만 한 항목의 글은 뺀다. head는 머리만", async () => {
  const got = (await (await raw("/v1/docs?ref=doc-b")).json()) as { items: { id: string; body: { text?: string } }[]; links: unknown[] };
  expect(got.items.map((i) => i.id).sort()).toEqual(["doc-b", "rule:d.one", "rule:d.two"]);
  expect(got.items.find((i) => i.id === "rule:d.one")!.body).not.toHaveProperty("text");
  expect(got.links).toEqual([{ from: "rule:d.two", name: "기대는 규칙", to: "rule:d.one", rev: null }]);
  const head = (await (await raw("/v1/docs?head=doc-b")).json()) as typeof got;
  expect([head.items.map((i) => i.id), head.links]).toEqual([["doc-b"], []]);
  expect((await raw(`/v1/docs?${Array.from({ length: 51 }, (_, i) => `ref=x${i}`).join("&")}`)).status).toBe(400);
});

it("긴 JSON 답은 gzip을 받는 쪽에만 gzip으로 주고, 풀면 같은 몸이다", async () => {
  const path = "/v1/docs?ref=doc-a&ref=doc-b&ref=mem&ref=home";
  const gz = await raw(path, "gzip"), plain = await raw(path), small = await raw("/v1/docs?ref=x", "gzip");
  expect([gz, plain, small].map((r) => r.headers.get("content-encoding"))).toEqual(["gzip", null, null]);
  expect(await gz.json()).toEqual(await plain.json());
});
