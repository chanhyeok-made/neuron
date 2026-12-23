/** Mac 자체 러너: 막을 잡을 고르고(순수), 만든 잠금·캐시 스크립트가 실제로 돈다 */
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, statSync, mkdtempSync, readFileSync, utimesSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defineConfig } from "../../__fixtures__/example-assembly";
import { CACHE_FILE, CLEAN_FILE, HOSTED_MAC_MARK, runnerFindings, runnerModule, SLOT_FILE } from "./runner";

const wf = (jobs: string) => `name: ci\non: pull_request\njobs:\n${jobs}`;

describe("러너 검사", () => {
  it("GitHub macOS 러너는 표시가 없으면 막고, 표시와 까닭이 있으면 둔다", () => {
    expect(runnerFindings("a.yml", wf("  ios:\n    runs-on: macos-26\n    steps: []\n"), "mac").map((f) => f.job)).toEqual(["ios"]);
    expect(runnerFindings("a.yml", wf(`  ios:\n    runs-on: macos-26 # ${HOSTED_MAC_MARK} 서명 키체인\n    steps: []\n`), "mac")).toEqual([]);
    expect(runnerFindings("a.yml", wf(`  ios:\n    # ${HOSTED_MAC_MARK} 서명 키체인\n    runs-on: macos-15\n`), "mac")).toEqual([]);
    expect(runnerFindings("a.yml", wf("  lint:\n    runs-on: ubuntu-latest\n"), "mac")).toEqual([]);
  });
  it("자체 러너 잡은 시간 한도가 있어야 한다", () => {
    expect(runnerFindings("a.yml", wf("  ios:\n    runs-on: [self-hosted, mac]\n    steps: []\n"), "mac")).toHaveLength(1);
    expect(runnerFindings("a.yml", wf("  ios:\n    runs-on: [self-hosted, mac]\n    timeout-minutes: 20\n"), "mac")).toEqual([]);
  });
  it("선언 모양을 본다", () => {
    expect(runnerModule.problems!(defineConfig({ project: { name: "p" }, runner: { mac: { label: "a b", slots: 0 } } }), [])).toHaveLength(2);
  });
});

describe("만든 스크립트", () => {
  const c = defineConfig({ project: { name: "demo" }, runner: { mac: { label: "mac", slots: 1, cacheDays: 3 } } });
  const dir = mkdtempSync(join(tmpdir(), "dna-runner-"));
  const env = { ...process.env, DNA_RUNNER_ROOT: join(dir, "root"), DNA_RUNNER_SLOTS: join(dir, "slots"), GITHUB_OUTPUT: join(dir, "out") };
  for (const e of runnerModule.contribute(c, {} as never).edits!) {
    const p = join(dir, e.path);
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, e.next(null));
    chmodSync(p, 0o755);
  }
  const sh = (file: string, ...args: string[]) => execFileSync(join(dir, file), args, { env, encoding: "utf8" });

  it("slot.sh는 자리를 잡고 받은 명령을 그대로 돌린다", () => {
    expect(sh(SLOT_FILE, "--", "echo", "돌았어요").trim()).toBe("돌았어요");
    expect(sh(SLOT_FILE, "all", "--", "echo", "다")).toContain("다");
  });
  it("slot.sh의 자리 파일은 HOME 밖 한 곳에 있고 다른 사용자도 연다(러너는 사용자마다 격리)", () => {
    sh(SLOT_FILE, "--", "true");
    expect(statSync(join(dir, "slots")).mode & 0o777).toBe(0o777);
    expect(statSync(join(dir, "slots", "slot.0")).mode & 0o777).toBe(0o666);
    expect(readFileSync(join(dir, SLOT_FILE), "utf8")).not.toMatch(/dir=.*HOME/);
  });
  it("job-clean.sh는 러너를 거치지 않고 launchd에 닿는 고아 나무(xcodebuild와 그 위 셸)만 죽이고 늘 0으로 끝난다", () => {
    const spawn = () => execFileSync("sh", ["-c", "sleep 60 >/dev/null 2>&1 & echo $!"], { encoding: "utf8" }).trim();
    const [direct, shell, under, live, unseen] = [spawn(), spawn(), spawn(), spawn(), spawn()];
    const ps = join(dir, "ps");
    // 2026-12-07 iso-1: 취소 뒤 xcodebuild(under)를 띄운 셸(shell)이 함께 살아남아 xcodebuild의 부모가 pid 1이 아니었다
    const rows = [
      `${direct} 1 /Applications/Xcode 26.app/Contents/Developer/usr/bin/xcodebuild`,
      `${shell} 1 /bin/bash`,
      `${under} ${shell} /Applications/Xcode 26.app/Contents/Developer/usr/bin/xcodebuild`,
      `900 1 /Users/ghr/actions-runner/bin/Runner.Listener`,
      `901 900 /Users/ghr/actions-runner/bin/Runner.Worker`,
      `902 901 /bin/bash`,
      `${live} 902 xcodebuild`,
      `${unseen} 4242 xcodebuild`,
    ];
    writeFileSync(ps, `#!/bin/sh\ncat <<'X'\n${rows.join("\n")}\nX\n`);
    chmodSync(ps, 0o755);
    const alive = (pid: string) => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };
    const clean = (more: object) => execFileSync("bash", ["--noprofile", "--norc", "-e", "-o", "pipefail", join(dir, CLEAN_FILE)], { // 러너가 훅을 돌리는 꼴
      env: { ...env, DNA_RUNNER_XCRUN: "true", ...more }, encoding: "utf8" });
    expect(clean({ DNA_RUNNER_PS: "true" })).toBe(""); // 고아가 없으면 조용히 끝난다
    clean({ DNA_RUNNER_PS: ps });
    expect([direct, shell, under].map(alive)).toEqual([false, false, false]);
    expect([live, unseen].map(alive)).toEqual([true, true]); // 러너 아래의 것, 부모를 못 본 것은 둔다
    process.kill(Number(live));
    process.kill(Number(unseen));
  }, 30_000);
  it("cache.sh는 넣고 꺼내고, 오래 쓰지 않은 것은 지운다", () => {
    const work = join(dir, "work");
    mkdirSync(work, { recursive: true });
    writeFileSync(join(work, "a.txt"), "캐시");
    expect(sh(CACHE_FILE, "restore", "k/1", join(dir, "got"))).toContain("hit=false");
    sh(CACHE_FILE, "save", "k/1", work);
    expect(sh(CACHE_FILE, "restore", "k/1", join(dir, "got"))).toContain("hit=true");
    expect(readFileSync(join(dir, "got", "a.txt"), "utf8")).toBe("캐시");
    expect(readFileSync(join(dir, "out"), "utf8")).toContain("hit=true");
    const stored = join(dir, "root", "cache", "demo", "k_1");
    const old = (Date.now() - 5 * 86400_000) / 1000;
    utimesSync(stored, old, old);
    sh(CACHE_FILE, "prune");
    expect(existsSync(stored)).toBe(false);
  });
});
