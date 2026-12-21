/** Sql 어댑터: 띄운 Postgres(node-postgres 풀). 스스로 띄운 서버와 우리 서비스가 쓴다. PGlite와 같은 SQL·같은 행 보안 */
import pg from "pg";
import type { Sql } from "./ports";

type Q = Pick<pg.PoolClient, "query">;
const run = async <T>(q: Q, text: string, params?: readonly unknown[]) => (await q.query(text, params ? [...params] : undefined)).rows as T[];

/**
 * 열기: url은 접속 주소(운영에서는 DATABASE_URL). 마이그레이션은 DB 주인의 주소로, 앱은 앱 역할(neuron_app)의 주소로 따로 연다.
 * 조직 설정은 tx 안에서만 사니(set_config …, true) 풀의 연결끼리 섞이지 않는다
 */
export function openPostgres(url: string, opts: { max?: number } = {}): Sql {
  const pool = new pg.Pool({ connectionString: url, max: opts.max ?? 10 });
  // 쉬는 연결이 끊기면(DB 재시작·장애 넘김) 풀이 그 연결을 버린다: 알리기만 하고 프로세스를 죽이지 않는다 @intent principle:code.contain-failure@1
  pool.on("error", (e) => { console.error(`neuron: 쉬는 DB 연결이 끊겼어요: ${e.message}`); });
  const inner = (c: pg.PoolClient): Sql => ({
    query: (text, params) => run(c, text, params),
    exec: async (text) => { await c.query(text); },
    tx: () => Promise.reject(new Error("트랜잭션 안의 트랜잭션은 없어요")),
    close: () => Promise.reject(new Error("트랜잭션 안에서는 닫지 않아요")),
  });
  return {
    query: (text, params) => run(pool, text, params),
    exec: async (text) => { await pool.query(text); },
    tx: async (fn) => {
      const c = await pool.connect();
      try {
        await c.query("begin");
        const out = await fn(inner(c));
        await c.query("commit");
        return out;
      } catch (e) {
        await c.query("rollback").catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
    close: () => pool.end(),
    load: () => ({ waiting: pool.waitingCount, busy: pool.totalCount - pool.idleCount }),
  };
}
