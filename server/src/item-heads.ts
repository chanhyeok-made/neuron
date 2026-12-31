/**
 * 항목 판 목록: 조건에 맞는 줄의 id와 판 표시를, 줄을 묶음으로 나눈 지문만 견주고 지문이 달라진 묶음만 다시 받아 준다.
 * 조직 전체의 (id, rev) 목록은 16,000줄이라 부름마다 약 0.9MB였고, 5분에 47번 받아 그것만으로 하루 약 10GB였다(운영 로그 db_read, 2026-12-27).
 * 묶음 지문도 전체 지문(묶음 지문의 xor)이 달라졌을 때만 받는다: 문서 하나를 읽을 때마다 지문 64개(약 1.1KB)를 받아 하루 약 77MB였다(2026-12-28).
 * 볼 줄과 지문은 늘 DB가 그 자리에서 셈하니 쓰기 바로 뒤 읽기도 그대로다(DB 안의 훑기는 남고, 받는 양만 준다).
 * 지문은 목록보다 먼저 읽는다: 그사이 쓰기가 들면 새 목록이 옛 지문에 붙을 뿐이고, 다음 부름이 새 지문을 보고 다시 받는다
 * @intent principle:code.only-changed@2
 */
import type { Sql } from "./ports";

/** v는 판 표시(rev와 그 줄을 쓴 트랜잭션 xmin): 되돌려진 쓰기나 지우고 다시 만든 줄이 같은 rev로 섞이지 않게 */
export type Head = { id: string; rev: number; v: string };
export const HEAD_VERSION_SQL = "rev || '.' || xmin";
/** 묶음 수: 많으면 지문이, 적으면 바뀐 묶음이 커진다(16,000줄이면 묶음 하나가 250줄) */
const BUCKETS = 64;
const BUCKET_SQL = `(hashtextextended(id, 0) & ${BUCKETS - 1})::int`;
/** 들고 있을 줄 수의 위(조건마다 따로 센다): 넘으면 가장 오래 안 쓴 조건부터 버린다. 하나에 100바이트쯤으로 어림해 12MB 안팎이다 */
export const ITEM_HEADS_MAX = 120_000;

/** 묶음 지문의 xor를 bigint 글로(Postgres의 bit_xor와 같은 셈). 빈 목록은 null */
const totalOf = (prints: readonly string[]): string | null => (prints.length ? BigInt.asIntN(64, prints.reduce((t, p) => t ^ BigInt(p), 0n)).toString() : null);

type Bucket = { print: string; heads: Head[] };
const byId = (a: Head, b: Head) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function itemHeads(max = ITEM_HEADS_MAX) {
  const kept = new Map<string, { buckets: Map<number, Bucket>; heads: Head[]; total: string | null; n: number }>();
  let total = 0;
  const drop = (key: string) => { const e = kept.get(key); if (e) { total -= e.n; kept.delete(key); } };
  return {
    /** cond는 where 뒤의 조건이다($1은 늘 조직 id). 부르는 쪽이 행 보안의 조직을 정한 트랜잭션 안에서 부른다. id 차례로 준다 */
    async read(s: Sql, org: string, cond: string, params: readonly unknown[]): Promise<Head[]> {
      const key = JSON.stringify([org, cond, params]), was = kept.get(key), old = was?.buckets;
      // 전체 지문이 아는 것과 같으면 0줄이 온다. 맞는 줄이 하나도 없는 때는 그것과 섞이지 않게 표시 줄(b = -1)이 온다
      const got = await s.query<{ b: number; print: string }>(
        `with p as (select ${BUCKET_SQL} as b, bit_xor(hashtextextended(id || '.' || ${HEAD_VERSION_SQL}, 1)) as x from items where ${cond} group by 1)
         select b, x::text as print from p where (select bit_xor(x) from p) is distinct from $${params.length + 2}::bigint
         union all select -1, '' where not exists (select 1 from p)`, [org, ...params, was?.total ?? null]);
      if (was && !got.length) { kept.delete(key); kept.set(key, was); return was.heads; }
      const prints = got.filter(({ b }) => b >= 0);
      const now = new Map<number, Bucket>(), changed: number[] = [];
      for (const { b, print } of prints) {
        const same = old?.get(b);
        if (same?.print === print) now.set(b, same); else { now.set(b, { print, heads: [] }); changed.push(b); }
      }
      if (changed.length) {
        const got = await s.query<Head & { b: number }>(
          `select id, rev, ${HEAD_VERSION_SQL} as v, ${BUCKET_SQL} as b from items where (${cond}) and ${BUCKET_SQL} = any($${params.length + 2}::int[])`, [org, ...params, changed]);
        for (const { b, ...h } of got) now.get(b)?.heads.push(h);
      }
      const heads = [...now.values()].flatMap((b) => b.heads).sort(byId);
      drop(key);
      kept.set(key, { buckets: now, heads, total: totalOf(prints.map((p) => p.print)), n: heads.length + 1 });
      total += heads.length + 1;
      for (const k of kept.keys()) { if (total <= max) break; drop(k); }
      return heads;
    },
    size: () => total,
  };
}
