/**
 * node:test 어댑터: 저장소가 적은 node --test 인자를 쓰고, neuron 보고기의 사건 줄을 잎 시험으로 읽는다(진짜 node로 한 번 돌린다)
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { nodeFlagsOf, nodeTestArgsAt, nodeTestArgsOf, nodeTestRunner, nodeTestRunOf } from "./node";

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const home = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), "dna-testaudit-"))); made.push(d); return d; };
const ev = (type: string, name: string, nesting: number, more: Record<string, unknown> = {}) => JSON.stringify({ type, name, nesting, file: "/r/t/a.test.ts", ms: 1, kind: "test", skip: false, ...more });

describe("nodeTestArgsOf", () => {
  it("scripts.test가 node --test면 그 인자(따옴표 풂, 보고기 뺌), 아니면 none, 셸 문법이면 bad", () => {
    const of = (test: string) => nodeTestArgsOf({ scripts: { test } });
    expect([of(`node --test "src/**/*.test.ts"`), of("node --import tsx --test --test-reporter=spec test/*.test.ts"), of("vitest run"), of("node --test a.test.js && echo 끝").kind, nodeTestArgsOf(null)]).toEqual([
      { kind: "ok", args: ["--test", "src/**/*.test.ts"] },
      { kind: "ok", args: ["--import", "tsx", "--test", "test/*.test.ts"] },
      { kind: "none" },
      "bad",
      { kind: "none" },
    ]);
  });
});

describe("nodeFlagsOf", () => {
  it("다시 돌릴 때 깃발과 그 값만 남기고 시험 자리 낱말은 뺀다", () => {
    expect(nodeFlagsOf(["--import", "tsx", "--test", "--test-concurrency", "1", "test/*.test.ts", "--experimental-strip-types"])).toEqual(["--import", "tsx", "--test", "--test-concurrency", "1", "--experimental-strip-types"]);
  });
});

describe("nodeTestRunOf", () => {
  it("잎만 묶음 › 이름으로 세고, 깨진 잎이 없는데 깨진 묶음(훅)은 그것 하나로, 건너뛴 것은 skipped로", () => {
    const lines = [
      ev("test:start", "묶음", 0), ev("test:start", "하나", 1), ev("test:pass", "하나", 1, { ms: 3 }),
      ev("test:start", "안", 1), ev("test:start", "둘", 2), ev("test:fail", "둘", 2), ev("test:fail", "안", 1, { kind: "suite" }), ev("test:fail", "묶음", 0, { kind: "suite" }),
      ev("test:start", "훅 묶음", 0), ev("test:fail", "훅 묶음", 0, { kind: "suite" }),
      ev("test:start", "건너뜀", 0), ev("test:pass", "건너뜀", 0, { skip: true }),
    ].join("\n");
    expect(nodeTestRunOf(lines, "/r").tests.map((t) => [t.file, t.name, t.outcome])).toEqual([
      ["t/a.test.ts", "묶음 › 하나", "passed"],
      ["t/a.test.ts", "묶음 › 안 › 둘", "failed"],
      ["t/a.test.ts", "훅 묶음", "failed"],
      ["t/a.test.ts", "건너뜀", "skipped"],
    ]);
  });
  it("모양이 다르면 던진다", () => {
    expect(() => nodeTestRunOf("끝", "/r")).toThrow("JSON이 아니에요");
    expect(() => nodeTestRunOf(JSON.stringify({ type: "test:pass" }), "/r")).toThrow("nesting");
  });
});

describe("nodeTestRunner", () => {
  it("진짜 node --test로 package.json의 인자를 돌려 시간과 결과를 읽고, 섞지 못한다고 밝힌다", async () => {
    const root = home();
    writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module", scripts: { test: "node --test a.test.mjs" } }));
    writeFileSync(join(root, "a.test.mjs"), `import { test, describe } from "node:test";\nimport assert from "node:assert";\ndescribe("묶음", () => { test("하나", () => {}); });\ntest("깨짐", () => { assert.equal(1, 2); });\n`);
    const args = nodeTestArgsAt(root);
    expect(args).toEqual({ kind: "ok", args: ["--test", "a.test.mjs"] });
    const runner = nodeTestRunner(root, args.kind === "ok" ? args.args : []);
    const r = await runner.run({});
    expect([runner.cannotShuffle, r.tests.map((t) => [t.file, t.name, t.outcome])]).toEqual([expect.stringContaining("섞는 길이 없어요"), [["a.test.mjs", "묶음 › 하나", "passed"], ["a.test.mjs", "깨짐", "failed"]]]);
    expect([(await runner.run({ files: ["a.test.mjs"] })).tests.length, (await runner.run({ files: ["a.test.mjs"], serial: true })).tests.length]).toEqual([2, 2]);
  });
});
