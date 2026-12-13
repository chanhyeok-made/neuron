/** 조직 지우기(걸음 9b): 사람 주인만, 조직 id를 다시 적어야, 그 조직의 행만 모두 지운다 @intent principle:meta.check-over-memory@2 */
import { afterAll, beforeAll, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import type { Sql } from "./ports";
import { door } from "./door";
import { migrate } from "./migrate";

const engine = ENGINES.find((e) => e.name === "pglite")!;
let d: ReturnType<typeof door>, owner: Sql, close: () => Promise<void>, org: string;
beforeAll(async () => {
  const p = await engine.open();
  await migrate(p.owner);
  owner = p.owner;
  d = door(await p.app());
  const f = await d.foundOrg("0123456789abcdef", "지울 조직");
  if (!f.ok) throw new Error(f.reason);
  org = f.org;
  await d.createOrg("org-keep");
  await d.putItem({ org: "org-keep" }, { id: "keep", kind: "note", line: "남을 항목" });
  close = p.close;
});
afterAll(async () => { await close(); });

/** 조직 id 칸을 가진 표마다 그 조직의 행 수(표 주인도 FORCE 행 보안을 따르므로 그 조직을 정하고 센다) */
async function left(o: string): Promise<Record<string, number>> {
  return owner.tx(async (s) => {
    await s.query("select set_config('neuron.org', $1, true)", [o]);
    const ts = await s.query<{ table_name: string }>("select distinct table_name from information_schema.columns where table_schema = 'public' and column_name = 'org_id'");
    const out: Record<string, number> = {};
    for (const { table_name: t } of ts) {
      const [{ n }] = await s.query<{ n: number }>(`select count(*)::int as n from ${t} where org_id = $1`, [o]) as [{ n: number }];
      if (n) out[t] = n;
    }
    const [{ n }] = await s.query<{ n: number }>("select count(*)::int as n from orgs where id = $1", [o]) as [{ n: number }];
    if (n) out.orgs = n;
    return out;
  });
}

it("주인이 아닌 구성원·에이전트·서비스·범위 열쇠는 막고, 조직 id가 틀리면 지우지 않는다", async () => {
  await d.putItem({ org }, { id: "mine", kind: "note", line: "내 항목" });
  await d.addAgent({ org, who: "owner" }, "helper", "owner");
  await d.invite({ org, who: "owner" }, "guest", "read");
  const owner_only = { ok: false, blocked: true, reason: "조직 지우기는 조직 주인(사람)만 해요" };
  expect(await d.eraseOrg({ org }, org)).toEqual(owner_only);
  expect(await d.eraseOrg({ org, who: "helper" }, org)).toEqual(owner_only);
  expect(await d.eraseOrg({ org, scope: "mine" }, org)).toEqual(owner_only);
  expect(await d.eraseOrg({ org, who: "owner" }, "org-keep")).toMatchObject({ ok: false, blocked: true });
  expect((await left(org)).items).toBe(1);
});

it("사람 주인이 조직 id를 적으면 그 조직의 행이 표마다 모두 사라지고 다른 조직은 그대로다", async () => {
  const r = await d.eraseOrg({ org, who: "owner" }, org);
  expect(r.ok && r.erased).toBeGreaterThan(0);
  expect(await left(org)).toEqual({});
  expect((await left("org-keep")).items).toBe(1);
});
