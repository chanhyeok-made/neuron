/** 이미지의 입구: 표 주인 주소로 migrate, 앱 역할 주소로 serve. 이미지와 같은 묶음(npm run build:server → server/dist/main.js)을 진짜 Postgres에서 프로세스로 돌려 본다 */
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { enginePostgres, freePort } from "../scenarios/engines";

const ROOT = join(import.meta.dirname, "..", "..");
const MAIN = join(ROOT, "server", "dist", "main.js");
const NODE = process.execPath;
let e: Awaited<ReturnType<typeof enginePostgres.open>>;
beforeAll(async () => {
  const b = spawnSync("npm", ["run", "-s", "build:server"], { cwd: ROOT, encoding: "utf8" });
  expect(b.status, b.stderr).toBe(0);
  e = await enginePostgres.open();
}, 60_000);
afterAll(() => e.close());

it("DATABASE_URL이 없거나 일을 모르면 분명히 실패한다", () => {
  const none = spawnSync(NODE, [MAIN, "serve"], { env: { ...process.env, DATABASE_URL: "" }, encoding: "utf8" });
  expect(none.status).toBe(1);
  expect(none.stderr).toContain("DATABASE_URL이 없어요");
  const bad = spawnSync(NODE, [MAIN, "nope"], { env: { ...process.env, DATABASE_URL: e.urls!.owner }, encoding: "utf8" });
  expect(bad.status).toBe(1);
  expect(bad.stderr).toContain("모르는 일이에요: nope");
}, 30_000);

it("migrate는 표를 만들고 끝나며, serve는 앱 역할로 문을 열고 SIGTERM에 0으로 닫는다", async () => {
  const m = spawnSync(NODE, [MAIN, "migrate"], { env: { ...process.env, DATABASE_URL: e.urls!.owner }, encoding: "utf8" });
  expect(m.stderr).toBe("");
  expect(m.stdout).toContain("001_floor.sql");
  expect(m.status).toBe(0);
  const port = await freePort();
  const p = spawn(NODE, [MAIN, "serve"], { env: { ...process.env, DATABASE_URL: e.urls!.app, PORT: String(port) } });
  await new Promise<void>((ok, no) => { p.stdout.on("data", (b: Buffer) => { if (b.toString().includes("받아요")) ok(); }); p.once("exit", (c) => no(new Error(`serve가 ${c}로 끝났어요`))); });
  expect((await fetch(`http://127.0.0.1:${port}/healthz`)).status).toBe(200);
  // 앱 역할로 열쇠 표를 읽어 본다(행 보안 아래라 없는 열쇠는 401)
  expect((await fetch(`http://127.0.0.1:${port}/v1/items`, { headers: { authorization: "Bearer nk_nope" } })).status).toBe(401);
  const code = new Promise<number | null>((ok) => p.once("exit", ok));
  p.kill("SIGTERM");
  expect(await code).toBe(0);
}, 60_000);

it("migrate를 여럿이 동시에 돌려도 한 번만 돌고 아무도 실패하지 않는다(파드마다 앞 컨테이너)", async () => {
  const f = await enginePostgres.open();
  try {
    const { migrate } = await import("./migrate");
    const { openPostgres } = await import("./postgres");
    const owners = [0, 1, 2, 3].map(() => openPostgres(f.urls!.owner, { max: 1 }));
    const ran = await Promise.all(owners.map((o) => migrate(o)));
    expect(ran.flat()).toEqual(["001_floor.sql"]);
    await Promise.all(owners.map((o) => o.close()));
  } finally {
    await f.close();
  }
}, 60_000);
