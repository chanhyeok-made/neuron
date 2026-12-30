/**
 * 검사 바닥의 제 문(neuron-floor): neuron을 깔지 않은 저장소에서 부른다. 선언은 저장소 뿌리의 floor.json 하나({ "checks": { … } }, 모양은 contract.ts).
 * neuron을 쓰는 저장소는 같은 틀을 neuron의 문(neuron floor, 선언의 floor)으로 부른다. 문만 다르고 낱말의 뜻(checkFloorArgs)·돌리고 결과를 쓰는 일(floorAt)·틀(runFloor)·포트(floorPortsAt)는 하나다.
 * 선언이 없거나 틀리거나, git 저장소가 아니거나, 모르는 낱말을 받으면 짐작하지 않고 1로 끝난다
 * @intent principle:code.one-implementation@1 principle:data.fail-loudly@1 principle:code.checked-at-boundary@1
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { floorProblems, FLOOR_FILE, type FloorDecl, type FloorScope } from "./contract";
import { type FloorPorts, floorPortsAt } from "./adapters";
import { planFloor, runFloor } from "./use-cases/floor";

export { FLOOR_FILE } from "./contract";
export const FLOOR_USAGE = "neuron-floor [--all] [--again] [--ci [--changed]] [--only <검사 id,…> | --except <검사 id,…>] [--report <파일>] [--plan]: 저장소 뿌리의 floor.json대로 검사를 돌려요. --all은 모든 검사를 고르고, --again은 같은 입력으로 지난번에 막힌 검사도 다시 돌리고(없으면 지난 실패를 바로 보여요), --ci는 통과 기록 없이 모든 검사를 돌리고(--changed를 함께 주면 바뀐 경로로 골라요), --only·--except는 검사를 여러 일(job)에 나눌 때 이 판이 맡을 검사를 정하고(맡은 검사의 앞 검사 after도 맡아요), --report는 검사별 결과를 그 파일에 JSON으로 써요. --plan은 돌리지 않고 같은 인자로 고를 검사를 JSON 한 줄로 내요(run이 비면 돌 것 없음, 통과 기록·needs는 보지 않아요)";

export type DoorIo = { out(text: string): void; err(line: string): void };

/** 문이 받은 낱말의 뜻. report는 부른 폴더에서 본 경로. only·except는 받은 값 그대로(쉼표로 나누는 것은 scopeOfArgs) */
export type FloorArgs = { ci: boolean; all: boolean; changed: boolean; again?: boolean; plan?: boolean; report?: string; only?: readonly string[]; except?: readonly string[] };

/** --only·--except의 값(여러 번·쉼표로 줄 수 있다)을 검사 id 목록으로 */
const idsOf = (vs: readonly string[]): string[] => vs.flatMap((v) => v.split(",")).map((x) => x.trim());

/** 문이 runFloor에 주는 맡을 검사(없으면 모두). checkFloorArgs를 지난 뒤에 부른다 */
export function scopeOfArgs(a: FloorArgs): FloorScope | undefined {
  if (a.only !== undefined) return { only: idsOf(a.only) };
  if (a.except !== undefined) return { except: idsOf(a.except) };
  return undefined;
}

/** 함께 줄 수 없는 낱말(두 문이 같은 판정을 쓴다): 없으면 null */
export function checkFloorArgs(a: FloorArgs): string | null {
  if (a.changed && a.all) return "--changed와 --all은 함께 줄 수 없어요(바뀐 경로로 고르기와 모두 고르기)";
  if (a.only !== undefined && a.except !== undefined) return "--only와 --except는 함께 줄 수 없어요(이것만 맡기와 이것 빼고 맡기)";
  for (const k of ["only", "except"] as const) {
    const v = a[k];
    if (v === undefined) continue;
    const bad = v.find((x) => x.startsWith("--"));
    if (bad !== undefined) return `--${k} 다음에 검사 id를 줘요(낱말 ${bad}가 왔어요)`;
    if (!v.length || idsOf(v).some((x) => !x)) return `--${k}에 검사 id를 쉼표로 이어 줘요(빈 id 없이, 예: --${k} test-seat,test-phone)`;
  }
  if (a.plan && a.report !== undefined) return "--plan과 --report는 함께 줄 수 없어요(--plan은 돌리지 않아 검사별 결과가 없어요)";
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
    else if (w === "--again") a.again = true;
    else if (w === "--plan") a.plan = true;
    else if (w === "--report") { a.report = argv[i + 1] ?? ""; i++; }
    else if (w === "--only" || w === "--except") { const k = w === "--only" ? "only" : "except"; a[k] = [...(a[k] ?? []), argv[i + 1] ?? ""]; i++; }
    else return { error: `모르는 낱말이에요: ${w}` };
  }
  const bad = checkFloorArgs(a);
  return bad ? { error: bad } : a;
}

/** 돌리고, 사람 말을 내고, --report면 검사별 결과를 쓴다: 끝 코드(0 통과, 1 막힘·선언 틀림·결과를 못 씀). 결과를 못 쓰면 읽는 쪽(CI)이 기대니 막는다 */
export async function floorAt(decl: FloorDecl | undefined, ports: FloorPorts, a: FloorArgs, o: { always: readonly string[]; cwd: string; io: DoorIo }): Promise<number> {
  // 미리 보기: 돌리지 않고 고를 검사만 stdout에 JSON 한 줄(기계가 읽는다). 선언이 틀리면 짐작하지 않고 1(까닭은 stderr)
  if (a.plan) {
    const p = planFloor(decl, ports.repo, { ci: a.ci, all: a.all, changed: a.changed, scope: scopeOfArgs(a), always: o.always });
    if (!p.ok) { o.io.err(p.text); return 1; }
    o.io.out(JSON.stringify(p.plan));
    return 0;
  }
  const run = await runFloor(decl, ports, { ci: a.ci, all: a.all, changed: a.changed, again: a.again, scope: scopeOfArgs(a), always: o.always, say: o.io.err });
  o.io.out(run.text);
  if (a.report !== undefined && run.report) {
    const file = resolve(o.cwd, a.report);
    try { writeFileSync(file, `${JSON.stringify(run.report, null, 2)}\n`); } catch (e) { o.io.err(`검사별 결과를 ${file}에 쓰지 못했어요: ${e instanceof Error ? e.message : String(e)}`); return 1; }
  }
  return run.ok ? 0 : 1;
}

/** floor.json 글 → 선언과 틀린 까닭(한 곳). JSON이 아니면 선언이 없고 까닭만: 파일의 글은 까닭에 싣지 않는다 */
export const floorOfText = (text: string): { decl?: FloorDecl; problems: readonly string[] } => {
  let decl: unknown;
  try { decl = JSON.parse(text); } catch { return { problems: [`${FLOOR_FILE}이 JSON이 아니에요`] }; }
  return { decl: decl as FloorDecl, problems: floorProblems(decl) };
};

/** 문 하나를 돌리고 끝 코드를 돌려준다(0 통과, 1 막힘·선언 틀림·못 돎) */
export async function floorDoor(argv: readonly string[], cwd: string, env: Readonly<Record<string, string | undefined>>, io: DoorIo): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) { io.out(FLOOR_USAGE); return 0; }
  const a = floorArgs(argv);
  if ("error" in a) { io.err(a.error); io.err(FLOOR_USAGE); return 1; }
  try {
    const ports = floorPortsAt(cwd, env);
    const file = join(ports.root, FLOOR_FILE);
    if (!existsSync(file)) { io.err(`${FLOOR_FILE}이 없어요(${ports.root}): 저장소 뿌리에 { "checks": { "<검사 id>": … } }를 적어요`); return 1; }
    const read = floorOfText(readFileSync(file, "utf8"));
    if (!read.decl) { io.err(read.problems.join("\n")); return 1; }
    // 모양은 runFloor가 floorProblems로 한 번 본다(틀리면 돌지 않고 칸마다 까닭을 낸다)
    return await floorAt(read.decl, ports, a, { always: [FLOOR_FILE], cwd, io });
  } catch (e) {
    io.err(`검사 바닥을 돌리지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}
