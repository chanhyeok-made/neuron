/**
 * 검사 바닥의 판정: 세기·고르기·견주기·막는 글
 * @intent principle:code.decisive-checks@1 principle:data.facts-only@3
 */
import { describe, expect, it } from "vitest";
import type { FloorCheck } from "../contract";
import { blocks, hitsIn, inputOf, judgeCount, renderFloor, reportOf, runOrder, selectChecks } from "./floor";

const SKIP = { files: ["src/**/*.test.ts"], pattern: "^\\s*(?:it|test)\\.skip\\(", unlessAbove: "//\\s*skip:\\s*#\\d+\\s+\\S" };
const skipCheck: FloorCheck = { count: SKIP, why: "건너뛴 시험은 조용히 지키던 것을 놓아요", link: "https://example.com/rule", instead: "윗줄에 `// skip: #이슈 까닭`" };
const call = (name: string) => ["  it", `.skip("${name}", () => {});`].join("");

describe("세기", () => {
  it("줄마다 맞는 것을 세고, 바로 윗줄에 까닭이 있으면 세지 않는다", () => {
    const text = [call("a"), "  // skip: #12 서버가 내려가 있어요", call("b"), "  // skip: 까닭만", call("c")].join("\n");
    expect(hitsIn("src/a.test.ts", text, SKIP)).toEqual([{ file: "src/a.test.ts", line: 1, text: 'it.skip("a", () => {});' }, { file: "src/a.test.ts", line: 5, text: 'it.skip("c", () => {});' }]);
  });
  it("늘면 막고, 같거나 줄면 통과(줄면 줄었다고), 기준 판이 없으면 견주지 않는다", () => {
    expect(judgeCount(3, 2).kind).toBe("grew");
    expect(judgeCount(2, 2).kind).toBe("held");
    expect(judgeCount(1, 2).kind).toBe("lowered");
    expect(judgeCount(5, null).kind).toBe("no-base");
    expect(blocks({ id: "a", kind: "count", verdict: judgeCount(3, 2), hits: [] })).toBe(true);
    expect(blocks({ id: "a", kind: "count", verdict: judgeCount(1, 2), hits: [] })).toBe(false);
  });
});

describe("고르기", () => {
  const checks: Record<string, FloorCheck> = { skip: skipCheck, ios: { run: "swift test", paths: ["ios/**"] } };
  it("바뀐 경로가 닿는 검사만, 선언 파일이 바뀌면 모두", () => {
    expect(selectChecks(checks, ["src/a.test.ts"])).toEqual(["skip"]);
    expect(selectChecks(checks, ["ios/App.swift", "README.md"])).toEqual(["ios"]);
    expect(selectChecks(checks, ["README.md"])).toEqual([]);
    expect(selectChecks(checks, ["neuron.config.ts"], { always: ["neuron.config.ts"] })).toEqual(["skip", "ios"]);
  });
  it("묶음 시험: 빼기(!)는 맡는 길처럼, 공용 파일(always)이면 모두, unclaimed all이면 어느 검사에도 안 닿는 경로에 모두, 끌기(with)는 이어서", () => {
    const groups: Record<string, FloorCheck> = {
      phone: { run: "t phone", paths: ["src/**", "!src/seat/**"] },
      seat: { run: "t seat", paths: ["src/seat/**"], with: ["phone"] },
      contract: { run: "t contract", paths: ["test/contract/**"], with: ["seat"] },
      ios: { run: "t ios", paths: ["ios/**"] },
    };
    expect(selectChecks(groups, ["src/seat/a.ts"])).toEqual(["seat", "contract"]);
    expect(selectChecks(groups, ["src/phone/a.ts"])).toEqual(["phone", "seat", "contract"]);
    expect(selectChecks(groups, ["ios/A.swift"])).toEqual(["ios"]);
    expect(selectChecks(groups, ["package-lock.json"], { always: ["package-lock.json", "tsconfig.json"] })).toEqual(["phone", "seat", "contract", "ios"]);
    expect(selectChecks(groups, ["neuron.config.ts"], { always: ["neuron.config.ts"], declared: ["*.json", "!neuron.config.ts"] })).toEqual(["phone", "seat", "contract", "ios"]);
    expect(selectChecks(groups, ["README.md"])).toEqual([]);
    expect(selectChecks(groups, ["README.md"], { unclaimed: { select: "all" } })).toEqual(["phone", "seat", "contract", "ios"]);
    expect(selectChecks(groups, ["ios/A.swift"], { unclaimed: { select: "all" } })).toEqual(["ios"]);
  });
  it("모르는 경로: 가져가기로 세지 않는 검사(by 밖)는 모르는 경로를 가리지 않고, quiet은 알지만 고르지 않는다", () => {
    const groups: Record<string, FloorCheck> = {
      typecheck: { run: "tsc", paths: ["**/*.ts"] },
      bounds: { run: "t bounds", paths: ["**"] },
      phone: { run: "t phone", paths: ["src/phone/**"] },
      docs: { run: "t docs", paths: ["docs/**"] },
    };
    const unclaimed = { select: "all", by: ["phone", "docs"], quiet: ["*.md", ".github/**", "!.github/workflows/ci.yml"] } as const;
    expect(selectChecks(groups, ["src/phone/a.ts"], { unclaimed })).toEqual(["typecheck", "bounds", "phone"]);
    expect(selectChecks(groups, ["src/new/a.ts"], { unclaimed })).toEqual(["typecheck", "bounds", "phone", "docs"]);
    expect(selectChecks(groups, ["README.md", ".github/x.yml"], { unclaimed })).toEqual(["bounds"]);
    expect(selectChecks(groups, [".github/workflows/ci.yml"], { unclaimed })).toEqual(["typecheck", "bounds", "phone", "docs"]);
    expect(selectChecks(groups, ["docs/a.md"], { unclaimed })).toEqual(["bounds", "docs"]);
    expect(selectChecks(groups, ["src/new/a.ts"], { unclaimed: { select: "all" } })).toEqual(["typecheck", "bounds"]);
  });
  it("도는 차례는 after가 앞이고 그 밖에는 선언 차례", () => {
    expect(runOrder({ a: { run: "a", paths: ["x"], after: ["c"] }, b: { run: "b", paths: ["x"] }, c: { run: "c", paths: ["x"] } })).toEqual(["c", "a", "b"]);
  });
  it("입력 글은 파일 차례와 상관없고, 세는 검사와 base를 단 돌리는 검사만 기준 판을 품는다", () => {
    expect(inputOf("skip", skipCheck, [["b", "2"], ["a", "1"]], "s1")).toBe(inputOf("skip", skipCheck, [["a", "1"], ["b", "2"]], "s1"));
    expect(inputOf("skip", skipCheck, [["a", "1"]], "s1")).not.toBe(inputOf("skip", skipCheck, [["a", "1"]], "s2"));
    expect(inputOf("ios", checks.ios!, [["a", "1"]], "s1")).toBe(inputOf("ios", checks.ios!, [["a", "1"]], "s2"));
    const sized: FloorCheck = { run: "node release/large-files.mjs", paths: ["**"], base: true };
    expect(inputOf("large", sized, [["a", "1"]], "s1")).not.toBe(inputOf("large", sized, [["a", "1"]], "s2"));
  });
});

describe("막는 글", () => {
  it("막힌 검사는 그 자리에서 왜·근거·대신과 어긋난 자리를 보여 준다", () => {
    const text = renderFloor({ skip: skipCheck }, [{ id: "skip", kind: "count", verdict: judgeCount(2, 1), hits: [{ file: "src/a.test.ts", line: 3, text: "it.skip(...)" }] }], { base: "abc(origin/main와의 갈래)", changed: 1 });
    expect(text).toContain("🔴 skip: 어긋남이 기준선 1개에서 2개로 늘었어요");
    expect(text).toContain("  왜: 건너뛴 시험은 조용히 지키던 것을 놓아요");
    expect(text).toContain("  근거: https://example.com/rule");
    expect(text).toContain("  대신: 윗줄에 `// skip: #이슈 까닭`");
    expect(text).toContain("    src/a.test.ts:3  it.skip(...)");
    expect(text.split("\n").at(-1)).toBe("막혔어요: 어긋남 1개 검사");
  });
  it("통과·건너뜀·지난 통과는 한 줄씩", () => {
    const text = renderFloor({ skip: skipCheck, ios: { run: "swift test", paths: ["ios/**"] } }, [{ id: "skip", kind: "count", verdict: judgeCount(0, 2), hits: [] }, { id: "ios", kind: "cached" }], { base: "abc", changed: 3 });
    expect(text).toContain("🟢 skip: 어긋남 0개(기준선 2개에서 줄었어요");
    expect(text).toContain("🟢 ios: 같은 입력으로 지난번에 통과해서 다시 돌지 않았어요");
    expect(text).not.toContain("왜:");
    expect(text.split("\n").at(-1)).toBe("통과했어요");
  });
});

describe("검사별 결과", () => {
  it("막는 것(어긋남·준비 안 됨)은 fail·unready, 돌지 않은 것(앞 검사로 멈춘 skipped까지)도 빠짐없이 싣는다", () => {
    const checks: Record<string, FloorCheck> = { skip: skipCheck, tsc: { run: "tsc", paths: ["src/**"] }, test: { run: "vitest", paths: ["src/**"] }, ios: { run: "swift test", paths: ["ios/**"] } };
    const r = reportOf(checks, [
      { id: "skip", kind: "count", verdict: judgeCount(3, 2), hits: [] },
      { id: "tsc", kind: "run", ok: true, code: 0, tail: "", ms: 1234.4 },
      { id: "test", kind: "unready", missing: [{ path: "node_modules", by: "npm ci" }] },
      { id: "ios", kind: "skipped", after: ["tsc"] },
    ], { base: "abc", changed: null });
    expect(r).toEqual({ v: 3, ok: false, base: "abc", select: "all", changed: null, scope: null, checks: {
      skip: { result: "fail", kind: "count", now: 3, base: 2 },
      tsc: { result: "pass", kind: "run", code: 0, ms: 1234 },
      test: { result: "unready", kind: "run", missing: ["node_modules"], code: null },
      ios: { result: "skipped", kind: "run", after: ["tsc"] },
    } });
  });
});
