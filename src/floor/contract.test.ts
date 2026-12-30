/**
 * 검사 바닥 선언의 모양: 세는 검사는 까닭·근거·대신 쓸 것이 비면 선언이 실패한다
 * @intent principle:code.decisive-checks@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { floorPaths, floorProblems } from "./contract";

const count = { files: ["src/**/*.test.ts"], pattern: "x\\(" };
const full = { count, why: "왜", link: "https://example.com/rule", instead: "대신" };

describe("검사 바닥 선언", () => {
  it("맞는 선언은 문제가 없다", () => {
    expect(floorProblems({ checks: { "skip-needs-issue": full, typecheck: { run: "tsc", paths: ["src/**"] } } })).toEqual([]);
  });
  it("세는 검사의 why·link·instead가 비거나 없으면 실패하고, 빈 칸을 이름으로 말한다", () => {
    expect(floorProblems({ checks: { a: { count } } })).toEqual(["floor.checks.a: 세는 검사는 why·link·instead를 꼭 적어요(막을 때 왜 막는지·근거 주소·대신 쓸 것을 그 자리에서 보여 줘요)"]);
    expect(floorProblems({ checks: { a: { ...full, why: "  " } } })[0]).toContain("세는 검사는 why를 꼭 적어요");
    expect(floorProblems({ checks: { a: { ...full, instead: "" } } })[0]).toContain("세는 검사는 instead를 꼭 적어요");
  });
  it("근거는 주소여야 한다", () => {
    expect(floorProblems({ checks: { a: { ...full, link: "원칙 문서" } } })).toEqual(["floor.checks.a.link는 근거 주소(http(s)://…)예요"]);
  });
  it("틀린 모양은 짐작하지 않고 한 줄씩 막는다", () => {
    expect(floorProblems(undefined)).toEqual(["floor.checks가 없어요(검사 id → 검사)"]);
    expect(floorProblems({ checks: {} })[0]).toContain("비었어요");
    expect(floorProblems({ checks: { A: full } })[0]).toContain("id는 소문자");
    expect(floorProblems({ checks: { a: { ...full, run: "x" } } })[0]).toContain("꼭 하나");
    expect(floorProblems({ checks: { a: { ...full, count: { files: [], pattern: "(" } } } })).toEqual([
      "floor.checks.a.count.files는 빈 글 없는 글롭 목록이에요(하나 이상)",
      expect.stringContaining("floor.checks.a.count.pattern가 정규식이 아니에요"),
    ]);
    expect(floorProblems({ checks: { a: { run: "tsc" } } })).toEqual(["floor.checks.a: 돌리는 검사는 닿는 경로(paths)를 적어요(바뀐 경로로 고를 수 있게)"]);
  });
  it("needs는 돌리는 검사에만, 저장소 뿌리 아래 경로 → 만드는 명령", () => {
    const run = { run: "tsc", paths: ["src/**"] };
    expect(floorProblems({ checks: { a: { ...run, needs: { node_modules: "npm ci" } } } })).toEqual([]);
    expect(floorProblems({ checks: { a: { ...full, needs: { node_modules: "npm ci" } } } })).toEqual(["floor.checks.a.needs는 돌리는 검사(run)에만 적어요(세는 검사는 준비할 것이 없어요)"]);
    expect(floorProblems({ checks: { a: { ...run, needs: { "../x": "npm ci", node_modules: " " } } } })).toEqual([
      'floor.checks.a.needs["../x"]: 경로는 저장소 뿌리 아래예요(앞 /·.. 없이)',
      'floor.checks.a.needs["node_modules"]: 그 경로를 만드는 명령을 적어요(없을 때 막는 글에 보여요)',
    ]);
    expect(floorProblems({ checks: { a: { ...run, needs: ["node_modules"] } } })).toEqual(['floor.checks.a.needs는 { "<경로>": "<만드는 명령>" }이에요(하나 이상)']);
  });
  it("base는 돌리는 검사에만, true만", () => {
    const run = { run: "node x.mjs", paths: ["src/**"] };
    expect(floorProblems({ checks: { a: { ...run, base: true } } })).toEqual([]);
    expect(floorProblems({ checks: { a: { ...run, base: false } } } as never)).toEqual(["floor.checks.a.base는 true만 적어요(기준 판을 읽는 명령이면)"]);
    expect(floorProblems({ checks: { a: { ...full, base: true } } } as never)).toEqual(["floor.checks.a.base는 돌리는 검사(run)에만 적어요(세는 검사는 늘 기준 판과 견줘요)"]);
    expect(floorProblems({ checks: { a: { ...run, env: ["SHARD"] } } })).toEqual([]);
    expect(floorProblems({ checks: { a: { ...run, env: ["SHARD=1"] } } })).toEqual(["floor.checks.a.env는 환경 변수 이름의 목록이에요(하나 이상, 값은 적지 않아요)"]);
    expect(floorProblems({ checks: { a: { ...full, env: ["SHARD"] } } } as never)).toEqual(["floor.checks.a.env는 돌리는 검사(run)에만 적어요(세는 검사는 환경 변수를 읽지 않아요)"]);
  });
  it("세는 검사의 닿는 경로는 비우면 세는 파일", () => {
    expect(floorPaths(full)).toEqual(["src/**/*.test.ts"]);
    expect(floorPaths({ ...full, paths: ["a/**"] })).toEqual(["a/**"]);
  });
  it("묶음 칸: with·after는 있는 다른 검사, after는 고리 없이, 빼기만 있는 글롭 목록은 아무것도 닿지 않아 막는다", () => {
    const run = (o: object) => ({ run: "x", paths: ["src/**"], ...o });
    expect(floorProblems({ checks: { a: run({ after: ["b"] }), b: run({ with: ["a"] }) }, always: ["package.json"], unclaimed: { select: "all", by: ["a"], quiet: ["*.md"] } })).toEqual([]);
    expect(floorProblems({ checks: { a: run({ after: ["z"], with: ["a"] }) } })).toEqual(["floor.checks.a.with에 자기 자신(a)을 적었어요", "floor.checks.a.after의 z는 floor.checks에 없는 검사예요"]);
    expect(floorProblems({ checks: { a: run({ after: ["b"] }), b: run({ after: ["a"] }) } })).toEqual(["floor.checks의 after가 고리를 이뤄요(a → b → a): 어느 것도 먼저 돌 수 없어요"]);
    expect(floorProblems({ checks: { a: run({ paths: ["!src/x/**"] }) }, unclaimed: "all" })).toEqual(['floor.unclaimed는 { select: "all", by?, quiet? }예요(없으면 모르는 경로로 고르지 않아요)', 'floor.checks.a.paths에 빼기("!")가 아닌 글롭이 하나는 있어야 해요(빼기만으로는 아무것도 닿지 않아요)']);
    expect(floorProblems({ checks: { a: run({}) }, unclaimed: { select: "some", by: ["z"], quiet: ["!*.md"], claims: false } })).toEqual([
      'floor.unclaimed.select는 "all"(모두)이에요',
      "floor.unclaimed.claims는 모르는 칸이에요(select·by·quiet)",
      "floor.unclaimed.by의 z는 floor.checks에 없는 검사예요",
      'floor.unclaimed.quiet에 빼기("!")가 아닌 글롭이 하나는 있어야 해요(빼기만으로는 아무것도 닿지 않아요)',
    ]);
    expect(floorProblems({ checks: { a: run({}), bounds: run({ paths: ["**"] }) }, unclaimed: { select: "all" } })).toEqual(['floor.unclaimed: bounds의 paths "**"가 모든 경로를 가져가 모르는 경로가 생기지 않아요. by에 경로를 가져갈 검사만 적어 bounds를 빼요']);
    expect(floorProblems({ checks: { a: run({}), bounds: run({ paths: ["**"] }) }, unclaimed: { select: "all", by: ["a"] } })).toEqual([]);
    expect(floorProblems({ checks: { a: run({ paths: ["**", "!ios/**"] }) }, unclaimed: { select: "all" } })).toEqual([]);
  });
  it("narrow는 돌리는 검사에만, 명령 하나만 적고 모르는 칸은 막는다", () => {
    const of = (n: unknown) => floorProblems({ checks: { a: { run: "vitest run", paths: ["src/**"], narrow: n } } });
    expect(of({ run: "node touched.mjs" })).toEqual([]);
    expect(of({ run: " ", files: ["src/**"] })).toEqual([expect.stringContaining("floor.checks.a.narrow.files는 모르는 칸이에요"), expect.stringContaining("floor.checks.a.narrow.run은 빈 글이 아닌 명령이에요")]);
    expect(of("node touched.mjs")).toEqual(["floor.checks.a.narrow는 { run }이에요"]);
    expect(floorProblems({ checks: { a: { ...full, narrow: { run: "x" } } } })).toEqual([expect.stringContaining("narrow는 돌리는 검사(run)에만")]);
  });
});
