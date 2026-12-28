/**
 * `dna feedback set`은 제 제보함만 고친다: --to를 받으면 남의 행을 찾다 404로 끝나지 않고, 누가 닫는지 알리고 멈춘다.
 * 2026-11-15 review가 `feedback set <행> fixed --to dna`로 neuron 제보함 행을 닫으려다 HTTP 404를 받았다(전화 대화 29f827bbbe881c6bd5e6 차례 11)
 * @intent principle:data.fail-loudly@1
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));

it("feedback set --to는 원천을 부르기 전에 0 아닌 종료와 누가 닫는지를 낸다", () => {
  const cwd = mkdtempSync(join(tmpdir(), "dna-feedback-set-"));
  const r = spawnSync(process.execPath, [BIN, "feedback", "set", "0a850a73-fb81-4ad8-a824-82121b3ee26d", "fixed", "--to", "dna"], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd } });
  expect(r.status).toBe(1);
  expect(r.stdout).toBe("");
  expect(r.stderr).toContain("neuron 제보함에 낸 제보는 neuron이 닫아요");
}, 60_000);
