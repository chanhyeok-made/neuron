/**
 * 지시 파일의 출처 표(순수): 파일의 어느 바이트가 어느 원천의 글인가. 제목 글귀를 다시 읽어 짐작하지 않고, 글을 만든 조각(Piece)과 실제 파일을 맞대 자리를 낸다.
 * 조각을 이은 글이 파일의 글과 다르면 표를 내지 않고(null), neuron이 만들지 않은 글은 표에서 뺀다(전화 대화 c057ef44a0e7754f15cf 차례 2·4)
 * @intent principle:data.fail-loudly@1 principle:meta.one-source@3
 */
import { blockSpan } from "./text";

/** 누가 정한 글인가: 모든 에이전트의 원칙 · 조직 · 프로젝트(사람이 쓴 지시 글도) · 켠 묶음과 받은 선반 · 도구와 일하는 법 */
export type OriginKind = "everyone" | "org" | "project" | "pack" | "guide";
/** id 앞말: doc:<원천 문서 id> · pack:<묶음 id> · shelf:<선반 id> · file:<복사한 파일> · neuron:<절 이름>. rev는 묶음의 버전에만 단다(문서의 판은 글의 판이 아니다) */
export type Origin = { id: string; kind: OriginKind; name: string; rev?: number };
/** 이어 쓴 글의 한 조각 */
export type Piece = { text: string; from: Origin };
export type InstructionPart = Origin & { /** 파일의 UTF-8 바이트 자리(end는 들어가지 않는 끝) */ start: number; end: number };
export type InstructionFile = { /** 자리 기준 상대 경로 */ file: string; sha256: string; parts: InstructionPart[] };
/** 실제 파일의 글에서 조각의 자리를 낸다. 만든 글과 다르면 null */
export type PartsOf = (text: string) => InstructionPart[] | null;

/** neuron이 쓴 절 */
export const guideOf = (name: string, title: string): Origin => ({ id: `neuron:${name}`, kind: "guide", name: title });
/** 파일 제목, 구간 표시 줄, 다른 파일을 부르는 줄 */
export const FRAME: Origin = guideOf("frame", "파일 틀");

const GAP = "\n\n";
export const joinPieces = (ps: readonly Piece[]): string => ps.map((p) => p.text).join(GAP);

const bytes = (s: string) => new TextEncoder().encode(s).length;
function spansOf(text: string, found: readonly (Piece & { at: number })[]): InstructionPart[] {
  let chars = 0, done = 0;
  const to = (at: number) => { done += bytes(text.slice(chars, at)); chars = at; return done; };
  return found.filter((p) => p.text).map((p) => ({ ...p.from, start: to(p.at), end: to(p.at + p.text.length) }));
}
function laid(pieces: readonly Piece[], from: number): (Piece & { at: number })[] {
  let at = from;
  return pieces.map((p) => { const x = { ...p, at }; at += p.text.length + GAP.length; return x; });
}

/** 파일 전체가 이 조각들인 것(세션 폴더에 둔 칸) */
export const wholeParts = (pieces: readonly Piece[]): PartsOf => (text) => (text.trimEnd() === joinPieces(pieces) ? spansOf(text, laid(pieces, 0)) : null);

/** neuron 구간 안이 이 조각들인 것. 구간 앞의 글은 아는 글(before) 가운데 하나와 같을 때만 출처를 적고, 그 밖의 글은 표에서 뺀다 */
export const blockParts = (block: string, pieces: readonly Piece[], before: readonly Piece[]): PartsOf => (text) => {
  const at = blockSpan(text, block);
  if (!at || text.slice(at.bodyFrom, at.bodyTo) !== joinPieces(pieces)) return null;
  const head = text.slice(0, at.from), lead = head.trim();
  const known = before.find((p) => p.text.trim() === lead);
  return spansOf(text, [
    ...(known && lead ? [{ text: lead, from: known.from, at: head.indexOf(lead) }] : []),
    { text: text.slice(at.from, at.bodyFrom).trimEnd(), from: FRAME, at: at.from },
    ...laid(pieces, at.bodyFrom),
    { text: text.slice(at.bodyTo, at.to).trimStart(), from: FRAME, at: at.bodyTo + 1 },
  ]);
};

export const instructionFile = (file: string, text: string, partsOf: PartsOf, sha256: (text: string) => string): InstructionFile | null => {
  const parts = partsOf(text);
  return parts && { file, sha256: sha256(text), parts };
};
