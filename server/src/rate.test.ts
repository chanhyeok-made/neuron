/** 요청 한도(걸음 9c): 창 안에서 한도를 넘으면 기다릴 초를 내고, 창이 지나면 다시 받는다. 주소는 믿는 프록시 수만큼만 머리를 믿는다 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";
import { addressOf, counter, proxyHops } from "./rate";

it("한 창에 한도만큼 받고 넘으면 남은 초를, 창이 지나면 다시 받는다", () => {
  const c = counter();
  expect(c.take("a", 2, 0)).toEqual({ ok: true });
  expect(c.take("a", 2, 1000)).toEqual({ ok: true });
  expect(c.take("a", 2, 1500)).toEqual({ ok: false, retryAfter: 59 });
  expect(c.take("b", 2, 1500)).toEqual({ ok: true });
  expect(c.take("a", 2, 60_000)).toEqual({ ok: true });
});

it("주소는 프록시 수만큼 오른쪽에서 고르고, 없으면 소켓 주소", () => {
  expect(addressOf("1.1.1.1, 2.2.2.2", "10.0.0.1", 0)).toBe("10.0.0.1");
  expect(addressOf("1.1.1.1, 2.2.2.2", "10.0.0.1", 1)).toBe("2.2.2.2");
  expect(addressOf("1.1.1.1, 2.2.2.2", "10.0.0.1", 2)).toBe("1.1.1.1");
  expect(addressOf("2.2.2.2", "10.0.0.1", 2)).toBe("10.0.0.1");
  expect(addressOf(undefined, undefined, 1)).toBe("unknown");
  expect(proxyHops(undefined)).toBeNull();
  expect(proxyHops("1")).toBe(1);
  expect(() => proxyHops("one")).toThrow("NEURON_PROXY_HOPS");
});

const engine = ENGINES.find((e) => e.name === "pglite")!;
let base = "", key = "", stop: () => void, close: () => Promise<void>;
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  const d = door(await p.app());
  await d.createOrg("org-r");
  key = await d.issueKey({ org: "org-r" }, "svc");
  const s = httpServer(d, undefined, undefined, undefined, { limits: { address: { perMinute: 3 }, caller: { perMinute: 2 } }, hops: 0 });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  stop = () => s.close();
  close = p.close;
});
afterAll(async () => { stop(); await close(); });

it("부르는 쪽 한도를 넘으면 429와 retry-after, 주소 한도는 열쇠 없는 부름도 센다. 살아 있음 확인은 세지 않는다", async () => {
  const get = (auth?: string) => fetch(`${base}/v1/items`, auth ? { headers: { authorization: `Bearer ${auth}` } } : {});
  expect((await get(key)).status).toBe(200);
  expect((await get(key)).status).toBe(200);
  const over = await get(key);
  expect(over.status).toBe(429);
  expect(Number(over.headers.get("retry-after"))).toBeGreaterThan(0);
  // 주소 한도 3을 앞의 셋이 다 썼다: 열쇠 없이 불러도 429
  expect((await get()).status).toBe(429);
  expect((await fetch(`${base}/healthz`)).status).toBe(200);
});
