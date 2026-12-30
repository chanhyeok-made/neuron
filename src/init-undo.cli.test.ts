/**
 * 문(bin/neuron.mjs)에서 init이 멈출 때: 어디서 멈추든(꾸러미 받기·원천·apply 뒤 명령) 저장소는 init 전 그대로다.
 * 사람이 둔 파일은 글 그대로 돌아오고, init이 만든 파일·폴더·node_modules는 남지 않는다(조정 대화 fe13082b699a76347238 차례 11)
 * @intent principle:data.no-loss@2 rule:neuron.one-click@1
 */
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { HOME_SOURCE, sourceLabelOf } from "./app";
import { sourceOriginEnv } from "./__fixtures__/example-assembly";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** 폴더 안 모든 것(폴더는 "/"로 끝나게, 파일은 글까지) */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n), rel = relative(root, p);
      if (statSync(p).isDirectory()) { out[`${rel}/`] = ""; walk(p); } else out[rel] = readFileSync(p, "utf8");
    }
  };
  walk(root);
  return out;
}

function place(files: Record<string, string>) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-init-undo-")));
  made.push(home);
  const repo = join(home, "repo"), bin = join(home, "bin");
  mkdirSync(repo);
  mkdirSync(bin);
  for (const [p, t] of Object.entries(files)) writeFileSync(join(repo, p), t);
  // 꾸러미 받기 흉내: npm install이 package.json을 고치고 잠금 파일·node_modules를 만든 뒤 실패한다(레지스트리에 닿지 않을 때처럼)
  writeFileSync(join(bin, "npm"), `#!/bin/sh\necho '{"optionalDependencies":{"@acme/dna":"x"}}' > package.json\necho '{}' > package-lock.json\nmkdir -p node_modules/@acme/dna\necho fail >&2\nexit 1\n`);
  chmodSync(join(bin, "npm"), 0o755);
  const run = (env: Record<string, string> = {}) =>
    spawnSync(process.execPath, [BIN, "init"], { cwd: repo, encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH ?? ""}`, HOME: home, NEURON_HOME: join(home, ".dna"), EXAMPLE_ORG_PLAIN: "1", ...env } });
  return { repo, run };
}

describe("init이 멈추면 저장소에 쓴 것이 없다", () => {
  // 정본이 neuron인 조직에서 neuron 길(확인표·NEURON_KEY)이 없으면 선언의 원천에 짓지 않고, 저장소에 아무것도 쓰기 전에 그 까닭으로 멈춘다(대화 e2d87d4b7d9755ca36b7 차례 152)
  // @intent rule:org.source-in-neuron@1 rule:neuron.key-no-fallback@1
  it("정본이 neuron인 조직은 neuron 길이 없으면 원천 키가 있어도 짓지 않고 아무것도 쓰기 전에 멈춘다", () => {
    const p = place({ ".gitignore": "keep\n" });
    const before = snapshot(p.repo);
    const r = p.run({ EXAMPLE_ORG_PLAIN: "", [HOME_SOURCE.keyEnv!]: "k", [sourceOriginEnv(HOME_SOURCE)!]: "http://127.0.0.1:9" });
    expect([r.status, r.stderr.includes("원천 정본은 neuron인데 이 문엔 neuron에 닿을 길이 없어요")]).toEqual([1, true]);
    expect(snapshot(p.repo)).toEqual(before);
  }, 60_000);
  it("꾸러미 받기에서 멈추면 npm이 고친 package.json·잠금 파일·node_modules와 .npmrc까지 되돌린다", () => {
    const p = place({ "package.json": `{ "name": "demo" }\n`, ".gitignore": "dist/\n" });
    const before = snapshot(p.repo);
    const r = p.run();
    expect(r.status, r.stderr).toBe(1);
    expect(r.stderr).toContain("init 전으로 되돌렸어요");
    expect(snapshot(p.repo)).toEqual(before);
  }, 60_000);
  it("원천에서 멈추면 이미 고친 .gitignore를 사람이 둔 글로 되돌린다", () => {
    const p = place({ ".gitignore": "keep\n" });
    const before = snapshot(p.repo);
    const r = p.run({ [HOME_SOURCE.keyEnv!]: "bogus", [sourceOriginEnv(HOME_SOURCE)!]: "http://127.0.0.1:9" });
    expect(r.status, r.stderr).toBe(1);
    expect(r.stderr).toContain(`${sourceLabelOf(HOME_SOURCE)}에 틀을 만들지 못했어요`);
    expect(snapshot(p.repo)).toEqual(before);
  }, 60_000);
  it("apply가 파일을 쓴 뒤 멈추면(선언 derive 실패) 쓴 파일과 만든 폴더를 모두 걷고, 있던 선언은 그대로 둔다", () => {
    const p = place({ "neuron.config.mts": `export default { project: { name: "demo" }, derive: ["exit 3"] };\n` });
    const before = snapshot(p.repo);
    const r = p.run();
    expect(r.status, r.stderr).toBe(1);
    expect(r.stderr).toContain("apply 뒤 명령 `exit 3`이 실패했어요");
    expect(snapshot(p.repo)).toEqual(before);
  }, 60_000);
});
