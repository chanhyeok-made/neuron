/**
 * 파일 원천의 선언 쪽(순수, SourceKind): 한 기기의 폴더 하나를 원천으로 쓴다(바깥 계정·키 없이). 선언은 { kind: "file", origin: "<폴더 절대 경로>", originEnv? }.
 * 키가 없다(key 없음): 풀린 설정에 keyEnv가 없고, 원천 길의 keyNeeded가 false다. 여러 PC가 같은 원천을 쓰려면 문서 원천·SQL·Notion 종류를 쓴다(설계 9611e4f1 7차례)
 * 작업 기록 도구도 없다(workTool 없음): 에이전트가 이 폴더에 작업 문서를 쓰는 도구가 아직 없어, 작업 기록은 자리만 서고 한 일은 PR·커밋에 남긴다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import type { BoxHome, ProposalBox, SourceConfig, SourceKind } from "../../contracts/source";

/** 선언에 적는 파일 원천 */
export type FileSourceDecl = { kind: "file"; origin: string; originEnv?: string };

const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const FIELDS = ["kind", "origin", "originEnv"] as const;

function resolve(d: Readonly<Record<string, unknown>>): ReturnType<SourceKind["resolve"]> {
  const problems: string[] = [];
  for (const k of Object.keys(d)) if (!(FIELDS as readonly string[]).includes(k)) problems.push(`intent.source.${k}는 파일 원천이 받지 않는 칸이에요(받는 칸: origin·originEnv)`);
  if (!isText(d.origin)) problems.push("intent.source.origin은 원천 폴더의 절대 경로예요(파일 원천은 기본 자리가 없어요)");
  else if (!d.origin.startsWith("/")) problems.push(`intent.source.origin(${d.origin})은 절대 경로예요("/"로 시작)`);
  if (d.originEnv !== undefined && !isText(d.originEnv)) problems.push("intent.source.originEnv는 비지 않은 글이에요");
  if (problems.length) return { ok: false, problems };
  const origin = (d.origin as string).replace(/\/+$/, "") || "/";
  return { ok: true, source: { kind: "file", origin, ...(isText(d.originEnv) ? { originEnv: d.originEnv } : {}) } };
}

/** 데이터로 받은 선언: 파일 원천은 비밀을 들고 밖으로 가지 않는다(키가 없다). 다른 기기의 폴더를 가리키는 선언은 그 기기에서 쓰는 것이라 막지 않는다 */
const trustProblems = (): string[] => [];

/** 제안함은 늘 neuron 집의 부분이다(옛 캘린더 제안함이 없다) */
const box = (h: BoxHome): ProposalBox => ({ ref: h.proposals, keyRef: h.proposals, part: true });

export const FILE_KIND: SourceKind = {
  label: "파일",
  resolve,
  originEnvOf: (s: SourceConfig) => s.originEnv ?? null,
  trustProblems,
  box,
};
