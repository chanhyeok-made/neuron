/**
 * 스스로 시험: 판정(순수)이 초록·빨강·안 봄을 가르고, 돌리기가 하네스마다 한 번만 관찰하며, 띄우기를 끄면 띄우지 않는다
 * @guards src/selftest src/contracts/selftest.ts src/setup/domain/selftest-checks.ts
 */
import { describe, expect, it } from "vitest";
import type { Check, Observation } from "../contracts/selftest";
import { factsOfClaudeShape, inputOfClaudeShape, readClaudeShapeOutput, outputOfClaudeShape } from "../setup/domain/hook-io";
import { hookChecks } from "../setup/domain/selftest-checks";
import { HOIST_SKIP } from "../setup/domain/hook-settings";
import { DISPATCH_MARK } from "../contracts/harness";
import { harnessBinOf, IN_SESSION_SKIP, requirementsSeen } from "../contracts/selftest";
import { CLAUDE_CODE_PROBE, readClaudeLogin } from "../setup/domain/harness/claude-code";
import { CODEX_PROBE, readCodexLogin } from "../setup/domain/harness/codex";
import { readPiLogin } from "../setup/domain/harness/pi";
import { judge, renderVerdicts } from "./domain/judge";
import type { SelftestPlace } from "./ports";
import { runSelftest } from "./use-cases/run";

const base: Observation = { root: "/r", version: "1.0.0", pin: "1.0.0" };
const h = (x: Partial<NonNullable<Observation["harness"]>> = {}): Observation => ({ ...base, harness: { id: "h1", installed: true, instructionFiles: ["A.md", "A.local.md"], ...x } });
const c = (probe: Check["probe"], expect?: string): Check => ({ id: probe, title: probe, probe, perHarness: probe !== "pin", ...(expect ? { expect } : {}) });

describe("판정", () => {
  it("판: 고정한 판(NEURON_VERSION)이 있으면 도는 판과 같아야 초록, 고정하지 않았으면 최신 판으로 초록", () => {
    expect(judge(c("pin"), base).state).toBe("ok");
    expect(judge(c("pin"), { ...base, pin: "0.9.0" })).toMatchObject({ state: "fail", why: "고정한 판 0.9.0, 도는 판 1.0.0" });
    expect(judge(c("pin"), { ...base, pin: null })).toMatchObject({ state: "ok", why: "고정하지 않음(최신 판 1.0.0)" });
  });
  it("지시 파일: boot 첫 줄의 지시 글이 그 하네스가 읽는 파일이어야 초록", () => {
    expect(judge(c("instructions"), h({ boot: "…지시 글(A.local.md)을 읽지 못했어요" })).state).toBe("ok");
    expect(judge(c("instructions"), h({ boot: "…지시 글(B.md)을 읽지 못했어요" })).state).toBe("fail");
    expect(judge(c("instructions"), h({ boot: "" })).why).toContain("지시 글 없음");
  });
  it("boot 글·디스패처·작업 기록", () => {
    expect(judge(c("boot", "## 메모리"), h({ boot: "x\n## 메모리(1)" })).state).toBe("ok");
    expect(judge(c("boot", "## 메모리"), h({ boot: "x" })).state).toBe("fail");
    expect(judge(c("hoisted"), h({ userHooks: "node '/r/.dna/agent.mjs' dispatch" })).state).toBe("ok");
    expect(judge(c("hoisted"), h({ userHooks: "node '/other/.dna/agent.mjs' dispatch Stop # dna-hoist-dispatch # dna-hoist:/other" })).state).toBe("ok"); // 다른 자리의 디스패처도 이 자리를 찾아 돌린다
    expect(judge(c("hoisted"), h({ userHooks: "node '/other/.dna/agent.mjs' stop" })).state).toBe("fail");
    expect(HOIST_SKIP).toContain(DISPATCH_MARK); // 저장소 훅이 비키는 표시와 같은 글
    expect(judge(c("hoisted"), h({ userHooks: null })).state).toBe("fail");
    // 훅 자리를 환경 변수로만 받는 하네스에 그 값을 주지 않았으면 빨강이 고치는 길(그 이름, install-hooks 다시)을 짚는다(조정 대화 6480ba3499862d705631 차례 8의 45)
    expect(judge(c("hoisted"), h({ userHooks: null })).why).toBe("사용자 훅 자리가 비었어요(hoist 필요)");
    expect(judge(c("hoisted"), h({ userHooks: null, unplaced: "H1_DIR" })).why).toBe("사용자 훅 자리가 비었어요(h1는 설정 폴더를 짐작하지 않아요: H1_DIR=<h1 설정 폴더>를 주고 훅 놓기(install-hooks)를 다시 돌려요)");
    expect(judge(c("worklog", "started"), h({ userHooks: null, unplaced: "H1_DIR", workLog: [] })).why).toContain("0줄, 훅이 올라가지 않았어요: h1는 설정 폴더를 짐작하지 않아요: H1_DIR=");
    expect(judge(c("worklog", "started"), h({ workLog: ['{"t":"started"}'] })).state).toBe("ok");
    expect(judge(c("worklog", "started"), h({ workLog: ['{"t":"loaded"}', "깨진 줄"] })).state).toBe("fail");
  });
  it("훅: 끝 코드 0이고 막지 않아야 초록, 기대한 기록 줄·막기를 본다", () => {
    const hk = (expect?: string): Check => ({ ...c("hook", expect), id: "k" });
    const run = (r: Partial<NonNullable<NonNullable<Observation["harness"]>["hooks"]>[string]>) => h({ hooks: { k: { code: 0, lines: [], ...r } } });
    expect(judge(hk(), run({})).state).toBe("ok");
    expect(judge(hk(), run({ code: 1, error: "TypeError" }))).toMatchObject({ state: "fail", why: "끝 코드 1: TypeError" });
    expect(judge(hk(), run({ block: "남의 자리" })).state).toBe("fail");
    expect(judge(hk("block"), run({ block: "남의 자리" })).state).toBe("ok");
    expect(judge(hk("opened"), run({ lines: ['{"t":"opened"}'] })).state).toBe("ok");
    expect(judge(hk("opened"), run({})).state).toBe("fail");
    expect(judge(hk(), h()).state).toBe("skip");
  });
  it("명령: 끝 코드 0이고 기대한 글이 있어야 초록", () => {
    const cm: Check = { id: "m", title: "m", probe: "command", command: "x", expect: "rule:a" };
    expect(judge(cm, { ...base, commands: { m: { code: 0, out: "## rule:a" } } }).state).toBe("ok");
    expect(judge(cm, { ...base, commands: { m: { code: 0, out: "없음" } } }).state).toBe("fail");
    expect(judge(cm, { ...base, commands: { m: { code: 2, out: "오류\n마지막 줄" } } }).why).toBe("끝 코드 2: 마지막 줄");
    expect(judge(cm, base).state).toBe("skip");
  });
  it("필요한 것: 모두 되면 초록(본 것을 적고), 하나라도 안 되면 그것만 빨강으로, 안 봤으면 안 봄", () => {
    const r = (id: string, ok: boolean, seen: string) => ({ id, title: id, ok, seen });
    expect(judge(c("requires"), h({ requires: [r("판", true, "2.1.319"), r("로그인", true, "됨")] }))).toMatchObject({ state: "ok", why: "판 2.1.319 · 로그인 됨" });
    expect(judge(c("requires"), h({ requires: [r("판", true, "2.1.319"), r("로그인", false, "안 됨")] }))).toMatchObject({ state: "fail", why: "로그인: 안 됨" });
    expect(judge(c("requires"), h()).state).toBe("skip");
  });
  it("못 본 것은 빨강이 아니라 안 봄: 하네스가 없거나, 띄우지 않았거나", () => {
    expect(judge(c("hoisted"), h({ installed: false })).state).toBe("skip");
    // 실행 파일을 환경 변수로 정했는데 없으면 건너뛰지 않고 빨강
    expect(judge(c("hoisted"), h({ installed: false, named: "NEURON_H1_BIN=/nope/h1" }))).toMatchObject({ state: "fail", why: expect.stringContaining("NEURON_H1_BIN=/nope/h1") });
    expect(judge(c("worklog", "started"), h()).state).toBe("skip");
    expect(judge(c("hoisted"), base).state).toBe("skip");
  });
  it("모델에 보내려던 글: 지시 파일과 시작 글의 절(## 줄)이 모두 있어야 초록, 빠지면 그 절을, 요청이 없으면 그 까닭을, 받는 곳 길이 없으면 안 봄", () => {
    const own = "# x\n## 의도\n글\n## 조직\n", start = "## 프로젝트 메모리\n줄\n";
    const at = (asked: string) => judge(c("carried"), h({ carried: { asked, instructions: own, start } }));
    expect(at("…## 의도…## 조직…## 프로젝트 메모리…")).toMatchObject({ state: "ok", why: "지시 글 절 2개·시작 글 절 1개가 모두 실렸어요" });
    expect(at("…## 의도…## 프로젝트 메모리…")).toMatchObject({ state: "fail", why: "모델에 보내려던 글에 없어요: 지시 글 ## 조직" });
    expect(at("")).toMatchObject({ state: "fail", why: expect.stringContaining("모델 요청이 오지 않았어요") });
    expect(judge(c("carried"), h({ carried: { asked: "x", instructions: "# 제목만\n", start } })).state).toBe("fail");
    expect(judge(c("carried"), h({ carried: { skip: "h1는 받는 곳 길을 밝히지 않았어요" } }))).toMatchObject({ state: "skip" });
    expect(judge(c("carried"), h()).state).toBe("skip");
  });
  it("표: 칸마다 한 줄과 셈", () => {
    expect(renderVerdicts([judge(c("pin"), base), judge(c("hoisted"), h({ installed: false }))])).toBe("🟢 pin pin: 1.0.0\n⚪ hoisted [h1] hoisted: 이 기기에 h1가 없어요\n\n초록 1 · 빨강 0 · 안 봄 1");
  });
});

describe("돌리기", () => {
  const place = (calls: [string, boolean][]): SelftestPlace => ({
    base: async () => base,
    harnesses: () => ["h1", "h2"],
    observe: async (id, { launch }) => { calls.push([id, launch]); return { id, installed: true, instructionFiles: [], boot: "", userHooks: null, requires: [], ...(launch ? { workLog: [] } : {}) }; },
  });
  it("하네스 칸은 하네스마다 펼치고, 관찰은 하네스마다 한 번", async () => {
    const calls: [string, boolean][] = [];
    const vs = await runSelftest([c("pin"), c("hoisted"), c("worklog", "started")], place(calls), { launch: true });
    expect(vs.map((v) => `${v.id}:${v.harness ?? "-"}`)).toEqual(["pin:-", "hoisted:h1", "worklog:h1", "hoisted:h2", "worklog:h2"]);
    expect(calls).toEqual([["h1", true], ["h2", true]]);
  });
  it("띄우는 칸이 없거나 띄우기를 끄면 띄우지 않는다", async () => {
    const a: [string, boolean][] = [], b: [string, boolean][] = [];
    await runSelftest([c("hoisted")], place(a), { launch: true });
    await runSelftest([c("worklog", "started")], place(b), { launch: false });
    expect([...a, ...b].every(([, l]) => !l)).toBe(true);
  });
});

describe("하네스에 필요한 것", () => {
  it("선언한 차례로 하네스에 인자를 주어 돌리고 하네스 어댑터가 읽는다: 못 돌리면 빨강", () => {
    const seen = requirementsSeen(CLAUDE_CODE_PROBE.requires, (a) => (a[0] === "--version" ? { code: 0, out: "2.1.319 (Claude Code)\n" } : { code: 0, out: '{"loggedIn": true, "authMethod": "oauth_token"}' }));
    expect(seen).toEqual([{ id: "version", title: "판", ok: true, seen: "2.1.319 (Claude Code)" }, { id: "login", title: "로그인", ok: true, seen: "됨(oauth_token)" }]);
    expect(requirementsSeen(CODEX_PROBE.requires, () => ({ code: null, out: "" })).map((x) => x.ok)).toEqual([false, false]);
  });
  it("실행 파일은 생성기가 밝힌 경로(binEnv)가 먼저, 없으면 이름: 못 띄우면 까닭과 넘기는 길을 적는다", () => {
    expect(harnessBinOf(CLAUDE_CODE_PROBE, { NEURON_CLAUDE_BIN: "/x/claude" })).toBe("/x/claude");
    expect(harnessBinOf(CLAUDE_CODE_PROBE, { NEURON_CODEX_BIN: "/x/codex" })).toBe("claude");
    expect(harnessBinOf(CODEX_PROBE, { NEURON_CODEX_BIN: "/x/codex" })).toBe("/x/codex");
    const seen = requirementsSeen(CLAUDE_CODE_PROBE.requires, () => ({ code: null, out: "", error: "ENOENT" }), { name: "claude", env: CLAUDE_CODE_PROBE.binEnv });
    expect(seen.map((x) => x.ok)).toEqual([false, false]);
    expect(seen[0]!.seen).toBe("실행 파일(claude)을 띄우지 못했어요(ENOENT): 실행 파일 경로를 NEURON_CLAUDE_BIN로 넘겨요");
  });
  it("하네스 세션 안에서는 자식 명령으로 볼 수 없는 로그인을 보지 않고(안 봄), 판정은 그것만으로 빨강이 되지 않는다", () => {
    const seen = requirementsSeen(CLAUDE_CODE_PROBE.requires, (a) => (a[0] === "--version" ? { code: 0, out: "2.1.319 (Claude Code)\n" } : { code: 1, out: '{"loggedIn": false}' }), undefined, true);
    expect(seen[1]).toEqual({ id: "login", title: "로그인", ok: false, seen: IN_SESSION_SKIP, skip: true });
    const v = judge(c("requires"), h({ requires: seen }));
    expect(v.state).toBe("ok");
    expect(requirementsSeen(CODEX_PROBE.requires, () => ({ code: 1, out: "" }), undefined, true).every((x) => !x.skip)).toBe(true);
  });
  it("로그인 읽기: 모르는 모양은 짐작하지 않고 빨강", () => {
    expect(readClaudeLogin(0, '{"loggedIn": false}').ok).toBe(false);
    expect(readClaudeLogin(0, "Logged in").ok).toBe(false);
    expect(readCodexLogin(0, "Logged in using ChatGPT").seen).toBe("됨(Logged in using ChatGPT)");
    expect(readCodexLogin(1, "Not logged in").ok).toBe(false);
    // pi 1.5.2 --offline --list-models의 두 모양(2026-11-21 이 기기에서 본 그대로)
    expect(readPiLogin(0, "provider   model             context  max-out  thinking  images\nanthropic  claude-haiku-4-5  200K     64K      yes       yes\nopenai     gpt-x  1M  1M  yes  yes\n")).toEqual({ ok: true, seen: "됨(anthropic·openai)" });
    expect(readPiLogin(0, "No models available. Use /login to log into a provider via OAuth or API key. See:\n  /x/docs/providers.md\n").ok).toBe(false);
    expect(readPiLogin(0, "provider   model  context\n").ok).toBe(false);
    expect(readPiLogin(1, "").seen).toBe("로그인 상태를 못 읽었어요(끝 코드 1)");
  });
});

describe("훅 칸과 하네스 번역", () => {
  it("모듈이 단 훅마다 칸 하나: 같은 명령을 무던한 사실로", () => {
    const cs = hookChecks([{ by: "agent", event: "before-edit", run: ".dna/agent.mjs place" }, { by: "agent", event: "stop", run: ".dna/agent.mjs end" }]);
    expect(cs.map((x) => x.id)).toEqual(["agent.hook.before-edit.place", "agent.hook.stop.end"]);
    expect(cs[0]).toMatchObject({ probe: "hook", perHarness: true, hook: { moment: "before-edit", run: ".dna/agent.mjs place", facts: { edits: ["README.md"] } } });
  });
  it("Claude 모양 입력을 쓰면 하네스 어댑터가 같은 사실로 읽는다(거꾸로 번역)", () => {
    const facts = [
      { moment: "after-tool" as const, root: "/r", cwd: "/r", session: "s1", shell: "node .dna/agent.mjs show rule:a" },
      { moment: "before-edit" as const, root: "/r", cwd: "/r", session: "s1", edits: ["README.md"] },
      { moment: "instructions-loaded" as const, root: "/r", cwd: "/r", session: "s1", loaded: { file: "a.md", reason: "path" } },
      { moment: "stop" as const, root: "/r", cwd: "/r", session: "s1", again: true },
    ];
    for (const f of facts) expect(factsOfClaudeShape(f.moment, JSON.parse(inputOfClaudeShape(f)), { CLAUDE_PROJECT_DIR: "/r" })).toEqual(f);
  });
  it("Claude 모양 출력을 읽는다: 막기·싣는 글·없음", () => {
    expect(readClaudeShapeOutput(outputOfClaudeShape("before-edit", { kind: "block", reason: "왜" }) ?? "")).toEqual({ block: "왜" });
    expect(readClaudeShapeOutput(outputOfClaudeShape("stop", { kind: "block", reason: "왜" }) ?? "")).toEqual({ block: "왜" });
    expect(readClaudeShapeOutput(outputOfClaudeShape("after-edit", { kind: "context", text: "글" }) ?? "")).toEqual({ context: "글" });
    expect(readClaudeShapeOutput("")).toEqual({});
    expect(readClaudeShapeOutput("맨 글")).toEqual({ context: "맨 글" });
  });
});
