/**
 * xcodebuild 어댑터: legacy xcresult의 시험 요약을 대상/클래스·시험으로 읽고, scheme·destination·serial·파일을 xcodebuild에 넘긴다(가짜 xcodebuild·xcrun으로)
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { xcodeProjectAt, xcodebuildTestRunner, xcresultTestRunOf, xcresultTestsRefsOf } from "./xcodebuild";

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const home = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), "dna-testaudit-"))); made.push(d); return d; };

// legacy JSON의 모양(Xcode 27.2가 XCTest 클래스 LibTests와 Swift Testing 스위트 Swifty로 낸 것, 2026-11-16): 값은 {_type:{_name}, _value}, 목록은 {_values}
const str = (v: string) => ({ _type: { _name: "String" }, _value: v });
const arr = (vs: unknown[]) => ({ _type: { _name: "Array" }, _values: vs });
const test = (identifier: string, name: string, duration: string, testStatus: string) => ({ _type: { _name: "ActionTestMetadata" }, identifier: str(identifier), name: str(name), duration: { _type: { _name: "Double" }, _value: duration }, testStatus: str(testStatus) });
const group = (name: string, subtests: unknown[]) => ({ _type: { _name: "ActionTestSummaryGroup" }, name: str(name), identifier: str(name), subtests: arr(subtests) });
const SUMMARIES = {
  _type: { _name: "ActionTestPlanRunSummaries" },
  summaries: arr([{ _type: { _name: "ActionTestPlanRunSummary" }, name: str("Test Scheme Action"), testableSummaries: arr([{
    _type: { _name: "ActionTestableSummary" }, name: str("LibTests"), targetName: str("LibTests"),
    tests: arr([group("All tests", [
      group("LibTests.xctest", [group("LibTests", [
        test("LibTests/testBad()", "testBad()", "1.0170049667358398", "Failure"),
        test("LibTests/testSlow()", "testSlow()", "1.2699949741363525", "Success"),
        test("LibTests/testSkip()", "testSkip()", "0", "Skipped"),
      ])]),
      group("Swifty", [test("Swifty/two()", "two()", "6.890296936035156e-05", "Success"), test("Swifty/known()", "known()", "0.001", "Expected Failure")]),
    ])]),
  }]) }]),
};
const TOP = { _type: { _name: "ActionsInvocationRecord" }, actions: arr([{ _type: { _name: "ActionRecord" }, actionResult: { _type: { _name: "ActionResult" }, testsRef: { _type: { _name: "Reference" }, id: str("0~tests") } } }]) };

describe("xcresultTestRunOf", () => {
  it("시험마다 대상/클래스(스위트)를 파일로, 시간은 ms, 결과는 넷을 안다", () => {
    expect([xcresultTestsRefsOf(TOP), xcresultTestRunOf(SUMMARIES).tests]).toEqual([["0~tests"], [
      { file: "LibTests/LibTests", name: "testBad()", ms: 1017, outcome: "failed" },
      { file: "LibTests/LibTests", name: "testSlow()", ms: 1270, outcome: "passed" },
      { file: "LibTests/LibTests", name: "testSkip()", ms: 0, outcome: "skipped" },
      { file: "LibTests/Swifty", name: "two()", ms: 0, outcome: "passed" },
      { file: "LibTests/Swifty", name: "known()", ms: 1, outcome: "passed" },
    ]]);
  });
  it("모르는 모양·결과는 짐작하지 않고 던진다", () => {
    const odd = JSON.parse(JSON.stringify(SUMMARIES).replace('"Skipped"', '"Mixed"'));
    expect([() => xcresultTestRunOf({ _type: { _name: "ActionTestPlanRunSummary" } }), () => xcresultTestRunOf(odd)].map((f) => { try { f(); return ""; } catch (e) { return (e as Error).message; } })).toEqual([
      expect.stringContaining("모양이 달라요"),
      expect.stringContaining("결과 Mixed를 몰라요"),
    ]);
  });
});

describe("xcodebuildTestRunner", () => {
  it("scheme·destination·serial·파일(-only-testing)을 넘기고 결과 묶음을 읽으며, scheme이 없거나 시험 없이 깨지면 까닭을 담아 던진다", async () => {
    const root = home(), bin = home(), args = join(root, "args");
    mkdirSync(join(root, "App.xcodeproj"));
    writeFileSync(join(root, "top.json"), JSON.stringify(TOP));
    writeFileSync(join(root, "tests.json"), JSON.stringify(SUMMARIES));
    // 가짜 xcodebuild: 받은 말을 적고 -resultBundlePath 자리에 묶음을 만든 뒤 시험이 깨진 끝 코드(65)로 끝난다. NOBUNDLE이면 빌드가 깨진 것처럼 묶음 없이
    writeFileSync(join(bin, "xcodebuild"), `#!/bin/sh\necho "$@" > ${JSON.stringify(args)}\n[ -n "$NOBUNDLE" ] && { echo 빌드를 못 했어요; exit 65; }\nwhile [ $# -gt 0 ]; do [ "$1" = -resultBundlePath ] && mkdir -p "$2"; shift; done\nexit 65\n`);
    writeFileSync(join(bin, "xcrun"), `#!/bin/sh\ncase "$*" in *--id*) cat ${JSON.stringify(join(root, "tests.json"))};; *) cat ${JSON.stringify(join(root, "top.json"))};; esac\n`);
    chmodSync(join(bin, "xcodebuild"), 0o755);
    chmodSync(join(bin, "xcrun"), 0o755);
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      const runner = xcodebuildTestRunner(root, { scheme: "App", destination: "platform=iOS Simulator,name=iPhone 17" });
      const r = await runner.run({ files: ["LibTests/LibTests"], serial: true });
      const said = readFileSync(args, "utf8").trim();
      expect([xcodeProjectAt(root), runner.cannotShuffle !== undefined, r.tests.length, said.replace(/-derivedDataPath \S+ -resultBundlePath \S+/, "<자리>")]).toEqual([
        true, true, 5,
        "test -scheme App -destination platform=iOS Simulator,name=iPhone 17 <자리> -IDEPackageSupportDisableManifestSandbox=YES -IDEPackageSupportDisablePluginExecutionSandbox=YES -parallel-testing-enabled NO -only-testing:LibTests/LibTests",
      ]);
      await expect(xcodebuildTestRunner(root, {}).run({})).rejects.toThrow(/--scheme <이름>/);
      process.env.NOBUNDLE = "1";
      await expect(runner.run({})).rejects.toThrow(/끝 코드 65.*빌드를 못 했어요/);
    } finally {
      process.env.PATH = path;
      delete process.env.NOBUNDLE;
    }
  });
});
