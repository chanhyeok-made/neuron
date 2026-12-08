/** Sql 어댑터: PGlite(임베디드 Postgres). 파일 하나 꼴과 시험이 쓴다. 같은 SQL·같은 행 보안 */
import { PGlite, type Transaction } from "@electric-sql/pglite";
import type { Sql } from "./ports";

type Q = Pick<Transaction, "query" | "exec">;
const wrap = (q: Q, tx: Sql["tx"], close: Sql["close"]): Sql => ({
  query: async <T>(text: string, params?: readonly unknown[]) => (await q.query<T>(text, params ? [...params] : undefined)).rows,
  exec: async (text) => { await q.exec(text); },
  tx,
  close,
});

/** 열기: dataDir가 없으면 메모리. 마이그레이션은 owner(슈퍼유저)로 돌리고, 앱은 role(기본 neuron_app)로 돈다 */
export async function openPglite(dataDir?: string): Promise<{ owner: Sql; asRole: (role?: string) => Promise<Sql>; db: PGlite }> {
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  const close = () => db.close();
  const tx: Sql["tx"] = (fn) => db.transaction((t) => fn(wrap(t, () => Promise.reject(new Error("트랜잭션 안의 트랜잭션은 없어요")), close)));
  const owner = wrap(db, tx, close);
  // PGlite는 연결이 하나라 역할을 세션째 바꾼다: 그 뒤로 owner와 앱이 같은 역할로 돈다(앱을 연 뒤에 마이그레이션하지 않는다)
  const asRole = async (role = "neuron_app") => { await db.exec(`set role ${role.replace(/[^a-z0-9_]/g, "")}`); return owner; };
  return { owner, asRole, db };
}
