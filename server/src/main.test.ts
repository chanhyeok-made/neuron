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
  const half = spawnSync(NODE, [MAIN, "issue-key", "org-a"], { env: { ...process.env, DATABASE_URL: e.urls!.app }, encoding: "utf8" });
  expect(half.status).toBe(1);
}, 30_000);

it("migrate는 표를 만들고 끝나며, serve는 앱 역할로 문을 열고 SIGTERM에 0으로 닫는다", async () => {
  const m = spawnSync(NODE, [MAIN, "migrate"], { env: { ...process.env, DATABASE_URL: e.urls!.owner }, encoding: "utf8" });
  expect(m.stderr).toBe("");
  expect(m.stdout).toContain("001_floor.sql");
  expect(m.status).toBe(0);
  const port = await freePort();
  const p = spawn(NODE, [MAIN, "serve"], { env: { ...process.env, DATABASE_URL: e.urls!.app, PORT: String(port) } });
  const warmed = new Promise<void>((ok) => { p.stdout.on("data", (b: Buffer) => { if (b.toString().includes("데웠어요")) ok(); }); });
  await new Promise<void>((ok, no) => { p.stdout.on("data", (b: Buffer) => { if (b.toString().includes("받아요")) ok(); }); p.once("exit", (c) => no(new Error(`serve가 ${c}로 끝났어요`))); });
  // 데우기(앱 역할로 항목이 있는 조직을 읽어 짓기)를 마친 뒤에 준비됨을 낸다
  await warmed;
  expect((await fetch(`http://127.0.0.1:${port}/healthz`)).status).toBe(200);
  // 앱 역할로 열쇠 표를 읽어 본다(행 보안 아래라 없는 열쇠는 401)
  expect((await fetch(`http://127.0.0.1:${port}/v1/items`, { headers: { authorization: "Bearer nk_nope" } })).status).toBe(401);
  // 운영자가 파드 안에서 등록하는 열쇠: 원문은 NEURON_KEY로 받아 화면에 찍지 않고, 그 열쇠로 문이 열린다
  const key = "vault-made-0123456789abcdefghijklmnop";
  const noKey = spawnSync(NODE, [MAIN, "issue-key", "org-a", "ops-1"], { env: { ...process.env, DATABASE_URL: e.urls!.app, NEURON_KEY: "" }, encoding: "utf8" });
  expect(noKey.status).toBe(1);
  expect(noKey.stderr).toContain("NEURON_KEY");
  const short = spawnSync(NODE, [MAIN, "issue-key", "org-a", "ops-1"], { env: { ...process.env, DATABASE_URL: e.urls!.app, NEURON_KEY: "short" }, encoding: "utf8" });
  expect(short.status).toBe(1);
  const k = spawnSync(NODE, [MAIN, "issue-key", "org-a", "ops-1"], { env: { ...process.env, DATABASE_URL: e.urls!.app, NEURON_KEY: key }, encoding: "utf8" });
  expect(k.stderr).toBe("");
  expect(k.stdout.trim()).toBe("열쇠를 등록했어요: org-a/ops-1");
  expect(k.stdout).not.toContain(key);
  const hdr = { authorization: `Bearer ${key}`, "content-type": "application/json" };
  expect((await fetch(`http://127.0.0.1:${port}/v1/items`, { headers: hdr })).status).toBe(200);
  // 본문 상한과 JSON 아님은 안쪽 실패(500)가 아니라 부르는 쪽 잘못으로 답한다
  expect((await fetch(`http://127.0.0.1:${port}/v1/items/a`, { method: "PUT", headers: hdr, body: "{" })).status).toBe(400);
  expect((await fetch(`http://127.0.0.1:${port}/v1/items/A%20B`, { method: "PUT", headers: hdr, body: JSON.stringify({ kind: "x" }) })).status).toBe(400);
  expect((await fetch(`http://127.0.0.1:${port}/v1/items/a`, { method: "PUT", headers: hdr, body: JSON.stringify({ kind: "x", line: "y".repeat(1 << 20) }) })).status).toBe(413);
  const code = new Promise<number | null>((ok) => p.once("exit", ok));
  let tail = "";
  p.stdout.on("data", (b: Buffer) => { tail += b.toString(); });
  p.kill("SIGTERM");
  expect(await code).toBe(0);
  // 내려갈 때 질의마다 DB에서 받은 양을 남긴다(소켓에서 잰 값이라 진짜 Postgres에서만 본다)
  const total = tail.split("\n").filter((l) => l.includes('"db_read_total"')).map((l) => JSON.parse(l) as { n: number; bytes: number })[0];
  expect(total?.n).toBeGreaterThan(0);
  expect(total?.bytes).toBeGreaterThan(0);
}, 60_000);

it("migrate를 여럿이 동시에 돌려도 한 번만 돌고 아무도 실패하지 않는다(Job이 다시 돌거나 겹쳐도)", async () => {
  const f = await enginePostgres.open();
  try {
    const { migrate } = await import("./migrate");
    const { openPostgres } = await import("./postgres");
    const owners = [0, 1, 2, 3].map(() => openPostgres(f.urls!.owner, { max: 1 }));
    const ran = await Promise.all(owners.map((o) => migrate(o)));
    // 파일마다 한 번(누가 돌렸는지는 경주에 달려 owner 차례로 늘어서지 않는다: 2026-12-08 #724 CI에서 002를 앞 owner가 돌렸다). 파일 차례는 migrate가 앞 파일 기록을 본 뒤에만 다음으로 가서 지켜진다
    expect(ran.flat().sort()).toEqual(["001_floor.sql", "002_links.sql", "003_policies.sql", "004_member_numbers.sql", "005_link_order.sql", "006_org_name.sql", "007_invites.sql", "008_render_days.sql", "009_lifecycle_sweep.sql", "010_erase_org.sql", "011_bundles.sql", "012_bundle_receipts.sql", "013_render_fills.sql", "014_emer_org.sql", "015_proposal_maker.sql", "016_item_orgs.sql", "017_item_orgs_read.sql", "018_orgs_owner_read.sql", "019_item_changes_by_number.sql", "020_door_keys.sql", "021_item_body_paths.sql", "022_item_body_columns.sql", "023_packs.sql", "024_pack_remove.sql", "025_pack_read.sql", "026_pack_firsts.sql", "027_pack_tags.sql"]);
    await Promise.all(owners.map((o) => o.close()));
  } finally {
    await f.close();
  }
}, 60_000);
