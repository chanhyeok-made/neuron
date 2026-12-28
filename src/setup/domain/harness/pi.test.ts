/**
 * pi 하네스 어댑터: 순수 번역(시작 까닭·도구 입력·도구 종류·세션 기록)과, 만든 확장이 pi 이벤트마다 기기 디스패처를 Claude 모양으로 부르고 답을 pi의 길로 옮기는지.
 * 확장은 가짜 pi(이벤트 처리기만 모은다)와 가짜 디스패처(받은 입력을 적고 정한 답을 낸다)로 돌린다. 진짜 pi 1.5.2로 돌린 것은 PR에 적는다
 * @intent principle:code.ports-adapters@1 principle:code.contain-failure@1
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { HARNESS_ENV } from "../../../contracts/harness";
import { pi } from "../../agents/pi";
import { planEdits } from "../edit";
import type { AgentSetup } from "../setup";
import { DISPATCH_MARK } from "../../../contracts/harness";
import { PI_DISPATCHER_SLOT, PI_HOOKS_FILE, PI_NODE_SLOT, piExtensionScript, piLoaderOf, piSourceOf, piToolInputOf, piToolKind, piTurnLogOf } from "./pi";

const T = (x: object) => JSON.stringify(x);
const at = (s: number) => new Date(Date.UTC(2026, 10, 17, 12, 0, s)).toISOString();

describe("pi 번역(순수)", () => {
  it("시작 까닭을 계약의 말로: 새 세션은 창을 비우니 clear, 다시 싣기는 잇니 resume", () => {
    expect(["startup", "new", "resume", "fork", "reload", undefined].map(piSourceOf)).toEqual(["startup", "clear", "resume", "fork", "resume", "startup"]);
  });
  it("고치는 도구의 path를 file_path로도 두고, 원본은 바꾸지 않는다", () => {
    const input = { path: "src/a.ts", edits: [{ oldText: "a", newText: "b" }] };
    expect(piToolInputOf("edit", input)).toEqual({ ...input, file_path: "src/a.ts" });
    expect(input).not.toHaveProperty("file_path");
    expect(piToolInputOf("bash", { command: "ls" })).toEqual({ command: "ls" });
    expect(piToolInputOf("write", null)).toEqual({});
  });
  it("도구 종류", () => {
    expect(["bash", "edit", "write", "read", "grep", "find", "ls", "mcp__ikie__read_doc", "todo"].map(piToolKind)).toEqual(["bash", "edit", "edit", "read", "search", "search", "search", "mcp", "other"]);
  });
  it("세션 기록(판 3): 마지막 사람 말부터, assistant마다 호출 하나, toolCall과 toolResult를 잇는다", () => {
    const lines = [
      T({ type: "session", version: 3, id: "s1", cwd: "/w" }),
      T({ type: "model_change", modelId: "old-model" }),
      T({ type: "message", id: "u0", timestamp: at(0), message: { role: "user", content: [{ type: "text", text: "앞 턴" }] } }),
      T({ type: "message", id: "a0", timestamp: at(1), message: { role: "assistant", model: "m", usage: { input: 1, output: 1 }, content: [] } }),
      T({ type: "message", id: "u1", timestamp: at(10), message: { role: "user", content: [{ type: "text", text: "ㄱㄱ" }] } }),
      T({ type: "message", id: "a1", timestamp: at(12), message: { role: "assistant", model: "m", stopReason: "toolUse", usage: { input: 5, output: 7, cacheRead: 300, cacheWrite: 20 }, content: [{ type: "toolCall", id: "t1", name: "bash", arguments: { command: "ls" } }] } }),
      T({ type: "message", id: "r1", timestamp: at(15), message: { role: "toolResult", toolCallId: "t1", toolName: "bash", isError: true, durationMs: 2500, content: [{ type: "text", text: "x".repeat(40) }] } }),
      T({ type: "custom_message", customType: "neuron", content: "덧붙임" }),
      T({ type: "message", id: "a2", timestamp: at(16), message: { role: "assistant", model: "m", stopReason: "stop", usage: { input: 2, output: 9, cacheRead: 340 }, content: [{ type: "text", text: "끝" }] } }),
      "{반쯤 쓴 줄",
    ];
    expect(piTurnLogOf(lines)).toEqual({
      model: "m",
      calls: [
        { id: "a1", model: "m", input: 5, output: 7, cacheRead: 300, cacheWrite: 20, stop: "toolUse", ms: 2000 },
        { id: "a2", model: "m", input: 2, output: 9, cacheRead: 340, cacheWrite: 0, stop: "stop", ms: 1000 },
      ],
      tools: [{ id: "t1", name: "bash", kind: "bash", call: 0, result: 40, error: true, ms: 2500 }],
    });
    expect(piTurnLogOf([T({ type: "session", version: 3 })])).toBeNull();
  });
  it("싣개 한 줄은 풀린 절대 경로를 가리킨다", () => {
    expect(piLoaderOf("/iso/dna/pi-extension.mjs")).toContain('export { default } from "/iso/dna/pi-extension.mjs";');
    // selftest의 hoist 판정이 찾는 디스패처 표시를 싣는다(조정 대화 6480ba3499862d705631 차례 1의 18)
    expect(piLoaderOf("/x.mjs")).toContain(DISPATCH_MARK);
  });
});

describe("pi 어댑터", () => {
  const setup: AgentSetup = {
    sections: [], pathRules: [], allow: [],
    hooks: [
      { by: "m", judge: "memory", event: "session-start", run: ".dna/m.mjs start" },
      { by: "m", judge: "one-project", event: "before-edit", run: ".dna/a.mjs place", needs: ["edits"] },
      { by: "m", judge: "memory", event: "after-edit", run: ".dna/m.mjs mirror", needs: ["edits", "memory"] },
      { by: "m", event: "instructions-loaded", run: ".dna/a.mjs loaded", needs: ["loaded"] },
      { by: "m", judge: "path-rules", event: "stop", run: ".dna/a.mjs paths" },
    ],
  };
  it("훅 표는 pi가 줄 수 있는 사실만 바라는 훅을, 확장이 부르는 때에만 둔다(메모리 옮기기·나중에 실린 글은 없다), 커밋하지 않는다", () => {
    const out = Object.fromEntries(planEdits(pi.edits(setup, { name: "p" }, []), () => null).map((c) => [c.path, c.text]));
    const hooks = JSON.parse(out[PI_HOOKS_FILE]!).hooks as Record<string, { matcher?: string; hooks: { command: string }[] }[]>;
    expect(Object.keys(hooks).sort()).toEqual(["PreToolUse", "SessionStart", "Stop"]);
    expect(hooks.PreToolUse![0]!.matcher).toBe("write|edit");
    expect(JSON.stringify(hooks)).not.toContain("mirror");
    expect(out[".gitignore"]).toContain(PI_HOOKS_FILE);
    expect(planEdits(pi.edits({ ...setup, hooks: [] }, { name: "p" }, []), () => null).map((c) => c.path)).toEqual([".gitignore"]);
  });
});

/** 가짜 디스패처: 받은 이벤트·입력을 적고, 정한 답(Claude 모양 출력)을 낸다 */
const FAKE = `
import { appendFileSync, readFileSync } from "node:fs";
const [, , harness, event, bg] = process.argv;
const input = JSON.parse(readFileSync(0, "utf8"));
appendFileSync(process.env.LOG, JSON.stringify({ harness, event, bg: bg === "async", input, harnessEnv: process.env.${HARNESS_ENV}, projectDir: process.env.CLAUDE_PROJECT_DIR ?? null }) + "\\n");
if (bg) process.exit(0);
const ctx = (t) => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: t } }));
const block = (t) => process.stdout.write(JSON.stringify({ decision: "block", reason: t }));
if (event === "SessionStart") ctx("시작 글 " + input.source);
if (event === "UserPromptSubmit") input.prompt === "막아" ? block("말 막음") : ctx("말 글");
if (event === "PreToolUse") input.tool_input.command === "rm" ? block("도구 막음") : input.tool_input.file_path === "x.ts" ? ctx("앞 글") : null;
if (event === "PostToolUse") ctx("뒤 글");
if (event === "Stop") input.stop_hook_active ? null : block("한 번 더");
`;

describe("pi 확장(가짜 pi와 가짜 디스패처)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dna-pi-"));
  const log = join(dir, "log.jsonl");
  writeFileSync(join(dir, "fake.mjs"), FAKE);
  writeFileSync(join(dir, "ext.mjs"), piExtensionScript().replace(PI_DISPATCHER_SLOT, JSON.stringify(join(dir, "fake.mjs"))).replace(PI_NODE_SLOT, JSON.stringify(process.execPath)));
  writeFileSync(log, "");
  const handlers: Record<string, (e: unknown, ctx: unknown) => unknown> = {};
  const sent: { message: unknown; opts: unknown }[] = [];
  const notified: string[] = [];
  const fakePi = { on: (name: string, fn: (e: unknown, ctx: unknown) => unknown) => { handlers[name] = fn; }, sendMessage: (message: unknown, opts: unknown) => sent.push({ message, opts }) };
  const ctx = { cwd: "/w/repo", sessionManager: { getSessionId: () => "s1", getSessionFile: () => "/w/s1.jsonl" }, ui: { notify: (t: string) => notified.push(t) } };
  const prev = { LOG: process.env.LOG, CLAUDE_PROJECT_DIR: process.env.CLAUDE_PROJECT_DIR };
  process.env.LOG = log;
  process.env.CLAUDE_PROJECT_DIR = "/elsewhere";
  const mod = (await import(pathToFileURL(join(dir, "ext.mjs")).href)) as { default: (p: unknown) => void };
  mod.default(fakePi);
  const calls = () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const settle = () => new Promise((r) => setTimeout(r, 300));

  it("세션 시작: 기다리는 것과 떼어 도는 것을 함께 부르고, 덧붙일 글은 세션에 한 번 싣는다(시스템 글은 건드리지 않는다)", async () => {
    await handlers.session_start!({ reason: "new" }, ctx);
    await settle();
    const c = calls();
    expect(c.map((x) => [x.event, x.bg]).sort()).toEqual([["SessionStart", false], ["SessionStart", true]]);
    expect(c[0]).toMatchObject({ harness: "pi", harnessEnv: "pi", projectDir: null, input: { hook_event_name: "SessionStart", source: "clear", session_id: "s1", transcript_path: "/w/s1.jsonl", cwd: "/w/repo" } });
    expect(sent).toEqual([{ message: { customType: "neuron", content: "시작 글 clear", display: false }, opts: undefined }]);
    expect(Object.keys(handlers)).not.toContain("before_provider_request");
  });
  it("사람이 말한 때: 막으면 모델에 보내지 않고 알리고, 덧붙일 글은 그 실행의 메시지로. 확장이 보낸 말은 건너뛴다", async () => {
    expect(await handlers.input!({ text: "막아", source: "interactive" }, ctx)).toEqual({ action: "handled" });
    expect(notified).toEqual(["neuron: 말 막음"]);
    expect(await handlers.input!({ text: "해 줘", source: "interactive" }, ctx)).toBeUndefined();
    expect(handlers.before_agent_start!({}, ctx)).toEqual({ message: { customType: "neuron", content: "말 글", display: false } });
    expect(handlers.before_agent_start!({}, ctx)).toBeUndefined();
    // 앞 말("해 줘")이 떼어 부른 것(bg)이 비운 뒤에 기록에 쓰면 확장 말의 부름처럼 보인다(2026-11-26 CI public에서 한 번 깨짐): 끝나기를 기다린 뒤 비운다
    await settle();
    writeFileSync(log, "");
    await handlers.input!({ text: "x", source: "extension" }, ctx);
    expect(calls()).toEqual([]);
  });
  it("도구 앞·뒤: 막으면 block, 앞 글과 뒤 글은 도구 결과 끝에 붙인다(고치는 도구는 file_path로)", async () => {
    expect(await handlers.tool_call!({ toolName: "bash", toolCallId: "t0", input: { command: "rm" } }, ctx)).toEqual({ block: true, reason: "도구 막음" });
    expect(await handlers.tool_call!({ toolName: "write", toolCallId: "t1", input: { path: "x.ts", content: "a" } }, ctx)).toBeUndefined();
    const r = await handlers.tool_result!({ toolName: "write", toolCallId: "t1", input: { path: "x.ts", content: "a" }, content: [{ type: "text", text: "ok" }] }, ctx);
    expect(r).toEqual({ content: [{ type: "text", text: "ok" }, { type: "text", text: "앞 글\n\n뒤 글" }] });
  });
  it("끝내기: 막으면 까닭을 더하고 한 번 더 돌게 하고, 그 다음은 stop_hook_active로 부른다", async () => {
    writeFileSync(log, "");
    const first = await handlers.agent_before_settle!({ entries: [] }, ctx);
    expect(first).toEqual({ entries: [{ type: "custom_message", customType: "neuron", content: "한 번 더", display: true }], continue: true });
    expect(await handlers.agent_before_settle!({ entries: [] }, ctx)).toBeUndefined();
    await settle();
    expect(calls().filter((x) => !x.bg).map((x) => x.input.stop_hook_active)).toEqual([false, true]);
  });
  it("디스패처를 못 부르면 막지 않고 그 때의 글로 알린다(조용히 지나가지 않는다)", async () => {
    const broken = join(dir, "broken.mjs");
    writeFileSync(broken, piExtensionScript().replace(PI_DISPATCHER_SLOT, JSON.stringify(join(dir, "없는.mjs"))).replace(PI_NODE_SLOT, JSON.stringify(process.execPath)));
    const h: Record<string, (e: unknown, ctx: unknown) => unknown> = {};
    const out: unknown[] = [];
    ((await import(pathToFileURL(broken).href)) as { default: (p: unknown) => void }).default({ on: (n: string, f: (e: unknown, c: unknown) => unknown) => { h[n] = f; }, sendMessage: (m: unknown) => out.push(m) });
    expect(await h.tool_call!({ toolName: "bash", toolCallId: "t", input: { command: "ls" } }, ctx)).toBeUndefined();
    await h.session_start!({ reason: "startup" }, ctx);
    expect(JSON.stringify(out)).toContain("neuron 훅을 부르지 못했어요(SessionStart");
    process.env.LOG = prev.LOG;
    if (prev.CLAUDE_PROJECT_DIR === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = prev.CLAUDE_PROJECT_DIR;
  });
});
