/**
 * 원천 선언(순수): 선언의 intent.source는 원천 종류(kind) 하나와 그 종류의 설정이다. 틀이 아는 칸은 kind·origin·originEnv·keyEnv(SourceConfig)뿐이고,
 * 나머지 칸은 그 종류의 선언 쪽(SourceKind, 원천 어댑터)만 읽는다. 종류 표(SourceKinds)는 조립 지점이 넘긴다: 이 층은 어떤 종류의 이름·값도 모른다.
 * 표에 없는 종류는 짐작하지 않고 선언을 읽는 때에 멈춘다. 새 원천은 선언 쪽 하나와 어댑터를 더한다(rule:neuron.abstract-first, principle:code.one-engine).
 * 설계: 원천 저장소를 설정으로 고르기(문서 9611e4f1) 차례 1·7b-2. 사람 허락: 조정 전화 대화 46bb7a577d098631af8f 차례 1
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import type { FieldDef, SourceConfig, SourceKinds, SourceResolved } from "../../contracts/source";
export type { BoxHome, ProposalBox, SourceConfig, SourceKind, SourceKinds } from "../../contracts/source";

/** 선언을 푼 원천 설정(틀이 쓰는 모양): SourceConfig */
export type DocSourceConfig = SourceConfig;
/** 선언에 적는 원천: 종류(비우면 표의 default)와 그 종류가 읽는 칸(비운 칸은 그 종류의 기본값) */
export type SourceDecl = { kind?: string; origin?: string; originEnv?: string; keyEnv?: string; readonly [field: string]: unknown };

/** 부분 제안함의 칸: 제안 하나가 행 하나(제목, 본문은 제안 글, 끝내면 결과 한 줄을 본문 끝에) */
export const PROPOSAL_FIELDS = { repo: "저장소", link: "링크", state: "상태" } as const;
/** 부분 제안함의 상태 선택지: 연 것과 끝낸 것 */
export const PROPOSAL_STATES = { open: "열림", done: "끝남" } as const;
/**
 * "열린 제안"의 뜻(한 곳): 상태가 열림인 행. 원천에 묻는 조건(세션 시작 훅의 행 찾기)과 받은 행을 거르는 판단(isOpenProposal, 부분 제안함 어댑터)이 이것 하나에서 나온다:
 * 둘이 따로면(끝남이 아닌 것과 열림인 것) 상태가 셋이 될 때 훅과 neuron이 다른 제안을 열린 것으로 본다
 * @intent principle:code.same-check@1
 */
export const OPEN_PROPOSAL: Readonly<Record<string, string>> = { [PROPOSAL_FIELDS.state]: PROPOSAL_STATES.open };
export const isOpenProposal = (values: Readonly<Record<string, unknown>>): boolean => Object.entries(OPEN_PROPOSAL).every(([k, v]) => values[k] === v);
/** 부분 제안함의 스키마(dna home new가 이 칸으로 세운다) */
export const PROPOSAL_SCHEMA: readonly FieldDef[] = [
  { name: PROPOSAL_FIELDS.repo, type: "text", required: true },
  { name: PROPOSAL_FIELDS.link, type: "url", required: true },
  { name: PROPOSAL_FIELDS.state, type: "select", required: true, options: Object.values(PROPOSAL_STATES) },
];

/** 선언의 원천을 그 종류의 설정으로(순수): 모르는 종류·틀린 칸은 problems */
export function resolveSource(decl: unknown, kinds: SourceKinds): SourceResolved {
  const have = Object.keys(kinds.kinds).join(", ");
  if (!decl || typeof decl !== "object" || Array.isArray(decl)) return { ok: false, problems: [`intent.source는 객체예요(예: { kind: "${kinds.default ?? Object.keys(kinds.kinds)[0] ?? "<종류>"}" })`] };
  const d = decl as Record<string, unknown>;
  const kind = d.kind ?? kinds.default;
  if (kind === undefined) return { ok: false, problems: [`intent.source.kind가 비었는데 이 판에는 기본 원천 종류가 없어요: 종류를 적어요(있는 것: ${have})`] };
  if (typeof kind !== "string") return { ok: false, problems: ["intent.source.kind는 글이에요"] };
  const k = kinds.kinds[kind];
  if (!k) return { ok: false, problems: [`원천 종류 ${kind}를 읽는 어댑터가 이 판에 없어요(있는 것: ${have})`] };
  return k.resolve(d);
}

/** 들어오는 경계에서 한 번: 풀면 그 설정, 못 풀면 짐작하지 않고 멈춘다 */
export function sourceOf(decl: unknown, kinds: SourceKinds): SourceConfig {
  const r = resolveSource(decl, kinds);
  if (!r.ok) throw new Error(`원천 선언(intent.source)을 읽지 못했어요: ${r.problems.join("; ")}`);
  return r.source;
}
