/**
 * 에이전트의 입구(순수): neuron이 저장소마다 싣는 `.dna/agent.mjs` 하나. 의존성 없이 node만으로 돌아서 neuron을 깔 수 없는 세션(새 컨테이너: neuron은 비공개 꾸러미)에서도 같다.
 * 에이전트에게 주는 글(지시 글·훅이 넣는 글·부른 글)은 이 명령만 적는다: 깔렸는지 가르는 갈래를 두지 않는다(2026-11-04, 임시 길을 공식 입구로).
 * 훅도 같은 파일을 부른다(start·tool·stop·loaded·edit·guard). 사람이 쓰는 `npx neuron intent show|leak|review`는 같은 함수를 부르는 다른 문이다
 * @intent principle:code.one-implementation@1 rule:neuron.checks-guard@1
 */
import type { InstructionFile } from "./origins";
import { PLACE_DIR } from "../../contracts/place";

export const AGENT_FILE = `${PLACE_DIR}/agent.mjs`;
/** 에이전트가 부르는 명령(모양 그대로 지시 글에 실린다) */
export const AGENT_MODES = ["show", "leak", "review", "boot", "key", "use"] as const;
/** 훅이 부르는 명령. guard(턴 끝)와 inbox(받은 작업 요청, 세션 시작)는 예전 훅 표가 부르는 이름이라 남긴다(아무것도 하지 않는다, @until 2027-01-31 guard·inbox 이름 걷기) */
export const HOOK_MODES = ["start", "tool", "stop", "loaded", "edit", "guard", "paths", "place", "end", "inbox", "owned", "said", "learn"] as const;
/** 훅 모드가 붙는 때(contracts/harness MOMENTS): 하네스 입력을 사실로 읽을 때 쓴다. owned는 세션 프로젝트 문(세션 시작의 작업 기록 안내를 감싼다) */
export const MODE_MOMENTS = { start: "session-start", tool: "after-tool", stop: "stop", loaded: "instructions-loaded", edit: "after-edit", guard: "stop", paths: "stop", place: "before-edit", end: "stop", inbox: "session-start", owned: "session-start", said: "stop", learn: "stop" } as const satisfies Record<(typeof HOOK_MODES)[number], string>;
/** 남의 자리에서도 돌아야 하는 훅(시작 기준·고치기 직전·끝낼 때): 디스패처가 세션 프로젝트의 문(owned) 없이 돌린다. 나머지 훅은 세션 프로젝트 자리에서만 */
export const CROSS_PLACE_MODES: readonly (typeof HOOK_MODES)[number][] = ["start", "place", "end"];
/** 세션의 프로젝트를 이 입구의 자리 프로젝트로 정하는 명령(rule:neuron.session-project, 명시 주입자) */
export const USE_COMMAND = `node ${AGENT_FILE} use`;
/** 세션 상태(세션의 프로젝트)를 두는 기기 임시 폴더 이름 */
/** 환경이 세션 프로젝트를 선언하는 환경 변수(주입자 env) */
export const PROJECT_ENV = "NEURON_PROJECT";
export const SESSION_DIR = "dna-session";
export const SHOW_COMMAND = `node ${AGENT_FILE} show <id>`;
export const LEAK_COMMAND = `node ${AGENT_FILE} leak <규칙 id> --cause <까닭> [--at <샌 때 UTC ISO 시각>] [--ref <고장·실수를 본 곳>] [--fixed <반영한 곳> [--fixed-at <반영한 때>]]`;
export const REVIEW_COMMAND = `node ${AGENT_FILE} review`;
/** 저장소 위 폴더에서 연 세션(저장소의 훅이 돌지 않는다)이 시작 훅을 손으로 돌리는 명령 */
export const BOOT_COMMAND = `node ${AGENT_FILE} boot`;
/** boot가 시작 훅에 밝히는 것: 하네스가 이 자리의 지시 파일을 읽지 않은 세션이다(저장소 위에서 떴다). 그러면 세우기(prepare --hook)가 바뀌었든 아니든 지시 글을 시작 글로 싣는다 */
export const BOOT_ENV = "NEURON_BOOT";
/** 이 기기에 원천 키 파일을 두는 명령(값은 표준 입력으로 받아 명령 글·세션에 남지 않게) */
export const DEVICE_KEY_COMMAND = `node ${AGENT_FILE} key`;
/** 클라우드 환경의 설정 스크립트가 저장소마다 부르는 명령: 저장소 훅을 사용자 설정에 올려 위 폴더에서 뜬 세션에서도 돌게 한다. 훅만 올리고 지시 글은 prepare가 맡는다(에이전트가 부르지 않아 지시 글엔 싣지 않는다) */
export const INSTALL_HOOKS_MODE = "install-hooks";
/**
 * install-hooks의 --json: 사람이 읽는 줄은 stderr로 보내고 stdout 끝에 InstallHooksJson 한 줄을 낸다.
 * 자리(세션 생성기)는 sealed만 세션 가두기의 쓰기 막음에 넣는다(파일 이름을 짐작하지 않게, 전화 대화 29cde162fc2ac679f979 차례 3).
 * 이 판보다 옛 neuron은 --json을 모르는 인자로 보고 훅을 놓지 않은 채 0이 아닌 코드로 멈춘다
 */
export const INSTALL_HOOKS_JSON_FLAG = "--json";
/** install-hooks --json이 내는 한 줄 */
export type InstallHooksJson =
  | {
      ok: true;
      /** 훅을 올린 하네스 */
      harnesses: string[];
      /** 승인한 공급자 계약 판과 id. 소비자는 요청한 판과 모든 id를 확인하고 sealed를 적용한 뒤 실행한다. */
      hookSuppliers?: { version: 1 | 2; ids: string[] };
      /** 요청한 판·정규화 경로·묶음 지문. 실행 환경은 전부 확인하고 sealed를 보호한다. */
      hookExecution?: { version: 1 | 2; directory: string; fingerprint: string; stateDirectory?: string };
      /**
       * 세션이 쓰면 안 되는 파일(절대 경로, 심볼릭 링크는 풀지 않는다): 준비(prepare·install-hooks)만 쓰고 세션 안 neuron 명령(시작 훅 포함)은 쓰지 않는다.
       * 하네스마다 준비가 세우는 지시 글(CLAUDE.local.md·AGENTS.override.md 등, 사람이 커밋한 CLAUDE.md·AGENTS.md는 빼고)도 넣는다: 쓰기 가둠이나 불변 실행 묶음이 있는 세션의 시작 훅은 그 글을 다시 쓰지 않는다.
       * 이번에 쓰지 않고 둔 파일(같은 판이라 그대로 둔 디스패처 등)도 늘 넣는다. 공급자 모드의 생성 결선도 포함한다.
       * Codex config.toml은 자동 포함하지 않는다. 설치·신뢰 확인 뒤 실행 환경이 추가 보호할 수 있다(docs/hook-suppliers.md).
       */
      sealed: { path: string; what: string }[];
    }
  | { ok: false; why: string };
/**
 * prepare --json이 stdout 마지막에 내는 한 줄(사람이 읽는 줄은 그 앞에 그대로). 표를 못 냈으면 instructions가 비고 까닭은 stderr에 있다.
 * 표에 없는 파일·바이트는 출처를 모르는 것이다(공백뿐인 틈은 빼고). --hook과 --loads --json에는 내지 않는다
 */
export type PrepareJson = { ok: true; instructions: InstructionFile[] } | { ok: false; why: string };
/** 예전 이름(v0.235.0까지): 부르는 쪽이 install-hooks로 옮길 때까지 같은 일을 하는 별명 */
export const HOIST_MODE = "hoist";
/** 예전 입구(v0.46.0까지): apply가 지운다 */
export const OLD_AGENT_FILES = [".dna/metrics/signal.mjs", ".dna/review/work-log.mjs"] as const;

/** 글에 적힌 `node .dna/agent.mjs <명령>`의 명령들(지시 글이 없는 명령을 부르지 않는지 시험이 본다) */
export const agentCallsIn = (text: string): string[] => [...text.matchAll(new RegExp(`node ${AGENT_FILE.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")} ([a-z]+)`, "g"))].map((m) => m[1]!);

/** 입구 글에서 자리 루트를 정하는 줄: 꾸러미가 일터 밖에서 같은 글을 돌릴 때(neuron install-hooks) 이 줄만 자리 경로로 바꾼다(placedAgentScript) */
export const AGENT_ROOT_LINE = 'const root = join(dirname(fileURLToPath(import.meta.url)), "..");';

/**
 * 같은 입구 글을 일터 밖(꾸러미가 쓴 임시 파일)에서 돌리게: 루트 줄을 자리 경로로 바꾼다. 줄이 없으면 짐작해 돌리지 않고 멈춘다.
 * 가두기 밖의 준비가 세션이 고칠 수 있는 일터의 .dna/agent.mjs를 실행하지 않게 한다(전화 대화 6b030d757eaf28ccc22b 차례 12)
 */
export function placedAgentScript(text: string, root: string): string {
  if (text.split(AGENT_ROOT_LINE).length !== 2) throw new Error("입구 글에서 루트 줄을 찾지 못했어요(하나여야 해요)");
  return text.replace(AGENT_ROOT_LINE, `const root = ${JSON.stringify(root)};`);
}
