/** HTTP 문의 부르는 쪽 찾기: 확인표와 열쇠가 같은 문으로 들어오고, 읽기 확인표는 쓰지 못한다 @intent principle:code.checked-at-boundary@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import type { AssertionCheck } from "./assertion";
import { door } from "./door";
import { httpServer } from "./http";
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
