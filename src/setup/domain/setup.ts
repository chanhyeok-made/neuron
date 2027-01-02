/**
 * 에이전트와 상관없는 설정(가운데 층). 모듈은 이것만 만들고, 에이전트마다 어댑터가 자기 파일 모양으로 옮긴다.
 * 규칙은 모두 sections(지시 글)에 있다: 훅·권한은 지키게 돕는 것이라 받지 못하는 에이전트도 같은 규칙을 글로 받는다
 */

/**
 * 지시 글 한 묶음(Markdown). scope global: 프로젝트를 가리지 않고 같은 글(메타 규칙·전역 원칙, 의도 모듈이 층으로 정한다).
 * 저장소 여럿을 붙인 세션에서 어댑터가 프로젝트 몫과 나눠 한 번만 싣는 데 쓴다(어댑터가 모르면 그냥 차례대로 싣는다)
 */
export type Section = {
  id: string; title: string; body: string; scope?: "global";
  /** 이 글을 누가 정했나(출처 표, origins.ts) */
  from: Origin;
  /** 출처가 여럿인 절: body를 차례대로 나눈 것(이으면 body다). 없으면 절 하나가 한 조각 */
  pieces?: readonly Piece[];
};
/** 훅이 붙는 때: 세션 시작, 사람이 말한 때, 파일 고치기 전·뒤(어느 도구가 고치나는 에이전트 어댑터가 안다), 도구를 쓰기 전, 도구를 쓴 뒤, 끝낼 때, 규칙 글이 나중에 실린 때(경로가 맞거나 하위 폴더에 들어가서) */
import type { Moment, Need } from "../../contracts/harness";
import { joinPieces, type Origin, type Piece } from "./origins";
import { type ContextBundle, mergeBundles } from "./context-bundle";
import type { JudgeId } from "./judges";
import type { ShelfSkill } from "../../contracts/skills";
export { MOMENTS as HOOK_EVENTS } from "../../contracts/harness";
export type HookEvent = Moment;
export type Hook = {
  /** 누가 세웠나(모듈): 어댑터가 같은 훅을 한 번만 단다 */
  by: string;
  /** 어느 판정의 훅인가(4층 판정 목록 judges.ts JUDGES의 id). 세우기 훅처럼 판정이 아닌 훅은 없다 */
  judge?: JudgeId;
  event: HookEvent;
  /** 저장소 루트 기준 명령(스크립트 경로와 인자) */
  run: string;
  async?: boolean;
  timeoutSec?: number;
  /**
   * 이 훅은 자리 파일(입구·훅 스크립트·훅 표)을 바꿀 수 있다: 같은 때의 다른 훅보다 먼저 혼자 돌고, 다 끝난 뒤 나머지가 함께 돈다(hook-dispatch hookWavesOf).
   * 없으면 같은 때의 다른 훅과 함께 돌아도 된다(하네스가 훅을 직접 돌릴 때처럼). 하네스 어댑터가 제 모양으로 싣는다(Claude 모양은 명령 앞 HOOK_FIRST_ENV=1)
   */
  first?: true;
  /**
   * 이 훅이 읽는 사실(contracts/harness NEEDS). 하네스 이름은 적지 않는다: 하네스 어댑터가 이 사실을 모두 줄 수 있을 때만 단다.
   * before-tool·after-tool에서 shell은 그 하네스의 셸 도구에 붙는다는 뜻이다
   */
  needs?: readonly Need[];
  /** before-tool·after-tool이 셸이 아닌 도구에 붙을 때 그 도구 이름 무늬(정규식, MCP 도구 이름처럼 하네스와 무관한 것) */
  tools?: string;
  /**
   * project: 이 훅이 싣는 글은 세션 프로젝트 자리의 것이다(rule:neuron.session-project). 세우기가 문(AgentSetup.gate)을 앞에 붙여,
   * 세션 프로젝트가 정해졌고 이 자리가 그것이 아니면 돌지 않는다. 문이 없으면(세션 프로젝트를 모르는 저장소) 예전처럼 늘 돈다
   */
  scope?: "project";
  /**
   * 이 훅을 돌릴 때 줄 환경 변수(이름 → 값). 훅을 낸 쪽의 모드 신호처럼 명령 밖에서 받는 값이다: 하네스 어댑터가 제 모양으로 싣는다(Claude 모양은 명령 앞 NAME=값).
   * 문(gate)을 거쳐도 문은 제 환경을 뒤 명령에 물려준다
   */
  env?: Readonly<Record<string, string>>;
};
/**
 * 경로 규칙: 그 경로의 파일을 만질 때만 읽을 의도 하나(전문). 하네스 이름도 파일 자리도 모른다:
 * 경로로 저절로 싣는 하네스 어댑터가 제 모양(파일)으로 풀고, 그렇지 않은 하네스는 지시 글의 색인과 show로 읽는다
 */
export type PathRule = {
  /** 의도 id에서 종류를 뺀 이름(context:app.capture → app.capture): 저장소 안에서 겹치면 안 된다 */
  name: string;
  id: string;
  paths: readonly string[];
  /** 전문(Markdown, # 제목부터) */
  body: string;
  /** 원천 문서와 판(어디서 만들었나) */
  doc: string;
  rev: number;
  /** 무엇에서 왔나(고치기 목록의 설명) */
  what: string;
};
export type AgentSetup = {
  /** 실행 코드만 놓이는 곳. 프로젝트 cwd와 다르다. */
  executionRoot?: string;
  sections: Section[];
  /** 지시 글에 실은 의도의 하네스 중립 묶음(3층 맥락 조합): 검사가 글을 다시 읽지 않고 센다 */
  context?: ContextBundle;
  /** 경로로 싣는 의도들 */
  pathRules: PathRule[];
  hooks: Hook[];
  /** 묻지 않고 돌려도 되는 셸 명령(앞부분) */
  allow: string[];
  /** 원천에서 읽은 권한 목록(규칙 글 그대로). 있으면 에이전트 권한 목록을 이것과 allow로 다시 쓴다(없으면 있는 목록에 allow만 더한다) */
  permissions?: { allow: string[]; deny: string[]; ask: string[] };
  /** scope project 훅 앞에 붙는 문(명령 앞부분): 이 자리가 세션 프로젝트일 때만 뒤 명령을 같은 입력으로 돌린다. 세션 프로젝트를 아는 입구 모듈이 낸다 */
  gate?: string;
  /** 선반에서 받은 스킬(하네스 중립, contracts/skills.ts): 하네스 어댑터가 제 스킬 폴더에 둔다. 없으면 둔 것을 걷기만 한다 */
  skills?: ShelfSkill[];
};

/** 문을 scope project 훅 앞에 붙인다(순수). 문이 없으면 그대로 */
export function gateHooks(hooks: readonly Hook[], gate: string | undefined): Hook[] {
  return hooks.map((h) => (gate && h.scope === "project" ? { ...h, run: `${gate} ${h.run}` } : h));
}

export const emptySetup = (): AgentSetup => ({ sections: [], pathRules: [], hooks: [], allow: [] });
export const mergeSetups = (xs: readonly Partial<AgentSetup>[]): AgentSetup => {
  const perms = xs.flatMap((x) => (x.permissions ? [x.permissions] : []));
  const uniq = (k: "allow" | "deny" | "ask") => [...new Set(perms.flatMap((p) => p[k]))];
  const gates = [...new Set(xs.flatMap((x) => (x.gate ? [x.gate] : [])))];
  if (gates.length > 1) throw new Error(`훅 문을 낸 모듈이 둘이에요(${gates.join(", ")}): 문은 하나여야 해요`);
  const bundles = xs.flatMap((x) => (x.context ? [x.context] : []));
  const skills = xs.flatMap((x) => x.skills ?? []);
  return { ...(skills.length ? { skills } : {}), sections: xs.flatMap((x) => x.sections ?? []), ...(bundles.length ? { context: mergeBundles(bundles) } : {}), pathRules: xs.flatMap((x) => x.pathRules ?? []), hooks: gateHooks(xs.flatMap((x) => x.hooks ?? []), gates[0]), ...(gates[0] ? { gate: gates[0] } : {}), allow: [...new Set(xs.flatMap((x) => x.allow ?? []))], ...(perms.length ? { permissions: { allow: uniq("allow"), deny: uniq("deny"), ask: uniq("ask") } } : {}) };
};

/** 지시 글 전체(Markdown, ##부터) */
export const renderSections = (s: readonly Section[]) => joinPieces(sectionPieces(s));
/** 지시 글 전체를 출처마다 나눈 조각(이으면 renderSections의 글이다: 글과 출처 표가 같은 조각에서 나온다) */
export const sectionPieces = (s: readonly Section[]): Piece[] => s.flatMap((x) => {
  const [first, ...rest] = x.pieces?.length ? x.pieces : [{ text: x.body.trim(), from: x.from }];
  return [{ text: `## ${x.title}\n\n${first!.text}`, from: first!.from }, ...rest];
});
