/**
 * 묶음의 글을 세션에 얼마나 싣나(순수): 항목 하나의 글, 묶음의 크기, 전문으로 싣는 묶음 고르기.
 * 세션이 싣는 쪽(src/setup/domain/pack-section.ts)과 화면에 읽는 양을 답하는 서버(server/src/packs.ts)가 같은 셈을 쓴다: 둘이 다르면 화면이 실리지 않은 글을 실렸다고 말한다
 * @intent principle:code.same-check@1 principle:meta.lean-context@2
 */

/** 한 세션에 전문으로 싣는 묶음 글의 상한(모든 묶음을 더해, 글자 수) */
export const PACKS_FULL_MAX = 8_000;

export type PackItem = { id: string; sort: "principle" | "guide" | "memory"; line: string; text: string };
/** 항목의 본문: 기억은 body.body, 의도는 body.text. 글이 아니면 본문이 없는 항목 */
export function packBodyText(sort: PackItem["sort"], body: Record<string, unknown>): string {
  const text = sort === "memory" ? body.body : body.text;
  return typeof text === "string" ? text.trim() : "";
}
/** 항목의 보이는 id: 의도는 온 id, 기억은 행 id 앞 8자 */
export const packItemTag = (i: PackItem): string => (i.sort === "memory" ? i.id.slice(0, 8) : i.id);
/** 항목 하나의 전문 */
export const packItemText = (i: PackItem): string => (i.text ? `#### ${i.line}\n\`${packItemTag(i)}\`\n\n${i.text}` : `- ${i.line} \`${packItemTag(i)}\``);
/** 항목들의 전문 크기(글자 수) */
export const packSize = (items: readonly PackItem[]): number => items.reduce((n, i) => n + packItemText(i).length + 2, 0);

/** 「늘 읽기」 묶음 가운데 전문으로 싣는 것: 작은 묶음부터 상한까지(크기가 같으면 받은 차례). 나머지는 통째로 제목만 */
export function fullPacks(always: readonly { id: string; size: number }[]): Set<string> {
  const full = new Set<string>();
  let used = 0;
  for (const p of [...always].sort((a, b) => a.size - b.size)) {
    used += p.size;
    if (used > PACKS_FULL_MAX) break;
    full.add(p.id);
  }
  return full;
}
