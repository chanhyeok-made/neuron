/**
 * 클라우드 세우기: 설정 스크립트는 비밀 없이 씨앗과 hoist가 달 것과 같은 사용자 설정 훅만 두고, 첫 훅에서 씨앗이 레지스트리의 neuron boot를 불러 자리마다 prepare → install-hooks를 돌린 뒤 진짜 디스패처에 넘긴다
 * @guards src/setup/domain/cloud-boot.ts src/setup/use-cases/cloud-boot.ts
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { gzip64 } from "../adapters/gzip";
import { BOOT_FAILED_FILE, CLOUD_BOOT_MARK, dispatchLinesOf, cloudSetupText, SETUP_LINE_MAX } from "./cloud-boot";
import { DEVICE_DISPATCH_REV, deviceCommand, deviceSettingsOf } from "./device-dispatch";
import { CLAUDE_CODE_CONF } from "./harness/claude-code";
import { registryArgs } from "./launcher";
import { LAUNCH_PACKAGE } from "./pin";
import { ORG } from "../../contracts/org";
import { HARNESS_SCRIPTS } from "../../__fixtures__/example-assembly";
import { NEURON_REGISTRY } from "./update";

/** 시험 조립의 neuron 입구(가짜 npm이 레지스트리 대신 부른다): 꾸러미의 입구(bin/neuron.mjs)와 같이 틀의 문만 부른다 */
const NEURON_ENTRY = fileURLToPath(new URL("../../__fixtures__/example-bin.mjs", import.meta.url));

/** 빈 기기 하나: 홈·하네스 설정 폴더·자리들을 담은 세션 폴더 */
function machine() {
  const w = mkdtempSync(join(tmpdir(), "dna-cloud-")), home = join(w, "home"), conf = join(w, "claude"), dir = join(w, "user"), log = join(w, "log");
  mkdirSync(home, { recursive: true });
  mkdirSync(dir, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, CLAUDE_CONFIG_DIR: conf };
  /** 자리 하나: prepare는 입구를 만들고, 입구의 hoist는 진짜 디스패처(판 표시가 있는)를 기기 자리에 둔다 */
  const place = (name: string, prepareFails = false) => {
    const p = join(dir, name);
    mkdirSync(join(p, ".neuron"), { recursive: true });
    const real = `#!/usr/bin/env node\n// dna-device-dispatch rev ${DEVICE_DISPATCH_REV}\nimport { readFileSync } from "node:fs";\nconst i = readFileSync(0, "utf8");\nprocess.stdout.write("real " + process.argv.slice(2).join(" ") + " " + i);\n`;
    const agent = `import { appendFileSync, writeFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(log)}, ${JSON.stringify(name)} + " install-hooks\\n");\nwriteFileSync(${JSON.stringify(join(home, ".neuron", "dispatch.mjs"))}, ${JSON.stringify(real)});\n`;
    writeFileSync(join(p, ".neuron/neuron.mjs"), `import { appendFileSync, writeFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(log)}, ${JSON.stringify(name)} + " prepare\\n");\n${prepareFails ? "process.exit(3);" : `writeFileSync(".neuron/agent.mjs", ${JSON.stringify(agent)});`}\n`);
  };
  const hook = (event: string, bg = false, e: Record<string, string | undefined> = env) => spawnSync("node", [join(home, ".neuron", "dispatch.mjs"), "claude-code", event, ...(bg ? ["async"] : [])], { env: e, input: JSON.stringify({ cwd: dir }), encoding: "utf8" });
  /** 레지스트리 대신 가짜 npm: 받은 인자를 적고, `-- neuron …`는 이 저장소의 neuron으로 돌린다(fails면 레지스트리를 못 부른 것처럼 끝난다) */
  const fakeNpm = (fails = false) => {
    const bin = join(w, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "npm"), `#!/usr/bin/env node\nimport { appendFileSync } from "node:fs";\nimport { spawnSync } from "node:child_process";\nconst a = process.argv.slice(2);\nappendFileSync(${JSON.stringify(log)}, "npm " + a.join(" ") + "\\n");\n${fails ? "process.exit(1);" : `const r = spawnSync(process.execPath, [${JSON.stringify(NEURON_ENTRY)}, ...a.slice(a.indexOf("--") + 2)], { stdio: "inherit" });\nprocess.exit(r.status ?? 1);`}\n`, { mode: 0o755 });
    return { ...env, PATH: `${bin}:${env.PATH}` };
  };
  return { w, home, conf, dir, log, env, place, hook, fakeNpm, done: () => rmSync(w, { recursive: true, force: true }) };
}

describe("클라우드 세우기", () => {
  it("설정 스크립트는 몇 줄(씨앗만)이고 클라우드 설정 칸의 상한(줄마다 200바이트, 100줄) 안에 들며, 같은 글은 늘 같다", () => {
    const t = cloudSetupText(gzip64, HARNESS_SCRIPTS);
    expect(t.split("\n").every((l) => Buffer.byteLength(l) <= SETUP_LINE_MAX)).toBe(true);
    // 씨앗만 싣는 몫(설정 칸 상한 100줄보다 훨씬 작게). 0.430.1에 옛 판의 받을 이름 고르기(launchPackageOf)가 들어 25줄 언저리, 0.747.27에 옛 판에 두 이름을 넘기는 조각(HAND_BOTH_ENV)이 들어 31줄이라 35로 둔다
    expect(t.split("\n").length).toBeLessThanOrEqual(35);
    expect(cloudSetupText(gzip64, HARNESS_SCRIPTS)).toBe(t);
  });
  it("설정 스크립트는 씨앗을 두고, 사람이 단 훅은 두고 hoist가 달 것과 같은 디스패처 훅을 단다", () => {
    const m = machine();
    mkdirSync(m.conf, { recursive: true });
    const mine = { hooks: { Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }] }, model: "x" };
    writeFileSync(join(m.conf, "settings.json"), JSON.stringify(mine));
    const r = spawnSync("sh", ["-c", cloudSetupText(gzip64, HARNESS_SCRIPTS)], { env: m.env, encoding: "utf8" });
    expect(r.status).toBe(0);
    const boot = join(m.home, ".neuron", "dispatch.mjs");
    expect(readFileSync(boot, "utf8")).toContain(CLOUD_BOOT_MARK);
    const settings = JSON.parse(readFileSync(join(m.conf, "settings.json"), "utf8"));
    expect(settings).toEqual(deviceSettingsOf(mine, boot, "claude-code", dispatchLinesOf(CLAUDE_CODE_CONF.claudeEvents), 900));
    expect(settings.hooks.SessionStart[0].hooks[0].command).toBe(deviceCommand(boot, "claude-code", "SessionStart", false));
    m.done();
  });
  it("첫 훅에서 씨앗이 레지스트리의 dna boot를 불러 자리마다 prepare → install-hooks를 한 번 돌리고, 그 훅과 다음 훅은 진짜 디스패처가 받는다", () => {
    const m = machine();
    m.place("a");
    m.place("b");
    mkdirSync(join(m.dir, "plain"));
    const env = m.fakeNpm();
    expect(spawnSync("sh", ["-c", cloudSetupText(gzip64, HARNESS_SCRIPTS)], { env }).status).toBe(0);
    const first = m.hook("SessionStart", false, env);
    expect(first.status).toBe(0);
    expect(first.stdout).toBe(`real claude-code SessionStart ${JSON.stringify({ cwd: m.dir })}`);
    expect(m.hook("Stop", true, env).stdout).toContain("real claude-code Stop async");
    expect(readFileSync(m.log, "utf8").trim().split("\n")).toEqual([
      `npm exec --yes ${registryArgs(NEURON_REGISTRY!).join(" ")} --package=${LAUNCH_PACKAGE}@latest -- neuron boot claude-code SessionStart`,
      "a prepare", "a install-hooks", "b prepare", "b install-hooks",
    ]);
    m.done();
  }, 30_000);
  it("씨앗은 제가 놓인 기기 자리를 부르는 판에 넘긴다: 기본 폴더를 다르게 셈하는 옛 판도 씨앗 자리에 디스패처를 둔다", () => {
    const m = machine(), env = m.fakeNpm(), seen = join(m.w, "seen");
    writeFileSync(join(m.w, "bin", "npm"), `#!/bin/sh\nprintf '%s %s' "$NEURON_HOME" "$DNA_HOME" > '${seen}'\n`, { mode: 0o755 });
    expect(spawnSync("sh", ["-c", cloudSetupText(gzip64, HARNESS_SCRIPTS)], { env }).status).toBe(0);
    m.hook("SessionStart", false, env);
    expect(readFileSync(seen, "utf8")).toBe(`${join(m.home, ".neuron")} ${join(m.home, ".neuron")}`);
    m.done();
  });
  it("세션 시작의 기다리는 훅과 따로 도는 훅이 함께 와도 레지스트리는 한 번만 부르고, 둘 다 진짜 디스패처가 받으며, 지난 실패 표시는 걷는다", async () => {
    const m = machine();
    m.place("a");
    const env = m.fakeNpm();
    expect(spawnSync("sh", ["-c", cloudSetupText(gzip64, HARNESS_SCRIPTS)], { env }).status).toBe(0);
    writeFileSync(join(m.home, ".neuron", BOOT_FAILED_FILE), "지난 세션\n");
    const run = (bg: boolean) => new Promise<string>((done) => {
      const c = spawn("node", [join(m.home, ".neuron", "dispatch.mjs"), "claude-code", "SessionStart", ...(bg ? ["async"] : [])], { env });
      let out = "";
      c.stdout.on("data", (d) => { out += d; });
      c.on("close", () => done(out));
      c.stdin.end(JSON.stringify({ cwd: m.dir }));
    });
    const [sync, bg] = await Promise.all([run(false), run(true)]);
    expect(sync).toContain("real claude-code SessionStart");
    expect(bg).toContain("real claude-code SessionStart async");
    expect(readFileSync(m.log, "utf8").split("\n").filter((l) => l.startsWith("npm "))).toHaveLength(1);
    expect(existsSync(join(m.home, ".neuron", BOOT_FAILED_FILE))).toBe(false);
    m.done();
  }, 30_000);
  it("세션 생성기가 판을 고정했으면(NEURON_VERSION) 그 판을 부르고(이름을 바꾸기 전 판은 옛 이름으로), 판 모양이 아니면 부르지 않고 알린다", () => {
    const m = machine();
    m.place("a");
    const env = { ...m.fakeNpm(true), NEURON_VERSION: "0.300.1" };
    expect(spawnSync("sh", ["-c", cloudSetupText(gzip64, HARNESS_SCRIPTS)], { env }).status).toBe(0);
    m.hook("SessionStart", false, env);
    expect(readFileSync(m.log, "utf8")).toContain(`--package=${NEURON_REGISTRY!.scope}/dna@0.300.1 -- dna boot`);
    m.hook("SessionStart", false, { ...env, NEURON_VERSION: "0.430.0" });
    expect(readFileSync(m.log, "utf8")).toContain(`--package=${LAUNCH_PACKAGE}@0.430.0 -- dna boot`);
    rmSync(join(m.home, ".neuron", BOOT_FAILED_FILE));
    expect(m.hook("SessionStart", false, { ...env, NEURON_VERSION: "latest" }).stdout).toContain("NEURON_VERSION(latest)");
    m.done();
  });
  it("레지스트리의 dna를 못 부르면 세션 시작에 한 번 까닭을 알리고, 다른 훅은 레지스트리를 다시 부르지 않고 조용하다", () => {
    const m = machine();
    m.place("a");
    const env = m.fakeNpm(true);
    expect(spawnSync("sh", ["-c", cloudSetupText(gzip64, HARNESS_SCRIPTS)], { env }).status).toBe(0);
    const r = m.hook("SessionStart", false, env);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("neuron을 세우지 못했어요");
    expect(r.stdout).toContain(new URL(ORG.registry!.url).host);
    expect(m.hook("Stop", false, env).stdout).toBe("");
    expect(readFileSync(m.log, "utf8").trim().split("\n")).toHaveLength(1);
    m.done();
  });
});
