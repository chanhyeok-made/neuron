/**
 * 모듈의 모양(순수). 모듈은 서로를 모른다: 바깥에서 필요한 것은 wants로 말하고(쓰임새가 포트로 채운다), 내는 것은 Contribution 하나로 낸다.
 * 모듈끼리 만나는 곳은 가운데 설정(AgentSetup)과 장소에 바라는 것(requires)뿐이라, 어느 모듈을 빼도 나머지는 그대로 돈다
 */
import { checkRuleOf, type FindingBody } from "../../contracts/layer";
import type { Check } from "../../contracts/selftest";
import type { ToolSpec } from "../../contracts/tool";
import type { NeuronConfig, DocSourceConfig } from "./config";
import type { FileEdit } from "./edit";
import type { Facts } from "./facts";
import type { Requirement } from "./requirement";
import type { AgentSetup } from "./setup";

/** neuron이 스스로 못 하는 일(원천에 문서 만들기, 비밀 넣기): 계획에 보이고 check는 경고로 본다 */
/** run: 이 빈 곳을 고치는 저장소 명령(여러 번 돌려도 같아야 한다). apply가 파일을 쓴 뒤 돌린다: 새 판 받기만으로 기존 저장소도 고쳐진다(원클릭) */
/** 할 것 하나. blocks면 check가 막는다(알리기만 하면 아무도 안 보고 쓸 때야 터지는 것: 2026-11-08 키 권한 빠짐으로 neuron 제보가 막힌 일) */
/** key: 지적의 자리(검사 문이 새 판이 엄격하게 한 검사를 앞말로 알아보고 유예한다, domain/gate STRICTER) */
export type Need = { by: string; who: "human" | "agent"; say: string; run?: string; blocks?: true; /** 이 막힘 때문에 꾸러미 사본(edit.packaged)을 못 만든다: copies는 이것에서만 실패한다 */ packaged?: true; key?: string };

/**
 * 할 것도 지적 한 모양으로(검사 문이 한 번 거른다): 막는 할 것은 오류, 나머지는 알림, 고치는 명령은 고칠 길.
 * 막는 할 것은 낸 모듈을 규칙 자리에 단다(checkRuleOf): 의도 id가 없어도 재기가 어느 검사가 막았는지 센다
 */
export function needFindings(ns: readonly Need[]): FindingBody[] {
  const body = (n: Need) => ({ say: `[${n.who === "human" ? "사람" : "에이전트"}] ${n.say} (${n.by})`, ...(n.run ? { fix: n.run } : {}), ...(n.key ? { key: n.key } : {}) });
  return ns.map((n): FindingBody => (n.blocks ? { level: "error", rule: checkRuleOf(n.by), ...body(n) } : { level: "note", ...body(n) }));
}

/** 모듈이 판단에 쓸 바깥 사실: 원천 문서, 저장소 파일, 바깥 파일, 비밀이 있나 */
export type Wants = { docs?: readonly { source: DocSourceConfig; ids: readonly string[]; owns?: readonly string[]; /** 칸만 읽을 데이터베이스(행은 읽지 않는다) */ shallow?: readonly string[]; /** 꾸러미 사본이 대신하는 문서: 못 읽어도 원천 읽기가 실패하지 않는다(unreadable) */ spare?: readonly string[]; /** 검사(needs)에만 쓰는 문서: 세션을 세울 때(prepare)는 읽지 않는다 */ checkOnly?: readonly string[]; /** 놓인 공간만 읽을 문서(고칠 수 있나는 보지 않는다): 제품 공간의 정본인 .dna */ placed?: readonly string[] }[]; files?: readonly string[]; /** 그 폴더 아래 파일 목록(지울 것을 찾으려고) */ dirs?: readonly string[]; bundled?: readonly string[]; /** 그 꾸러미 폴더 아래 파일 목록(꾸러미 루트 기준, 선반 스킬처럼 폴더째 쓰는 것) */ bundledDirs?: readonly string[]; remote?: readonly string[]; secrets?: readonly string[] };

export type Contribution = {
  setup?: Partial<AgentSetup>;
  edits?: FileEdit[];
  needs?: Need[];
};

interface ModuleBase {
  id: string;
  /** 선언에 이 모듈이 켜져 있나 */
  enabled(c: NeuronConfig): boolean;
  /** 이 모듈이 맡은 칸의 검사(켜졌을 때만 부른다) */
  problems?(c: NeuronConfig, tools: readonly ToolSpec[]): string[];
  wants?(c: NeuronConfig): Wants;
  /** 이 기능이 장소(클라우드 환경·기기·CI)에 바라는 것(선언에서만 계산한다). CI 장소의 비밀은 CI 단계가 check에 넘긴다 */
  requires?(c: NeuronConfig): Requirement[];
  /** 이 모듈이 제대로 도는지 보는 스스로 시험 칸(neuron selftest). 무엇을 볼지만 말하고 띄우는 법은 모른다 */
  checks?(c: NeuronConfig): Check[];
  /**
   * check에서만: 바깥 원천이 저장소에 받아 둔 판보다 앞선 것을 저장소의 판으로 되돌린 사실.
   * 원천의 새 판은 새 판 받기 PR이 들여오고, 그 사이 다른 PR의 check는 저장소가 제 판과 맞는지만 본다
   */
  pin?(c: NeuronConfig, f: Facts): Facts;
}

/** 세션을 세울 때(prepare)도 부르는 모듈 */
interface SessionModule extends ModuleBase {
  session?: undefined;
  contribute(c: NeuronConfig, f: Facts): Contribution;
}

/**
 * 세션에 내는 것이 없는 모듈(커밋하는 파일·할 것·바라는 것만): prepare는 이 모듈을 부르지 않는다. 그 칸이 틀린 선언도 세션은 서고, 틀린 것은 apply·check가 막는다.
 * 세션에 내는 것(지시 글·훅, 세울 때 만드는 파일)이 없음은 contribute의 타입이 지킨다.
 * 2026-12-30: 옛 커밋으로 되살린 일터의 선언에 걷은 사본 이름이 있어, 사본과 상관없는 세션이 일곱 번 뜨지 못했다(대화 d6c9ad26d4d62bff983c 차례 1)
 * @intent principle:code.contain-failure@1
 */
export interface CommitModule extends ModuleBase {
  session: false;
  contribute(c: NeuronConfig, f: Facts): { setup?: undefined; edits?: (FileEdit & { at?: undefined })[]; needs?: Need[] };
}

export type NeuronModule = SessionModule | CommitModule;
