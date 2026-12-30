/** @intent principle:meta.versioned@2 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { BOTH_ENV, fillBothNames, RENAMED_ENV, renamedAmong, takeNewEnvNames } from "./env-names";
import { HAND_BOTH_ENV, TAKE_NEW_ENV } from "../setup/domain/script";

describe("takeNewEnvNames", () => {
  it("목록이 옛 이름을 적었으면 새 이름 값을 옛 이름으로 옮기고 새 이름은 지운다. 둘 다 있으면 옛 이름, 목록 밖은 그대로", () => {
    const env: Record<string, string | undefined> = { NEURON_A: "/n", NEURON_C: "x", DNA_C: "y", NEURON_KEY: "k", NEURON_B: "" };
    takeNewEnvNames(env, ["DNA_A", "DNA_C", "DNA_B"]);
    expect(env).toEqual({ DNA_A: "/n", DNA_C: "y", NEURON_KEY: "k", DNA_B: "" });
  });

  it("안쪽이 이미 새 이름인 것은 옛 이름으로 온 값을 새 이름으로 옮긴다. 둘 다 있으면 새 이름", () => {
    const only: Record<string, string | undefined> = { DNA_NOTION_KEY: "old", DNA_CLAUDE_BIN: "/c", DNA_TRACE: "t:s", DNA_SETUP_KEY: "k" };
    takeNewEnvNames(only, RENAMED_ENV);
    expect(only).toEqual({ NEURON_NOTION_KEY: "old", NEURON_CLAUDE_BIN: "/c", NEURON_TRACE: "t:s", NEURON_SETUP_KEY: "k" });
    const both: Record<string, string | undefined> = { DNA_NOTION_KEY: "old", NEURON_NOTION_KEY: "new" };
    takeNewEnvNames(both, RENAMED_ENV);
    expect(both).toEqual({ NEURON_NOTION_KEY: "new" });
  });

  it("자리와의 계약 이름은 옛 이름으로만 와도 새 이름으로 읽는다", () => {
    const env: Record<string, string | undefined> = { DNA_HARNESS: "codex", DNA_KEY_IDS: "{}", DNA_SESSION_CONFIG: "c", DNA_START_PROOF: "/p", DNA_START_PROOF_OPEN: "/o" };
    takeNewEnvNames(env, RENAMED_ENV);
    expect(env).toEqual({ NEURON_HARNESS: "codex", NEURON_KEY_IDS: "{}", NEURON_SESSION_CONFIG: "c", NEURON_START_PROOF: "/p", NEURON_START_PROOF_OPEN: "/o" });
  });

  it("기기 자리·꾸러미·판·프로젝트·세션·훅 이름도 옛 이름으로만 오면 새 이름으로 읽고, 둘 다 오면 새 이름이 이긴다", () => {
    const env: Record<string, string | undefined> = {
      DNA_HOME: "/h", DNA_PACKAGE_DIR: "/p", DNA_VERSION: "1.2.3", DNA_PROJECT: "a", DNA_SESSION: "s", DNA_SESSION_DIR: "/d", DNA_START_LEDGER: "/l",
      DNA_HOOK_BUDGET: "60", DNA_HOOK_DEADLINE: "1", NEURON_HOOK_DEADLINE: "2", DNA_HOOK_ENDS: "1", DNA_HOOK_FIRST: "1",
    };
    takeNewEnvNames(env, RENAMED_ENV);
    expect(env).toEqual({
      NEURON_HOME: "/h", NEURON_PACKAGE_DIR: "/p", NEURON_VERSION: "1.2.3", NEURON_PROJECT: "a", NEURON_SESSION: "s", NEURON_SESSION_DIR: "/d", NEURON_START_LEDGER: "/l",
      NEURON_HOOK_BUDGET: "60", NEURON_HOOK_DEADLINE: "2", NEURON_HOOK_ENDS: "1", NEURON_HOOK_FIRST: "1",
    });
  });

  // 옛 이름만 읽는 판(0.649.0 앞)을 부를 수 있는 실행기·디스패처가 새 이름만 넘기면 세션 설정이 소리 없이 버려진다
  it("다른 판을 부르는 스크립트의 입구 조각은 어느 이름으로 받았든 계약 이름을 둘 다 넘긴다", () => {
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", `${TAKE_NEW_ENV}\n${HAND_BOTH_ENV}\nconst e = process.env; console.log(JSON.stringify([e.DNA_SESSION_CONFIG, e.NEURON_SESSION_CONFIG, e.DNA_START_PROOF, e.NEURON_START_PROOF, e.DNA_KEY_IDS ?? null, e.DNA_HOME, e.NEURON_HOME, e.DNA_ORG, e.NEURON_ORG, e.DNA_ORG_CHANGE, e.NEURON_ORG_CHANGE]));`], {
      env: { PATH: process.env.PATH, NEURON_SESSION_CONFIG: "c", DNA_START_PROOF: "/p", NEURON_HOME: "/h", NEURON_ORG: "/o.json", DNA_ORG_CHANGE: "1" }, encoding: "utf8",
    });
    expect(JSON.parse(out)).toEqual(["c", "c", "/p", "/p", null, "/h", "/h", "/o.json", "/o.json", "1", "1"]);
  });

  it("조직 값과 바꾸기 허락은 옛 이름으로만 와도 새 이름으로 읽고, 둘 다 오면 새 이름이 이긴다", () => {
    const env: Record<string, string | undefined> = { DNA_ORG: "/o.json", DNA_ORG_CHANGE: "1" };
    takeNewEnvNames(env, RENAMED_ENV);
    expect(env).toEqual({ NEURON_ORG: "/o.json", NEURON_ORG_CHANGE: "1" });
    const both: Record<string, string | undefined> = { NEURON_ORG: "/seat.json", DNA_ORG: "/shell.json" };
    takeNewEnvNames(both, RENAMED_ENV);
    expect(both).toEqual({ NEURON_ORG: "/seat.json" });
  });

  it("구현이 정한 이름은 앞이 DNA_·NEURON_인 것만 두 이름으로 받는다", () => {
    expect(renamedAmong(["DNA_X_KEY", "NEURON_X_HOST", "OTHER_KEY"])).toEqual(["DNA_X_KEY", "NEURON_X_HOST"]);
  });

  it("꾸러미 읽기 토큰은 한쪽만 와도 두 이름을 다 채운다. 둘 다 오면 그대로, 없으면 만들지 않는다", () => {
    const run = (env: Record<string, string | undefined>) => { fillBothNames(env, BOTH_ENV); return env; };
    expect(run({ DNA_NPM_TOKEN: "o" })).toEqual({ DNA_NPM_TOKEN: "o", NEURON_NPM_TOKEN: "o" });
    expect(run({ NEURON_NPM_TOKEN: "n" })).toEqual({ DNA_NPM_TOKEN: "n", NEURON_NPM_TOKEN: "n" });
    expect(run({ DNA_NPM_TOKEN: "o", NEURON_NPM_TOKEN: "n" })).toEqual({ DNA_NPM_TOKEN: "o", NEURON_NPM_TOKEN: "n" });
    expect(run({})).toEqual({});
    expect(run({ DNA_NPM_TOKEN: "o", NEURON_NPM_TOKEN: "" })).toEqual({ DNA_NPM_TOKEN: "o", NEURON_NPM_TOKEN: "o" });
    expect(run({ DNA_NPM_TOKEN: "", NEURON_NPM_TOKEN: "n" })).toEqual({ DNA_NPM_TOKEN: "n", NEURON_NPM_TOKEN: "n" });
  });

  it("만든 스크립트의 입구 조각은 스스로 돈다", () => {
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", `${TAKE_NEW_ENV}\nconsole.log(JSON.stringify([process.env.DNA_HOME ?? null, process.env.NEURON_HOME ?? null, process.env.NEURON_NPM_TOKEN ?? null]));`], {
      env: { PATH: process.env.PATH, DNA_HOME: "/n", DNA_NPM_TOKEN: "t" }, encoding: "utf8",
    });
    expect(JSON.parse(out)).toEqual([null, "/n", "t"]);
  });

  // 새 환경 변수 이름을 더하고 목록에 빠뜨리면 바깥이 새 이름으로 준 값을 조용히 못 읽는다
  it("src의 환경 변수 이름 상수(…_ENV = \"DNA_…\")는 모두 목록에 있다", () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : []; });
    const named = new Set<string>();
    for (const f of files(join(__dirname, ".."))) for (const m of readFileSync(f, "utf8").matchAll(/(?:_ENV\s*=|binEnv:|Env:)\s*"(DNA_[A-Z0-9_]+)"|env(?:\.|\[")(DNA_[A-Z0-9_]+)/g)) named.add(m[1] ?? m[2]!);
    const missing = [...named].filter((n) => !(RENAMED_ENV as readonly string[]).includes(n));
    expect(missing).toEqual([]);
  });
});
