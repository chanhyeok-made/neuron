/**
 * 메모리 데이터베이스: 만든 세션 스크립트를 가짜 원천(행·칸을 기억하는 서버)에 돌려 옮기기·색인·더하기·바꾸기·상한(쌓고 싣는 때에 자르기)을 본다. 그리고 check의 메모리 검사
 * @intent rule:neuron.checks-guard@1 rule:neuron.context-size@1 principle:data.fail-loudly@1
 */
import { FIELDS_COMMAND } from "../../contracts/fields";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bundleBasis, bundleProblems, DREAM_WHY, dreamQueue, foldDue, foldHints, MEMORY_FOLD_AT, MEMORY_MAX, membersOf, memoryIndex, memoryLine, sameFact, similarFact } from "../../contracts/memory";
import type { NeuronConfig } from "../domain/config";
import type { Facts } from "../domain/facts";
import { MIGRATE_COMMAND, memoryNeeds, sessionModule } from "./session";
import { START_LEDGER_ENV, startWasteOf } from "../../contracts/start-waste";
import { HOOK_DEADLINE_ENV } from "../domain/hook-io";
import { memoryCopyName } from "../domain/session-start";
import { BLOCKED_LOG, SNAPSHOT_DIR } from "../domain/source-snapshot";
import { snapshotScope } from "../adapters/snapshot";
import { assembly } from "../../assembly";
import { ORG } from "../../contracts/org";
import { NO_DRAW } from "../domain/neuron-draw";
// neuron 없는 조직의 스크립트(선언의 원천 길을 재는 시험): 조직에 neuron이 있으면 스크립트는 neuron 길만 쓴다
const NEURON_DRAW = /"draw":\{[^{}]*\}/, NO_NEURON = '"draw":null';

const DB = "52f2af86-a319-4ae4-8dd3-f709747afad2";
const source = { origin: "http://127.0.0.1:1", originEnv: "SESSION_TEST_ORIGIN", docPath: "/agent/docs/{id}", header: "x-key", keyEnv: "SESSION_TEST_KEY" };
const config: NeuronConfig = { project: { name: "svc" }, intent: { source, dir: "intents", docs: [] } as never, session: { memory: { doc: DB } } };

type Row = { id: string; title: string; body: string; values: Record<string, string | string[]> };
/** 가짜 원천: 칸(id·선택지 id)과 행을 기억한다. 값은 원천처럼 칸 id → 값(선택은 선택지 id)으로 낸다 */
function fakeSource() {
  const st = { body: "", revision: 1, fields: [] as { id: string; name: string; type: string; options: { id: string; name: string }[] }[], rows: [] as Row[], seq: 0, calls: [] as string[], page: 0, junk: [] as unknown[], delay: 0, rowsStatus: 0, docDelay: 0, answered: [] as string[], stamps: false };
  const byName = (name: string) => st.fields.find((f) => f.name === name);
  const toIds = (values: Record<string, string | string[]>) => Object.fromEntries(Object.entries(values).map(([k, v]) => { const f = byName(k)!; return [f.id, f.type === "select" ? f.options.find((o) => o.name === v)!.id : v]; }));
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const ch of req) raw += ch;
    const body = raw ? JSON.parse(raw) : {};
    const url = req.url!.split("?")[0]!;
    const where = new URL(req.url!, "http://x").searchParams.get("where");
    const children = new URL(req.url!, "http://x").searchParams.get("children");
    st.calls.push(`${req.method} ${url}${where ? ` where=${where}` : ""}${children ? ` children=${children}` : ""}`);
    const json = (x: unknown) => res.end(JSON.stringify(x));
    // docDelay: 문서 답을 늦춘다. answered: 답한 차례(문서 답 전에 행을 물었나를 본다)
    if (req.method === "GET" && url === `/api/v1/docs/${DB}`) { if (st.docDelay) await new Promise((r) => setTimeout(r, st.docDelay)); st.answered.push(`doc after ${st.calls.length} calls`); }
    if (req.method === "GET" && url === `/api/v1/docs/${DB}`) return json({ body: st.body, revision: st.revision, ...(st.fields.length ? { database: { fields: st.fields } } : {}) });
    // stamps: 원천처럼 바뀌었나 표를 낸다(본문·칸·행 값이 바뀌면 달라진다). 끄면 그 길이 없는 원천(404)
    if (req.method === "GET" && url === "/api/v1/agent/doc-revisions" && st.stamps) return json({ docs: [{ id: DB, stamp: JSON.stringify([st.body, st.fields, st.rows]) }] });
    // where(칸 이름 → 선택지 이름)는 원천처럼 그 값인 행만 낸다
    const match = (r: Row) => Object.entries(where ? (JSON.parse(where) as Record<string, string>) : {}).every(([k, v]) => { const f = byName(k); return !!f && r.values[f.id] === (f.type === "select" ? f.options.find((o) => o.name === v)?.id : v); });
    // page를 주면 쪽으로 나누고, 원천(2026-11-15 기본 원천)처럼 커서가 경계를 포함해 앞 쪽의 마지막 행을 다음 쪽 첫 행으로 또 준다
    if (req.method === "GET" && url === `/api/v1/docs/${DB}/rows`) {
      // delay: 쪽마다 늦게 답한다(원천이 잠깐 느린 때), rowsStatus: 행 답을 그 상태로(키·권한 실패 등)
      if (st.delay) await new Promise((r) => setTimeout(r, st.delay));
      if (st.rowsStatus) { res.statusCode = st.rowsStatus; return res.end(); }
      const all = st.rows.filter(match).map((r) => ({ id: r.id, title: r.title, values: r.values }));
      if (!st.page) return json({ rows: [...all, ...st.junk], next: null });
      const from = Number(new URL(req.url!, "http://x").searchParams.get("cursor") ?? 0);
      const to = from + st.page;
      return json({ rows: all.slice(from, to), next: to < all.length ? String(to - 1) : null });
    }
    // 칸 두기는 원천처럼: 준 칸만 더하고 다른 칸은 그대로, id 없이 준 칸은 새 칸이라 이미 있는 이름이면 422 duplicate_name(2026-11-07 실제 원천에서 확인). 관계 칸은 대상이 이미 데이터베이스여야 받는다
    if (req.method === "PUT" && url === `/api/v1/docs/${DB}/fields`) {
      for (const f of body.fields as { id?: string; name: string; type: string; options?: { name: string }[]; target?: string }[]) {
        if (f.type === "relation" && (!st.fields.length || f.target !== DB)) { res.statusCode = 400; return json({ error: "relation target must be a database" }); }
        if (!f.id && st.fields.some((x) => x.name === f.name)) { res.statusCode = 422; return json({ error: "field_invalid", problems: [{ name: f.name, reason: "duplicate_name" }] }); }
        const i = st.fields.findIndex((x) => x.id === f.id), n = i < 0 ? st.fields.length : i;
        const made = { id: `f${n}`, name: f.name, type: f.type, options: (f.options ?? []).map((o, j) => ({ id: `o${n}${j}`, name: o.name })) };
        if (i < 0) st.fields.push(made); else st.fields[i] = made;
      }
      return json({ fields: st.fields });
    }
    if (req.method === "PATCH" && url === `/api/v1/docs/${DB}`) { st.body = body.body; st.revision++; return json({}); }
    if (req.method === "POST" && url === "/api/v1/docs") { const id = `${String(++st.seq).padStart(8, "0")}-row`; st.rows.push({ id, title: body.title, body: body.body, values: toIds(body.values) }); return json({ id }); }
    const one = url.match(/^\/api\/v1\/docs\/([^/]+)$/), row = one ? st.rows.find((x) => x.id === one[1]) : undefined;
    if (req.method === "GET" && row) return json({ title: row.title, body: row.body, revision: 1 });
    if (req.method === "PATCH" && row) { if (typeof body.title === "string") row.title = body.title; return json({}); }
    const m = url.match(/^\/api\/v1\/docs\/([^/]+)\/values$/);
    if (req.method === "PATCH" && m) { const r = st.rows.find((x) => x.id === m[1])!; Object.assign(r.values, toIds(body.values)); return json({}); }
    res.statusCode = 404;
    res.end();
  });
  return { st, server };
}
type Source = ReturnType<typeof fakeSource>["st"];
/** 원천 상태를 떠 두고 시험마다 되돌린다: 시험 하나가 앞 시험이 남긴 상태에 기대지 않게 한다.
 * 2026-11-16 섞은 차례(vitest --sequence.shuffle)로 돌리니 이 파일에서 13개가 깨졌다(전화 대화 49cbde319d61c7834fad, 기준 "홀로 못 선다") */
const keep = (st: Source) => structuredClone({ ...st, calls: [] as string[] });
const restore = (st: Source, kept: Source) => { Object.assign(st, structuredClone(kept)); };

describe("닮은 줄은 버리지 않는다(만든 세션 스크립트, review F24)", () => {
  const { st, server } = fakeSource();
  let origin = "";
  const dir = mkdtempSync(join(tmpdir(), "dna-memnear-"));
  const script = join(dir, "session.mjs");
  writeFileSync(script, sessionModule.contribute(config, { secrets: {} } as never).edits![0]!.next(null).replace(NEURON_DRAW, NO_NEURON));
  const run = (...args: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => {
    const p = spawn(process.execPath, [script, ...args], { env: { PATH: process.env.PATH ?? "", NEURON_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => done({ code: code ?? 1, out, err }));
  });
  const blank = keep(st);
  const body = "소개\n\n- 주소는 a-b.example\n- 주소는 ab.example\n- 주소는 ab.example. (2026-11-03)";
  let migrated = blank;
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    st.body = body;
    expect((await run("migrate")).code).toBe(0);
    migrated = keep(st);
  });
  beforeEach(() => restore(st, migrated));
  afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

  it("migrate: 닮았지만 같지 않은 줄도 행으로 옮기고, 같은 줄만 한 번으로 접는다. 글엔 소개만", async () => {
    restore(st, blank);
    st.body = body;
    const r = await run("migrate");
    expect(r.code, r.err).toBe(0);
    expect(st.rows.map((x) => x.title)).toEqual(["주소는 a-b.example", "주소는 ab.example"]);
    expect(st.body).toBe("소개");
  });
  it("remember: 닮은 줄이 있으면 더하지 않고 묻는다(이미 있다고 하지 않는다). --distinct면 더한다", async () => {
    const near = await run("remember", "주소는 a.b-example");
    expect(near.code).not.toBe(0);
    expect(near.err).toContain("닮은 줄이 있어요");
    expect(st.rows).toHaveLength(2);
    expect((await run("remember", "--distinct", "주소는 a.b-example")).code).toBe(0);
    expect(st.rows.map((x) => x.title)).toContain("주소는 a.b-example");
  });
  it("remember: --help와 모르는 옵션은 사실로 저장하지 않고 쓰는 법을 낸다. 옵션 이름이 든 사실은 한 인자로 주면 저장한다", async () => {
    const before = st.rows.length;
    for (const args of [["--help"], ["--replace", "00000001", "오타로 잃을 뻔한 사실"]]) {
      const r = await run("remember", ...args);
      expect(r.code).toBe(1);
      expect(r.err).toContain("remember [--replaces <행 id>]");
    }
    expect(st.rows).toHaveLength(before);
    expect((await run("remember", "검사는 --help 없이도 옵션을 알려요")).code).toBe(0);
    expect(st.rows).toHaveLength(before + 1);
  });
});

describe("메모리 데이터베이스(만든 세션 스크립트)", () => {
  const { st, server } = fakeSource();
  let origin = "";
  const dir = mkdtempSync(join(tmpdir(), "dna-memdb-"));
  const script = join(dir, "session.mjs");
  writeFileSync(script, sessionModule.contribute(config, { secrets: {} } as never).edits![0]!.next(null).replace(NEURON_DRAW, NO_NEURON));
  const run = (...args: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => {
    const p = spawn(process.execPath, [script, ...args], { env: { PATH: process.env.PATH ?? "", NEURON_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => done({ code: code ?? 1, out, err }));
  });
  const live = () => st.rows.filter((r) => r.values.f1 !== "o11");
  // 시험마다 옮긴 뒤의 원천(행 셋: 00000001 배포는 Vercel, 키는 금고에, 날짜 없는 사실)에서 시작한다
  const blank = keep(st);
  const body = "세션들이 같이 보는 사실이에요.\n\n- 배포는 Vercel (2026-11-02)\n- 키는 금고에 (2026-11-03)\n- 날짜 없는 사실";
  let migrated = blank;
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    st.body = body;
    expect((await run("migrate")).code).toBe(0);
    migrated = keep(st);
  });
  beforeEach(() => restore(st, migrated));
  afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

  it("migrate: 문서의 목록 줄을 날짜와 함께 행으로 옮기고 글엔 소개만 남긴다. 다시 돌려도 같다", async () => {
    restore(st, blank);
    st.body = body;
    const r = await run("migrate");
    expect(r.code, r.err).toBe(0);
    expect(st.fields.map((f) => f.name)).toEqual(["날짜", "상태", "생성시각", "종류", "확인", "근거", "확인한 날", "요약 근거", "묶는 것"]);
    expect(st.rows.map((x) => [x.title, x.values.f0 ?? ""])).toEqual([["배포는 Vercel", "2026-11-02"], ["키는 금고에", "2026-11-03"], ["날짜 없는 사실", ""]]);
    expect(st.body).toBe("세션들이 같이 보는 사실이에요.");
    expect((await run("migrate")).code).toBe(0);
    expect(st.rows).toHaveLength(3);
  });
  it("start: 소개와 쓰는 중인 행의 색인(날짜, 행 id 앞 8자)을 싣는다", async () => {
    const ctx = JSON.parse((await run("start")).out).hookSpecificOutput.additionalContext as string;
    expect(ctx).toContain("세션들이 같이 보는 사실이에요.");
    expect(ctx).toContain("- 배포는 Vercel (2026-11-02, 00000001)");
    expect(ctx).not.toContain("migrate");
  });
  it("remember: 같은 사실은 더하지 않고, 새 사실은 행으로, --replaces는 옛 행을 지우지 않고 대체됨으로 둔다", async () => {
    expect((await run("remember", "배포는", "vercel.")).out).toContain("이미 있어요");
    expect(st.rows).toHaveLength(3);
    expect((await run("remember", "CI는 하루 두 번 새 판을 받아요")).code).toBe(0);
    expect(st.rows).toHaveLength(4);
    const r = await run("remember", "--replaces", "00000001", "배포는 Vercel, 루트는 apps/web");
    expect(r.code, r.err).toBe(0);
    expect(st.rows).toHaveLength(5);
    expect(live().map((x) => x.title)).not.toContain("배포는 Vercel");
    st.calls.length = 0;
    const ctx = JSON.parse((await run("start")).out).hookSpecificOutput.additionalContext as string;
    expect(ctx).not.toContain("(2026-11-02, 00000001)");
    expect(ctx).toContain("배포는 Vercel, 루트는 apps/web");
    // 시작 글은 쓰는 중인 행만 원천에 묻는다: 대체된 행은 받지도 않는다(2026-11-15 대체된 53행을 시작마다 받았다)
    expect(st.calls.filter((x) => x.includes("/rows"))).toEqual([`GET /api/v1/docs/${DB}/rows where={"상태":"쓰는 중"}`]);
    // 메모리 문서는 하위 목록 없이 받는다(읽는 길의 쿼리), 행 길에는 그 쿼리를 싣지 않는다(2026-11-15 children 38KB)
    expect(st.calls.filter((x) => x.startsWith(`GET /api/v1/docs/${DB}`) && !x.includes("/rows"))).toEqual([`GET /api/v1/docs/${DB} children=false`]);
  });
  it("remember --tags: 저장한 새 행 id와 태그를 neuron 명령(learn tag)에 넘긴다. 태그가 안 달려도 사실은 저장돼 있고, 다시 할 명령을 알린다", async () => {
    const repo = join(dir, "repo"), placed = join(repo, ".neuron/session/session.mjs"), log = join(repo, "called");
    mkdirSync(join(repo, ".neuron/session"), { recursive: true });
    writeFileSync(placed, readFileSync(script));
    const cli = (code: number) => writeFileSync(join(repo, ".neuron/neuron.mjs"), `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2))); ${code ? 'console.error("분류 표에 없는 태그"); process.exit(1)' : 'console.log("태그를 달았어요")'}`);
    const at = (...args: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => {
      const p = spawn(process.execPath, [placed, ...args], { env: { PATH: process.env.PATH ?? "", NEURON_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" }, stdio: ["ignore", "pipe", "pipe"] });
      let out = "", err = "";
      p.stdout.on("data", (d) => { out += d; });
      p.stderr.on("data", (d) => { err += d; });
      p.on("close", (code) => done({ code: code ?? 1, out, err }));
    });
    cli(0);
    const ok = await at("remember", "시뮬레이터는 하나만 띄운다", "--tags", "ios, 시험");
    expect(ok.code, ok.err).toBe(0);
    expect(JSON.parse(readFileSync(log, "utf8"))).toEqual(["learn", "tag", "00000004-row", "ios, 시험"]);
    expect(st.rows.at(-1)!.title).toBe("시뮬레이터는 하나만 띄운다");
    expect(ok.out).toContain("태그를 달았어요");
    cli(1);
    const no = await at("remember", "인증서는 해마다 바꾼다", "--tags", "없는말");
    expect(no.code).toBe(1);
    expect(st.rows.at(-1)!.title).toBe("인증서는 해마다 바꾼다");
    expect(no.err).toContain("사실은 저장했지만 태그를 달지 못했어요: 분류 표에 없는 태그");
    expect(no.err).toContain('learn tag 00000005 "없는말"');
  });
  it("쪽 경계에서 같은 행이 또 와도 한 번만 싣고, 그 행을 가리켜 show·--replaces할 수 있다", async () => {
    // 2026-11-15 기본 원천의 커서가 경계를 포함해 200행 넘는 메모리에서 한 줄이 두 번 실렸다(전화 대화 c6dcf89b4f9210df1c0c 차례 17)
    st.page = 2;
    try {
      const all = JSON.parse((await run("start")).out).hookSpecificOutput.additionalContext as string;
      const lines = all.split("\n").filter((l) => l.startsWith("- "));
      expect(lines.length).toBe(new Set(lines).size);
      expect(lines.length).toBe(live().length);
      const id = live()[1]!.id.slice(0, 8);
      expect((await run("show", id)).out).not.toContain("여럿에 맞아요");
      const r = await run("remember", "--replaces", id, "쪽 경계의 행을 바꾼 사실");
      expect(r.code, r.err).toBe(0);
    } finally {
      st.page = 0;
    }
  });
  it("start: 원천 답의 행 가운데 모양이 다른 것(null·id 없음·id가 글자 아님)은 그것만 빼고 센 수를 밝히고, 나머지 메모리는 싣는다", async () => {
    // 2026-11-16 전수 점검(전화 대화 af7d30a7d4b5e984a4e8): null 행 하나가 던져 시작 글이 통째로 빠지고 아무 말도 남지 않았다
    st.junk = [null, { title: "id 없음" }, { id: 5, title: "숫자 id" }, "글자"];
    try {
      const r = await run("start");
      expect(r.code, r.err).toBe(0);
      const ctx = JSON.parse(r.out).hookSpecificOutput.additionalContext as string;
      expect(ctx).toContain("세션들이 같이 보는 사실이에요.");
      expect(ctx).toContain("모양이 다른 행 4개는 싣지 않았어요");
      expect(ctx).not.toContain("id 없음");
    } finally {
      st.junk = [];
    }
  });
  it("start: 자리 입구가 기록 파일(START_LEDGER_ENV)을 주면 받은 메모리 문서·대체된 행 수·색인 글자 수·실은 바이트를 한 줄씩 남긴다(본문은 남기지 않는다)", async () => {
    const at = join(dir, "start-ledger.jsonl");
    writeFileSync(at, "");
    const out = await new Promise<string>((done) => {
      const p = spawn(process.execPath, [script, "start"], { env: { PATH: process.env.PATH ?? "", NEURON_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", [START_LEDGER_ENV]: at }, stdio: ["ignore", "pipe", "ignore"] });
      let o = "";
      p.stdout.on("data", (d) => { o += d; });
      p.on("close", () => done(o));
    });
    const ctx = JSON.parse(out).hookSpecificOutput.additionalContext as string;
    const lines = readFileSync(at, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    // where를 아는 원천은 대체된 행을 내지 않는다(0). 색인·바이트는 실은 몫과 맞는다
    // neuron 없는 조직은 선언의 원천으로 읽는다(돌아감이 아니라 까닭이 없다)
    expect(lines[0]).toEqual({ doc: DB, via: "now", superseded: 0 });
    const memory = lines.find((l) => "memory" in l).memory as number;
    expect([lines.some((l) => l.index > 0), memory > 0, memory <= new TextEncoder().encode(ctx).length]).toEqual([true, true, true]);
    expect(readFileSync(at, "utf8")).not.toContain("Vercel");
    // 대체된 행까지 내는 원천(where를 모르는 옛 원천)이면 그 수가 드러난다
    const w = startWasteOf(ctx, readFileSync(at, "utf8") + JSON.stringify({ doc: DB, superseded: 3 }) + "\n", DB);
    expect([w.memory_reads, w.superseded_rows]).toEqual([2, 3]);
    // 기록 파일이 없으면 아무것도 쓰지 않는다
    rmSync(at);
    await run("start");
    expect(existsSync(at)).toBe(false);
  });
  it("상한: 넘어도 버리지 않고 더한다. start는 최근 줄부터 상한까지 싣고 뺀 줄 수와 보는 길(list)을 밝힌다", async () => {
    // 상한을 한참 넘게 쌓는다: 넘은 뒤에도 거절하지 않는다(2026-11-12 제보 f3d86a89: 거절된 사실을 세션이 적은 줄 알았다)
    // 스크립트로는 처음과 끝(상한을 넘은 뒤)만 더하고, 사이 23줄은 처음 행 모양 그대로 원천에 둔다(스크립트를 25번 띄우면 18초, 2026-11-16 시험 시간 측정)
    const fact = (i: number) => `사실 ${i} ${"가나다라마바사아자차".repeat(15)}${i}`;
    const first = await run("remember", fact(0));
    expect(first.code, first.err).toBe(0);
    const shape = st.rows.at(-1)!;
    expect(shape.title).toBe(fact(0));
    for (let i = 1; i < 24; i++) st.rows.push({ ...shape, id: `${String(++st.seq).padStart(8, "0")}-row`, title: fact(i), values: { ...shape.values } });
    const last = await run("remember", fact(24));
    expect(last.code, last.err).toBe(0);
    expect(last.out).toContain("메모리 빚");
    expect(live().filter((x) => x.title.startsWith("사실 "))).toHaveLength(25);
    const ctx = JSON.parse((await run("start")).out).hookSpecificOutput.additionalContext as string;
    expect(ctx.length).toBeLessThanOrEqual(MEMORY_MAX + 400);
    // 가장 늦게 더한 사실은 실리고, 가장 오래된 것은 빠진다. 빠졌다고 밝힌다
    expect(ctx).toContain("사실 24 ");
    expect(ctx).not.toContain("세션들이 같이 보는 사실이에요.\n\n- 키는 금고에");
    expect(ctx).toMatch(/오래된 줄 \d+개를 싣지 않았어요/);
    expect(ctx).toContain("list");
    // list는 자르지 않고 다 낸다
    const all = await run("list");
    expect(all.code, all.err).toBe(0);
    expect(all.out).toContain("키는 금고에");
    expect(all.out).toContain("사실 0 ");
    expect(all.out).toContain("사실 24 ");
    // 바꾸기도 상한과 상관없이 된다(제보 584e0174)
    const [a, b] = live().slice(-2);
    const r = await run("remember", "--replaces", a!.id, "--replaces", b!.id, "두 사실을 합친 한 줄");
    expect(r.code, r.err).toBe(0);
    expect(live().map((x) => x.title)).toEqual(expect.arrayContaining(["두 사실을 합친 한 줄"]));
    expect(live().map((x) => x.id)).not.toContain(a!.id);
    expect(live().map((x) => x.id)).not.toContain(b!.id);
    // 묶어도 넘치면 넘친 크기를 그대로 낸다: 실린 글(상한에서 자른 것)의 길이를 내면 늘 상한 아래로 보여 빚을 놓친다(2026-11-16 돌아보기: bundle 2827자, dream 3371자)
    const two = live().filter((x) => x.title.startsWith("사실 ")).slice(0, 2).map((x) => x.id.slice(0, 8));
    const folded = await run("bundle", "사실 둘 묶음", ...two);
    expect(folded.code, folded.err).toBe(0);
    expect(Number(/색인 (\d+)\//.exec(folded.out)?.[1])).toBeGreaterThan(MEMORY_MAX);
    expect(folded.out).toContain("메모리 빚");
  });
});

// 2026-11-16 한 소비 저장소: 원천이 잠깐 느릴 때 메모리가 큰 프로젝트의 시작 훅이 메모리를 통째로 빼먹었다(14.1초, 어느 부름이 느렸는지 몰랐다, 전화 대화 603ec877b05d4bd330cb 차례 1)
describe("시작 훅의 메모리 기한과 사본(만든 세션 스크립트)", () => {
  const { st, server } = fakeSource();
  let origin = "";
  const dir = mkdtempSync(join(tmpdir(), "dna-memcopy-"));
  const script = join(dir, "session.mjs");
  writeFileSync(script, sessionModule.contribute(config, { secrets: {} } as never).edits![0]!.next(null).replace(NEURON_DRAW, NO_NEURON));
  const run = (args: string[], env: Record<string, string> = {}) => new Promise<{ code: number; out: string; err: string }>((done) => {
    const p = spawn(process.execPath, [script, ...args], { env: { PATH: process.env.PATH ?? "", SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", NEURON_HOME: join(dir, "home"), ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => done({ code: code ?? 1, out, err }));
  });
  const ctxOf = (r: { out: string }) => JSON.parse(r.out).hookSpecificOutput.additionalContext as string;
  // neuron 명령의 원천 사본과 같은 자리(주소·키마다)
  const place = (home = join(dir, "home")) => join(home, SNAPSHOT_DIR, snapshotScope(origin, "k"));
  const copyAt = (home?: string) => (JSON.parse(readFileSync(join(place(home), memoryCopyName(DB)), "utf8")) as { at: number }).at;
  // 사본을 기대는 시험은 제 기기 자리(NEURON_HOME)에 먼저 받아 둔다: 앞 시험이 둔 사본이나 앞 시험이 떼어 낸 자식에 기대지 않는다
  const ownCopy = async (name: string) => {
    const home = join(dir, name);
    expect(ctxOf(await run(["start"], { NEURON_HOME: home }))).toContain("- 사실 8");
    return home;
  };
  // 훅 기한: 지금부터 7초 뒤(남길 몫 5초를 빼면 원천을 2초만 기다린다)
  const deadline = () => ({ [HOOK_DEADLINE_ENV]: String(Date.now() + 7_000) });
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    st.body = "소개\n\n" + Array.from({ length: 9 }, (_, i) => `- 사실 ${i}`).join("\n");
    expect((await run(["migrate"])).code).toBe(0);
    st.page = 2; // 9행을 2행씩: 다섯 쪽
  });
  beforeEach(() => { st.delay = 0; st.rowsStatus = 0; st.docDelay = 0; });
  afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

  it("받으면 이 기기의 사본 자리(dna 명령과 같은 자리)에 둔다", async () => {
    const r = await run(["start"]);
    expect(ctxOf(r)).toContain("- 사실 8");
    expect(existsSync(join(place(), memoryCopyName(DB)))).toBe(true);
  });
  it("지난 사본이 데이터베이스면 첫 쪽을 문서와 함께 묻고(문서 답을 기다리지 않는다), 사본이 없으면 문서를 본 뒤에 묻는다(2026-11-30 대화 56be89deb4e207daa3f5 차례 50)", async () => {
    const order = async (home: string) => {
      st.docDelay = 300;
      st.calls.length = 0;
      st.answered.length = 0;
      expect(ctxOf(await run(["start"], { NEURON_HOME: home }))).toContain("- 사실 8");
      return st.answered[0];
    };
    // 문서 답 앞에 표(이 원천은 모른다: 404)·문서·첫 쪽, 세 부름이 와 있다
    expect(await order(await ownCopy("home-ahead"))).toBe("doc after 3 calls");
    // 처음 받는 기기: 문서 하나만 묻고 답을 기다린다
    expect(await order(join(dir, "home-first"))).toBe("doc after 1 calls");
  });
  it("원천이 느리면 쪽이 몇이든 기한까지만 기다리고, 사본을 언제 것인지 밝혀 싣고, 부름마다 걸린 때를 글과 막힘 기록에 남긴다", async () => {
    const home = await ownCopy("home-slow");
    st.delay = 800;
    const r = await run(["start"], { ...deadline(), NEURON_HOME: home });
    st.delay = 0;
    const ctx = ctxOf(r);
    // 다섯 쪽을 다 기다리면 4초가 걸린다: 기한(2초)에서 멈춘다. 보통 셋째 쪽(1.6~2.4초)에서 끊기지만, 기계가 한 부름에서 멈추면 더 앞에서 끊긴다(2026-12-28 PR 1033 CI: 1쪽에서 3.0초). 몇째인지도 걸린 시간도 보지 않고, 다섯째 쪽까지 못 가고 끊긴 것만 본다(아래 부름 줄)
    expect(r.code).toBe(0);
    expect(ctx).toContain("- 사실 8");
    expect(ctx).toMatch(/이 기기의 사본\(\d+초 전에 받은 것\)을 실었어요/);
    expect(ctx).toMatch(/부름: (표 \d+\.\d초(\([^)]*\))? · )?문서 \d+\.\d초 · 행 1쪽 \d+\.\d초( · 행 [2-4]쪽 \d+\.\d초)*\((연결 안 됨|기한이 다 돼)/);
    const log = readFileSync(join(place(home), BLOCKED_LOG), "utf8");
    expect(log).toContain(`session start\t${DB}\t`);
    expect(log).toContain("행 1쪽");
  }, 15_000);
  it("사본으로 실었으면 훅 뒤에 떼어 낸 자식이 원천에서 다시 받아 사본을 고친다", async () => {
    const home = await ownCopy("home-refresh");
    const before = copyAt(home);
    st.delay = 700;
    await run(["start"], { ...deadline(), NEURON_HOME: home });
    st.delay = 0;
    const until = Date.now() + 8_000;
    while (copyAt(home) === before && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
    expect(copyAt(home)).toBeGreaterThan(before);
  }, 15_000);
  it("사본이 없으면 받지 못했다고 싣고 부름을 밝힌다", async () => {
    st.delay = 700;
    const r = await run(["start"], { ...deadline(), NEURON_HOME: join(dir, "empty") });
    st.delay = 0;
    const ctx = ctxOf(r);
    expect(ctx).toContain("받지 못했어요");
    expect(ctx).toContain("이 기기에 지난 사본도 없어요");
    expect(ctx).toContain("부름: 문서");
    expect(ctx).not.toContain("- 사실 8");
  }, 15_000);
  it("원천이 바뀌었나를 알려 주면 표를 먼저 묻고, 사본의 표와 같으면 행 쪽을 받지 않는다. 바뀌면 다시 받는다(2026-11-30 대화 56be89deb4e207daa3f5 차례 60)", async () => {
    st.stamps = true;
    try {
      const home = await ownCopy("home-stamp");
      const rowsAsked = async () => {
        st.calls.length = 0;
        const ctx = ctxOf(await run(["start"], { NEURON_HOME: home }));
        return { ctx, rows: st.calls.filter((x) => x.includes("/rows")).length, stamps: st.calls.filter((x) => x.includes("doc-revisions")).length };
      };
      // 표 없는 사본: 표를 묻고 모든 쪽을 받아 표와 함께 둔다
      const first = await rowsAsked();
      expect(first.stamps).toBe(1);
      expect(first.rows).toBeGreaterThan(1);
      // 표가 같다: 표 하나만 묻고 사본으로 싣는다
      const same = await rowsAsked();
      expect(same).toMatchObject({ rows: 0, stamps: 1 });
      expect(same.ctx).toContain("- 사실 8");
      // 행이 바뀌었다: 다시 받아 새 줄을 싣는다
      expect((await run(["remember", "표 시험 새 사실"], { NEURON_HOME: home })).code).toBe(0);
      const changed = await rowsAsked();
      expect(changed.rows).toBeGreaterThan(0);
      expect(changed.ctx).toContain("표 시험 새 사실");
    } finally {
      st.stamps = false;
      st.rows = st.rows.filter((r) => r.title !== "표 시험 새 사실");
    }
  });
  it("키·권한 실패(401)는 사본으로 덮지 않는다(rule:neuron.key-no-fallback)", async () => {
    st.rowsStatus = 401;
    const r = await run(["start"]);
    st.rowsStatus = 0;
    const ctx = ctxOf(r);
    expect(ctx).toContain("받지 못했어요(HTTP 401");
    expect(ctx).not.toContain("- 사실 8");
  });
});

describe("메모리 묶음(만든 세션 스크립트): 사실은 그대로 두고 묶음 한 줄로 접는다", () => {
  const { st, server } = fakeSource();
  let origin = "";
  const dir = mkdtempSync(join(tmpdir(), "dna-membundle-"));
  const script = join(dir, "session.mjs");
  writeFileSync(script, sessionModule.contribute(config, { secrets: {} } as never).edits![0]!.next(null).replace(NEURON_DRAW, NO_NEURON));
  /** stdin이 있으면 훅 입력으로 준다(없으면 닫는다) */
  const runInput = (extra: Record<string, string>, stdin: string | null, ...args: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => {
    const p = spawn(process.execPath, [script, ...args], { env: { PATH: process.env.PATH ?? "", NEURON_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", ...extra }, stdio: [stdin === null ? "ignore" : "pipe", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout!.on("data", (d) => { out += d; });
    p.stderr!.on("data", (d) => { err += d; });
    if (stdin !== null) p.stdin!.end(stdin);
    p.on("close", (code) => done({ code: code ?? 1, out, err }));
  });
  const runWith = (extra: Record<string, string>, ...args: string[]) => runInput(extra, null, ...args);
  const run = (...args: string[]) => runWith({}, ...args);
  const start = async () => JSON.parse((await run("start")).out).hookSpecificOutput.additionalContext as string;
  // 옛 판 메모리(칸 셋, 사실 넷). 시험은 이것을 옮긴 뒤(migrated)나, 거기서 사실 1~3을 묶은 뒤(bundled)에서 시작한다
  const old = () => {
    st.fields = [{ id: "f0", name: "날짜", type: "date", options: [] }, { id: "f1", name: "상태", type: "select", options: [{ id: "o10", name: "쓰는 중" }, { id: "o11", name: "대체됨" }] }, { id: "f2", name: "생성시각", type: "created_time", options: [] }];
    st.body = "소개";
    st.rows = [1, 2, 3, 4].map((n) => ({ id: `0000000${n}-row`, title: `클라우드 사실 ${n}`, body: "", values: { f0: "2026-11-0" + n, f1: "o10" } }));
    st.seq = 4;
  };
  // 색인이 상한·물금을 넘게 긴 사실 40줄을 더한다
  const overflow = () => { for (let i = 0; i < 40; i++) st.rows.push({ id: `9${String(i).padStart(7, "0")}-row`, title: "가".repeat(80) + i, body: "", values: { f1: "o10" } }); };
  let migrated = keep(st), bundled = migrated;
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    old();
    expect((await run("migrate")).code).toBe(0);
    migrated = keep(st);
    expect((await run("bundle", "클라우드 환경: 사실 셋 요약", "00000001", "00000002", "00000003")).code).toBe(0);
    bundled = keep(st);
  });
  beforeEach(() => restore(st, migrated));
  afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

  it("옛 판 메모리(칸 셋)에 migrate가 종류·묶는 것을 더한다: 관계 칸은 뒤에, 자기를 가리켜서. 사실 행은 그대로", async () => {
    old();
    const r = await run("migrate");
    expect(r.code, r.err).toBe(0);
    expect(st.fields.map((f) => f.name)).toEqual(["날짜", "상태", "생성시각", "종류", "확인", "근거", "확인한 날", "요약 근거", "묶는 것"]);
    expect(st.calls.filter((c) => c.startsWith("PUT"))).toHaveLength(2);
    expect(st.rows).toHaveLength(4);
    expect((await run("migrate")).code).toBe(0);
    expect(st.calls.filter((c) => c.startsWith("PUT"))).toHaveLength(2);
  });

  it("bundle: 사실 여럿을 묶음 한 줄로 접는다. 시작 글엔 묶음 한 줄만, show로 펼친다. 사실 하나는 묶음 하나에만", async () => {
    expect((await run("bundle", "클라우드 하나", "00000001")).code).toBe(1);
    const r = await run("bundle", "클라우드 환경: 사실 셋 요약", "00000001", "00000002", "00000003");
    expect(r.code, r.err).toBe(0);
    const b = st.rows.at(-1)!;
    expect(b.title).toBe("클라우드 환경: 사실 셋 요약");
    expect(membersOf({ id: b.id, title: b.title, values: { "묶는 것": b.values[st.fields.find((f) => f.name === "묶는 것")!.id] } })).toEqual(["00000001-row", "00000002-row", "00000003-row"]);
    // 사실은 대체되지 않고 쓰는 중 그대로
    expect(st.rows.slice(0, 3).every((x) => x.values.f1 === "o10")).toBe(true);
    const ctx = await start();
    expect(ctx).toContain(`- [묶음] 클라우드 환경: 사실 셋 요약 (사실 3개, `);
    expect(ctx).not.toContain("클라우드 사실 1");
    expect(ctx).toContain("클라우드 사실 4");
    const shown = (await run("show", b.id.slice(0, 8))).out;
    expect(shown).toContain("- 클라우드 사실 1 (2026-11-01, 00000001)");
    expect(shown).toContain("- 클라우드 사실 3");
    const again = await run("bundle", "다른 묶음", "00000003", "00000004");
    expect(again.code).toBe(1);
    expect(again.err).toContain("이미 묶음");
  });

  it("remember --checked·--guess: 확인·근거·확인한 날을 적고, 예전 데이터베이스에 없는 칸은 처음 쓸 때 더한다", async () => {
    st.fields = st.fields.filter((f) => !["확인", "근거", "확인한 날"].includes(f.name));
    const byTitle = (t: string) => st.rows.find((x) => x.title === t)!;
    const val = (t: string, name: string) => { const f = st.fields.find((x) => x.name === name)!, v = byTitle(t).values[f.id]; return f.type === "select" ? f.options.find((o) => o.id === v)?.name : v; };
    const r = await run("remember", "--checked", "PR #252 시험", "주입 방식은 INJECT 표 한 곳");
    expect(r.code, r.err).toBe(0);
    expect(st.fields.map((f) => f.name)).toEqual(expect.arrayContaining(["확인", "근거", "확인한 날"]));
    expect([val("주입 방식은 INJECT 표 한 곳", "확인"), val("주입 방식은 INJECT 표 한 곳", "근거")]).toEqual(["확인함", "PR #252 시험"]);
    expect(val("주입 방식은 INJECT 표 한 곳", "확인한 날")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await run("remember", "--guess", "빌드는 아마 3분 걸려요")).code).toBe(0);
    expect(val("빌드는 아마 3분 걸려요", "확인")).toBe("짐작");
    const ctx = JSON.parse((await run("start")).out).hookSpecificOutput.additionalContext as string;
    expect(ctx).toContain("- (짐작) 빌드는 아마 3분 걸려요");
    expect((await run("remember", "--checked", "", "근거 없는 확인")).code).toBe(1);
  });
  it("remember --in: 더한 사실이 그 묶음에 들고 색인에 줄을 더하지 않는다. 묶음은 다시 볼 것이 된다", async () => {
    restore(st, bundled);
    const b = st.rows.find((x) => x.values.f3 === "o31")!;
    const before = (await start()).length;
    const r = await run("remember", "--in", b.id.slice(0, 8), "클라우드 사실 5");
    expect(r.code, r.err).toBe(0);
    const added = st.rows.find((x) => x.title === "클라우드 사실 5")!;
    expect(b.values[st.fields.find((f) => f.name === "묶는 것")!.id]).toContain(added.id);
    const ctx = await start();
    expect(ctx).not.toContain("클라우드 사실 5");
    expect(ctx).toContain("(사실 4개, ");
    // 같은 날 더한 사실도 요약 근거 지문이 달라져 바로 다시 볼 것이 된다(날짜로 가르던 때는 놓쳤다). 시작 글은 쓰는 중인 행만 받아 묶음 문제를 세지 않고, show·check가 알린다
    expect((await run("show", b.id.slice(0, 8))).out).toContain("다시 볼 것");
    expect(ctx.length).toBeLessThanOrEqual(before + 2);
  });

  it("bundle <묶음> --title·--remove·--add: 요약을 맞추면 날짜가 오늘이 되어 다시 볼 것이 사라진다. 뺀 사실은 다시 시작 글에 보인다", async () => {
    restore(st, bundled);
    const b = st.rows.find((x) => x.values.f3 === "o31")!;
    const r = await run("bundle", b.id.slice(0, 8), "--title", "클라우드 환경: 사실 둘 요약", "--remove", "00000001");
    expect(r.code, r.err).toBe(0);
    expect(b.title).toBe("클라우드 환경: 사실 둘 요약");
    expect(b.values[st.fields.find((f) => f.name === "묶는 것")!.id]).not.toContain("00000001-row");
    const ctx = await start();
    expect((await run("show", b.id.slice(0, 8))).out).not.toContain("다시 볼 것");
    expect(ctx).toContain("클라우드 사실 1");
    expect((await run("bundle", b.id.slice(0, 8), "--add", "00000001")).code).toBe(0);
    expect(await start()).not.toContain("클라우드 사실 1");
  });

  it("상한을 넘어도 더하고 bundle을 권한다. 묶음에 든 사실을 --replaces로 바꾸면 새 행이 그 묶음을 이어받는다", async () => {
    restore(st, bundled);
    const b = st.rows.find((x) => x.values.f3 === "o31")!;
    const members = () => b.values[st.fields.find((f) => f.name === "묶는 것")!.id] as string[];
    overflow();
    const yes = await run("remember", "새로운 아주 다른 사실");
    expect(yes.code, yes.err).toBe(0);
    expect(yes.out).toContain("bundle");
    expect(st.rows.some((x) => x.title === "새로운 아주 다른 사실")).toBe(true);
    expect((await run("remember", "--in", b.id.slice(0, 8), "묶음에 드는 다른 사실")).code).toBe(0);
    const inside = members().find((id) => id.startsWith("0000000"))!;
    const r = await run("remember", "--replaces", inside.slice(0, 8), "묶음 안 사실의 새 판");
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("바꾼 행의 묶음");
    const heir = st.rows.find((x) => x.title === "묶음 안 사실의 새 판")!;
    expect(members()).toContain(heir.id);
    expect(await start()).not.toContain("묶음 안 사실의 새 판");
  });
  it("접기(끝 훅 fold): 물금을 넘은 채 이 세션이 묶지 않고 더한 사실이 남으면 한 번만 막고(이어 가는 끝이어도), 두 번째엔 보낸다. 더한 것이 없거나 묶음에 넣어 더한 세션은 막지 않는다. 상한까지 넘었으면 제 몫을 접은 세션도 묵은 사실을 갚는다", async () => {
    // 막기는 딱 한 번이다(조정 2026-11-15, 전화 대화 d3cd1214e36d9cdc961c 차례 3)
    const tmp = mkdtempSync(join(tmpdir(), "dna-fold-"));
    const as = (session: string, ...args: string[]) => runWith({ NEURON_SESSION: session, TMPDIR: tmp }, ...args);
    restore(st, bundled);
    overflow();
    const b = st.rows.find((x) => x.values.f3 === "o31")!;
    const added = await as("s1", "remember", "접기 시험으로 더한 사실 하나");
    expect(added.code, added.err).toBe(0);
    expect(added.out).toContain("물금");
    // 남의 훅이 첫 끝을 막아 이어 가는 끝(stop_hook_active)이어도 건너뛰지 않는다: 고리는 asked 표시가 막는다
    const first = await runInput({ NEURON_SESSION: "s1", TMPDIR: tmp }, JSON.stringify({ session_id: "s1", hook_event_name: "Stop", stop_hook_active: true }), "fold");
    expect(first.code, first.err).toBe(0);
    const out = JSON.parse(first.out) as { decision: string; reason: string };
    expect(out.decision).toBe("block");
    expect(out.reason).toContain("접기 시험으로 더한 사실 하나");
    expect(out.reason).toContain("bundle");
    // 상한을 넘은 색인: 남이 더한 가장 오래된 사실도 열 개 함께 준다
    expect(out.reason.match(/가{80}\d/g)).toHaveLength(10);
    // 같은 까닭으로 두 번 막지 않는다
    expect((await as("s1", "fold")).out).toBe("");
    expect((await runInput({ NEURON_SESSION: "s1", TMPDIR: tmp }, JSON.stringify({ session_id: "s1", hook_event_name: "Stop", stop_hook_active: true }), "fold")).out).toBe("");
    expect((await as("s2", "fold")).out).toBe("");
    expect((await as("s3", "remember", "--in", b.id.slice(0, 8), "묶음에 바로 넣은 접기 사실")).code).toBe(0);
    expect((await as("s3", "fold")).out).toBe("");
    // 제 몫을 접었어도 색인이 상한을 넘었으면 묵은 사실을 갚게 한 번 막는다
    expect((await as("s4", "remember", "접기 시험으로 더한 사실 둘")).code).toBe(0);
    const two = st.rows.find((x) => x.title === "접기 시험으로 더한 사실 둘")!;
    expect((await run("bundle", b.id.slice(0, 8), "--add", two.id.slice(0, 8))).code).toBe(0);
    const s4 = (JSON.parse((await as("s4", "fold")).out) as { reason: string }).reason;
    expect(s4).not.toContain("접기 시험으로 더한 사실 둘");
    expect(s4.match(/가{80}\d/g)).toHaveLength(10);
    expect((await as("s4", "fold")).out).toBe("");
    rmSync(tmp, { recursive: true, force: true });
  });
});

describe("메모리 꿈꾸기(만든 세션 스크립트): dream은 볼 행을 고르기만, confirm·forget으로 고친다", () => {
  const { st, server } = fakeSource();
  let origin = "";
  const dir = mkdtempSync(join(tmpdir(), "dna-memdream-"));
  const script = join(dir, "session.mjs");
  writeFileSync(script, sessionModule.contribute(config, { secrets: {} } as never).edits![0]!.next(null).replace(NEURON_DRAW, NO_NEURON));
  const run = (...args: string[]) => new Promise<{ code: number; out: string; err: string }>((done) => {
    const p = spawn(process.execPath, [script, ...args], { env: { PATH: process.env.PATH ?? "", NEURON_HOME: join(dir, "dna-home"), SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => done({ code: code ?? 1, out, err }));
  });
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(() => {
    st.calls = [];
    // 확인 칸이 없는 예전 데이터베이스: 사실 넷(하나는 대체됨), 그 대체된 사실을 묶은 묶음 하나
    st.fields = [{ id: "f0", name: "날짜", type: "date", options: [] }, { id: "f1", name: "상태", type: "select", options: [{ id: "o10", name: "쓰는 중" }, { id: "o11", name: "대체됨" }] }, { id: "f2", name: "생성시각", type: "created_time", options: [] }, { id: "f3", name: "종류", type: "select", options: [{ id: "o30", name: "사실" }, { id: "o31", name: "묶음" }] }, { id: "f4", name: "묶는 것", type: "relation", options: [] }];
    st.rows = [
      { id: "00000001-row", title: "돌아보기는 매주 월", body: "", values: { f0: "2026-11-01", f1: "o11" } },
      { id: "00000002-row", title: "키는 금고에", body: "", values: { f0: "2026-11-02", f1: "o10" } },
      { id: "00000003-row", title: "클라우드 환경 변수에 사본", body: "", values: { f0: "2026-11-03", f1: "o10" } },
      { id: "00000004-row", title: "오늘 정한 구조", body: "", values: { f0: new Date().toISOString().slice(0, 10), f1: "o10" } },
      { id: "00000005-row", title: "측정·돌아보기 요약", body: "", values: { f0: "2026-11-02", f1: "o10", f3: "o31", f4: ["00000001-row", "00000002-row"] } },
    ];
    st.seq = 5;
  });
  afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

  it("dream: 근거 없는 예전 묶음은 한 자리에 안의 사실과 함께, 다음 확인하지 않은 사실을 늦게 더한 것부터 내고 원천은 바꾸지 않는다. --max로 줄인다", async () => {
    const r = await run("dream");
    expect(r.code, r.err).toBe(0);
    const lines = r.out.split("\n").filter((l) => l.startsWith("["));
    expect(lines.map((l) => l.slice(0, l.indexOf("]") + 1))).toEqual([`[${DREAM_WHY.bundle}]`, `[${DREAM_WHY.fresh}]`, `[${DREAM_WHY.fresh}]`]);
    // 묶음 안의 쓰는 중인 사실은 바로 밑에(대체된 사실은 빼고), 자리를 따로 차지하지 않는다
    expect(r.out).toContain("[묶음] 측정·돌아보기 요약 (사실 1개, 2026-11-02, 00000005)\n    - 키는 금고에 (2026-11-02, 00000002)");
    expect(lines[1]).toContain("오늘 정한 구조");
    expect(lines[1]).toContain("(묶지 않음)");
    expect(lines[2]).toContain("클라우드 환경 변수에 사본");
    expect(r.out).toContain("묶지 않은 사실 2개");
    expect(r.out).toContain("bundle <묶음 id> --add <행 id>");
    expect(r.out).not.toContain("돌아보기는 매주 월");
    expect(r.out).toContain("confirm <행 id>");
    // 채우기: 남에게도 쓸 사실은 선반 배움으로 올리는 길을 함께 보인다
    expect(r.out).toMatch(/learn add "<무엇>" --open .* --basis "<원래 근거>, 메모리 <행 id>"/);
    expect(st.calls.some((c) => !c.startsWith("GET"))).toBe(false);
    expect((await run("dream", "--max", "1")).out.split("\n").filter((l) => l.startsWith("["))).toHaveLength(1);
    expect((await run("dream", "--since", "어제")).code).toBe(1);
  });
  it("confirm: 예전 데이터베이스엔 확인 칸을 먼저 두고 확인함·근거·확인한 날을 적는다. 날짜 칸은 그대로라 묶음 판정이 흔들리지 않는다", async () => {
    expect((await run("confirm", "00000002")).code).toBe(1);
    const r = await run("confirm", "00000002", "금고", "목록에서", "봄");
    expect(r.code, r.err).toBe(0);
    expect(st.fields.map((f) => f.name)).toEqual(expect.arrayContaining(["확인", "근거", "확인한 날"]));
    const row = st.rows[1]!, f = (n: string) => st.fields.find((x) => x.name === n)!;
    expect(row.values[f("확인").id]).toBe(f("확인").options.find((o) => o.name === "확인함")!.id);
    expect(row.values[f("근거").id]).toBe("금고 목록에서 봄");
    expect(row.values[f("확인한 날").id]).toBe(new Date().toISOString().slice(0, 10));
    expect(row.values.f0).toBe("2026-11-02");
    // 확인한 사실은 확인하지 않은 차례에 들지 않고, 확인하지 않은 사실은 옛 날짜여도 든다
    st.rows.push({ id: "00000006-row", title: "확인 안 한 옛 사실", body: "", values: { f0: "2026-10-05", f1: "o10" } });
    const out = (await run("dream", "--max", "20")).out;
    st.rows.pop();
    const fresh = out.split("\n").filter((l) => l.startsWith(`[${DREAM_WHY.fresh}]`));
    expect(fresh.some((l) => l.includes("확인 안 한 옛 사실"))).toBe(true);
    expect(fresh.some((l) => l.includes("키는 금고에"))).toBe(false);
    expect((await run("confirm", "00000005", "묶음")).code).toBe(1);
  });
  it("forget: 새 줄 없이 대체됨으로 두고(지우지 않는다), 그 사실을 묶은 묶음이 다시 볼 것이면 알린다", async () => {
    const r = await run("forget", "00000002");
    expect(r.code, r.err).toBe(0);
    expect(st.rows[1]!.values.f1).toBe("o11");
    expect(st.rows).toHaveLength(5);
    expect(r.out).toContain("다시 볼 것");
    expect((await run("forget", "00000002")).code).toBe(1);
    expect((await run("dream")).out).not.toContain("키는 금고에");
  });
});

describe("꿈꾸기 차례(순수)", () => {
  const fact = (id: string, date: string, more: Record<string, unknown> = {}) => ({ id, title: `사실 ${id}`, values: { 날짜: date, 상태: "쓰는 중", ...more } });
  it("확인하지 않은 사실이 늦게 더한 것부터 먼저, 확인한 것끼리는 확인한 날이 오래된 것부터. 확인한 사실은 언제 더했든 확인하지 않은 차례에 들지 않는다", () => {
    const rows = [
      fact("a", "2026-10-01", { 확인: "확인함", "확인한 날": "2026-11-08" }),
      fact("b", "2026-10-02", { 확인: "확인함", "확인한 날": "2026-11-01" }),
      fact("c", "2026-10-03", { 확인: "짐작" }),
      fact("d", "2026-11-09", { 확인: "확인함", "확인한 날": "2026-11-09" }),
      fact("e", "2026-11-09"),
    ];
    const q = dreamQueue(rows, 10);
    expect(q.map((x) => [x.row.id, x.why])).toEqual([["e", DREAM_WHY.fresh], ["c", DREAM_WHY.fresh], ["b", DREAM_WHY.oldest], ["a", DREAM_WHY.oldest], ["d", DREAM_WHY.oldest]]);
    expect(q.every((x) => x.bundle === null && !x.inside.length)).toBe(true);
    expect(dreamQueue(rows, 2)).toHaveLength(2);
  });
  it("같은 날 더한 사실도 생성시각으로 앞뒤를 가른다(날로 자르지 않는다). 옛 날짜로 옮긴 사실도 늦게 더했으면 앞에 온다", () => {
    const rows = [
      fact("morning", "2026-11-09", { 생성시각: "2026-11-09T01:00:00.000Z" }),
      fact("evening", "2026-11-09", { 생성시각: "2026-11-09T15:00:00.000Z" }),
      fact("moved", "2026-10-01", { 생성시각: "2026-11-09T16:00:00.000Z" }),
    ];
    expect(dreamQueue(rows, 10).map((x) => x.row.id)).toEqual(["moved", "evening", "morning"]);
  });
  it("색인이 물금을 넘었으면(fold) 묶지 않은 사실이 먼저, 오래된 것부터. 묶인 사실은 그 몫에 들지 않는다", () => {
    const rows = [fact("new", "2026-11-09"), fact("old", "2026-10-01"), fact("in", "2026-09-01"), { id: "z", title: "묶음 z", values: { 종류: "묶음", 날짜: "2026-11-01", 상태: "쓰는 중", "묶는 것": ["in"] } }];
    expect(dreamQueue(rows, 10, true).slice(0, 2).map((x) => [x.row.id, x.why])).toEqual([["old", DREAM_WHY.fold], ["new", DREAM_WHY.fold]]);
    expect(dreamQueue(rows, 10).some((x) => x.why === DREAM_WHY.fold)).toBe(false);
  });
  it("새 사실이 많은 날에도 열에 셋은 오래된 사실 몫이다", () => {
    const rows = [...Array.from({ length: 12 }, (_, i) => fact(`n${i}`, "2026-11-09")), fact("old1", "2026-10-01"), fact("old2", "2026-10-02"), fact("old3", "2026-10-03"), fact("old4", "2026-10-04")];
    const q = dreamQueue(rows, 10);
    expect(q.filter((x) => x.why === DREAM_WHY.fresh)).toHaveLength(7);
    expect(q.filter((x) => x.why === DREAM_WHY.oldest).map((x) => x.row.id)).toEqual(["old1", "old2", "old3"]);
  });
});

describe("메모리 묶음 판정(순수)", () => {
  const fact = (id: string, date: string, state = "쓰는 중") => ({ id, title: `사실 ${id}`, values: { 날짜: date, 상태: state } });
  const bundle = (id: string, date: string, members: unknown[]) => ({ id, title: `묶음 ${id}`, values: { 종류: "묶음", 날짜: date, 상태: "쓰는 중", "묶는 것": members } });
  it("색인은 묶음 한 줄과 묶지 않은 사실만, 대체된 묶음은 접지 않는다. 관계 값은 id 목록과 {id} 목록 둘 다 읽는다", () => {
    const rows = [fact("a1", "2026-11-01"), fact("b2", "2026-11-02"), fact("c3", "2026-11-03"), bundle("z9", "2026-11-05", [{ id: "a1", title: "x" }, "b2"])];
    const t = memoryIndex("", rows).text;
    expect(t).toBe("- [묶음] 묶음 z9 (사실 2개, 2026-11-05, z9)\n- 사실 c3 (2026-11-03, c3)");
    const gone = [...rows.slice(0, 3), { ...rows[3]!, values: { ...rows[3]!.values, 상태: "대체됨" } }];
    expect(memoryIndex("", gone).text.split("\n")).toHaveLength(3);
  });
  it("상한을 넘으면 묶음 줄·사실 줄을 가리지 않고 새로운 줄부터 상한까지만. 가장 새 사실은 늘 실리고, 오래된 묶음 줄이 먼저 빠진다. 줄 차례는 그대로", () => {
    // 2026-11-15 조정 메모리: 묶음 줄을 다 두고 묶지 않은 사실만 잘라, 넘치면 새 사실이 빠졌다(전화 대화 d3cd1214e36d9cdc961c)
    const at = (id: string, t: string) => ({ id, title: "나".repeat(150) + id, values: { 상태: "쓰는 중", 생성시각: t } });
    const old = (id: string, members: unknown[] = []) => ({ id, title: "묶".repeat(150) + id, values: { 종류: "묶음", 날짜: "2026-10-01", 상태: "쓰는 중", 생성시각: "2026-10-01T00:00:00Z", "묶는 것": members } });
    const facts = Array.from({ length: 30 }, (_, i) => at(`r${String(i).padStart(2, "0")}`, `2026-11-${String(i % 28 + 1).padStart(2, "0")}T00:00:00Z`));
    // 옛 묶음 넷 가운데 b3는 가장 새 사실 r27을 품어 새 줄이다
    const rows = [...facts, old("b0"), old("b1"), old("b2"), old("b3", ["r27"])];
    const idx = memoryIndex("소개", rows);
    expect(idx.over).toBe(true);
    expect(idx.text.length).toBeLessThanOrEqual(MEMORY_MAX);
    expect(idx.size).toBeGreaterThan(MEMORY_MAX);
    const kept = idx.text.split("\n").filter((l) => l.startsWith("- 나")).map((l) => l.match(/(r\d\d)\)$/)![1]!);
    const bundles = ["b0", "b1", "b2", "b3"].filter((b) => idx.text.includes(b + ")"));
    expect(idx.hidden).toBe(29 + 4 - kept.length - bundles.length);
    // 새 묶음 b3은 실리고, 옛 묶음은 빠진다. 가장 새 사실 r26(r27은 b3 안)은 실린다
    expect(bundles).toEqual(["b3"]);
    expect(kept).toContain("r26");
    // 28·29는 생성시각이 1·2일이라 오래된 쪽이다
    expect(kept).not.toContain("r28");
    expect(kept).toEqual([...kept].sort());
    expect(idx.text.indexOf("b3)")).toBeLessThan(idx.text.indexOf("- 나"));
    expect(memoryIndex("소개", rows.slice(0, 3))).toEqual(expect.objectContaining({ over: false, hidden: 0 }));
  });
  it("접을 몫: 색인이 물금을 넘었을 때만, 이 세션이 더한 사실 가운데 묶이지 않은 것만. 넣을 만한 묶음은 낱말이 겹치는 것부터", () => {
    const f = (id: string, title: string) => ({ id, title, values: { 상태: "쓰는 중" } });
    const b = (id: string, title: string, members: string[]) => ({ id, title, values: { 종류: "묶음", 상태: "쓰는 중", "묶는 것": members } });
    const small = [f("a", "키는 금고에"), f("c", "남이 더한 사실")];
    expect(foldDue("", small, ["a"]).due).toEqual([]);
    const pad = Array.from({ length: 20 }, (_, i) => f(`p${i}`, "가".repeat(150) + i));
    const rows = [...small, f("d", "클라우드 키는 환경에 사본"), b("z", "클라우드 환경", ["p0"]), b("y", "스킬 선반", ["p1"]), ...pad];
    expect(memoryIndex("", rows).size).toBeGreaterThan(MEMORY_FOLD_AT);
    expect(foldDue("", rows, ["a", "d", "p0", "gone"]).due.map((r) => r.id)).toEqual(["a", "d"]);
    // 상한까지 넘었으면 남은 사실을 오래된 것부터 열 개: 묶인 것(p0·p1)·제 몫은 빼고, 더한 것이 없는 세션은 지지 않는다
    const made = { p7: "2026-10-01T00:00:00Z" } as Record<string, string>;
    const old = rows.map((r) => ({ ...r, values: { ...r.values, ["생성시각"]: made[r.id] ?? "2026-11-01T00:00:00Z" } }));
    const debt = foldDue("", old, ["a"]).debt.map((r) => r.id);
    expect(debt).toHaveLength(10);
    expect(debt[0]).toBe("p7");
    expect(debt).not.toContain("a");
    expect(debt).not.toContain("p0");
    expect(foldDue("", old, []).debt).toEqual([]);
    expect(foldHints(rows[2]!, rows, 2).map((r) => r.id)).toEqual(["z"]);
    expect(foldHints(f("q", "전혀 다른 것"), rows, 2)).toEqual([]);
  });
  it("문제: 없는 행, 묶음 안 묶음, 두 묶음에 든 사실, 빈 묶음, 근거 없는 요약(날짜로 가르지 않는다)", () => {
    const rows = [fact("a1", "2026-11-01"), fact("b2", "2026-11-09"), fact("c3", "2026-11-01", "대체됨"), bundle("x1", "2026-11-05", ["a1", "zz"]), bundle("x2", "2026-11-05", ["a1", "x1"]), bundle("x3", "2026-11-05", ["b2"]), bundle("x4", "2026-11-05", ["c3"])];
    const says = bundleProblems(rows).map((p) => `${p.id}:${p.stale}:${p.say}`);
    expect(says.some((x) => x.startsWith("x1:false") && x.includes("없어요"))).toBe(true);
    expect(says.some((x) => x.startsWith("x2:false") && x.includes("묶음 안에 묶음"))).toBe(true);
    expect(says.some((x) => x.startsWith("x2:false") && x.includes("둘에"))).toBe(true);
    expect(says.some((x) => x.startsWith("x3:true") && x.includes("근거가 없어요"))).toBe(true);
    expect(says.some((x) => x.startsWith("x4:false") && x.includes("쓰는 중인 사실이 없어요"))).toBe(true);
    // 근거가 있으면 날짜와 상관없이 지문만 본다: 묶음보다 늦은 날짜의 사실도 요약을 맞출 때 있었으면 낡음 아님
    const rows2 = [fact("a1", "2026-11-09")], b = bundle("x1", "2026-11-05", ["a1"]);
    expect(bundleProblems([...rows2, { ...b, values: { ...b.values, "요약 근거": bundleBasis(["a1"], rows2) } }])).toEqual([]);
  });
  it("요약 근거 지문: 같은 날 더함·옛 날짜 사실 넣음·뺌·대체·제목 바뀜은 낡음, 확인 칸만 바뀜·요약을 다시 맞춤은 낡음 아님", () => {
    const base = [fact("a1", "2026-11-09"), fact("b2", "2026-11-09")];
    const summed = (rows: ReturnType<typeof fact>[], members: string[]) => ({ ...bundle("z9", "2026-11-09", members), values: { ...bundle("z9", "2026-11-09", members).values, "요약 근거": bundleBasis(members, rows) } });
    const b0 = summed(base, ["a1", "b2"]);
    const stale = (rows: unknown[]) => bundleProblems(rows as never).filter((p) => p.stale).map((p) => p.id);
    expect(stale([...base, b0])).toEqual([]);
    // 날짜로 가르던 때 놓친 둘: 같은 날 더한 사실, 옛 날짜 사실을 넣음
    const sameDay = fact("c3", "2026-11-09"), old = fact("d4", "2026-10-01");
    expect(stale([...base, sameDay, { ...b0, values: { ...b0.values, "묶는 것": ["a1", "b2", "c3"] } }])).toEqual(["z9"]);
    expect(stale([...base, old, { ...b0, values: { ...b0.values, "묶는 것": ["a1", "b2", "d4"] } }])).toEqual(["z9"]);
    expect(stale([...base, { ...b0, values: { ...b0.values, "묶는 것": ["a1"] } }])).toEqual(["z9"]);
    expect(stale([base[0], fact("b2", "2026-11-09", "대체됨"), b0])).toEqual(["z9"]);
    expect(stale([base[0], { ...base[1]!, title: "뜻이 바뀐 사실" }, b0])).toEqual(["z9"]);
    // 뜻과 상관없는 칸만 바뀜: 낡음 아님
    expect(stale([base[0], { ...base[1]!, values: { ...base[1]!.values, 확인: "확인함", 근거: "PR", "확인한 날": "2026-11-10" } }, b0])).toEqual([]);
    // 요약을 다시 맞추면(지금 사실로 근거를 다시 적음) 낡음 아님
    const rows = [...base, sameDay];
    expect(stale([...rows, summed(rows, ["a1", "b2", "c3"])])).toEqual([]);
  });
});

describe("메모리 검사(check)", () => {
  const facts = (d: Facts["docs"][string] | undefined): Facts => ({ docs: d ? { [DB]: d } : {}, docErrors: {} } as never);
  it("문서면 옮기는 명령을 run으로 단다(apply가 돌린다), 칸이 다르면 알리고, 맞으면 조용하다", () => {
    expect(memoryNeeds(DB, facts({ revision: 1, body: "- 사실" }))).toEqual([expect.objectContaining({ run: MIGRATE_COMMAND })]);
    expect(memoryNeeds(DB, facts({ revision: 1, body: "", fields: [{ name: "날짜", type: "text" } as never], rows: [] })).map((n) => n.say)).toEqual([expect.stringContaining("date"), expect.stringContaining("상태"), expect.stringContaining("created_time"), expect.stringContaining("종류"), expect.stringContaining("묶는 것")]);
    // 새 판이 더한 칸(종류·묶는 것)이 없는 옛 메모리: 모든 부분과 같은 길(neuron fields)이 더한다(run)
    expect(memoryNeeds(DB, facts({ revision: 1, body: "", fields: [{ name: "날짜", type: "date" }, { name: "상태", type: "select", options: ["쓰는 중", "대체됨"] }, { name: "생성시각", type: "created_time" }] as never, rows: [] })).every((n) => n.run === FIELDS_COMMAND)).toBe(true);
    const ok = { revision: 1, body: "소개", fields: [{ name: "날짜", type: "date" }, { name: "상태", type: "select", options: ["쓰는 중", "대체됨"] }, { name: "생성시각", type: "created_time" }, { name: "종류", type: "select", options: ["사실", "묶음"] }, { name: "묶는 것", type: "relation" }] as never, rows: [{ id: "a", title: "사실", body: "", revision: 1, values: { 상태: "쓰는 중" } }] };
    expect(memoryNeeds(DB, facts(ok))).toEqual([]);
    const big = { ...ok, rows: Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, title: "가".repeat(100), body: "", revision: 1, values: {} })) };
    expect(memoryNeeds(DB, facts(big))).toEqual([expect.objectContaining({ say: expect.stringContaining("메모리 빚") })]);
    expect(memoryNeeds(DB, facts(big))[0]).not.toHaveProperty("blocks");
  });
  it("색인 줄의 날짜: 날짜 칸이 먼저, 비면 생성시각의 날", () => {
    expect(memoryLine({ id: "abcdef0123", title: "사실", values: { 날짜: "2026-11-02", 생성시각: "2026-11-06T01:00:00Z" } })).toBe("- 사실 (2026-11-02, abcdef01)");
    expect(memoryLine({ id: "abcdef0123", title: "사실", values: { 생성시각: "2026-11-06T01:00:00Z" } })).toBe("- 사실 (2026-11-06, abcdef01)");
    // 짐작인 사실은 줄 앞에 표시해 다음 세션이 확인 없이 믿지 않게 한다
    expect(memoryLine({ id: "abcdef0123", title: "사실", values: { 날짜: "2026-11-02", 확인: "짐작" } })).toBe("- (짐작) 사실 (2026-11-02, abcdef01)");
    expect(memoryLine({ id: "abcdef0123", title: "사실", values: { 날짜: "2026-11-02", 확인: "확인함", 근거: "PR #252" } })).toBe("- 사실 (2026-11-02, abcdef01)");
  });
  it("같은 사실: 띄어쓰기·대소문자·끝 문장부호·날짜 꼬리만 다르면 같고, 뜻이 다르면 다르다", () => {
    expect(sameFact("배포는 Vercel (2026-11-02)", "배포는  vercel.")).toBe(true);
    expect(sameFact("배포는 Vercel", "배포는 Fly.io")).toBe(false);
  });
  it("같음과 닮음을 가른다: 글 안의 문장부호가 다르면 같지 않고 닮았다(review F24)", () => {
    expect(sameFact("주소는 a-b.example", "주소는 ab.example")).toBe(false);
    expect(similarFact("주소는 a-b.example", "주소는 ab.example")).toBe(true);
    expect(similarFact("배포는 Vercel", "배포는 Fly.io")).toBe(false);
  });
});

describe("메모리 읽기는 neuron 먼저(걸음 8의 2), 쓰기는 neuron에 바로(쓰기 넘김 2단계, 만든 세션 스크립트)", () => {
  const { st, server } = fakeSource();
  // 가짜 neuron: 확인표(POST /assert)와 문서 저장 요청(POST /v1/store의 doc·page)을 같은 메모리(st)로 답한다. down이면 500
  const nst = { calls: [] as string[], scopes: [] as string[], orgs: [] as (string | undefined)[], down: false };
  const neuron = createServer(async (req, res) => {
    let raw = "";
    for await (const ch of req) raw += ch;
    const json = (x: unknown) => res.end(JSON.stringify(x));
    if (req.url === "/assert") { nst.scopes.push((JSON.parse(raw) as { scope: string }).scope); return json({ token: "t", exp: new Date(Date.now() + 600_000).toISOString() }); }
    const call = (JSON.parse(raw) as { call: { op: string; ref: string } }).call;
    nst.calls.push(`${call.op} ${call.ref} ${req.headers.authorization}`);
    nst.orgs.push(req.headers["neuron-org"] as string | undefined);
    if (nst.down) { res.statusCode = 500; return res.end("down"); }
    if (call.op === "add") return json({ json: { id: "n-new" } });
    if (call.op === "doc") return json({ json: { body: st.body, revision: st.revision, database: { fields: st.fields } } });
    if (call.op === "page") return json({ json: { rows: st.rows.map((r) => ({ id: r.id, title: r.title, values: r.values })) } });
    return json({ error: "모르는 요청" });
  });
  let origin = "", neuronAt = "";
  const dir = mkdtempSync(join(tmpdir(), "dna-memdraw-"));
  const script = join(dir, "session.mjs");
  const envNames = assembly().phone.env;
  const run = (env: Record<string, string>, file = script) => new Promise<{ out: string }>((done) => {
    const p = spawn(process.execPath, [file, "start"], { env: { PATH: process.env.PATH ?? "", SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", NEURON_HOME: join(dir, "home"), [envNames.assertionUrl]: neuronAt + "/assert", [envNames.assertionKey]: "seat", ...env }, stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.on("close", () => done({ out }));
  });
  const ctxOf = (r: { out: string }) => JSON.parse(r.out).hookSpecificOutput.additionalContext as string;
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    await new Promise<void>((r) => neuron.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    neuronAt = `http://127.0.0.1:${(neuron.address() as AddressInfo).port}`;
    // 조직 값의 neuron 주소를 가짜 neuron으로 바꿔 싣는다(주소는 조직 값 한 곳에서만 온다)
    writeFileSync(script, sessionModule.contribute(config, { secrets: {} } as never).edits![0]!.next(null).replace(JSON.stringify(ORG.neuron!.url), JSON.stringify(neuronAt)));
    st.body = "소개\n\n- 사실 가\n- 사실 나";
    await new Promise<void>((done) => spawn(process.execPath, [script, "migrate"], { env: { PATH: process.env.PATH ?? "", SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", NEURON_HOME: join(dir, "home") }, stdio: "ignore" }).on("close", () => done()));
  });
  beforeEach(() => { st.calls = []; nst.calls = []; nst.scopes = []; nst.orgs = []; nst.down = false; });
  afterAll(() => { server.close(); neuron.close(); rmSync(dir, { recursive: true, force: true }); });

  it("neuron이 답하면 neuron에서 읽고(지금 원천의 메모리 문서는 묻지 않는다), 기록 줄에 via neuron만 남긴다", async () => {
    const at = join(dir, "ledger-up.jsonl");
    writeFileSync(at, "");
    const ctx = ctxOf(await run({ [START_LEDGER_ENV]: at }));
    expect(ctx).toContain("- 사실 나");
    expect(ctx).not.toContain("neuron에서 읽지 못해");
    expect(nst.calls).toEqual([`doc ${DB} Bearer t`, `page ${DB} Bearer t`]);
    // 조직 값의 neuron 조직을 머리로 싣는다: 다른 조직의 번호면 neuron이 막는다(조직 값이 다른 조직으로 새지 않게)
    expect(nst.orgs).toEqual([ORG.neuron!.org, ORG.neuron!.org]);
    expect(st.calls.filter((c) => c.includes(DB))).toEqual([]);
    const w = startWasteOf(ctx, readFileSync(at, "utf8"), DB);
    expect([w.via, w.fallback, w.fellBack, w.memory_reads]).toEqual(["neuron", undefined, 0, 1]);
  });

  // 표 하나에 약 300ms가 든다(2026-12-27 잼)
  it("함께 나간 읽기(메모리·제안함)는 확인표 하나를 나눠 쓴다", async () => {
    const both = join(dir, "session-both.mjs");
    writeFileSync(both, readFileSync(script, "utf8").replace('"proposals":null', '"proposals":{"ref":"box","part":true,"open":null}'));
    await run({}, both);
    expect(nst.calls.map((c) => c.split(" ").slice(0, 2).join(" ")).sort()).toEqual([`doc ${DB}`, `page ${DB}`, "rows box"]);
    expect(nst.scopes).toEqual(["read"]);
  });

  // @intent principle:data.fixed-ids@1
  it("확인표가 있으면 remember는 neuron에 바로 쓰고(쓰기 확인표), 지금 원천에는 쓰지 않는다. neuron이 못 받으면 지금 원천으로 돌아가 쓰지 않고 실패한다", async () => {
    const r = await new Promise<{ code: number; out: string }>((done) => {
      const p = spawn(process.execPath, [script, "remember", "neuron에", "바로", "쓰는", "사실"], { env: { PATH: process.env.PATH ?? "", SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", NEURON_HOME: join(dir, "home"), [envNames.assertionUrl]: neuronAt + "/assert", [envNames.assertionKey]: "seat" }, stdio: ["ignore", "pipe", "ignore"] });
      let out = "";
      p.stdout.on("data", (d) => { out += d; });
      p.on("close", (c) => done({ code: c ?? 1, out }));
    });
    expect(r.code).toBe(0);
    expect(nst.calls).toContain(`add ${DB} Bearer t`);
    expect(nst.scopes).toContain("write");
    expect(st.calls.filter((c) => !c.startsWith("GET"))).toEqual([]);
    nst.down = true; nst.calls = [];
    const down = await new Promise<number>((done) => spawn(process.execPath, [script, "remember", "neuron이", "못", "받는", "사실"], { env: { PATH: process.env.PATH ?? "", SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", NEURON_HOME: join(dir, "home"), [envNames.assertionUrl]: neuronAt + "/assert", [envNames.assertionKey]: "seat" }, stdio: "ignore" }).on("close", (c) => done(c ?? 1)));
    expect(down).toBe(1);
    expect(st.calls.filter((c) => !c.startsWith("GET"))).toEqual([]);
  });

  // @intent rule:org.source-in-neuron@1 principle:data.fail-loudly@1
  it("조직에 neuron이 있는데 확인표도 NEURON_KEY도 없으면 선언의 원천에 읽지도 쓰지도 않고 까닭(NO_DRAW)을 말한다", async () => {
    const bare = { [envNames.assertionUrl]: "", [envNames.assertionKey]: "", NEURON_HOME: join(dir, "bare-home") };
    st.calls = [];
    const ctx = ctxOf(await run(bare));
    expect(ctx).toContain(NO_DRAW);
    const wrote = await new Promise<number>((done) => spawn(process.execPath, [script, "remember", "갈", "곳", "없는", "사실"], { env: { PATH: process.env.PATH ?? "", SESSION_TEST_ORIGIN: origin, SESSION_TEST_KEY: "k", ...bare }, stdio: "ignore" }).on("close", (c) => done(c ?? 1)));
    expect(wrote).toBe(1);
    expect(st.calls).toEqual([]);
  });

  // @intent principle:data.fail-loudly@1
  it("neuron이 못 읽으면 지금 원천으로 돌아가 읽지 않는다: 이 기기의 사본으로 열고 까닭을 시작 글과 기록 줄(fellBack)에 남기며, 사본이 없으면 분명히 실패한다", async () => {
    nst.down = true;
    const at = join(dir, "ledger-down.jsonl");
    writeFileSync(at, "");
    // 앞 시험(neuron이 답함)이 이 기기에 사본을 두었다
    const ctx = ctxOf(await run({ [START_LEDGER_ENV]: at }));
    expect(ctx).toContain("- 사실 나");
    expect(ctx).toContain("이 기기의 사본");
    expect(ctx).toContain("메모리를 neuron에서 읽지 못했어요(unread: HTTP 500");
    expect(st.calls.filter((c) => c.includes(DB))).toEqual([]);
    const w = startWasteOf(ctx, readFileSync(at, "utf8"), DB);
    expect([w.via, w.fallback, w.fellBack]).toEqual(["neuron", "unread", 1]);
    const bare = ctxOf(await run({ NEURON_HOME: join(dir, "home-none") }));
    expect(bare).not.toContain("- 사실 나");
    expect(bare).toContain("프로젝트 메모리(" + DB + ")를 받지 못했어요(메모리를 neuron에서 읽지 못했어요(unread: HTTP 500");
    expect(st.calls.filter((c) => c.includes(DB))).toEqual([]);
  });
});
