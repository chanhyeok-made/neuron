/**
 * Codex 훅 디스패처: 맞는 훅만 골라 돌리고 결과를 하나로 합친다
 * @intent rule:neuron.checks-guard@1
 */
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dispatcherScript } from "./agents-md";
import { HOOK_ENDS_ENV, HOOK_ENDS_KEY, hookEndsOf, mergeHookOutputs, pickHooks, splitManaged } from "../domain/hook-dispatch";

describe("Codex 훅 디스패처", () => {
  it("dna 훅은 표로, 사람이 단 훅은 그대로 가른다", () => {
    const { table, rest } = splitManaged({ Stop: [{ hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.dna/a.mjs paths', timeout: 10 }, { type: "command", command: "./mine.sh" }] }], PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: '"$CLAUDE_PROJECT_DIR"/.dna/a.mjs tool', async: true }] }] });
    expect(table).toEqual({ Stop: [{ command: '"$CLAUDE_PROJECT_DIR"/.dna/a.mjs paths', timeout: 10 }], PostToolUse: [{ matcher: "Bash", command: '"$CLAUDE_PROJECT_DIR"/.dna/a.mjs tool', async: true }] });
    expect(rest).toEqual({ Stop: [{ hooks: [{ type: "command", command: "./mine.sh" }] }] });
  });
  it("matcher는 이벤트가 정한 칸(도구 이름·실린 까닭·시작 갈래) 전체에 맞는 정규식이고, 맞댈 칸이 없는 때는 보지 않는다", () => {
    const table = { PostToolUse: [{ matcher: "Edit|Write", command: "e" }, { matcher: "Bash", command: "b" }], Stop: [{ command: "s" }, { matcher: "x", command: "sx" }], InstructionsLoaded: [{ matcher: "path_glob_match|nested_traversal", command: "l" }], SessionStart: [{ matcher: "startup", command: "st" }, { matcher: "*", command: "all" }] };
    expect(pickHooks(table, "PostToolUse", { tool_name: "Write" }).map((h) => h.command)).toEqual(["e"]);
    expect(pickHooks(table, "PostToolUse", { tool_name: "MultiEditX" })).toEqual([]);
    expect(pickHooks(table, "Stop", {}).map((h) => h.command)).toEqual(["s", "sx"]);
    // 2026-11-08: 도구 이름에만 맞대어 InstructionsLoaded 훅이 한 번도 돌지 않았다
    expect(pickHooks(table, "InstructionsLoaded", { load_reason: "path_glob_match", file_path: "/r/.claude/rules/a.md" }).map((h) => h.command)).toEqual(["l"]);
    expect(pickHooks(table, "InstructionsLoaded", { load_reason: "session_start" })).toEqual([]);
    expect(pickHooks(table, "SessionStart", { source: "resume" }).map((h) => h.command)).toEqual(["all"]);
  });
  it("막음은 모아 막고, 아니면 덧붙일 글을 모으고, 맨 글은 세션 시작에만 싣는다", () => {
    const ok = (out: string) => ({ code: 0, out, err: "" });
    expect(JSON.parse(mergeHookOutputs("Stop", [ok(JSON.stringify({ decision: "block", reason: "가" })), { code: 2, out: "", err: "나" }, ok("맨 글")])!)).toEqual({ decision: "block", reason: "가\n\n나" });
    // 띄우지 못한 훅(127)은 조용히 지나가지 않고 알린다(막지는 않는다)
    expect(JSON.parse(mergeHookOutputs("PreToolUse", [{ code: 127, out: "", err: "sh: 1: /r/.dna/agent.mjs: not found\n" }])!).hookSpecificOutput.additionalContext).toContain("neuron 훅을 띄우지 못했어요(끝 코드 127: sh: 1: /r/.dna/agent.mjs: not found)");
    expect(JSON.parse(mergeHookOutputs("SessionStart", [ok("메모리"), ok(JSON.stringify({ hookSpecificOutput: { additionalContext: "안내" } }))])!)).toEqual({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: "메모리\n\n안내" } });
    expect(mergeHookOutputs("Stop", [ok("맨 글"), { code: 1, out: "", err: "실패" }])).toBeNull();
    // 저장소 여럿이 붙은 세션: 자리마다 같은 문단(작업 기록 안내, 같은 프로젝트의 메모리)은 한 번만, 자리마다 다른 문단은 그대로(차례도 그대로)
    const placeA = "사본 2개, 3분 전\n\n작업 기록 안내\n\n## 메모리(p)\n\n- 사실 하나\n- 사실 둘";
    const placeB = "사본 5개, 9분 전\n\n작업 기록 안내\n\n## 메모리(p)\n\n- 사실 하나\n- 사실 둘";
    expect(JSON.parse(mergeHookOutputs("SessionStart", [ok(placeA), ok(placeB)])!).hookSpecificOutput.additionalContext).toBe("사본 2개, 3분 전\n\n작업 기록 안내\n\n## 메모리(p)\n\n- 사실 하나\n- 사실 둘\n\n사본 5개, 9분 전");
    const other = "## 메모리(q)\n\n- 다른 사실";
    expect(JSON.parse(mergeHookOutputs("SessionStart", [ok(placeA), ok(other)])!).hookSpecificOutput.additionalContext).toContain("## 메모리(q)\n\n- 다른 사실");
  });
  it("스크립트가 실제로 표를 돌린다: 입력을 넘기고, 막음을 합치고, 비동기 훅은 기다리지 않는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-dispatch-"));
    const file = join(dir, "hook.mjs");
    writeFileSync(file, dispatcherScript({ Stop: [{ command: `node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify({decision:"block",reason:"got "+JSON.parse(s).x})))'` }, { command: "sleep 5", async: true }] }));
    chmodSync(file, 0o755);
    const t0 = Date.now();
    const r = spawnSync(file, ["Stop"], { input: JSON.stringify({ x: 7 }), encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ decision: "block", reason: "got 7" });
    expect(Date.now() - t0).toBeLessThan(4000);
    expect(spawnSync(file, ["SessionEnd"], { input: "{}", encoding: "utf8" }).stdout).toBe("");
    // 자리 입구가 부르면(HOOK_ENDS_ENV) 합친 글 대신 안의 훅마다의 끝을 돌려주고, 그 표시는 안의 훅에 넘기지 않는다
    writeFileSync(file, dispatcherScript({ SessionStart: [{ command: `echo "[$${HOOK_ENDS_ENV}]"` }, { command: "exit 3 # .dna/boom.sh start" }] }));
    const ends = spawnSync(file, ["SessionStart"], { input: "{}", encoding: "utf8", env: { ...process.env, [HOOK_ENDS_ENV]: "1" } });
    expect(ends.status, ends.stderr).toBe(0);
    expect(Object.keys(JSON.parse(ends.stdout))).toEqual([HOOK_ENDS_KEY]);
    expect(hookEndsOf(ends.stdout)).toEqual([{ code: 0, out: "[]\n", err: "", hook: "other" }, { code: 3, out: "", err: "", hook: "boom.start" }]);
    expect(hookEndsOf(spawnSync(file, ["SessionStart"], { input: "{}", encoding: "utf8" }).stdout), "Codex가 바로 부르면 합친 글").toBeNull();
  });
  it("호출 관측이 켜지면 직접 자식마다 begin·영수증·end를 창구에 내고, 정책 출력은 꺼졌을 때와 같다. 꺼지면 물려받은 context를 자식에 넘기지 않는다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-observe-"));
    const seen = join(dir, "seen");
    // 가짜 공급자: 받은 context의 callId로 예약 줄 하나를 내고, 정책 까닭으로 막는다(끝 코드 2)
    writeFileSync(join(dir, "provider.mjs"), `import { writeFileSync } from "node:fs";
const c = process.env.CALL_OBSERVATION_CONTEXT;
writeFileSync(process.argv[2], (c ?? "-") + " " + (process.env.CALL_OBSERVATION_ALLOWANCE ?? "-"));
if (c) process.stderr.write("call-observation:" + JSON.stringify({ schema: "call.provider.v1", parentCallId: JSON.parse(c).callId, providerInvocationId: "22222222-2222-4222-8222-222222222222", phase: "begin", at: "2026-11-29T05:00:00.000Z", mode: "stop", session: { kind: "missing" }, file: { basis: "disk-at-entry", read: "error", reason: "io" } }) + "\\n");
process.stderr.write("정책 까닭\\n");
process.exit(2);
`);
    const file = join(dir, "hook.mjs");
    writeFileSync(file, dispatcherScript({ Stop: [{ command: `node ${JSON.stringify(join(dir, "provider.mjs"))} ${JSON.stringify(seen)} # .dna/obs.mjs stop`, timeout: 10 }] }));
    chmodSync(file, 0o755);
    const events: { auth: string | undefined; path: string | undefined; body: Record<string, unknown> }[] = [];
    const server = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)).on("end", () => { events.push({ auth: req.headers.authorization, path: req.url, body: JSON.parse(b) }); res.writeHead(201).end("{}"); }); });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const run = (env: Record<string, string>) => new Promise<{ code: number | null; out: string }>((ok) => {
      const p = spawn(file, ["Stop"], { env: { ...process.env, ...env } });
      let out = "";
      p.stdout.on("data", (d) => (out += d)).setEncoding("utf8");
      p.on("close", (code) => ok({ code, out }));
      p.stdin.end(JSON.stringify({ session_id: "s" }));
    });
    const config = JSON.stringify({ projectId: "p", hookObservation: { version: 1, endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/obs`, tokenEnv: "OBS_TOKEN", requestTimeoutMs: 2000, totalWaitBudgetMs: 4000 } });
    try {
      const inherited = { CALL_OBSERVATION_CONTEXT: "x", CALL_OBSERVATION_ALLOWANCE: "y" };
      const off = await run({ NEURON_SESSION_CONFIG: JSON.stringify({ projectId: "p" }), ...inherited });
      expect(readFileSync(seen, "utf8")).toBe("- -");
      const bad = await run({ NEURON_SESSION_CONFIG: config, OBS_TOKEN: "t", ...inherited });
      expect(readFileSync(seen, "utf8"), "틀린 context는 켜지 않고 넘기지 않는다").toBe("- -");
      expect(events).toEqual([]);
      const on = await run({ NEURON_SESSION_CONFIG: config, OBS_TOKEN: "t" });
      expect(on).toEqual(off);
      expect(bad).toEqual(off);
      expect(JSON.parse(off.out)).toEqual({ decision: "block", reason: "정책 까닭" });
      const [context, allowance] = readFileSync(seen, "utf8").split(" ").map((v) => JSON.parse(v));
      expect(allowance).toEqual({ version: 1, ms: 2000 });
      expect(events.map((e) => [e.path, e.auth, e.body.phase, e.body.callId === context.callId])).toEqual([
        ["/obs/events", "Bearer t", "caller.begin", true],
        ["/obs/events", "Bearer t", "provider.receipt", true],
        ["/obs/events", "Bearer t", "caller.end", true],
      ]);
      expect(events[0]!.body).toMatchObject({ hookId: "obs.stop", event: "Stop", session: { kind: "string", bytes: 1, sha256: "043a718774c572bd8a25adbeb1bfcd5c0256ae11cecf9f9c3f925d0e52beaf89" } });
      expect(events[1]!.body.receipt).toMatchObject({ parentCallId: context.callId, phase: "begin" });
      expect(events[2]!.body).toMatchObject({ status: 2, signal: null, errorCode: null, policyOutputParse: "absent" });
    } finally { server.close(); }
  });
});
