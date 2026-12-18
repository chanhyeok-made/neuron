/**
 * `dna source-mirror <파일>`: 입구 스크립트(session.mjs·agent.mjs)가 끝날 때 떼어 띄우는 명령은 파일을 명령 바로 뒤 말로 받는다.
 * 셋째 말로 읽던 때(v0.598.0~0.601.0)에는 띄운 따라 쓰기가 모두 쓰는 법으로 끝나 재기(source.mirrored)가 0건이었다
 * @intent principle:meta.measure@3
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));

describe("dna source-mirror <파일>", () => {
  it("명령 바로 뒤 말을 파일로 읽고 지운다(확인표 열쇠가 없으면 따라 쓰지 않고 0으로 끝난다)", () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-mirror-")), file = join(dir, "later.json");
    // 저장소 선언에 기대지 않는다(공개 트리에는 선언이 없다): 가장 작은 선언을 둔 자리에서 돈다
    writeFileSync(join(dir, "neuron.config.ts"), 'export default { project: { name: "mirror-test" } };\n');
    writeFileSync(file, "[]");
    const r = spawnSync(process.execPath, [BIN, "source-mirror", file], { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: dir } });
    expect(r.stderr).toContain("나란히 쓰기를 하지 않았어요");
    expect(r.status).toBe(0);
    expect(existsSync(file)).toBe(false);
  }, 60_000);
});
