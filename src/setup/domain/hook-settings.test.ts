/** Claude 모양 훅 명령: 훅 환경 변수(Hook.env)를 명령 앞에 싣는다(작업 기록의 할 일 줄 끄는 신호) @intent rule:neuron.worklog-bundle@2 */
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DISPATCH_TIMEOUT, envPrefix, eventBudgetsOf, HOIST_SKIP, hoistFree, settingsHooks } from "./hook-settings";
import type { Hook } from "./setup";

const shape = { provides: [], editTools: "Edit", shellTools: "Bash" };
const hook: Hook = { by: "worklog", event: "stop", run: ".dna/pack/pack-hook.sh stop", env: { WORK_TASKS: "off" } };

describe("훅 환경 변수", () => {
  it("명령 앞(옮긴 훅 건너뛰기 뒤)에 NAME=값으로 싣고, 훅 예산(시간 한도 초)도 늘 싣는다", () => {
    const cmd = settingsHooks({}, [hook], shape).Stop![0]!.hooks[0]!.command;
    expect(cmd).toBe(`${HOIST_SKIP}WORK_TASKS=off NEURON_HOOK_BUDGET=60 "$CLAUDE_PROJECT_DIR"/.dna/pack/pack-hook.sh stop`);
    expect(settingsHooks({}, [{ ...hook, env: undefined, timeoutSec: 20 }], shape).Stop![0]!.hooks[0]!).toEqual({ type: "command", command: `${HOIST_SKIP}NEURON_HOOK_BUDGET=20 "$CLAUDE_PROJECT_DIR"/.dna/pack/pack-hook.sh stop`, timeout: 20 });
  });
  it("셸에 그대로 실을 수 없는 이름·값은 감싸 짐작하지 않고 멈춘다", () => {
    expect(envPrefix({ A_1: "off", B: "x/y:z" })).toBe("A_1=off B=x/y:z ");
    expect(() => envPrefix({ "a b": "off" })).toThrow();
    expect(() => envPrefix({ A: "$(rm)" })).toThrow();
  });
  it("저장소 훅·옮긴 훅(건너뛰기를 뗀 것) 모두 훅 스크립트가 그 값을 받는다", () => {
    const d = mkdtempSync(join(tmpdir(), "dna-hook-env-"));
    try {
      mkdirSync(join(d, ".dna", "pack"), { recursive: true });
      writeFileSync(join(d, ".dna", "pack", "pack-hook.sh"), '#!/bin/sh\nprintf "%s" "$WORK_TASKS"\n');
      chmodSync(join(d, ".dna", "pack", "pack-hook.sh"), 0o755);
      const cmd = settingsHooks({}, [hook], shape).Stop![0]!.hooks[0]!.command;
      const env = { ...process.env, CLAUDE_PROJECT_DIR: d, CLAUDE_CONFIG_DIR: join(d, "none") };
      for (const c of [cmd, hoistFree(cmd)]) expect(spawnSync("sh", ["-c", c], { env, encoding: "utf8" }).stdout).toBe("off");
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
});

// 훅 기한 합: 하네스·디스패처는 한 때의 훅을 차례로 돌린다. 한도 합이 줄 한도를 넘으면 뒤 훅이 끝 코드 없이 끊겼다(작업 문서 fee1dabc)
describe("훅 한도 합", () => {
  it("때마다 차례로 도는 훅의 한도(말하지 않으면 60초)를 더하고, 뒤에서 도는 훅(async)은 세지 않는다", () => {
    const h = (run: string, o: Partial<Hook> = {}): Hook => ({ by: "t", event: "stop", run, ...o });
    expect(eventBudgetsOf([h("a"), h("b", { timeoutSec: 20 }), h("c", { async: true }), h("d", { event: "session-start", timeoutSec: 5 })])).toEqual({
      Stop: { sec: 80, hooks: ["a(60초)", "b(20초)"] },
      SessionStart: { sec: 5, hooks: ["d(5초)"] },
    });
  });
  it("한 때의 한도 합이 줄 한도(남길 몫을 뺀)를 넘으면 세우기가 그 때와 훅을 적고 실패한다", () => {
    const many = Array.from({ length: 4 }, (_, i): Hook => ({ by: "t", event: "stop", run: `.dna/h${i}.sh`, timeoutSec: Math.ceil(DISPATCH_TIMEOUT / 4) }));
    expect(() => settingsHooks({}, many, shape)).toThrow(/Stop 때 훅들의 한도 합 900초가 줄 한도 895초/);
    expect(() => settingsHooks({}, many.slice(1), shape)).not.toThrow();
  });
});
