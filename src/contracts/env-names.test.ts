/** @intent principle:meta.versioned@2 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { BOTH_ENV, fillBothNames, RENAMED_ENV, renamedAmong, takeNewEnvNames } from "./env-names";
import { TAKE_NEW_ENV } from "../setup/domain/script";

describe("takeNewEnvNames", () => {
  it("새 이름 값을 옛 이름으로 옮기고 새 이름은 지운다. 둘 다 있으면 옛 이름, 목록 밖은 그대로", () => {
    const env: Record<string, string | undefined> = { NEURON_HOME: "/n", NEURON_ORG: "x", DNA_ORG: "y", NEURON_KEY: "k", NEURON_SESSION_CONFIG: "" };
    takeNewEnvNames(env, ["DNA_HOME", "DNA_ORG", "DNA_SESSION_CONFIG"]);
    expect(env).toEqual({ DNA_HOME: "/n", DNA_ORG: "y", NEURON_KEY: "k", DNA_SESSION_CONFIG: "" });
  });

  it("안쪽이 이미 새 이름인 것은 옛 이름으로 온 값을 새 이름으로 옮긴다. 둘 다 있으면 새 이름", () => {
    const only: Record<string, string | undefined> = { DNA_NOTION_KEY: "old", DNA_CLAUDE_BIN: "/c", DNA_TRACE: "t:s", DNA_SETUP_KEY: "k" };
    takeNewEnvNames(only, RENAMED_ENV);
    expect(only).toEqual({ NEURON_NOTION_KEY: "old", NEURON_CLAUDE_BIN: "/c", NEURON_TRACE: "t:s", NEURON_SETUP_KEY: "k" });
    const both: Record<string, string | undefined> = { DNA_NOTION_KEY: "old", NEURON_NOTION_KEY: "new" };
    takeNewEnvNames(both, RENAMED_ENV);
    expect(both).toEqual({ NEURON_NOTION_KEY: "new" });
  });

  it("조직 값과 바꾸기 허락도 새 이름으로 받는다. 자리가 넣은 옛 이름 값이 있으면 셸에 남은 새 이름 값이 이기지 못한다", () => {
    const env: Record<string, string | undefined> = { NEURON_ORG: "/o.json", NEURON_ORG_CHANGE: "1" };
    takeNewEnvNames(env, RENAMED_ENV);
    expect(env).toEqual({ DNA_ORG: "/o.json", DNA_ORG_CHANGE: "1" });
    const both: Record<string, string | undefined> = { DNA_ORG: "/seat.json", NEURON_ORG: "/shell.json" };
    takeNewEnvNames(both, RENAMED_ENV);
    expect(both).toEqual({ DNA_ORG: "/seat.json" });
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
      env: { PATH: process.env.PATH, NEURON_HOME: "/n", DNA_NPM_TOKEN: "t" }, encoding: "utf8",
    });
    expect(JSON.parse(out)).toEqual(["/n", null, "t"]);
  });

  // 새 환경 변수 이름(DNA_*)을 더하고 목록에 빠뜨리면 바깥이 새 이름으로 준 값을 조용히 못 읽는다
  it("src의 환경 변수 이름 상수(…_ENV = \"DNA_…\")는 모두 목록에 있다", () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : []; });
    const named = new Set<string>();
    for (const f of files(join(__dirname, ".."))) for (const m of readFileSync(f, "utf8").matchAll(/(?:_ENV\s*=|binEnv:|Env:)\s*"(DNA_[A-Z0-9_]+)"|env(?:\.|\[")(DNA_[A-Z0-9_]+)/g)) named.add(m[1] ?? m[2]!);
    const missing = [...named].filter((n) => !(RENAMED_ENV as readonly string[]).includes(n));
    expect(missing).toEqual([]);
  });
});
