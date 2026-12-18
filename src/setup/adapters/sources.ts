/**
 * 원천 어댑터 고르기(조립 지점이 넘긴 표로): 선언의 종류(kind) → 원천 어댑터(원천 포트 Source와 키 정보, 세우기 SourceAdmin, 프로젝트 DB SourceStore, 키 요청 몸 KeyBodies, 제안함 Proposals).
 * 깔린 종류와 그 구현은 우리 층의 조립 지점(src/our/sources.ts)이 종류마다 한 줄로 단다: 이 파일은 어느 종류도 이름으로 부르지 않는다.
 * 주소·키는 조립 지점이 환경에서 풀어 넘긴다(여기서 환경 변수를 읽지 않는다). 표에 없는 종류는 짐작하지 않고 멈춘다
 * @intent rule:dna.abstract-first@1 principle:code.one-engine@1 principle:data.fail-loudly@1
 */
import type { InstalledSourceKind } from "../../contracts/source";
import type { DocSourceConfig } from "../domain/config";
import type { ProposalBox } from "../domain/source-config";
import type { KeyBodies, SourceAdmin, SourceStore } from "../domain/source-schema";
import type { WorklogTool } from "../domain/worklog-tool";
import type { DocSource, Proposals, Source, SourceKeyInfo } from "../ports";
import { type SourceLookups, sourceLookups } from "../../source/adapters/kinds";
import { storeAddCall, storeAddFieldsCall, storeAppendCall, storeCallOfWrite, storeDocCall, storeDocOf, storePageCall, storePageOf, storeRowsCall, storeRowsOf, storeSetCall, storeSetTextCall } from "../../source/adapters/store-wire";
import { neuronAnswerOf, neuronSend } from "../../source/adapters/neuron-wire";
import { assertionTokenOf } from "./neuron-assertion";

/** 원천에 닿는 곳: 주소와 키(""이면 머리를 붙이지 않는다: 클라우드 세션은 네트워크 시크릿이 붙인다) */
export type SourceAt = { origin: string; key: string };
export type SourceFactory = (config: DocSourceConfig, at: SourceAt) => Source & SourceKeyInfo;
/** 프로젝트 DB(SourceStore): 주소·키, 프로젝트 DB 자리(home), 원천 읽기로 SourceStore. 프로젝트 DB의 뜻은 part-store 하나이고 종류마다 쓰기(PartWrites)만 다르다(7c) */
export type StoreFactory = (at: SourceAt, home: string, read: DocSource) => SourceStore;
/**
 * 제안함(전역 문서 고침 제안 내기·열기·읽기·끝내기): 주소·키, 제안함 모습(proposalBoxOf), 원천 포트로 Proposals.
 * 제안함이 집의 부분이면(box.part) 원천 포트 위의 부분 제안함(source-proposals, 원천 종류를 모른다)이고, 아니면 그 종류 고유의 제안함이다
 */
export type ProposalsFactory = (at: SourceAt, box: ProposalBox, source: Source) => Proposals;

/** 깔린 원천 종류 하나의 구현 전부: 원천 쪽(선언 쪽·원천 길·키 묻는 길)과 세우기 쪽 */
export type InstalledSource = InstalledSourceKind & {
  readonly adapter: SourceFactory;
  /** 원천을 처음 세우는 어댑터(init·dna home) */
  readonly admin: (at: SourceAt) => SourceAdmin;
  readonly store: StoreFactory;
  readonly proposals: ProposalsFactory;
  /** 사람 허락으로 받는 키의 몸(setup-key·project-key): dna가 키를 만드는 종류(key.setupEnv가 있는 것)만 둔다 */
  readonly keyBodies?: KeyBodies;
  /** 작업 기록 구현(훅 묶음·지시 글): 작업 기록 도구가 있는 종류(kind.workTool)만 둔다 */
  readonly worklog?: WorklogTool;
};
/** 깔린 원천 표(조립 지점이 하나를 만든다): kind를 비운 선언의 종류(없을 수 있다), 데이터로 받은 선언이 작업 기록 자리로 받는 주소, 종류마다 깔린 것 */
export type InstalledSources = { readonly default?: string; readonly trusted: readonly string[]; readonly kinds: Readonly<Record<string, InstalledSource>> };

export type SetupSourceLookups = SourceLookups & {
  /** 선언의 종류로 원천 어댑터를 고른다(선언을 읽을 때 이미 막히지만, 어댑터가 빠진 판도 조용히 다른 원천으로 가지 않게) */
  sourceAdapterOf(config: DocSourceConfig, at: SourceAt): Source & SourceKeyInfo;
  sourceAdminOf(kind: string | undefined, at: SourceAt): SourceAdmin;
  sourceStoreOf(kind: string | undefined, at: SourceAt, home: string, read: DocSource): SourceStore;
  keyBodiesOf(kind: string | undefined): KeyBodies;
  proposalsOf(kind: string | undefined, at: SourceAt, box: ProposalBox, source: Source): Proposals;
  /** 작업 기록 구현: 작업 기록 도구가 없는 종류면 null. 도구가 있는데 구현이 빠진 판은 짐작하지 않고 멈춘다 */
  worklogToolOf(kind: string | undefined): WorklogTool | null;
  /** 나란히 쓰기의 그림자 요청 짓기(storeCallOfWrite와 그것이 부르는 짓기): 원천에 바로 쓰는 입구 스크립트가 옮겨 싣는다(setup/domain/mirror-later). 종류와 상관없이 그림자는 문서 저장 요청이다 */
  readonly mirrorWriteFunctions: readonly ((...args: never[]) => unknown)[];
  /**
   * 메모리를 neuron에서 읽는 길(걸음 8의 2, 대화 e2d87d4b7d9755ca36b7): 입구 스크립트(session.mjs)가 옮겨 싣는 함수와 그 이름의 묶음.
   * 확인표 받기(assertionTokenOf)·보내기(neuronSend)와 문서 저장 요청의 문서·쪽 읽기(종류와 상관없이 neuron 길은 문서 저장 요청이다)
   */
  readonly neuronRead: { readonly functions: readonly ((...args: never[]) => unknown)[]; readonly token: string; readonly wire: Readonly<Record<"send" | "docCall" | "docOf" | "pageCall" | "pageOf" | "rowsCall" | "rowsOf", string>> };
};

/** 깔린 표 하나로 고르는 함수들을 짓는다(원천 쪽 sourceLookups와 같은 표·같은 기본 종류) */
export function setupSourceLookups(installed: InstalledSources): SetupSourceLookups {
  const base = sourceLookups(installed);
  const pick = <T>(kind: string | undefined, what: string, get: (i: InstalledSource) => T | undefined): T => {
    const k = base.kindName(kind);
    const v = installed.kinds[k] && get(installed.kinds[k]);
    if (!v) throw new Error(`원천 종류 ${k}의 ${what} 이 판에 없어요(있는 것: ${Object.keys(installed.kinds).filter((n) => get(installed.kinds[n]!)).join(", ") || "없음"})`);
    return v;
  };
  return {
    ...base,
    sourceAdapterOf: (config, at) => pick(config.kind, "어댑터가", (i) => i.adapter)(config, at),
    sourceAdminOf: (kind, at) => pick(kind, "세우기 어댑터가", (i) => i.admin)(at),
    sourceStoreOf: (kind, at, home, read) => pick(kind, "프로젝트 DB 어댑터가", (i) => i.store)(at, home, read),
    keyBodiesOf: (kind) => pick(kind, "키 요청 몸이", (i) => i.keyBodies),
    proposalsOf: (kind, at, box, source) => pick(kind, "제안함 어댑터가", (i) => i.proposals)(at, box, source),
    worklogToolOf: (kind) => (base.workToolOfKind(kind) ? pick(kind, "작업 기록 구현이", (i) => i.worklog) : null),
    neuronRead: {
      functions: [assertionTokenOf, neuronSend, neuronAnswerOf, storeDocCall, storeDocOf, storePageCall, storePageOf, storeRowsCall, storeRowsOf] as unknown as readonly ((...args: never[]) => unknown)[],
      token: assertionTokenOf.name,
      wire: { send: neuronSend.name, docCall: storeDocCall.name, docOf: storeDocOf.name, pageCall: storePageCall.name, pageOf: storePageOf.name, rowsCall: storeRowsCall.name, rowsOf: storeRowsOf.name },
    },
    mirrorWriteFunctions: [storeCallOfWrite, storeAddCall, storeSetCall, storeSetTextCall, storeAppendCall, storeAddFieldsCall] as unknown as readonly ((...args: never[]) => unknown)[],
  };
}
