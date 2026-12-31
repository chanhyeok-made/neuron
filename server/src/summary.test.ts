/** 조직 요약: 칸 모양으로 프로젝트 목록을 알아보고 센다(순수), 주소의 조직 id(neuron·Emer)로 부르고 남의 열쇠는 막는다(HTTP) @intent principle:code.checked-at-boundary@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";
import { orgSummary } from "./summary";

const base = { org: { id: "o", name: "오", linked: null, plan: "free" }, at: "2026-12-24T00:00:00.000Z", members: { people: 1, agents: 2 }, proposals: { waiting: 0, overdue: 0 } };

describe("조직 요약(순수)", () => {
  it("항목 종류를 세고, 의도는 다섯 종류 모두 0부터, 제품은 product 수", () => {
    const s = orgSummary({ ...base, kinds: ["rule", "rule", "principle", "product", "row"], docs: [], rows: [] });
    expect(s.items).toEqual({ total: 5, kinds: { rule: 2, principle: 1, product: 1, row: 1 } });
    expect(s.intents).toEqual({ principle: 1, concept: 0, command: 0, rule: 2, context: 0 });
    expect(s.products).toBe(1);
  });
  it("판 2: 제보 칸을 주지 않는다(제보 모양의 옛 문서가 있어도 보통 문서로만 센다)", () => {
    const s = orgSummary({ ...base, kinds: ["doc", "row"], docs: [{ id: "f", title: "제보 · b", fields: ["종류", "상태", "보낸 곳", "보낸 사람", "링크", "생성시각"] }], rows: [{ id: "1", doc: "f", title: "", values: { 상태: "새로" } }] });
    expect([s.v, s.items.total, "feedback" in s]).toEqual([2, 2, false]);
  });
  it("프로젝트 목록(.dna 칸)의 행을 저장소·번호·종류와 함께 이름 차례로, 빈 칸은 null", () => {
    const s = orgSummary({
      ...base, kinds: [], docs: [{ id: "p", title: "프로젝트", fields: [".dna", "저장소", "번호", "종류"] }],
      rows: [{ id: "r2", doc: "p", title: "worp", values: { 저장소: "o/worp", 번호: "", 종류: "제품" } }, { id: "r1", doc: "p", title: "dna", values: { 저장소: "o/dna", 번호: "0123456789abcdef" } }],
    });
    expect(s.projects).toEqual([
      { id: "r1", name: "dna", repo: "o/dna", number: "0123456789abcdef", kind: null },
      { id: "r2", name: "worp", repo: "o/worp", number: null, kind: "제품" },
    ]);
  });
});

describe("조직 요약(HTTP)", () => {
  const engine = ENGINES.find((e) => e.name === "pglite")!;
  let url = "", keyA = "", keyB = "", close: () => Promise<void>, stop: () => void;
  beforeAll(async () => {
    const p = await engine.open();
    await migrate(p.owner);
    const d = door(await p.app());
    await d.createOrg("org-a");
    await d.createOrg("org-b");
    // 조직 행 보안: 고른 조직만 보인다(잇기 길 linkEmerOrg는 Emer를 읽어야 해서 시험은 칸만 바로 쓴다)
    await p.owner.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-a', true)"); await s.query("update orgs set emer_org = 'emer-a' where id = 'org-a'"); });
    keyA = await d.issueKey({ org: "org-a" }, "svc");
    keyB = await d.issueKey({ org: "org-b" }, "svc");
    await d.putItem({ org: "org-a" }, { id: "table", kind: "doc", line: "표", body: { fields: [{ name: "상태", type: "text" }] } });
    await d.putItem({ org: "org-a" }, { id: "row-1", kind: "row", line: "고장", body: { doc: "table", values: { 상태: "새로" } } });
    const s = httpServer(d);
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    close = p.close;
    stop = () => s.close();
  });
  afterAll(async () => { stop(); await close(); });
  const get = (key: string, org: string) => fetch(`${url}/v1/orgs/${org}/summary`, { headers: { authorization: `Bearer ${key}` } });

  it("neuron 조직 id와 이은 Emer 조직 id가 같은 요약을 주고, 다른 조직의 열쇠는 401", async () => {
    const byId = await get(keyA, "org-a"), byEmer = await get(keyA, "emer-a");
    expect([byId.status, byEmer.status]).toEqual([200, 200]);
    const a = (await byId.json()) as { org: unknown; items: { total: number } };
    expect(a.org).toEqual({ id: "org-a", name: null, linked: "emer-a", plan: expect.any(String) });
    expect(a.items.total).toBe(2);
    expect(((await byEmer.json()) as { org: unknown }).org).toEqual(a.org);
    expect((await get(keyB, "org-a")).status).toBe(401);
    expect((await get(keyB, "emer-a")).status).toBe(401);
  });
});
