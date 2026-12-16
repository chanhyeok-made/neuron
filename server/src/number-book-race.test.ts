/**
 * 번호 책 경계는 판정이 본 행이 아니라 실제로 쓰는 행을 기준으로 지킨다: 다른 쓰기가 판정과 쓰기 사이에 그 행을 처음 만들거나 범위를 바꾸고 커밋해도
 * 공용 쓰기·메모리 들이기·제안 적용이 경계를 넘지 않는다. 연결이 여럿인 진짜 Postgres에서만 커밋 순서를 엇갈릴 수 있어 이 엔진에서 돈다.
 * "다른 쓰기"는 항목 쓰기 잠금을 잡고 행을 바꾼 뒤 늦게 커밋하는 트랜잭션으로 흉내낸다(모든 쓰기 길이 같은 잠금을 잡는다)
 * @intent principle:code.same-check@1 principle:data.no-loss@2
 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { lockItemWrites } from "./item-lock";
import { migrate } from "./migrate";
import type { Sql } from "./ports";

const engine = ENGINES.find((e) => e.name === "postgres")!;
const org = "org-r", n = "2436578f8e609129", ca = "eeeeeeeeeeeeeeeeeeee";
const book = `number:${n}.${ca}`;
const mine = { org, who: "npc", number: n, conv: ca }, member = { org, who: "npc" }, boss = { org, who: "boss" };
let d: ReturnType<typeof door>, owner: Sql, close: () => Promise<void>;

beforeAll(async () => {
  const p = await engine.open();
  owner = p.owner;
  close = p.close;
  await migrate(owner);
  d = door(await p.app());
  await d.createOrg(org);
  await d.putMember({ org }, "npc", "agent", [{ scope: "", role: "owner" }]);
  await d.putMember({ org }, "boss", "person", [{ scope: "", role: "admin" }]);
  await d.importMemory(mine, book, "소개", []);
}, 120_000);
afterAll(async () => { await close(); });

/** 다른 쓰기: 잠금을 잡고 바꾼 뒤, 문의 쓰기(call)를 띄워 그것이 막혀 기다리는 동안 늦게 커밋한다 */
async function lateWriter<T>(change: (s: Sql) => Promise<unknown>, call: () => Promise<T>): Promise<PromiseSettledResult<T>> {
  let running!: Promise<PromiseSettledResult<T>>;
  await owner.tx(async (s) => {
    await s.query("select set_config('neuron.org', $1, true)", [org]);
    await lockItemWrites(s, org);
    await change(s);
    running = call().then((v) => ({ status: "fulfilled", value: v }) as const, (e: unknown) => ({ status: "rejected", reason: e }) as const);
    await new Promise((ok) => setTimeout(ok, 400));
  });
  return running;
}
const rowOf = async (id: string) => (await owner.tx(async (s) => {
  await s.query("select set_config('neuron.org', $1, true)", [org]);
  return s.query<{ line: string; scope_id: string | null; changes: number }>("select line, scope_id, (select count(*)::int from item_changes c where c.org_id = i.org_id and c.item_id = i.id) as changes from items i where org_id = $1 and id = $2", [org, id]);
}))[0];

it("공용 쓰기: 판정 뒤 다른 쓰기가 같은 id를 책 안에 먼저 만들어 커밋해도 책 행을 밖으로 옮기거나 덮지 않는다", async () => {
  const r = await lateWriter(
    (s) => s.query("insert into items(org_id, id, kind, line, body, scope_id) values ($1, 'r-put', 'note', '책 안 사실', '{}', $2)", [org, book]),
    () => d.putItem(member, { id: "r-put", kind: "note", line: "공용으로 덮기", scope: "" }),
  );
  expect(r.status).toBe("rejected");
  expect(await rowOf("r-put")).toEqual({ line: "책 안 사실", scope_id: book, changes: 0 });
});

it("메모리 들이기: 판정 뒤 다른 쓰기가 같은 id를 공용 행으로 먼저 만들어 커밋해도 그 행을 책으로 거두지 않는다", async () => {
  const r = await lateWriter(
    (s) => s.query("insert into items(org_id, id, kind, line, body, scope_id) values ($1, 'r-imp', 'note', '공용 글', '{}', null)", [org]),
    () => d.importMemory(mine, book, "소개", [{ id: "r-imp", title: "거둠", values: {} }]),
  );
  expect(r.status).toBe("rejected");
  expect(await rowOf("r-imp")).toEqual({ line: "공용 글", scope_id: null, changes: 0 });
});

it("제안 적용: 표를 내는 사이 다른 쓰기가 대상 행을 책으로 옮겨 커밋해도 받아 적용하지 않고 닫는다", async () => {
  await d.putItem(member, { id: "r-prop", kind: "doc", line: "공용 둘" });
  const pend = await d.propose(member, { action: "edit", item: { id: "r-prop", kind: "doc", line: "제안한 글" }, origin: { kind: "hand" } });
  if (!pend.ok) throw new Error(pend.reason);
  const r = await lateWriter(
    (s) => s.query("update items set scope_id = $1 where org_id = $2 and id = 'r-prop'", [book, org]),
    () => d.vote(boss, pend.id, { decision: "approve" }),
  );
  expect(r).toMatchObject({ status: "fulfilled", value: { ok: true, turn: { state: "closed" } } });
  expect(await rowOf("r-prop")).toEqual({ line: "공용 둘", scope_id: book, changes: 1 });
});

it("문의 쓰기 둘이 같은 id로 엇갈려도 하나만 들어가고, 남은 행·바뀐 기록은 이긴 쪽 하나와 맞는다", async () => {
  for (let i = 0; i < 8; i++) {
    const id = `r-both-${i}`;
    const calls = [
      () => d.importMemory(mine, book, "소개", [{ id, title: "책 쪽", values: {} }]),
      () => d.putItem(member, { id, kind: "note", line: "공용 쪽", scope: "" }),
    ];
    const [a, b] = await Promise.allSettled(i % 2 ? calls.reverse().map((f) => f()).reverse() : calls.map((f) => f()));
    const row = await rowOf(id);
    expect([a!.status, b!.status].filter((x) => x === "fulfilled")).toHaveLength(1);
    expect(row).toEqual(a!.status === "fulfilled" ? { line: "책 쪽", scope_id: book, changes: 1 } : { line: "공용 쪽", scope_id: "", changes: 1 });
  }
});
