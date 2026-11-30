/**
 * 시험 도구 고르기(순수): 저장소에서 찾은 도구 가운데 하나를 고른다. 하나면 그것, 여럿이면 --runner로 고르게 하고 짐작하지 않는다(principle:data.fail-loudly).
 * 도구마다 보고서를 따로 내서, 모든 저장소의 --json이 같은 모양(보고서 하나)을 지킨다
 * @intent principle:data.fail-loudly@1
 */

/** 시험 정리가 아는 도구 이름(--runner 값, 보고서의 runner) */
export const RUNNER_NAMES = ["vitest", "node", "go", "swift", "xcodebuild"] as const;
export type RunnerName = (typeof RUNNER_NAMES)[number];
/** 저장소에서 본 도구: 돌릴 수 있으면 found, --runner로 이름을 댈 때만 고르면 asked(꾸러미의 xcodebuild처럼 다른 도구와 늘 같이 보이는 것), 있지만 그대로 못 돌리면 bad(까닭) */
export type RunnerSeen = { name: RunnerName; kind: "found" | "asked" } | { name: RunnerName; kind: "bad"; reason: string };

export type RunnerPick = { kind: "ok"; name: RunnerName } | { kind: "no"; reason: string };

const LOOKS = "vitest(node_modules/.bin/vitest), node(package.json scripts.test가 node --test), go(go.mod), swift(Package.swift), xcodebuild(*.xcodeproj·*.xcworkspace, Package.swift면 --runner xcodebuild)";

export function pickRunner(root: string, seen: readonly RunnerSeen[], want?: string): RunnerPick {
  if (want !== undefined && !(RUNNER_NAMES as readonly string[]).includes(want)) return { kind: "no", reason: `--runner ${want}는 모르는 도구예요: ${RUNNER_NAMES.join("·")} 가운데 하나예요` };
  const pool = want === undefined ? seen : seen.filter((s) => s.name === want);
  const found = pool.filter((s) => s.kind === "found" || (want !== undefined && s.kind === "asked"));
  const bad = pool.filter((s): s is Extract<RunnerSeen, { kind: "bad" }> => s.kind === "bad");
  if (found.length === 1) return { kind: "ok", name: found[0]!.name };
  if (found.length > 1) return { kind: "no", reason: `${root}에 시험 도구가 여럿이에요(${found.map((s) => s.name).join("·")}): --runner <이름>으로 하나씩 재요(도구마다 보고서 하나)` };
  if (bad.length) return { kind: "no", reason: bad.map((b) => `${b.name}: ${b.reason}`).join(" / ") };
  if (want !== undefined) return { kind: "no", reason: `${root}에 ${want}가 없어요(찾는 곳: ${LOOKS})` };
  return { kind: "no", reason: `${root}에 시험 정리가 아는 시험 도구가 없어요(찾는 곳: ${LOOKS}). 하위 폴더의 시험은 --root <폴더>로 재요. 다른 도구는 testaudit/adapters에 어댑터를 더해요` };
}
