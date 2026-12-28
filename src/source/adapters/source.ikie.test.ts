/**
 * 원천 포트(Source) 계약(__fixtures__/source-contract)을 ikie HTTP 어댑터로 돌린다.
 * ikie는 바깥 없이 그 공개 API(문서 읽기·쓰기 길)를 흉내 낸 가짜 fetch 위에서 돌린다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ikieHttpSource } from "./ikie";
import { sourceContract } from "./__fixtures__/source-contract";

/** ikie 공개 API 흉내: 문서(제목·글·판·위 문서), 칸(id·선택지 id), 데이터베이스 아래 문서는 행(값은 칸 id → 값, 선택은 선택지 id) */
function fakeIkie() {
  type Field = { id: string; name: string; type: string; required: boolean; unique: boolean; noDecrease: boolean; options: { id: string; name: string }[] };
  type Doc = { title: string; body: string; revision: number; parentId: string | null; fields?: Field[]; values: Record<string, unknown> };
  const docs = new Map<string, Doc>([["home", { title: ".dna", body: "", revision: 1, parentId: null, values: {} }]]);
  let n = 0;
  const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  /** 칸 이름 → 칸 id, 선택지 이름 → 선택지 id(ikie는 이름으로 받는다) */
  const stored = (db: string | null, values: Readonly<Record<string, unknown>> = {}) => {
    const fields = (db && docs.get(db)?.fields) || [];
    return Object.fromEntries(Object.entries(values).flatMap(([name, v]) => {
      const f = fields.find((x) => x.name === name);
      if (!f) return [];
      return [[f.id, f.type === "select" ? f.options.find((o) => o.name === v)?.id ?? v : v]];
    }));
  };
  const create = (parentId: string, b: { title: string; body?: string; values?: Record<string, unknown> }) => {
    if (!docs.has(parentId)) return json({ error: "not_found" }, 404);
    const id = `${(++n).toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`;
    docs.set(id, { title: b.title, body: b.body ?? "", revision: 1, parentId, values: stored(parentId, b.values) });
    return json({ id });
  };
  const fetch = async (input: string | URL, init?: RequestInit): Promise<Response> => {
    const u = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const read = u.pathname.match(/^\/d\/([^/]+)$/);
    if (method === "GET" && read) {
      const d = docs.get(decodeURIComponent(read[1]!));
      if (!d) return json({ error: "not_found" }, 404);
      const id = decodeURIComponent(read[1]!);
      const up = d.parentId ? docs.get(d.parentId) : undefined;
      return json({ title: d.title, body: d.body, revision: d.revision, parentId: d.parentId, children: [...docs].filter(([, x]) => x.parentId === id).map(([c]) => ({ id: c })), ...(d.fields ? { database: { fields: d.fields } } : {}), ...(up?.fields ? { row: { databaseId: d.parentId, fields: up.fields, values: d.values } } : {}) });
    }
    if (method === "POST" && u.pathname === "/api/v1/docs") return create(body.parentId, body);
    const m = u.pathname.match(/^\/api\/v1\/docs\/([^/]+)(?:\/(children|values|append|fields))?$/);
    const d = m ? docs.get(decodeURIComponent(m[1]!)) : undefined;
    if (!m || !d) return json({ error: "not_found" }, 404);
    const id = decodeURIComponent(m[1]!);
    if (method === "POST" && m[2] === "children") return create(id, body);
    if (method === "PATCH" && m[2] === "values") { Object.assign(d.values, stored(d.parentId, body.values)); d.revision++; return json({}); }
    if (method === "POST" && m[2] === "append") { d.body = d.body ? `${d.body}\n\n${body.text}` : body.text; d.revision++; return json({}); }
    if (method === "PUT" && m[2] === "fields") {
      for (const f of body.fields as { name: string; type: string; required?: boolean; options?: { name: string }[] }[]) {
        const have = (d.fields ??= []).find((h) => h.name === f.name);
        const opts = (f.options ?? []).map((o) => o.name);
        if (have) { for (const o of opts) if (!have.options.some((x) => x.name === o)) have.options.push({ id: `opt-${++n}`, name: o }); continue; }
        d.fields.push({ id: `f-${++n}`, name: f.name, type: f.type, required: !!f.required, unique: false, noDecrease: false, options: opts.map((o) => ({ id: `opt-${++n}`, name: o })) });
      }
      return json({});
    }
    if (method === "PATCH" && !m[2]) {
      if (body.revision !== d.revision) return json({ error: "revision_conflict" }, 409);
      if (body.title !== undefined) d.title = body.title;
      if (body.body !== undefined) d.body = body.body;
      d.revision++;
      return json({});
    }
    return json({ error: "unknown_route" }, 400);
  };
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

sourceContract("ikie", () => {
  vi.stubGlobal("fetch", fakeIkie());
  return { source: ikieHttpSource({ origin: "https://ikie.test", key: "k", read: { docPath: "/d/{id}", header: "x-key" } }), home: "home" };
}, true);

describe("ikie 바뀌었나 묻기(stamps)", () => {
  it("id를 20개씩 붙여 함께 묻고, 표가 없으면 null, 답에 없는 문서는 빼고, 한 쪽도 못 받으면 undefined", async () => {
    const asked: string[][] = [];
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input));
      expect(`${u.pathname}?stamp=${u.searchParams.get("stamp")}`).toBe("/api/v1/agent/doc-revisions?stamp=1");
      expect(new Headers(init?.headers).get("x-key")).toBe("k");
      const ids = u.searchParams.getAll("id");
      asked.push(ids);
      return new Response(JSON.stringify({ docs: ids.filter((i) => i !== "gone").map((id) => ({ id, revision: 1, stamp: id === "page" ? null : `s-${id}` })) }), { status: 200 });
    });
    const s = ikieHttpSource({ origin: "https://ikie.test", key: "k", read: { docPath: "/d/{id}", header: "x-key", stampsPath: "/api/v1/agent/doc-revisions?stamp=1" } });
    const ids = [...Array.from({ length: 21 }, (_, i) => `db${i}`), "page", "gone"];
    const got = await s.stamps!(ids);
    expect(asked.map((x) => x.length)).toEqual([20, 3]);
    expect(got?.get("db0")).toEqual({ stamp: "s-db0" });
    expect(got?.get("db20")).toEqual({ stamp: "s-db20" });
    expect(got?.get("page")).toEqual({ stamp: null });
    expect(got?.has("gone")).toBe(false);
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
    expect(await s.stamps!(["db0"])).toBeUndefined();
    expect(await ikieHttpSource({ origin: "https://ikie.test", key: "k", read: { docPath: "/d/{id}", header: "x-key" } }).stamps!(["db0"])).toBeUndefined();
  });
});
