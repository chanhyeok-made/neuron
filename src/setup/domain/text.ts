import { PRODUCT } from "../../contracts/neuron-package";
/** 파일 안의 만든 구간과 JSON 고치기(순수): 손으로 쓴 부분은 그대로 두고 neuron이 만든 곳만 바꾼다 */

/** 구간 표시의 앞 이름: 쓰는 것은 첫째 하나이고, 있는 구간은 둘 다 알아본다. 쓰는 이름을 neuron으로 바꾸는 것은 둘 다 읽는 판이 모든 자리에 깔린 뒤다: 옛 판이 새 표시를 만나면 제 구간을 사람 글로 보고 하나 더 쓴다 @intent principle:code.api-compat@1 */
const MARKS = ["dna", "neuron"] as const;
const START = (id: string, mark: string = MARKS[0]) => `<!-- ${mark}:${id}:start`;
const END = (id: string, mark: string = MARKS[0]) => `<!-- ${mark}:${id}:end -->`;
/** 구간 id의 자리(시작과 끝 다음): 시작과 끝의 이름이 같은 것만 구간이다. 없으면 null */
function blockAt(text: string, id: string): { from: number; to: number } | null {
  for (const m of MARKS) {
    const from = text.indexOf(START(id, m)), end = text.indexOf(END(id, m));
    if (from >= 0 && end >= from) return { from, to: end + END(id, m).length };
  }
  return null;
}

/** 구간 id와 그 안 글의 자리(표시 줄은 뺀 곳). 표시 줄이 제 줄에 있지 않으면 null */
export function blockSpan(text: string, id: string): { from: number; bodyFrom: number; bodyTo: number; to: number } | null {
  const at = blockAt(text, id);
  if (!at) return null;
  const bodyFrom = text.indexOf("\n", at.from) + 1, bodyTo = text.lastIndexOf("\n", at.to - 1);
  return bodyFrom > 0 && bodyTo >= bodyFrom && bodyTo < at.to ? { ...at, bodyFrom, bodyTo } : null;
}

/** 글 안의 구간 id를 body로 바꾼다(없으면 끝에 더하고, 파일이 없으면 head 다음에 구간만) */
export function setBlock(current: string | null, id: string, body: string, head = ""): string {
  const part = `${START(id)} (${PRODUCT}이 만든다. 손으로 고치지 않는다: 선언·원천에서 고친다) -->\n${body.trim()}\n${END(id)}`;
  if (current === null) return `${head.trim() ? `${head.trim()}\n\n` : ""}${part}\n`;
  const at = blockAt(current, id);
  return at ? current.slice(0, at.from) + part + current.slice(at.to) : `${current.trimEnd()}\n\n${part}\n`;
}

export type Json = { [k: string]: unknown };
/** JSON 파일을 읽어 고친다. 모양은 두 칸 들여쓰기, 끝에 줄바꿈 */
export function editJson(current: string | null, edit: (j: Json) => Json): string {
  const j = current?.trim() ? (JSON.parse(current) as Json) : {};
  return `${JSON.stringify(edit(j), null, 2)}\n`;
}

/** 글에서 구간 id를 뺀다(없으면 그대로). 남은 글은 앞뒤 빈 줄을 다듬는다 */
export function dropBlock(current: string, id: string): string {
  const at = blockAt(current, id);
  if (!at) return current;
  const rest = `${current.slice(0, at.from).trimEnd()}\n\n${current.slice(at.to).trimStart()}`.trim();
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
