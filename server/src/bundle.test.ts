/** 공개 묶음 내기(공개 묶음 1): 낼 때마다 그때의 항목이 판 사본으로 남고, 뒤에 항목을 고쳐도 옛 판은 그대로다 @intent principle:data.facts-only@1 principle:code.server-judges@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { FILE_KIND, firstReceiptsIn, mayManageBundles, pickItems, publishIn, renderFilesOf } from "./bundle";
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";
import type { Sql } from "./ports";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, app: Sql, close: () => Promise<void>, org: string, base = "", key = "", stop: () => void;
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  app = await p.app();
  d = door(app);
  const f = await d.foundOrg("0123456789abcdef", "내는 조직");
  if (!f.ok) throw new Error(f.reason);
  org = f.org;
  await d.addAgent({ org, who: "owner" }, "writer", "edit");
  await app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [org]); await s.query("insert into scopes(org_id, id) values ($1, 'frame')", [org]); });
  await d.putItem({ org }, { id: "principle:a", kind: "principle", line: "가", body: { text: "하나" }, scope: "frame" });
  await d.putItem({ org }, { id: "principle:b", kind: "principle", line: "나", scope: "frame" });
  await d.putItem({ org }, { id: "note-x", kind: "note", line: "묶음 밖" });
  await d.createOrg("org-other");
  key = await d.issueKey({ org }, "svc");
  const s = httpServer(d);
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  stop = () => s.close();
  close = p.close;
});
afterAll(async () => { stop(); await close(); });

it("범위로 내면 그 범위 항목만 판 1에 담고, 항목을 고친 뒤 다시 내면 판 2가 되며 판 1 사본은 그대로다", async () => {
  expect(await d.publishBundle({ org, who: "owner" }, "frame-principles", { pick: { scope: "frame" }, note: "첫 판", line: "틀 원칙" })).toEqual({ ok: true, version: 1, count: 2, notice: "내면 어느 조직이든 읽어요" });
  await d.putItem({ org }, { id: "principle:a", kind: "principle", line: "가 고침", body: { text: "둘" }, scope: "frame" });
  expect(await d.publishBundle({ org }, "frame-principles", { pick: { scope: "frame" }, note: "가를 고침" })).toEqual({ ok: true, version: 2, count: 2, notice: "내면 어느 조직이든 읽어요" });
  const v1 = await d.bundleVersion({ org }, "frame-principles", 1);
  const v2 = await d.bundleVersion({ org }, "frame-principles", 2);
  if (!v1.ok || !v2.ok) throw new Error("판이 없어요");
  expect(v1.copy.items).toEqual([
    { id: "principle:a", kind: "principle", line: "가", body: { text: "하나" }, rev: 1 },
    { id: "principle:b", kind: "principle", line: "나", body: {}, rev: 1 },
  ]);
  expect(v1.copy).toMatchObject({ bundle: "frame-principles", version: 1, note: "첫 판", by: "owner", count: 2 });
  expect(v2.copy.items[0]).toEqual({ id: "principle:a", kind: "principle", line: "가 고침", body: { text: "둘" }, rev: 2 });
  expect(v2.copy.by).toBeNull();
  const list = await d.bundles({ org });
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id: "frame-principles", line: "틀 원칙" });
  expect(list[0]!.versions.map((v) => [v.version, v.count, v.note])).toEqual([[2, 2, "가를 고침"], [1, 2, "첫 판"]]);
});

it("주인·관리자·서비스 열쇠만 내고, 없는 항목·빈 판은 막으며, 남의 조직에는 보이지 않는다", async () => {
  const pick = { pick: { ids: ["note-x"] }, note: "" };
  expect(await d.publishBundle({ org, who: "writer" }, "b", pick)).toEqual({ ok: false, blocked: true, reason: "묶음은 조직 주인·관리자만 내요" });
  expect(await d.publishBundle({ org, scope: "frame" }, "b", pick)).toEqual({ ok: false, blocked: true, reason: "묶음은 조직 주인·관리자만 내요" });
  expect(await d.publishBundle({ org }, "b", { pick: { ids: ["note-x", "nope"] }, note: "" })).toEqual({ ok: false, blocked: true, reason: "없는 항목이에요: nope" });
  expect(await d.publishBundle({ org }, "b", { pick: { scope: "empty" }, note: "" })).toEqual({ ok: false, blocked: true, reason: "담을 항목이 없어요" });
  // 남의 조직 항목 id를 골라도 행 보안이 막아 없는 항목이다
  await d.putItem({ org: "org-other" }, { id: "theirs", kind: "note", line: "남의 것" });
  expect(await d.publishBundle({ org }, "b", { pick: { ids: ["theirs"] }, note: "" })).toEqual({ ok: false, blocked: true, reason: "없는 항목이에요: theirs" });
  expect(await d.bundles({ org: "org-other" })).toEqual([]);
  expect(await d.bundleVersion({ org: "org-other" }, "frame-principles", 1)).toEqual({ ok: false, blocked: true });
});

it("앱 역할은 판 사본을 고치거나 지우지 못한다", async () => {
  const tryAs = (q: string) => app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [org]); return s.query(q); });
  await expect(tryAs("update bundle_items set line = 'x'")).rejects.toThrow();
  await expect(tryAs("delete from bundle_items")).rejects.toThrow();
  await expect(tryAs("update bundle_versions set note = 'x'")).rejects.toThrow();
});

it("HTTP: POST /v1/bundles/<id>/publish, GET /v1/bundles, GET /v1/bundles/<id>/<판>", async () => {
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const p = await call("POST", "/v1/bundles/notes/publish", { ids: ["note-x"], note: "메모" });
  expect(p.status).toBe(201);
  expect(await p.json()).toEqual({ ok: true, version: 1, count: 1, notice: "내면 어느 조직이든 읽어요" });
  expect((await call("POST", "/v1/bundles/notes/publish", { scope: "frame", ids: ["note-x"] })).status).toBe(400);
  expect((await (await call("GET", "/v1/bundles")).json()).bundles.map((b: { id: string }) => b.id)).toEqual(["frame-principles", "notes"]);
  const g = await call("GET", "/v1/bundles/notes/1");
  expect(g.status).toBe(200);
  expect((await g.json()).items.map((i: { id: string }) => i.id)).toEqual(["note-x"]);
  expect((await call("GET", "/v1/bundles/notes/9")).status).toBe(403);
  expect((await call("GET", "/v1/bundles/notes/0")).status).toBe(404);
});

it("요청 모양과 판정(순수)", () => {
  expect(publishIn({ scope: "frame" })).toEqual({ pick: { scope: "frame" }, note: "" });
  expect(publishIn({ ids: ["a", "a", "b"], note: "n", line: "이름" })).toEqual({ pick: { ids: ["a", "b"] }, note: "n", line: "이름" });
  expect(publishIn({})).toBe("scope(범위 id)와 ids(항목 id 목록) 가운데 하나만 줘요");
  expect(publishIn({ ids: [] })).toBe("ids는 항목 id 1~500개예요");
  expect(publishIn({ ids: ["A B"] })).toBe("항목 id 모양이 아니에요: A B");
  expect(mayManageBundles({ scoped: false, who: null, role: null })).toBe(true);
  expect(mayManageBundles({ scoped: false, who: "x", role: "admin" })).toBe(true);
  expect(mayManageBundles({ scoped: false, who: "x", role: "edit" })).toBe(false);
  expect(mayManageBundles({ scoped: true, who: null, role: null })).toBe(false);
  const row = (id: string, scope_id: string | null) => ({ id, kind: "k", line: "", body: {}, rev: 1, scope_id });
  expect(pickItems({ scope: "s" }, [row("b", "s"), row("a", "s"), row("c", null)])).toEqual({ ok: true, items: [row("a", "s"), row("b", "s")] });
});

it("그리기 파일 모으기: 받을 판을 못 찾거나, 모양이 틀리거나, 같은 경로가 두 곳에서 오면 짐작하지 않고 unread", () => {
  const file = (id: string, path: string, text = id) => ({ id, kind: FILE_KIND, body: { path, text } });
  expect(renderFilesOf([{ at: "제 조직", items: [] }])).toEqual({ files: {}, unread: [], sources: 0 });
  expect(renderFilesOf([
    { at: "제 조직", items: [file("file:p", "intents/products.json"), { id: "principle:a", kind: "principle", body: {} }] },
    { at: "o/frame@2", items: [file("file:m", "intents/meta.md"), file("file:x", "package.json"), file("file:y", "intents/../package.json"), file("file:p2", "intents/products.json")] },
    { at: "o/skills", problem: "고정한 판 4이 없어요" },
  ])).toEqual({
    files: { "intents/products.json": "file:p", "intents/meta.md": "file:m" },
    unread: [
      "o/frame@2의 파일 항목 file:x: path는 intents/·skills/ 아래 파일 경로예요",
      "o/frame@2의 파일 항목 file:y: path는 intents/·skills/ 아래 파일 경로예요",
      "intents/products.json: 두 곳에서 와요(제 조직, o/frame@2)",
      "묶음 o/skills: 고정한 판 4이 없어요",
    ],
    sources: 3,
  });
});

it("첫 받는 줄(배포 값): 비우면 없음, 모양이 틀리면 멈춘다", () => {
  expect(firstReceiptsIn(undefined)).toEqual([]);
  expect(firstReceiptsIn('[{"from":"org-pub","bundle":"frame"}]')).toEqual([{ from: "org-pub", bundle: "frame" }]);
  expect(() => firstReceiptsIn("{")).toThrow("JSON");
  expect(() => firstReceiptsIn('[{"from":"Org"}]')).toThrow("모양이 틀려요");
});
