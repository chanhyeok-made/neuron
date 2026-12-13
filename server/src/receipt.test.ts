/** 공개 묶음 받기(공개 묶음 2): 다른 조직의 묶음을 판 고정이나 따라 받기로 받고, 받는 판은 줄에서 계산한다 @intent principle:data.facts-only@1 principle:data.fail-loudly@1 principle:code.server-judges@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { FILE_KIND, firstReceiptsIn, receiveIn, resolveReceipt } from "./bundle";
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";
import type { Sql } from "./ports";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, app: Sql, close: () => Promise<void>, pub: string, sub: string, base = "", key = "", stop: () => void;
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  app = await p.app();
  d = door(app);
  await d.createOrg("org-pub");
  await d.createOrg("org-sub");
  pub = "org-pub";
  sub = "org-sub";
  for (const [who, role] of [["writer", "edit"], ["boss", "admin"]] as const) if (!(await d.addAgent({ org: sub }, who, role)).ok) throw new Error(`구성원을 못 더했어요: ${who}`);
  await d.putItem({ org: pub }, { id: "principle:a", kind: "principle", line: "가" });
  await d.publishBundle({ org: pub }, "frame", { pick: { ids: ["principle:a"] }, note: "판 1" });
  await d.putItem({ org: pub }, { id: "principle:a", kind: "principle", line: "가 고침" });
  await d.publishBundle({ org: pub }, "frame", { pick: { ids: ["principle:a"] }, note: "판 2" });
  key = await d.issueKey({ org: sub }, "svc");
  const s = httpServer(d);
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  stop = () => s.close();
  close = p.close;
});
afterAll(async () => { stop(); await close(); });

it("다른 조직의 묶음과 판 사본을 읽지만, 그 조직의 묶음을 고치거나 거기에 내지는 못한다", async () => {
  expect((await d.bundles({ org: sub }, pub)).map((b) => [b.id, b.versions.map((v) => v.version)])).toEqual([["frame", [2, 1]]]);
  const v1 = await d.bundleVersion({ org: sub }, "frame", 1, pub);
  expect(v1.ok && v1.copy.items.map((i) => i.line)).toEqual(["가"]);
  expect(await d.bundles({ org: sub })).toEqual([]);
  // 낸 사람(by)은 다른 조직에 주지 않는다: 칸이 아예 없다. 제 조직이 읽으면 있다
  expect((await d.bundles({ org: sub }, pub))[0]!.versions.every((v) => !("by" in v))).toBe(true);
  expect(v1.ok && "by" in v1.copy).toBe(false);
  expect((await d.bundles({ org: pub }))[0]!.versions.every((v) => "by" in v)).toBe(true);
  const own = await d.bundleVersion({ org: pub }, "frame", 1);
  expect(own.ok && "by" in own.copy).toBe(true);
  const as = (q: string) => app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [sub]); return s.query(q); });
  expect(await as("update bundles set line = 'x' where org_id = 'org-pub' returning 1")).toEqual([]);
  await expect(as("insert into bundle_versions(org_id, bundle_id, version) values ('org-pub', 'frame', 3)")).rejects.toThrow();
  // 다른 조직의 항목(공개 아님)은 여전히 보이지 않는다
  expect(await as("select id from items where org_id = 'org-pub'")).toEqual([]);
});

it("따라 받기는 새 판을 따라가고, 고정은 그 판에 머물며, 받는 판은 줄에서 계산한다", async () => {
  const f = await d.receive({ org: sub }, pub, "frame", null);
  expect(f).toMatchObject({ ok: true, receipt: { from: pub, bundle: "frame", pin: null, version: 2, latest: 2 } });
  await d.publishBundle({ org: pub }, "frame", { pick: { ids: ["principle:a"] }, note: "판 3" });
  expect((await d.receipts({ org: sub }))[0]).toMatchObject({ pin: null, version: 3, latest: 3 });
  expect(await d.receive({ org: sub, who: "boss" }, pub, "frame", 1)).toMatchObject({ ok: true, receipt: { pin: 1, version: 1, latest: 3, by: "boss" } });
  expect(await d.receipts({ org: sub })).toEqual([expect.objectContaining({ from: pub, bundle: "frame", pin: 1, version: 1, latest: 3 })]);
});

it("없는 묶음·없는 판·제 조직의 묶음·권한 없는 이는 막고, 낸 조직이 지워지면 받는 줄이 까닭을 낸다", async () => {
  expect(await d.receive({ org: sub }, pub, "nope", null)).toEqual({ ok: false, blocked: true, reason: "묶음이 없어요(낸 조직이 지웠을 수 있어요)" });
  expect(await d.receive({ org: sub }, pub, "frame", 9)).toEqual({ ok: false, blocked: true, reason: "고정한 판 9이 없어요" });
  expect(await d.receive({ org: pub }, pub, "frame", null)).toEqual({ ok: false, blocked: true, reason: "제 조직의 묶음은 받지 않아요" });
  const deny = { ok: false, blocked: true, reason: "묶음 받기는 조직 주인·관리자만 정해요" };
  expect(await d.receive({ org: sub, who: "writer" }, pub, "frame", null)).toEqual(deny);
  expect(await d.receive({ org: sub, scope: "s" }, pub, "frame", null)).toEqual(deny);
  expect(await d.unreceive({ org: sub, who: "writer" }, pub, "frame")).toEqual(deny);
  // 낸 조직을 지워도 받는 쪽 줄이 막지 않고, 받는 판을 짐작하지 않는다
  await d.createOrg("org-gone");
  await d.putItem({ org: "org-gone" }, { id: "x", kind: "note", line: "x" });
  await d.publishBundle({ org: "org-gone" }, "b", { pick: { ids: ["x"] }, note: "" });
  await d.receive({ org: sub }, "org-gone", "b", null);
  await app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-gone', true)"); await s.query("select neuron_erase_org()"); });
  expect((await d.receipts({ org: sub })).find((r) => r.from === "org-gone")).toMatchObject({ version: null, latest: null, problem: "묶음이 없어요(낸 조직이 지웠을 수 있어요)" });
  expect(await d.unreceive({ org: sub }, "org-gone", "b")).toEqual({ ok: true });
  expect(await d.unreceive({ org: sub }, "org-gone", "b")).toEqual({ ok: false, blocked: true, reason: "받는 줄이 없어요" });
});

it("HTTP: GET /v1/bundles?from=, GET /v1/bundles/<id>/<판>?from=, PUT·DELETE /v1/receipts/<조직>/<묶음>, GET /v1/receipts", async () => {
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  expect((await (await call("GET", `/v1/bundles?from=${pub}`)).json()).bundles.map((b: { id: string }) => b.id)).toEqual(["frame"]);
  const copy = await call("GET", `/v1/bundles/frame/2?from=${pub}`);
  expect(copy.status).toBe(200);
  expect("by" in (await copy.json())).toBe(false);
  expect((await (await call("GET", `/v1/bundles?from=${pub}`)).json()).bundles[0].versions.some((v: object) => "by" in v)).toBe(false);
  expect((await call("GET", "/v1/bundles?from=Bad Org")).status).toBe(400);
  const put = await call("PUT", `/v1/receipts/${pub}/frame`, { pin: 2 });
  expect(put.status).toBe(200);
  expect((await put.json()).receipt).toMatchObject({ pin: 2, version: 2 });
  expect((await call("PUT", `/v1/receipts/${pub}/frame`)).status).toBe(200);
  expect((await call("PUT", `/v1/receipts/${pub}/frame`, { pin: 0 })).status).toBe(400);
  expect((await call("PUT", `/v1/receipts/${pub}/nope`, {})).status).toBe(409);
  expect((await (await call("GET", "/v1/receipts")).json()).receipts).toEqual([expect.objectContaining({ from: pub, bundle: "frame", pin: null, version: 3 })]);
  expect((await call("DELETE", `/v1/receipts/${pub}/frame`)).status).toBe(200);
  expect((await call("POST", "/v1/receipts")).status).toBe(405);
});

it("받기 요청 모양과 받는 판 고르기(순수)", () => {
  expect(receiveIn(undefined)).toEqual({ pin: null });
  expect(receiveIn({ pin: 3 })).toEqual({ pin: 3 });
  expect(receiveIn({ pin: 1.5 })).toBe("pin은 1부터의 판 번호예요(따라 받기면 null)");
  expect(receiveIn([])).toBe("본문은 { pin } 객체예요(따라 받기면 비워요)");
  expect(resolveReceipt(null, [1, 3, 2])).toEqual({ ok: true, version: 3 });
  expect(resolveReceipt(2, [1, 3, 2])).toEqual({ ok: true, version: 2 });
  expect(resolveReceipt(4, [1])).toEqual({ ok: false, reason: "고정한 판 4이 없어요" });
  expect(resolveReceipt(null, [])).toEqual({ ok: false, reason: "묶음이 없어요(낸 조직이 지웠을 수 있어요)" });
});

it("그리기 파일: 받는 조직은 받는 판 사본의 파일 항목을, 낸 조직은 제 파일 항목을 쓰고, 받을 판을 못 찾으면 그리지 않는다", async () => {
  await d.putItem({ org: pub }, { id: "file:meta", kind: FILE_KIND, line: "메타", body: { path: "intents/meta.md", text: "원칙 1" } });
  const v = await d.publishBundle({ org: pub }, "files", { pick: { ids: ["file:meta"] }, note: "판 1" });
  await d.putItem({ org: pub }, { id: "file:meta", kind: FILE_KIND, line: "메타", body: { path: "intents/meta.md", text: "원칙 2" } });
  // 낸 조직: 제 묶음은 받지 못하니 제 파일 항목(지금 모습)으로 그린다
  expect(await d.renderFiles({ org: pub })).toEqual({ files: { "intents/meta.md": "원칙 2" }, unread: [], sources: 1 });
  // 받는 조직: 고정한 판의 사본(판 1 당시 글)
  await d.createOrg("org-files");
  expect(v.ok && (await d.receive({ org: "org-files" }, pub, "files", v.version)).ok).toBe(true);
  expect(await d.renderFiles({ org: "org-files" })).toEqual({ files: { "intents/meta.md": "원칙 1" }, unread: [], sources: 1 });
  // 받을 판을 못 찾으면(고정한 판이 없음) 다른 판으로 짐작하지 않는다
  await app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-files', true)"); await s.query("update bundle_receipts set pin = 9 where bundle_id = 'files'"); });
  expect(await d.renderFiles({ org: "org-files" })).toEqual({ files: {}, unread: [`묶음 ${pub}/files: 고정한 판 9이 없어요`], sources: 1 });
  // 채운 길을 날마다 센다
  await d.countFill({ org: "org-files" }, "unread");
  await d.countFill({ org: "org-files" }, "unread");
  const as = (q: string) => app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-files', true)"); return s.query(q); });
  expect(await as("select fill, n from render_fills")).toEqual([{ fill: "unread", n: 2 }]);
});

it("새 조직은 배포 값의 첫 받는 줄을 따라 받기로 갖는다: 묶음이 아직 없으면 받는 줄이 까닭을 내고, 제 조직의 묶음은 넣지 않는다", async () => {
  const withFirst = door(app, { firstReceipts: firstReceiptsIn(`[{"from":"${pub}","bundle":"frame"},{"from":"${pub}","bundle":"later"}]`) });
  await withFirst.createOrg("org-new");
  expect(await withFirst.receipts({ org: "org-new" })).toEqual([
    expect.objectContaining({ from: pub, bundle: "frame", pin: null, version: 3 }),
    expect.objectContaining({ from: pub, bundle: "later", pin: null, version: null, problem: "묶음이 없어요(낸 조직이 지웠을 수 있어요)" }),
  ]);
  await withFirst.createOrg(pub);
  expect(await withFirst.receipts({ org: pub })).toEqual([]);
});
