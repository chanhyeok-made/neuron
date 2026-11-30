/** ikie 설정 어댑터: 키 자신(GET /api/v1/agent/key)의 권한에서 고를 수 있는 캘린더와 고를 수 없는 넓은 쓰기 권한 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { httpIkieApi } from "./ikie-setup";

afterEach(() => vi.unstubAllGlobals());
const perms = (items: string, docs: string) => ({ items, docs, propose: "none" });

describe("httpIkieApi.calendars", () => {
  it("고른 캘린더는 그대로, 모든 캘린더·공간 모두의 쓰기는 이름만(wide)", async () => {
    vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string> }) => {
      expect(url).toBe("https://ikie.test/api/v1/agent/key");
      expect(init.headers.authorization).toBe("Bearer k");
      return new Response(JSON.stringify({ access: { all: perms("write", "write"), picked: [{ id: "a", name: "Aikie", ...perms("write", "write") }], spaces: [{ id: "s", name: "dna", ...perms("write", "write") }, { id: "r", name: "읽기", ...perms("read", "read") }], account: { docs: "none", tags: "none" } } }));
    });
    expect(await httpIkieApi("https://ikie.test", "k").calendars()).toEqual({ ok: true, calendars: [{ id: "a", name: "Aikie", items: "write", docs: "write" }], wide: ["모든 캘린더", "공간 dna 모두"], space: { can: false, made: null, writable: [{ id: "s", name: "dna" }] }, proposeTo: [], issuer: { all: { items: "write", docs: "write", propose: "none" }, picked: [{ id: "a", items: "write", docs: "write", propose: "none" }], docs: [], makeSpace: null, makeKeys: false } });
  });
  it("개편 앞의 응답(all·spaces 없음)도 읽는다", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ access: { picked: [{ id: "a", name: "Aikie", ...perms("write", "write") }] } })));
    expect(await httpIkieApi("https://ikie.test", "k").calendars()).toEqual({ ok: true, calendars: [{ id: "a", name: "Aikie", items: "write", docs: "write" }], wide: [], space: { can: false, made: null }, proposeTo: [], issuer: { all: null, picked: [{ id: "a", items: "write", docs: "write", propose: "none" }], docs: [], makeSpace: null, makeKeys: false } });
  });
  it("키의 공간 만들기 권한과 이미 만든 공간을 읽는다", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ access: { picked: [], makeSpace: perms("write", "write"), madeSpace: { id: "sp", name: "fresh" } } })));
    expect(await httpIkieApi("https://ikie.test", "k").calendars()).toMatchObject({ ok: true, space: { can: true, made: { id: "sp", name: "fresh" } } });
  });
  it("제안 쓰기가 있는 캘린더·공간 id를 모은다", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ access: { picked: [{ id: "c", name: "DNA", ...perms("none", "read"), propose: "write" }, { id: "a", name: "Aikie", ...perms("write", "write"), propose: "none" }], spaces: [{ id: "s", name: "DNA", ...perms("read", "read"), propose: "write" }] } })));
    expect(await httpIkieApi("https://ikie.test", "k").calendars()).toMatchObject({ ok: true, proposeTo: ["c", "s"] });
  });
});

describe("httpIkieApi 설정 키", () => {
  it("키 만들기(makeKeys)를 받은 키는 mint, 키 자신이 끝나는 때를 읽는다(끝나지 않는 키는 없음)", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ expiresAt: 1825810062988, access: { picked: [], makeKeys: true } })));
    expect(await httpIkieApi("https://ikie.test", "k").calendars()).toMatchObject({ ok: true, issuer: { makeKeys: true }, expiresAt: 1825810062988 });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ expiresAt: null, access: { picked: [] } })));
    expect(await httpIkieApi("https://ikie.test", "k").calendars()).not.toHaveProperty("expiresAt");
  });
  it("설정 키가 고른 문서에 닿지 않으면(403 key_scope, ikie가 만들기 전에 판정) 키를 켤 자리와 ikie의 답을 알린다", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "key_scope", over: ["docs:d1"] }), { status: 403 }));
    expect(await httpIkieApi("https://ikie.test", "setup").mintKey!({ name: "fresh 원천 키", spaceName: "fresh", expiry: 365, calendars: [], space: { items: "write", docs: "write", propose: "none" }, docs: [{ id: "d1", access: "read" }] })).toMatchObject({ ok: false, error: expect.stringMatching(/연결한 도구 › 접근 키.*403.*docs:d1/) });
  });
  it("계정의 키가 상한이면(409 key_limit) 사람이 키를 철회할 일로 알린다", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "key_limit" }), { status: 409 }));
    expect(await httpIkieApi("https://ikie.test", "setup").mintKey!({ name: "fresh 원천 키", spaceName: "fresh", expiry: 365, calendars: [], space: { items: "write", docs: "write", propose: "none" }, docs: [] })).toMatchObject({ ok: false, error: expect.stringMatching(/상한.*철회.*409/) });
  });

  it("설정 키로 프로젝트 키를 만들고(/agent-keys/new) 그 키로 공간을 만들어 비밀과 공간을 돌려준다", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body: string; headers: Record<string, string> }) => {
      seen.push([init.method, url, init.headers.authorization, JSON.parse(init.body)]);
      return url.endsWith("/agent-keys/new") ? new Response(JSON.stringify({ key: { id: "k" }, secret: "ikie_hk_s" })) : new Response(JSON.stringify({ error: null, id: "sp" }));
    });
    const space = { items: "write", docs: "write", propose: "none" };
    const docs = [{ id: "inbox", access: "append" as const }];
    expect(await httpIkieApi("https://ikie.test", "setup").mintKey!({ name: "fresh 원천 키", spaceName: "fresh", expiry: 365, calendars: [{ id: "c", ...space }], space, docs })).toEqual({ ok: true, secret: "ikie_hk_s", space: { id: "sp", name: "fresh" } });
    expect(seen).toEqual([
      ["POST", "https://ikie.test/api/v1/agent-keys/new", "Bearer setup", { name: "fresh 원천 키", expiry: 365, picked: [{ id: "c", ...space }], account: { docs: "none", tags: "none" }, docs, makeSpace: space }],
      ["POST", "https://ikie.test/api/v1/spaces", "Bearer ikie_hk_s", { name: "fresh" }],
    ]);
  });
  it("새 키로 공간을 못 만들면 키 이름과 까닭을 알린다", async () => {
    vi.stubGlobal("fetch", async (url: string) => url.endsWith("/agent-keys/new") ? new Response(JSON.stringify({ key: { id: "k" }, secret: "ikie_hk_s" })) : new Response(JSON.stringify({ error: "limit", id: null })));
    expect(await httpIkieApi("https://ikie.test", "setup").mintKey!({ name: "fresh 원천 키", spaceName: "fresh", expiry: 365, calendars: [], space: { items: "write", docs: "write", propose: "none" }, docs: [] })).toMatchObject({ ok: false, error: expect.stringMatching(/fresh 원천 키.*limit/) });
  });
});

describe("httpIkieApi.createSpace", () => {
  it("POST /api/v1/spaces로 만들고, 막히면 까닭을 알린다", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body: string }) => { seen.push([init.method, url, JSON.parse(init.body)]); return new Response(JSON.stringify({ error: null, id: "sp" })); });
    expect(await httpIkieApi("https://ikie.test", "k").createSpace("fresh")).toEqual({ ok: true, id: "sp" });
    expect(seen).toEqual([["POST", "https://ikie.test/api/v1/spaces", { name: "fresh" }]]);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "bad_name", id: null })));
    expect(await httpIkieApi("https://ikie.test", "k").createSpace("")).toMatchObject({ ok: false, error: expect.stringContaining("bad_name") });
  });
});

describe("httpIkieApi.addOptions", () => {
  const kind = { id: "f1", name: "종류", type: "select", required: true, unique: false, noDecrease: false, options: [{ id: "o1", name: "버그", color: null }, { id: "o2", name: "기타", color: null }] };
  it("칸을 읽고 칸·있는 선택지를 id째로, 빠진 선택지만 이름으로 더한다(값이 같은 선택지를 따라간다)", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => { seen.push([init.method, url, init.body ? JSON.parse(init.body) : null]); return new Response(JSON.stringify({ fields: [kind] })); });
    expect(await httpIkieApi("https://ikie.test", "k").addOptions("db", "종류", ["작업 요청", "버그"])).toEqual({ ok: true });
    expect(seen).toEqual([
      ["GET", "https://ikie.test/api/v1/docs/db/fields", null],
      ["PUT", "https://ikie.test/api/v1/docs/db/fields", { fields: [{ id: "f1", name: "종류", type: "select", required: true, unique: false, noDecrease: false, options: [{ id: "o1", name: "버그" }, { id: "o2", name: "기타" }, { name: "작업 요청" }] }] }],
    ]);
  });
  it("다 있으면 쓰지 않고, 칸이 없으면 실패로 알린다", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (_: string, init: { method: string }) => { seen.push(init.method); return new Response(JSON.stringify({ fields: [kind] })); });
    expect(await httpIkieApi("https://ikie.test", "k").addOptions("db", "종류", ["버그"])).toEqual({ ok: true });
    expect(await httpIkieApi("https://ikie.test", "k").addOptions("db", "상태", ["새로"])).toEqual({ ok: false, error: '칸 "상태"이 없어요' });
    expect(seen).toEqual(["GET", "GET"]);
  });
});
