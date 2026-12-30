/**
 * 선언 없는 저장소의 검사 바닥은 뿌리의 floor.json이다: `neuron floor`가 그것을 돌리고, 틀린 글이면 내용을 싣지 않고 막는다
 * @intent principle:data.fail-loudly@1 principle:meta.one-source@2
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

const floorIn = (text: string | null, words: readonly string[] = ["floor", "--all"]) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "neuron-floor-file-")));
  made.push(dir);
  const git = (...a: string[]) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  git("init", "-q", "-b", "main");
  if (text !== null) writeFileSync(join(dir, "floor.json"), text);
  git("add", "-A"); git("commit", "-qm", "a", "--allow-empty");
  const env = { PATH: process.env.PATH ?? "", HOME: dir, NEURON_HOME: join(dir, ".dna"), NEURON_HARNESS: "claude-code", EXAMPLE_ORG_PLAIN: "1", NEURON_SESSION_CONFIG: JSON.stringify({ projectId: "p-1" }) };
  const r = spawnSync(process.execPath, [BIN, ...words], { cwd: dir, encoding: "utf8", env });
  return { status: r.status, text: `${r.stdout}${r.stderr}` };
};

describe("선언도 프로젝트도 없는 저장소의 지울 날", () => {
  it("지난 @until은 막고, 남은 @until은 지나간다", () => {
    const run = (date: string) => {
      const dir = realpathSync(mkdtempSync(join(tmpdir(), "dna-until-")));
      made.push(dir);
      spawnSync("git", ["init", "-q"], { cwd: dir });
      writeFileSync(join(dir, "a.ts"), `// @until ${date} 옛 길 걷기\n`);
      const r = spawnSync(process.execPath, [BIN, "until"], { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: dir, EXAMPLE_ORG_PLAIN: "1" } });
      return [r.status, `${r.stdout}${r.stderr}`.includes("a.ts:1: 지울 날(")];
    };
    expect([run("2020-01-01"), run("2999-01-01")]).toEqual([[1, true], [0, false]]);
  }, 60_000);
});

describe("선언 없는 저장소의 floor.json", () => {
  it("floor.json의 검사를 돌리고 그 검사가 실패하면 막는다", () => {
    const check = (run: string) => JSON.stringify({ checks: { mine: { why: "시험", instead: "고쳐요", paths: ["**"], run } } });
    const ok = floorIn(check("exit 0")), bad = floorIn(check("exit 3"));
    expect([ok.status, ok.text.includes("mine"), bad.status, bad.text.includes("mine")], `${ok.text}\n${bad.text}`).toEqual([0, true, 1, true]);
  }, 120_000);
  it("JSON이 아니면 그 글을 싣지 않고 까닭으로 막는다", () => {
    const r = floorIn("sekrit-value");
    expect([r.status, r.text.includes("floor.json이 JSON이 아니에요"), r.text.includes("sekrit")], r.text).toEqual([1, true, false]);
  }, 60_000);
  it("프로젝트가 이어진 자리에서 명령 없이 부르면 init을 권하지 않는다", () => {
    const r = floorIn(null, []);
    expect([r.status, r.text.includes("저장소에 심을 것은 없어요"), r.text.includes("처음이면")], r.text).toEqual([1, true, false]);
  }, 60_000);
});
