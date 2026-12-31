/** 바닥의 DB 막음: 행 보안이 조직 하나만 보게 하고, 모든 표가 그 아래에 있다 @intent principle:meta.check-over-memory@1 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { door, STORE_READ_WHERE } from "./door";
import { migrate } from "./migrate";
import type { Sql } from "./ports";
import { ENGINES } from "../scenarios/engines";

describe.each(ENGINES.map((e) => [e.name, e] as const))("엔진 %s", (_name, engine) => {
  let owner: Sql, app: Sql, close: () => Promise<void>;
  beforeAll(async () => {
    const p = await engine.open();
    owner = p.owner;
    close = p.close;
    expect(await migrate(owner)).toEqual(["001_floor.sql", "002_links.sql", "003_policies.sql", "004_member_numbers.sql", "005_link_order.sql", "006_org_name.sql", "007_invites.sql", "008_render_days.sql", "009_lifecycle_sweep.sql", "010_erase_org.sql", "011_bundles.sql", "012_bundle_receipts.sql", "013_render_fills.sql", "014_emer_org.sql", "015_proposal_maker.sql", "016_item_orgs.sql", "017_item_orgs_read.sql", "018_orgs_owner_read.sql", "019_item_changes_by_number.sql", "020_door_keys.sql", "021_item_body_paths.sql", "022_item_body_columns.sql", "023_packs.sql", "024_pack_remove.sql", "025_pack_read.sql", "026_pack_firsts.sql", "027_pack_tags.sql"]);
    // 여러 번 돌려도 같다
    expect(await migrate(owner)).toEqual([]);
    // 표마다 조직 id와 행 보안(주인도 따름)을 슈퍼유저일 때 읽어 둔다
    tables = await owner.query<T>(`select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as force,
      exists(select 1 from information_schema.columns k where k.table_name = c.relname and k.column_name in ('org_id')) as has_org
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`);
    role = (await owner.query<{ rolsuper: boolean; rolbypassrls: boolean }>("select rolsuper, rolbypassrls from pg_roles where rolname = 'neuron_app'"))[0];
    app = await p.app();
    const d = door(app);
    await d.createOrg("org-a");
    await d.createOrg("org-b");
    await d.putItem({ org: "org-a" }, { id: "rule:a", kind: "rule" });
    await d.putItem({ org: "org-b" }, { id: "rule:b", kind: "rule" });
  });
  afterAll(() => close());
  type T = { name: string; rls: boolean; force: boolean; has_org: boolean };
  let tables: T[] = [];
  let role: { rolsuper: boolean; rolbypassrls: boolean } | undefined;

  describe("바닥: 조직 격리", () => {
    it("앱 역할은 슈퍼유저도 BYPASSRLS도 아니다", () => {
      expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
    });
    it("마이그레이션 기록 말고 모든 표에 조직 id가 있고(조직 표는 제 id), 행 보안을 켜고 주인도 따르게 했다", () => {
      const bad = tables.filter((t) => t.name !== "neuron_migrations" && !(t.rls && t.force && (t.has_org || t.name === "orgs")));
      expect(bad.map((t) => t.name)).toEqual([]);
      expect(tables.length).toBeGreaterThan(4);
    });
    it("조직을 정하지 않으면 아무 행도 안 보이고, 조직 A로는 B의 행이 org_id로 콕 집어도 안 보인다", async () => {
      expect(await app.query("select id from items")).toEqual([]);
      const seen = await app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-a', true)"); return s.query<{ id: string }>("select id from items where org_id in ('org-a', 'org-b')"); });
      expect(seen.map((r) => r.id)).toEqual(["rule:a"]);
    });
    it("조직 A로 B의 행을 쓰거나 고치지 못한다", async () => {
      await expect(app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-a', true)"); await s.query("insert into items(org_id, id, kind) values ('org-b', 'rule:x', 'rule')"); })).rejects.toThrow(/row-level security/);
      const n = await app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-a', true)"); return s.query("update items set line = 'x' where org_id = 'org-b' returning id"); });
      expect(n).toEqual([]);
    });
    it("확인표의 번호는 이어진 조직의 구성원으로만 부르고, 여러 조직이면 골라야 하며, 종류가 다르면 막는다", async () => {
      const d = door(app);
      const n = "0123456789abcdef", a = { number: n, kind: "agent" as const, scope: "write" as const };
      expect(await d.callerOfAssertion(a)).toEqual({ ok: false, reason: expect.stringContaining("없어요") });
      await d.putMember({ org: "org-a" }, "bot-a", "agent", []);
      await d.putMember({ org: "org-b" }, "bot-b", "agent", []);
      expect(await d.memberNumber({ org: "org-a", who: "bot-a" }, "bot-a", n)).toMatchObject({ ok: false });
      expect(await d.memberNumber({ org: "org-a" }, "nobody", n)).toMatchObject({ ok: false });
      expect(await d.memberNumber({ org: "org-a" }, "bot-a", n)).toEqual({ ok: true });
      expect(await d.callerOfAssertion(a)).toEqual({ ok: true, caller: { org: "org-a", who: "bot-a", number: n, kind: "agent" } });
      expect(await d.callerOfAssertion({ ...a, scope: "read" })).toEqual({ ok: true, caller: { org: "org-a", who: "bot-a", number: n, kind: "agent", readOnly: true } });
      expect(await d.callerOfAssertion({ ...a, kind: "person" })).toMatchObject({ ok: false });
      await d.memberNumber({ org: "org-b" }, "bot-b", n);
      expect(await d.callerOfAssertion(a)).toMatchObject({ ok: false, reason: expect.stringContaining("neuron-org") });
      expect(await d.callerOfAssertion(a, "org-b")).toEqual({ ok: true, caller: { org: "org-b", who: "bot-b", number: n, kind: "agent" } });
      // 번호 줄은 번호 하나로만 보이고, 조직을 정하지 않으면 안 보인다
      expect(await app.query("select number from member_numbers")).toEqual([]);
    });
    it("열쇠는 원문이 아니라 해시로 두고, 열쇠 하나로 제 조직만 찾는다. 끊은 열쇠는 못 쓴다", async () => {
      const d = door(app);
      const raw = await d.issueKey({ org: "org-a" }, "k1");
      expect(await d.callerOfKey(raw)).toEqual({ org: "org-a" });
      expect(await d.callerOfKey("nk_nope")).toBeUndefined();
      const stored = await app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-a', true)"); return s.query<{ key_hash: string }>("select key_hash from keys where id = 'k1'"); });
      expect(stored[0]!.key_hash).not.toContain(raw);
      await app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-a', true)"); await s.query("update keys set revoked_at = now() where id = 'k1'"); });
      expect(await d.callerOfKey(raw)).toBeUndefined();
    });
    it("바뀐 기록은 덧붙이기만 한다(앱 역할은 고치거나 지우지 못한다)", async () => {
      await expect(app.tx(async (s) => { await s.query("select set_config('neuron.org', 'org-a', true)"); await s.query("delete from item_changes"); })).rejects.toThrow(/permission denied/);
    });
  });

  // 행 보안 아래에서는 jsonb 함수(->>) 조건이 색인 조건이 못 되어 조직 항목을 모두 훑었다(021 색인이 운영에서 안 쓰임, 2026-12-25)
  // 운영과 같은 진짜 Postgres에서만 본다: PGlite는 앱을 연 뒤 세션 역할이 앱이라 통계(analyze)를 못 모아 계획이 판정을 못 가른다
  describe.skipIf(engine.name === "pglite")("바닥: 원천 읽기는 앱 역할로도 색인으로 찾는다", () => {
    // 계획이 색인을 고를 만큼 행을 채우고 통계를 모은다(빈 표면 어느 길이든 싸서 판정이 안 갈린다)
    beforeAll(async () => {
      await app.tx(async (s) => {
        await s.query("select set_config('neuron.org', 'org-a', true)");
        await s.query(`insert into items(org_id, id, kind, line, body) select 'org-a', 'plan:' || g, case when g % 3 = 0 then 'doc' else 'rule' end, '',
          jsonb_build_object('row', jsonb_build_object('id', 'r' || g, 'doc', 'x' || (g % 400)), 'parent', 'p' || (g % 300), 'doc', 'q' || (g % 500)) from generate_series(1, 5000) g`);
      });
      await owner.exec("analyze items");
    });
    const planOf = (text: string, params: unknown[]) => app.tx(async (s) => {
      await s.query("select set_config('neuron.org', 'org-a', true)");
      return (await s.query<{ "QUERY PLAN": string }>(`explain ${text}`, params)).map((r) => r["QUERY PLAN"]).join("\n");
    });
    it.each([
      ["byStoreIds", ["org-a", ["r1", "d1"], ["doc"], ["rule"]]],
      ["under", ["org-a", "d1", ["doc"], "memory"]],
    ] as const)("%s: 몸의 길이 거름이 아니라 색인 조건이다", async (name, params) => {
      const plan = await planOf(`select id from items where ${STORE_READ_WHERE[name]}`, [...params]);
      expect(plan).toMatch(/Index Cond: .*body_(row_id|parent|doc|row_doc)/);
    });
  });
});
