/**
 * 세션 잇기: 선언 검사, 지시 글, 그리고 만든 스크립트를 실제로 돌려 본다(가짜 원천 서버, 의존성 없이 node 하나로)
 * @intent rule:dna.checks-guard@1
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HOOK_DEADLINE_ENV } from "../domain/hook-io";
import type { DnaConfig } from "../domain/config";
import { LAUNCHER_FILE } from "../domain/pin";
import { MEMORY_MAX, oldMemoryPaths, REMEMBER_COMMAND, SESSION_FILE, sessionModule } from "./session";
import { DNA_INBOX } from "../../contracts/org";
import { DNA_PACKAGE } from "../../contracts/dna-package";
import { PLACE_MARKER } from "../../contracts/place";
import { assembly } from "../../assembly";
import { keyNameOf, sourceKindOf, sourceOriginEnv, sourceWireOf } from "../../__fixtures__/example-assembly";

const DOC = "52f2af86-a319-4ae4-8dd3-f709747afad2";
const PROBE = "0b9f2c1e-6a77-4d1c-9c55-1f0f3c2a9e10";
const INBOX_RO = "6c1d0a52-3b8e-4f1a-9d2c-7e5f4a3b2c10", INBOX_RW = "6c1d0a52-3b8e-4f1a-9d2c-7e5f4a3b2c11";
const source = { origin: "http://127.0.0.1:1", originEnv: "SESSION_TEST_ORIGIN", docPath: "/agent/docs/{id}", header: "x-key", keyEnv: "SESSION_TEST_KEY" };
const base: DnaConfig = { project: { name: "svc" }, intent: { source, dir: "intents", docs: [] } as never };
const full: DnaConfig = { ...base, session: { memory: { doc: DOC }, brief: { path: "/agent/brief" } } };
/** 기본 원천 종류(선언이 kind를 비운 것)의 원천 길·기본 주소·기기 키 파일 이름: 만든 스크립트가 그 종류로 돈다 */
const WIRE = sourceWireOf(undefined);
const KIND_ORIGIN = (sourceKindOf(undefined).resolve({}) as { ok: true; source: { origin: string } }).source.origin;
const KEY_FILE = keyNameOf(undefined, "svc")!;

describe("세션 잇기 모듈", () => {
  it("선언 검사: intent가 있어야 하고, memory나 brief가 있어야 하고, 길과 id의 모양", () => {
    expect(sessionModule.problems!(full, [])).toEqual([]);
    expect(sessionModule.problems!({ ...full, intent: undefined }, []).length).toBe(1);
    expect(sessionModule.problems!({ ...base, session: {} }, []).length).toBe(1);
    expect(sessionModule.problems!({ ...base, session: { memory: { doc: "x" } } }, []).length).toBe(1);
    // 옛 선언의 길 칸은 읽지 않아 모양도 보지 않는다
    expect(sessionModule.problems!({ ...full, session: { memory: { doc: DOC, appendPath: "/docs/append" } } }, [])).toEqual([]);
    expect(sessionModule.problems!({ ...full, session: { ...full.session, mirror: "off" } }, [])).toEqual([]);
    expect(sessionModule.problems!({ ...full, session: { ...full.session, mirror: "person" as never } }, [])).toEqual(["session.mirror는 project·off 가운데 하나예요(받은 것 person)"]);
  });
  it("자기 메모리 옮기기는 설정이다: 비우거나 project면 옮기는 훅을 달고, off면 달지 않아 지시 글에도 옮긴다는 줄이 없다(설계 bade2e13 걸음 2)", () => {
    const hooks = (mirror?: "project" | "off") => sessionModule.contribute({ ...full, session: { ...full.session, ...(mirror ? { mirror } : {}) } }, { secrets: { SESSION_TEST_KEY: true } } as never).setup!.hooks!.map((h) => h.run);
    const ctx = [`.neuron/dna/launch.mjs memory context --book ${DOC}`, `.neuron/dna/launch.mjs memory end --book ${DOC}`];
    expect(hooks()).toEqual([`${SESSION_FILE} start`, `${SESSION_FILE} mirror`, `${SESSION_FILE} fold`, ...ctx]);
    expect(hooks("project")).toEqual(hooks());
    expect(hooks("off")).toEqual([`${SESSION_FILE} start`, `${SESSION_FILE} fold`, ...ctx]);
  });
  it("세션을 열 때 훅과 제 메모리 옮기기 훅(하네스가 제 메모리 사실을 줄 때만)과 끝낼 때 접기 훅을 내고, 지시 글은 메모리 더하는 명령만 싣는다(원천 이름을 모른다)", () => {
    const c = sessionModule.contribute(full, { secrets: { SESSION_TEST_KEY: true } } as never);
    expect(c.setup!.hooks).toEqual([{ by: "session", judge: "memory", event: "session-start", run: `${SESSION_FILE} start`, timeoutSec: 15, }, { by: "session", judge: "memory", event: "after-edit", run: `${SESSION_FILE} mirror`, async: true, timeoutSec: 15, needs: ["edits", "memory"] }, { by: "session", judge: "memory", event: "stop", run: `${SESSION_FILE} fold`, timeoutSec: 15 },
      // 맥락(concept:context): 원천 메모리 문서 id가 짝 맥락 책의 열쇠다
      { by: "session", judge: "memory", event: "session-start", run: `.neuron/dna/launch.mjs memory context --book ${DOC}`, timeoutSec: 15 },
      { by: "session", judge: "memory", event: "stop", run: `.neuron/dna/launch.mjs memory end --book ${DOC}`, timeoutSec: 60 }]);
    expect(c.setup!.sections![0]!.body).toContain(REMEMBER_COMMAND);
    expect(c.needs).toEqual([]);
    expect(c.edits![0]!.path).toBe(SESSION_FILE);
    const other = sessionModule.contribute({ ...full }, { secrets: {} } as never);
    expect(other.setup!.hooks).toEqual(c.setup!.hooks);
    expect(other.needs!.length).toBe(1);
  });
  it("옛 메모리 길 칸(appendPath·readPath): 이 판은 읽지 않지만 걷지 않고, 원천 길이 짓는 길을 옛 판이 받는 꼴로 내준다(자리의 옛 판 prepare가 멈추지 않게, PR #521)", () => {
    const paths = oldMemoryPaths(undefined)!;
    // 기본 원천 길이 짓는 길 그대로({id} 틀): 옛 판이 쓰던 더하기 길과 같다
    expect(paths).toEqual({ appendPath: "/api/v1/docs/{id}/append", readPath: "/api/v1/docs/{id}?children=false" });
    expect(paths.readPath.replace("{id}", "d1")).toBe(WIRE.docCall("d1").path);
    // 0.355.0까지의 판이 선언에 바라는 모양(/로 시작하고 빈칸 없이 {id}가 든 길)
    for (const p of Object.values(paths)) expect([/^\/\S*$/.test(p), p.includes("{id}")]).toEqual([true, true]);
    // 칸이 있어도 apply는 선언을 고치지 않는다(옛 판이 같이 도는 동안)
    const edits = sessionModule.contribute({ ...base, session: { memory: { doc: DOC, ...paths } } }, { secrets: {}, files: { "dna.config.ts": "" } } as never).edits!;
    expect(edits.filter((e) => e.path.startsWith("dna.config."))).toEqual([]);
  });
});

describe("만든 세션 스크립트", () => {
  const got: { method: string; url: string; auth: string; body: string }[] = [];
  let memoryBody = "- 사실 하나";
  let origin = "";
  const server = createServer(async (req: IncomingMessage, res) => {
    let body = "";
    for await (const ch of req) body += ch;
    got.push({ method: req.method!, url: req.url!, auth: String(req.headers["x-key"] ?? req.headers.authorization ?? ""), body });
    // 메모리는 원천 길(기본 원천의 공개 API, Bearer)로 읽는다. 네트워크 시크릿처럼: 키가 없으면 프록시가 붙인 인증만 받는다(여기서는 x-proxy 머리글로 흉내)
    if (req.url === `/api/v1/docs/${DOC}?children=false`) {
      if (req.headers.authorization) return res.end(JSON.stringify({ body: memoryBody, revision: 1 }));
      if (req.headers["x-proxy"] !== "on") { res.statusCode = 401; return res.end(); }
      return res.end(JSON.stringify({ body: "- 프록시로 읽은 사실", revision: 2 }));
    }
    if (req.url === `/agent/docs/${PROBE}`) { if (!req.headers["x-key"]) { res.statusCode = 401; return res.end(); } return res.end(JSON.stringify({ body: "규칙", revision: 1 })); }
    if (req.url === `/api/v1/docs/${INBOX_RO}?children=false`) return res.end(JSON.stringify({ editable: false }));
    if (req.url === `/api/v1/docs/${INBOX_RW}?children=false`) return res.end(JSON.stringify({ editable: true }));
    if (req.url === "/api/v1/agent/key") return res.end(JSON.stringify({ name: "다른 저장소 쓰기" }));
    if (req.url === "/agent/brief") return res.end("하는 중: 세션 잇기");
    if (req.url === `/api/v1/items/${DNA_INBOX}/inside`) return res.end(JSON.stringify({ children: [{ id: "p1", title: "제안 하나", status: "todo" }, { id: "p2", title: "닫은 제안", status: "done" }] }));
    if (req.url === `/api/v1/docs/${DOC}/append`) return res.end("{}");
    res.statusCode = 404;
    res.end();
  });
  const dir = mkdtempSync(join(tmpdir(), "dna-session-"));
  const script = join(dir, "session.mjs");
  writeFileSync(script, sessionModule.contribute(full, { secrets: {} } as never).edits![0]!.next(null));
  const run = (args: string[], env: Record<string, string>) => new Promise<{ code: number; out: string; err: string }>((done) => {
    const p = spawn(process.execPath, [script, ...args], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => done({ code: code ?? 1, out, err }));
  });
  beforeAll(async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
  afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

  it("start: 메모리(원천 머리글 키)와 지금 판(Bearer)을 받아 SessionStart 글로 넣는다", async () => {
    got.length = 0;
    const r = await run(["start"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" });
    expect(r.code).toBe(0);
    const ctx = JSON.parse(r.out).hookSpecificOutput;
    expect(ctx.hookEventName).toBe("SessionStart");
    expect(ctx.additionalContext).toContain("- 사실 하나");
    expect(ctx.additionalContext).toContain("하는 중: 세션 잇기");
    expect(got.map((g) => g.auth).sort()).toEqual(["Bearer k", "Bearer k"]); // 부분은 함께 받는다(차례 없음). 메모리도 지금 판도 원천 길(기본 원천: Bearer)로
  });
  it("start: 기본 원천 종류의 기본 주소를 적은 선언은 originEnv가 없어도 그 종류가 바꿔 받는 변수(자리 창구)로 원천에 닿는다", async () => {
    const kinded = join(dir, "kinded.mjs");
    const decl: DnaConfig = { ...full, intent: { ...full.intent!, source: { ...source, origin: KIND_ORIGIN, originEnv: undefined } } as never };
    const originEnv = sourceOriginEnv(decl.intent!.source)!;
    expect(originEnv).toBeTruthy();
    writeFileSync(kinded, sessionModule.contribute(decl, { secrets: {} } as never).edits![0]!.next(null));
    got.length = 0;
    const out = await new Promise<string>((done) => {
      const p = spawn(process.execPath, [kinded, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), [originEnv]: origin, SESSION_TEST_KEY: "mbd_t0k" }, stdio: ["ignore", "pipe", "ignore"] });
      let o = "";
      p.stdout.on("data", (d) => { o += d; });
      p.on("close", () => done(o));
    });
    expect(JSON.parse(out).hookSpecificOutput.additionalContext).toContain("- 사실 하나");
    expect(got.map((g) => g.auth).sort()).toEqual(["Bearer mbd_t0k", "Bearer mbd_t0k"]);
  });
  it("start: 전역 문서의 주인(dna)이면 dna 제안함의 열린 제안 수를 싣고, 아니면 제안함을 묻지 않는다", async () => {
    const owner = join(dir, "owner.mjs");
    writeFileSync(owner, sessionModule.contribute({ ...full, intent: { ...full.intent!, owns: ["meta"] } }, { secrets: {} } as never).edits![0]!.next(null));
    got.length = 0;
    const r = await new Promise<{ out: string }>((done) => {
      const p = spawn(process.execPath, [owner, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" }, stdio: ["ignore", "pipe", "ignore"] });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.on("close", () => done({ out }));
    });
    expect(JSON.parse(r.out).hookSpecificOutput.additionalContext).toContain("열린 제안 1개예요");
    got.length = 0;
    await run(["start"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" });
    expect(got.some((g) => g.url.includes(DNA_INBOX))).toBe(false);
  });
  it("start: 세션 프로젝트가 이 자리가 아니면 이 자리의 메모리·알림을 싣지 않는다(저장소 둘이 붙은 스레드, 도식 8a)", async () => {
    const env = { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" };
    const self = full.project.name;
    // 환경이 다른 프로젝트를 주입: 아무것도 싣지 않고 원천에도 묻지 않는다
    got.length = 0;
    const other = await run(["start"], { ...env, DNA_PROJECT: "other-project" });
    expect(other).toMatchObject({ code: 0, out: "" });
    expect(got).toEqual([]);
    // 이 자리 프로젝트를 주입하거나 주입이 없으면 예전처럼 싣는다
    for (const injected of [{ DNA_PROJECT: self }, {}] as Record<string, string>[]) {
      const r = await run(["start"], { ...env, ...injected });
      expect(JSON.parse(r.out).hookSpecificOutput.additionalContext).toContain("- 사실 하나");
    }
    // 세션 상태(use가 확정한 프로젝트)도 따른다: 훅 입력의 세션 id로 기기 임시 폴더의 상태를 읽는다
    const session = `t-${process.pid}-8a`;
    const stateDir = join(tmpdir(), "dna-session");
    mkdirSync(stateDir, { recursive: true });
    const state = join(stateDir, `${session}.json`);
    writeFileSync(state, JSON.stringify({ project: "other-project", fixed: true, loaded: [] }));
    try {
      const fed = await new Promise<{ out: string }>((done) => {
        const p = spawn(process.execPath, [script, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), ...env, TMPDIR: tmpdir() }, stdio: ["pipe", "pipe", "ignore"] });
        let out = "";
        p.stdout.on("data", (d) => { out += d; });
        p.on("close", () => done({ out }));
        p.stdin.end(JSON.stringify({ hook_event_name: "SessionStart", session_id: session }));
      });
      expect(fed.out).toBe("");
    } finally { rmSync(state, { force: true }); }
  });
  it("start: 세션을 연 폴더가 다른 자리면 이 자리 글을 싣지 않고, 자리들 위 폴더나 이 자리 안이면 싣는다(폴더 주입자, 도식 8c)", async () => {
    const env = { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" };
    const stateDir = join(tmpdir(), "dna-session");
    mkdirSync(stateDir, { recursive: true });
    const repo = join(dir, "repo");
    const feed = (session: string, input: Record<string, unknown>) => new Promise<string>((done) => {
      const p = spawn(process.execPath, [script, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), ...env, TMPDIR: tmpdir(), CLAUDE_PROJECT_DIR: repo }, stdio: ["pipe", "pipe", "ignore"] });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.on("close", () => done(out));
      p.stdin.end(JSON.stringify({ hook_event_name: "SessionStart", session_id: session, ...input }));
    });
    const cases: { opened?: object; cwd?: string; loads: boolean }[] = [
      // 에이전트 입구가 적은 연 폴더의 자리가 다른 프로젝트(세션 중에 이 자리로 옮겨 와도)
      { opened: { folder: "/elsewhere", project: "other-project" }, cwd: repo, loads: false },
      // 자리들 위에서 연 세션(클라우드): 프로젝트 없음, 예전처럼 싣는다
      { opened: { folder: dirname(repo) }, cwd: repo, loads: true },
      // 아직 적지 않았고 지금 입력의 폴더가 이 자리 안
      { cwd: join(repo, "src"), loads: true },
    ];
    for (const [i, c] of cases.entries()) {
      const session = `t-${process.pid}-8c-${i}`;
      const state = join(stateDir, `${session}.json`);
      if (c.opened) writeFileSync(state, JSON.stringify({ loaded: [], opened: c.opened }));
      try {
        const out = await feed(session, c.cwd ? { cwd: c.cwd } : {});
        if (c.loads) expect(JSON.parse(out).hookSpecificOutput.additionalContext, JSON.stringify(c)).toContain("- 사실 하나");
        else expect(out, JSON.stringify(c)).toBe("");
      } finally { rmSync(state, { force: true }); }
    }
  });
  it("start: 사람 기기 클론의 dna가 기본 가지가 건 판보다 낮으면 한 줄 알린다(2026-11-06)", async () => {
    const g = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "init.defaultBranch=main", ...a], { cwd, stdio: "pipe" });
    const up = join(dir, "up"), here = join(dir, "here");
    mkdirSync(up);
    g(up, "init", "-q");
    writeFileSync(join(up, "package.json"), JSON.stringify({ devDependencies: { [DNA_PACKAGE]: "npm:@acme/dna@0.97.0" } }));
    g(up, "add", "."); g(up, "commit", "-qm", "pin");
    g(dir, "clone", "-q", up, here);
    mkdirSync(join(here, ".neuron/session"), { recursive: true });
    mkdirSync(join(here, `node_modules/${DNA_PACKAGE}`), { recursive: true });
    writeFileSync(join(here, `node_modules/${DNA_PACKAGE}/package.json`), JSON.stringify({ version: "0.74.0" }));
    const file = join(here, ".neuron/session/session.mjs");
    writeFileSync(file, readFileSync(script, "utf8"));
    const start = (env: Record<string, string>) => new Promise<string>((done) => {
      const p = spawn(process.execPath, [file, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", ...env }, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.on("close", () => done(out));
    });
    expect(JSON.parse(await start({})).hookSpecificOutput.additionalContext).toContain("dna 판: 이 기기에 깔린 dna(0.74.0)가 기본 가지(origin/main)가 건 판(0.97.0)보다 낮아요");
    expect(await start({ CLAUDE_CODE_REMOTE: "true" })).not.toContain("dna 판");
    writeFileSync(join(here, `node_modules/${DNA_PACKAGE}/package.json`), JSON.stringify({ version: "0.97.0" }));
    expect(await start({})).not.toContain("dna 판");
    // 실행기가 있는 자리는 실행기가 판을 받아 띄워 깔린 꾸러미를 쓰지 않으니, 낮아도 알리지 않는다(2026-11-08 Mac)
    writeFileSync(join(here, `node_modules/${DNA_PACKAGE}/package.json`), JSON.stringify({ version: "0.74.0" }));
    writeFileSync(join(here, LAUNCHER_FILE), "// 실행기");
    expect(await start({})).not.toContain("dna 판");
  });
  it("start: 메모리가 상한을 넘으면 자르고 원천에서 읽으라고 적는다", async () => {
    memoryBody = "가".repeat(MEMORY_MAX + 500);
    const r = await run(["start"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" });
    const ctx: string = JSON.parse(r.out).hookSpecificOutput.additionalContext;
    expect(ctx).toContain(`${MEMORY_MAX}자에서 잘랐어요`);
    expect(ctx.length).toBeLessThan(MEMORY_MAX + 500);
    memoryBody = "- 사실 하나";
  });
  it("start: 키가 없거나 원천이 답하지 않으면 막지 않고 까닭을 한 줄 넣는다(조용히 넘어가지 않는다)", async () => {
    const none = await run(["start"], { SESSION_TEST_ORIGIN: origin, CLAUDE_CODE_REMOTE: "true" });
    expect(none.code).toBe(0);
    expect(JSON.parse(none.out).hookSpecificOutput.additionalContext).toContain("SESSION_TEST_KEY도 없고 원천 주소의 네트워크 시크릿도 붙지 않았어요");
    const down = await run(["start"], { SESSION_TEST_ORIGIN: "http://127.0.0.1:1", SESSION_TEST_KEY: "k" });
    expect(down.code).toBe(0);
    expect(JSON.parse(down.out).hookSpecificOutput.additionalContext).toContain("받지 못했어요");
  });
  // 2026-11-15 원천이 한 읽기에 10~30초 걸려 이 훅이 15초에 끊기고(code null) 시작 훅 증거가 서지 않았다(전화 대화 3437c6bb31eabe2fbe7c)
  it("start: 원천이 답하지 않으면 훅 기한(DNA_HOOK_DEADLINE)에서 남길 몫 전에 기다리기를 멈추고 0으로 끝난다", async () => {
    const silent = createServer(() => { /* 답하지 않는다 */ });
    await new Promise<void>((r) => silent.listen(0, "127.0.0.1", r));
    try {
      const began = Date.now();
      const r = await run(["start"], { SESSION_TEST_ORIGIN: `http://127.0.0.1:${(silent.address() as AddressInfo).port}`, SESSION_TEST_KEY: "k", [HOOK_DEADLINE_ENV]: String(began + 9_000) });
      expect([r.code, Date.now() - began < 9_000, String(JSON.parse(r.out).hookSpecificOutput.additionalContext).includes("받지 못했어요")]).toEqual([0, true, true]);
    } finally {
      silent.closeAllConnections();
      silent.close();
    }
  }, 30_000);
  it("start: 세션 설정이 원천 키 자리를 말하면 그 키로만 부르고, 비었으면 키 없이 보내지 않고 까닭을 넣는다(rule:dna.key-no-fallback)", async () => {
    const cfg = JSON.stringify({ project: "svc", keys: { source: "KEY_SVC" } });
    got.length = 0;
    const chosen = await run(["start"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "repo", DNA_SESSION_CONFIG: cfg, KEY_SVC: "cfg" });
    expect(chosen.code).toBe(0);
    // 키의 공간은 묻지 않는다(프로젝트는 이름·id로 고르고 키는 읽을 권한일 뿐이다, 2026-12-08)
    expect(got.map((g) => g.auth)).toEqual(["Bearer cfg", "Bearer cfg"]);
    got.length = 0;
    const empty = await run(["start"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "repo", DNA_SESSION_CONFIG: cfg, CLAUDE_CODE_REMOTE: "true" });
    expect(empty.code).toBe(0);
    expect(got).toEqual([]);
    expect(JSON.parse(empty.out).hookSpecificOutput.additionalContext).toContain("KEY_SVC에 둔다고 했는데 비었어요");
    // 이름 없이 키만 준 설정도 같다: 키 자리가 비면 이 자리 키(SESSION_TEST_KEY)로 돌지 않는다
    got.length = 0;
    const keysOnly = await run(["start"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "repo", DNA_SESSION_CONFIG: JSON.stringify({ keys: { source: "KEY_SVC" } }) });
    expect(keysOnly.code).toBe(0);
    expect(got).toEqual([]);
    expect(JSON.parse(keysOnly.out).hookSpecificOutput.additionalContext).toContain("KEY_SVC에 둔다고 했는데 비었어요");
  });
  it("키 없음: 키가 환경에 없어도 인증 없이 보내 네트워크 시크릿(프록시)이 붙인 인증으로 읽는다", async () => {
    const read: DnaConfig = { ...base, session: { memory: { doc: DOC } } };
    const proxied = join(dir, "proxied.mjs");
    const made = sessionModule.contribute(read, { secrets: {} } as never).edits![0]!.next(null);
    const withProxy = made.replace(/\{ authorization: "Bearer " \+ at\.key \} : \{\}/, '{ authorization: "Bearer " + at.key } : { "x-proxy": "on" }'); // 원천 길(기본 원천의 보내기)이 키 없이 보낼 때 프록시가 머리를 붙인다
    expect(withProxy).not.toBe(made);
    writeFileSync(proxied, withProxy);
    got.length = 0;
    const p = spawn(process.execPath, [proxied, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    await new Promise((r) => p.on("close", r));
    expect(JSON.parse(out).hookSpecificOutput.additionalContext).toContain("- 프록시로 읽은 사실");
    // 프록시가 없으면 401: 까닭과 함께 원천 연결 도구로 읽으라고 한다
    writeFileSync(proxied, sessionModule.contribute(read, { secrets: {} } as never).edits![0]!.next(null));
    const q = spawn(process.execPath, [proxied, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin }, stdio: ["ignore", "pipe", "pipe"] });
    let out2 = "";
    q.stdout.on("data", (d) => { out2 += d; });
    await new Promise((r) => q.on("close", r));
    const ctx: string = JSON.parse(out2).hookSpecificOutput.additionalContext;
    expect(ctx).toContain("HTTP 401");
    expect(ctx).toContain("다른 연결로 돌아 읽지 않아요");
  });
  it("원천 머리: 키 없이 도는데 원천 문서가 401이면 네트워크 시크릿에 그 머리를 더하라고 한 줄 넣고, 키가 있으면 묻지 않는다", async () => {
    const probed: DnaConfig = { ...base, intent: { ...base.intent!, docs: [{ topic: "rules", doc: PROBE }] }, session: { brief: { path: "/agent/brief" } } };
    const file = join(dir, "probe.mjs");
    writeFileSync(file, sessionModule.contribute(probed, { secrets: {} } as never).edits![0]!.next(null));
    const go = (env: Record<string, string>) => new Promise<string>((done) => {
      const p = spawn(process.execPath, [file, "start"], { env: { PATH: process.env.PATH ?? "", SESSION_TEST_ORIGIN: origin, ...env }, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.on("close", () => done(JSON.parse(out).hookSpecificOutput.additionalContext));
    });
    const bare = await go({ CLAUDE_CODE_REMOTE: "true" });
    expect(bare).toContain("원천 머리 x-key가 붙지 않아요");
    expect(bare).toContain("헤더 추가");
    // 사람 기기(클라우드가 아님): 머리를 붙일 프록시가 없으니 이 기기에 키 파일을 두라고 한다
    const home = join(dir, "home");
    const local = await go({ HOME: home });
    expect(local).toContain(`키 파일(${home}/.dna/keys/${KEY_FILE})도 없어요`); // 실제 자리(기기 dna 자리, DNA_HOME이면 그 아래)
    expect(local).toContain("node .neuron/agent.mjs key");
    expect(local).not.toContain("헤더 추가");
    // 키 파일이 있으면 그 키로 읽고 묻지 않는다
    mkdirSync(join(home, ".dna", "keys"), { recursive: true });
    writeFileSync(join(home, ".dna", "keys", KEY_FILE), "k\n");
    got.length = 0;
    const filed = await go({ HOME: home });
    expect(filed).not.toContain("키 파일");
    expect(filed).not.toContain("원천 머리");
    expect(got.some((g) => g.url.includes(PROBE))).toBe(false);
    got.length = 0;
    expect(await go({ SESSION_TEST_KEY: "k" })).not.toContain("원천 머리");
    expect(got.some((g) => g.url.includes(PROBE))).toBe(false);
  });
  it("제보함: 키 없이 도는 클라우드 세션에서 환경이 붙인 키가 제보함에 못 쓰면 그 키 이름과 고칠 곳을 한 줄 넣는다(check는 CI 키만 본다)", async () => {
    const go = (inbox: string, env: Record<string, string>) => new Promise<string>((done) => {
      const file = join(dir, `inbox-${inbox}.mjs`);
      writeFileSync(file, sessionModule.contribute({ ...base, feedback: { inbox }, session: { brief: { path: "/agent/brief" } } }, { secrets: {} } as never).edits![0]!.next(null));
      const p = spawn(process.execPath, [file, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, ...env }, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.on("close", () => done(JSON.parse(out).hookSpecificOutput.additionalContext));
    });
    const blocked = await go(INBOX_RO, { CLAUDE_CODE_REMOTE: "true" });
    expect(blocked).toContain("붙이는 키(다른 저장소 쓰기)로는 이 저장소 제보함(" + INBOX_RO + ")에 쓸 수 없어요");
    expect(blocked).toContain("다른 키로 돌아 내지 않아요");
    expect(await go(INBOX_RW, { CLAUDE_CODE_REMOTE: "true" })).not.toContain("제보함");
    // 키가 있는 세션(사람 기기·CI)은 묻지 않는다: 그 키는 check가 본다
    got.length = 0;
    expect(await go(INBOX_RO, { CLAUDE_CODE_REMOTE: "true", SESSION_TEST_KEY: "k" })).not.toContain("제보함");
    expect(got.some((g) => g.url.includes(INBOX_RO))).toBe(false);
  });
  it("HTTPS_PROXY가 있으면 요청이 그 프록시를 거친다(네트워크 시크릿은 프록시에서만 붙는다)", async () => {
    // 프록시는 CONNECT로 터널을 열고(undici는 http도 터널로 보낸다) 그 안의 요청은 원천 흉내가 답한다
    const seen: string[] = [];
    const inner = createServer((req, res) => { seen.push(req.url!); res.end(JSON.stringify({ body: "- 프록시를 거친 사실" })); });
    const proxy = createServer().on("connect", (req, sock) => { seen.push(`CONNECT ${req.url}`); sock.write("HTTP/1.1 200 Connection Established\r\n\r\n"); inner.emit("connection", sock); });
    await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", r));
    const at = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
    const read: DnaConfig = { ...base, session: { memory: { doc: DOC } } };
    const viaProxy = join(dir, "via-proxy.mjs");
    writeFileSync(viaProxy, sessionModule.contribute(read, { secrets: {} } as never).edits![0]!.next(null));
    const p = spawn(process.execPath, [viaProxy, "start"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: "http://docs.invalid", HTTPS_PROXY: at, HTTP_PROXY: at }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    await new Promise((r) => p.on("close", r));
    proxy.close();
    expect(seen).toEqual(["CONNECT docs.invalid:80", `/api/v1/docs/${DOC}?children=false`]);
    expect(JSON.parse(out).hookSpecificOutput.additionalContext).toContain("- 프록시를 거친 사실");
  });
  it("mirror: 저장소 밖 메모리 폴더에 쓴 사실의 description을 원천 메모리에 한 줄로 옮기고, 이미 있거나 메모리 파일이 아니면 넘어간다", async () => {
    const mem = join(dir, "memory");
    mkdirSync(mem, { recursive: true });
    const fact = join(mem, "fact.md");
    writeFileSync(fact, "---\nname: fact\ndescription: 새 사실 한 줄\nmetadata:\n  type: project\n---\n\n본문\n");
    const go = (file: string) => new Promise<number>((done) => {
      const p = spawn(process.execPath, [script, "mirror"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", CLAUDE_PROJECT_DIR: join(dir, "repo") }, stdio: ["pipe", "ignore", "ignore"] });
      p.stdin.end(JSON.stringify({ tool_input: { file_path: file } }));
      p.on("close", (c) => done(c ?? 1));
    });
    got.length = 0;
    expect(await go(fact)).toBe(0);
    expect(got.filter((g) => g.method === "POST").map((g) => JSON.parse(g.body).text)).toEqual([expect.stringMatching(/^- 새 사실 한 줄 \(\d{4}-\d{2}-\d{2}\)$/)]);
    // 이미 메모리에 있는 줄, 목록 파일(MEMORY.md), 저장소 안의 파일은 옮기지 않는다
    // 메모리 폴더 아래 한 겹 더 들어간 곳(팀 메모리 …/memory/team/x/*.md)도 옮긴다
    const team = join(mem, "team", "x");
    mkdirSync(team, { recursive: true });
    writeFileSync(join(team, "deep.md"), "---\nname: deep\ndescription: 팀 메모리 사실\n---\n");
    got.length = 0;
    expect(await go(join(team, "deep.md"))).toBe(0);
    expect(got.filter((g) => g.method === "POST").map((g) => JSON.parse(g.body).text)).toEqual([expect.stringMatching(/^- 팀 메모리 사실 /)]);
    memoryBody = "- 새 사실 한 줄 (2026-11-05)";
    got.length = 0;
    expect(await go(fact)).toBe(0);
    writeFileSync(join(mem, "MEMORY.md"), "- 목록");
    expect(await go(join(mem, "MEMORY.md"))).toBe(0);
    expect(await go(join(dir, "repo", "memory", "x.md"))).toBe(0);
    expect(got.filter((g) => g.method === "POST")).toEqual([]);
    memoryBody = "- 사실 하나";
  });
  it("mirror: 옮기지 못하면 조용히 끝나지 않고 훅 글로 에이전트에게 알린다(2026-11-06 제보 ad80542b)", async () => {
    const mem = join(dir, "memory", "fail");
    mkdirSync(mem, { recursive: true });
    writeFileSync(join(mem, "f.md"), "---\nname: f\ndescription: 못 옮길 사실\n---\n");
    const p = spawn(process.execPath, [script, "mirror"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: "http://127.0.0.1:1", SESSION_TEST_KEY: "k", CLAUDE_PROJECT_DIR: join(dir, "repo") }, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stdin.end(JSON.stringify({ tool_input: { file_path: join(mem, "f.md") } }));
    expect(await new Promise((r) => p.on("close", r))).toBe(0);
    const h = JSON.parse(out).hookSpecificOutput;
    expect(h.hookEventName).toBe("PostToolUse");
    expect(h.additionalContext).toMatch(/^메모리 옮기기: .*옮기지 못했어요\. 메모리를 읽지 못했어요/);
  });
  it("remember·bundle·migrate·mirror: 세션 프로젝트가 이 자리가 아니면 이 자리 메모리에 쓰지 않는다(저장소 위 폴더에서 디스패처가 자리마다 돌림, 1.0 검증 매트릭스)", async () => {
    const env = { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", DNA_PROJECT: "other-project" };
    got.length = 0;
    const r = await run(["remember", "남의", "메모리"], env);
    expect(r.code).toBe(1);
    expect(r.err).toContain("메모리엔 쓰지 않아요");
    expect((await run(["bundle", "요약", "aaaaaaaa"], env)).code).toBe(1);
    // migrate도 칸을 더하고 줄을 옮기는 쓰기다: 같은 문을 지난다(review 7번)
    const mg = await run(["migrate"], env);
    expect(mg.code).toBe(1);
    expect(mg.err).toContain("메모리엔 쓰지 않아요");
    const mem = join(dir, "memory", "foreign");
    mkdirSync(mem, { recursive: true });
    writeFileSync(join(mem, "f.md"), "---\nname: f\ndescription: 남의 자리로 옮기면 안 될 사실\n---\n");
    const p = spawn(process.execPath, [script, "mirror"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), ...env, CLAUDE_PROJECT_DIR: join(dir, "repo") }, stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stdin.end(JSON.stringify({ session_id: `t-${process.pid}-mirror`, tool_input: { file_path: join(mem, "f.md") } }));
    expect(await new Promise((x) => p.on("close", x))).toBe(0);
    expect(out).toBe("");
    expect(got).toEqual([]);
  });
  it("remember: 원천에 쓴 요청은 확인표 열쇠가 있을 때만 끝날 때 dna 명령(source-mirror)을 떼어 띄워 neuron에 따라 쓰게 넘긴다(나란히 쓰기)", async () => {
    const root = join(dir, "mirror-root"), placed = join(root, SESSION_FILE), got = join(root, "got.json");
    mkdirSync(dirname(placed), { recursive: true });
    writeFileSync(placed, readFileSync(script, "utf8"));
    // 가짜 dna 명령: 받은 말과 넘긴 파일의 글을 남긴다
    writeFileSync(join(root, PLACE_MARKER), `import { readFileSync, writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(got)}, JSON.stringify({ cmd: process.argv[2], calls: JSON.parse(readFileSync(process.argv[3], "utf8")) }));\n`);
    const runAt = (env: Record<string, string>) => new Promise<number>((done) => spawn(process.execPath, [placed, "remember", "나란히", "쓰는", "사실"], { env: { PATH: process.env.PATH ?? "", DNA_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", ...env }, stdio: "ignore" }).on("close", (c) => done(c ?? 1)));
    const names = assembly().phone.env;
    expect(await runAt({})).toBe(0);
    await new Promise((r) => setTimeout(r, 300));
    expect(() => readFileSync(got)).toThrow();
    expect(await runAt({ [names.assertionUrl]: "http://127.0.0.1:9/assert", [names.assertionKey]: "a" })).toBe(0);
    let seen: { cmd: string; calls: { call: Record<string, unknown>; id: string | null; reread: boolean }[] } | null = null;
    for (let i = 0; i < 50 && !seen; i++) { try { seen = JSON.parse(readFileSync(got, "utf8")); } catch { await new Promise((r) => setTimeout(r, 100)); } }
    expect(seen?.cmd).toBe("source-mirror");
    expect(seen?.calls).toEqual([{ call: { op: "append", row: DOC, text: expect.stringMatching(/^- 나란히 쓰는 사실 \(\d{4}-\d{2}-\d{2}\)$/) }, id: DOC, reread: true }]);
  });
  it("remember: 한 줄에 날짜를 붙여 덧붙이고, 빈 줄·너무 긴 줄은 보내지 않는다", async () => {
    got.length = 0;
    const r = await run(["remember", "배포는", "Vercel"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" });
    expect(r.code).toBe(0);
    const posts = () => got.filter((g) => g.method === "POST");
    expect(posts()).toHaveLength(1);
    expect(posts()[0]).toMatchObject({ method: "POST", url: `/api/v1/docs/${DOC}/append`, auth: "Bearer k" });
    expect(JSON.parse(posts()[0]!.body).text).toMatch(/^- 배포는 Vercel \(\d{4}-\d{2}-\d{2}\)$/);
    // 아직 문서인 메모리는 옮기라고 알린다
    expect(r.out).toContain("migrate");
    expect((await run(["remember"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" })).code).toBe(1);
    expect((await run(["remember", "가".repeat(400)], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" })).code).toBe(1);
    // 같은 사실(문장부호·띄어쓰기만 다른 것)은 더하지 않는다
    expect((await run(["remember", "사실", "하나!"], { SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" })).code).toBe(0);
    expect(posts()).toHaveLength(1);
  });
});
