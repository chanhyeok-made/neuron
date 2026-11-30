/** 원천 종류 하나(ikie)의 HTTP 어댑터(구현 예): 데이터베이스 문서는 행마다 다시 읽어 칸 이름·선택지 이름으로, 관계는 가리킨 행의 값과 함께. 제안함 읽기·닫기 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONCURRENCY } from "./http";
import { httpDocSource, httpProposals } from "./ikie-http";
import { IKIE_DEFAULTS, withRowsPath } from "../../source/adapters/ikie-kind";
import { keySpaceOf } from "../domain/key-shape";

const f = (id: string, name: string, type: string, extra: object = {}) => ({ id, name, type, required: false, unique: false, noDecrease: false, options: [], ...extra });
const DB = [f("fi", "id", "text"), f("fk", "종류", "select", { options: [{ id: "o1", name: "규칙" }] }), f("fr", "판", "number"), f("fc", "걸리는 개념", "relation")];
const PRINCIPLES = [f("pi", "id", "text")];
const DOCS: Record<string, object> = {
  db: { title: "규칙", body: "머리말", revision: 4, database: { view: "page", fields: DB }, children: [{ id: "r1" }, { id: "note" }] },
  r1: { title: "하나", body: "설명", revision: 2, row: { databaseId: "db", fields: DB, values: { fi: "rule:a", fk: "o1", fr: 3, fc: ["c1"] } }, children: [] },
  c1: { title: "개념", body: "", revision: 1, row: { databaseId: "other", fields: PRINCIPLES, values: { pi: "concept:x" } }, children: [] },
  note: { title: "칸 없는 하위", body: "", revision: 1, children: [] },
  plain: { title: "글", body: "글만", revision: 7, children: [], parentId: "top" },
  // 프로젝트 DB(.dna)의 행이면서 그 자체로 데이터베이스인 부분: 위 문서를 못 읽는 키도 제 행 값(종류)은 본다
  part: { title: "규칙 · demo", body: "", revision: 1, parentId: "home", database: { view: "page", fields: DB }, row: { databaseId: "home", fields: [f("hk", "종류", "select", { options: [{ id: "h1", name: "규칙" }] }), f("hn", "이름", "text")], values: { hk: "h1", hn: "demo" } }, children: [] },
};

afterEach(() => vi.unstubAllGlobals());

describe("httpDocSource", () => {
  it("글 문서는 글·판, 데이터베이스는 칸과 행(칸 이름, 선택지 이름, 관계는 가리킨 행의 값)", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string> }) => {
      const id = url.split("/").pop()!;
      seen.push(id);
      expect(init.headers["x-key"]).toBe("k");
      return DOCS[id] ? new Response(JSON.stringify(DOCS[id])) : new Response("", { status: 404 });
    });
    const src = httpDocSource({ origin: "https://ikie.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" }, "https://ikie.test", "k");
    expect(await src.read("plain")).toEqual({ ok: true, title: "글", body: "글만", revision: 7, children: [], parent: "top" });
    const r = await src.read("db");
    expect(r).toEqual({ ok: true, title: "규칙", body: "머리말", revision: 4, fields: DB.map(({ id: _, options, ...x }) => (x.type === "select" ? { ...x, options: options.map((o) => (o as { name: string }).name) } : x)),
      rows: [{ id: "r1", title: "하나", body: "설명", revision: 2, values: { id: "rule:a", 종류: "규칙", 판: 3, "걸리는 개념": [{ id: "c1", title: "개념", values: { id: "concept:x" } }] } }], pages: 1 });
    expect(await src.read("none")).toEqual({ ok: false, error: "HTTP 404" });
    expect(seen.filter((x) => x === "db")).toHaveLength(1);
    expect(await src.read("part", { rows: false })).toMatchObject({ ok: true, parent: "home", row: { 종류: "규칙", 이름: "demo" } });
  });

  it("관계가 가리킨 행을 못 읽으면 값을 비우고 까닭을 남긴다: 키가 못 봄(404·403)과 원천이 늦음(5xx)을 가른다", async () => {
    const docs: Record<string, object> = {
      db: { title: "규칙", body: "", revision: 1, database: { view: "page", fields: DB }, children: [{ id: "r1" }] },
      r1: { title: "하나", body: "", revision: 1, row: { databaseId: "db", fields: DB, values: { fi: "rule:a", fk: "o1", fr: 1, fc: ["hidden", "slow", "page"] } }, children: [] },
      page: { title: "그냥 글", body: "", revision: 1, children: [] },
    };
    vi.stubGlobal("fetch", async (url: string) => { const id = url.split("/").pop()!; return docs[id] ? new Response(JSON.stringify(docs[id])) : new Response("", { status: id === "slow" ? 503 : 404 }); });
    const src = httpDocSource({ origin: "https://ikie.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" }, "https://ikie.test", "k");
    const r = await src.read("db");
    expect(r.ok && r.rows?.[0]?.values["걸리는 개념"]).toEqual([
      { id: "hidden", title: "", values: {}, unread: { error: "HTTP 404" } },
      { id: "slow", title: "", values: {}, unread: { error: expect.stringContaining("HTTP 503"), cause: "network" } },
      { id: "page", title: "그냥 글", values: {}, unread: { error: "데이터베이스의 행이 아니에요" } },
    ]);
  });

  it("키 자신(agent/key)은 한 번만 받아 남은 날과 문서를 쓰는 단 하나의 공간을 준다(없거나 여럿이면 주지 않는다)", async () => {
    const answers = [{ daysLeft: 30, access: { spaces: [{ id: "prod", docs: "write" }, { id: "ro", docs: "read" }] } }, { daysLeft: null, access: { spaces: [{ id: "a", docs: "write" }, { id: "b", docs: "write" }] } }];
    let calls = 0;
    for (const a of answers) {
      vi.stubGlobal("fetch", async () => { calls++; return new Response(JSON.stringify(a)); });
      const src = httpDocSource({ origin: "https://ikie.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" }, "https://ikie.test", "k");
      const [left, view] = await Promise.all([src.daysLeft!(), src.whoami!()]);
      const space = view?.ok ? keySpaceOf(view.key) : undefined;
      expect([left, space]).toEqual(a === answers[0] ? [30, "prod"] : [null, undefined]);
    }
    expect(calls).toBe(2);
  });

  it("칸 이름은 NFC로: 풀어 쓴 한글(NFD) 칸 이름도 같은 이름으로 읽는다", async () => {
    const nfd = "옮긴 곳".normalize("NFD");
    const fields = [f("fi", "id", "text"), f("fm", nfd, "text")];
    const docs: Record<string, object> = { db: { title: "d", body: "", revision: 1, database: { fields }, children: [{ id: "r" }] }, r: { title: "r", body: "", revision: 1, row: { databaseId: "db", fields, values: { fi: "principle:a", fm: "`principle:b`" } } } };
    vi.stubGlobal("fetch", async (url: string) => new Response(JSON.stringify(docs[url.split("/").pop()!])));
    const r = await httpDocSource({ origin: "https://ikie.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" }, "https://ikie.test", "k").read("db");
    expect(r.ok && r.rows?.[0]?.values["옮긴 곳"]).toBe("`principle:b`");
    expect(r.ok && r.fields?.map((x) => x.name)).toEqual(["id", "옮긴 곳"]);
  });

  it("행은 같이 받되 동시 요청은 상한(CONCURRENCY)까지, 행 차례는 그대로", async () => {
    const n = 30;
    const fields = [f("fi", "id", "text")];
    const docs: Record<string, object> = { db: { title: "d", body: "", revision: 1, database: { fields }, children: Array.from({ length: n }, (_, i) => ({ id: `r${i}` })) } };
    for (let i = 0; i < n; i++) docs[`r${i}`] = { title: `t${i}`, body: "", revision: 1, row: { databaseId: "db", fields, values: { fi: `rule:a${i}` } } };
    let now = 0, peak = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      now++; peak = Math.max(peak, now);
      // 늦게 부른 행이 먼저 끝나게: 차례는 답이 온 차례가 아니라 children 차례여야 한다
      const id = url.split("/").pop()!;
      await new Promise((r) => setTimeout(r, id === "db" ? 1 : 20 - (Number(id.slice(1)) % 20)));
      now--;
      return new Response(JSON.stringify(docs[id]));
    });
    const r = await httpDocSource({ origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" }, "https://o", "k").read("db");
    expect(r.ok && r.rows?.map((x) => x.title)).toEqual(Array.from({ length: n }, (_, i) => `t${i}`));
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(CONCURRENCY);
  });

  it("못 받은 행이 있으면 children 차례로 처음 것을 알린다", async () => {
    const fields = [f("fi", "id", "text")];
    const docs: Record<string, object> = { db: { title: "d", body: "", revision: 1, database: { fields }, children: [{ id: "ok" }, { id: "gone1" }, { id: "gone2" }] }, ok: { title: "o", body: "", revision: 1, row: { databaseId: "db", fields, values: {} } } };
    vi.stubGlobal("fetch", async (url: string) => { const d = docs[url.split("/").pop()!]; return d ? new Response(JSON.stringify(d)) : new Response("", { status: 404 }); });
    expect(await httpDocSource({ origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" }, "https://o", "k").read("db")).toEqual({ ok: false, error: "행 gone1: HTTP 404" });
  });

  it("200인데 몸이 JSON이 아니면(앞단의 HTML·잘린 몸) 던지지 않고 잠깐(network) 실패: 받아 둔 사본·지시 글을 지우지 않는다", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>gateway</html>", { headers: { "content-type": "text/html" } }));
    expect(await httpDocSource({ origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" }, "https://o", "k").read("db")).toMatchObject({ ok: false, cause: "network", error: expect.stringContaining("JSON이 아니에요(HTTP 200, text/html)") });
    vi.stubGlobal("fetch", async () => new Response("null"));
    expect(await httpDocSource({ origin: "https://o", docPath: "/d/{id}", header: "k", keyEnv: "K" }, "https://o", "k").read("db")).toMatchObject({ ok: false, error: expect.stringContaining("모양이 달라요") });
  });
});

describe("지금 읽기(fresh)", () => {
  it("fresh는 이 실행에서 앞서 읽은 문서·행을 쓰지 않고 다시 받는다: 쓴 뒤 다시 읽으면 쓴 값이 온다(review F23)", async () => {
    let rev = 1;
    const fields = [f("fi", "id", "text")];
    const doc = (id: string) => id === "db" ? { title: "d", body: `머리${rev}`, revision: rev, database: { fields }, children: [{ id: "r" }] }
      : id === "r" ? { title: "r", body: `행${rev}`, revision: rev, row: { databaseId: "db", fields, values: { fi: "rule:a" } } }
      : { title: "글", body: `글${rev}`, revision: rev };
    vi.stubGlobal("fetch", async (url: string) => new Response(JSON.stringify(doc(url.split("/").pop()!))));
    const src = httpDocSource({ origin: "https://ikie.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" }, "https://ikie.test", "k");
    expect(await src.read("plain", { fresh: true })).toMatchObject({ revision: 1 });
    expect(await src.read("db")).toMatchObject({ revision: 1, rows: [{ body: "행1" }] });
    rev = 2;
    // fresh가 아니면 같은 실행에서는 앞서 받은 것을 나눠 쓴다
    expect(await src.read("plain")).toMatchObject({ revision: 1 });
    expect(await src.read("plain", { fresh: true })).toMatchObject({ revision: 2, body: "글2" });
    expect(await src.read("db", { fresh: true })).toMatchObject({ revision: 2, rows: [{ body: "행2", revision: 2 }] });
  });
  it("한 번에 받는 길이 있어도 fresh면 행을 새로 받은 것으로 바꾼다", async () => {
    let rev = 1;
    const fields = [f("fi", "id", "text")];
    vi.stubGlobal("fetch", async (u: string | URL) => {
      const url = new URL(String(u));
      if (url.pathname === "/d/db") return new Response(JSON.stringify({ title: "d", body: "", revision: rev, database: { fields }, children: [{ id: "r" }] }));
      if (url.pathname === "/d/db/rows") return new Response(JSON.stringify({ rows: [{ id: "r", title: "r", body: `행${rev}`, revision: rev, values: { fi: "rule:a" } }] }));
      return new Response("", { status: 404 });
    });
    const src = httpDocSource({ origin: "https://o", docPath: "/d/{id}", rowsPath: "/d/{id}/rows?body=true", header: "k", keyEnv: "K" }, "https://o", "k");
    expect(await src.read("db")).toMatchObject({ rows: [{ body: "행1" }] });
    rev = 2;
    expect(await src.read("db", { fresh: true })).toMatchObject({ revision: 2, rows: [{ body: "행2" }] });
  });
});

describe("한 번에 읽는 길(rowsPath)", () => {
  const fields = [f("fi", "id", "text"), f("fc", "걸리는 개념", "relation")];
  const db = { title: "d", body: "머리", revision: 3, database: { fields }, children: [{ id: "r2" }, { id: "note" }, { id: "r1" }] };
  const bulkRows = [
    { id: "r1", title: "하나", body: "본1", revision: 1, values: { fi: "rule:a", fc: ["r2"] } },
    { id: "r2", title: "둘", body: "본2", revision: 2, values: { fi: "rule:b" } },
  ];
  const cfg = { origin: "https://o", docPath: "/d/{id}", rowsPath: "/d/{id}/rows?body=true", header: "k", keyEnv: "K" };
  it("데이터베이스의 행을 쪽으로 한 번에 받아 행마다 요청하지 않고, 차례는 children 그대로", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (u: string | URL) => {
      const url = new URL(String(u));
      seen.push(url.pathname + url.search);
      if (url.pathname === "/d/db") return new Response(JSON.stringify(db));
      if (url.pathname === "/d/db/rows") {
        expect(url.searchParams.get("body")).toBe("true");
        // 두 쪽으로 나눠 준다
        const first = !url.searchParams.get("cursor");
        return new Response(JSON.stringify(first ? { rows: [bulkRows[0]], next: "c2" } : { rows: [bulkRows[1]] }));
      }
      if (url.pathname === "/d/note") return new Response(JSON.stringify({ title: "칸 없는 하위", body: "", revision: 1 }));
      return new Response("", { status: 404 });
    });
    const r = await httpDocSource(cfg, "https://o", "k").read("db");
    expect(r.ok && r.rows?.map((x) => [x.id, x.body, x.revision])).toEqual([["r2", "본2", 2], ["r1", "본1", 1]]);
    // 관계는 받은 행에서 잇는다
    expect(r.ok && r.rows?.[1]?.values["걸리는 개념"]).toEqual([{ id: "r2", title: "둘", values: { id: "rule:b" } }]);
    expect(seen.filter((x) => x.startsWith("/d/db/rows"))).toHaveLength(2);
    // 칸 없는 하위 페이지(note)만 행마다 읽는다(행인지 모르니까)
    expect(seen.filter((x) => /^\/d\/(r1|r2)$/.test(x))).toEqual([]);
  });
  it("길이 없거나(404) 본문·판이 없는 답이면 행마다 받는다", async () => {
    for (const rows of [null, [{ id: "r1", title: "하나", values: {} }]]) {
      vi.stubGlobal("fetch", async (u: string | URL) => {
        const url = new URL(String(u));
        if (url.pathname === "/d/db") return new Response(JSON.stringify(db));
        if (url.pathname === "/d/db/rows") return rows ? new Response(JSON.stringify({ rows })) : new Response("", { status: 404 });
        const one = bulkRows.find((x) => `/d/${x.id}` === url.pathname);
        return one ? new Response(JSON.stringify({ title: one.title, body: one.body, revision: one.revision, row: { databaseId: "db", fields, values: one.values } })) : new Response(JSON.stringify({ title: "n", body: "", revision: 1 }));
      });
      const r = await httpDocSource(cfg, "https://o", "k").read("db");
      expect(r.ok && r.rows?.map((x) => x.id)).toEqual(["r2", "r1"]);
    }
  });
});

/**
 * 고칠 수 있나·공간을 바뀌었나 묻는 길의 답에서: 다시 띄울 때 문서마다 받던 키 문서 답(GET /api/v1/docs/{id}, 8번 0.75~0.97초)을 표 묻기 한 번에 싣는다(2026-11-26 대화 56be89deb4e207daa3f5)
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1
 */
describe("고칠 수 있나·공간(바뀌었나 묻는 길과 함께)", () => {
  const cfg = { origin: "https://ikie.test", docPath: IKIE_DEFAULTS.docPath, header: "x-key", keyEnv: "KEY" };
  /** 원천 흉내: doc-revisions?stamp=1은 문서마다 표·공간·고칠 수 있나(meta=false면 옛 모양), /api/v1/docs/{id}는 키 문서 답 */
  function fake(meta: boolean | "editable" = true) {
    const asked: string[][] = [];
    const byDoc: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      const u = new URL(String(input));
      if (u.pathname === "/api/v1/agent/doc-revisions") {
        const ids = u.searchParams.getAll("id");
        asked.push(ids);
        return new Response(JSON.stringify({ docs: ids.filter((i) => i !== "hidden").map((id) => ({ id, revision: 1, stamp: `s-${id}`, ...(meta === "editable" ? { editable: id !== "ro" } : meta ? { spaceId: id === "loose" ? null : "sp", editable: id !== "ro" } : {}) })) }));
      }
      const id = decodeURIComponent(u.pathname.split("/").pop()!);
      byDoc.push(id);
      return id === "hidden" ? new Response("", { status: 404 }) : new Response(JSON.stringify({ editable: id !== "ro", spaceId: "doc-sp" }));
    });
    return { asked, byDoc };
  }

  it("같은 차례에 물은 문서들은 요청 하나로 받고 문서 길로 묻지 않는다", async () => {
    const { asked, byDoc } = fake();
    const src = httpDocSource(cfg, "https://ikie.test", "k");
    const got = await Promise.all([src.writable!("a"), src.writable!("ro"), src.space!("a"), src.space!("loose"), src.writable!("a")]);
    expect(got).toEqual([true, false, "sp", undefined, true]);
    expect(asked).toEqual([["a", "ro", "loose"]]);
    expect(byDoc).toEqual([]);
  });

  it("표를 묻는 중이면 그 답을 쓴다(따로 묻지 않는다)", async () => {
    const { asked, byDoc } = fake();
    const src = httpDocSource(cfg, "https://ikie.test", "k");
    const stamps = src.stamps!(["a", "b"]);
    expect([await src.writable!("b"), await src.space!("a")]).toEqual([true, "sp"]);
    expect((await stamps)?.get("a")).toEqual({ stamp: "s-a", writable: true, space: "sp" });
    expect(asked).toEqual([["a", "b"]]);
    expect(byDoc).toEqual([]);
  });

  it("답에 없는 문서·고칠 수 있나가 없는 옛 답·못 받은 답이면 문서 길로 묻는다", async () => {
    const { byDoc } = fake(false);
    const src = httpDocSource(cfg, "https://ikie.test", "k");
    expect(await Promise.all([src.writable!("a"), src.space!("a")])).toEqual([true, "doc-sp"]);
    expect(byDoc).toEqual(["a"]);
    const two = fake();
    const again = httpDocSource(cfg, "https://ikie.test", "k");
    expect(await again.writable!("hidden")).toBeUndefined();
    expect(two.byDoc).toEqual(["hidden"]);
    vi.stubGlobal("fetch", async (input: string | URL) => (new URL(String(input)).pathname.includes("doc-revisions") ? new Response("", { status: 503 }) : new Response(JSON.stringify({ editable: false, spaceId: "doc-sp" }))));
    expect(await httpDocSource(cfg, "https://ikie.test", "k").writable!("x")).toBe(false);
  });

  it("표 답에 고칠 수 있나만 오고 공간이 없으면 둘 다 문서 길로 묻는다(공간을 빈 것으로 읽지 않는다)", async () => {
    const { asked, byDoc } = fake("editable");
    const src = httpDocSource(cfg, "https://ikie.test", "k");
    expect(await Promise.all([src.writable!("a"), src.space!("a")])).toEqual([true, "doc-sp"]);
    expect(asked).toEqual([["a"]]);
    expect(byDoc).toEqual(["a"]);
  });

  it("다른 문서 길을 적은 원천은 바뀌었나 묻는 길을 짐작하지 않는다(문서 길로만)", async () => {
    const { asked, byDoc } = fake();
    const src = httpDocSource({ ...cfg, docPath: "/docs/{id}" }, "https://ikie.test", "k");
    expect(await src.writable!("a")).toBe(true);
    expect(asked).toEqual([]);
    expect(byDoc).toEqual(["a"]);
  });
});

describe("withRowsPath(선언에 한 번에 읽는 길 더하기)", () => {
  const P = "/api/v1/agent/docs/{id}";
  it("docPath 바로 뒤에 더하고, 이미 있으면 그대로", () => {
    expect(withRowsPath(`source: { origin: "https://o", docPath: "${P}", header: "x" }`, P, "/r")).toBe(`source: { origin: "https://o", docPath: "${P}", rowsPath: "/r", header: "x" }`);
    expect(withRowsPath(`source: { docPath: '${P}' }`, P, "/r")).toBe(`source: { docPath: '${P}', rowsPath: "/r" }`);
    const has = `source: { docPath: "${P}", rowsPath: "/x" }`;
    expect(withRowsPath(has, P, "/r")).toBe(has);
    expect(withRowsPath(`source: { docPath: "/other" }`, P, "/r")).toBe(`source: { docPath: "/other" }`);
  });
});

describe("httpProposals 제안 본문 읽기", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("제안 하나의 메모와 링크를 읽는다", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ details: { notes: "무엇: …" }, links: [{ url: "https://x.test/1", title: "스레드" }] })));
    expect(await httpProposals("https://ikie.test", "k").read!("a")).toEqual({ ok: true, notes: "무엇: …", links: [{ url: "https://x.test/1", title: "스레드" }] });
  });
});

describe("httpProposals 제안함 읽기·닫기", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("제안함 안의 끝내지 않은 것만 읽고, 닫기는 결과 한 줄과 함께 끝낸다", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: { method?: string; body?: string }) => {
      seen.push([init?.method ?? "GET", url, init?.body ? JSON.parse(init.body) : null]);
      return url.endsWith("/inside") ? new Response(JSON.stringify({ children: [{ id: "a", title: "남음", status: "todo" }, { id: "b", title: "끝남", status: "done" }] })) : new Response(JSON.stringify({ ok: true }));
    });
    const p = httpProposals("https://ikie.test", "k");
    expect(await p.open!("box")).toEqual({ ok: true, items: [{ id: "a", title: "남음" }] });
    expect(await p.close!("a", "#164로 고침")).toEqual({ ok: true });
    expect(seen).toEqual([["GET", "https://ikie.test/api/v1/items/box/inside", null], ["POST", "https://ikie.test/api/v1/items/a/done", { done: true, note: "#164로 고침" }]]);
  });
});
