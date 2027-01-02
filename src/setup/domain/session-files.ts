/**
 * 하네스 어댑터들이 같이 쓰는 세션 파일 모양(순수): 지시 글은 저장소에 커밋하지 않고, 자리를 세울 때 원천에서 하네스가 읽는 로컬 파일로 만든다.
 * 커밋한 지시 파일(CLAUDE.md·AGENTS.md)에서는 neuron 구간을 걷어 내고, 사람이 쓴 것이 없으면 파일째 지운다.
 * 2026-11-07 저장소 둘이 붙은 프로젝트에서 두 저장소 지시 글이 모두 실렸다: 사본이 저장소마다 박혀 있으면 하네스가 다 읽는다.
 * 2026-11-12 저장소 둘 붙은 Claude 프로젝트 스레드에서도 같은 메타 규칙·원칙이 저장소마다 실렸다: 세션 폴더가 자리 위면 칸을 세션 폴더에 한 번 둔다(sharedSectionsOf).
 * @intent rule:neuron.source-copy@1 rule:neuron.one-channel@1 rule:neuron.session-project@1
 */
import type { FileEdit } from "./edit";
import { joinPieces, type Piece, wholeParts } from "./origins";
import { dropBlock, handWritten, withLines } from "./text";
import { PRODUCT } from "../../contracts/neuron-package";

/** 커밋한 지시 파일의 neuron 구간 이름(예전 판이 썼다) */
export const INSTRUCTIONS_BLOCK = "instructions";

/** 커밋한 지시 파일에서 neuron 구간을 걷어 낸다. 사람이 쓴 것이 남지 않으면 지운다 */
export function retireInstructions(path: string, by: string, now: string | null | undefined, head: string): FileEdit[] {
  if (now === null || now === undefined) return [];
  const rest = dropBlock(now, INSTRUCTIONS_BLOCK);
  if (rest === now) return [];
  return handWritten(rest, head)
    ? [{ path, by, what: `${PRODUCT} 구간 걷기(지시 글은 세울 때 원천에서)`, next: () => rest }]
    : [{ path, by, what: `${PRODUCT}만 쓴 지시 파일 지우기(지시 글은 세울 때 원천에서)`, remove: true, next: () => "" }];
}

/**
 * 세션 폴더가 자리 위에 있을 때(저장소 여럿을 붙인 세션) 지시 글의 칸을 두는 폴더 이름: 세션 폴더 바로 아래.
 * 하네스가 같은 경로의 파일은 한 세션에 한 번만 싣는 것(Claude Code의 @불러오기)을 써서, 자리들이 서로 몰라도 같은 칸은 한 번만 실리게 한다
 */
export const SHARED_DIR = ".dna-shared";

/** 글의 지문(순수, 스스로 완결): 32비트 섞기 둘을 이어 16자리 16진수. 같은 글은 늘 같은 지문이라 같은 칸은 자리가 달라도 같은 파일 이름이 된다 */
export function contentId(text: string): string {
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
    b ^= b >>> 15;
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

/** 칸 하나를 둘 파일(자리 기준 경로): 세션 폴더(above)/.dna-shared/<칸 id>.<글 지문>.md */
export const sharedFileOf = (above: string, id: string, text: string) => `${above.replace(/\/+$/, "")}/${SHARED_DIR}/${id.replace(/[^\w.-]+/g, "-")}.${contentId(text)}.md`;

/**
 * 지시 글을 칸마다 세션 폴더의 파일로 두고 부르는 줄로 바꾼다(순수). above가 없으면(세션 폴더가 곧 자리) null: 지금처럼 전문을 싣는다.
 * 칸 파일 이름은 글의 지문이라 같은 글이면 어느 자리가 써도 같은 파일이고, 다른 글이면 다른 파일이라 둘 다 실린다(프로젝트 규칙·메모리처럼 자리마다 다른 것).
 * 자리 하나만 만져도 그 자리의 칸이 모두 실린다: 빠지는 것은 이미 실린 같은 글뿐이다
 * @intent principle:meta.lean-context@2 rule:neuron.one-channel@1
 */
export function sharedSectionsOf(rendered: readonly { id: string; pieces: readonly Piece[] }[], above: string | undefined, by: string): { body: string; edits: FileEdit[] } | null {
  if (!above) return null;
  const files = rendered.map((s) => { const text = joinPieces(s.pieces); return { path: sharedFileOf(above, s.id, text), text: `${text.trim()}\n`, parts: wholeParts(s.pieces) }; });
  return {
    body: files.map((f) => `@${f.path}`).join("\n"),
    edits: files.map((f) => ({ path: f.path, by, what: "지시 글의 칸(세션 폴더에 한 번, 같은 글은 같은 파일)", at: "session" as const, serves: "context" as const, parts: f.parts, next: () => f.text })),
  };
}

/** 기기 디스패처가 자리 훅에 넘기는 세션 폴더(하네스가 세션을 연 폴더, domain/device-dispatch) */
export const SESSION_DIR_ENV = "NEURON_SESSION_DIR";

/** 자리에서 세션 폴더까지의 상대 경로(rel)가 위로만 가면 그 경로, 아니면(같은 폴더·아래·옆) 없다(순수) */
export const aboveOf = (rel: string | undefined): string | undefined => (rel && /^\.\.(\/\.\.)*$/.test(rel.replace(/\\/g, "/").replace(/\/+$/, "")) ? rel.replace(/\\/g, "/").replace(/\/+$/, "") : undefined);

/** 자리 밖(세션 폴더)에 두는 세션 파일인가: 다른 자리도 같은 파일을 부를 수 있어 한 자리가 걷지 않는다 */
export const outsidePlace = (path: string) => path.startsWith("../");

/** 세션 파일을 커밋하지 않게 .gitignore에 그 자리를 더한다 */
export const ignoreSessionFiles = (by: string, paths: readonly string[]): FileEdit => ({ path: ".gitignore", by, what: "세울 때 만드는 파일은 커밋하지 않기", drift: "warn", ignores: paths, next: (cur) => withLines(cur, paths) });
