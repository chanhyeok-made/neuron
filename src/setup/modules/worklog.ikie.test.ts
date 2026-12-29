/** ikie 훅 묶음의 hooks.json을 가운데 훅으로: neuron이 때·시간을 다시 적지 않는다 */
/** 작업 기록 훅 묶음(worklog.ts)을 ikie 작업 기록 구현(adapters/ikie-worklog)으로 본다. 원천 종류와 상관없는 몫은 worklog.test.ts @intent rule:neuron.worklog-bundle@2 */
import { describe, expect, it } from "vitest";
import { packHooks } from "./worklog";
import { IKIE_WORKLOG } from "../adapters/ikie-worklog";

const pack = JSON.stringify({
  SessionStart: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh session-start', timeout: 30 }] }],
  UserPromptSubmit: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh prompt', timeout: 5 }] }],
  PostToolUse: [{ matcher: "TodoWrite|Bash", hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh post-tool', async: true, timeout: 15 }] }],
});

describe("ikie 훅 묶음", () => {
  it("때·도구 이름·시간 한도·async를 묶음에서 그대로 옮기고 경로만 dna 자리로, 세션 시작 안내는 세션 프로젝트 자리 것(scope project)", () => {
    const r = packHooks(IKIE_WORKLOG, pack);
    expect(r.problems).toEqual([]);
    expect(r.hooks).toEqual([
      { by: "worklog", judge: "worklog", event: "session-start", run: ".neuron/ikie/ikie-hook.sh session-start", timeoutSec: 30, scope: "project" },
      { by: "worklog", judge: "worklog", event: "user-prompt", run: ".neuron/ikie/ikie-hook.sh prompt", timeoutSec: 5 },
      { by: "worklog", judge: "worklog", event: "after-tool", run: ".neuron/ikie/ikie-hook.sh post-tool", async: true, timeoutSec: 15, tools: "TodoWrite|Bash" },
    ]);
  });
  it("할 일 줄을 끄면 할 일만 다루는 도구 뒤 훅은 달지 않는다: 부를 때마다 헛 프로세스만 뜬다", () => {
    expect(packHooks(IKIE_WORKLOG, pack, { IKIE_WORKLOG_TASKS: "off" }).hooks.map((h) => h.run)).toEqual([".neuron/ikie/ikie-hook.sh session-start", ".neuron/ikie/ikie-hook.sh prompt"]);
  });
  it("모르는 때, 묶음 밖 명령, JSON이 아닌 것은 달지 않고 까닭을 낸다", () => {
    const r = packHooks(IKIE_WORKLOG, JSON.stringify({ Notification: [{ hooks: [{ type: "command", command: ".claude/ikie/x.sh" }] }], Stop: [{ hooks: [{ type: "command", command: "rm -rf ~" }] }] }));
    expect(r.hooks).toEqual([]);
    expect(r.problems).toHaveLength(2);
    expect(packHooks(IKIE_WORKLOG, "{").problems).toHaveLength(1);
  });
});

import { JUDGES } from "../domain/judges";
import { repoKeyWants } from "../domain/key-shape";
import { worklogModule } from "./worklog";
import type { NeuronConfig } from "../domain/config";

describe("할 일 줄을 쓰지 않는 작업 기록(worklog.tasks false)", () => {
  const SPACE = "space-1";
  const DOCS = { name: "x 작업 기록", id: "docs-1" };
  const base = { project: { name: "x" }, intent: { source: { origin: "https://ikie.app", docPath: "/d/{id}", header: "h", keyEnv: "K" }, dir: ".dna/intents", docs: [], space: SPACE } } as unknown as NeuronConfig;
  const on: NeuronConfig = { ...base, worklog: { calendar: { name: "Aikie", id: "cal" }, docs: DOCS, tasks: true } };
  const off: NeuronConfig = { ...base, worklog: { docs: DOCS, tasks: false } };
  const facts = (spaces: Record<string, string> = {}) => ({ remote: {}, files: {}, secrets: {}, spaces } as never);
  it("절은 작업 문서만 말하고 start_work·finish_work를 쓰라고 하지 않는다", () => {
    const c = worklogModule.contribute(off, facts());
    const body = c.setup!.sections!.map((s) => s.body).join("\n");
    expect(body).toContain(DOCS.id);
    expect(body).not.toMatch(/start_work\)|finish_work로 끝내/);
    // 작업 캘린더 고르기·작업 기록 키 알림은 없다. 열린 일 절(gravitor가 보낸 글)이 함께 실린다
    expect((c.needs ?? []).map((n) => n.say).join(" ")).not.toContain("작업 캘린더를 골라");
    expect(c.setup!.sections!.map((s) => s.id)).toEqual(["worklog", "open-work"]);
    expect(body).toContain("read_me");
  });
  it("ikie 훅 묶음은 할 일 규칙을 끄는 신호(IKIE_WORKLOG_TASKS=off)와 함께 달고, 문서 전용 시작 글도 받는다", () => {
    const want = worklogModule.wants!(off).remote!;
    expect(want).toContain("https://ikie.app/agent/ikie-hook.start.docs.json");
    expect(worklogModule.wants!(on).remote).not.toContain("https://ikie.app/agent/ikie-hook.start.docs.json");
    const remote = Object.fromEntries(want.map((u) => [u, u.endsWith("hooks.json") ? pack : "x"]));
    const c = worklogModule.contribute(off, { remote, files: {}, secrets: {}, spaces: {} } as never);
    expect(c.setup!.hooks!.length).toBe(2); // 할 일만 다루는 도구 뒤 훅은 빠진다
    expect(c.setup!.hooks!.every((h) => h.env?.IKIE_WORKLOG_TASKS === "off")).toBe(true);
    expect((c.edits ?? []).map((e) => e.path)).toContain(".neuron/ikie/ikie-hook.start.docs.json");
    // 할 일 줄을 쓰면 신호를 주지 않는다
    const r2 = Object.fromEntries(worklogModule.wants!(on).remote!.map((u) => [u, u.endsWith("hooks.json") ? pack : "x"]));
    expect(worklogModule.contribute(on, { remote: r2, files: {}, secrets: {}, spaces: {} } as never).setup!.hooks!.some((h) => h.env)).toBe(false);
  });
  it("판정은 작업 기록이 있으면 켜지고(할 일 줄을 쓰지 않아도 문서 규칙 훅이 돈다), 키 모양은 할 일 줄을 바라지 않는다", () => {
    expect(JUDGES.worklog.on(off, { pathRules: 0, workTool: true, phone: true })).toBe(true);
    expect(JUDGES.worklog.on(on, { pathRules: 0, workTool: true, phone: true })).toBe(true);
    expect(repoKeyWants(undefined, { proposals: "dna", proposalsPart: false, inbox: "i", projects: "p" }).filter((w) => !w.doc).map((w) => w.ref)).toEqual(["dna"]);
  });
  it("두 절 모두 지난 작업 문서를 일 종류로 찾는 법(find_work_docs)을 싣는다", () => {
    for (const c of [on, off]) expect(worklogModule.contribute(c, facts()).setup!.sections![0]!.body).toMatch(/find_work_docs를 인자 없이 불러.*맞는 종류로 다시 불러/);
  });
  it("tasks를 비우면 지금처럼 할 일 줄을 쓴다(기본값)", () => {
    const c = worklogModule.contribute(on, facts());
    expect(c.setup!.sections![0]!.body).toContain("start_work");
    expect(worklogModule.wants!(on).remote?.length).toBeGreaterThan(0);
  });
  it("작업 문서 묶음이 프로젝트 공간 밖이면 옮길 것으로 알린다", () => {
    expect(worklogModule.contribute(off, facts({ [DOCS.id]: "aikie-space" })).needs!.some((n) => n.say.includes("프로젝트 공간") && n.say.includes("밖"))).toBe(true);
    expect(worklogModule.contribute(off, facts({ [DOCS.id]: SPACE })).needs!.some((n) => n.say.includes("밖"))).toBe(false);
  });
});

describe("작업 기록 부분이 없는 원천 프로젝트(저장소 없이 세운 자리 등): 작업 문서 신호만", () => {
  // ikie가 내는 묶음 모양(2026-11-16 ikie.app/agent/ikie-hook.hooks.json): 신호는 PostToolUse docs와 Stop docs-stop
  const full = JSON.stringify({
    SessionStart: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh session-start', timeout: 30 }] }],
    Stop: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh stop', timeout: 30 }] }, { hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh docs-stop', timeout: 10 }] }],
    PostToolUse: [{ matcher: "TodoWrite|Bash", hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh post-tool', async: true, timeout: 15 }] }, { hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.claude/ikie/ikie-hook.sh docs', timeout: 10 }] }],
  });
  const bare = { project: { name: "조정", id: "p1" }, bare: true, intent: { source: { origin: "https://ikie.app", docPath: "/d/{id}", header: "h", keyEnv: "K" }, home: "h1", dir: "intents", docs: [] } } as unknown as NeuronConfig;
  const remoteOf = (c: NeuronConfig) => Object.fromEntries(worklogModule.wants!(c).remote!.map((u) => [u, u.endsWith("hooks.json") ? full : "x"]));
  it("켜지고 묶음을 받아 docs·docs-stop만 단다(할 일·문서 규칙·시작 글 없음). 절·열쇠 알림·도구 요구도 없다", () => {
    expect(worklogModule.enabled(bare)).toBe(true);
    expect(worklogModule.requires!(bare)).toEqual([]);
    expect(worklogModule.wants!(bare).secrets).toBeUndefined();
    const c = worklogModule.contribute(bare, { remote: remoteOf(bare), files: {}, secrets: {}, spaces: {} } as never);
    expect(c.setup!.hooks!.map((h) => [h.event, h.run, h.judge])).toEqual([["stop", ".neuron/ikie/ikie-hook.sh docs-stop", "doc-signals"], ["after-tool", ".neuron/ikie/ikie-hook.sh docs", "doc-signals"]]);
    expect(c.setup!.hooks!.every((h) => h.env?.IKIE_WORKLOG_TASKS === "off")).toBe(true);
    expect(c.setup!.sections).toBeUndefined();
    expect(c.needs).toEqual([]);
    expect((c.edits ?? []).map((e) => e.path)).toContain(".neuron/ikie/ikie-hook.sh");
  });
  it("원천을 쓰지 않는 선언(intent.home 없음)은 그대로 꺼져 있다. 작업 기록 부분이 있으면 묶음에서 할 일만 다루는 훅을 뺀 나머지를 단다", () => {
    expect(worklogModule.enabled({ project: { name: "x" } } as NeuronConfig)).toBe(false);
    const withPart = { ...bare, worklog: { docs: { name: "작업 기록", id: "w1" } } } as NeuronConfig;
    const c = worklogModule.contribute(withPart, { remote: remoteOf(withPart), files: {}, secrets: { IKIE_AGENT_KEY: true }, spaces: {} } as never);
    expect(c.setup!.hooks!.map((h) => h.judge)).toEqual(["worklog", "worklog", "doc-signals", "doc-signals"]);
  });
});

describe("작업 문서 밖의 내 문서를 둘 곳", () => {
  const src = { origin: "https://ikie.app", docPath: "/d/{id}", header: "h", keyEnv: "K" };
  const bare = { project: { name: "perf" }, bare: true, intent: { source: src, dir: "intents", docs: [] }, worklog: { docs: { name: "작업 기록 · perf", id: "w" } } } as unknown as NeuronConfig;
  const facts = (keySpaces?: Record<string, string>, placed?: Record<string, string>) => ({ remote: {}, files: {}, secrets: {}, spaces: {}, ...(keySpaces ? { keySpaces } : {}), ...(placed ? { placed } : {}) } as never);
  it("선언 없는 자리는 원천 키가 가리키는 공간을 지시 글에 싣는다(부모·공간 없이 만들면 key_scope)", () => {
    const body = worklogModule.contribute(bare, facts({ K: "perf-space" })).setup!.sections![0]!.body;
    expect(body).toContain("제품 공간(perf-space)");
    expect(body).toContain("spaceId");
  });
  it("선언의 제품 공간이 키의 공간보다 먼저고, 할 일 줄을 쓰지 않는 절에도 싣는다", () => {
    const off = { ...bare, intent: { ...bare.intent, space: "declared" }, worklog: { ...bare.worklog, tasks: false } } as NeuronConfig;
    expect(worklogModule.contribute(off, facts({ K: "key" })).setup!.sections![0]!.body).toContain("제품 공간(declared)");
  });
  it("선언 없는 자리는 .dna가 놓인 공간이 키의 공간보다 먼저다(키 몸 project-key와 같은 판단)", () => {
    // 2026-11-22 선언한 권한으로 문서 쓰는 공간이 둘이 된 키는 키의 공간을 고르지 못한다: .dna의 공간으로 안다(전화 대화 962b7670eada60672068 차례 37)
    const homed = { ...bare, intent: { ...bare.intent, home: "dna-home" } } as NeuronConfig;
    expect(worklogModule.contribute(homed, facts(undefined, { "dna-home": "home-space" })).setup!.sections![0]!.body).toContain("제품 공간(home-space)");
    expect(worklogModule.contribute(homed, facts({ K: "key" }, { "dna-home": "home-space" })).setup!.sections![0]!.body).toContain("제품 공간(home-space)");
  });
  it("공간을 모르면 짐작하지 않고 그 줄을 싣지 않는다", () => {
    expect(worklogModule.contribute(bare, facts()).setup!.sections![0]!.body).not.toContain("제품 공간(");
  });
});
