/**
 * Notion 원천 종류(구현 예)의 시험: 가짜 Notion(이 파일의 HTTP 서버, Notion API 2022-06-28의 쓰는 길만)에 대고 파일·SQL과 같은 원천 계약·프로젝트 DB 계약을 돌린다.
 * 가짜는 목록을 3개씩만 줘(진짜는 100개) 넘기기 길도 탄다. 잠금(덧붙인 줄의 차례)·고유 칸 겹침을 읽을 때 알아채기·오래된 잠금 걷기·공유 안 된 쪽도 본다.
 * 진짜 Notion에 대는 걸음(새 집·init·check·prepare·boot)은 작업 문서 5f330787에 남긴다. 동시 쓰기 재기는 NEURON_NOTION_LIVE_PAGE(쪽 id)·NEURON_NOTION_KEY를 줄 때만
 * 진짜 Notion에 붙어 돈다(그 쪽 아래에 재기 문서가 남는다). 주지 않으면 바깥에 닿지 않는다
 * @intent rule:neuron.abstract-first@1 principle:code.one-engine@1 principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PLAIN_PARTS } from "../../setup/adapters/part-store";
import { sourceStoreContract } from "../../setup/adapters/__fixtures__/store-contract";
import { embedFunctions, wireFunctions, wireRuntime } from "../../setup/domain/script";
import { sourceContract } from "./__fixtures__/source-contract";
import { NOTION_SOURCE } from "../../setup/adapters/notion-source";
import { NOTION_KIND, notionOriginOf } from "./notion-kind";
import { notionStore } from "./notion-wire";

const KEY = "secret_test";
type Rich = { type: "text"; text: { content: string } };
type Block = { id: string; parent: string; type: string; created_time: string; archived: boolean; child_database?: { title: string }; child_page?: { title: string }; paragraph?: { rich_text: Rich[] } };
type Page = { id: string; db: string; archived: boolean; properties: Record<string, { title?: Rich[]; rich_text?: Rich[]; number?: number | null }> };

/** 가짜 Notion: 쪽·블록(자식 차례)·데이터베이스·행. id는 줄표 있는 uuid로 돌려주고, 받을 땐 줄표를 가리지 않는다 */
function fakeNotion() {
  const blocks = new Map<string, Block>();
  const kidsOf = new Map<string, string[]>();
  const dbs = new Map<string, Record<string, unknown>>();
  const pages = new Map<string, Page>();
  const roots = new Set<string>();
  const bare = (id: string) => id.replace(/-/g, "");
  const minute = (ms = Date.now()) => new Date(Math.floor(ms / 60_000) * 60_000).toISOString();
  const addBlock = (parent: string, b: Omit<Block, "parent" | "created_time" | "archived"> & { created_time?: string }) => {
    const full: Block = { created_time: minute(), archived: false, ...b, parent };
    blocks.set(bare(full.id), full);
    kidsOf.set(parent, [...(kidsOf.get(parent) ?? []), bare(full.id)]);
    return full;
  };
  const out = (p: Page) => ({ object: "page", id: p.id, archived: p.archived, properties: Object.fromEntries(Object.entries(p.properties).map(([k, v]) => [k, v.title ? { title: v.title.map((t) => ({ ...t, plain_text: t.text.content })) } : v.rich_text ? { rich_text: v.rich_text.map((t) => ({ ...t, plain_text: t.text.content })) } : { number: v.number ?? null }])) });
  /** 넘기기: 진짜처럼 다음 쪽 첫 항목의 id가 커서다(차례 수가 아니라, 넘기는 사이 지운 줄이 있어도 남은 줄을 건너뛰지 않는다) */
  const listed = <T extends { id: string }>(all: T[], cursor: string | undefined) => {
    const from = cursor ? Math.max(0, all.findIndex((x) => x.id === cursor)) : 0, page = all.slice(from, from + 3);
    const next = all[from + 3];
    return { results: page, has_more: !!next, next_cursor: next ? next.id : null };
  };
  const bad = (msg: string) => ({ status: 400, body: { object: "error", code: "validation_error", message: msg } });
  const checkProps = (props: Record<string, { title?: Rich[]; rich_text?: Rich[] }>, schema: Record<string, unknown> | null) => {
    for (const [k, v] of Object.entries(props)) {
      if (schema && !(k in schema)) return `${k} is not a property that exists.`;
      const r = v.title ?? v.rich_text;
      if (r && r.length > 100) return `body.properties.${k} should be ≤ 100 items`;
      if (r?.some((t) => t.text.content.length > 2000)) return `body.properties.${k} text.content.length should be ≤ 2000`;
    }
    return null;
  };
  const handle = (method: string, path: string, q: URLSearchParams, body: Record<string, unknown>): { status: number; body: unknown } => {
    let m: RegExpExecArray | null;
    if ((m = /^\/v1\/blocks\/([^/]+)\/children$/.exec(path))) {
      const id = bare(m[1]!);
      if (!roots.has(id) && !blocks.has(id)) return { status: 404, body: { object: "error", code: "object_not_found" } };
      if (method === "GET") return { status: 200, body: listed((kidsOf.get(id) ?? []).map((k) => blocks.get(k)!).filter((b) => !b.archived), q.get("start_cursor") ?? undefined) };
      const made = (body.children as { type: string; paragraph: { rich_text: Rich[] } }[]).map((c) => addBlock(id, { id: randomUUID(), type: c.type, paragraph: c.paragraph }));
      return { status: 200, body: { results: made } };
    }
    if ((m = /^\/v1\/blocks\/([^/]+)$/.exec(path)) && method === "DELETE") {
      const b = blocks.get(bare(m[1]!));
      if (!b) return { status: 404, body: {} };
      b.archived = true;
      return { status: 200, body: { ...b } };
    }
    if (path === "/v1/databases" && method === "POST") {
      const parent = bare((body.parent as { page_id: string }).page_id);
      const id = randomUUID();
      dbs.set(bare(id), body.properties as Record<string, unknown>);
      addBlock(parent, { id, type: "child_database", child_database: { title: (body.title as Rich[]).map((t) => t.text.content).join("") } });
      return { status: 200, body: { id } };
    }
    if ((m = /^\/v1\/databases\/([^/]+)\/query$/.exec(path))) {
      const db = bare(m[1]!);
      if (!dbs.has(db) || blocks.get(db)?.archived) return { status: 404, body: {} };
      const f = body.filter as { property: string; rich_text: { equals: string } } | undefined;
      const hit = [...pages.values()].filter((p) => p.db === db && !p.archived && (!f || (p.properties[f.property]?.rich_text ?? []).map((t) => t.text.content).join("") === f.rich_text.equals));
      return { status: 200, body: listed(hit.map(out), body.start_cursor as string | undefined) };
    }
    if (path === "/v1/pages" && method === "POST") {
      const parent = body.parent as { page_id?: string; database_id?: string };
      const id = randomUUID();
      if (parent.page_id) {
        addBlock(bare(parent.page_id), { id, type: "child_page", child_page: { title: ((body.properties as { title: { title: Rich[] } }).title.title).map((t) => t.text.content).join("") } });
        return { status: 200, body: { id } };
      }
      const db = bare(parent.database_id!);
      const schema = dbs.get(db);
      if (!schema) return { status: 404, body: {} };
      const why = checkProps(body.properties as Record<string, { rich_text?: Rich[] }>, schema);
      if (why) return bad(why);
      pages.set(bare(id), { id, db, archived: false, properties: structuredClone(body.properties) as Page["properties"] });
      return { status: 200, body: { id } };
    }
    if ((m = /^\/v1\/pages\/([^/]+)$/.exec(path)) && method === "PATCH") {
      const p = pages.get(bare(m[1]!));
      if (!p) return { status: 404, body: {} };
      const why = checkProps(body.properties as Record<string, { rich_text?: Rich[] }>, dbs.get(p.db)!);
      if (why) return bad(why);
      Object.assign(p.properties, structuredClone(body.properties));
      return { status: 200, body: out(p) };
    }
    return { status: 400, body: { object: "error", code: "invalid_request_url", message: method + " " + path } };
  };
  const calls: string[] = [];
  /** 요청 한도: 앞으로 n번의 요청은 429와 Retry-After(초)로 돌려준다(진짜 Notion의 rate_limited) */
  const limit = { n: 0, after: 0 };
  const server: Server = createServer((req, res) => {
    let text = "";
    req.on("data", (c) => (text += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x");
      calls.push(`${req.method} ${url.pathname}`);
      const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
      if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { object: "error", code: "unauthorized" });
      if (req.headers["notion-version"] !== "2022-06-28") return send(400, { object: "error", code: "missing_version" });
      if (limit.n > 0) { limit.n--; res.writeHead(429, { "content-type": "application/json", "retry-after": String(limit.after) }); return res.end(JSON.stringify({ object: "error", status: 429, code: "rate_limited" })); }
      const r = handle(req.method ?? "GET", url.pathname, url.searchParams, text ? (JSON.parse(text) as Record<string, unknown>) : {});
      send(r.status, r.body);
    });
  });
  return {
    server, calls, blocks, pages, limit,
    /** 연결에 공유된 새 쪽 하나(원천 자리) */
    root: () => { const id = bare(randomUUID()); roots.add(id); return id; },
    /** 잠금 쪽에 다른 세션이 남긴 줄(나이 ms) */
    staleLine: (lock: string, ageMs: number) => addBlock(bare(lock), { id: randomUUID(), type: "paragraph", created_time: minute(Date.now() - ageMs), paragraph: { rich_text: [{ type: "text", text: { content: "dna 잠금 남은-줄" } }] } }),
    minute,
  };
}

const fake = fakeNotion();
let base = "";
beforeAll(async () => {
  await new Promise<void>((ok) => fake.server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(fake.server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => fake.server.close(() => ok())));

const atOf = (root = fake.root()) => ({ origin: `${base}/v1/pages/${root}`, key: KEY });
const fresh = async () => {
  const at = atOf();
  const home = await NOTION_SOURCE.admin(at).makeHome!(".dna");
  if (!home.ok) throw new Error(home.error);
  return { at, home: home.id, source: NOTION_SOURCE.adapter({} as never, at) };
};
const wireAt = (at: { origin: string; key: string }) => ({ where: at.origin, key: at.key, conf: {} });
/** 이 파일 내내 원천 길이 쉬는 시간을 20분의 1로 줄인다: 차례와 다시 묻기는 진짜로 돌고 기다리기만 짧다(새 자리를 만들 때마다 0.5초씩, 파일의 약 12초가 기다리기만 하던 시간이었다) */
const napped: number[] = [];
beforeAll(() => {
  const real = globalThis.setTimeout;
  const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms = 0, ...rest: never[]) => {
    if (!new Error().stack!.includes("notion-wire")) return real(fn, ms, ...rest); // fetch 안의 기한은 건드리지 않는다(넘긴 인자도 그대로)
    napped.push(ms);
    return real(fn, ms / 20, ...rest);
  }) as never);
  return () => spy.mockRestore();
});
/** 그 일을 하는 동안 원천 길이 쉬려던 길이(ms)도 돌려준다 */
const quickNaps = async <T>(work: () => Promise<T>): Promise<{ out: T; naps: number[] }> => {
  const from = napped.length;
  return { out: await work(), naps: napped.slice(from) };
};
const send = (at: { origin: string; key: string }, call: Record<string, unknown> & { op: string }) => NOTION_SOURCE.wire.send(wireAt(at), call, 10_000);

describe("Notion 원천(가짜 Notion)", () => {
  sourceContract("Notion 원천", async () => { const f = await fresh(); return { source: f.source, home: f.home }; }, true);
  sourceStoreContract([["Notion 원천", async () => { const f = await fresh(); return NOTION_SOURCE.store(f.at, f.home, f.source); }, PLAIN_PARTS]]);

  it("선언의 자리는 쪽 주소·쪽 id·API 주소 모두 API 주소로 풀린다", () => {
    const id = "41ef4a0251a88019b13ae8e637f28b25";
    for (const t of [id, "41ef4a02-51a8-8019-b13a-e8e637f28b25", `https://www.notion.so/dna-${id}`, `https://www.notion.so/team/dna-${id}?v=1`, `https://api.notion.com/v1/pages/${id}`]) expect(notionOriginOf(t)).toBe(`https://api.notion.com/v1/pages/${id}`);
    expect(notionOriginOf("https://example.com/x")).toBeNull();
    expect(notionOriginOf(`http://127.0.0.1:9/o/dna-notion-origin/v1/pages/${id}`)).toBe(`http://127.0.0.1:9/o/dna-notion-origin/v1/pages/${id}`);
    expect(NOTION_KIND.resolve({ origin: id })).toEqual({ ok: true, source: { kind: "notion", origin: `https://api.notion.com/v1/pages/${id}`, keyEnv: "NEURON_NOTION_KEY" } });
    expect(NOTION_KIND.resolve({ origin: id, keyEnv: "DNA_NOTION_KEY" })).toMatchObject({ source: { keyEnv: "NEURON_NOTION_KEY" } }); // 선언에 옛 기본 이름을 적은 곳
    expect(NOTION_KIND.resolve({ origin: "x", page: 1 })).toMatchObject({ ok: false });
    expect(NOTION_KIND.trustProblems({ origin: id }, "s")).toEqual([]);
    expect(NOTION_KIND.trustProblems({ origin: `${base}/v1/pages/${id}` }, "s")).toHaveLength(1);
  });

  it("자리의 열쇠 창구처럼 앞 길이 붙은 주소로도 닿는다", async () => {
    const paths: string[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (u: string, init: RequestInit) => { paths.push(new URL(u).pathname); return real(u.replace("/o/desk", ""), init); });
    try {
      const at = { origin: `${base}/o/desk/v1/pages/${fake.root()}`, key: KEY };
      const top = await send(at, { op: "addDoc", parent: null, title: "집", body: "글" });
      expect(((await send(at, { op: "doc", ref: (top.json as { id: string }).id })).json as { body: string }).body).toBe("글");
      expect(paths.length).toBeGreaterThan(0);
      expect(paths.every((p) => p.startsWith("/o/desk/v1/"))).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it("장부의 행은 칸 2000자 조각으로 긴 글도 그대로 돌아오고, 20만 자를 넘으면 쓰지 않고 실패한다", async () => {
    const at = atOf();
    const top = await send(at, { op: "addDoc", parent: null, title: "집", body: "" });
    const long = "가😀".repeat(1500) + "끝";
    const doc = (await send(at, { op: "addDoc", parent: (top.json as { id: string }).id, title: "긴 글", body: long })).json as { id: string };
    expect(((await send(at, { op: "doc", ref: doc.id })).json as { body: string }).body).toBe(long);
    const over = await send(at, { op: "append", row: doc.id, text: "x".repeat(200_001) });
    expect(over.error).toMatch(/20만 자/);
    expect(((await send(at, { op: "doc", ref: doc.id })).json as { body: string }).body).toBe(long);
  });

  it("같은 때 쓰는 세션들: 덧붙이기는 하나도 잃지 않고, 고유 칸은 하나만 들어간다", async () => {
    const at = atOf();
    const top = (await send(at, { op: "addDoc", parent: null, title: "집", body: "" })).json as { id: string };
    const db = (await send(at, { op: "addDoc", parent: top.id, title: "표", body: "" })).json as { id: string };
    await send(at, { op: "addFields", ref: db.id, fields: [{ name: "열쇠", type: "rich_text", unique: true }] });
    const doc = (await send(at, { op: "addDoc", parent: top.id, title: "글", body: "" })).json as { id: string };
    const n = 6;
    const { out: appends, naps } = await quickNaps(() => Promise.all(Array.from({ length: n }, (_, i) => send(at, { op: "append", row: doc.id, text: `줄 ${i}` }))));
    expect(appends.filter((a) => a.error)).toEqual([]);
    const body = ((await send(at, { op: "doc", ref: doc.id })).json as { body: string }).body;
    expect(body.split("\n\n").sort()).toEqual(Array.from({ length: n }, (_, i) => `줄 ${i}`));
    expect(naps.length).toBeGreaterThan(0); // 정말로 겹쳐 줄을 섰다
    const { out: adds } = await quickNaps(() => Promise.all(Array.from({ length: n }, (_, i) => send(at, { op: "add", ref: db.id, row: { title: `행 ${i}`, values: { 열쇠: "같은 값" } } }))));
    expect(adds.filter((a) => !a.error)).toHaveLength(1);
    expect(adds.filter((a) => a.error).every((a) => /고유한데/.test(a.error!))).toBe(true);
    expect(((await send(at, { op: "rows", ref: db.id })).json as { rows: unknown[] }).rows).toHaveLength(1);
  }, 60_000);

  it("Notion에서 손으로 고쳐 고유 칸 값이 둘이 되면 읽기가 실패한다(소리 없이 둘을 두지 않는다)", async () => {
    const at = atOf();
    const top = (await send(at, { op: "addDoc", parent: null, title: "집", body: "" })).json as { id: string };
    const db = (await send(at, { op: "addDoc", parent: top.id, title: "표", body: "" })).json as { id: string };
    await send(at, { op: "addFields", ref: db.id, fields: [{ name: "열쇠", type: "rich_text", unique: true }] });
    await send(at, { op: "add", ref: db.id, row: { title: "가", values: { 열쇠: "ㄱ" } } });
    const b = (await send(at, { op: "add", ref: db.id, row: { title: "나", values: { 열쇠: "ㄴ" } } })).json as { id: string };
    const page = [...fake.pages.values()].find((p) => p.properties["dna id"]?.rich_text?.[0]?.text.content === b.id)!;
    page.properties["값"] = { rich_text: [{ type: "text", text: { content: JSON.stringify({ 열쇠: "ㄱ" }) } }] };
    for (const op of ["rows", "read"]) expect((await send(at, { op, ref: db.id })).error).toMatch(/고유한데 값 "ㄱ"인 행이 둘이에요/);
    expect((await send(at, { op: "add", ref: db.id, row: { title: "다", values: { 열쇠: "ㄷ" } } })).error).toMatch(/둘이에요/);
  });

  it("멈춘 세션이 남긴 3분 넘어 보이는 잠금 줄은 걷고 쓰고, 그 안의 줄은 기다리다 분명히 실패한다", async () => {
    const at = atOf();
    const top = (await send(at, { op: "addDoc", parent: null, title: "집", body: "" })).json as { id: string };
    const lock = [...fake.blocks.values()].find((b) => b.type === "child_page" && b.parent === at.origin.split("/").pop())!;
    const old = fake.staleLine(lock.id, 4 * 60_000);
    expect((await send(at, { op: "append", row: top.id, text: "됨" })).error).toBeUndefined();
    expect(fake.blocks.get(old.id.replace(/-/g, ""))!.archived).toBe(true);
    // 만든 때를 분 단위로 잘라 3분 안으로 보이는 줄은 실제로 1분 남짓일 수 있어 걷지 않는다.
    // 1분 반 전 줄은 잘려 1분 반~2분 반으로 보여, 기다리는 1.5초를 더해도 3분을 넘지 않는다(2분 전 줄은 분의 끝 초에 돌면 3분을 넘어 흔들렸다)
    fake.staleLine(lock.id, 90_000);
    const r = await NOTION_SOURCE.wire.send(wireAt(at), { op: "append", row: top.id, text: "못 됨" }, 1500);
    expect(r.error).toMatch(/잠금을 \d+초 기다려도 못 받았어요/);
    expect([...fake.blocks.values()].filter((b) => b.parent === lock.id.replace(/-/g, "") && !b.archived)).toHaveLength(1);
  });

  it("요청 한도가 차면 Notion이 준 기다림만큼 쉬고 다시 하고, 그 기다림이 기한을 넘으면 바로 그 수를 말하며 실패한다", async () => {
    const at = atOf();
    const top = (await send(at, { op: "addDoc", parent: null, title: "집", body: "" })).json as { id: string };
    fake.limit.n = 2; fake.limit.after = 1;
    const { out, naps } = await quickNaps(() => send(at, { op: "doc", ref: top.id }));
    expect(out.error).toBeUndefined();
    expect(naps).toEqual([1000, 1000]);
    fake.limit.n = 1; fake.limit.after = 60;
    const t1 = Date.now();
    const r = await send(at, { op: "append", row: top.id, text: "못 쓴 줄" });
    expect(r.error).toMatch(/HTTP 429로 60초 뒤에 다시 하라고 했어요/);
    expect(Date.now() - t1).toBeLessThan(2000);
    expect(fake.limit.n).toBe(0);
    expect(((await send(at, { op: "doc", ref: top.id })).json as { body: string }).body).toBe("");
  }, 20_000);

  it("쪽이 연결에 공유되지 않았거나 키가 틀리면 거절(refused)이고, 자리 모양이 틀리면 닿지 못함이다", async () => {
    expect(await NOTION_SOURCE.wire.send({ where: `${base}/v1/pages/${"0".repeat(32)}`, key: KEY, conf: {} }, { op: "all" }, 5000)).toMatchObject({ refused: true });
    expect(await NOTION_SOURCE.wire.send({ where: atOf().origin, key: "secret_wrong", conf: {} }, { op: "all" }, 5000)).toMatchObject({ refused: true, error: "HTTP 401" });
    expect(await NOTION_SOURCE.wire.send({ where: "/elsewhere", conf: {} }, { op: "all" }, 0)).toMatchObject({ unreached: true });
    expect(() => notionStore({ where: "x", conf: {} }, 0)).toThrow();
  });

  it("원천 길이 입구 스크립트에 옮겨 실려 그대로 돈다(가짜 Notion이 같은 프로세스라 자식은 기다리며 돌린다)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-notion-"));
    const script = join(dir, "probe.mjs");
    const at = atOf();
    writeFileSync(script, [
      embedFunctions([...wireFunctions(NOTION_SOURCE.wire)]),
      wireRuntime(NOTION_SOURCE.wire),
      `const at = ${JSON.stringify(wireAt(at))};`,
      `const top = await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0);`,
      `const db = wire.addedOf((await wire.send(at, { op: "addDoc", parent: top.json.id, title: "메모리", body: "" }, 0)).json);`,
      `await wire.send(at, wire.addFieldsCall(db, [{ name: "상태", type: "select", options: ["씀"] }]), 0);`,
      `await wire.send(at, wire.addCall(db, { title: "한 줄", values: { 상태: "씀" } }), 0);`,
      `const found = wire.rowsOf((await wire.send(at, wire.rowsCall(db, { 상태: "씀" }), 0)).json);`,
      `console.log(JSON.stringify({ keyNeeded: wire.keyNeeded(), found: found.map((r) => r.title) }));`,
    ].join("\n"));
    const r = await promisify(execFile)(process.execPath, [script], { encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(JSON.parse(r.stdout)).toEqual({ keyNeeded: true, found: ["한 줄"] });
  });
});

// 진짜 Notion으로 동시 쓰기 재기: NEURON_NOTION_LIVE_PAGE(쪽 id·주소)와 NEURON_NOTION_KEY를 주면 P개 프로세스(NEURON_NOTION_LIVE_P, 기본 5)가
// 같은 글에 K번씩(NEURON_NOTION_LIVE_K, 기본 4) 덧붙이고 같은 고유 값 행을 하나씩 더한다. 걸린 때·실패·HTTP 답 수를 내고(console), 잃은 줄·겹친 줄·겹친 고유 행이 0인지 본다.
// 기다림은 NEURON_NOTION_LIVE_WAIT_MS(기본 원천 길과 같은 30초). 잰 수는 docs/new-org.md 4장(2026-11-20 처음 잼, 대화 76bf7680a066959c2b71)
const LIVE = process.env.NEURON_NOTION_LIVE_PAGE && process.env.NEURON_NOTION_KEY ? { origin: notionOriginOf(process.env.NEURON_NOTION_LIVE_PAGE), key: process.env.NEURON_NOTION_KEY } : null;
describe.runIf(LIVE)("Notion 원천(진짜 Notion, 동시 쓰기 재기)", () => {
  it("여러 프로세스가 같은 글에 덧붙이고 같은 고유 값을 넣어도 잃은 줄·겹친 줄·겹친 고유 행이 없다 @intent principle:data.no-loss@2", async () => {
    const P = Number(process.env.NEURON_NOTION_LIVE_P ?? 5), K = Number(process.env.NEURON_NOTION_LIVE_K ?? 4), WAIT = Number(process.env.NEURON_NOTION_LIVE_WAIT_MS ?? 30_000);
    if (!LIVE!.origin) throw new Error("NEURON_NOTION_LIVE_PAGE가 Notion 쪽 id·주소가 아니에요");
    const at = { where: LIVE!.origin, key: LIVE!.key, conf: {} };
    const must = async (c: Record<string, unknown> & { op: string }) => { const r = await NOTION_SOURCE.wire.send(at, c, 120_000); if (r.error) throw new Error(r.error); return r.json as { id: string }; };
    const top = await must({ op: "addDoc", parent: null, title: `동시 쓰기 재기 ${new Date().toISOString()} P${P} K${K}`, body: "" });
    const doc = await must({ op: "addDoc", parent: top.id, title: "덧붙일 글", body: "" });
    const db = await must({ op: "addDoc", parent: top.id, title: "고유 칸 표", body: "" });
    await must({ op: "addFields", ref: db.id, fields: [{ name: "열쇠", type: "rich_text", unique: true }] });
    const dir = mkdtempSync(join(tmpdir(), "dna-notion-live-"));
    const t0 = Date.now();
    const runs = await Promise.all(Array.from({ length: P }, async (_, p) => {
      const script = join(dir, `w${p}.mjs`);
      writeFileSync(script, [
        embedFunctions(wireFunctions(NOTION_SOURCE.wire)),
        wireRuntime(NOTION_SOURCE.wire),
        `const statuses = {}, ops = [], real = globalThis.fetch;`,
        `globalThis.fetch = async (...a) => { const r = await real(...a); statuses[r.status] = (statuses[r.status] ?? 0) + 1; return r; };`,
        `const at = ${JSON.stringify({ where: at.where, conf: {} })}; at.key = process.env.NEURON_NOTION_KEY;`,
        `const timed = async (name, call) => { const t = Date.now(); const r = await wire.send(at, call, ${WAIT}); ops.push({ name, ms: Date.now() - t, error: r.error ?? null }); };`,
        `for (let i = 0; i < ${K}; i++) await timed("append", { op: "append", row: ${JSON.stringify(doc.id)}, text: "일꾼 ${p} 줄 " + i });`,
        `await timed("add", { op: "add", ref: ${JSON.stringify(db.id)}, row: { title: "일꾼 ${p}", values: { 열쇠: "같은 값" } } });`,
        `console.log(JSON.stringify({ ops, statuses }));`,
      ].join("\n"));
      const r = await promisify(execFile)(process.execPath, [script], { encoding: "utf8", env: process.env });
      return JSON.parse(r.stdout) as { ops: { name: string; ms: number; error: string | null }[]; statuses: Record<string, number> };
    }));
    const wallMs = Date.now() - t0;
    const ops = runs.flatMap((r) => r.ops);
    const http: Record<string, number> = {};
    for (const r of runs) for (const [s, n] of Object.entries(r.statuses)) http[s] = (http[s] ?? 0) + n;
    const lines = ((await NOTION_SOURCE.wire.send(at, { op: "doc", ref: doc.id }, 120_000)).json as { body: string }).body.split("\n\n").filter(Boolean);
    const rows = await NOTION_SOURCE.wire.send(at, { op: "rows", ref: db.id }, 120_000);
    const ms = (name: string) => { const xs = ops.filter((o) => o.name === name).map((o) => o.ms).sort((a, b) => a - b); return { p50: xs[Math.floor(xs.length / 2)], max: xs.at(-1) }; };
    const wrote = ops.filter((o) => o.name === "append" && !o.error).length;
    const failed = ops.filter((o) => o.error && !/고유한데/.test(o.error)).map((o) => o.name + ": " + o.error);
    console.log(JSON.stringify({ P, K, WAIT, wallMs, append: { ...ms("append"), wrote, of: P * K }, add: { ...ms("add"), ok: ops.filter((o) => o.name === "add" && !o.error).length }, failed, http }, null, 1));
    // 성공한 덧붙이기는 모두 글에 있고, 글엔 성공한 것만 한 번씩 있다(잃지 않고 겹치지 않는다)
    expect(lines.length).toBe(wrote);
    expect(new Set(lines).size).toBe(lines.length);
    // 고유 값 행은 성공한 더하기 수와 같고 하나를 넘지 않는다(실패한 세션은 분명히 실패했다). 몇 개가 성공하는지는 Notion의 요청 한도에 달려 재기로만 본다
    expect(rows.error).toBeUndefined();
    const added = ops.filter((o) => o.name === "add" && !o.error).length;
    expect((rows.json as { rows: unknown[] }).rows).toHaveLength(added);
    expect(added).toBeLessThanOrEqual(1);
  }, 900_000);
});
