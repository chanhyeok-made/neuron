import { PRODUCT } from "../../contracts/neuron-package";
/** 파일 안의 만든 구간과 JSON 고치기(순수): 손으로 쓴 부분은 그대로 두고 neuron이 만든 곳만 바꾼다 */

const START = (id: string) => `<!-- dna:${id}:start`;
const END = (id: string) => `<!-- dna:${id}:end -->`;

/** 글 안의 구간 id를 body로 바꾼다(없으면 끝에 더하고, 파일이 없으면 head 다음에 구간만) */
export function setBlock(current: string | null, id: string, body: string, head = ""): string {
  const part = `${START(id)} (${PRODUCT}이 만든다. 손으로 고치지 않는다: 선언·원천에서 고친다) -->\n${body.trim()}\n${END(id)}`;
  if (current === null) return `${head.trim() ? `${head.trim()}\n\n` : ""}${part}\n`;
  const i = current.indexOf(START(id));
  const j = current.indexOf(END(id));
  if (i < 0 || j < i) return `${current.trimEnd()}\n\n${part}\n`;
  return current.slice(0, i) + part + current.slice(j + END(id).length);
}

export type Json = { [k: string]: unknown };
/** JSON 파일을 읽어 고친다. 모양은 두 칸 들여쓰기, 끝에 줄바꿈 */
export function editJson(current: string | null, edit: (j: Json) => Json): string {
  const j = current?.trim() ? (JSON.parse(current) as Json) : {};
  return `${JSON.stringify(edit(j), null, 2)}\n`;
}

/** 글에서 구간 id를 뺀다(없으면 그대로). 남은 글은 앞뒤 빈 줄을 다듬는다 */
export function dropBlock(current: string, id: string): string {
  const i = current.indexOf(START(id));
  const j = current.indexOf(END(id));
  if (i < 0 || j < i) return current;
  const rest = `${current.slice(0, i).trimEnd()}\n\n${current.slice(j + END(id).length).trimStart()}`.trim();
  return rest ? `${rest}\n` : "";
}

/** 사람이 쓴 것이 남았나: 빈 글이나 제목 한 줄(# 이름)만 남으면 없다 */
export const handWritten = (text: string, head: string): boolean => !!text.trim() && text.trim() !== head.trim();

/** 줄 목록 파일(.gitignore)에 빠진 줄만 더한다(있는 줄·차례는 그대로) */
export function withLines(current: string | null, lines: readonly string[]): string {
  const had = (current ?? "").split("\n");
  const missing = lines.filter((l) => !had.some((h) => h.trim() === l));
  if (!missing.length) return current ?? "";
  const base = (current ?? "").trimEnd();
  return `${base ? `${base}\n` : ""}${missing.join("\n")}\n`;
}
