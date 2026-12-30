/**
 * 문(bin/neuron.mjs → 문 고르기 src/door-cli.ts → 우리 층 표가 둔 입구 src/our/door-entry.ts → 틀의 runCli)에서 조직 값을 본다: 틀린 값(NEURON_ORG·.neuron/org.json)은 꾸러미를 읽기 전에 쌓임 글 없이 사람이 읽을 글로 멈추고, 맞는 값이면 명령이 그대로 돈다
 * 문을 건너뛰고 src/cli.ts를 바로 부르면 조직 값이 자리에 없으니 구현이 조직 값을 읽는 그 자리(contracts/org.ts)에서 멈춘다
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:meta.check-over-memory@2
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import raw from "./__fixtures__/example-org.json" with { type: "json" };

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
const CLI = fileURLToPath(new URL("./cli.ts", import.meta.url));
// 시험 폴더(tmp)에서는 tsx가 풀리지 않아 이 저장소의 로더를 주소로 준다
const TSX = import.meta.resolve("tsx");
const run = (cwd: string, env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [BIN, "owner", "dna", "--json"], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd, ...env } });
const dir = () => mkdtempSync(join(tmpdir(), "dna-org-"));

describe("문에서 조직 값 보기", () => {
  it("틀린 NEURON_ORG는 쌓임 글 없이 칸을 짚어 멈춘다", () => {
    const cwd = dir();
    writeFileSync(join(cwd, "acme.json"), JSON.stringify({ name: "acme" }));
    const r = run(cwd, { NEURON_ORG: "acme.json" });
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("neuron 조직 값(NEURON_ORG(acme.json))이 틀렸어요:\n- people가 없거나 모양이 틀렸어요");
    expect(r.stderr).not.toMatch(/\n\s+at /);
  }, 60_000);
  it("틀린 .neuron/org.json도 같다", () => {
    const cwd = dir();
    mkdirSync(join(cwd, ".neuron"));
    writeFileSync(join(cwd, ".neuron", "org.json"), "{ 깨진");
    const r = run(cwd);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("neuron 조직 값(.neuron/org.json)이 틀렸어요:\n- JSON으로 읽지 못했어요");
  }, 60_000);
  it("맞는 값을 주면 명령이 돈다", () => {
    const cwd = dir();
    const r = run(cwd, { NEURON_ORG: JSON.stringify({ ...raw, name: "acme" }) });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ query: "dna" });
  }, 60_000);
  it("문을 건너뛰고 src/cli.ts를 바로 부르면 NEURON_ORG를 줬어도 꾸러미 조직으로 돌지 않고 멈춘다", () => {
    const cwd = dir();
    const r = spawnSync(process.execPath, ["--import", TSX, CLI, "owner", "dna", "--json"], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd, NEURON_ORG: JSON.stringify({ ...raw, name: "acme" }) } });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("neuron 조직 값을 문이 고르기 전에 읽었어요");
  }, 60_000);
});

// 깃발은 words에서 빠지니 --book은 opt로 읽는다(words에서 찾아 모든 자리의 시작 훅이 '책이 없다'로 비었다, v0.591.0)
describe("문에서 memory --book", () => {
  it("--book으로 준 책 id를 받아 다음 단계(확인표 열쇠)에서 멈춘다", () => {
    const cwd = dir();
    const r = spawnSync(process.execPath, [BIN, "memory", "context", "--book", "book-1"], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd, NEURON_ORG: JSON.stringify({ ...raw, name: "acme" }) } });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("--book이 없어요");
    expect(r.stdout).toContain("자리는 전화망 확인표 열쇠를 세션에 줘요");
  }, 60_000);
});

// 소비 저장소에 심긴 예약 워크플로는 update --out을 부르고 changed가 true일 때만 PR을 연다
describe("문에서 update --out", () => {
  it("새 판 PR을 열지 말라고 답하고(changed=false) 저장소를 바꾸지 않는다", () => {
    const cwd = dir(), out = join(dir(), "dna");
    const pkg = '{ "devDependencies": { "@acme/neuron": "0.3.3" } }';
    writeFileSync(join(cwd, "package.json"), pkg);
    writeFileSync(join(cwd, "neuron.config.mts"), 'export default { project: { name: "p" } };\n');
    const r = spawnSync(process.execPath, [BIN, "update", "--out", out], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: cwd, NEURON_ORG: JSON.stringify({ ...raw, name: "acme" }) } });
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(join(out, "changed"), "utf8")).toBe("false");
    expect(readFileSync(join(out, "title"), "utf8")).toContain("새 판 PR은 더 열지 않아요");
    expect(readFileSync(join(cwd, "package.json"), "utf8")).toBe(pkg);
  }, 60_000);
});
