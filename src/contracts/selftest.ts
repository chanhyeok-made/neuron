/**
 * 스스로 시험 계약(순수, 하네스 이름을 모른다): 모듈이 선언하는 시험 칸, 칸이 읽는 관찰, 칸의 결과.
 * 모듈은 무엇을 볼지만 말하고, 어떻게 띄우고 어디서 읽는지는 자리 어댑터가, 초록인지는 탐침(selftest/domain)이 정한다.
 * 설계: 도식 `dna 스스로 시험 구조`(2026-11-08)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */

import type { HookFacts, Moment } from "./harness";

/**
 * 탐침: boot 글(boot), 그 글이 하네스의 지시 파일을 실었나(instructions), 사용자 훅 자리의 디스패처(hoisted), 새 세션의 작업 기록 줄(worklog), 박은 판(pin),
 * 훅 하나를 하네스 모양 입력으로 이 자리에서 돌린 결과(hook, 모델 없이), 명령의 끝 코드와 출력(command), 하네스에 필요한 것(requires),
 * 모델 대신 이 기기의 받는 곳으로 띄운 세션이 모델에 보내려던 글에 지시 글과 시작 글의 절이 있나(carried, 로그인·토큰 없이)
 */
/** 스스로 시험이 부른 훅·명령에 붙이는 환경 변수: 재기를 보내지 않는다(시험이 규칙 효과 재기를 더럽히지 않게) */
export const SELFTEST_ENV = "NEURON_SELFTEST";

export const PROBES = ["boot", "instructions", "hoisted", "worklog", "pin", "hook", "command", "requires", "carried"] as const;
export type Probe = (typeof PROBES)[number];

/** 훅 칸이 넣는 사실(때·자리·세션은 돌리기가 채운다) */
export type HookCallFacts = Omit<Partial<HookFacts>, "moment" | "root" | "session">;

/**
 * 시험 칸 하나. perHarness면 이 기기의 하네스마다 한 번씩 본다.
 * expect: boot·command이면 들어 있어야 할 글, worklog·hook이면 생겨야 할 작업 기록 줄 종류(t), hook에서 "block"이면 막아야 초록.
 * hook: 모듈이 단 훅 명령(run) 그대로와 때·사실. command: 자리에서 돌릴 명령
 */
export type Check = { id: string; title: string; probe: Probe; perHarness?: boolean; expect?: string; hook?: { moment: Moment; run: string; facts?: HookCallFacts }; command?: string };

/**
 * 하네스에 필요한 것 하나(하네스 어댑터가 선언한다): 하네스 실행 파일에 args를 주어 돌리고, 끝 코드와 출력을 read로 읽는다(순수).
 * 시험(selftest)과 띄우기(run)가 같은 목록을 본다. 모르는 모양은 짐작하지 않고 빨강(principle:data.fail-loudly)
 */
export type Requirement = { id: string; title: string; args: readonly string[]; read: (code: number | null, out: string) => { ok: boolean; seen: string }; /** 그 하네스 세션 안에서는 볼 수 없다(예: 로그인 자격이 자식 명령에 넘어가지 않는다) */ outsideSession?: true };
/** 필요한 것 하나를 확인한 결과. skip이면 보지 않았다(까닭은 seen) */
export type RequirementSeen = { id: string; title: string; ok: boolean; seen: string; skip?: true };

/** 하네스 세션 안에서 돌린 확인이 보지 않는 까닭 */
export const IN_SESSION_SKIP = "이 하네스 세션 안에서는 로그인 자격이 자식 명령에 넘어가지 않을 수 있어 보지 않아요(띄우기 전에 세션 생성기의 requires가 봐요)";

/** 훅 하나를 돌린 결과: 끝 코드, 하네스 모양 출력에서 읽은 막기·싣는 글, 그 훅이 더한 작업 기록 줄 */
export type HookRun = { code: number | null; block?: string; context?: string; lines: readonly string[]; error?: string };

/** 자리 어댑터가 모은 사실(하네스 하나 또는 하네스 없이). 없는 칸은 보지 못한 것이다 */
export type Observation = {
  root: string;
  version: string;
  pin: string | null;
  /** command 칸 id → 끝 코드와 출력 */
  commands?: Readonly<Record<string, { code: number | null; out: string }>>;
  harness?: { id: string; installed: boolean; /** 실행 파일을 환경 변수(binEnv)로 정했거나 사람이 명령에서 이 하네스를 골랐으면(selftest <id>) 그 이름: 그런데 없으면 이 기기에 없는 게 아니라 틀린 것이다 */ named?: string; /** 이 하네스가 지시 글로 읽는 파일 이름들 */ instructionFiles: readonly string[]; boot?: string; userHooks?: string | null; /** 사용자 훅 자리를 받는 환경 변수(placeEnv)를 주지 않았으면 그 이름: hoist가 짐작하지 않고 건너뛴 까닭이다 */ unplaced?: string; workLog?: readonly string[]; /** hook 칸 id → 결과 */ hooks?: Readonly<Record<string, HookRun>>; /** 하네스에 필요한 것을 확인한 결과 */ requires?: readonly RequirementSeen[]; /** 받는 곳으로 띄운 세션: 모델에 보내려던 글(asked), 이 자리 지시 파일의 글, 이 자리 시작 글. 보지 않았으면 그 까닭 */ carried?: Carried };
};

/** 받는 곳으로 띄운 세션에서 모은 글(carried 탐침이 읽는다). skip이면 띄우지 않은 까닭 */
export type Carried = { asked: string; instructions: string; start: string } | { skip: string };

/**
 * 하네스 하나를 시험에 띄우고 읽는 법(하네스 어댑터가 제 파일에 선언한다). 자리 어댑터는 이 표만 보고 하네스 이름을 모른다
 * bin: 실행 파일 이름 · binEnv: 세션 생성기가 실행 파일 경로를 밝혀 넘기는 환경 변수(있으면 PATH를 짐작하지 않고 그것) · launch: 화면 없이 한 턴 띄우는 인자 · instructionFiles: 지시 글로 읽는 파일 · userHooks: 사용자 훅 자리(hoist가 쓰는 곳)
 * hookInput·hookOutput: 이 하네스가 훅에 넘기는 입력 모양으로 쓰고, 훅이 낸 출력을 읽는다(하네스 어댑터의 번역을 거꾸로)
 * requires: 이 하네스가 돌려면 필요한 것(판·로그인 등). 깔렸나(bin)는 따로 먼저 본다
 */
export type HarnessProbe = {
  id: string;
  bin: string;
  binEnv: string;
  /** 이 하네스가 제 세션 안에서 도는 명령에 켜 두는 환경 변수(있으면 그 세션 안) */
  sessionEnv?: string;
  launch: (prompt: string) => string[];
  instructionFiles: readonly string[];
  userHooks: (env: Readonly<Record<string, string | undefined>>, home: string) => string[];
  /** 사용자 훅 자리를 이 환경 변수로만 받는 하네스(설정 폴더를 짐작하지 않는다): 주지 않으면 hoist가 건너뛰고, 판정이 그 이름을 주라고 짚는다 */
  placeEnv?: string;
  hookInput: (facts: HookFacts) => string;
  hookOutput: (stdout: string) => { block?: string; context?: string };
  requires: readonly Requirement[];
  /**
   * 모델 대신 이 기기의 받는 곳(url)으로 요청을 보내게 하는 환경 변수(있으면): selftest가 이것으로 로그인·토큰 없이 한 턴 띄워, 모델에 보내려던 글을 받는 곳에서 읽는다.
   * 받는 곳은 모든 요청에 400으로 답해 세션을 끝낸다. 없으면 carried 칸은 안 봄이다(안 줘도 되는 칸이라 바깥 하네스 모듈의 계약 판을 올리지 않는다)
   */
  standIn?: (url: string) => Readonly<Record<string, string>>;
};

/** 하네스 실행 파일(순수): 생성기가 binEnv로 경로를 밝혔으면 그것, 아니면 이름(PATH) */
export const harnessBinOf = (p: Pick<HarnessProbe, "bin" | "binEnv">, env: Readonly<Record<string, string | undefined>>): string => env[p.binEnv] || p.bin;

/** 돌린 결과: 띄우지 못했으면 error(예: ENOENT) */
export type Ran = { code: number | null; out: string; error?: string };

/**
 * 필요한 것을 차례로 확인한다(순수, 돌리기는 받는다): 시험과 띄우기가 같이 쓴다.
 * 실행 파일을 띄우지 못했으면 읽지 않고 그 까닭과 경로를 넘기는 길을 적는다(끝 코드 null로 짐작하지 않게)
 */
export function requirementsSeen(reqs: readonly Requirement[], run: (args: readonly string[]) => Ran, bin?: { name: string; env: string }, inSession = false): RequirementSeen[] {
  return reqs.map((r) => {
    if (inSession && r.outsideSession) return { id: r.id, title: r.title, ok: false, seen: IN_SESSION_SKIP, skip: true };
    const x = run(r.args);
    if (x.error) return { id: r.id, title: r.title, ok: false, seen: `실행 파일(${bin?.name ?? r.id})을 띄우지 못했어요(${x.error})${bin ? `: 실행 파일 경로를 ${bin.env}로 넘겨요` : ""}` };
    return { id: r.id, title: r.title, ...r.read(x.code, x.out) };
  });
}

/** 판 읽기(순수): "--version" 출력 첫 줄. 끝 코드가 0이 아니면 빨강 */
export const readVersion = (code: number | null, out: string) => ({ ok: code === 0 && out.trim() !== "", seen: code === 0 ? out.trim().split("\n")[0] ?? "" : `판을 못 읽었어요(끝 코드 ${code})` });

export type Verdict = { id: string; title: string; harness?: string; state: "ok" | "fail" | "skip"; why: string };
