/** 사람이 웹에서 원천 의도를 바로 고치기: 누가 되나·바뀐 기록·되돌림 @intent principle:code.same-check@1 principle:data.no-loss@2 principle:code.server-judges@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { CHANGE_SCHEMA } from "../../src/intent/changes";
import { GLOBAL_APPROVERS, META_DOC } from "../../src/setup/modules/intent";
import { seedLog } from "../../src/setup/use-cases/intent-change";
import { storeSource } from "../../src/source/adapters/store-source";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { httpServer } from "./http";
import { changelogOf, editRefusal, intentEditIn } from "./intent-edit";
import { migrate } from "./migrate";

const RULES = "a1aaaaaaaaaaaaaaaa", LOG = "a2aaaaaaaaaaaaaaaa", LONE = "a3aaaaaaaaaaaaaaaa", GLOG = "a4aaaaaaaaaaaaaaaa";
const org = "org-w", svc = { org }, me = { org, who: "minji" };
let d: ReturnType<typeof door>, close: () => Promise<void>, stop = () => {}, base = "", key = "", owner: Awaited<ReturnType<(typeof ENGINES)[number]["open"]>>["owner"];
const field = (name: string, type = "text", options?: readonly string[]) => ({ name, type, required: false, unique: false, noDecrease: false, ...(options ? { options } : {}) });
const FIELDS = [field("id"), field("종류", "select", ["규칙", "원칙"]), field("판", "number"), field("한 줄"), field("상태", "select", ["쓰는 중", "안 씀", "초안"])];
const intent = (id: string, kind: string, doc: string, row: string) => ({ id, kind, line: "첫 제목", body: { version: 1, text: "첫 글", row: { doc, id: row, revision: 1, order: 0, values: {} } } });
const call = async (method: string, id: string, body?: unknown) => {
  const r = await fetch(`${base}/v1/intents/${encodeURIComponent(id)}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, body: (await r.json()) as Record<string, any> };
};
const revOf = async (id: string) => { const r = await d.getItem(svc, id); if (!r.ok) throw new Error("없음"); return r.item.rev; };
const logs = async (log: string) => ((await d.store(svc, { op: "read", ref: log, rows: true })).json as { rows: { title: string; body: string; values: Record<string, unknown> }[] }).rows;
/** 명령(intent log seed)과 같은 처음 기록 */
const seed = async (log: string, doc: string) => {
  const src = storeSource({ send: (_at, c) => d.store(svc, c), at: { where: "", conf: {} }, waitMs: 0, name: "시험" });
  const r = await seedLog({ source: { origin: "", docPath: "", header: "", keyEnv: "" }, dir: "", code: { roots: [], test: "" }, docs: [{ topic: "t", doc }], owns: ["t"], changelog: log }, src, src, { why: "시작" });
  if (!r.ok) throw new Error(r.lines.join());
};

beforeAll(async () => {
  const p = await ENGINES.find((e) => e.name === "pglite")!.open();
  owner = p.owner; close = p.close;
  await migrate(p.owner);
  d = door(await p.app());
  await d.createOrg(org);
  const doc = (id: string, rowKind: string, parent: string | null, fields: unknown[]) => d.putItem(svc, { id, kind: "doc", line: id, body: { revision: 1, body: "", fields, rowKind, ...(parent ? { parent } : {}) } });
  const change = CHANGE_SCHEMA.map((f) => field(f.name, f.type, f.options));
  await doc(RULES, "intent", "home", FIELDS); await doc(LOG, "change", "home", change);
  await doc(LONE, "intent", "other", FIELDS);
  await doc(META_DOC.doc, "intent", null, FIELDS); await doc(GLOG, "change", null, change);
  await d.putItem(svc, intent("rule:w.one", "rule", RULES, "b1aaaaaaaaaaaaaaaa"));
  await d.putItem(svc, intent("rule:w.lone", "rule", LONE, "b2aaaaaaaaaaaaaaaa"));
  await d.putItem(svc, intent("principle:meta.one", "principle", META_DOC.doc, "b3aaaaaaaaaaaaaaaa"));
  await d.putMember(svc, "minji", "person", [{ scope: "", role: "edit" }]);
  await d.putMember(svc, "bot", "agent", [{ scope: "", role: "owner" }]);
  key = await d.issueKey(me, "web");
  const srv = httpServer(d, async () => ({ ok: false, reason: "bad_signature" }));
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; stop = () => srv.close();
});
afterAll(async () => { stop(); await close(); });

it("기록 없이 바뀐 의도는 고친 것까지 되돌리고, 기록이 맞으면 고친 글·판과 까닭·사람이 함께 남으며 낡은 판으로는 못 고친다", async () => {
  const rev = await revOf("rule:w.one");
  // 처음 기록이 없는 의도: 쓰임새가 처음 기록부터 남기라며 막고 아무것도 안 바뀐다
  const none = await call("POST", "rule:w.one", { op: "edit", rev, why: "까닭", text: "새 글" });
  expect(none.status).toBe(409);
  expect(await revOf("rule:w.one")).toBe(rev);
  await seed(LOG, RULES);
  expect(await call("GET", "rule:w.one")).toMatchObject({ status: 200, body: { ok: true, direct: true } });
  expect((await call("POST", "rule:w.one", { op: "edit", rev, why: "더 분명하게", text: "새 글", attrs: { "한 줄": "짧게" } })).body).toMatchObject({ ok: true, item: { line: "첫 제목", body: { version: 2, text: "새 글", attrs: { "한 줄": "짧게" } } } });
  const last = (await logs(LOG)).at(-1)!;
  expect(last.title).toBe("고치기 rule:w.one 판 1→2");
  expect(last.body).toContain("더 분명하게");
  expect(JSON.stringify(last)).toContain("minji(neuron 웹)");
  const by = await owner.tx(async (s) => { await s.query("set local role none"); return s.query<{ by: string }>("select distinct by from item_changes where org_id = $1 and item_id = 'rule:w.one' and why = '더 분명하게'", [org]); });
  expect(by).toEqual([{ by: "minji" }]);
  expect((await call("POST", "rule:w.one", { op: "edit", rev, why: "낡은 판", text: "덮기" })).status).toBe(409);
  expect((await call("POST", "rule:w.one", { op: "retire", rev: await revOf("rule:w.one"), why: "안 써요" })).body).toMatchObject({ ok: true, item: { body: { attrs: { "상태": "안 씀" } } } });
  expect((await call("GET", "rule:w.one")).body).toMatchObject({ direct: false });
});

it("모두에게 실리는 원칙은 허락하는 사람 본인만 바로 고치고, 에이전트·기록 없는 문서는 막으며, 없는 항목은 까닭 없이 막는다", async () => {
  await seed(GLOG, META_DOC.doc);
  const id = "principle:meta.one", rev = await revOf(id), e = { op: "edit" as const, rev, why: "까닭", patch: { text: "새 원칙" } };
  expect(await d.editIntent(me, id, e)).toMatchObject({ ok: false, reason: expect.stringContaining("허락하는 사람 본인") });
  await owner.tx(async (s) => { await s.query("set local role none"); await s.query("insert into member_numbers(org_id, number, who) values ($1, $2, $3)", [org, GLOBAL_APPROVERS[0]!, "minji"]); });
  expect(await d.editIntent({ org, who: "bot" }, id, e)).toMatchObject({ ok: false, reason: expect.stringContaining("사람 구성원") });
  expect(await d.editIntent(me, id, e)).toMatchObject({ ok: true, item: { body: { version: 2, text: "새 원칙" } } });
  expect((await logs(GLOG)).at(-1)!.body).toContain("화면에서 직접 바꿨어요");
  expect(await d.intentEdit(me, "rule:w.lone")).toMatchObject({ ok: true, direct: false, reason: expect.stringContaining("데이터베이스가 없어요") });
  expect(await d.intentEdit(me, "rule:w.none")).toEqual({ ok: false, blocked: true });
});

it("판정과 모양(순수)", () => {
  const c = { scoped: false, who: "a", kind: "person" as const, role: "edit" as const, readOnly: false, door: false }, t = { sourced: true, retired: false, global: false, approver: false };
  expect(editRefusal(c, t)).toBeNull();
  for (const bad of [{ scoped: true }, { door: true }, { readOnly: true }, { role: "read" as const }, { role: null }]) expect(editRefusal({ ...c, ...bad }, t)).not.toBeNull();
  expect(changelogOf(true, ["x", "y"], ["z"])).toMatchObject({ ok: false });
  expect(changelogOf(false, ["x"], ["z", "z"])).toEqual({ ok: true, doc: "z" });
  for (const bad of [{ op: "add", rev: 1, why: "w" }, { op: "edit", why: "w" }, { op: "edit", rev: 1, why: " " }, { op: "edit", rev: 1, why: "w", attrs: { 모름: "x" } }, { op: "edit", rev: 1, why: "w", attrs: { 상태: "안 씀" } }]) expect(typeof intentEditIn(bad)).toBe("string");
});
