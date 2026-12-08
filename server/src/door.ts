/**
 * 문 하나(파사드): 웹·CLI·MCP·파일 하나 꼴이 모두 이 길만 부른다. 모든 읽기·쓰기는 조직을 정한 트랜잭션 안에서 돌고,
 * 조직 경계는 이 코드가 아니라 DB 행 보안이 막는다(여기서 org_id로 거르는 것은 뜻을 드러낼 뿐이다).
 * 못 보는 항목은 빈 답이 아니라 막힘으로 답한다(없는 것과 남의 것을 가르지 않아 있는지도 새지 않는다)
 * @intent principle:code.one-facade@1 principle:code.one-api@1
 */
import { createHash, randomBytes } from "node:crypto";
import type { Sql } from "./ports";

export type Caller = { org: string; scope?: string };
export type ItemIn = { id: string; kind: string; line?: string; body?: Record<string, unknown>; scope?: string };
export type Item = Required<Omit<ItemIn, "scope">> & { scope: string | null; rev: number };
export type Got = { ok: true; item: Item } | { ok: false; blocked: true };

/** 열쇠 원문의 최소 길이(짧은 값은 추측으로 뚫린다) */
export const MIN_KEY = 32;
export const ID = /^[a-z][a-z0-9-]*(?::[a-z0-9][a-z0-9.-]*)*$/;
export const hashKey = (raw: string) => createHash("sha256").update(raw).digest("hex");

type Row = { id: string; kind: string; line: string; body: Record<string, unknown>; scope_id: string | null; rev: number };
const itemOf = (r: Row): Item => ({ id: r.id, kind: r.kind, line: r.line, body: r.body, scope: r.scope_id, rev: r.rev });

export function door(sql: Sql) {
  const asOrg = <T>(org: string, fn: (s: Sql) => Promise<T>) =>
    sql.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [org]); return fn(s); });

  return {
    /** 조직 만들기(가입이 부른다). 이미 있으면 그대로 */
    async createOrg(org: string, plan = "free"): Promise<void> {
      if (!ID.test(org)) throw new Error(`조직 id 모양이 아니에요: ${org}`);
      await asOrg(org, (s) => s.query("insert into orgs(id, plan) values ($1, $2) on conflict (id) do nothing", [org, plan]));
    },
    /** 열쇠 내기: 원문은 이때 한 번만 돌려주고 DB에는 해시만 둔다 */
    /** 열쇠를 낸다. raw를 주면 그 원문의 해시만 저장한다(금고가 만든 값을 안 보고 등록하는 길) */
    async issueKey(c: Caller, id: string, raw = `nk_${randomBytes(24).toString("base64url")}`): Promise<string> {
      if (raw.length < MIN_KEY) throw new Error(`열쇠 원문이 ${MIN_KEY}자보다 짧아요`);
      await asOrg(c.org, (s) => s.query("insert into keys(org_id, id, key_hash, scope_id) values ($1, $2, $3, $4)", [c.org, id, hashKey(raw), c.scope ?? null]));
      return raw;
    },
    /** 열쇠 → 부르는 쪽. 끊었거나 모르는 열쇠는 undefined */
    async callerOfKey(raw: string): Promise<Caller | undefined> {
      const h = hashKey(raw);
      return sql.tx(async (s) => {
        await s.query("select set_config('neuron.key', $1, true)", [h]);
        const [r] = await s.query<{ org_id: string; scope_id: string | null }>("select org_id, scope_id from keys where key_hash = $1 and revoked_at is null", [h]);
        return r ? { org: r.org_id, ...(r.scope_id ? { scope: r.scope_id } : {}) } : undefined;
      });
    },
    async putItem(c: Caller, it: ItemIn, why?: string): Promise<Item> {
      if (!ID.test(it.id)) throw new Error(`항목 id 모양이 아니에요: ${it.id}`);
      return asOrg(c.org, async (s) => {
        const [before] = await s.query<Row>("select id, kind, line, body, scope_id, rev from items where org_id = $1 and id = $2", [c.org, it.id]);
        const [row] = await s.query<Row>(
          `insert into items(org_id, id, kind, line, body, scope_id) values ($1, $2, $3, $4, $5, $6)
           on conflict (org_id, id) do update set kind = excluded.kind, line = excluded.line, body = excluded.body, scope_id = excluded.scope_id, rev = items.rev + 1, updated_at = now()
           returning id, kind, line, body, scope_id, rev`,
          [c.org, it.id, it.kind, it.line ?? "", JSON.stringify(it.body ?? {}), it.scope ?? c.scope ?? null],
        );
        const after = itemOf(row!);
        await s.query("insert into item_changes(org_id, item_id, before, after, why, by) values ($1, $2, $3, $4, $5, $6)", [c.org, it.id, before ? JSON.stringify(itemOf(before)) : null, JSON.stringify(after), why ?? null, c.scope ?? null]);
        return after;
      });
    },
    async getItem(c: Caller, id: string): Promise<Got> {
      const [r] = await asOrg(c.org, (s) => s.query<Row>("select id, kind, line, body, scope_id, rev from items where org_id = $1 and id = $2", [c.org, id]));
      return r ? { ok: true, item: itemOf(r) } : { ok: false, blocked: true };
    },
    async listItems(c: Caller): Promise<Item[]> {
      return (await asOrg(c.org, (s) => s.query<Row>("select id, kind, line, body, scope_id, rev from items where org_id = $1 order by id", [c.org]))).map(itemOf);
    },
  };
}
export type Door = ReturnType<typeof door>;
