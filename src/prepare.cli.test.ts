/**
 * prepare가 멈추면 까닭은 stderr의 마지막 줄이다: 부르는 쪽(자리)은 실패면 stderr를 보여 주는데, 알림(적용 조건)만 stderr에 있으면 그것이 까닭처럼 보였다
 * (전화 대화 de7767ad0938190dc174 차례 1, 2026-11-15)
 * @intent principle:data.fail-loudly@1
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { EXAMPLE_ASSEMBLY, EXAMPLE_SOURCES, sourceOriginEnv } from "./__fixtures__/example-assembly";

/** 기본 원천 종류의 주소를 바꾸는 환경 변수(그 종류가 정한 이름)와 예 키 이름 */
const ORIGIN_ENV = sourceOriginEnv({ origin: EXAMPLE_SOURCES.trusted[0]!, docPath: "/d/{id}", header: "x-k", keyEnv: "DOCS_KEY" })!;
import { HOOK_DEADLINE_ENV, HOOK_RESERVE_MS } from "./setup/domain/hook-io";
import { PAST_DEADLINE } from "./setup/domain/source-snapshot";
import { harnessIds } from "./assembly";
import { LAUNCH_PACKAGE, PACKAGE_DIR_ENV } from "./setup/domain/pin";
import { KEEP_PLACE_MARK, keepPlaceReadyOf } from "./contracts/session-config";

const BIN = fileURLToPath(new URL("./__fixtures__/example-bin.mjs", import.meta.url));
const made: string[] = [];
/** 믿기 확인을 해 주는 가짜 Codex(install-hooks가 Codex에 올린 뒤 부른다) */
const CODEX_TRUST = (() => { const d = mkdtempSync(join(tmpdir(), "dna-codex-trust-")), f = join(d, "codex-trust.mjs"); cpSync(fileURLToPath(new URL("./__fixtures__/codex-trust.mjs", import.meta.url)), f); chmodSync(f, 0o755); return f; })();
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("prepare의 실패 까닭", () => {
  it("원천을 못 읽어 멈추면 까닭이 stderr의 마지막 줄이고 끝 코드는 1이다(적용 조건 알림이 앞에 있어도)", () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-prepare-")));
    made.push(home);
    const repo = join(home, "repo");
    mkdirSync(join(repo, ".dna"), { recursive: true });
    mkdirSync(join(home, "claude"));
    writeFileSync(join(repo, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(join(repo, "neuron.config.ts"), `export default { project: { name: "demo" }, intent: { source: { origin: "${EXAMPLE_SOURCES.trusted[0]}", docPath: "/d/{id}", header: "x-k", keyEnv: "DOCS_KEY" }, dir: "intents", docs: [] } };\n`);
    const env = { PATH: process.env.PATH ?? "", HOME: home, NEURON_HOME: join(home, ".dna"), CLAUDE_CONFIG_DIR: join(home, "claude"), NEURON_HARNESS: "claude-code", EXAMPLE_ORG_PLAIN: "1", [ORIGIN_ENV]: "http://127.0.0.1:9", NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo", when: ["x"] }) };
    // 쓰지 않은 사본 자리는 멈춘 prepare도 걷는다(대화 78e4d286a69150fa1664)
    const idle = join(home, ".dna", "source", "aaaaaaaaaaaaaaa1");
    mkdirSync(idle, { recursive: true });
    utimesSync(idle, 1, 1);
    const r = spawnSync(process.execPath, [BIN, "prepare"], { cwd: repo, encoding: "utf8", env });
    expect(existsSync(idle)).toBe(false);
    const lines = r.stderr.trim().split("\n");
    expect([r.status, lines[0]!.startsWith("적용 조건: x"), lines.at(-1)!.startsWith("지시 글을 세우지 못했어요"), lines.at(-1)!.includes("원천 키(DOCS_KEY)가 없어요"), r.stdout.includes("세우지 못했어요")]).toEqual([1, true, true, true, false]);
  }, 180_000);
});

/**
 * 원천이 느려도 세션이 뜬다: 시작 훅(prepare --hook)은 부른 쪽이 끊을 때(훅 기한) 전에 끝나고, 지난 사본으로 열었다고 알린다.
 * 2026-11-15 원천이 한 읽기에 10~30초 걸려 prepare가 60초에 끊기고(code null) 시작 훅 증거가 서지 않아 자리가 14번 띄우지 못했다(전화 대화 3437c6bb31eabe2fbe7c)
 * @intent principle:code.contain-failure@1
 */
describe("느린 원천과 시작 훅", () => {
  it("원천이 답하지 않아도 prepare --hook은 0으로 끝나고 사본·기한 소진을 알린다", async () => {
    let hang = false;
    const asked: string[] = [];
    const server = createServer((q, res) => {
      asked.push(`${q.url}`);
      if (hang) return; // 답하지 않는다(끊지도 않는다)
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ title: "규칙", body: "데모 규칙이에요.\n", revision: 1 }));
    });
    await new Promise<void>((go) => server.listen(0, "127.0.0.1", go));
    try {
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-slow-")));
      made.push(home);
      const repo = join(home, "repo");
      mkdirSync(join(repo, ".dna"), { recursive: true });
      mkdirSync(join(home, "claude"));
      writeFileSync(join(repo, "package.json"), JSON.stringify({ type: "module" }));
      writeFileSync(join(repo, "neuron.config.ts"), `export default { project: { name: "demo" }, intent: { source: { origin: "${origin}", docPath: "/d/{id}", header: "x-k", keyEnv: "DOCS_KEY" }, dir: "intents", docs: [{ topic: "demo", doc: "doc-1", layer: "rule" }] } };\n`);
      const env = { PATH: process.env.PATH ?? "", HOME: home, NEURON_HOME: join(home, ".dna"), CLAUDE_CONFIG_DIR: join(home, "claude"), NEURON_HARNESS: "claude-code", EXAMPLE_ORG_PLAIN: "1", [ORIGIN_ENV]: origin, DOCS_KEY: "k", NEURON_SESSION_CONFIG: JSON.stringify({ project: "demo" }) };
      const run = (args: string[], more: Record<string, string> = {}) => new Promise<{ code: number | null; out: string }>((done) => {
        const p = spawn(process.execPath, [BIN, ...args], { cwd: repo, env: { ...env, ...more } });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.on("close", (code) => done({ code, out }));
      });
      // 원천이 답할 때 한 번 세워 기기에 사본을 둔다
      expect((await run(["prepare"])).code).toBe(0);
      expect(asked.some((u) => u.includes("doc-1"))).toBe(true);
      // 사본을 묵혀(그대로 쓰는 동안을 넘겨) 다음 띄우기가 원천에 묻게 한다
      const src = join(home, ".dna", "source");
      for (const d of readdirSync(src)) for (const f of readdirSync(join(src, d)).filter((n) => n.endsWith(".json"))) {
        const p = join(src, d, f);
        const j = JSON.parse(readFileSync(p, "utf8")) as { at: number };
        writeFileSync(p, JSON.stringify({ ...j, at: j.at - 3_600_000 }));
      }
      // 이제 원천은 답하지 않는다. 읽기 하나가 10초 × 세 번을 기다리던 판에서는 기한 안에 끝나지 못했다.
      // 남길 몫 위로 2초의 요청 예산을 준다. CLI 로딩 중 소진되면 요청을 생략하는 것도 정상이다.
      // 벽시계 속도나 요청 시작을 요구하지 않고 사본으로 복구한 실제 결과를 본다(기한 계산은 hook-io의 순수 시험).
      hang = true;
      asked.length = 0;
      const deadline = HOOK_RESERVE_MS + 2_000;
      const r = await run(["prepare", "--hook"], { [HOOK_DEADLINE_ENV]: String(Date.now() + deadline) });
      const context = String(JSON.parse(r.out || "{}").hookSpecificOutput?.additionalContext ?? "");
      expect([r.code, context.includes("이 기기의 사본"), context.includes("열었어요"), context.includes(PAST_DEADLINE), context.includes("doc-1")]).toEqual([0, true, true, true, true]);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }, 180_000);
});

/**
 * 시작 훅(prepare --hook)은 prepare 갈래에 닿기 전에 멈춰도 세션을 막지 않는다: 끝 코드 0이고, 멈춘 까닭을 시작 글로 싣는다.
 * 2026-11-17 키를 세션에 주지 않는 저장소 없는 pi 자리에서 세션 설정의 프로젝트를 읽다(원천 키 없음) 1로 끝나 시작 증거가 .fail이 됐다(전화 대화 b2984334afe7b122ce54)
 * @intent principle:code.contain-failure@1 principle:data.fail-loudly@1
 */
describe("시작 훅은 일찍 멈춰도 막지 않는다", () => {
  const bare = () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-prepare-bare-")));
    made.push(home);
    const place = join(home, "place");
    mkdirSync(place);
    const env = { PATH: process.env.PATH ?? "", HOME: home, NEURON_HOME: join(home, ".dna"), NEURON_HARNESS: "claude-code", EXAMPLE_ORG_PLAIN: "1", [ORIGIN_ENV]: "http://127.0.0.1:9", NEURON_SESSION_CONFIG: JSON.stringify({ projectId: "p-1", harness: "pi" }) };
    return { place, env };
  };
  it("원천 키가 없어 세션 설정의 프로젝트를 못 읽으면 prepare는 1, prepare --hook은 0이고 까닭을 시작 글로 싣는다", () => {
    const { place, env } = bare();
    const plain = spawnSync(process.execPath, [BIN, "prepare"], { cwd: place, encoding: "utf8", env });
    const hook = spawnSync(process.execPath, [BIN, "prepare", "--hook"], { cwd: place, encoding: "utf8", env });
    const context = String(JSON.parse(hook.stdout || "{}").hookSpecificOutput?.additionalContext ?? "");
    expect([plain.status, hook.status, context.includes("neuron 시작 훅(prepare)"), context.includes("원천 키(keys.source)가 없어"), hook.stderr.includes("원천 키(keys.source)가 없어")]).toEqual([1, 0, true, true, true]);
  }, 120_000);
  // 정본이 neuron인 조직에서 확인표도 NEURON_KEY도 없으면 원천 키를 찾지 않고 neuron 길이 없다는 까닭으로 멈춘다(선언의 원천으로 돌아가지 않는다, 대화 e2d87d4b7d9755ca36b7 차례 152)
  // @intent rule:org.source-in-neuron@1 rule:neuron.key-no-fallback@1
  it("정본이 neuron인 조직은 neuron 길이 없으면 원천 키를 찾지 않고 그 까닭을 시작 글로 싣는다", () => {
    const { place, env } = bare();
    const plain = spawnSync(process.execPath, [BIN, "prepare"], { cwd: place, encoding: "utf8", env: { ...env, EXAMPLE_ORG_PLAIN: "" } });
    const hook = spawnSync(process.execPath, [BIN, "prepare", "--hook"], { cwd: place, encoding: "utf8", env: { ...env, EXAMPLE_ORG_PLAIN: "" } });
    const context = String(JSON.parse(hook.stdout || "{}").hookSpecificOutput?.additionalContext ?? "");
    expect([plain.status, hook.status, context.includes("원천 정본은 neuron인데 이 문엔 neuron에 닿을 길이 없어요"), context.includes("원천 키(keys.source)가 없어")]).toEqual([1, 0, true, false]);
  }, 120_000);
  // 2026-12-19 자리가 확인표 줄에서 DNA_SOURCE_KEY를 걷자 0.632.0 준비가 원천 키를 요구해 모든 띄우기가 멈췄다(전화 대화 74705c063d9f7ee5c51c): 정본이 neuron이면 프로젝트 목록도 neuron 길로 읽는다
  // @intent rule:org.source-in-neuron@1
  it("확인표를 받은 자리는 원천 키가 없어도 세션 설정의 프로젝트를 neuron 길로 읽으러 간다(원천 키를 요구하지 않는다)", async () => {
    const { place, env } = bare();
    // 확인표 창구는 닫힌 주소: 원천 키를 요구하지 않았다면 neuron 길에서 확인표를 받으러 가다 막힌다
    const closed = createServer();
    await new Promise<void>((ok) => closed.listen(0, "127.0.0.1", ok));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((ok) => closed.close(() => ok()));
    const names = EXAMPLE_ASSEMBLY.phone.env;
    const r = spawnSync(process.execPath, [BIN, "prepare"], { cwd: place, encoding: "utf8", env: { ...env, EXAMPLE_ORG_PLAIN: "", [names.assertionUrl]: `http://127.0.0.1:${port}/assert`, [names.assertionKey]: "seat" } });
    expect([r.status, r.stderr.includes("원천 키(keys.source)가 없어"), r.stderr.includes("fetch failed")]).toEqual([1, false, true]);
  }, 180_000);
});

/**
 * 세울 때 미리 받기(키 자신·바깥 글)는 이 실행이 정한 원천 키로만 묻는다: 정하기 전의 실행 환경에 있는 다른 키(저장소 키)로 키 자신을 묻거나 그 답을 그 키의 사본에 두지 않는다.
 * 2026-11-26 0.454.0이 세션 설정의 키를 정하기 전에 실행 환경의 키로 GET agent/key를 띄웠다(판정 전화 대화 6830421d728ad01276b7)
 * @intent rule:neuron.key-no-fallback@1
 */
describe("미리 받기는 정한 키로만", () => {
  const place = async (answer: (key: string | undefined, url: string) => { status: number; body: unknown }) => {
    const seen: { url: string; key: string | undefined }[] = [], said: string[] = [];
    const server = createServer((q, res) => {
      const auth = q.headers.authorization;
      const key = typeof auth === "string" ? auth.replace(/^Bearer /, "") : (q.headers["x-k"] as string | undefined);
      seen.push({ url: `${q.url}`, key });
      const a = answer(key, `${q.url}`);
      res.writeHead(a.status, { "content-type": "application/json" });
      res.end(JSON.stringify(a.body));
    });
    await new Promise<void>((go) => server.listen(0, "127.0.0.1", go));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-warm-key-")));
    made.push(home);
    const repo = join(home, "repo");
    mkdirSync(join(repo, ".dna"), { recursive: true });
    mkdirSync(join(home, "claude"));
    writeFileSync(join(repo, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(join(repo, "neuron.config.ts"), `export default { project: { name: "demo" }, intent: { source: { origin: "${origin}", docPath: "/d/{id}", header: "x-k", keyEnv: "DOCS_KEY" }, dir: "intents", docs: [{ topic: "demo", doc: "doc-1", layer: "rule" }] } };\n`);
    // 실행 환경에는 저장소 키(DOCS_KEY)가 있고, 세션 설정은 다른 키 자리(SESSION_KEY)를 말한다
    const env = { PATH: process.env.PATH ?? "", HOME: home, NEURON_HOME: join(home, ".dna"), CLAUDE_CONFIG_DIR: join(home, "claude"), NEURON_HARNESS: "claude-code", EXAMPLE_ORG_PLAIN: "1", [ORIGIN_ENV]: origin, DOCS_KEY: "repo-key" };
    const run = (session: object, more: Record<string, string> = {}, args: string[] = []) => new Promise<number | null>((done) => {
      const p = spawn(process.execPath, [BIN, "prepare", ...args], { cwd: repo, env: { ...env, NEURON_SESSION_CONFIG: JSON.stringify(session), ...more } });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.stderr.resume();
      p.on("close", (code) => { said.push(out); done(code); });
    });
    return { seen, said, run, repo, home, env, close: () => { server.closeAllConnections(); server.close(); } };
  };
  const ok = (url: string) => ({ status: 200, body: url.includes("/agent/key") ? { name: "k", daysLeft: 30, access: { madeSpace: { id: "s-1", name: "w" }, spaces: [] } } : { title: "규칙", body: "데모 규칙이에요.\n", revision: 1 } });

  it("세션 설정의 키가 있으면 키 자신도 문서도 그 키로만 묻고 세운다(prepare와 시작 훅)", async () => {
    const p = await place((_k, url) => ok(url));
    try {
      const code = await p.run({ project: "demo", keys: { source: "SESSION_KEY" } }, { SESSION_KEY: "sess" });
      const hook = await p.run({ project: "demo", keys: { source: "SESSION_KEY" } }, { SESSION_KEY: "sess" }, ["--hook"]);
      expect([code, hook, [...new Set(p.seen.map((s) => s.key))], p.seen.some((s) => s.url.includes("/agent/key")), p.seen.some((s) => s.url.includes("doc-1"))]).toEqual([0, 0, ["sess"], true, true]);
    } finally { p.close(); }
  }, 120_000);

  // 세션을 띄우는 자리가 조각마다의 출처를 이 줄에서 읽는다(전화 대화 c057ef44a0e7754f15cf 차례 4)
  it("prepare --json은 stdout 마지막 줄에 지시 파일의 지문과 출처 표를 내고, 멈추면 까닭을 내며 끝 코드는 그대로다", async () => {
    const p = await place((key, url) => (key === "sess" ? ok(url) : { status: 401, body: { error: "unauthorized" } }));
    try {
      const session = { project: "demo", keys: { source: "SESSION_KEY" } };
      const built = await p.run(session, { SESSION_KEY: "sess" }, ["--json"]);
      const raw = readFileSync(join(p.repo, "CLAUDE.local.md"));
      const codes = [built, await p.run(session, { SESSION_KEY: "bad" }, ["--json"])];
      const [good, bad] = p.said.map((t) => JSON.parse(t.trimEnd().split("\n").at(-1)!));
      const file = good.instructions.find((f: { file: string }) => f.file === "CLAUDE.local.md");
      const doc = file.parts.find((x: { id: string }) => x.id === "doc:doc-1");
      expect([codes, good.ok, file.sha256, raw.subarray(doc.start, doc.end).toString().includes("데모 규칙이에요."), bad.ok, typeof bad.why]).toEqual([[0, 1], true, createHash("sha256").update(raw).digest("hex"), true, false, "string"]);
    } finally { p.close(); }
  }, 120_000);

  it("세션 설정의 키가 거절되거나 비면 멈추고, 다른 키로는 아무것도 묻지 않는다", async () => {
    const p = await place((key, url) => (key === "sess" ? { status: 401, body: { error: "unauthorized" } } : ok(url)));
    try {
      const rejected = await p.run({ projectId: "p-1", keys: { source: "SESSION_KEY" } }, { SESSION_KEY: "sess" });
      const empty = await p.run({ projectId: "p-1", keys: { source: "SESSION_KEY" } });
      // 시작 훅도 같은 길이다(멈춰도 세션을 막지 않아 0으로 끝난다)
      const hook = await p.run({ projectId: "p-1", keys: { source: "SESSION_KEY" } }, { SESSION_KEY: "sess" }, ["--hook"]);
      expect([rejected, empty, hook, p.seen.some((s) => s.key === "sess"), p.seen.filter((s) => s.key !== "sess")]).toEqual([1, 1, 0, true, []]);
    } finally { p.close(); }
  }, 120_000);

  // 자리는 일터를 옛 커밋으로 되살리는데 neuron은 최신 판이다: 세션에 내지 않는 모듈의 옛 선언이 세션을 막으면 main을 고쳐도 풀리지 않는다(전화 대화 d6c9ad26d4d62bff983c 차례 1)
  it("걷은 사본 이름(dna-tools/feedback)이 적힌 옛 선언으로도 지시 글을 세우고 0으로 끝난다", async () => {
    const p = await place((_k, url) => ok(url));
    try {
      const file = join(p.repo, "neuron.config.ts");
      writeFileSync(file, readFileSync(file, "utf8").replace('project: { name: "demo" },', 'project: { name: "demo" }, copy: { dir: "lib/copied", paths: ["dna-tools/feedback"] },'));
      expect(readFileSync(file, "utf8")).toContain("dna-tools/feedback");
      expect(await p.run({ project: "demo" })).toBe(0);
      expect(readFileSync(join(p.repo, "CLAUDE.local.md"), "utf8")).toContain("데모 규칙이에요.");
    } finally { p.close(); }
  }, 120_000);

  // 자리가 일터를 그대로 이어 받으라고 하면(keepInstructions) 원천이 바뀌어도 지시 글의 내용·stat을 그대로 둔다(전화 대화 0c15825ed44c7c5593cc 차례 6)
  it("keepInstructions가 있으면 원천이 바뀌어도 지시 글을 그대로 두고, 없으면 새로 쓴다", async () => {
    let rule = "처음 규칙이에요.";
    const p = await place((_k, url) => (url.includes("doc-1") ? { status: 200, body: { title: "규칙", body: rule + "\n", revision: rule.startsWith("바뀐") ? 2 : 1 } } : ok(url)));
    try {
      const file = join(p.repo, "CLAUDE.local.md");
      expect(await p.run({ project: "demo" }, {}, ["--fresh"])).toBe(0);
      const first = readFileSync(file, "utf8");
      const firstStat = statSync(file).mtimeMs;
      rule = "바뀐 규칙이에요.";
      expect(await p.run({ project: "demo", keepInstructions: true }, {}, ["--fresh"])).toBe(0);
      expect([readFileSync(file, "utf8"), statSync(file).mtimeMs]).toEqual([first, firstStat]);
      expect(await p.run({ project: "demo" }, {}, ["--fresh"])).toBe(0);
      expect(readFileSync(file, "utf8")).toContain("바뀐 규칙이에요.");
    } finally { p.close(); }
  }, 120_000);

  // 자리가 일터에 아무것도 쓰지 말라고 하면(keepPlace) 지시 글뿐 아니라 입구 같은 다른 산출물도 내용·stat(mtime·ctime·inode)을 그대로 둔다:
  // run_outside 허락이 일터 지문(ignore된 파일의 stat까지)에 묶여 있다(전화 대화 7005a23f83fbdd1f6637 차례 1)
  it("keepPlace가 있으면 원천이 바뀌고 산출물을 손대 두어도 일터 아래 모든 파일의 내용·stat이 그대로이고, 없으면 다시 쓴다", async () => {
    let rule = "처음 규칙이에요.";
    const p = await place((_k, url) => (url.includes("doc-1") ? { status: 200, body: { title: "규칙", body: rule + "\n", revision: rule.startsWith("바뀐") ? 2 : 1 } } : ok(url)));
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? (d.name === "node_modules" ? [] : walk(join(dir, d.name))) : [join(dir, d.name)]));
    const snap = () => Object.fromEntries(walk(p.repo).sort().map((f) => { const st = statSync(f); return [f, [readFileSync(f, "utf8"), st.mtimeMs, st.ctimeMs, st.ino, st.mode]]; }));
    try {
      expect(await p.run({ project: "demo" }, {}, ["--fresh"])).toBe(0);
      const entry = walk(p.repo).find((f) => f.endsWith("/agent.mjs"))!;
      writeFileSync(entry, readFileSync(entry, "utf8") + "// 손댐\n");
      rule = "바뀐 규칙이에요.";
      const before = snap();
      expect(await p.run({ project: "demo", keepPlace: true }, {}, ["--fresh"])).toBe(0);
      expect(await p.run({ project: "demo", keepPlace: true }, {}, ["--fresh", "--hook"])).toBe(0);
      expect(snap()).toEqual(before);
      expect(await p.run({ project: "demo" }, {}, ["--fresh"])).toBe(0);
      expect([walk(p.repo).some((f) => lstatSync(f).isFile() && readFileSync(f, "utf8").includes("바뀐 규칙이에요.")), readFileSync(entry, "utf8").includes("// 손댐")]).toEqual([true, false]);
    } finally { p.close(); }
  }, 120_000);

  // prepare 다음에 도는 install-hooks와 하네스 시작 훅도 같은 법이다: 하네스마다 일터 아래 모든 것(링크·폴더·.git까지)의 내용·stat이 그대로다
  // (전화 대화 7005a23f83fbdd1f6637 차례 8: Grok 시작 훅이 시작 글 파일을 매번 썼고, 시작 훅의 git status가 .git의 색인을 고쳐 쓸 수 있었다)
  for (const h of harnessIds()) it(`keepPlace가 있으면 ${h} 세션의 prepare → install-hooks → 시작 훅이 일터 아래에 아무것도 쓰지 않고, 없으면 다시 세운다`, async () => {
    let rule = "처음 규칙이에요.";
    const p = await place((_k, url) => (url.includes("doc-1") ? { status: 200, body: { title: "규칙", body: rule + "\n", revision: rule.startsWith("바뀐") ? 2 : 1 } } : ok(url)));
    const env = { ...p.env, GROK_HOME: join(p.home, "grok"), GEMINI_CLI_HOME: join(p.home, "gemini"), PI_CODING_AGENT_DIR: join(p.home, "pi"), CODEX_HOME: join(p.home, "codex"), NEURON_CODEX_SYSTEM_DIR: join(p.home, "etc-codex"), NEURON_CODEX_BIN: CODEX_TRUST, TMPDIR: realpathSync(mkdtempSync(join(tmpdir(), "dna-keep-tmp-"))), NEURON_HARNESS: h, [PACKAGE_DIR_ENV]: join(p.home, "pkg") };
    // 시작 훅의 prepare --hook은 자리 실행기로 받은 꾸러미를 띄운다: 그 꾸러미가 시험 조립의 입구다(레지스트리에 가지 않는다)
    const pkg = join(p.home, "pkg");
    mkdirSync(join(pkg, "bin"), { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: LAUNCH_PACKAGE, version: "0.0.0" }));
    writeFileSync(join(pkg, "bin", "neuron.mjs"), `await import(${JSON.stringify(pathToFileURL(BIN).href)});\n`);
    writeFileSync(env.NEURON_CODEX_SYSTEM_DIR, "시스템 층에는 쓸 수 없음");
    expect(spawnSync("git", ["init", "-q"], { cwd: p.repo }).status).toBe(0);
    const session = (keep: boolean) => JSON.stringify({ project: "demo", harness: h, ...(keep ? { keepPlace: true } : {}) });
    // 가짜 원천이 이 과정 안에 있어서 동기로 부르면 답하지 못한다
    const call = (keep: boolean, args: string[], input = "") => new Promise<[number | null, string]>((done) => {
      const c = spawn(process.execPath, args, { cwd: p.repo, env: { ...env, NEURON_SESSION_CONFIG: session(keep) } });
      let err = "";
      c.stderr.on("data", (d) => (err += d));
      c.stdout.resume();
      c.on("exit", (code) => done([code, err.slice(-400)])); // 시작 훅이 뒤에 띄운 일이 파이프를 쥐고 있어도 기다리지 않는다
      c.stdin.end(input);
    });
    const chain = async (keep: boolean) => [
      await call(keep, [BIN, "prepare", "--fresh"]),
      await call(keep, [join(p.repo, ".neuron", "agent.mjs"), "install-hooks"]),
      await call(keep, [join(env.NEURON_HOME, "dispatch.mjs"), h, "SessionStart"], JSON.stringify({ session_id: `s-${keep}`, cwd: p.repo, hook_event_name: "SessionStart", source: "startup" })),
    ];
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? (d.name === "node_modules" ? [] : [join(dir, d.name), ...walk(join(dir, d.name))]) : [join(dir, d.name)]));
    const snap = () => Object.fromEntries([p.repo, ...walk(p.repo)].sort().map((f) => { const st = lstatSync(f); return [f, [st.isFile() ? readFileSync(f, "utf8") : st.isSymbolicLink() ? readlinkSync(f) : "", st.mtimeMs, st.ctimeMs, st.ino, st.mode]]; }));
    try {
      expect((await chain(false)).map(([code]) => code)).toEqual([0, 0, 0]);
      // 원천이 바뀌고, 입구를 손대고, 세운 링크를 걷어 둔다: 칸이 없으면 셋 다 다시 쓸 것이다
      const entry = join(p.repo, ".neuron", "agent.mjs");
      writeFileSync(entry, readFileSync(entry, "utf8") + "// 손댐\n");
      const links = walk(p.repo).filter((f) => lstatSync(f).isSymbolicLink());
      for (const l of links) rmSync(l);
      rule = "바뀐 규칙이에요.";
      // 띄우는 쪽은 일터 입구를 읽기만 해서 가른다: 이 판 입구는 yes, 표시가 없는 앞 판 입구·입구 없음은 모름(전화 대화 7005a23f83fbdd1f6637 차례 11)
      const text = readFileSync(entry, "utf8");
      expect([keepPlaceReadyOf(text), keepPlaceReadyOf(text.split("\n").filter((l) => !l.includes(KEEP_PLACE_MARK)).join("\n")), keepPlaceReadyOf(null)]).toEqual(["yes", "unknown", "unknown"]);
      await new Promise((r) => setTimeout(r, 20)); // stat 시각이 갈리게
      const before = snap();
      const kept = await chain(true);
      expect(kept.map(([code]) => code), JSON.stringify(kept)).toEqual([0, 0, 0]);
      expect(snap()).toEqual(before);
      expect((await chain(false)).map(([code]) => code)).toEqual([0, 0, 0]);
      expect([walk(p.repo).some((f) => lstatSync(f).isFile() && readFileSync(f, "utf8").includes("바뀐 규칙이에요.")), readFileSync(entry, "utf8").includes("// 손댐"), links.every((l) => lstatSync(l).isSymbolicLink())]).toEqual([true, false, true]);
    } finally {
      p.close();
      // 시작 훅이 뒤에 띄운 일은 시험이 끝난 뒤에도 TMPDIR에 쓸 수 있다: 그 폴더는 시험 폴더 밖에 두고 지우기는 할 수 있을 때만 한다
      try { rmSync(env.TMPDIR, { recursive: true, force: true }); } catch { /* 늦게 쓰는 중이면 OS의 tmp 정리에 맡긴다 */ }
    }
  }, 180_000);
});
