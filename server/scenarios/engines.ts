/**
 * 시험이 여는 두 엔진: PGlite(파일 하나 꼴)와 진짜 Postgres(스스로 띄운 서버·서비스 꼴). 같은 마이그레이션·같은 시험을 둘에서 돌린다.
 * 진짜 Postgres는 NEURON_TEST_PG(슈퍼유저 접속 주소)가 오면 그것을, 없으면 embedded-postgres로 이 시험 프로세스 안에 하나 띄운다(도커 없이 어디서나).
 * 열 때마다 새 데이터베이스를 만들어 시험끼리 섞이지 않는다. 운영(CNPG)과 같게: 마이그레이션은 슈퍼유저가 아닌 DB 주인(neuron_owner)으로,
 * 앱은 미리 만든 로그인 역할 neuron_app으로 바로 접속한다(역할 바꾸기 없이)
 */
import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { openPglite } from "../src/pglite";
import { openPostgres } from "../src/postgres";
import type { Sql } from "../src/ports";

/** owner: 마이그레이션을 돌리는 주인, app(): 앱 역할로 도는 쪽(마이그레이션 뒤에 부른다) */
export type Engine = { name: "pglite" | "postgres"; open(): Promise<{ owner: Sql; app(): Promise<Sql>; close(): Promise<void>; urls?: { owner: string; app: string } }> };

export const freePort = () => new Promise<number>((ok, no) => {
  const s = createServer();
  s.once("error", no);
  s.listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); });
});

let server: Promise<{ url: (db: string) => string; stop(): Promise<void> }> | undefined;
let users = 0;
async function startServer() {
  const given = process.env.NEURON_TEST_PG;
  if (given) return { url: (db: string) => { const u = new URL(given); u.pathname = `/${db}`; return u.toString(); }, stop: async () => {} };
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const port = await freePort();
  const pgx = new EmbeddedPostgres({ databaseDir: join(mkdtempSync(join(tmpdir(), "neuron-pg-")), "data"), port, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pgx.initialise();
  await pgx.start();
  return { url: (db: string) => `postgres://postgres:postgres@127.0.0.1:${port}/${db}`, stop: () => pgx.stop() };
}

const postgres: Engine = {
  name: "postgres",
  open: async () => {
    users++;
    server ??= startServer();
    const srv = await server;
    const db = `neuron_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const admin = new pg.Client({ connectionString: srv.url("postgres") });
    await admin.connect();
    try {
      for (const r of ["neuron_owner", "neuron_app"]) {
        await admin.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${r}') then create role ${r} login password '${r}'; end if; end $$`);
      }
      await admin.query(`create database ${db} owner neuron_owner`);
    } finally {
      await admin.end();
    }
    const as = (r: string) => { const u = new URL(srv.url(db)); u.username = r; u.password = r; return u.toString(); };
    const owner = openPostgres(as("neuron_owner"));
    let app: Sql | undefined;
    return {
      owner,
      urls: { owner: as("neuron_owner"), app: as("neuron_app") },
      app: async () => (app ??= openPostgres(as("neuron_app"))),
      close: async () => {
        await app?.close();
        await owner.close();
        if (--users === 0) { const s = server; server = undefined; await (await s)?.stop(); }
      },
    };
  },
};

const pglite: Engine = {
  name: "pglite",
  open: async () => {
    const p = await openPglite(join(mkdtempSync(join(tmpdir(), "neuron-file-")), "neuron.db"));
    return { owner: p.owner, app: () => p.asRole(), close: () => p.owner.close() };
  },
};

export const ENGINES: readonly Engine[] = [pglite, postgres];
export const enginePglite = pglite;
export const enginePostgres = postgres;
