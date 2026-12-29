/** 공개 문은 실패도 JSON 한 줄과 비0으로 낸다. @intent principle:data.fail-loudly@1 principle:code.tests-earn-place@1 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
const bin = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
it("실행 캡처에서 공급 명령을 거절하며 선언 코드를 실행하지 않는다", () => {
  const root = mkdtempSync(join(tmpdir(), "places-cli-"));
  try {
    writeFileSync(join(root, "neuron.config.ts"), "throw new Error('must not execute');");
    const r = spawnSync(process.execPath, [bin, "places", "resolve", "--input", "missing.json", "--json"], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH, HOME: root, NEURON_SESSION_CONFIG: JSON.stringify({ hookExecution: { version: 1, directory: "/capture" } }) } });
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout)).toMatchObject({ version: 1, ok: false, issues: [{ code: "invalid-input" }] });
    expect(r.stdout).not.toContain("must not execute"); expect(r.stdout.trim().split("\n")).toHaveLength(1);
  } finally { rmSync(root, { recursive: true, force: true }); }
}, 30_000);
