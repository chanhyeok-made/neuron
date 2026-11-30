/**
 * swift test 어댑터: XCTest 줄(macOS·Linux)과 Swift Testing xunit을 시험으로 읽고, 차례대로 돌리며 섞지 못한다고 밝힌다(가짜 swift로)
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { swiftPackageAt, swiftTestRunner, swiftTestRunOf } from "./swift";

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
const home = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), "dna-testaudit-"))); made.push(d); return d; };

// swift 6.4 macOS가 찍은 줄 그대로(2026-11-16), Linux 모양 하나
const CONSOLE = [
  "Test Case '-[KTests.KTests testBad]' started.",
  "Test Case '-[KTests.KTests testBad]' failed (0.101 seconds).",
  "Test Case '-[KTests.KTests testSkip]' skipped (0.001 seconds).",
  "Test Case '-[KTests.KTests testSlow]' passed (1.345 seconds).",
  "Test Case 'KTests.LinuxTests.testOne' passed (0.002 seconds).",
  "\t Executed 4 tests, with 1 test skipped and 1 failure (0 unexpected) in 0.448 (0.448) seconds",
].join("\n");
const XML = `<testsuites><testsuite name="TestResults"><testcase classname="KTests.Suite" name="one()" time="0.25"></testcase><testcase classname="KTests.Suite" name="&quot;두&quot;()" time="0.5"><failure message="x"></failure></testcase><testcase classname="KTests.Suite" name="skip()" time="0"><skipped/></testcase></testsuite></testsuites>`;

describe("swiftTestRunOf", () => {
  it("XCTest 줄은 모듈.클래스·시험으로, Swift Testing xunit은 classname·name으로 센다", () => {
    expect(swiftTestRunOf(CONSOLE, XML).tests.map((t) => [t.file, t.name, t.ms, t.outcome])).toEqual([
      ["KTests.KTests", "testBad", 101, "failed"],
      ["KTests.KTests", "testSkip", 1, "skipped"],
      ["KTests.KTests", "testSlow", 1345, "passed"],
      ["KTests.LinuxTests", "testOne", 2, "passed"],
      ["KTests.Suite", "one()", 250, "passed"],
      ["KTests.Suite", "\"두\"()", 500, "failed"],
      ["KTests.Suite", "skip()", 0, "skipped"],
    ]);
  });
});

describe("swiftTestRunner", () => {
  it("swift test를 차례대로 돌려 줄과 -swift-testing xunit을 읽고, 시험 없이 깨지면 까닭을 담아 던진다", async () => {
    const root = home(), bin = home();
    writeFileSync(join(root, "Package.swift"), "// swift-tools-version:5.9\n");
    // 가짜 swift: 인자를 적고, --xunit-output 옆에 -swift-testing 파일을 쓰고, XCTest 줄을 stderr에 찍는다. --filter면 빌드 실패처럼 끝난다
    writeFileSync(join(bin, "swift"), `#!/bin/sh
echo "$@" > ${JSON.stringify(join(root, "args"))}
case "$*" in *--filter*) echo 빌드를 못 했어요 >&2; exit 1;; esac
x=$(echo "$@" | sed 's/.*--xunit-output \\([^ ]*\\).*/\\1/')
echo '<testcase classname="M.S" name="t()" time="0.1"></testcase>' > "\${x%.xml}-swift-testing.xml"
echo "Test Case '-[M.C testA]' passed (0.010 seconds)." >&2
exit 0
`);
    chmodSync(join(bin, "swift"), 0o755);
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      const runner = swiftTestRunner(root);
      const r = await runner.run({});
      const args = readFileSync(join(root, "args"), "utf8").trim().split(" ");
      expect([swiftPackageAt(root), runner.cannotShuffle, r.tests.map((t) => `${t.file} ${t.name}`), args.filter((a) => !a.startsWith("/"))]).toEqual([true, expect.stringContaining("섞는 길이 없어요"), ["M.C testA", "M.S t()"], ["test", "--disable-sandbox", "--xunit-output"]]);
      await expect(runner.run({ files: ["M.C"] })).rejects.toThrow(/끝 코드 1.*빌드를 못 했어요/);
      expect(readFileSync(join(root, "args"), "utf8")).toContain("--filter ^M\\.C/");
    } finally {
      process.env.PATH = path;
    }
  });
});
