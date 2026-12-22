/**
 * 원천 종류 고르기(순수): 깔린 원천 종류 표(InstalledSourceKinds) → 선언의 종류(kind)로 선언 쪽·원천 길·키 묻는 길을 고르는 함수들.
 * 표는 받는다: 어떤 종류를 깔고 kind를 비운 선언을 무엇으로 볼지는 우리 층의 조립 지점(src/our/sources.ts)이 고른다. 이 파일은 어느 종류도 이름으로 부르지 않는다.
 * 표에 없는 종류, 기본 종류가 없는 표에서 kind를 비운 선언은 짐작하지 않고 멈춘다. 새 원천은 조립 지점에 한 줄(그 종류의 구현)을 더한다
 * @intent rule:dna.abstract-first@1 principle:code.one-engine@1 principle:data.fail-loudly@1
 */
import type { BoxHome, InstalledSourceKind, InstalledSourceKinds, KeyProbe, ProposalBox, SourceConfig, SourceKind, SourceKinds, SourceWire } from "../../contracts/source";
import { DNA_CLI } from "../../contracts/cli-name";
import { PRODUCT } from "../../contracts/dna-package";

export type SourceLookups = {
  /** 틀에 넘기는 종류 표(선언 읽기·조직 값·데이터로 받은 선언이 받는다) */
  readonly SOURCE_KINDS: SourceKinds;
  /** 종류 이름(비우면 표의 기본 종류, 기본 종류가 없으면 멈춘다) */
  kindName(kind: string | undefined): string;
  /** 선언의 종류로 선언 쪽을 고른다 */
  sourceKindOf(kind: string | undefined): SourceKind;
  /** 선언의 종류로 원천 길을 고른다(원천에 보내는 요청을 짓고 답을 읽는 길) */
  sourceWireOf(kind: string | undefined): SourceWire;
  /** 선언의 종류로 키 묻는 길을 고른다(입구 스크립트가 키의 공간·이름을 묻는 길) */
  keyProbeOf(kind: string | undefined): KeyProbe;
  /** 원천 자리를 바꿔 받는 환경 변수 이름(그 종류가 정한다, 없으면 null) */
  sourceOriginEnv(s: SourceConfig): string | null;
  /** 원천을 부를 자리: 바꿔 받는 환경 변수에 값이 있으면 그것, 없으면 선언의 자리. 원천을 부르는 모든 길이 이것 하나로 고른다 */
  sourceOriginOf(s: SourceConfig, env: Readonly<Record<string, string | undefined>>): string;
  /** 종류로 제안함 모습을 고른다: 제안함 자리가 빈 집은 짐작하지 않고 멈춘다 */
  proposalBoxOf(kind: string | undefined, home: BoxHome): ProposalBox;
  /** 프로젝트 키의 이름(금고 항목·기기 키 파일): 그 종류가 정한다. 키 없이 도는 종류면 null */
  keyNameOf(kind: string | undefined, project: string): string | null;
  /** 설정 키(새 프로젝트와 그 키를 만드는 키)가 든 환경 변수: 그 종류가 정한다. dna가 키를 만들지 않는 종류(키가 없거나, 사람이 준 키 하나를 쓰는)면 null */
  setupKeyEnvOfKind(kind: string | undefined): string | null;
  /** 환경에서 설정 키의 옛 이름(formerSetupEnv)을 지금 이름으로 옮긴 환경(지금 이름이 비었을 때만, 준 env는 그대로 둔다) */
  withFormerSetupKey<E extends Readonly<Record<string, string | undefined>>>(kind: string | undefined, env: E): E;
  /** 작업 기록 도구의 역할 이름: 그 종류가 정한다. 작업 문서를 쓰는 도구가 없는 종류면 null */
  workToolOfKind(kind: string | undefined): string | null;
};

/** 깔린 표 하나로 고르는 함수들을 짓는다(순수: 같은 표면 같은 답) */
export function sourceLookups(installed: InstalledSourceKinds): SourceLookups {
  const have = () => Object.keys(installed.kinds).join(", ") || "없음";
  const kindName = (kind: string | undefined): string => {
    const k = kind ?? installed.default;
    if (k === undefined) throw new Error(`원천 종류를 비웠는데 이 판에는 기본 원천 종류가 없어요: intent.source.kind를 적어요(있는 것: ${have()})`);
    return k;
  };
  const pick = <T>(what: string, get: (i: InstalledSourceKind) => T) => (kind: string | undefined): T => {
    const k = kindName(kind);
    const i = installed.kinds[k];
    if (!i) throw new Error(`원천 종류 ${k}의 ${what} 이 판에 없어요(있는 것: ${have()})`);
    return get(i);
  };
  const sourceKindOf = pick("선언 쪽이", (i) => i.kind);
  const sourceOriginEnv = (s: SourceConfig): string | null => sourceKindOf(s.kind).originEnvOf(s);
  const kinds: Record<string, SourceKind> = Object.fromEntries(Object.entries(installed.kinds).map(([k, i]) => [k, i.kind]));
  return {
    SOURCE_KINDS: installed.default === undefined ? { kinds } : { default: installed.default, kinds },
    kindName,
    sourceKindOf,
    sourceWireOf: pick("원천 길이", (i) => i.wire),
    keyProbeOf: pick("키 묻는 길이", (i) => i.probe),
    sourceOriginEnv,
    sourceOriginOf: (s, env) => {
      const e = sourceOriginEnv(s);
      return (e && env[e]) || s.origin;
    },
    proposalBoxOf: (kind, home) => {
      const box = sourceKindOf(kind).box;
      if (!home.proposals?.trim()) throw new Error(`${PRODUCT} 집에 제안함 자리(home.proposals)가 없어요: 제안함을 짐작하지 않아요(\`${DNA_CLI} home new\`가 세운 집의 home 칸을 조직 값에 옮겨요)`);
      return box(home);
    },
    keyNameOf: (kind, project) => sourceKindOf(kind).key?.name(project) ?? null,
    setupKeyEnvOfKind: (kind) => sourceKindOf(kind).key?.setupEnv ?? null,
    withFormerSetupKey: (kind, env) => {
      const k = sourceKindOf(kind).key;
      return k?.setupEnv && k.formerSetupEnv && !env[k.setupEnv] && env[k.formerSetupEnv] ? { ...env, [k.setupEnv]: env[k.formerSetupEnv] } : env;
    },
    workToolOfKind: (kind) => sourceKindOf(kind).workTool ?? null,
  };
}
