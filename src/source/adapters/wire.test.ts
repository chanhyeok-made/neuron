/**
 * 원천 길(SourceWire) 시험: 종류 표는 선언 해석기 표와 같고, 옮겨 실은 글만으로 돌고, 답 모양이 다르면 짐작하지 않는다.
 * 기본 원천 구현의 길(옛 글자 그대로의 요청)과 입구 스크립트가 그 길을 스스로 적지 않는지는 그 구현 시험(같은 폴더의 구현 시험 파일)이 본다
 * @intent principle:code.one-implementation@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import { describe, expect, it, vi } from "vitest";
import { kindName, sourceWireOf } from "../../__fixtures__/example-assembly";
import { FILE_SOURCE, SQL_SOURCE } from "../../setup/adapters/builtin-sources";
import { hranaGate } from "./__fixtures__/hrana";
import { embedFunctions, wireFunctions, wireRuntime } from "../../setup/domain/script";

const FILE_WIRE = FILE_SOURCE.wire;
const SQL_WIRE = SQL_SOURCE.wire;

describe("원천 길 표", () => {
  it("비우면 기본 종류, 모르는 종류는 멈춘다", () => {
    expect(sourceWireOf(undefined)).toBe(sourceWireOf(kindName(undefined)));
    expect(() => sourceWireOf("mysql")).toThrow(/원천 종류 mysql의 원천 길이 이 판에 없어요/);
  });
});

describe("파일 원천 길: 입구 스크립트에 옮겨 실은 글만으로 돈다(바깥 계정·키 없이)", () => {
  it("옮긴 글이 문서를 만들고 칸을 두고 행을 넣고 찾고 읽는다", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { execFileSync } = await import("node:child_process");
    const dir = mkdtempSync(join(tmpdir(), "dna-file-wire-"));
    const script = join(dir, "probe.mjs");
    writeFileSync(script, [
      embedFunctions(wireFunctions(FILE_WIRE)),
      wireRuntime(FILE_WIRE),
      `const at = { where: ${JSON.stringify(join(dir, "src"))}, conf: {} };`,
      `const top = await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0);`,
      `const db = wire.addedOf((await wire.send(at, { op: "addDoc", parent: top.json.id, title: "메모리", body: "" }, 0)).json);`,
      `await wire.send(at, wire.addFieldsCall(db, [{ name: "상태", type: "select", options: ["씀"] }, { name: "생성시각", type: "created_time" }]), 0);`,
      `const row = wire.addedOf((await wire.send(at, wire.addCall(db, { title: "한 줄", values: { 상태: "씀" } }), 0)).json);`,
      `await wire.send(at, wire.appendCall(row, "더한 글"), 0);`,
      `const found = wire.rowsOf((await wire.send(at, wire.rowsCall(db, { 상태: "씀" }), 0)).json);`,
      `const page = wire.pageOf((await wire.send(at, wire.pageCall(db, { limit: 10 }), 0)).json);`,
      `const doc = wire.docOf((await wire.send(at, wire.docCall(row), 0)).json);`,
      `const bad = await wire.send(at, wire.addCall(db, { title: "x", values: { 상태: "없는 선택지" } }), 0);`,
      `console.log(JSON.stringify({ keyNeeded: wire.keyNeeded(), found, created: typeof page.rows[0].values["생성시각"], body: doc.body, bad: typeof bad.error }));`,
    ].join("\n"));
    const out = JSON.parse(execFileSync(process.execPath, [script], { encoding: "utf8" }));
    expect(out).toEqual({ keyNeeded: false, found: [{ id: expect.any(String), title: "한 줄" }], created: "string", body: "더한 글", bad: "string" });
  });
});

describe("파일 원천 길: 한 기기의 세션 여럿이 같은 때 써도 잃지 않는다", () => {
  /** 옮겨 실은 글로 도는 프로세스 하나: 같은 폴더에 body를 돌린다 */
  async function scriptAt(dir: string, name: string, body: string[]) {
    const { writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const script = join(dir, name);
    writeFileSync(script, [embedFunctions(wireFunctions(FILE_WIRE)), wireRuntime(FILE_WIRE), `const at = { where: ${JSON.stringify(join(dir, "src"))}, conf: {} };`, ...body].join("\n"));
    return script;
  }
  const runAll = async (scripts: string[]) => {
    const { execFile } = await import("node:child_process");
    return Promise.all(scripts.map((s) => new Promise<string>((ok, no) => execFile(process.execPath, [s], { encoding: "utf8" }, (e, out) => (e ? no(e) : ok(out))))));
  };

  it("프로세스 여럿이 같은 행 끝에 덧붙이고 고유 칸에 같은 값을 넣어도, 덧붙인 글은 모두 남고 고유 값은 하나만 들어간다 @intent principle:data.no-loss@2", async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { execFileSync } = await import("node:child_process");
    const dir = mkdtempSync(join(tmpdir(), "dna-file-lock-"));
    const seed = await scriptAt(dir, "seed.mjs", [
      `const top = wire.addedOf((await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0)).json);`,
      `const db = wire.addedOf((await wire.send(at, { op: "addDoc", parent: top, title: "메모리", body: "" }, 0)).json);`,
      `await wire.send(at, { op: "addFields", ref: db, fields: [{ name: "키", type: "text", unique: true }] }, 0);`,
      `const row = wire.addedOf((await wire.send(at, wire.addCall(db, { title: "한 줄", body: "" }), 0)).json);`,
      `console.log(JSON.stringify({ db, row }));`,
    ]);
    const { db, row } = JSON.parse(execFileSync(process.execPath, [seed], { encoding: "utf8" })) as { db: string; row: string };
    // 멈춘 프로세스가 남긴 잠금을 두고 시작한다: 여럿이 같은 때 그 잠금을 넘어서려 해도 한 소유자만 쓴다
    const { spawnSync } = await import("node:child_process");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(dir, "src", ".lock.9"), String(spawnSync(process.execPath, ["-e", "0"]).pid!));
    const P = 6, N = 15;
    const workers = await Promise.all(Array.from({ length: P }, (_, p) => scriptAt(dir, `w${p}.mjs`, [
      `const errors = [];`,
      `for (let i = 0; i < ${N}; i++) { const r = await wire.send(at, wire.appendCall(${JSON.stringify(row)}, "p${p}-" + i), 0); if (r.error) errors.push(r.error); }`,
      `const u = await wire.send(at, wire.addCall(${JSON.stringify(db)}, { title: "고유 p${p}", values: { 키: "같은 값" } }), 0);`,
      `console.log(JSON.stringify({ errors, unique: !u.error }));`,
    ])));
    const outs = (await runAll(workers)).map((o) => JSON.parse(o) as { errors: string[]; unique: boolean });
    expect(outs.flatMap((o) => o.errors)).toEqual([]);
    expect(outs.filter((o) => o.unique).length).toBe(1);
    const read = await scriptAt(dir, "read.mjs", [`console.log(JSON.stringify(wire.docOf((await wire.send(at, wire.docCall(${JSON.stringify(row)}), 0)).json)));`]);
    const doc = JSON.parse(execFileSync(process.execPath, [read], { encoding: "utf8" })) as { body: string; revision: number };
    const lines = doc.body.split("\n\n").filter(Boolean);
    expect(lines.length).toBe(P * N);
    expect(new Set(lines).size).toBe(P * N);
    expect(doc.revision).toBe(1 + P * N);
  }, 60_000);

  it("멈춘 프로세스가 남긴 잠금(그 pid가 없음)은 지우지 않고 다음 차례로 넘어서 쓴다", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { execFileSync, spawnSync } = await import("node:child_process");
    const dir = mkdtempSync(join(tmpdir(), "dna-file-lock-"));
    // 끝난 프로세스의 pid: 이 pid는 이제 없다
    const gone = spawnSync(process.execPath, ["-e", "0"]).pid!;
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "src", ".lock.1"), String(gone));
    const s = await scriptAt(dir, "s.mjs", [`const r = await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0); console.log(JSON.stringify({ ok: !r.error }));`]);
    expect(JSON.parse(execFileSync(process.execPath, [s], { encoding: "utf8" }))).toEqual({ ok: true });
    expect([existsSync(join(dir, "src", ".lock.1")), existsSync(join(dir, "src", ".lock.2")), existsSync(join(dir, "src", ".lock.2.done"))]).toEqual([false, true, true]);
  });

  it("먼저 끝난 소유자는 그사이 잡힌 다음 차례의 잠금을 걷지 않고, 산 pid의 잠금은 오래돼도 걷지 않는다 @intent principle:data.no-loss@2", async () => {
    const { mkdtempSync, writeFileSync, existsSync, utimesSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { fileStore } = await import("./file-wire");
    const where = join(mkdtempSync(join(tmpdir(), "dna-file-lock-")), "src");
    const store = fileStore({ where, conf: {} }, 0);
    // 거래 안에서 다음 소유자(산 pid: 이 시험 프로세스)가 2번 차례를 잡은 꼴을 둔다(앞 소유자가 멈춘 것으로 넘어선 때)
    const r = await store.tx(async () => { writeFileSync(join(where, ".lock.2"), String(process.pid)); return { json: {} } as never; });
    expect(r).toEqual({ json: {} });
    expect([existsSync(join(where, ".lock.1.done")), existsSync(join(where, ".lock.2")), existsSync(join(where, ".lock.2.done"))]).toEqual([true, true, false]);
    // 그 잠금이 1분 넘었어도 pid가 살아 있으면 다음 거래는 넘어서지 않고 기다리다 분명히 실패한다
    const old = new Date(Date.now() - 60_000);
    utimesSync(join(where, ".lock.2"), old, old);
    let ran = false;
    // 기다림 10초를 진짜로 보내지 않고, 물을 때마다 1초씩 가는 시계로 본다(잠금은 물을 때마다 진짜 파일로 다시 본다)
    let clock = Date.now();
    const now = vi.spyOn(Date, "now").mockImplementation(() => (clock += 1000));
    let late: { error?: string };
    try { late = await store.tx(async () => { ran = true; return { json: {} } as never; }) as { error?: string }; } finally { now.mockRestore(); }
    expect([ran, late.error]).toEqual([false, expect.stringContaining("10초 기다려도 못 받았어요")]);
  });

  it("자리 id 모양은 isSourceRef와 같다(옮겨 실은 함수라 가져오지 않고 같은 글로 둔다)", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { execFileSync } = await import("node:child_process");
    const { isSourceRef } = await import("../../contracts/source");
    const dir = mkdtempSync(join(tmpdir(), "dna-file-ref-"));
    const ids = ["a".repeat(15), "a".repeat(16), "b".repeat(128), "c".repeat(129), "d_-0123456789ABCDEF", "with.dot.0123456789"];
    mkdirSync(join(dir, "src", "docs"), { recursive: true });
    for (const id of ids) writeFileSync(join(dir, "src", "docs", `${id}.json`), JSON.stringify({ id, parent: null, title: id, body: "", revision: 1, created: "", order: "", values: {} }));
    const s = await scriptAt(dir, "s.mjs", [`const out = {}; for (const id of ${JSON.stringify(ids)}) out[id] = !(await wire.send(at, wire.docCall(id), 0)).error; console.log(JSON.stringify(out));`]);
    const got = JSON.parse(execFileSync(process.execPath, [s], { encoding: "utf8" })) as Record<string, boolean>;
    expect(got).toEqual(Object.fromEntries(ids.map((id) => [id, isSourceRef(id)])));
  });
});

describe("파일 원천 길: 만든 차례", () => {
  it("order가 없는 문서(손으로 둔 것·옛 판)가 섞여도 아이들 차례는 폴더를 읽은 차례와 무관하게 하나다: order 없는 것이 앞(id 차례), 그다음 order 차례", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { storeReadCall: fileReadCall } = await import("./store-wire");
    const where = mkdtempSync(join(tmpdir(), "dna-file-order-"));
    mkdirSync(join(where, "docs"));
    const { randomUUID } = await import("node:crypto");
    const top = "0000000000000000-top";
    const doc = (id: string, order?: string) => ({ id, parent: id === top ? null : top, title: id, body: "", revision: 1, created: "", ...(order ? { order } : {}), values: {} });
    // 이름(무작위 uuid)의 차례와 order 차례가 어긋난다: order 있는 것 30개, 없는 것 10개
    const ordered = Array.from({ length: 30 }, (_, i) => doc(randomUUID(), "a" + String(i).padStart(2, "0")));
    const bare = Array.from({ length: 10 }, () => doc(randomUUID()));
    for (const d of [doc(top), ...ordered, ...bare]) writeFileSync(join(where, "docs", `${d.id}.json`), JSON.stringify(d));
    const r = await FILE_WIRE.send({ where, conf: {} }, fileReadCall(top, false), 0);
    expect((r.json as { children: string[] }).children).toEqual([...bare.map((d) => d.id).sort(), ...ordered.map((d) => d.id)]);
  });
});

describe("SQL 원천 길: 입구 스크립트에 옮겨 실은 글만으로 Hrana 창구에 닿는다", () => {
  /** 옮겨 실은 글로 도는 프로세스 하나(창구가 이 프로세스 안에 있어 기다리지 않고 돌린다): 답은 마지막 줄 JSON */
  async function runScript(dir: string, name: string, at: { where: string; key: string }, body: string[]): Promise<unknown> {
    const { writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { execFile } = await import("node:child_process");
    const script = join(dir, name);
    writeFileSync(script, [embedFunctions(wireFunctions(SQL_WIRE)), wireRuntime(SQL_WIRE), `const at = { where: ${JSON.stringify(at.where)}, key: ${JSON.stringify(at.key)}, conf: {} };`, ...body].join("\n"));
    const out = await new Promise<string>((ok, no) => execFile(process.execPath, ["--no-warnings", script], { encoding: "utf8" }, (e, o) => (e ? no(e) : ok(o))));
    return JSON.parse(out.trim().split("\n").pop()!);
  }
  const tmp = async (prefix: string) => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = mkdtempSync(join(tmpdir(), prefix));
    return { dir, db: join(dir, "dna.db") };
  };
  // 진짜 서버로 돌리기: NEURON_SQL_LIVE_ORIGIN(·NEURON_SQL_LIVE_KEY)을 주면 읽고 쓰기·동시 쓰기는 시험 창구 대신 그 서버(sqld·Turso)에 붙는다(그 DB에 시험 문서가 남는다).
  // 창구만 꾸밀 수 있는 것(빈 DB·길 옮기기)은 늘 창구로 본다(2026-11-19 sqld 0.24.32에 처음 붙여 봄, 대화 76bf7680a066959c2b71)
  const LIVE = process.env.NEURON_SQL_LIVE_ORIGIN ? { origin: process.env.NEURON_SQL_LIVE_ORIGIN, key: process.env.NEURON_SQL_LIVE_KEY ?? "" } : null;
  async function gateOf(db: string): Promise<{ at: { where: string; key: string }; close(): Promise<void> }> {
    if (LIVE) return { at: { where: LIVE.origin, key: LIVE.key }, close: async () => {} };
    const g = await hranaGate(db, "tok");
    return { at: { where: g.origin, key: "tok" }, close: () => g.close() };
  }

  it("옮긴 글이 문서를 만들고 칸을 두고 행을 넣고 찾고 읽는다(키가 있는 종류)", async () => {
    const { dir, db } = await tmp("dna-sql-wire-");
    const g = await gateOf(db);
    try {
      const out = await runScript(dir, "probe.mjs", g.at, [
        `const top = await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0);`,
        `const db = wire.addedOf((await wire.send(at, { op: "addDoc", parent: top.json.id, title: "메모리", body: "" }, 0)).json);`,
        `await wire.send(at, wire.addFieldsCall(db, [{ name: "상태", type: "select", options: ["씀"] }, { name: "생성시각", type: "created_time" }]), 0);`,
        `const row = wire.addedOf((await wire.send(at, wire.addCall(db, { title: "한 줄", values: { 상태: "씀" } }), 0)).json);`,
        `await wire.send(at, wire.appendCall(row, "더한 글"), 0);`,
        `const found = wire.rowsOf((await wire.send(at, wire.rowsCall(db, { 상태: "씀" }), 0)).json);`,
        `const page = wire.pageOf((await wire.send(at, wire.pageCall(db, { limit: 10 }), 0)).json);`,
        `const doc = wire.docOf((await wire.send(at, wire.docCall(row), 0)).json);`,
        `const bad = await wire.send(at, wire.addCall(db, { title: "x", values: { 상태: "없는 선택지" } }), 0);`,
        `console.log(JSON.stringify({ keyNeeded: wire.keyNeeded(), found, created: typeof page.rows[0].values["생성시각"], body: doc.body, bad: typeof bad.error, link: wire.docLink(at.where, row) === at.where + "#" + row }));`,
      ]);
      expect(out).toEqual({ keyNeeded: true, found: [{ id: expect.any(String), title: "한 줄" }], created: "string", body: "더한 글", bad: "string", link: true });
    } finally { await g.close(); }
  });

  it("표가 없는 빈 DB는 읽기가 비고, 틀린 키는 refused, 닿지 못하면 unreached다(짐작하지 않는다)", async () => {
    const { dir, db } = await tmp("dna-sql-key-");
    const g = await hranaGate(db, "tok");
    try {
      const out = await runScript(dir, "probe.mjs", { where: g.origin, key: "tok" }, [
        `const empty = await wire.send(at, { op: "all" }, 0);`,
        `const wrong = await wire.send({ ...at, key: "nope" }, wire.docCall("0123456789abcdef"), 0);`,
        `const gone = await wire.send({ ...at, where: "http://127.0.0.1:1" }, wire.docCall("0123456789abcdef"), 2000);`,
        `console.log(JSON.stringify({ empty: empty.json, wrong: { refused: wrong.refused === true, error: typeof wrong.error }, gone: { unreached: gone.unreached === true, error: typeof gone.error } }));`,
      ]);
      expect(out).toEqual({ empty: { ids: [] }, wrong: { refused: true, error: "string" }, gone: { unreached: true, error: "string" } });
    } finally { await g.close(); }
  });

  it("창구가 흐름의 다른 길(base_url)을 알려 주면 그 흐름의 뒤 요청은 그 길로 간다", async () => {
    const { dir, db } = await tmp("dna-sql-moved-");
    const g = await hranaGate(db, "tok", { moved: "/moved" });
    try {
      const out = await runScript(dir, "probe.mjs", { where: g.origin, key: "tok" }, [
        `const top = wire.addedOf((await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0)).json);`,
        `console.log(JSON.stringify({ made: typeof top }));`,
      ]);
      expect(out).toEqual({ made: "string" });
      // 흐름의 첫 요청(baton 없음)은 원천 주소로, 이어 쓰는 요청(baton 있음)은 알려 준 길로
      expect(g.seen.filter((x) => x.baton === null).every((x) => x.path === "/v3/pipeline")).toBe(true);
      expect(g.seen.filter((x) => x.baton !== null).map((x) => x.path)).toEqual(expect.arrayContaining(["/moved/v3/pipeline"]));
      expect(g.seen.filter((x) => x.baton !== null).every((x) => x.path === "/moved/v3/pipeline")).toBe(true);
    } finally { await g.close(); }
  });

  it("여러 PC(프로세스)가 같은 행 끝에 덧붙이고 고유 칸에 같은 값을 넣어도, 덧붙인 글은 모두 남고 고유 값은 하나만 들어간다 @intent principle:data.no-loss@2", async () => {
    const { dir, db } = await tmp("dna-sql-lock-");
    const g = await gateOf(db);
    const at = g.at;
    try {
      const { db: dbId, row } = await runScript(dir, "seed.mjs", at, [
        `const top = wire.addedOf((await wire.send(at, { op: "addDoc", parent: null, title: "집", body: "" }, 0)).json);`,
        `const db = wire.addedOf((await wire.send(at, { op: "addDoc", parent: top, title: "메모리", body: "" }, 0)).json);`,
        `await wire.send(at, { op: "addFields", ref: db, fields: [{ name: "키", type: "text", unique: true }] }, 0);`,
        `const row = wire.addedOf((await wire.send(at, wire.addCall(db, { title: "한 줄", body: "" }), 0)).json);`,
        `console.log(JSON.stringify({ db, row }));`,
      ]) as { db: string; row: string };
      const P = 6, N = 10;
      const outs = await Promise.all(Array.from({ length: P }, (_, p) => runScript(dir, `w${p}.mjs`, at, [
        `const errors = [];`,
        `for (let i = 0; i < ${N}; i++) { const r = await wire.send(at, wire.appendCall(${JSON.stringify(row)}, "p${p}-" + i), 0); if (r.error) errors.push(r.error); }`,
        `const u = await wire.send(at, wire.addCall(${JSON.stringify(dbId)}, { title: "고유 p${p}", values: { 키: "같은 값" } }), 0);`,
        `console.log(JSON.stringify({ errors, unique: !u.error }));`,
      ]))) as { errors: string[]; unique: boolean }[];
      expect(outs.flatMap((o) => o.errors)).toEqual([]);
      expect(outs.filter((o) => o.unique).length).toBe(1);
      const doc = await runScript(dir, "read.mjs", at, [`console.log(JSON.stringify(wire.docOf((await wire.send(at, wire.docCall(${JSON.stringify(row)}), 0)).json)));`]) as { body: string; revision: number };
      const lines = doc.body.split("\n\n").filter(Boolean);
      expect(lines.length).toBe(P * N);
      expect(new Set(lines).size).toBe(P * N);
      expect(doc.revision).toBe(1 + P * N);
    } finally { await g.close(); }
  }, 60_000);
});
