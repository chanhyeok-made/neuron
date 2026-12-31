/**
 * 걷은 `neuron feedback`: 옛 부름이 성공한 듯 버려지지 않게, 옛 깃발을 붙여도 아무것도 하지 않았다고 알리며 실패한다(선언 없는 폴더에서도)
 * @intent principle:data.fail-loudly@1
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));

it("feedback은 옛 깃발을 붙여 불러도 넣지 않았다고 알리며 실패한다", () => {
  const cwd = mkdtempSync(join(tmpdir(), "neuron-feedback-"));
  const r = spawnSync(process.execPath, [BIN, "feedback", "버그", "--kind", "bug", "--to", "neuron"], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd } });
  expect([r.status, r.stdout]).toEqual([1, ""]);
  expect(r.stderr).toContain("제보를 받지 않아요(아무것도 하지 않았어요)");
}, 60_000);
