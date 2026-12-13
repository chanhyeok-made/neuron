/** 조직 내보내기(걸음 9a): 주인·서비스 열쇠만, 비밀 칸 없이, 남의 조직 행 없이, 조직 id 칸을 가진 표를 빠뜨리지 않고 @intent principle:meta.check-over-memory@2 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import type { Sql } from "./ports";
import { door } from "./door";
import { EXPORT_TABLES } from "./export";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, owner: Sql, close: () => Promise<void>, org: string;
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  owner = p.owner;
  d = door(await p.app());
  const f = await d.foundOrg("0123456789abcdef", "내보내기 조직");
  if (!f.ok) throw new Error(f.reason);
  org = f.org;
  await d.createOrg("org-other");
  await d.putItem({ org: "org-other" }, { id: "other-secret", kind: "note", line: "남의 항목" });
  close = p.close;
});
afterAll(async () => { await close(); });

it("조직 id 칸을 가진 표는 모두 내보내기 목록에 있다(새 표를 더하면 여기서 걸린다)", async () => {
  const rows = await owner.query<{ table_name: string }>("select distinct table_name from information_schema.columns where table_schema = 'public' and column_name = 'org_id' order by table_name");
  expect(rows.map((r) => r.table_name)).toEqual([...EXPORT_TABLES].sort());
});

it("주인은 조직의 행을 모두 받고, 열쇠·초대의 해시와 남의 조직 행은 없다", async () => {
  await d.putItem({ org }, { id: "mine", kind: "note", line: "내 항목", body: { a: 1 } });
  await d.addAgent({ org, who: "owner" }, "helper", "edit");
  await d.invite({ org, who: "owner" }, "guest", "read");
  const r = await d.exportOrg({ org, who: "owner" });
  if (!r.ok) throw new Error(r.reason);
  const e = r.export;
  expect(e).toMatchObject({ format: "neuron-export", version: 1, org, omitted: ["key_hash", "token_hash"] });
  expect(e.tables.orgs).toEqual([expect.objectContaining({ id: org, name: "내보내기 조직" })]);
  expect(e.tables.items.map((i) => i.id)).toContain("mine");
  expect(JSON.stringify(e)).not.toContain("other-secret");
  expect(e.tables.keys.length).toBe(1);
  expect(e.tables.invites.length).toBe(1);
  for (const row of [...e.tables.keys, ...e.tables.invites]) {
    expect(row).not.toHaveProperty("key_hash");
    expect(row).not.toHaveProperty("token_hash");
  }
  expect(() => JSON.stringify(e)).not.toThrow();
});

it("조직의 서비스 열쇠도 내보내고, 주인이 아닌 구성원과 범위 열쇠는 막는다", async () => {
  expect((await d.exportOrg({ org })).ok).toBe(true);
  expect(await d.exportOrg({ org, who: "helper" })).toEqual({ ok: false, blocked: true, reason: "조직 주인만 내보내요" });
  expect(await d.exportOrg({ org, scope: "mine" })).toEqual({ ok: false, blocked: true, reason: "범위 열쇠로는 조직을 내보내지 않아요" });
});
