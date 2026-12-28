/** 훅 승인 기록(걸음 6c): 서버가 쓴 이를 확인하고, 자리는 종류로 거른 항목만 받는다 @intent principle:code.server-judges@3 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door, itemPieces, Refused, versionedCache } from "./door";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, close: () => Promise<void>;
const org = { org: "org-a" };
const PERSON = "1111111111111111", OWNER = "2222222222222222", OTHER = "3333333333333333";
const pin = { "hook.sh": "a".repeat(64) };
const approval = (number: string, as: "person" | "owner", extra: Record<string, unknown> = {}) => ({ id: `hook-approval:x.${as}`, kind: "hook-approval", body: { item: "hook:x", pin, by: { number, as }, ...extra } });
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  d = door(await p.app());
  await d.createOrg("org-a");
  for (const [who, kind, number] of [["chan", "person", PERSON], ["ikie", "agent", OWNER], ["dna", "agent", OTHER]] as const) {
    await d.putMember(org, who, kind, [{ scope: "", role: "edit" }]);
    await d.memberNumber(org, who, number);
  }
  close = p.close;
});
afterAll(async () => { await close(); });

it("사람 승인은 사람 구성원의 번호와 허락 글이 있어야 받고, 계정 있는 에이전트가 옮겨 쓴다", async () => {
  const dna = { ...org, who: "dna" };
  await expect(d.putItem(dna, approval(PERSON, "person"))).rejects.toThrow(/허락 글/);
  await expect(d.putItem(dna, approval(OWNER, "person", { approval: { ref: "63f5be317c5ed412f6fe#163" } }))).rejects.toThrow(/구성원 ikie는 agent/);
  await expect(d.putItem(dna, approval("4444444444444444", "person", { approval: { ref: "63f5be317c5ed412f6fe#163" } }))).rejects.toThrow(/구성원의 번호가 아니에요/);
  await expect(d.putItem(org, approval(PERSON, "person", { approval: { ref: "63f5be317c5ed412f6fe#163" } }))).rejects.toThrow(/계정이 있는 열쇠/);
  expect((await d.putItem(dna, approval(PERSON, "person", { approval: { ref: "63f5be317c5ed412f6fe#163" } }))).rev).toBe(1);
});

it("주인 에이전트 승인은 그 에이전트만 스스로 쓴다", async () => {
  const e = await d.putItem({ ...org, who: "dna" }, approval(OWNER, "owner")).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(Refused);
  expect((e as Error).message).toMatch(/ikie.*스스로/);
  expect((await d.putItem({ ...org, who: "ikie" }, approval(OWNER, "owner"))).rev).toBe(1);
});

it("승인 기록은 제안으로 내지 않는다", async () => {
  const r = await d.propose({ ...org, who: "dna" }, { action: "add", item: { id: "hook-approval:y", kind: "hook-approval", body: {} }, origin: { kind: "hand" } });
  expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/PUT/) });
});

it("항목 목록은 종류로 거른다(여럿), 안 주면 모두", async () => {
  await d.putItem(org, { id: "hook:x", kind: "hook", body: {} });
  await d.putItem(org, { id: "rule:z", kind: "rule" });
  expect((await d.listItems(org, ["hook", "hook-approval"])).map((i) => i.kind).sort()).toEqual(["hook", "hook-approval", "hook-approval"]);
  expect((await d.listItems(org)).some((i) => i.kind === "rule")).toBe(true);
});

it("JSON 글 목록은 Postgres가 지어도 항목 목록과 같은 모양·차례다(GET /v1/items의 몸)", async () => {
  await d.putItem(org, { id: "doc:b", kind: "doc", line: "글 \"따옴\"\n줄", body: { n: 1.5, a: [null, true], s: "é" }, scope: "rule:z" });
  for (const kinds of [undefined, ["hook", "doc"], ["없는-종류"]]) {
    const j = await d.listItemsJson(org, kinds);
    expect(JSON.parse(j.text)).toEqual(JSON.parse(JSON.stringify(await d.listItems(org, kinds))));
    expect(`[${j.parts.map((p) => p.text).join(",")}]`).toBe(j.text);
  }
  expect((await d.listItemsJson(org, ["없는-종류"])).text).toBe("[]");
});

it("JSON 글 목록은 사본을 둬도 항목을 쓰면 새로 짓는다(옛 목록을 주지 않는다)", async () => {
  await d.listItemsJson(org);
  await d.putItem(org, { id: "doc:c", kind: "doc", line: "새 글" });
  expect(JSON.parse((await d.listItemsJson(org)).text).some((i: { id: string }) => i.id === "doc:c")).toBe(true);
});

it("데우기는 조직마다 문서로 읽는 종류만 지어 두고(그 밖은 부를 때 받는다), 다음 부름은 그 사본을 그대로 받는다", async () => {
  await d.createOrg("org-b");
  await d.putItem({ org: "org-b" }, { id: "rule:b", kind: "rule" });
  await d.createOrg("org-empty");
  const warmed = await d.warmItems();
  expect(warmed.map((j) => (JSON.parse(j.text) as { id: string }[]).map((i) => i.id).sort())).toEqual([["doc:b", "doc:c", "rule:z"], ["rule:b"]]);
  const { DOC_ITEM_KINDS } = await import("../../src/setup/domain/neuron-rows");
  expect(await d.listItemsJson(org, DOC_ITEM_KINDS)).toBe(warmed[0]);
  expect(await d.docItems(org)).toEqual(JSON.parse(warmed[0]!.text));
});

it("판 붙은 사본: 같은 판은 한 번만 짓고(함께 불러도), 판이 바뀌면 다시, 실패는 두지 않고, max를 넘으면 오래 안 쓴 것부터 버린다", async () => {
  const c = versionedCache<number>(2);
  let n = 0;
  const build = async () => ++n;
  expect(await Promise.all([c.get("a", "1", build), c.get("a", "1", build)])).toEqual([1, 1]);
  expect(await c.get("a", "2", build)).toBe(2);
  await expect(c.get("b", "1", () => Promise.reject(new Error("x")))).rejects.toThrow("x");
  expect(await c.get("b", "1", build)).toBe(3);
  await c.get("a", "2", build);
  await c.get("c", "1", build);
  expect(await c.get("a", "2", build)).toBe(2);
  expect(await c.get("b", "1", build)).toBe(5);
});

it("판 붙은 사본: 무게 합이 위를 넘으면 수 안이어도 오래 안 쓴 것부터 버리고, 방금 지은 것은 남긴다", async () => {
  const c = versionedCache<number>(16, { of: (t) => t, max: 10 });
  let built = 0;
  const of = (w: number) => async () => { built++; return w; };
  await c.get("a", "1", of(4));
  await c.get("b", "1", of(4));
  expect(c.weight()).toBe(8);
  await c.get("a", "1", of(4)); // a를 최근으로
  await c.get("c", "1", of(4)); // 12 > 10: 오래 안 쓴 b를 버린다
  expect([c.size(), c.weight()]).toEqual([2, 8]);
  await c.get("a", "1", of(4));
  expect(built).toBe(3);
  await c.get("b", "1", of(4));
  expect(built).toBe(4);
  await c.get("d", "1", of(20)); // 혼자 위를 넘어도 방금 지은 것은 남는다
  expect([c.size(), c.weight()]).toEqual([1, 20]);
});

it("조각 모음은 (id, 판)이 바뀐 행만 다시 받고, 없어진 행은 빼고, 함께 온 새로 보기는 다음 한 번을 나눠 받는다", async () => {
  let rows = [{ id: "a", kind: "doc", v: "1" }, { id: "b", kind: "memory", v: "1" }];
  const asked: (readonly string[] | undefined)[] = [];
  const wait = () => new Promise((ok) => setTimeout(ok, 5));
  const pc = itemPieces({
    heads: async (_org, kinds) => { asked.push(undefined); await wait(); return rows.filter((r) => !kinds.length || kinds.includes(r.kind)); },
    rows: async (_org, want) => { asked.push(want.map((w) => w.id)); await wait(); return rows.filter((r) => want.some((w) => w.id === r.id)).map((r) => ({ ...r, j: `"${r.id}${r.v}"` })); },
  });
  const first = await pc.fresh("o");
  expect([first.text(), (await pc.fresh("o", ["memory"])).text()]).toEqual(['["a1","b1"]', '["b1"]']);
  rows = [{ id: "a", kind: "doc", v: "2" }, { id: "c", kind: "doc", v: "1" }];
  asked.length = 0;
  const [x, y, z] = await Promise.all([pc.fresh("o"), pc.fresh("o"), pc.fresh("o")]);
  expect(x.text()).toBe('["a2","c1"]');
  expect([y.gen, z.gen]).toEqual([x.gen, x.gen]);
  expect(asked).toEqual([undefined, ["a", "c"], undefined]);
  asked.length = 0;
  expect((await pc.fresh("o")).gen).toBe(x.gen);
  expect(asked).toEqual([undefined]);
});

it("조각 끝은 id로 정해, 항목 하나를 바꾸면 그 조각 하나만 키가 바뀐다", async () => {
  let rows = Array.from({ length: 300 }, (_, i) => ({ id: `m${String(i).padStart(3, "0")}`, kind: "memory", v: "1" }));
  const pc = itemPieces({ heads: async () => rows, rows: async (_org, want) => { const ids = new Set(want.map((w) => w.id)); return rows.filter((r) => ids.has(r.id)).map((r) => ({ ...r, j: `"${r.id}${r.v}"` })); } });
  const before = (await pc.fresh("o")).parts();
  expect(before.length).toBeGreaterThan(3);
  rows = rows.map((r) => (r.id === "m150" ? { ...r, v: "2" } : r)).concat([{ id: "m0005", kind: "memory", v: "1" }]).sort((a, b) => (a.id < b.id ? -1 : 1));
  const after = (await pc.fresh("o")).parts();
  const old = new Set(before.map((p) => p.key));
  expect(after.filter((p) => !old.has(p.key)).length).toBe(2);
});
