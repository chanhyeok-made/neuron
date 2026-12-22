/** 플랜·한도(걸음 5d): 칸마다 쓴 양을 세고 한도에 닿으면 알리지만 쓰기는 막지 않는다. 모르는 플랜은 분명히 모른다고 낸다 @intent principle:data.no-loss@1 principle:data.fail-loudly@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { httpServer, type Renderer } from "./http";
import { migrate } from "./migrate";
import { planUse } from "./plan";

describe("플랜 판정(순수)", () => {
  it("한도와 같거나 넘은 칸만 닿음이고, 한도 없는 칸은 닿지 않는다", () => {
    const u = planUse("free", { people: 3, agentKeys: 0, items: 1001, renders: 4999 });
    expect(u.reached).toEqual(["people", "items"]);
    expect(u.lines.find((l) => l.id === "renders")).toEqual({ id: "renders", used: 4999, limit: 5000, reached: false });
    expect(planUse("org", { people: 999, agentKeys: 999, items: 99999, renders: 999999 }).reached).toEqual([]);
  });
  it("plans.json에 없는 플랜은 다른 플랜으로 짐작하지 않고 모른다고 낸다", () => {
    const u = planUse("gold", { people: 1, agentKeys: 0, items: 0, renders: 0 });
    expect([u.known, u.name, u.reached, u.lines.map((l) => l.limit)]).toEqual([false, null, [], [null, null, null, null]]);
    expect(planUse("toString", { people: 1, agentKeys: 0, items: 0, renders: 0 }).known).toBe(false);
  });
});

describe("플랜 쓴 양(문·HTTP)", () => {
  const engine = ENGINES.find((e) => e.name === "pglite")!;
  let base = "", key = "", close: () => Promise<void>, stop: () => void, d: ReturnType<typeof door>;
  const render: Renderer = () => ({ response: { files: {} } as never, fill: "package" });
  beforeAll(async () => {
    const p = await engine.open();
    await migrate(p.owner);
    d = door(await p.app());
    await d.createOrg("org-a");
    key = await d.issueKey({ org: "org-a" }, "svc");
    const s = httpServer(d, undefined, render);
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    close = p.close; stop = () => s.close();
  });
  afterAll(async () => { stop(); await close(); });
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const plan = async () => ((await (await call("GET", "/v1/me")).json()) as { plan: ReturnType<typeof planUse> }).plan;

  it("열쇠에 다른 조직을 고른 머리(neuron-org)가 오면 그 조직인 양 답하지 않고 막는다(조직 값이 다른 조직으로 새지 않게)", async () => {
    const me = (org: string) => fetch(`${base}/v1/me`, { headers: { authorization: `Bearer ${key}`, "neuron-org": org } });
    expect((await me("org-a")).status).toBe(200);
    const other = await me("org-b");
    expect(other.status).toBe(401);
    expect(await other.text()).toContain("고른 조직의 열쇠가 아니에요");
  });

  it("그리기 요청과 끊지 않은 에이전트 열쇠를 세고, 플랜을 바꾸면 한도가 따라간다", async () => {
    for (let i = 0; i < 2; i++) expect((await call("POST", "/v1/renders", { version: "9.9.9", org: "a".repeat(64), config: {}, facts: {} })).status).toBe(200);
    const r = await d.addAgent({ org: "org-a" }, "bot-a", "edit");
    if (!r.ok) throw new Error(r.reason);
    await d.memberKey({ org: "org-a" }, "bot-a");
    await d.revokeKey({ org: "org-a" }, r.keyId);
    expect(await plan()).toMatchObject({ id: "free", name: "개인 무료", known: true, reached: [],
      lines: [{ id: "people", used: 0, limit: 3 }, { id: "agentKeys", used: 1, limit: 5 }, { id: "items", used: 0, limit: 1000 }, { id: "renders", used: 2, limit: 5000 }] });
    expect(await d.setPlan("org-a", "gold")).toMatchObject({ ok: false, blocked: true });
    expect(await d.setPlan("org-b", "team")).toMatchObject({ ok: false, blocked: true });
    expect(await d.setPlan("org-a", "team")).toEqual({ ok: true });
    expect(await plan()).toMatchObject({ id: "team", name: "팀", lines: [{ limit: 25 }, { limit: 50 }, { limit: 10000 }, { limit: 100000 }] });
  });
});
