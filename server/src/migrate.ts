/** 마이그레이션: 이름 차례로, 한 번씩(여러 번·동시에 돌려도 같다), 하나마다 트랜잭션 @intent principle:data.safe-migrations@1 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Sql } from "./ports";

export const MIGRATIONS_DIR = join(import.meta.dirname, "..", "migrations");

/** 배포마다 Job 하나가 돌리지만 다시 하거나 겹치면 여럿이 동시에 부를 수 있다: 트랜잭션 잠금 하나로 줄 세우고, 잠근 뒤에 한 것을 다시 본다 */
const LOCK = "select pg_advisory_xact_lock(hashtext('neuron_migrations'))";

export async function migrate(owner: Sql, dir = MIGRATIONS_DIR): Promise<string[]> {
  await owner.tx(async (s) => { await s.query(LOCK); await s.exec("create table if not exists neuron_migrations (name text primary key, at timestamptz not null default now())"); });
  const ran: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const text = readFileSync(join(dir, name), "utf8");
    const did = await owner.tx(async (s) => {
      await s.query(LOCK);
      if ((await s.query("select 1 from neuron_migrations where name = $1", [name])).length) return false;
      await s.exec(text);
      await s.query("insert into neuron_migrations(name) values ($1)", [name]);
      return true;
    });
    if (did) ran.push(name);
  }
  return ran;
}
