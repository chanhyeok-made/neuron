/** HTTP 문의 부르는 쪽 찾기: 확인표와 열쇠가 같은 문으로 들어오고, 읽기 확인표는 쓰지 못한다 @intent principle:code.checked-at-boundary@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import type { AssertionCheck } from "./assertion";
import { door } from "./door";
import { httpServer, loopLag, sharedLookups, slowLine } from "./http";
import type { IncomingMessage } from "node:http";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
// 검증은 assertion.test가 본다. 여기는 검증 결과를 받은 뒤의 길만 본다(점 셋 모양의 가짜 확인표)
const check: AssertionCheck = async (t) => t === "w.w.w" ? { ok: true, who: { number: "0123456789abcdef", kind: "agent", scope: "write" } }
  : t === "r.r.r" ? { ok: true, who: { number: "0123456789abcdef", kind: "agent", scope: "read" } } : { ok: false, reason: "bad_signature" };

describe("HTTP 부르는 쪽", () => {
  let base = "", serviceKey = "", close: () => Promise<void>, stop: () => void;
  beforeAll(async () => {
    const p = await engine.open();
    await migrate(p.owner);
    const d = door(await p.app());
    await d.createOrg("org-a");
    serviceKey = await d.issueKey({ org: "org-a" }, "svc");
    const s = httpServer(d, check);
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    close = p.close;
    stop = () => s.close();
  });
  afterAll(async () => { stop(); await close(); });
  const call = (token: string, method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });

  it("번호를 이은 구성원만 확인표로 부르고, 읽기 확인표는 쓰기에 403, 틀린 확인표는 401", async () => {
    expect((await call("w.w.w", "GET", "/v1/proposals")).status).toBe(401);
    expect((await call(serviceKey, "PUT", "/v1/members/bot-a", { kind: "agent", roles: [{ role: "edit" }] })).status).toBe(200);
    expect((await call(serviceKey, "PUT", "/v1/members/bot-a/number", { number: "0123456789abcdef" })).status).toBe(200);
    expect((await call("w.w.w", "GET", "/v1/proposals")).status).toBe(200);
    expect((await call("r.r.r", "GET", "/v1/proposals")).status).toBe(200);
    expect((await call("r.r.r", "PUT", "/v1/members/bot-a/number", { number: "0123456789abcdef" })).status).toBe(403);
    // 쓰기 확인표여도 구성원은 서비스 열쇠 일이다
    expect((await call("w.w.w", "PUT", "/v1/members/bot-a/number", { number: "0123456789abcdef" })).status).toBe(409);
    expect((await call("x.x.x", "GET", "/v1/proposals")).status).toBe(401);
  });

  it("항목 목록은 gzip을 받는 쪽에만 gzip으로 주고, 풀면 같은 몸이다(q=0은 받지 않음)", async () => {
    const get = (enc: string) => fetch(`${base}/v1/items`, { headers: { authorization: `Bearer ${serviceKey}`, "accept-encoding": enc } });
    const gz = await get("br, gzip"), plain = await get("gzip;q=0, identity");
    expect([gz.headers.get("content-encoding"), plain.headers.get("content-encoding")]).toEqual(["gzip", null]);
    expect(await gz.json()).toEqual(await plain.json());
  });

  it("메모리 들이기는 관계 칸을 행 id 목록으로 바로잡아 두고, id가 아닌 관계 값은 400으로 막는다", async () => {
    const book = "book-rel", put = (values: Record<string, unknown>) => call(serviceKey, "PUT", `/v1/memory/${book}`, { intro: "", rows: [{ id: "fact-1", title: "사실", values: {} }, { id: "bundle-1", title: "묶음", values }] });
    expect((await put({ 종류: "묶음", "묶는 것": [{ id: "fact-1", title: "사실", values: {} }, "fact-2"] })).status).toBe(200);
    const items = (await (await call(serviceKey, "GET", "/v1/items")).json()) as { items: { id: string; body: { values?: Record<string, unknown> } }[] };
    expect(items.items.find((i) => i.id === "bundle-1")?.body.values?.["묶는 것"]).toEqual(["fact-1", "fact-2"]);
    expect((await put({ "묶는 것": [{ title: "id 없음" }] })).status).toBe(400);
  });
});

describe("부르는 쪽 찾기 나눠 받기", () => {
  const req = (auth: string | undefined, org?: string) => ({ headers: { ...(auth ? { authorization: auth } : {}), ...(org ? { "neuron-org": org } : {}) } }) as IncomingMessage;
  it("같은 Bearer·조직으로 동시에 온 찾기는 한 번만 돌고, 끝난 뒤나 다른 조직·쿠키는 따로 돈다", async () => {
    const shared = sharedLookups();
    let runs = 0;
    const find = async () => { runs++; await new Promise((ok) => setTimeout(ok, 5)); return { error: "c" }; };
    await Promise.all([shared(req("Bearer t"), find), shared(req("Bearer t"), find), shared(req("Bearer t"), find)]);
    expect(runs).toBe(1);
    await Promise.all([shared(req("Bearer t"), find), shared(req("Bearer t", "org-b"), find), shared(req(undefined), find), shared(req(undefined), find)]);
    expect(runs).toBe(5);
  });
});

describe("웹 껍데기", () => {
  let base = "", close: () => Promise<void>, stop: () => void;
  beforeAll(async () => {
    const p = await engine.open();
    await migrate(p.owner);
    const s = httpServer(door(await p.app()));
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    close = p.close;
    stop = () => s.close();
  });
  afterAll(async () => { stop(); await close(); });

  it("껍데기는 열쇠 없이 CSP와 함께 내주고, 데이터 길은 여전히 열쇠가 있어야 한다", async () => {
    const page = await fetch(`${base}/web`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(page.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(await page.text()).toContain('<script type="module" src="/web/app.js">');
    expect((await fetch(`${base}/web/app.js`)).headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect((await fetch(`${base}/web/app.css`)).status).toBe(200);
    expect((await fetch(`${base}/web`, { method: "POST" })).status).toBe(401);
    const no = await fetch(`${base}/v1/index`);
    expect(no.status).toBe(401);
    // 로그인을 달지 않은 서버는 로그인 길을 알리지 않는다(화면은 열쇠 칸만 그린다)
    expect(await no.json()).toEqual({ error: "열쇠가 없어요" });
  });
});

describe("느린 부름 로그", () => {
  it("1초를 넘은 부름만 길·상태·걸린 때·조직을 한 줄로 남긴다(바깥 측정이 묶은 길을 가린다)", async () => {
    const p = await engine.open();
    await migrate(p.owner);
    const d = door(await p.app());
    await d.createOrg("org-a");
    const key = await d.issueKey({ org: "org-a" }, "svc");
    const lines: string[] = [];
    const slow = { ...d, index: async (...a: Parameters<typeof d.index>) => { await new Promise((ok) => setTimeout(ok, 1050)); return d.index(...a); } };
    const s = httpServer(slow, undefined, undefined, undefined, undefined, (l) => lines.push(l));
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    const auth = { authorization: `Bearer ${key}` };
    expect((await fetch(`${base}/v1/proposals`, { headers: auth })).status).toBe(200);
    expect(lines).toEqual([]);
    expect((await fetch(`${base}/v1/index?kind=x`, { headers: auth })).status).toBe(200);
    await new Promise((ok) => setTimeout(ok, 20));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^neuron: 느림 GET \/v1\/index\?kind=x 200 1\d{3}ms 머리 1\d{3}ms 열쇠 \d+ms CPU \d+ms 루프 막힘 \d+ms org=org-a$/);
    s.close();
    await p.close();
  }, 30_000);

  it("단계마다 든 때를 머리 뒤에 차례대로 적는다", () => {
    expect(slowLine("GET", "/v1/items", 200, 1266.4, "org-a", true, 1258.2, [["열쇠", 3.2], ["읽기", 240.6], ["압축", 1010]]))
      .toBe("neuron: 느림 GET /v1/items 200 1266ms 머리 1258ms 열쇠 3ms 읽기 241ms 압축 1010ms org=org-a");
  });

  it("루프 막힘은 타이머가 제때보다 늦게 깬 만큼만 더한다", () => {
    let t = 0;
    const l = loopLag(10, () => t);
    t = 10; l.tick();
    t = 20; l.tick();
    expect(l.total()).toBe(0);
    t = 320; l.tick();
    t = 330; l.tick();
    t = 345; l.tick();
    expect(l.total()).toBe(295);
  });

  it("부른 쪽을 org 뒤에 적는다", () => {
    expect(slowLine("POST", "/v1/store?op=read", 200, 1100, "org-a", true, 1100, [["저장", 1090]], { waiting: 0, busy: 1 }, "agent-a"))
      .toBe("neuron: 느림 POST /v1/store?op=read 200 1100ms 머리 1100ms 저장 1090ms 풀 대기 0 씀 1 org=org-a by=agent-a");
  });

  it("받을 때 풀이 붐볐으면 기다린 부름 수와 쓰는 연결 수를 단계 뒤에 적는다", () => {
    expect(slowLine("POST", "/v1/store", 200, 1500, "org-a", true, 1500, [["열쇠", 900]], { waiting: 7, busy: 10 }))
      .toBe("neuron: 느림 POST /v1/store 200 1500ms 머리 1500ms 열쇠 900ms 풀 대기 7 씀 10 org=org-a");
  });
});

it("데우기를 마치기 전에는 /healthz가 503이라 문이 부름을 보내지 않고, 마치면 200이다", async () => {
  const p = await engine.open();
  await migrate(p.owner);
  let ready = false;
  const s = httpServer(door(await p.app()), undefined, undefined, undefined, undefined, () => {}, () => ready);
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}/healthz`;
  expect((await fetch(url)).status).toBe(503);
  ready = true;
  expect((await fetch(url)).status).toBe(200);
  s.close();
  await p.close();
}, 30_000);
