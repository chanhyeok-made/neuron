import { describe, expect, it } from "vitest";
import { editTargets, factsOfClaudeShape, outputOfClaudeShape, pathsOfFileArgs, pathsOfPatch, runtimeOf, harnessEnvOf, sessionIdOf, HOOK_DEADLINE_ENV, HOOK_RESERVE_MS, hookDeadlineEnvOf, hookDeadlineOf, hookWaitMs, HOOK_BUDGET_ENV, hookOuterOf, hookRunOf, hookSkippedOutput } from "./hook-io";
import { harnessIds, harnessTable } from "../../assembly";

const patch = (...heads: string[]) => `*** Begin Patch\n${heads.map((h) => `${h}\n+x`).join("\n")}\n*** End Patch\n`;

describe("고치는 도구 입력에서 고칠 파일 경로", () => {
  it("경로 칸: file_path, 없으면 notebook_path", () => {
    expect(pathsOfFileArgs({ file_path: "/a/x.ts", content: "y" })).toEqual(["/a/x.ts"]);
    expect(pathsOfFileArgs({ notebook_path: "n.ipynb" })).toEqual(["n.ipynb"]);
    expect(pathsOfFileArgs({ file_path: "" })).toEqual([]);
    expect(pathsOfFileArgs("x")).toEqual([]);
  });
  it("패치 글: 더하기·고치기·지우기·옮기기 머리의 경로를 모두, 본문 줄은 읽지 않는다", () => {
    const p = patch("*** Add File: a.ts", "*** Update File: /abs/b.ts\n*** Move to: c.ts", "*** Delete File: d.ts") + "+*** Add File: 본문.ts\n";
    expect(pathsOfPatch({ command: p })).toEqual(["a.ts", "/abs/b.ts", "c.ts", "d.ts"]);
    expect(pathsOfPatch(p)).toEqual(["a.ts", "/abs/b.ts", "c.ts", "d.ts"]);
    expect(pathsOfPatch({ command: "ls -la" })).toEqual([]);
  });
  it("editTargets: 경로 칸이 있으면 그것, 없으면 패치, 모르는 모양은 빈 목록", () => {
    expect(editTargets({ file_path: "x.ts" })).toEqual(["x.ts"]);
    expect(editTargets({ command: patch("*** Add File: y.ts") })).toEqual(["y.ts"]);
    expect(editTargets({ query: "q" })).toEqual([]);
    expect(editTargets(undefined)).toEqual([]);
  });
});

describe("Claude 모양 훅 입출력(Claude Code·Codex)", () => {
  it("입력 → 사실: 세션·자리·고칠 파일(경로 칸이나 패치)·셸 명령·말·나중에 실린 글·다시 부름", () => {
    const env = { CLAUDE_PROJECT_DIR: "/r" };
    expect(factsOfClaudeShape("before-edit", { session_id: "s", cwd: "/r/a", tool_name: "Write", tool_input: { file_path: "x.ts" } }, env)).toEqual({ moment: "before-edit", root: "/r", session: "s", cwd: "/r/a", edits: ["x.ts"] });
    expect(factsOfClaudeShape("before-edit", { tool_name: "apply_patch", tool_input: { command: patch("*** Update File: y.ts") } }, env).edits).toEqual(["y.ts"]);
    expect(factsOfClaudeShape("after-tool", { tool_name: "Bash", tool_input: { command: "ls" } }, env).shell).toBe("ls");
    expect(factsOfClaudeShape("user-prompt", { prompt: "해줘" }, env).prompt).toBe("해줘");
    expect(factsOfClaudeShape("instructions-loaded", { file_path: "/r/.claude/rules/a.md", load_reason: "path_glob_match" }, env).loaded).toEqual({ file: "/r/.claude/rules/a.md", reason: "path_glob_match" });
    expect(factsOfClaudeShape("stop", { stop_hook_active: true }, env).again).toBe(true);
    // 세션 id는 입력, 없으면 환경(빈 값은 건너뛴다), 자리 뿌리는 훅 명령이 둔 변수, 없으면 cwd
    expect(factsOfClaudeShape("stop", {}, { CLAUDE_CODE_SESSION_ID: "", NEURON_SESSION: "d" }).session).toBe("d");
    expect(factsOfClaudeShape("stop", { cwd: "/w" }, {}).root).toBe("/w");
  });
  it("결과 → 출력: 직전 막기는 permissionDecision과 옛 decision을 함께, 끝낼 때 막기는 decision만, 덧붙일 글은 그 때의 훅 이름으로", () => {
    expect(JSON.parse(outputOfClaudeShape("before-edit", { kind: "block", reason: "남의 자리" })!)).toEqual({ decision: "block", reason: "남의 자리", hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "남의 자리" } });
    expect(JSON.parse(outputOfClaudeShape("stop", { kind: "block", reason: "남았어요" })!)).toEqual({ decision: "block", reason: "남았어요" });
    expect(JSON.parse(outputOfClaudeShape("session-start", { kind: "context", text: "메모리" })!)).toEqual({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: "메모리" } });
    expect(outputOfClaudeShape("after-edit", { kind: "none" })).toBeNull();
  });
});

describe("하네스마다 런타임 번역", () => {
  it("깐 하네스마다 번역이 하나 있고, 표에 없는 하네스(객체 바탕의 이름도)는 짐작하지 않고 멈춘다", () => {
    for (const h of harnessIds()) {
      const r = runtimeOf(h, harnessTable());
      expect(r.factsOf("stop", { session_id: "s" }, { CLAUDE_PROJECT_DIR: "/r" })).toMatchObject({ moment: "stop", root: "/r", session: "s" });
      expect(r.outputOf("stop", { kind: "none" })).toBeNull();
    }
    for (const h of ["cursor", "toString"]) expect(() => runtimeOf(h, harnessTable())).toThrow(/이 조립에 없는 하네스/);
  });
});

describe("하네스가 환경 변수로 알려 주는 것", () => {
  it("깐 하네스 표의 줄이 밝힌 변수(sessionEnv·cloud)만 읽고, 바깥이 준 세션 id가 먼저다. 틀은 하네스 변수 이름을 모른다", () => {
    const table = { "a-one": { sessionEnv: "A_SID", cloud: { env: "A_REMOTE", value: "true" } }, "b-two": {} };
    expect(harnessEnvOf({ A_SID: "c", A_REMOTE: "true" }, table)).toEqual({ session: "c", cloud: true });
    expect(harnessEnvOf({ A_REMOTE: "yes" }, table)).toEqual({ cloud: false });
    expect(harnessEnvOf({}, table)).toEqual({ cloud: false });
    expect(sessionIdOf({ A_SID: "c", NEURON_SESSION: "d" }, table)).toBe("d");
    expect(sessionIdOf({ A_SID: "c" }, table)).toBe("c");
    expect(sessionIdOf({ A_SID: "" }, table)).toBeUndefined();
    expect(sessionIdOf({ A_SID: "c" }, {})).toBeUndefined();
    expect([harnessEnvOf, sessionIdOf, runtimeOf, factsOfClaudeShape].map(String).join("\n")).not.toMatch(/CLAUDE_CODE_/);
  });
  it("사실의 세션 id: 입력이 준 것 → 바깥이 준 것(NEURON_SESSION) → 고른 하네스 줄의 변수(sessionEnv). 다른 하네스의 변수는 읽지 않는다", () => {
    const table = { "a-one": { factsOf: factsOfClaudeShape, outputOf: outputOfClaudeShape, sessionEnv: "A_SID" }, "b-two": { factsOf: factsOfClaudeShape, outputOf: outputOfClaudeShape } };
    expect(runtimeOf("a-one", table).factsOf("stop", { session_id: "s" }, { A_SID: "c", NEURON_SESSION: "d" }).session).toBe("s");
    expect(runtimeOf("a-one", table).factsOf("stop", {}, { A_SID: "c", NEURON_SESSION: "d" }).session).toBe("d");
    expect(runtimeOf("a-one", table).factsOf("stop", {}, { A_SID: "c" }).session).toBe("c");
    expect(runtimeOf("b-two", table).factsOf("stop", {}, { A_SID: "c" }).session).toBeUndefined();
  });
});

// 훅 기한: 훅을 부른 쪽이 끊을 때를 알리고, 훅은 그 앞(남길 몫)까지만 바깥을 기다린다(전화 대화 3437c6bb31eabe2fbe7c)
describe("훅 기한", () => {
  it("부른 쪽은 끊을 때를 새 이름과 옛 이름에 같은 값으로 넘기고(옛 이름만 읽는 판의 훅도 부른다), 훅은 새 이름을 읽는다", () => {
    const env = hookDeadlineEnvOf(15, 1_000);
    expect(env).toEqual({ NEURON_HOOK_DEADLINE: "16000", DNA_HOOK_DEADLINE: "16000" });
    expect(hookDeadlineOf(env[HOOK_DEADLINE_ENV])).toBe(16_000);
    for (const bad of [undefined, "", " ", "x", "0", "-5"]) expect(hookDeadlineOf(bad)).toBeNull();
  });
  it("바깥 기다림은 남길 몫을 뺀 기한까지만, 기한이 없으면 그대로", () => {
    expect(hookWaitMs(10_000, null, 0)).toBe(10_000);
    expect(hookWaitMs(10_000, 60_000, 0)).toBe(10_000);
    expect(hookWaitMs(10_000, 15_000, 7_000)).toBe(15_000 - HOOK_RESERVE_MS - 7_000);
    expect(hookWaitMs(10_000, 15_000, 14_000)).toBe(0);
  });
  it("이 훅 프로세스의 기한: 받은 기한이 먼저, 없으면 뜬 때 + 예산, 없으면 뜬 때 + 줄 한도, 다 없으면 기한 없음", () => {
    expect(hookOuterOf({ [HOOK_DEADLINE_ENV]: "9000", [HOOK_BUDGET_ENV]: "60" }, 1_000, 900)).toBe(9_000);
    expect(hookOuterOf({ [HOOK_BUDGET_ENV]: "60" }, 1_000, 900)).toBe(61_000);
    expect(hookOuterOf({ [HOOK_BUDGET_ENV]: "x" }, 1_000, 900)).toBe(901_000);
    expect(hookOuterOf({}, 1_000)).toBeNull();
    expect(hookOuterOf({ [HOOK_BUDGET_ENV]: "0" }, 1_000)).toBeNull();
  });
  it("훅 하나는 제 한도와 바깥 기한 가운데 먼저 오는 것까지 돌고, 바깥 기한이 다 됐으면 돌리지 않는다", () => {
    expect(hookRunOf(60, null, 1_000)).toEqual({ ms: 60_000, env: { NEURON_HOOK_DEADLINE: "61000", DNA_HOOK_DEADLINE: "61000" } });
    expect(hookRunOf(60, 21_000, 1_000)).toEqual({ ms: 20_000, env: { NEURON_HOOK_DEADLINE: "21000", DNA_HOOK_DEADLINE: "21000" } });
    expect(hookRunOf(60, 1_000, 1_000)).toBeNull();
    expect(hookRunOf(60, 500, 1_000)).toBeNull();
    // 차례로 돌 때: 앞 훅이 한도를 다 쓰면 뒤 훅은 남은 때만 받는다(합이 바깥 기한을 넘지 않는다)
    const outer = 100_000;
    const first = hookRunOf(80, outer, 0)!;
    expect(first.ms).toBe(80_000);
    expect(hookRunOf(80, outer, first.ms)!.ms).toBe(20_000);
    const skipped = JSON.parse(hookSkippedOutput("Stop", "pack-hook stop"));
    expect(skipped.hookSpecificOutput.hookEventName).toBe("Stop");
    expect(skipped.hookSpecificOutput.additionalContext).toContain("pack-hook stop");
  });
});
