/**
 * `neuron owner`는 어느 폴더에서든 돈다: 선언·원천 키·전화망 없이 입구가 문에 준 사본 뿌리의 제품 표 사본만 읽는다.
 * 전화망이 죽었을 때 자리(listen)가 고칠 주인을 찾는 길이다(2026-11-12, 전화 대화 eb633939)
 * @intent concept:product@2 principle:data.fail-loudly@1
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import table from "./__fixtures__/bundled/intents/products.json" with { type: "json" };

// 시험 입구는 시험 조직의 사본(__fixtures__/bundled)을 문에 준다: 답은 그 표의 주인
const NEURON_OWNER = table.products.find((p) => p.name === "dna")!.owner;
const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
// 선언 없는 빈 폴더, 열쇠·세션 설정 없는 환경
const owner = (...args: string[]) => {
  const cwd = mkdtempSync(join(tmpdir(), "neuron-owner-"));
  return spawnSync(process.execPath, [BIN, "owner", ...args], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd } });
};

describe("neuron owner (선언 없는 폴더)", () => {
  it("--json은 이름이 똑같은 제품의 주인 번호를 JSON으로 준다", () => {
    const r = owner("dna", "--json");
    expect(r.status, r.stderr).toBe(0);
    const json = JSON.parse(r.stdout);
    expect(json).toMatchObject({ format: 1, query: "dna", products: [{ name: "dna", owner: NEURON_OWNER }] });
    expect(Array.isArray(json.products[0].users)).toBe(true);
  }, 60_000);
  it("--json은 비슷한 이름으로 짐작하지 않고 0 아닌 종료와 까닭을 낸다", () => {
    const r = owner("dn", "--json");
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("짐작하지 않아요");
  }, 60_000);
  it("사람이 읽는 길도 선언 없이 돈다", () => {
    const r = owner("dna");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain(`dna: 주인 ${NEURON_OWNER}`);
  }, 60_000);
});
