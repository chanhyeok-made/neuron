/**
 * 검사 바닥 한 문(가짜 포트): 늘면 막고, 줄면 통과, 같은 입력은 다시 돌지 않고, 닿지 않으면 돌지 않고, CI는 기록 없이 모두
 * @intent principle:meta.check-over-memory@2 principle:code.decisive-checks@1
 */
import { describe, expect, it } from "vitest";
import type { FloorCheck, FloorDecl } from "../contract";
import type { FloorMemo, FloorPasses, FloorRepo, FloorTree } from "../ports";
import { planFloor, runFloor } from "./floor";

const tree = (files: Record<string, string>): FloorTree => ({ files: () => Object.keys(files), read: (ps) => new Map(ps.filter((p) => p in files).map((p) => [p, files[p]!])) });
const skip = (n: string) => ["  it", `.skip("${n}", () => {});`].join("");
const SKIP: FloorCheck = { count: { files: ["src/**/*.test.ts"], pattern: "^\\s*it\\.skip\\(" }, why: "왜", link: "https://example.com/r", instead: "대신" };
const decl: FloorDecl = { checks: { skip: SKIP, tsc: { run: "tsc", paths: ["src/**"] }, ios: { run: "swift test", paths: ["ios/**"] } } };

function place(work: Record<string, string>, base: Record<string, string>, changed: string[], o: { present?: readonly string[]; code?: number; head?: string; fails?: readonly string[]; env?: Record<string, string>; pool?: Set<string>; codes?: Record<string, number> } = {}) {
  const saved: Record<string, FloorMemo> = {};
  const ran: string[] = [], pool = o.pool ?? new Set<string>();
  const repo: FloorRepo = {
    head: () => o.head ?? "h1",
    work: { ...tree(work), digest: (ps) => new Map(ps.map((p) => [p, String(work[p]?.length ?? -1) + work[p]])), present: (p) => p in work || (o.present ?? []).includes(p) },
    base: () => ({ sha: "b1", how: "갈래", tree: tree(base) }),
    changed: () => changed,
  };
  const passes: FloorPasses = { read: () => ({ ...saved }), put: (id, m) => { if (m) saved[id] = m; else delete saved[id]; }, shared: (k) => pool.has(k), share: (k) => { pool.add(k); }, hash: (s) => s };
  // 명령마다 끝 코드: fails에 든 명령은 1, 나머지는 code(기본 0)
  const codeOf = (c: string) => o.codes?.[c] ?? ((o.fails ?? []).includes(c) ? 1 : o.code ?? 0);
  return { ports: { repo, passes, runner: { env: (n: string) => o.env?.[n] ?? null, run: async (c: string) => { ran.push(c); const code = codeOf(c); return { code, tail: code ? "sh: tsc: command not found" : "", ms: 1 }; } } }, ran, saved: () => saved, work };
}

describe("검사 바닥 한 문", () => {
  it("어긋남이 기준 판보다 늘면 막고 왜·근거·대신을 보인다", async () => {
    const p = place({ "src/a.test.ts": [skip("a"), skip("b")].join("\n") }, { "src/a.test.ts": skip("a") }, ["src/a.test.ts"]);
    const r = await runFloor(decl, p.ports);
    expect(r.ok).toBe(false);
    expect(r.text).toContain("기준선 1개에서 2개로");
    expect(r.text).toContain("  왜: 왜\n  근거: https://example.com/r\n  대신: 대신");
    expect(p.saved().skip).toBeUndefined();
  });
  it("줄면 통과하고 줄었다고 알린다(기준선을 적는 곳이 없다: 다음 기준 판이 곧 낮은 기준선)", async () => {
    const p = place({ "src/a.test.ts": "" }, { "src/a.test.ts": [skip("a"), skip("b")].join("\n") }, ["src/a.test.ts"]);
    const r = await runFloor(decl, p.ports);
    expect(r.ok).toBe(true);
    expect(r.text).toContain("기준선 2개에서 줄었어요");
  });
  it("바뀐 경로가 닿는 검사만 돌고, 같은 입력의 두 번째는 다시 돌지 않는다", async () => {
    const p = place({ "src/a.ts": "x", "src/a.test.ts": "" }, { "src/a.ts": "", "src/a.test.ts": "" }, ["src/a.ts", "src/a.test.ts"]);
    const first = await runFloor(decl, p.ports);
    expect(first.results.map((r) => [r.id, r.kind])).toEqual([["skip", "count"], ["tsc", "run"], ["ios", "untouched"]]);
    expect(p.ran).toEqual(["tsc"]);
    const second = await runFloor(decl, p.ports);
    expect(second.results.map((r) => r.kind)).toEqual(["cached", "cached", "untouched"]);
    expect(p.ran).toEqual(["tsc"]);
  });
  it("env에 적은 값이 바뀌면 파일이 같아도 다시 돈다: 시험의 일부만 돈 통과가 전체 통과로 쓰이지 않는다", async () => {
    const env: Record<string, string> = { SHARD: "1/2" };
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { env });
    const d: FloorDecl = { checks: { test: { run: "vitest", paths: ["src/**"], env: ["SHARD"] } } };
    const kind = async () => (await runFloor(d, p.ports)).results[0]!.kind;
    expect([await kind(), await kind()]).toEqual(["run", "cached"]);
    delete env.SHARD;
    expect(await kind()).toBe("run");
  });
  it("고르게 한 파일이 제 paths 밖(always·with·unclaimed)이어도 그 파일이 바뀌면 다시 돈다: 옛 통과를 다시 쓰지 않는다", async () => {
    const lib: FloorCheck = { run: "lib", paths: ["lib/**"] };
    const cases: [string, FloorDecl][] = [
      ["runner.mjs", { checks: { lib, app: { run: "app", paths: ["app/**"] } }, always: ["runner.mjs"] }],
      ["lib/a.ts", { checks: { lib, mid: { run: "mid", paths: ["mid/**"], with: ["lib"] }, app: { run: "app", paths: ["app/**"], with: ["mid"] } } }],
      ["new/x.ts", { checks: { lib, app: { run: "app", paths: ["app/**"] } }, unclaimed: { select: "all" } }],
    ];
    for (const [file, d] of cases) {
      const p = place({ "app/a.ts": "x", [file]: "1" }, {}, [file]);
      const app = async () => (await runFloor(d, p.ports)).results.find((r) => r.id === "app")!.kind;
      expect([file, await app(), await app()]).toEqual([file, "run", "cached"]);
      p.work[file] = "2";
      expect([file, await app()]).toEqual([file, "run"]);
    }
  });
  it("needs의 경로가 없으면 돌리지 않고 준비 안 됨으로 막는다: 어긋남의 까닭(왜·근거·대신) 대신 먼저 할 명령을 보이고, 통과로 적지 않는다", async () => {
    const d: FloorDecl = { checks: { tsc: { run: "tsc", paths: ["src/**"], needs: { node_modules: "npm ci" }, why: "형이 틀리면", instead: "고쳐요" } } };
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    const r = await runFloor(d, p.ports);
    expect(p.ran).toEqual([]);
    expect(r.ok).toBe(false);
    expect(r.text).toBe(["기준 판: b1(갈래) · 바뀐 경로 1개", "🟡 tsc: 준비가 안 돼 막았어요(어긋남이 아니에요)", "  없음: node_modules · 먼저: `npm ci`", "막혔어요: 준비 안 됨 1개 검사(준비한 뒤 다시 돌려요)"].join("\n"));
    expect(p.saved().tsc).toBeUndefined();
    const ready = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { present: ["node_modules"] });
    expect((await runFloor(d, ready.ports)).ok).toBe(true);
    expect(ready.ran).toEqual(["tsc"]);
  });
  it("명령을 찾지 못하면(127) 어긋남이 아니라 준비 안 됨으로 막는다", async () => {
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { code: 127 });
    const r = await runFloor({ checks: { tsc: { run: "tsc", paths: ["src/**"] } } }, p.ports);
    expect(r.ok).toBe(false);
    expect(r.results.map((x) => x.kind)).toEqual(["unready"]);
    expect(r.text).toContain("🟡 tsc: 준비가 안 돼 막았어요(어긋남이 아니에요)\n  `tsc`가 127로 끝났어요: 명령을 찾지 못했어요");
    expect(r.text).toContain("    sh: tsc: command not found");
    expect(r.text).not.toContain("🔴");
  });
  it("CI는 모든 검사를 돌리고 통과 기록을 읽지도 쓰지도 않는다", async () => {
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    await runFloor(decl, p.ports);
    const ci = await runFloor(decl, p.ports, { ci: true });
    expect(ci.results.map((r) => r.kind)).toEqual(["count", "run", "run"]);
    expect(p.ran).toEqual(["tsc", "tsc", "swift test"]);
  });
  it("CI에 changed를 주면 바뀐 경로로 고르고, 기록 없이 돌고, 돌지 않은 검사까지 검사별 결과에 싣는다", async () => {
    const p = place({ "src/a.ts": "x", "src/a.test.ts": "" }, { "src/a.ts": "", "src/a.test.ts": "" }, ["src/a.ts"]);
    await runFloor(decl, p.ports);
    const ci = await runFloor(decl, p.ports, { ci: true, changed: true });
    expect(ci.results.map((r) => [r.id, r.kind])).toEqual([["skip", "untouched"], ["tsc", "run"], ["ios", "untouched"]]);
    expect(p.ran).toEqual(["tsc", "tsc"]);
    expect(ci.report).toEqual({ v: 3, ok: true, base: "b1", select: "changed", changed: 1, scope: null, checks: { skip: { result: "untouched", kind: "count" }, tsc: { result: "pass", kind: "run", code: 0, ms: 1 }, ios: { result: "untouched", kind: "run" } } });
  });
  it("CI에 changed를 줘도 기준 판이 지금 커밋 자신이면 견줄 것이 없어 모두 고르고 그렇다고 적는다(바뀐 경로 0개로 조용히 초록이 되지 않게)", async () => {
    const p = place({ "src/a.ts": "x" }, { "src/a.ts": "x" }, [], { head: "b1" });
    const ci = await runFloor(decl, p.ports, { ci: true, changed: true });
    expect(p.ran).toEqual(["tsc", "swift test"]);
    expect(ci.report?.select).toBe("all");
    expect(ci.text).toContain("기준 판이 지금 커밋 자신이라 견줄 바뀐 경로가 없어 모든 검사를 골랐어요");
  });
  it("after의 앞 검사가 막히면 뒤 검사는 돌지 않고 skipped로 싣고 통과로 적지 않는다. 앞 검사가 지나면 돈다", async () => {
    const d: FloorDecl = { checks: { test: { run: "vitest", paths: ["src/**"], after: ["tsc"] }, tsc: { run: "tsc", paths: ["src/**"] } } };
    const bad = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { code: 1 });
    const r = await runFloor(d, bad.ports);
    expect(bad.ran).toEqual(["tsc"]);
    expect(r.ok).toBe(false);
    expect(r.results.map((x) => [x.id, x.kind])).toEqual([["test", "skipped"], ["tsc", "run"]]);
    expect(r.report?.checks.test).toEqual({ result: "skipped", kind: "run", after: ["tsc"] });
    expect(r.text).toContain("⏸️ test: 앞 검사(tsc)가 막혀 돌지 않았어요(통과가 아니에요)");
    expect(bad.saved().test).toBeUndefined();
    const good = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    expect((await runFloor(d, good.ports)).ok).toBe(true);
    expect(good.ran).toEqual(["tsc", "vitest"]);
  });
  it("검사를 여러 일에 나누면(only·except) 맡은 검사와 그 앞 검사(after)만 돌고, 나머지는 elsewhere로 실어 두 판을 합치면 모든 검사가 한 번씩 맡겨진다", async () => {
    const d: FloorDecl = { checks: { tsc: { run: "tsc", paths: ["src/**"] }, seat: { run: "vitest seat", paths: ["src/**"], after: ["tsc"] }, phone: { run: "vitest phone", paths: ["src/**"], after: ["tsc"] }, ios: { run: "swift test", paths: ["ios/**"] } } };
    const a = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    const ra = await runFloor(d, a.ports, { ci: true, changed: true, scope: { only: ["seat"] } });
    expect(a.ran).toEqual(["tsc", "vitest seat"]);
    expect(ra.report?.scope).toEqual(["tsc", "seat"]);
    expect(ra.report?.checks).toEqual({ tsc: { result: "pass", kind: "run", code: 0, ms: 1 }, seat: { result: "pass", kind: "run", code: 0, ms: 1 }, phone: { result: "elsewhere", kind: "run" }, ios: { result: "elsewhere", kind: "run" } });
    expect(ra.text).toContain("↪️ phone: 이 판이 맡지 않았어요");
    const b = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    const rb = await runFloor(d, b.ports, { ci: true, changed: true, scope: { except: ["seat"] } });
    expect(b.ran).toEqual(["tsc", "vitest phone"]);
    expect(rb.report?.checks).toEqual({ tsc: { result: "pass", kind: "run", code: 0, ms: 1 }, seat: { result: "elsewhere", kind: "run" }, phone: { result: "pass", kind: "run", code: 0, ms: 1 }, ios: { result: "untouched", kind: "run" } });
    // 앞 검사가 막히면 나눈 판에서도 뒤 검사는 돌지 않는다
    const bad = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { code: 1 });
    const rbad = await runFloor(d, bad.ports, { ci: true, scope: { only: ["seat"] } });
    expect(bad.ran).toEqual(["tsc"]);
    expect(rbad.report?.checks.seat).toEqual({ result: "skipped", kind: "run", after: ["tsc"] });
  });
  it("선언에 없는 검사를 맡으라 하거나 모두 빼면 짐작하지 않고 돌지 않는다", async () => {
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    const r = await runFloor(decl, p.ports, { ci: true, scope: { only: ["test-seat"] } });
    expect(r.ok).toBe(false);
    expect(r.report).toBeUndefined();
    expect(r.text).toBe("맡을 검사를 고르지 못해 돌지 않았어요: 선언에 없는 검사예요: test-seat(있는 검사: skip, tsc, ios)");
    expect((await runFloor(decl, p.ports, { ci: true, scope: { except: ["skip", "tsc", "ios"] } })).ok).toBe(false);
    expect(p.ran).toEqual([]);
  });
  it("선언이 없거나 틀리면 돌지 않고 실패한다", async () => {
    const p = place({}, {}, []);
    expect((await runFloor(undefined, p.ports)).ok).toBe(false);
    const bad = await runFloor({ checks: { a: { count: SKIP.count } } }, p.ports);
    expect(bad.ok).toBe(false);
    expect(bad.text).toContain("why·link·instead를 꼭 적어요");
  });
  it("통과 기록은 검사마다 끝나는 대로 적는다: 판이 중간에 끊겨도 앞서 통과한 검사는 다음 판에서 다시 돌지 않는다", async () => {
    const p = place({ "src/a.ts": "x", "ios/A.swift": "x" }, {}, ["src/a.ts", "ios/A.swift"]);
    const cut = { ...p.ports, runner: { ...p.ports.runner, run: async (c: string) => { if (c === "swift test") throw new Error("끊김"); return p.ports.runner.run(c); } } };
    await expect(runFloor(decl, cut)).rejects.toThrow("끊김");
    expect(p.ran).toEqual(["tsc"]);
    const again = await runFloor(decl, p.ports);
    expect(again.results.map((r) => [r.id, r.kind])).toEqual([["skip", "untouched"], ["tsc", "cached"], ["ios", "run"]]);
    expect(p.ran).toEqual(["tsc", "swift test"]);
  });
  it("같은 입력으로 막힌 명령은 고침 없이 다시 부르면 돌지 않고 지난 실패를 보인다. --again이거나 입력이 바뀌면 다시 돈다", async () => {
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { fails: ["tsc"] });
    expect((await runFloor(decl, p.ports)).ok).toBe(false);
    expect(p.ran).toEqual(["tsc"]);
    const same = await runFloor(decl, p.ports);
    expect(p.ran).toEqual(["tsc"]);
    expect(same.ok).toBe(false);
    expect(same.text).toContain("🔴 tsc: 같은 입력으로 지난번에 `tsc`가 1로 끝나 다시 돌지 않았어요");
    expect(same.text).toContain("    sh: tsc: command not found");
    expect(same.report?.checks.tsc).toEqual({ result: "fail", kind: "run", code: 1, ms: 1 });
    await runFloor(decl, p.ports, { again: true });
    expect(p.ran).toEqual(["tsc", "tsc"]);
    p.work["src/a.ts"] = "고침";
    await runFloor(decl, p.ports);
    expect(p.ran).toEqual(["tsc", "tsc", "tsc"]);
  });
  it("통과 기록을 못 적어도 막지 않고, 다음에 다시 돈다고 적는다", async () => {
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    const r = await runFloor(decl, { ...p.ports, passes: { ...p.ports.passes, put: () => { throw new Error("EPERM"); } } });
    expect(r.ok).toBe(true);
    expect(r.text).toContain("통과 기록을 적지 못했어요(다음에 같은 입력도 다시 돌아요): EPERM");
  });
  it("--plan은 돌리지 않고, 같은 인자로 돌면 돌 검사만 낸다(나눈 판에 고를 것이 없으면 빈 run, 기준 판이 자기 자신이면 모두)", async () => {
    const d: FloorDecl = { checks: { tsc: { run: "tsc", paths: ["src/**"] }, ios: { run: "swift test", paths: ["ios/**"], after: ["tsc"] }, web: { run: "vitest", paths: ["web/**"] } } };
    const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
    const o = { ci: true, changed: true, scope: { only: ["ios"] } } as const;
    expect(planFloor(d, p.ports.repo, o)).toEqual({ ok: true, plan: { v: 1, base: "b1", select: "changed", why: null, changed: 1, scope: ["tsc", "ios"], run: ["tsc"] } });
    expect(p.ran).toEqual([]);
    await runFloor(d, p.ports, o);
    expect(p.ran).toEqual(["tsc"]);
    const web = planFloor(d, p.ports.repo, { ci: true, changed: true, scope: { only: ["web"] } });
    expect(web.ok && web.plan.run).toEqual([]);
    const self = place({ "src/a.ts": "x" }, {}, [], { head: "b1" });
    const all = planFloor(d, self.ports.repo, { ci: true, changed: true });
    expect(all.ok && [all.plan.select, all.plan.why, all.plan.run]).toEqual(["all", "self-base", ["tsc", "ios", "web"]]);
    expect(planFloor(d, p.ports.repo, { scope: { only: ["nope"] } }).ok).toBe(false);
  });
  describe("좁게 돌기(narrow)", () => {
    const d: FloorDecl = { checks: { test: { run: "all", paths: ["src/**"], narrow: { run: "touched unit" } } } };
    it("기준 커밋을 붙여 좁게 돌고, 전체 통과로 적지 않는다: --all은 전체를 돌고, 전체 통과 뒤에는 좁은 것도 다시 돌지 않는다", async () => {
      const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
      const r = await runFloor(d, p.ports);
      expect(p.ran).toEqual(["touched unit b1"]);
      expect(r.text).toContain("바뀐 것에 닿는 시험만, 전체는 CI가 돌려요");
      expect(r.report!.checks.test).toEqual({ result: "pass", kind: "run", code: 0, ms: 1, narrow: true });
      expect((await runFloor(d, p.ports)).results).toEqual([{ id: "test", kind: "cached", narrow: true }]);
      await runFloor(d, p.ports, { all: true });
      expect((await runFloor(d, p.ports)).results).toEqual([{ id: "test", kind: "cached" }]);
      expect(p.ran).toEqual(["touched unit b1", "all"]);
    });
    it("좁은 통과는 검사가 닿는 경로 밖이 바뀌어도 이어받지 않는다", async () => {
      const files: Record<string, string> = { "src/a.ts": "x", "notes.md": "1" };
      const p = place(files, {}, ["src/a.ts"]);
      await runFloor(d, p.ports);
      files["notes.md"] = "2";
      await runFloor(d, p.ports);
      expect(p.ran).toEqual(["touched unit b1", "touched unit b1"]);
    });
    it("CI는 바뀐 경로로 골라도 전체를 돈다", async () => {
      const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"]);
      await runFloor(d, p.ports, { ci: true, changed: true });
      expect(p.ran).toEqual(["all"]);
    });
    it("선언 파일이 바뀌었으면 묻지 않고 전체를 돌고 까닭을 적는다", async () => {
      const p = place({ "src/a.ts": "x", "floor.json": "" }, {}, ["src/a.ts", "floor.json"]);
      const r = await runFloor(d, p.ports, { always: ["floor.json"] });
      expect(p.ran).toEqual(["all"]);
      expect(r.text).toContain("전체를 돌렸어요(선언 파일이 바뀌었어요)");
    });
    it("명령이 75로 끝나면 모름: 전체를 돌고 전체의 결과로 적는다", async () => {
      const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { codes: { "touched unit b1": 75 } });
      const r = await runFloor(d, p.ports);
      expect(p.ran).toEqual(["touched unit b1", "all"]);
      expect(r.text).toContain("전체를 돌렸어요(좁은 명령이 닿는 시험을 정하지 못했어요)");
      expect(r.report!.checks.test).toEqual({ result: "pass", kind: "run", code: 0, ms: 1 });
      expect((await runFloor(d, p.ports)).results).toEqual([{ id: "test", kind: "cached" }]);
    });
    it("좁은 것이 막히면 전체를 돌지 않고 막고, 모름 뒤 전체가 막혀도 고침 없이 다시 돌지 않는다", async () => {
      const red = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { codes: { "touched unit b1": 1 } });
      expect((await runFloor(d, red.ports)).ok).toBe(false);
      expect((await runFloor(d, red.ports)).ok).toBe(false);
      expect(red.ran).toEqual(["touched unit b1"]);
      const p = place({ "src/a.ts": "x" }, {}, ["src/a.ts"], { codes: { "touched unit b1": 75, all: 1 } });
      expect((await runFloor(d, p.ports)).ok).toBe(false);
      expect((await runFloor(d, p.ports)).ok).toBe(false);
      expect(p.ran).toEqual(["touched unit b1", "all"]);
    });
  });
  it("도는 동안 파일이 바뀌었으면 통과를 적지도 나누지도 않고 그렇다고 알린다", async () => {
    const files: Record<string, string> = { "src/a.ts": "x" }, pool = new Set<string>();
    const p = place(files, {}, ["src/a.ts"], { pool });
    const run = p.ports.runner.run;
    p.ports.runner.run = async (c) => { files["src/a.ts"] = "y"; return run(c); };
    const r = await runFloor({ checks: { tsc: { run: "tsc", paths: ["src/**"] } } }, p.ports);
    expect([r.ok, pool.size, p.saved()]).toEqual([true, 0, {}]);
    expect(r.text).toContain("tsc가 도는 동안 파일이 바뀌었어요");
  });
  it("같은 저장소의 다른 일터가 같은 내용으로 통과했으면 이어받고, 내용이 다르거나 막혔거나 CI면 돈다", async () => {
    const pool = new Set<string>(), d: FloorDecl = { checks: { tsc: { run: "tsc", paths: ["src/**"] } } };
    const at = async (text: string, o: { ci?: boolean; code?: number } = {}) => {
      const p = place({ "src/a.ts": text }, {}, ["src/a.ts"], { pool, code: o.code });
      await runFloor(d, p.ports, { ci: o.ci });
      return p.ran.length;
    };
    expect([await at("x", { code: 1 }), await at("x"), await at("x"), await at("y"), await at("x", { ci: true })]).toEqual([1, 1, 0, 1, 1]);
  });
});
