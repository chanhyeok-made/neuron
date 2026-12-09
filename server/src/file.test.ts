/** 파일 하나 꼴: 같은 폴더를 다시 열면 데이터와 열쇠가 남고, 열쇠 없는 부름은 막는다 @intent principle:code.one-engine@1 principle:code.side-by-side@1 */
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { openFile } from "./file";

const KEY = "local-file-key-0123456789abcdefghijkl";
async function serve(dir: string) {
  const f = await openFile(dir, KEY);
  await new Promise<void>((ok) => f.server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${(f.server.address() as AddressInfo).port}`;
  const stop = async () => { await new Promise<void>((ok) => f.server.close(() => ok())); await f.close(); };
  return { f, base, stop };
}
const hdr = { authorization: `Bearer ${KEY}`, "content-type": "application/json" };

it("처음 열면 마이그레이션하고 열쇠를 두며, 다시 열면 같은 열쇠로 들어 앞에 쓴 항목을 읽는다", async () => {
  const dir = join(mkdtempSync(join(tmpdir(), "neuron-file-")), "neuron.db");
  const a = await serve(dir);
  expect(a.f.ran).toContain("001_floor.sql");
  expect(a.f.issued).toBe(true);
  expect((await fetch(`${a.base}/v1/items`, { headers: { authorization: "Bearer nk_nope" } })).status).toBe(401);
  expect((await fetch(`${a.base}/v1/items/a`, { method: "PUT", headers: hdr, body: JSON.stringify({ kind: "x", line: "처음" }) })).status).toBeLessThan(300);
  await a.stop();

  const b = await serve(dir);
  expect([b.f.ran, b.f.issued]).toEqual([[], false]);
  const res = await fetch(`${b.base}/v1/items`, { headers: hdr });
  expect(res.status).toBe(200);
  expect(JSON.stringify(await res.json())).toContain("처음");
  await b.stop();
}, 60_000);
