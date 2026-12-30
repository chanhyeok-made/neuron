/**
 * 문(bin/neuron.mjs)의 project new: 정본이 neuron인 조직에서 이 자리에 neuron 길(확인표·NEURON_KEY)이 없으면
 * 옛 설정 키 길로 떨어져 "설정 키가 없어요"로 가리지 않고, init처럼 neuron 길이 없다는 까닭으로 멈춘다(조정 전화 대화 9d9bbb3b7706350156b3)
 * @intent rule:org.source-in-neuron@1 rule:neuron.key-no-fallback@1
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("project new", () => {
  it("정본이 neuron인 조직은 neuron 길이 없으면 설정 키 길로 떨어지지 않고 그 까닭으로 멈춘다", () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-project-new-")));
    made.push(home);
    const r = spawnSync(process.execPath, [BIN, "project", "new", "example-app", "--number", "1111222233334444"], { cwd: home, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: home, NEURON_HOME: join(home, ".dna") } });
    expect([r.status, r.stderr.includes("원천 정본은 neuron인데 이 문엔 neuron에 닿을 길이 없어요"), r.stderr.includes("설정 키")]).toEqual([1, true, false]);
  }, 60_000);
});
