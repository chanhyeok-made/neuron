/** 마이그레이션: 이름 차례로, 한 번씩(여러 번 돌려도 같다), 하나마다 트랜잭션 @intent principle:data.safe-migrations@1 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Sql } from "./ports";

export const MIGRATIONS_DIR = join(import.meta.dirname, "..", "migrations");

export async function migrate(owner: Sql, dir = MIGRATIONS_DIR): Promise<string[]> {
  await owner.exec("create table if not exists neuron_migrations (name text primary key, at timestamptz not null default now())");
  const done = new Set((await owner.query<{ name: string }>("select name from neuron_migrations")).map((r) => r.name));
  const ran: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    const text = readFileSync(join(dir, name), "utf8");
    await owner.tx(async (s) => { await s.exec(text); await s.query("insert into neuron_migrations(name) values ($1)", [name]); });
    ran.push(name);
  }
  return ran;
}
