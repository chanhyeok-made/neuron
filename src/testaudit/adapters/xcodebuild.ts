/**
 * xcodebuild 어댑터: Xcode 프로젝트·작업 공간·꾸러미의 `xcodebuild test`를 돌려 결과 묶음(xcresult)에서 시험별 시간·결과를 읽어 결과(TestRun)로 바꾼다.
 * 시뮬레이터에서 도는 앱(iOS 등)은 swift test로 못 돌려서 따로 둔다. scheme은 받아야 하고(짐작하지 않는다), destination은 받으면 넘긴다.
 * 파일 칸에는 `-only-testing:`이 그대로 받는 `대상/클래스`(Swift Testing은 `대상/스위트`)를 둔다.
 * 읽기는 `xcresulttool get object --legacy`다: 새 `get test-results tests`는 결과를 제 캐시(TestReport)에 써야 하는데 자리의 샌드박스 안에서는 그 캐시에 못 써 깨진다(Xcode 27.2, 2026-11-16 확인). legacy가 사라지면 조용히 비우지 않고 까닭을 담아 던진다.
 * 샌드박스 안에서는 샌드박스를 또 걸 수 없어 꾸러미 선언·플러그인 샌드박스를 끈다(선언은 그 저장소 자신의 코드). DerivedData는 기본 자리(~/Library)에 못 쓰니 임시 폴더에 저장소마다 하나 두고 다음 돌림이 이어 쓴다(빌드를 다시 하지 않게).
 * XCTest·Swift Testing에는 씨앗으로 차례를 섞는 길이 없어서 섞지 않는다.
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestCase, TestOutcome, TestRun } from "../domain/audit";
import type { TestRunner } from "../ports";
import { SWIFT_CANNOT_SHUFFLE } from "./swift";
import { runTool, tailOf } from "./tool";

/** 뿌리에 *.xcodeproj·*.xcworkspace가 있으면 xcodebuild로 돌릴 수 있다 */
export const xcodeProjectAt = (root: string) => existsSync(root) && readdirSync(root).some((n) => n.endsWith(".xcodeproj") || n.endsWith(".xcworkspace"));

export type XcodebuildOptions = { scheme?: string; destination?: string };

type Json = Record<string, unknown>;
const typeOf = (n: unknown) => ((n as Json | null)?._type as Json | undefined)?._name;
const valueOf = (n: unknown, key: string): string | undefined => ((n as Json)[key] as Json | undefined)?._value as string | undefined;
const valuesOf = (n: unknown, key: string): unknown[] => (((n as Json)[key] as Json | undefined)?._values as unknown[] | undefined) ?? [];

const OUTCOMES: Record<string, TestOutcome> = { Success: "passed", "Expected Failure": "passed", Failure: "failed", Skipped: "skipped" };

/**
 * legacy 결과(ActionTestPlanRunSummaries) → 시험. 시험(ActionTestMetadata)마다 identifier(클래스/시험, 스위트/시험)의 앞을 대상 이름에 붙여 파일로 둔다.
 * 모르는 모양·결과는 짐작하지 않고 던진다
 */
export function xcresultTestRunOf(summaries: unknown): TestRun {
  if (typeOf(summaries) !== "ActionTestPlanRunSummaries") throw new Error(`xcresult의 시험 요약 모양이 달라요: ${String(typeOf(summaries))}`);
  const tests: TestCase[] = [];
  const walk = (n: unknown, target: string) => {
    if (typeOf(n) === "ActionTestMetadata") {
      const id = valueOf(n, "identifier"), name = valueOf(n, "name"), status = valueOf(n, "testStatus");
      if (id === undefined || name === undefined || status === undefined) throw new Error(`xcresult 시험에 identifier·name·testStatus가 없어요: ${JSON.stringify(n).slice(0, 200)}`);
      const outcome = OUTCOMES[status];
      if (!outcome) throw new Error(`xcresult 시험 ${id}의 결과 ${status}를 몰라요(아는 것: ${Object.keys(OUTCOMES).join("·")})`);
      const suite = id.split("/").slice(0, -1).join("/");
      tests.push({ file: suite ? `${target}/${suite}` : target, name, ms: Math.round(Number(valueOf(n, "duration") ?? 0) * 1000), outcome });
      return;
    }
    for (const s of valuesOf(n, "subtests")) walk(s, target);
  };
  for (const run of valuesOf(summaries, "summaries")) {
    for (const testable of valuesOf(run, "testableSummaries")) {
      const target = valueOf(testable, "targetName") ?? valueOf(testable, "name");
      if (target === undefined) throw new Error("xcresult의 시험 대상에 이름이 없어요");
      for (const t of valuesOf(testable, "tests")) walk(t, target);
    }
  }
  return { tests };
}

/** 결과 묶음의 시험 요약 참조 id들(actions마다 하나). 시험까지 못 간 묶음(빌드 실패)이면 빈 목록 */
export const xcresultTestsRefsOf = (top: unknown): string[] =>
  valuesOf(top, "actions").flatMap((a) => {
    const ref = (((a as Json).actionResult as Json | undefined)?.testsRef as Json | undefined);
    const id = ref ? valueOf(ref, "id") : undefined;
    return id === undefined ? [] : [id];
  });

const xcresult = async (bundle: string, root: string, id?: string): Promise<unknown> => {
  const { code, out, err } = await runTool("xcrun", ["xcresulttool", "get", "object", "--legacy", "--format", "json", "--path", bundle, ...(id ? ["--id", id] : [])], root);
  if (code !== 0) throw new Error(`xcresulttool get object --legacy가 결과 묶음을 못 읽었어요(끝 코드 ${code}): ${tailOf(err || out)}`);
  return JSON.parse(out);
};

export function xcodebuildTestRunner(root: string, opts: XcodebuildOptions): TestRunner {
  const derived = join(tmpdir(), "neuron-tests-xcodebuild", createHash("sha256").update(root).digest("hex").slice(0, 12));
  return {
    name: "xcodebuild",
    cannotShuffle: SWIFT_CANNOT_SHUFFLE,
    async run({ files, serial }) {
      if (!opts.scheme) throw new Error("xcodebuild는 --scheme <이름>이 있어야 해요(꾸러미면 보통 <이름>-Package). 시뮬레이터면 --destination 'platform=iOS Simulator,name=…'도 줘요");
      const dir = mkdtempSync(join(tmpdir(), "neuron-tests-"));
      const bundle = join(dir, "r.xcresult");
      try {
        const { code, out, err } = await runTool("xcodebuild", [
          "test", "-scheme", opts.scheme,
          ...(opts.destination ? ["-destination", opts.destination] : []),
          "-derivedDataPath", derived, "-resultBundlePath", bundle,
          "-IDEPackageSupportDisableManifestSandbox=YES", "-IDEPackageSupportDisablePluginExecutionSandbox=YES",
          // XCTest 병렬과 Swift Testing 병렬을 함께 끈다(Xcode 27.2, 2026-11-16 확인)
          ...(serial ? ["-parallel-testing-enabled", "NO"] : []),
          ...(files ?? []).map((f) => `-only-testing:${f}`),
        ], root);
        const refs = existsSync(bundle) ? xcresultTestsRefsOf(await xcresult(bundle, root)) : [];
        const tests: TestCase[] = [];
        for (const id of refs) tests.push(...xcresultTestRunOf(await xcresult(bundle, root, id)).tests);
        const run: TestRun = { tests };
        if (!run.tests.length && code !== 0) throw new Error(`xcodebuild test가 시험 없이 끝났어요(끝 코드 ${code}): ${tailOf(out + "\n" + err)}`);
        return run;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
