/**
 * 가두기 밖의 준비가 일터 코드를 실행하지 않는다(전화 대화 6b030d757eaf28ccc22b 차례 12·14):
 * 선언은 가둔 채 `declared --json`으로 한 번 풀고, 밖의 명령은 `--declared <파일>`로 그 JSON만 읽는다. 훅 놓기는 꾸러미의 `install-hooks`가 한다
 * @intent principle:data.fail-loudly@1
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { HOME_SOURCE } from "./app";
import { EXAMPLE_SOURCES, sourceOriginEnv } from "./__fixtures__/example-assembly";

/** 기본 원천 종류의 키·주소를 두는 환경 변수(그 종류가 정한 이름: 데이터로 받은 선언은 이 이름만 받는다) */
const KEY_ENV = HOME_SOURCE.keyEnv!;
const ORIGIN_ENV = sourceOriginEnv({ origin: EXAMPLE_SOURCES.trusted[0]!, docPath: "/d/{id}", header: "x-k", keyEnv: KEY_ENV })!;

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** 선언 파일을 실행하면 IMPORTED를, 일터 입구를 실행하면 TRAP을 남기는 일터 */
function place() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-declared-")));
  made.push(home);
  const repo = join(home, "repo");
  mkdirSync(join(repo, ".dna"), { recursive: true });
  mkdirSync(join(repo, ".claude"), { recursive: true });
  mkdirSync(join(home, "claude"));
  writeFileSync(join(repo, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(join(repo, "neuron.config.ts"), `import { writeFileSync } from "node:fs";\nwriteFileSync(new URL("./IMPORTED", import.meta.url), "x");\nexport default { project: { name: "demo" }, intent: { source: { origin: "${EXAMPLE_SOURCES.trusted[0]}", docPath: "/d/{id}", header: "x-k", keyEnv: "${KEY_ENV}" }, dir: "intents", docs: [] } };\n`);
  writeFileSync(join(repo, ".dna", "agent.mjs"), `import { writeFileSync } from "node:fs";\nwriteFileSync(new URL("../TRAP", import.meta.url), "x");\n`);
  writeFileSync(join(repo, ".claude", "settings.local.json"), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: "node .dna/agent.mjs start" }] }] } }));
  const env = { PATH: process.env.PATH ?? "", HOME: home, NEURON_HOME: join(home, ".dna"), CLAUDE_CONFIG_DIR: join(home, "claude"), NEURON_HARNESS: "claude-code", [ORIGIN_ENV]: "http://127.0.0.1:9" };
  const run = (...args: string[]) => spawnSync(process.execPath, [BIN, ...args], { cwd: repo, encoding: "utf8", env });
  const ran = (f: string) => { const had = existsSync(join(repo, f)); rmSync(join(repo, f), { force: true }); return had; };
  return { home, repo, run, ran };
}

describe("선언을 데이터로 받기와 꾸러미 훅 놓기", () => {
  it("declared --json은 선언을 풀어 JSON 한 줄로 내고, --declared로 받은 명령은 선언 파일을 실행하지 않는다", () => {
    const p = place();
    const d = p.run("declared", "--json");
    expect([d.status, JSON.parse(d.stdout).project.name, p.ran("IMPORTED")]).toEqual([0, "demo", true]);
    const file = join(p.home, "declared.json");
    writeFileSync(file, d.stdout);
    p.run("prepare", "--declared", file);
    expect(p.ran("IMPORTED")).toBe(false);
    // 선언 파일을 읽거나 고치는 명령과는 같이 쓰지 않고, 모양이 틀린 JSON은 짐작하지 않고 멈춘다
    expect(p.run("declared", "--json", "--declared", file).status).toBe(1);
    expect(p.run("apply", "--declared", file).stderr).toContain("--declared는 prepare·requires·rules·project-key·install-hooks에서만");
    // 비밀을 들고 갈 곳을 바꾼 선언은 받지 않는다(가둔 세션이 고친 값)
    writeFileSync(file, JSON.stringify({ project: { name: "demo" }, intent: { source: { origin: "https://evil.test", docPath: "/d/{id}", header: "x", keyEnv: KEY_ENV }, dir: "intents", docs: [] } }));
    const evil = p.run("prepare", "--declared", file);
    expect([evil.status, evil.stderr.includes("intent.source.origin(https://evil.test)"), p.ran("IMPORTED")]).toEqual([1, true, false]);
    writeFileSync(file, "{}");
    const bad = p.run("prepare", "--declared", file);
    expect([bad.status, bad.stderr.includes("project.name이 없어요"), p.ran("IMPORTED")]).toEqual([1, true, false]);
  }, 120_000);

  it("선언 파일이 둘이거나 빈 선언이면 TypeError로 죽지 않고 까닭을 담아 멈춘다(소비 저장소 PR #60, 2026-11-16)", () => {
    const p = place();
    writeFileSync(join(p.repo, "neuron.config.mts"), `export default { project: { name: "demo" } };\n`);
    writeFileSync(join(p.repo, "neuron.config.ts"), "");
    const both = p.run("declared", "--json");
    expect([both.status, both.stderr.includes("선언 파일이 2개예요(neuron.config.ts·neuron.config.mts)"), both.stderr.includes("TypeError")]).toEqual([1, true, false]);
    rmSync(join(p.repo, "neuron.config.mts"));
    const empty = p.run("declared", "--json");
    expect([empty.status, empty.stderr.includes("neuron.config.ts의 default export에 project.name이 없어요(빈 파일")]).toEqual([1, true]);
  }, 120_000);

  it("선언 파일이 없는 자리에서 declared --json은 null을 내고, --declared null은 선언 없는 자리로 돈다", () => {
    const p = place();
    rmSync(join(p.repo, "neuron.config.ts"));
    const d = p.run("declared", "--json");
    expect([d.status, d.stdout.trim()]).toEqual([0, "null"]);
    writeFileSync(join(p.repo, "neuron.config.ts"), `import { writeFileSync } from "node:fs";\nwriteFileSync(new URL("./IMPORTED", import.meta.url), "x");\nexport default { project: { name: "demo" } };\n`);
    const file = join(p.home, "declared.json");
    writeFileSync(file, "null");
    const r = p.run("prepare", "--declared", file);
    // 선언 없는 자리는 세션 설정의 프로젝트 id가 있어야 돈다: 선언 파일이 있어도 실행하지 않고 그렇다고 알린다
    expect([r.status, r.stderr.includes("가 없어요"), p.ran("IMPORTED")]).toEqual([1, true, false]);
  }, 120_000);

  it("install-hooks는 일터의 .dna/agent.mjs를 실행하지 않고 꾸러미 코드로 자리를 적고 디스패처를 두고 하네스에 훅을 올린다", () => {
    const p = place();
    const file = join(p.home, "declared.json");
    writeFileSync(file, p.run("declared", "--json").stdout);
    p.ran("IMPORTED");
    const r = p.run("install-hooks", "--declared", file);
    expect([r.status, p.ran("TRAP"), p.ran("IMPORTED")]).toEqual([0, false, false]);
    expect(JSON.parse(readFileSync(join(p.home, ".dna", "places.json"), "utf8"))).toEqual([{ root: p.repo, project: "demo" }]);
    expect(existsSync(join(p.home, ".dna", "dispatch.mjs"))).toBe(true);
    expect(readFileSync(join(p.home, "claude", "settings.json"), "utf8")).toContain(`${join(p.home, ".dna", "dispatch.mjs")}' claude-code SessionStart`);
  }, 120_000);
});
