/**
 * 하네스 계약(순수, 하네스 이름을 모른다): neuron의 지킴 장치와 하네스(Claude Code·Codex 같은, 모델에 도구·훅·지시 파일을 묶는 판) 사이에 오가는 것.
 * - 때(MOMENTS): 지킴이 붙는 때. 하네스 어댑터가 제 훅 이름으로 옮긴다
 * - 바라는 사실(NEEDS): 지킴이 판정하려고 알아야 하는 것. 하네스 어댑터가 제 도구 이름(matcher)과 입력 읽기로 옮긴다
 * - 사실(HookFacts): 하네스 어댑터가 하네스 입력에서 읽어 지킴 장치에 넘긴다
 * - 결과(HookResult): 지킴 장치가 돌려주고, 하네스 어댑터가 제 출력 모양으로 쓴다
 * 판정은 지킴 장치에 하나로 있고, 하네스 어댑터는 번역만 한다(설계 초안 문서 98a48573, 2026-11-07).
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */

/**
 * 하네스 id의 모양(한 곳): 어떤 하네스가 있는지는 틀이 모르고 조립(깐 하네스 표의 HarnessRuntime.id)이 정한다. 틀은 모양만 본다(세션 설정·재기 이벤트).
 * 0.392.0 앞에는 여기 닫힌 목록(HARNESSES)이 있어 새 하네스마다 틀을 고쳐야 했다(조정 전화 대화 efd9925c32c1a7ef9414 차례 3 걸음 2)
 */
export const HARNESS_ID = "^[a-z][a-z0-9-]{0,39}$";
export type Harness = string;
/** 사용자 훅 자리에 단 디스패처 표시: 어느 자리의 디스패처든 세션 자리에서 neuron 저장소를 찾아 그 훅을 돌린다(판·자리 무관) */
export const DISPATCH_MARK = "# dna-hoist-dispatch";
/** 하네스가 neuron을 부를 때 저를 밝히는 환경 변수(하네스 어댑터가 훅 명령에 싣는다). 없으면 세션 설정이 정한 것, 그것도 없으면 조립의 첫 하네스로 본다 */
export const HARNESS_ENV = "NEURON_HARNESS";

/**
 * 지금 neuron을 부른 하네스(순수, 런타임 입구에 옮겨 실어 스스로 완결): 하네스가 밝힌 것(HARNESS_ENV) → 세션 설정이 정한 것 → 깐 하네스 표의 첫 하네스.
 * known은 깐 하네스 표의 id(조립이 준 차례). 모르는 이름은 짐작해 쓰지 않고 다음으로 넘긴다. 깐 하네스가 없으면 빈 글(번역을 고르면 멈춘다)
 */
export function harnessOf(declared: string | undefined, configured: string | undefined, known: readonly string[]): Harness {
  if (declared && known.includes(declared)) return declared;
  if (configured && known.includes(configured)) return configured;
  return known[0] ?? "";
}

/** 지킴이 붙는 때: 세션 시작, 사람이 말한 때, 파일 고치기 전·뒤, 도구를 쓰기 전·뒤, 끝낼 때, 규칙 글이 나중에 실린 때 */
export const MOMENTS = ["session-start", "user-prompt", "before-edit", "after-edit", "before-tool", "after-tool", "stop", "instructions-loaded"] as const;
export type Moment = (typeof MOMENTS)[number];

/** 지킴이 바라는 사실: 고칠 파일들, 셸 명령, 사람이 한 말, 나중에 실린 규칙 글, 하네스가 제 메모리 파일에 쓴 것 */
export const NEEDS = ["edits", "shell", "prompt", "loaded", "memory"] as const;
export type Need = (typeof NEEDS)[number];

/** 하네스가 넘긴 사실. 늘 있는 것은 때와 자리 뿌리뿐이고, 나머지는 하네스가 알 때만 */
export type HookFacts = {
  moment: Moment;
  /** 자리 뿌리(저장소 맨 위 폴더) */
  root: string;
  /** 세션 id(하네스가 주는 것) */
  session?: string;
  /** 세션이 일하는 폴더 */
  cwd?: string;
  /** 세션을 연 까닭(startup·resume·compact 등, 세션 시작 때) */
  source?: string;
  /** 고칠(고친) 파일들: 상대 경로는 cwd 기준 */
  edits?: readonly string[];
  /** 돌린(돌릴) 셸 명령 */
  shell?: string;
  /** 사람이 한 말 */
  prompt?: string;
  /** 나중에 실린 규칙 글(경로와 까닭) */
  loaded?: { file: string; reason: string; trigger?: string };
  /** 하네스가 이미 끝내기를 한 번 막은 뒤 다시 부른 것(끝낼 때) */
  again?: boolean;
};

/**
 * 세션 시작 까닭 가운데 그 앞에 덧붙인 글(context)이 맥락 창에 남지 않는 것: 새 세션·비우기·압축.
 * 이어 열기(resume)·갈래(fork)는 창을 그대로 잇는다. "이미 실었다"는 기억은 세션이 아니라 이 창의 것이다
 */
export const FRESH_CONTEXT_STARTS: readonly string[] = ["startup", "clear", "compact"];

/** 지킴 장치가 돌려주는 것: 막기(까닭), 덧붙일 글, 아무것도 아님 */
export type HookResult = { kind: "block"; reason: string } | { kind: "context"; text: string } | { kind: "none" };

export const NONE: HookResult = { kind: "none" };

/** 여러 지킴의 결과를 하나로(순수): 막기가 하나라도 있으면 까닭을 모아 막고, 아니면 덧붙일 글을 모은다 */
export function mergeResults(results: readonly HookResult[]): HookResult {
  const blocks = results.flatMap((r) => (r.kind === "block" ? [r.reason] : []));
  if (blocks.length) return { kind: "block", reason: blocks.filter(Boolean).join("\n\n") };
  const texts = results.flatMap((r) => (r.kind === "context" && r.text ? [r.text] : []));
  // NONE를 부르지 않고 글자로 둔다: 런타임 입구에 함수만 옮겨 실어도 돈다
  return texts.length ? { kind: "context", text: texts.join("\n\n") } : { kind: "none" };
}

/**
 * 판정 명령이 받은 글(JSON) → 사실(순수). 때가 계약에 없거나 모양이 틀리면 null(짐작하지 않고 분명히 실패하게, principle:data.fail-loudly).
 * 하네스 어댑터는 이 모양으로 사실을 넘기면 하네스 입력 모양을 몰라도 같은 판정을 받는다. 런타임 입구에 옮겨 실으므로 MOMENTS는 값으로 함께 싣는다
 */
export function factsOfJson(value: unknown): HookFacts | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.moment !== "string" || !(MOMENTS as readonly string[]).includes(v.moment) || typeof v.root !== "string") return null;
  const strs = (x: unknown) => Array.isArray(x) && x.every((e) => typeof e === "string");
  for (const k of ["session", "cwd", "source", "shell", "prompt"]) if (v[k] !== undefined && typeof v[k] !== "string") return null;
  if (v.edits !== undefined && !strs(v.edits)) return null;
  if (v.again !== undefined && typeof v.again !== "boolean") return null;
  const l = v.loaded as Record<string, unknown> | undefined;
  if (l !== undefined && (!l || typeof l !== "object" || typeof l.file !== "string" || typeof l.reason !== "string" || (l.trigger !== undefined && typeof l.trigger !== "string"))) return null;
  return v as HookFacts;
}

/**
 * 하네스 하나가 돌 때 쓰는 것(하네스 구현이 한 줄씩 채우고 조립이 모은다, 틀은 하네스 이름을 모른다):
 * - id: 하네스 id(HARNESS_ID 모양). 훅 명령이 HARNESS_ENV로 밝히는 이름, 세션 설정의 harness, 재기 이벤트의 agent
 * - factsOf·outputOf: 번역(순수, 스스로 완결: 입구에 옮겨 싣는다). 하네스 입력 → 사실, 결과 → 하네스 출력(표준 출력에 쓸 글, 없으면 null)
 * - startProof: 이 하네스에서 시작 훅 증거를 내나(contracts/start-proof). 띄운 쪽은 `requires <하네스> --json`의 startProof로 읽는다
 * - sessionEnv: 하네스가 세션 id를 두는 환경 변수(없으면 없음)
 * - cloud: 이 환경 변수가 이 값이면 프록시(환경의 네트워크 시크릿)가 원천 키를 붙이는 클라우드 세션(없으면 클라우드로 띄우지 않는 하네스)
 *   지금 클라우드로 뜨는 하네스는 Claude Code 하나라 한 쌍이다. 두 번째 클라우드 하네스가 변수·값 한 쌍으로 갈리지 않으면(값이 여럿이거나 둘 이상을 함께 봐야 하면)
 *   이 칸을 판정 함수(env → boolean, 번역처럼 이름 있는 함수로 입구에 싣는다)로 넓힌다. 계약이 바뀌니 기대는 쪽에 먼저 보인다(조정 전화 대화 efd9925c32c1a7ef9414 차례 5)
 * 입구 스크립트에는 함수는 이름으로, 나머지는 값으로 실린다(setup/domain/script harnessTableRuntime). 지킴 장치는 이 모양만 안다
 */
export type HarnessRuntime = {
  readonly id: Harness;
  factsOf(moment: Moment, input: unknown, env: Readonly<Record<string, string | undefined>>): HookFacts;
  outputOf(moment: Moment, result: HookResult): string | null;
  /**
   * 대화 기록(하네스가 훅에 준 기록 파일의 줄들, from째 줄부터)을 사람이 읽는 글로: 끝 훅의 맥락 뽑기(memory end)가 하네스 이름을 모르고 읽는 길이다.
   * 없으면 미지원(그 하네스 세션에서는 맥락을 뽑지 않고 까닭을 알린다). 입구 스크립트에는 싣지 않는다(명령이 쓴다)
   */
  turnText?(lines: readonly string[], from?: number): string;
  readonly startProof: boolean;
  /** 공개 공급자 입력을 받는 판과 설치 전에 원천 생성물과 맞댈 세션 파일. 없으면 미지원. */
  /** 지원하는 불변 실행 묶음 판. 없으면 미지원이라 준비·설치를 거절한다. */
  readonly hookExecution?: { readonly versions: readonly number[] };
  readonly hookSuppliers?: { readonly versions: readonly number[]; readonly preparedFiles: readonly string[] };
  /**
   * 호출 관측(세션 설정 hookObservation, 공통 호출 관측 계약 0841b84d 판6 2절)을 받는 판: 이 하네스의 훅 호출자가 직접 자식 동기 훅의 사실을 낸다. 없으면 미지원(호출자가 없다).
   * 세션 생성기는 훅을 띄우지 않고 `requires --json`의 hookObservation으로 읽는다(그 칸이 없는 판도 미지원). 지원해도 바깥 기한이 ΣH + W + 남겨 둘 몫을 못 담는 dispatch는 그때 켜지 않는다
   */
  readonly hookObservation?: { readonly versions: readonly number[] };
  readonly sessionEnv?: string;
  readonly cloud?: { readonly env: string; readonly value: string };
};
/** 깐 하네스 표(id → 그 하네스의 HarnessRuntime). 입구 스크립트에는 HARNESS_TABLE이라는 이름으로 실린다 */
export type HarnessTable = Readonly<Record<string, HarnessRuntime>>;

/** 도구 종류(이름 대신 종류만 센다: MCP 도구 이름은 저장소마다 달라 칸이 끝없이 는다). 하네스 어댑터가 제 도구 이름을 이 종류로 옮긴다 */
export const TOOL_KINDS = ["bash", "edit", "read", "search", "web", "mcp", "agent", "other"] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];

/** 턴 기록의 모델 호출 하나: 받은 입력(캐시 아닌 것·캐시 읽기·캐시 쓰기)과 낸 토큰, 멈춘 까닭, 걸린 시간(앞 입력이 다 온 때부터 응답까지, 모르면 없음) */
export type LlmCallLog = { id: string; model?: string; input: number; output: number; cacheRead: number; cacheWrite: number; stop?: string; ms?: number };
/** 턴 기록의 도구 호출 하나: 부른 모델 호출(calls의 차례), 종류, 실패, 결과 글자 수, 걸린 시간 */
export type ToolCallLog = { id: string; name: string; kind: ToolKind; call: number; error?: boolean; result?: number; ms?: number };
/**
 * 하네스가 남긴 기록(Claude transcript, Codex rollout)에서 읽은 마지막 턴(순수 계약, 하네스 이름을 모른다): 하네스 어댑터가 제 기록 모양을 이것으로 옮기고,
 * 재기는 이것만 보고 턴 요약과 호출마다의 이벤트를 만든다. 내용(말·명령 글·결과 글)은 싣지 않는다
 */
export type TurnLog = { calls: LlmCallLog[]; tools: ToolCallLog[]; model?: string; version?: string };

