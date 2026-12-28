/**
 * swift test 어댑터: SwiftPM 꾸러미의 `swift test`를 차례대로(병렬 없이) 돌려 XCTest가 찍는 시험 줄과, Swift Testing이 쓰는 xunit 파일을 결과(TestRun)로 바꾼다.
 * --parallel의 xunit은 시험마다 프로세스 띄우기가 시간에 섞여서(시험당 약 0.08초, 2026-11-16 확인) 쓰지 않는다. 파일 칸에는 모듈.클래스를 둔다.
 * XCTest·Swift Testing에는 씨앗으로 차례를 섞는 길이 없어서(XCTest는 이름 차례로 돈다) 섞지 않고 그 까닭을 보고서에 남긴다.
 * --disable-sandbox: swift test는 꾸러미 선언을 제 샌드박스에서 읽는데, 샌드박스 안(자리의 세션)에서는 샌드박스를 또 걸 수 없어 깨진다. 선언은 그 저장소 자신의 코드라 끈다
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestCase, TestOutcome, TestRun } from "../domain/audit";
import type { TestRunner } from "../ports";
import { runTool, tailOf } from "./tool";

export const SWIFT_CANNOT_SHUFFLE = "XCTest·Swift Testing에는 씨앗으로 차례를 섞는 길이 없어요";

/** Package.swift가 뿌리에 있으면 swift test를 돌릴 수 있다 */
export const swiftPackageAt = (root: string) => existsSync(join(root, "Package.swift"));

const outcomeOf = (w: string): TestOutcome => (w === "passed" ? "passed" : w === "failed" ? "failed" : "skipped");
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/**
 * XCTest 줄 → 시험. macOS는 `Test Case '-[모듈.클래스 시험]' passed (0.001 seconds).`, Linux는 `Test Case '모듈.클래스.시험' passed (0.001 seconds).`
 * Swift Testing xunit(<testcase classname name time>, 안에 <failure>·<skipped>)도 같이 읽는다
 */
export function swiftTestRunOf(console: string, swiftTestingXml: string | null): TestRun {
  const tests: TestCase[] = [];
  for (const m of console.matchAll(/^Test Case '(?:-\[(\S+) (\S+)\]|([^']+)\.([^'.]+))' (passed|failed|skipped) \((\d+(?:\.\d+)?) seconds\)/gm)) {
    tests.push({ file: m[1] ?? m[3]!, name: m[2] ?? m[4]!, ms: Math.round(Number(m[6]) * 1000), outcome: outcomeOf(m[5]!) });
  }
  if (swiftTestingXml) {
    for (const m of swiftTestingXml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const attr = (n: string) => { const a = new RegExp(`\\b${n}="([^"]*)"`).exec(m[1]!); return a ? unescape(a[1]!) : null; };
      const classname = attr("classname"), name = attr("name");
      if (classname === null || name === null) throw new Error(`Swift Testing xunit의 testcase에 classname·name이 없어요: ${m[0].slice(0, 200)}`);
      const body = m[3] ?? "";
      tests.push({ file: classname, name, ms: Math.round(Number(attr("time") ?? 0) * 1000), outcome: /<failure\b/.test(body) ? "failed" : /<skipped\b/.test(body) ? "skipped" : "passed" });
    }
  }
  return { tests };
}

export function swiftTestRunner(root: string): TestRunner {
  return {
    name: "swift",
    cannotShuffle: SWIFT_CANNOT_SHUFFLE,
    // 늘 하나씩 차례로 돈다(--parallel을 쓰지 않는다): serial을 따로 보지 않는다
    async run({ files }) {
      const dir = mkdtempSync(join(tmpdir(), "neuron-tests-"));
      const xunit = join(dir, "xunit.xml");
      // files(모듈.클래스)면 그 클래스만: --filter는 정규식이라 점을 막는다
      const filter = files?.length ? ["--filter", files.map((f) => `^${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`).join("|")] : [];
      try {
        const { code, out, err } = await runTool("swift", ["test", "--disable-sandbox", "--xunit-output", xunit, ...filter], root);
        // Swift Testing은 받은 자리 옆에 -swift-testing을 붙여 쓴다(swift 6, 2026-11-16 확인). 받은 자리 그대로의 파일은 --parallel일 때 XCTest 몫이라 읽지 않는다(줄과 겹친다)
        const testing = [xunit.replace(/\.xml$/, "-swift-testing.xml")].find(existsSync);
        const run = swiftTestRunOf(out + "\n" + err, testing ? readFileSync(testing, "utf8") : null);
        if (!run.tests.length && code !== 0) throw new Error(`swift test가 시험 없이 끝났어요(끝 코드 ${code}): ${tailOf(err || out)}`);
        return run;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
