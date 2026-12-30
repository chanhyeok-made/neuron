/** @intent principle:code.checked-at-boundary@1 principle:code.api-compat@3 principle:meta.fix-at-source@5 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { assembly } from "./assembly";
import { sessionConfigOf } from "./contracts/session-config";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const hash = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
function fixture() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-execution-"))); dirs.push(home);
  const root = join(home, "repo"); mkdirSync(root);
  mkdirSync(join(home, "source/docs"), { recursive: true });
  for (const id of ["00000000-0000-4000-8000-00000000a001", "00000000-0000-4000-8000-00000000a003", "00000000-0000-4000-8000-00000000a005"]) writeFileSync(join(home, "source/docs", id + ".json"), JSON.stringify({ id, title: "원칙", body: "시험 원칙", revision: 1 }));
  const declaration = join(home, "declared.json");
  writeFileSync(declaration, JSON.stringify({ project: { name: "demo" }, intent: { source: { kind: "file", origin: join(home, "source") }, dir: "intents", docs: [], guards: false } }));
  const codex = join(home, "codex.mjs"); cpSync(fileURLToPath(new URL("./__fixtures__/codex-trust.mjs", import.meta.url)), codex); chmodSync(codex, 0o755);
  const supplier = (id: string) => {
    const file = join(home, id + ".mjs");
    writeFileSync(file, `import {readFileSync,appendFileSync} from 'node:fs'; const x=JSON.parse(readFileSync(0,'utf8')); if(x.hook_event_name==='PreToolUse' && readFileSync('actual.txt','utf8')==='invalid'){console.error('actual project invalid');process.exit(2)} appendFileSync(${JSON.stringify(join(home, "calls"))},JSON.stringify({id:${JSON.stringify(id)},event:x.hook_event_name,cwd:process.cwd(),root:process.env.CLAUDE_PROJECT_DIR,content:readFileSync('actual.txt','utf8')})+'\\n');`);
    const executable = realpathSync(process.execPath);
    return { version: 2, suppliers: [{ id, executable, args: [file], files: [file, executable].map((path) => ({ path, sha256: hash(path) })), hooks: [{ event: "before-tool", tools: ".*", timeoutSec: 5 }, { event: "after-tool", tools: ".*", timeoutSec: 5 }, { event: "session-start", sources: ["compact"], timeoutSec: 5 }] }] };
  };
  const envFor = (id: string) => ({ PATH: process.env.PATH, HOME: home, NEURON_HOME: join(home, id + "-home"), CODEX_HOME: join(home, id + "-codex"), NEURON_CODEX_BIN: codex, NEURON_HARNESS: "codex", EXAMPLE_ORG_PLAIN: "1", NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", harness: "codex", place: root, hookExecution: { version: 1, directory: join(home, id + "-bundle") }, hookSuppliers: supplier(id) }) });
  const run = (env: ReturnType<typeof envFor>, args: string[]) => spawnSync(process.execPath, [BIN, ...args, "--root", root, "--declared", declaration], { cwd: root, env, encoding: "utf8", timeout: 40_000 });
  return { home, root, declaration, envFor, run };
}

it("같은 worktree의 B 준비 뒤에도 A 코드·공급자로 실제 프로젝트를 검사하고 SessionStart는 묶음을 바꾸지 않는다", () => {
  const f = fixture(), a = f.envFor("a"), b = f.envFor("b");
  // B는 기존 방식으로 같은 worktree의 생성 파일을 교체한다.
  const bc = JSON.parse(b.NEURON_SESSION_CONFIG); delete bc.hookExecution; b.NEURON_SESSION_CONFIG = JSON.stringify(bc);
  const pa = f.run(a, ["prepare"]); expect(pa.status, pa.stderr + pa.stdout).toBe(0);
  const ab = join(f.home, "a-bundle"), before = readFileSync(join(ab, "manifest.json"), "utf8");
  const pb = f.run(b, ["prepare"]); expect(pb.status, pb.stderr + pb.stdout).toBe(0);
  expect(readFileSync(join(f.root, ".neuron/hook-suppliers.mjs"), "utf8")).toContain('"id":"b"');
  // B가 현재 생성물·선언까지 바꿔도 A 설치는 그것을 실행하거나 섞지 않는다.
  mkdirSync(join(f.root, ".neuron"), { recursive: true }); writeFileSync(join(f.root, ".neuron/agent.mjs"), "throw new Error('B ENTRY')");
  writeFileSync(f.declaration, "broken B declaration");
  const installed = f.run(a, ["install-hooks", "--json"]);
  expect(installed.status, installed.stderr + installed.stdout).toBe(0);
  const receipt = JSON.parse(installed.stdout.trim().split("\n").at(-1)!);
  expect(receipt.hookExecution).toEqual({ version: 1, directory: ab, fingerprint: JSON.parse(before).fingerprint });
  expect(receipt.sealed.map((x: { path: string }) => x.path)).toContain(join(ab, "manifest.json"));
  expect(receipt.sealed.map((x: { path: string }) => x.path)).toContain(join(ab, ".neuron/hook.mjs"));
  const call = (event: string) => spawnSync(process.execPath, [join(ab, "dispatch.mjs"), "codex", event], { cwd: f.root, env: a, input: JSON.stringify({ hook_event_name: event, tool_name: "mcp__test__write", tool_input: {}, source: "compact", cwd: f.root, session_id: "a-session" }), encoding: "utf8", timeout: 40_000 });
  writeFileSync(join(f.root, "actual.txt"), "after B");
  for (const e of ["PreToolUse", "PostToolUse", "SessionStart"]) { const r = call(e); expect(r.status, r.stderr + r.stdout).toBe(0); expect(r.stderr + r.stdout).not.toContain("세우지 못했어요"); }
  const calls = readFileSync(join(f.home, "calls"), "utf8").trim().split("\n").map((s) => JSON.parse(s));
  expect(calls).toEqual(["PreToolUse", "PostToolUse", "SessionStart"].map((event) => ({ id: "a", event, cwd: f.root, root: f.root, content: "after B" })));
  expect(readFileSync(join(ab, "manifest.json"), "utf8")).toBe(before);
  // SessionStart 뒤에도 생성 파일 전체의 지문이 같다.
  for (const file of JSON.parse(before).files) expect(hash(join(ab, file.path))).toBe(file.sha256);
  expect(readFileSync(join(f.root, ".neuron/agent.mjs"), "utf8")).toBe("throw new Error('B ENTRY')");
}, 120_000);

it("옛 입력을 유지하고 동시 준비·모르는 판·없는 묶음·재사용·변조·링크·입력 변경은 거절한다", async () => {
  expect(sessionConfigOf('{"project":"demo"}').kind).toBe("ok");
  expect(sessionConfigOf('{"project":"demo","harness":"codex","place":"/p","hookExecution":{"version":2,"directory":"/a"}}').kind).toBe("bad");
  const f = fixture(), a = f.envFor("a"), ab = join(f.home, "a-bundle");
  expect(f.run(a, ["install-hooks", "--json"]).status).not.toBe(0);
  const prepare = () => new Promise<number | null>((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, "prepare", "--root", f.root, "--declared", f.declaration], { cwd: f.root, env: a, stdio: "ignore" });
    child.on("error", reject); child.on("close", resolve);
  });
  expect((await Promise.all([prepare(), prepare()])).sort()).toEqual([0, 1]);
  expect(f.run(a, ["prepare"]).status).not.toBe(0);
  const changed = { ...a, NEURON_SESSION_CONFIG: JSON.stringify({ ...JSON.parse(a.NEURON_SESSION_CONFIG), agentId: "different" }) };
  expect(f.run(changed, ["install-hooks", "--json"]).status).not.toBe(0);
  for (const override of [{ harness: "pi" }, { place: f.home }, { hookExecution: { version: 2, directory: ab } }]) {
    expect(f.run({ ...a, NEURON_SESSION_CONFIG: JSON.stringify({ ...JSON.parse(a.NEURON_SESSION_CONFIG), ...override }) }, ["install-hooks", "--json"]).status).not.toBe(0);
  }
  const supplier = join(f.home, "a.mjs"), supplierText = readFileSync(supplier, "utf8");
  writeFileSync(supplier, supplierText + "\n// changed after prepare");
  expect(f.run(a, ["install-hooks", "--json"]).status).not.toBe(0);
  writeFileSync(supplier, supplierText);
  const manifest = join(ab, "manifest.json"), manifestText = readFileSync(manifest, "utf8");
  for (const broken of ["{", "{}", manifestText.replace('"version": 1', '"version": 2')]) {
    writeFileSync(manifest, broken); expect(f.run(a, ["install-hooks", "--json"]).status).not.toBe(0);
  }
  writeFileSync(manifest, manifestText);
  const dispatcher = join(ab, ".neuron/hook.mjs"), dispatcherText = readFileSync(dispatcher, "utf8");
  rmSync(dispatcher); expect(f.run(a, ["install-hooks", "--json"]).status).not.toBe(0);
  writeFileSync(dispatcher, dispatcherText, { mode: 0o700 });
  const moved = ab + "-moved"; renameSync(ab, moved); symlinkSync(moved, ab);
  expect(f.run(a, ["install-hooks", "--json"]).status).not.toBe(0);
  unlinkSync(ab); renameSync(moved, ab);
  const entry = join(ab, ".neuron/agent.mjs"), saved = readFileSync(entry, "utf8");
  writeFileSync(entry, saved + "\n// tampered"); expect(f.run(a, ["install-hooks", "--json"]).status).not.toBe(0);
  rmSync(entry); const outside = join(f.home, "copied.mjs"); writeFileSync(outside, saved); symlinkSync(outside, entry);
  expect(f.run(a, ["install-hooks", "--json"]).status).not.toBe(0);
  expect(existsSync(join(f.home, "a-codex/hooks.json"))).toBe(false);
}, 120_000);

it("별도 묶음 A와 B 모두 실제 프로젝트 오류를 계속 막는다", () => {
  const f = fixture(), a = f.envFor("a"), b = f.envFor("b");
  writeFileSync(join(f.root, "actual.txt"), "invalid");
  for (const [id, env] of [["a", a], ["b", b]] as const) {
    const prepared = f.run(env, ["prepare"]); expect(prepared.status, prepared.stderr + prepared.stdout).toBe(0);
    const installed = f.run(env, ["install-hooks", "--json"]); expect(installed.status, installed.stderr + installed.stdout).toBe(0);
    expect(JSON.parse(installed.stdout.trim().split("\n").at(-1)!).hookExecution.directory).toBe(join(f.home, id + "-bundle"));
  }
  for (const [id, env] of [["a", a], ["b", b]] as const) {
    const denied = spawnSync(process.execPath, [join(f.home, id + "-bundle/dispatch.mjs"), "codex", "PreToolUse"], { cwd: f.root, env, input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "exec_command", tool_input: {}, cwd: f.root }), encoding: "utf8" });
    expect(denied.status, denied.stdout + denied.stderr).toBe(0);
    expect(JSON.parse(denied.stdout)).toMatchObject({ decision: "block", reason: "actual project invalid", hookSpecificOutput: { permissionDecision: "deny" } });
  }
}, 120_000);

it("판 2는 공유 목록을 보거나 쓰지 않고 A의 입력·상태로 requires, 훅, SessionStart와 memory-copy를 실행한다", async () => {
  const f = fixture(), a = f.envFor("a"), b = f.envFor("b");
  const memory = "00000000-0000-4000-8000-00000000a007";
  writeFileSync(join(f.home, "source/docs", memory + ".json"), JSON.stringify({ id: memory, title: "메모리", body: "", revision: 1 }));
  const declaration = JSON.parse(readFileSync(f.declaration, "utf8")); declaration.session = { memory: { doc: memory } };
  writeFileSync(f.declaration, JSON.stringify(declaration));
  const foreign = join(f.home, "foreign"); mkdirSync(foreign);
  const shared = join(f.home, "shared"); mkdirSync(shared); mkdirSync(join(shared, "keys"));
  writeFileSync(join(shared, "keys/untouched"), "key sentinel");
  const registry = join(shared, "places.json"); writeFileSync(registry, "not JSON: must not read or replace");
  for (const [id, env] of [["a", a], ["b", b]] as const) {
    const c = JSON.parse(env.NEURON_SESSION_CONFIG);
    c.hookExecution = { version: 2, directory: join(f.home, id + "-bundle"), stateDirectory: join(f.home, id + "-state"), places: id === "a" ? [{ root: foreign, project: "other", id: "other-id", space: "other-space" }] : [] };
    env.NEURON_SESSION_CONFIG = JSON.stringify(c); env.NEURON_HOME = shared;
    const prepared = f.run(env, ["prepare"]); expect(prepared.status, prepared.stdout + prepared.stderr).toBe(0);
  }
  const ab = join(f.home, "a-bundle"), state = join(f.home, "a-state");
  expect(JSON.parse(readFileSync(join(ab, "places.json"), "utf8"))).toEqual([{ root: f.root, project: "demo" }, { root: foreign, project: "other", id: "other-id", space: "other-space" }]);
  const before = readFileSync(join(ab, "manifest.json"), "utf8");
  // B의 목록 파일과 실제 외부 자리 유무도 A의 캡처 목록을 바꾸지 않는다.
  writeFileSync(join(f.home, "b-bundle/places.json"), "broken B places");
  rmSync(foreign, { recursive: true });
  writeFileSync(f.declaration, "broken B declaration");
  const installed = f.run(a, ["install-hooks", "--json"]); expect(installed.status, installed.stdout + installed.stderr).toBe(0);
  const receipt = JSON.parse(installed.stdout.trim().split("\n").at(-1)!);
  expect(receipt.hookExecution).toEqual({ version: 2, directory: ab, stateDirectory: state, fingerprint: JSON.parse(before).fingerprint });
  expect(receipt.sealed.map((x: { path: string }) => x.path)).not.toContain(registry);
  expect(receipt.sealed.map((x: { path: string }) => x.path)).not.toContain(state);
  const requires = f.run(a, ["requires", "--tools"]); expect(requires.status, requires.stdout + requires.stderr).toBe(0);
  // 하네스가 B의 설정·tmp를 주어도 A의 결선에서 부르면 A를 유지한다.
  writeFileSync(join(f.root, "actual.txt"), "A actual data");
  const polluted = { ...a, NEURON_SESSION_CONFIG: b.NEURON_SESSION_CONFIG, TMPDIR: join(f.home, "b-state/tmp") };
  for (const event of ["PreToolUse", "PostToolUse", "SessionStart"]) {
    const r = spawnSync(process.execPath, [join(ab, "dispatch.mjs"), "codex", event], { cwd: f.root, env: polluted, input: JSON.stringify({ hook_event_name: event, tool_name: "mcp__test__write", tool_input: {}, source: "compact", cwd: f.root, session_id: "fixed-a" }), encoding: "utf8", timeout: 40_000 });
    expect(r.status, r.stdout + r.stderr).toBe(0); expect(r.stdout + r.stderr).not.toContain("세우지 못했어요");
  }
  const foreignWrite = spawnSync(process.execPath, [join(ab, "dispatch.mjs"), "codex", "PreToolUse"], { cwd: f.root, env: polluted, input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Add File: " + join(foreign, "a.txt") + "\n+x\n*** End Patch" }, cwd: f.root, session_id: "fixed-a" }), encoding: "utf8" });
  expect(foreignWrite.status, foreignWrite.stderr).toBe(0);
  expect(JSON.parse(foreignWrite.stdout || "{}"), foreignWrite.stderr).toMatchObject({ decision: "block" });
  const copy = spawnSync(process.execPath, [join(ab, ".neuron/session/session.mjs"), "memory-copy"], { cwd: f.root, env: polluted, encoding: "utf8", timeout: 10_000 });
  expect(copy.status, copy.stdout + copy.stderr).toBe(0);
  expect(readdirSync(join(state, "source"), { recursive: true }).some((p) => String(p).includes(memory))).toBe(true);
  expect(readdirSync(join(state, "tmp"), { recursive: true }).length).toBeGreaterThan(0);
  expect(readdirSync(join(f.home, "b-state/tmp"), { recursive: true })).toEqual([]);
  expect(readFileSync(registry, "utf8")).toBe("not JSON: must not read or replace");
  expect(readdirSync(shared).sort()).toEqual(["keys", "places.json"]);
  expect(readFileSync(join(shared, "keys/untouched"), "utf8")).toBe("key sentinel");
  expect(readFileSync(join(ab, "manifest.json"), "utf8")).toBe(before);
  for (const file of JSON.parse(before).files) expect(hash(join(ab, file.path))).toBe(file.sha256);
  const calls = readFileSync(join(f.home, "calls"), "utf8").trim().split("\n").map((s) => JSON.parse(s));
  expect(calls.map((x) => [x.id, x.event])).toEqual([["a", "PreToolUse"], ["a", "PostToolUse"], ["a", "SessionStart"], ["a", "PreToolUse"]]);
  // 상태 내용은 바뀔 수 있지만 위치 교체·places 바꾸기는 실패한다.
  // 실제 전화 어댑터가 로컬 시험 서버만 읽게 하고, CLI와 Stop의 상태 쓰기를 함께 확인한다.
  const fakePhone = spawn(process.execPath, ["--input-type=module", "-e", `import {createServer} from 'node:http';createServer((q,r)=>{r.setHeader('content-type','application/json');r.end(JSON.stringify(q.url.endsWith('/contacts')?{owner:{number:'human'}}:{messages:[{seq:1,from:'human',body:'이번 한 번만',at:'2026-01-01T00:00:00Z'}],labels:{human:'시험 사람'}}))}).listen(0,'127.0.0.1',function(){console.log(this.address().port)})`], { stdio: ["ignore", "pipe", "pipe"] });
  try {
    const port = await new Promise<string>((resolve, reject) => { fakePhone.stdout.once("data", (s) => resolve(s.toString().trim())); fakePhone.once("error", reject); });
    const phone = assembly().phone.env, conv = "00000000000000000001";
    const phoneEnv = { [phone.url]: "http://127.0.0.1:" + port, [phone.number]: "fixture", [phone.key]: "fake", [phone.phone]: "fake-phone", [phone.conv]: conv };
    const settled = f.run({ ...a, ...phoneEnv }, ["said", conv + "#1", "--not-rule", "--why", "시험 한 번"]);
    expect(settled.status, settled.stdout + settled.stderr).toBe(0);
    expect(JSON.parse(readFileSync(join(state, "said", conv + ".json"), "utf8"))).toEqual({ settled: [1], nudged: [] });
    const stop = spawnSync(process.execPath, [join(ab, "dispatch.mjs"), "codex", "Stop"], { cwd: f.root, env: { ...polluted, ...phoneEnv }, input: JSON.stringify({ hook_event_name: "Stop", cwd: f.root, session_id: "fixed-a" }), encoding: "utf8", timeout: 10_000 });
    expect(stop.status, stop.stdout + stop.stderr).toBe(0);
    expect(existsSync(join(state, "said/since"))).toBe(false);
    expect(readdirSync(join(f.home, "b-state/said"))).toEqual([]);
    expect(readdirSync(shared).sort()).toEqual(["keys", "places.json"]);
  } finally { fakePhone.kill(); await new Promise<void>((r) => fakePhone.once("close", () => r())); }
  const changed = { ...a, NEURON_SESSION_CONFIG: JSON.stringify({ ...JSON.parse(a.NEURON_SESSION_CONFIG), hookExecution: { ...JSON.parse(a.NEURON_SESSION_CONFIG).hookExecution, places: [] } }) };
  expect(f.run(changed, ["requires", "--tools"]).status).not.toBe(0);
  renameSync(state, state + "-old"); symlinkSync(join(f.home, "b-state"), state);
  const missing = spawnSync(process.execPath, [join(ab, "dispatch.mjs"), "codex", "PreToolUse"], { env: a, encoding: "utf8" });
  expect(missing.status).not.toBe(0);
}, 120_000);

it("판 2의 새 A/B는 준비 전·후 미처리 후보를 첫 Stop부터 알리고 원천 판정과 자기 처리를 반영한다", async () => {
  const f = fixture(), a = f.envFor("a"), b = f.envFor("b"), conv = "00000000000000000001";
  const shared = join(f.home, "shared"); mkdirSync(join(shared, "said"), { recursive: true });
  // 다른 시도의 판정·기기 도입 시각은 이 시도의 후보 범위를 줄이지 않는다.
  writeFileSync(join(shared, "said/since"), "2099-01-01T00:00:00Z");
  writeFileSync(join(shared, "said", conv + ".json"), JSON.stringify({ settled: [1, 4], nudged: [1, 4] }));
  for (const [id, env] of [["a", a], ["b", b]] as const) {
    env.NEURON_HOME = shared;
    // 끝 훅은 전화망을 부르지 않고 자리가 준 사람 말 파일(세션 설정 said)만 읽는다. 아래 CLI(said 명령)는 시험 전화 서버를 읽는다
    env.NEURON_SESSION_CONFIG = JSON.stringify({ ...JSON.parse(env.NEURON_SESSION_CONFIG), hookExecution: { version: 2, directory: join(f.home, id + "-bundle"), stateDirectory: join(f.home, id + "-state"), places: [] }, said: { version: 1, file: join(f.home, "said.jsonl"), owner: "human" } });
    const r = f.run(env, ["prepare"]); expect(r.status, r.stderr + r.stdout).toBe(0);
  }
  const messages = [
    { seq: 1, from: "human", body: "항상 준비 이전 후보도 검토해야 해", at: "2020-01-01T00:00:00Z" },
    { seq: 2, from: "human", body: "규칙: 이미 원천에 반영한 글", at: "2020-01-02T00:00:00Z" },
    { seq: 3, from: "agent", body: "반영", at: "2020-01-03T00:00:00Z", refs: ["said:" + conv + "#2"] },
    { seq: 4, from: "human", body: "앞으로 새 후보도 검사해야 해", at: new Date().toISOString() },
  ];
  const response = join(f.home, "phone.json"); writeFileSync(response, JSON.stringify({ messages, labels: { human: "시험 사람" } }));
  writeFileSync(join(f.home, "said.jsonl"), messages.map((m) => JSON.stringify({ conv, kind: "say", ...m }) + "\n").join(""));
  const server = spawn(process.execPath, ["--input-type=module", "-e", `import {createServer} from 'node:http';import {readFileSync} from 'node:fs';createServer((q,r)=>{r.setHeader('content-type','application/json');r.end(q.url.endsWith('/contacts')?JSON.stringify({owner:{number:'human'}}):readFileSync(${JSON.stringify(response)}))}).listen(0,'127.0.0.1',function(){console.log(this.address().port)})`], { stdio: ["ignore", "pipe", "pipe"] });
  try {
    const port = await new Promise<string>((resolve, reject) => { server.stdout.once("data", (s) => resolve(s.toString().trim())); server.once("error", reject); });
    const phone = assembly().phone.env;
    const phoneEnv = { [phone.url]: "http://127.0.0.1:" + port, [phone.number]: "fixture", [phone.key]: "fake", [phone.phone]: "fake-phone", [phone.conv]: conv };
    for (const [id, env] of [["a", a], ["b", b]] as const) {
      const state = join(f.home, id + "-state/said"), bundle = join(f.home, id + "-bundle");
      expect(readdirSync(state)).toEqual([]);
      const stop = () => spawnSync(process.execPath, [join(bundle, "dispatch.mjs"), "codex", "Stop"], { cwd: f.root, env: { ...env, ...phoneEnv }, input: JSON.stringify({ hook_event_name: "Stop", cwd: f.root, session_id: "same-session" }), encoding: "utf8", timeout: 10_000 });
      const first = stop(); expect(first.status, first.stdout + first.stderr).toBe(0);
      expect(JSON.parse(first.stdout)).toMatchObject({ decision: "block", reason: expect.stringContaining("차례 1·4") });
      expect(JSON.parse(readFileSync(join(state, conv + ".json"), "utf8"))).toEqual({ settled: [], nudged: [1, 4] });
      expect(existsSync(join(state, "since"))).toBe(false);
      // 알림은 판정이 아니다: CLI는 여전히 두 미처리 후보를 보여 준다.
      const open = f.run({ ...env, ...phoneEnv }, ["said"]);
      expect(open.status, open.stderr).toBe(0);
      expect(open.stdout).toContain(conv + "#1"); expect(open.stdout).toContain(conv + "#4"); expect(open.stdout).not.toContain(conv + "#2");
      for (const seq of [1, 4]) {
        const settled = f.run({ ...env, ...phoneEnv }, ["said", conv + "#" + seq, "--not-rule", "--why", "시험 후보"]);
        expect(settled.status, settled.stderr + settled.stdout).toBe(0);
      }
      const after = f.run({ ...env, ...phoneEnv }, ["said"]);
      expect(after.status, after.stderr).toBe(0); expect(after.stdout).toContain("사람 글 후보가 없어요");
      const next = stop(); expect(next.status, next.stderr).toBe(0); expect(next.stdout).not.toContain('"decision":"block"');
      if (id === "a") expect(readdirSync(join(f.home, "b-state/said"))).toEqual([]);
    }
    expect(readFileSync(join(shared, "said/since"), "utf8")).toBe("2099-01-01T00:00:00Z");
  } finally { server.kill(); await new Promise<void>((r) => server.once("close", () => r())); }
}, 120_000);

it("판 2는 경로 겹침·자리 충돌·잘못된 키 입력을 거절하고 실패한 상태를 재사용하지 않는다", () => {
  const f = fixture(), a = f.envFor("invalid");
  const c = JSON.parse(a.NEURON_SESSION_CONFIG);
  const places = [join(f.home, "foreign-one"), join(f.home, "foreign-two")];
  for (const p of places) mkdirSync(p);
  const trials = [
    { stateDirectory: f.root },
    { stateDirectory: join(f.root, "state") },
    { stateDirectory: join(f.home, "trial-2") },
    { stateDirectory: f.home },
    { places: [{ root: f.root, project: "different" }] },
    { places: [{ root: places[0], project: "one" }, { root: places[0], project: "one" }] },
    { places: [{ root: places[0], project: "one", id: "same" }, { root: places[1], project: "two", id: "same" }] },
    { places: [{ root: places[0], project: "one", space: "same" }, { root: places[1], project: "two", space: "same" }] },
  ];
  for (const [i, change] of trials.entries()) {
    const e = { version: 2, directory: join(f.home, "trial-" + i), stateDirectory: join(f.home, "state-" + i), places: [], ...change };
    const r = f.run({ ...a, NEURON_SESSION_CONFIG: JSON.stringify({ ...c, hookExecution: e }) }, ["prepare"]);
    expect(r.status, r.stderr + r.stdout).not.toBe(0);
    expect(existsSync(join(e.directory, "manifest.json"))).toBe(false);
  }
  const e = { version: 2, directory: join(f.home, "good"), stateDirectory: join(f.home, "fresh"), places: [] };
  const badKey = { ...a, NEURON_SESSION_CONFIG: JSON.stringify({ ...c, hookExecution: e, keys: { source: "MISSING_KEY" } }) };
  expect(f.run(badKey, ["prepare"]).status).not.toBe(0);
  // 키 실패 뒤 같은 상태 디렉터리를 새 시도처럼 되살리지 않는다.
  const corrected = { ...a, NEURON_SESSION_CONFIG: JSON.stringify({ ...c, hookExecution: e }) };
  expect(f.run(corrected, ["prepare"]).status).not.toBe(0);
  expect(existsSync(join(e.directory, "manifest.json"))).toBe(false);
}, 120_000);
