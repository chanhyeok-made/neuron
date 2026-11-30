/**
 * 검사 바닥의 제 문(dna-floor): dna를 깔지 않은 저장소에서 부른다. 선언은 저장소 뿌리의 floor.json 하나({ "checks": { … } }, 모양은 contract.ts).
 * dna를 쓰는 저장소는 같은 틀을 dna의 문(dna floor, 선언의 floor)으로 부른다. 문만 다르고 낱말의 뜻(checkFloorArgs)·돌리고 결과를 쓰는 일(floorAt)·틀(runFloor)·포트(floorPortsAt)는 하나다.
 * 선언이 없거나 틀리거나, git 저장소가 아니거나, 모르는 낱말을 받으면 짐작하지 않고 1로 끝난다
 * @intent principle:code.one-implementation@1 principle:data.fail-loudly@1 principle:code.checked-at-boundary@1
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { FLOOR_FILE, type FloorDecl } from "./contract";
import { type FloorPorts, floorPortsAt } from "./adapters";
import { runFloor } from "./use-cases/floor";

export { FLOOR_FILE } from "./contract";
export const FLOOR_USAGE = "dna-floor [--all] [--ci [--changed]] [--report <파일>]: 저장소 뿌리의 floor.json대로 검사를 돌려요. --all은 모든 검사를 고르고, --ci는 통과 기록 없이 모든 검사를 돌리고(--changed를 함께 주면 바뀐 경로로 골라요), --report는 검사별 결과를 그 파일에 JSON으로 써요";

export type DoorIo = { out(text: string): void; err(line: string): void };

/** 문이 받은 낱말의 뜻. report는 부른 폴더에서 본 경로 */
export type FloorArgs = { ci: boolean; all: boolean; changed: boolean; report?: string };

/** 함께 줄 수 없는 낱말(두 문이 같은 판정을 쓴다): 없으면 null */
export function checkFloorArgs(a: FloorArgs): string | null {
  if (a.changed && a.all) return "--changed와 --all은 함께 줄 수 없어요(바뀐 경로로 고르기와 모두 고르기)";
  if (a.report !== undefined && !a.report.trim()) return "--report에 결과를 쓸 파일 경로를 줘요";
  // 다음 낱말을 파일 이름으로 삼키지 않는다(--report --ci가 --ci라는 파일에 쓰고 --ci를 잃었다)
  if (a.report?.startsWith("--")) return `--report 다음에 파일 경로를 줘요(낱말 ${a.report}가 왔어요)`;
  return null;
}

/** 제 문의 낱말 읽기: 모르는 낱말·빠진 값은 까닭을 돌려준다 */
export function floorArgs(argv: readonly string[]): FloorArgs | { error: string } {
  const a: FloorArgs = { ci: false, all: false, changed: false };
  for (let i = 0; i < argv.length; i++) {
    const w = argv[i]!;
    if (w === "--ci") a.ci = true;
    else if (w === "--all") a.all = true;
    else if (w === "--changed") a.changed = true;
    else if (w === "--report") { a.report = argv[i + 1] ?? ""; i++; }
    else return { error: `모르는 낱말이에요: ${w}` };
  }
  const bad = checkFloorArgs(a);
  return bad ? { error: bad } : a;
}

/** 돌리고, 사람 말을 내고, --report면 검사별 결과를 쓴다: 끝 코드(0 통과, 1 막힘·선언 틀림·결과를 못 씀). 결과를 못 쓰면 읽는 쪽(CI)이 기대니 막는다 */
export async function floorAt(decl: FloorDecl | undefined, ports: FloorPorts, a: FloorArgs, o: { always: readonly string[]; cwd: string; io: DoorIo }): Promise<number> {
  const run = await runFloor(decl, ports, { ci: a.ci, all: a.all, changed: a.changed, always: o.always, say: o.io.err });
  o.io.out(run.text);
  if (a.report !== undefined && run.report) {
    const file = resolve(o.cwd, a.report);
    try { writeFileSync(file, `${JSON.stringify(run.report, null, 2)}\n`); } catch (e) { o.io.err(`검사별 결과를 ${file}에 쓰지 못했어요: ${e instanceof Error ? e.message : String(e)}`); return 1; }
  }
  return run.ok ? 0 : 1;
}

/** 문 하나를 돌리고 끝 코드를 돌려준다(0 통과, 1 막힘·선언 틀림·못 돎) */
export async function floorDoor(argv: readonly string[], cwd: string, env: Readonly<Record<string, string | undefined>>, io: DoorIo): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) { io.out(FLOOR_USAGE); return 0; }
  const a = floorArgs(argv);
  if ("error" in a) { io.err(a.error); io.err(FLOOR_USAGE); return 1; }
  try {
    const ports = floorPortsAt(cwd, env);
    const file = join(ports.root, FLOOR_FILE);
    if (!existsSync(file)) { io.err(`${FLOOR_FILE}이 없어요(${ports.root}): 저장소 뿌리에 { "checks": { "<검사 id>": … } }를 적어요`); return 1; }
    let decl: unknown;
    try { decl = JSON.parse(readFileSync(file, "utf8")); } catch (e) { io.err(`${FLOOR_FILE}이 JSON이 아니에요: ${(e as Error).message}`); return 1; }
    // 모양은 runFloor가 floorProblems로 한 번 본다(틀리면 돌지 않고 칸마다 까닭을 낸다)
    return await floorAt(decl as FloorDecl, ports, a, { always: [FLOOR_FILE], cwd, io });
  } catch (e) {
    io.err(`검사 바닥을 돌리지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}
