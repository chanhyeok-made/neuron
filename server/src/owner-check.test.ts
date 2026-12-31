/** 주인 확인 어댑터: 전화망의 답을 막힘 이름으로 옮기고, 답을 못 얻으면 아님이 아니라 모름이다 @intent principle:data.fail-loudly@1 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fetchOwnsAgent, fetchOwnsAgents } from "./owner-check";

const AGENT = "00000000000000a1", PERSON = "0123456789abcdef";
const me = { org: "n1", number: PERSON, kind: "person" as const, assertion: "표" };

describe("주인 확인 어댑터", () => {
  let s: Server, base = "", answer: [number, string] | null = null, asked: (string | undefined)[] = [];
  beforeAll(async () => {
    s = createServer((q, r) => { asked = [q.url, q.headers.authorization]; if (answer) r.writeHead(answer[0]).end(answer[1]); });
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  });
  afterAll(() => { s.closeAllConnections(); s.close(); });
  const ask = (a: [number, string] | null, timeoutMs = 3000) => { answer = a; return fetchOwnsAgent(`${base}/`, undefined, timeoutMs)({ ...me, assertion: "pass" }, AGENT, PERSON, "org_1"); };

  it("이은 조직의 길에 누른 구성원의 표로 묻는다", async () => {
    expect(await ask([200, '{"owned":true}'])).toEqual({ ok: true, owned: true });
    expect(asked).toEqual([`/org/org_1/members/${AGENT}/owner/${PERSON}`, "Bearer pass"]);
    expect(await ask([200, '{"owned":false}'])).toEqual({ ok: true, owned: false });
  });

  it.each<[string, [number, string] | null, string]>([
    ["그 조직의 에이전트가 아님", [404, '{"error":"no_member"}'], "not_member"],
    ["누른 사람이 그 조직의 구성원이 아님", [404, '{"error":"no_org"}'], "owner_unknown"],
    ["길이 없음", [404, "not found"], "owner_unknown"],
    ["확인표가 만료됨", [401, '{"error":"expired"}'], "owner_unknown"],
    ["남에 대해 물음", [403, '{"error":"only_yourself"}'], "owner_unknown"],
    ["전화망이 모름", [503, '{"error":"unknown"}'], "owner_unknown"],
    ["모양이 다름", [200, '{"owned":"true"}'], "owner_unknown"],
    ["답이 없음", null, "owner_unknown"],
  ])("%s", async (_n, a, code) => expect(await ask(a, a ? 3000 : 50)).toMatchObject({ ok: false, code }));

  it("잇지 않은 조직과 표 없는 로그인은 묻지 않고 답한다", async () => {
    asked = [];
    const owns = fetchOwnsAgent(base);
    expect(await owns(me, AGENT, PERSON, null)).toMatchObject({ ok: false, code: "org_not_linked" });
    expect(await owns({ org: "n1", number: PERSON }, AGENT, PERSON, "org_1")).toMatchObject({ ok: false, code: "owner_unknown" });
    expect(asked).toEqual([]);
  });

  describe("여럿을 한 번에", () => {
    const B = "00000000000000b2", C = "00000000000000c3";
    const all = (a: [number, string] | null, lost?: (r: { agents: string[] }) => void) => { answer = a; return fetchOwnsAgents(base, lost, a ? 3000 : 50)({ ...me, assertion: "pass" }, [C, AGENT, B], PERSON, "org_1"); };

    it("한 번 물어 넣은 차례대로 답하고, null은 그 에이전트만 모름, 없는 줄은 조직 밖이다", async () => {
      const lost: string[][] = [];
      expect(await all([200, JSON.stringify({ agents: [{ number: AGENT, owned: true }, { number: C, owned: null }] })], (r) => lost.push(r.agents)))
        .toMatchObject([{ ok: false, code: "owner_unknown" }, { ok: true, owned: true }, { ok: false, code: "not_member" }]);
      expect(asked).toEqual([`/org/org_1/owner/${PERSON}`, "Bearer pass"]);
      expect(lost).toEqual([[C]]);
    });

    it.each<[string, [number, string] | null]>([
      ["확인표가 만료됨", [401, '{"error":"expired"}']],
      ["누른 사람이 그 조직의 구성원이 아님", [404, '{"error":"no_org"}']],
      ["모양이 다름", [200, '{"agents":{}}']],
      ["번호를 못 읽는 줄이 있음", [200, '{"agents":[{"owned":true}]}']],
      ["답이 없음", null],
    ])("%s: 없다고 하지 않고 모두 모름이다", async (_n, a) =>
      expect((await all(a)).map((o) => !o.ok && o.code)).toEqual(["owner_unknown", "owner_unknown", "owner_unknown"]));

    it("물을 에이전트가 없거나 잇지 않은 조직이면 묻지 않는다", async () => {
      asked = [];
      const owns = fetchOwnsAgents(base);
      expect(await owns(me, [], PERSON, "org_1")).toEqual([]);
      expect(await owns(me, [AGENT], PERSON, null)).toMatchObject([{ ok: false, code: "org_not_linked" }]);
      expect(asked).toEqual([]);
    });
  });
});
