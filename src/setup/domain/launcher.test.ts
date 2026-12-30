/** 실행기(자리 폴더의 실행기) 끝에서 끝: 만든 글을 실제 node로 돌려, 고정한 판(NEURON_VERSION)·자리·최신 판 가운데 어느 neuron을 띄우는지 본다 @intent principle:data.fail-loudly@1 */
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { DECLARATION_IMPORT, LAUNCH_PACKAGE, LAUNCHER_FILE, PACKAGE_DIR_ENV, SESSION_LAUNCHER_FILE } from "./pin";
import { authFailed, isNeuronPackageName, launcherScript } from "./launcher";
import { NEURON_REGISTRY } from "./update";
import { NEURON_PACKAGE, PRODUCT } from "../../contracts/neuron-package";

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** 실행기를 둔 자리 하나와, 넘겨받은 인자를 적는 가짜 npm. version은 생성기가 준 NEURON_VERSION(없으면 최신 판) */
function place(version: string | null) {
  const root = mkdtempSync(join(tmpdir(), "dna-launch-"));
  made.push(root);
  mkdirSync(join(root, dirname(LAUNCHER_FILE)), { recursive: true });
  writeFileSync(join(root, LAUNCHER_FILE), launcherScript());
  const bin = join(root, "fake-bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "npm"), `#!/bin/sh\necho "npm $*"\necho "cwd $(pwd)"\n`);
  chmodSync(join(bin, "npm"), 0o755);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` } as Record<string, string | undefined>;
  // 시험을 돌리는 세션이 준 판·꾸러미·기한이 어느 이름으로 와 있든 실행기에 새지 않게 두 이름을 다 뗀다
  for (const n of ["VERSION", "PACKAGE_DIR", "HOOK_DEADLINE", "HOOK_BUDGET"]) { delete env[`NEURON_${n}`]; delete env[`DNA_${n}`]; }
  if (version !== null) env.NEURON_VERSION = version;
  return { root, env, run: (...args: string[]) => spawnSync(process.execPath, [join(root, LAUNCHER_FILE), ...args], { cwd: tmpdir(), encoding: "utf8", env }) };
}

/** 이 자리에 깔린 neuron 꾸러미(넘겨받은 인자를 적는 가짜 cli). bins는 꾸러미에 든 명령 입구 */
function installed(root: string, name: string, version: string, bins: readonly string[] = ["bin/neuron.mjs"]) {
  const dir = join(root, "node_modules", ...name.split("/"));
  mkdirSync(join(dir, "bin"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, version }));
  for (const b of bins) writeFileSync(join(dir, b), `console.log("installed ${version} ${b} " + process.argv.slice(2).join(" ") + " cwd " + process.cwd());`);
  return dir;
}

describe("실행기", () => {
  it(".npmrc 없는 자리(저장소 없는 자리)에서도 레지스트리 자리를 npm에 인자로 넘긴다", () => {
    expect(place(null).run("prepare").stdout).toContain(`npm exec --yes --${NEURON_REGISTRY!.scope}:registry=${NEURON_REGISTRY!.url} --package=${LAUNCH_PACKAGE}@latest -- ${PRODUCT} prepare`);
  });

  it("고정한 판이 판 모양이 아니면 짐작하지 않고 멈춘다", () => {
    const bad = place("latest").run("check");
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain("판(X.Y.Z)이 아니에요");
    expect(bad.stdout).not.toContain("npm");
  });

  it("받은 꾸러미 자리의 이름이 dna 꾸러미가 아니면 막는다", () => {
    const pkgRoot = mkdtempSync(join(tmpdir(), "dna-pkg-"));
    made.push(pkgRoot);
    const p = place("0.200.0");
    p.env[PACKAGE_DIR_ENV] = installed(pkgRoot, `${NEURON_REGISTRY!.scope}/other`, "0.200.0");
    const r = p.run("check");
    expect([r.status, r.stdout.includes("npm")]).toEqual([2, false]);
  });

  it("깔린 꾸러미 자리(NEURON_PACKAGE_DIR)를 받으면 레지스트리에 가지 않고 그것을 자리에서 띄우고, 쓸 수 없으면 레지스트리로 돌아가지 않고 멈춘다", () => {
    const p = place("0.200.0");
    const pkgRoot = mkdtempSync(join(tmpdir(), "dna-pkg-"));
    made.push(pkgRoot);
    installed(pkgRoot, LAUNCH_PACKAGE, "0.200.0");
    const dir = join(pkgRoot, "node_modules", ...LAUNCH_PACKAGE.split("/"));
    p.env[PACKAGE_DIR_ENV] = dir;
    const ok = p.run("feedback", "x");
    expect([ok.status, ok.stdout.trim()]).toEqual([0, `installed 0.200.0 bin/neuron.mjs feedback x cwd ${p.root}`]);
    // 고정한 판과 다르면, 상대 경로면, 없는 자리면 멈춘다(npm을 부르지 않는다)
    for (const [d, version, why] of [[dir, "0.201.0", "고정한 판(0.201.0)과 달라요"], [`node_modules/${LAUNCH_PACKAGE}`, null, "절대 경로가 아니에요"], [join(pkgRoot, "none"), null, "package.json이 없어요"]] as const) {
      const q = place(version);
      q.env[PACKAGE_DIR_ENV] = d;
      const r = q.run("check");
      expect([r.status, r.stderr.includes(why), r.stdout.includes("npm")]).toEqual([2, true, false]);
    }
  });

  it("고정하지 않으면 최신 판을 받아 자리에서 띄운다(깔린 dna는 쓰지 않는다)", () => {
    const p = place(null);
    installed(p.root, NEURON_PACKAGE, "0.199.0");
    const r = p.run("apply");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`npm exec --yes --${NEURON_REGISTRY!.scope}:registry=${NEURON_REGISTRY!.url} --package=${LAUNCH_PACKAGE}@latest -- ${PRODUCT} apply`);
    expect(r.stdout).toContain(`cwd ${p.root}`);
  });

  it("고정한 판이 이 자리에 깔려 있으면 그것을 자리에서 띄우고, 없으면 그 판을 받는다(새 이름으로 깔린 것도 본다)", () => {
    const p = place("0.430.0");
    expect(p.run("plan").stdout).toContain(`npm exec --yes --${NEURON_REGISTRY!.scope}:registry=${NEURON_REGISTRY!.url} --package=${LAUNCH_PACKAGE}@0.430.0 -- dna plan`);
    installed(p.root, NEURON_PACKAGE, "0.199.0");
    expect(p.run("plan").stdout).toContain(`--package=${LAUNCH_PACKAGE}@0.430.0`);
    // 명령을 새 이름으로 부르는 것은 그 이름이 난 판(0.437.0)부터다
    expect(place("0.437.0").run("plan").stdout).toContain(`--package=${LAUNCH_PACKAGE}@0.437.0 -- ${PRODUCT} plan`);
    installed(p.root, LAUNCH_PACKAGE, "0.430.0");
    expect(p.run("check", "--root", ".").stdout.trim()).toBe(`installed 0.430.0 bin/neuron.mjs check --root . cwd ${p.root}`);
  });

  it("이름을 바꾸기 전 판(0.430.0 앞)을 고정했으면 그 판이 난 옛 이름으로 받고 옛 명령을 부른다: 새 이름엔 그 판이 없다(대화 093e48122cf9ce5c4602 차례 1)", () => {
    const p = place("0.416.0");
    const r = p.run("check");
    expect(r.stdout).toContain(`--package=${NEURON_REGISTRY!.scope}/dna@0.416.0 -- dna check`);
    expect(r.stdout).not.toContain(`--package=${LAUNCH_PACKAGE}@`);
    expect(place(null).run("check").stdout).toContain(`--package=${LAUNCH_PACKAGE}@latest -- ${PRODUCT} check`);
  });

  it("고정한 옛 판이 이 자리에 깔려 있으면 그것을 띄운다", () => {
    const p = place("0.200.0");
    installed(p.root, LAUNCH_PACKAGE, "0.200.0");
    expect(p.run("check", "--root", ".").stdout.trim()).toBe(`installed 0.200.0 bin/neuron.mjs check --root . cwd ${p.root}`);
  });

  it("이 자리가 dna 꾸러미 자신이면 의존성이 깔렸을 때 자리의 코드로 돈다", () => {
    const p = place(null);
    writeFileSync(join(p.root, "package.json"), JSON.stringify({ name: NEURON_PACKAGE, version: "0.1.0" }));
    mkdirSync(join(p.root, "bin"));
    writeFileSync(join(p.root, "bin/neuron.mjs"), `console.log("self " + process.argv.slice(2).join(" "));`);
    // 의존성이 아직 없는 일터(세션 생성기의 새 worktree): 자리의 코드는 못 도니 최신 판으로 띄우고 그렇다고 알린다
    const fresh = p.run("requires");
    expect(fresh.stdout).toContain(`--package=${LAUNCH_PACKAGE}@latest -- ${PRODUCT} requires`);
    expect(fresh.stderr).toContain("의존성이 아직 없어");
    mkdirSync(join(p.root, "node_modules", "tsx"), { recursive: true });
    writeFileSync(join(p.root, "node_modules", "tsx", "package.json"), "{}");
    const self = p.run("check");
    expect([self.stdout.trim(), self.stderr]).toEqual(["self check", ""]);
  });

  it("저장소 꾸러미 이름이 지금 이름이든 제품 이름(neuron)이든 자리의 코드로 돈다: 이름을 바꾸는 사이 실행기의 판과 일터의 이름이 어긋나도 깨지지 않는다", () => {
    for (const name of [NEURON_PACKAGE, "neuron"]) {
      const p = place(null);
      writeFileSync(join(p.root, "package.json"), JSON.stringify({ name, version: "0.1.0" }));
      mkdirSync(join(p.root, "bin"));
      writeFileSync(join(p.root, "bin/neuron.mjs"), `console.log("self " + process.argv.slice(2).join(" "));`);
      mkdirSync(join(p.root, "node_modules", "tsx"), { recursive: true });
      writeFileSync(join(p.root, "node_modules", "tsx", "package.json"), "{}");
      expect([name, p.run("check").stdout.trim()]).toEqual([name, "self check"]);
    }
  });

  it("dna 자리에 의존성이 있으면 받은 꾸러미(NEURON_PACKAGE_DIR)·고정한 판(NEURON_VERSION)보다 자리의 코드가 먼저고, 의존성이 없으면 받은 꾸러미로 띄운다(전화 대화 6b030d757eaf28ccc22b 차례 21)", () => {
    const p = place("0.200.0");
    writeFileSync(join(p.root, "package.json"), JSON.stringify({ name: NEURON_PACKAGE, version: "0.1.0" }));
    mkdirSync(join(p.root, "bin"));
    writeFileSync(join(p.root, "bin/neuron.mjs"), `console.log("self " + process.argv.slice(2).join(" "));`);
    const pkgRoot = mkdtempSync(join(tmpdir(), "dna-pkg-"));
    made.push(pkgRoot);
    installed(pkgRoot, LAUNCH_PACKAGE, "0.200.0");
    p.env[PACKAGE_DIR_ENV] = join(pkgRoot, "node_modules", ...LAUNCH_PACKAGE.split("/"));
    // 의존성이 없는 새 일터: 받은 꾸러미로 띄우고 그렇다고 알린다(레지스트리에 가지 않는다)
    const fresh = p.run("check");
    expect([fresh.stdout.trim().startsWith("installed 0.200.0 bin/neuron.mjs check"), fresh.stderr.includes("자리의 코드 대신 받은 꾸러미"), fresh.stdout.includes("npm")]).toEqual([true, true, false]);
    mkdirSync(join(p.root, "node_modules", "tsx"), { recursive: true });
    writeFileSync(join(p.root, "node_modules", "tsx", "package.json"), "{}");
    const self = p.run("check");
    expect([self.stdout.trim(), self.stderr]).toEqual(["self check", ""]);
  });

  it("dna 자리라도 세션 준비(prepare)는 자리의 코드로 돌리지 않고 받은 꾸러미로 짓는다(옛 가지 일터가 입구를 옛 판으로 다시 지음, 2026-11-18 대화 d0cc543f261c769df3b4)", () => {
    const p = place("0.200.0");
    writeFileSync(join(p.root, "package.json"), JSON.stringify({ name: NEURON_PACKAGE, version: "0.1.0" }));
    mkdirSync(join(p.root, "bin"));
    writeFileSync(join(p.root, "bin/neuron.mjs"), `console.log("self " + process.argv.slice(2).join(" "));`);
    mkdirSync(join(p.root, "node_modules", "tsx"), { recursive: true });
    writeFileSync(join(p.root, "node_modules", "tsx", "package.json"), "{}");
    const pkgRoot = mkdtempSync(join(tmpdir(), "dna-pkg-"));
    made.push(pkgRoot);
    installed(pkgRoot, LAUNCH_PACKAGE, "0.200.0");
    p.env[PACKAGE_DIR_ENV] = join(pkgRoot, "node_modules", ...LAUNCH_PACKAGE.split("/"));
    const prep = p.run("prepare", "--hook");
    expect([prep.stdout.trim(), prep.stderr]).toEqual([`installed 0.200.0 bin/neuron.mjs prepare --hook cwd ${p.root}`, ""]);
    // 받은 꾸러미가 없으면 고정한 판을 받는다(자리의 코드로 돌아가지 않는다)
    delete p.env[PACKAGE_DIR_ENV];
    expect(p.run("prepare").stdout).toContain(`--package=${NEURON_REGISTRY!.scope}/dna@0.200.0 -- dna prepare`);
    expect(p.run("check").stdout.trim()).toBe("self check");
  });

  it("훅이 부르는 세션 사본(자리 폴더의 dna/launch.mjs)도 같은 뿌리에서 돈다: 커밋한 실행기와 같은 자리를 고른다(옛 가지 실행기, 2026-11-18 대화 134badf3a665f448924d)", () => {
    const p = place("0.200.0");
    mkdirSync(join(p.root, dirname(SESSION_LAUNCHER_FILE)), { recursive: true });
    writeFileSync(join(p.root, SESSION_LAUNCHER_FILE), launcherScript(SESSION_LAUNCHER_FILE));
    expect(launcherScript(LAUNCHER_FILE)).toBe(launcherScript());
    installed(p.root, LAUNCH_PACKAGE, "0.200.0");
    const r = spawnSync(process.execPath, [join(p.root, SESSION_LAUNCHER_FILE), "prepare", "--hook"], { cwd: tmpdir(), encoding: "utf8", env: p.env });
    expect([r.stdout.trim(), r.stderr]).toEqual([`installed 0.200.0 bin/neuron.mjs prepare --hook cwd ${p.root}`, ""]);
  });

  it("dna 자리라도 훅이 부르는 세션 사본은 자리의 코드로 돌지 않고 준비와 같은 받은 꾸러미로 돈다: 옛 가지 일터가 새 판이 적은 훅 깃발을 몰라 1로 끝났다(2026-12-17 전화 대화 49c88730ad76210388cf)", () => {
    const p = place("0.200.0");
    writeFileSync(join(p.root, "package.json"), JSON.stringify({ name: NEURON_PACKAGE, version: "0.1.0" }));
    mkdirSync(join(p.root, "bin"));
    writeFileSync(join(p.root, "bin/neuron.mjs"), `console.log("self " + process.argv.slice(2).join(" "));`);
    mkdirSync(join(p.root, "node_modules", "tsx"), { recursive: true });
    writeFileSync(join(p.root, "node_modules", "tsx", "package.json"), "{}");
    mkdirSync(join(p.root, dirname(SESSION_LAUNCHER_FILE)), { recursive: true });
    writeFileSync(join(p.root, SESSION_LAUNCHER_FILE), launcherScript(SESSION_LAUNCHER_FILE));
    const pkgRoot = mkdtempSync(join(tmpdir(), "dna-pkg-"));
    made.push(pkgRoot);
    installed(pkgRoot, LAUNCH_PACKAGE, "0.200.0");
    p.env[PACKAGE_DIR_ENV] = join(pkgRoot, "node_modules", ...LAUNCH_PACKAGE.split("/"));
    const r = spawnSync(process.execPath, [join(p.root, SESSION_LAUNCHER_FILE), "memory", "context", "--book", "b"], { cwd: tmpdir(), encoding: "utf8", env: p.env });
    expect([r.stdout.trim(), r.stderr]).toEqual([`installed 0.200.0 bin/neuron.mjs memory context --book b cwd ${p.root}`, ""]);
    // 커밋한 실행기(사람·에이전트가 부르는 문)는 그대로 자리의 코드다
    expect(p.run("check").stdout.trim()).toBe("self check");
  });

  it("받기가 레지스트리 인증에 막히면 npm 오류 뒤에 무엇을 고칠지 한 줄 더하고, 다른 실패엔 더하지 않는다(2026-11-07 Mac 자리)", () => {
    const p = place(null);
    const npm = join(p.root, "fake-bin", "npm");
    writeFileSync(npm, `#!/bin/sh\necho "npm error code E401" >&2\necho "npm error Incorrect or missing password." >&2\nexit 1\n`);
    const r = p.run("check");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("npm error code E401");
    expect(r.stderr).toContain("NEURON_NPM_TOKEN");
    writeFileSync(npm, `#!/bin/sh\necho "다른 실패" >&2\nexit 4\n`);
    const other = p.run("check");
    expect(other.status).toBe(4);
    expect(other.stderr).toContain("다른 실패");
    expect(other.stderr).not.toContain("NEURON_NPM_TOKEN");
    expect(authFailed("npm ERR! code ENEEDAUTH")).toBe(true);
    expect(authFailed("E4010")).toBe(false);
  });

  it("훅으로 불렸으면(예산만 받아도) 받아 띄우기를 그 기한에 끊고 분명히 실패하며, 띄운 dna에는 뜬 때의 기한을 넘긴다(직접 돈 훅이 npm exec에 걸려 끝 코드 없이 끊김, 작업 문서 fee1dabc)", () => {
    const p = place(null);
    const npm = join(p.root, "fake-bin", "npm");
    writeFileSync(npm, `#!/bin/sh\necho "deadline $NEURON_HOOK_DEADLINE"\n`);
    const before = Date.now();
    p.env.NEURON_HOOK_BUDGET = "30";
    const seen = Number(/deadline (\d+)/.exec(p.run("prepare").stdout)?.[1]);
    expect(seen).toBeGreaterThanOrEqual(before + 29_000);
    expect(seen).toBeLessThanOrEqual(Date.now() + 30_000);
    writeFileSync(npm, `#!/bin/sh\nexec sleep 30\n`);
    p.env.NEURON_HOOK_BUDGET = "1";
    const r = p.run("prepare");
    expect(Date.now() - before).toBeLessThan(15_000);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("훅 기한 안에");
    delete p.env.NEURON_HOOK_BUDGET;
    writeFileSync(npm, `#!/bin/sh\necho "deadline [$NEURON_HOOK_DEADLINE]"\n`);
    expect(p.run("prepare").stdout).toContain("deadline []");
  });

  it("받은 꾸러미에 명령 입구가 없으면 레지스트리로 돌아가지 않고 멈춘다", () => {
    const pkgRoot = mkdtempSync(join(tmpdir(), "dna-pkg-"));
    made.push(pkgRoot);
    const p = place("0.430.0");
    p.env[PACKAGE_DIR_ENV] = installed(pkgRoot, LAUNCH_PACKAGE, "0.430.0", []);
    const none = p.run("check");
    expect([none.status, none.stderr.includes("명령 입구(bin/neuron.mjs)가 없어요"), none.stdout.includes("npm")]).toEqual([2, true, false]);
  });

  it("dna의 종료 코드를 그대로 돌려준다", () => {
    const p = place("0.200.0");
    installed(p.root, NEURON_PACKAGE, "0.200.0");
    writeFileSync(join(p.root, `node_modules/${NEURON_PACKAGE}/bin/neuron.mjs`), "process.exit(3)");
    expect(p.run("check").status).toBe(3);
  });

  it("깔지 않은 자리에서도 선언의 dna 꾸러미 가져오기를 돌고 있는 dna로 푼다(없는 경로는 분명히 실패)", () => {
    const root = mkdtempSync(join(tmpdir(), "dna-alias-"));
    made.push(root);
    writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
    // 시험 조립의 입구(꾸러미의 입구 bin/neuron.mjs와 같은 가져오기 훅 bin/alias.mjs를 단다). 꾸러미 본 문(".")은 조직이 고르니 틀의 문("/frame")으로 본다
    const cli = join(dirname(fileURLToPath(import.meta.url)), "../../__fixtures__/example-bin.mjs");
    // 세션이 준 neuron 환경(세션 설정·키)은 떼고 빈 자리처럼 돈다
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DNA|NEURON)_/.test(k)));
    const plan = () => spawnSync(process.execPath, [cli, "plan"], { cwd: root, encoding: "utf8", env });
    writeFileSync(join(root, "neuron.config.ts"), `import { defineConfigWith } from '${DECLARATION_IMPORT}/frame';\nexport default defineConfigWith({ sources: { trusted: [], kinds: {} } })({ project: { name: 't' } });\n`);
    const ok = plan();
    expect(ok.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    expect(ok.stdout).toContain(LAUNCHER_FILE);
    writeFileSync(join(root, "neuron.config.ts"), "import { defineConfig } from '" + `${DECLARATION_IMPORT}/nope';\nexport default defineConfig({ project: { name: 't' } });\n`);
    expect(plan().stderr).toContain("ERR_PACKAGE_PATH_NOT_EXPORTED");
    // plan을 두 번 띄워 기본 5초를 CI에서 넘긴다(PR #596 run 44950344930에서 5.1·5.8초). 띄우는 다른 시험과 같은 기한
  }, 60_000);
});

import { npmUserConfig } from "./launcher";

describe("받기 토큰을 npm에 넘기는 사용자 설정(저장소 .npmrc가 없는 자리)", () => {
  it("토큰 환경 변수가 있으면 그 이름만 가리키는 설정을 만든다(값은 쓰지 않는다)", () => {
    const r = npmUserConfig(NEURON_REGISTRY!, { NEURON_NPM_TOKEN: "secret-value" });
    expect(r?.text).toContain("_authToken=${NEURON_NPM_TOKEN}");
    expect(r?.text).toContain(`${NEURON_REGISTRY!.scope}:registry=${NEURON_REGISTRY!.url}`);
    expect(JSON.stringify(r)).not.toContain("secret-value");
  });
  it("토큰이 없거나 사용자 설정을 이미 정했으면 건드리지 않는다", () => {
    expect(npmUserConfig(NEURON_REGISTRY!, {})).toBeNull();
    expect(npmUserConfig(NEURON_REGISTRY!, { NPM_CONFIG_USERCONFIG: "/x", NEURON_NPM_TOKEN: "t" })).toBeNull();
  });
  it("실행기 글에 실린다", () => {
    expect(launcherScript()).toContain("npmUserConfig(NEURON_REGISTRY, env)");
  });
  it("npm이 끝나면(실패로 끝나도) 그 한 번의 사용자 설정 폴더를 남기지 않는다(meadow 2026-11-14: 임시 폴더에 dna-npmrc-* 2711개)", () => {
    for (const code of [0, 1]) {
      const p = place(null);
      writeFileSync(join(p.root, "fake-bin", "npm"), `#!/bin/sh\necho "uc $npm_config_userconfig"\ngrep -q _authToken "$npm_config_userconfig" && echo read\nexit ${code}\n`);
      delete p.env.NPM_CONFIG_USERCONFIG;
      delete p.env.npm_config_userconfig;
      p.env.NEURON_NPM_TOKEN = "t";
      const r = p.run("check");
      const file = /^uc (.+)$/m.exec(r.stdout)?.[1] ?? "";
      expect([r.status, file.includes("dna-npmrc-"), r.stdout.includes("read"), existsSync(file), existsSync(dirname(file))]).toEqual([code, true, true, false, false]);
    }
  });
});

describe("받은 꾸러미 이름 알아보기", () => {
  it("준 조직 값이 모르는 받는 이름(<범위>/<제품>-<접미>)도 받고, 제품 이름이 아닌 꾸러미는 막는다(2026-12-23 회사 Mac, 대화 16cac9ff149e48c89325 차례 25)", () => {
    const of = (n: string) => isNeuronPackageName(n, ["frame-own"], "neuron");
    expect(["frame-own", "neuron", "@o/neuron", "@o/neuron-acme", "@o/neuron-", "@o/neuronx", "@o/other", "neuron-acme"].map(of))
      .toEqual([true, true, true, true, false, false, false, false]);
  });
});
