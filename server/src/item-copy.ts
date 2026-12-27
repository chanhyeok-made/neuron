/**
 * 항목 줄 사본: 본문을 여러 줄 읽는 길은 먼저 맞는 줄의 id와 판 표시만 읽고, 사본과 다른 줄만 본문째 받는다.
 * 큰 데이터베이스(3,500줄 3.8MB) 하나를 부름마다 통째로 받아 DB가 하루 약 55GB를 내보냈다(2026-12-27). 볼 줄은 늘 DB가 그 자리에서 정하니 쓰기 바로 뒤 읽기도 그대로다.
 * 판 표시는 rev와 xmin(그 줄을 쓴 트랜잭션)이다: rev만으로는 쓰는 중에 읽은 줄이 되돌려진 뒤 다른 쓰기가 같은 rev를 달거나, 조직을 지우고 다시 만들면 다른 글이 같은 판으로 보인다.
 * 나누는 줄의 몸은 얼려 둔다: 받은 쪽이 고치면 조용히 섞이지 않고 그 자리에서 실패한다
 * @intent principle:code.only-changed@1 principle:data.fail-loudly@1
 */
import { HEAD_VERSION_SQL, type Head, itemHeads } from "./item-heads";
import type { Sql } from "./ports";

export type CopyRow = { id: string; kind: string; line: string; body: Record<string, unknown>; scope_id: string | null; rev: number };
type Kept = { v: string; row: CopyRow; w: number };
/** 사본 글자 수의 위: 넘으면 가장 오래 안 쓴 줄부터 버린다(다음에 다시 받을 뿐이다). 조직 항목 모두가 약 14M자다(2026-12-27) */
export const ITEM_COPY_CHARS = 24_000_000;

const freeze = <T>(v: T): T => {
  if (v && typeof v === "object" && !Object.isFrozen(v)) { Object.freeze(v); for (const x of Object.values(v)) freeze(x); }
  return v;
};

export function itemCopy(maxChars = ITEM_COPY_CHARS) {
  const kept = new Map<string, Kept>();
  const heads = itemHeads();
  let chars = 0;
  const drop = (k: string) => { const e = kept.get(k); if (e) { chars -= e.w; kept.delete(k); } };
  /** 목록의 줄을 본문째: 사본과 판이 다른 줄만 받는다 */
  const fill = async (s: Sql, org: string, want: readonly Pick<Head, "id" | "v">[]): Promise<CopyRow[]> => {
    const found = new Map<string, CopyRow>();
    const missing: string[] = [];
    for (const { id, v } of want) {
      const k = `${org}\n${id}`, e = kept.get(k);
      if (e?.v === v) { kept.delete(k); kept.set(k, e); found.set(id, e.row); } else missing.push(id);
    }
    if (missing.length) {
      const got = await s.query<Omit<CopyRow, "body"> & { v: string; body: string }>(
        `select id, kind, line, body::text as body, scope_id, rev, ${HEAD_VERSION_SQL} as v from items where org_id = $1 and id = any($2::text[])`, [org, missing]);
      for (const { v, body, ...r } of got) {
        const row = freeze({ ...r, body: JSON.parse(body) as Record<string, unknown> }), k = `${org}\n${r.id}`, w = body.length + r.line.length + 200;
        drop(k);
        kept.set(k, { v, row, w });
        chars += w;
        found.set(r.id, row);
      }
      for (const k of kept.keys()) { if (chars <= maxChars) break; drop(k); }
    }
    // 두 읽기 사이에 지워진 줄은 뺀다
    return want.flatMap(({ id }) => found.get(id) ?? []);
  };
  return {
    /** cond는 where 뒤의 조건이다. $1은 늘 조직 id이고, 부르는 쪽이 행 보안의 조직을 정한 트랜잭션 안에서 부른다. 부름마다 다른 id 몇 개를 집을 때 쓴다 */
    async rows(s: Sql, org: string, cond: string, params: readonly unknown[]): Promise<CopyRow[]> {
      return fill(s, org, await s.query<Pick<Head, "id" | "v">>(`select id, ${HEAD_VERSION_SQL} as v from items where ${cond}`, [org, ...params]));
    },
    /** rows와 같은 답을 id 차례로. 같은 조건을 되풀이해 읽는 묶음(문서 하나의 줄, 책 하나)에 쓴다: 판 목록도 바뀐 묶음만 받는다(item-heads.ts) */
    async set(s: Sql, org: string, cond: string, params: readonly unknown[]): Promise<CopyRow[]> {
      return fill(s, org, await heads.read(s, org, cond, params));
    },
    chars: () => chars,
  };
}
