/**
 * 지식 항목의 태그(순수): 태그는 항목에 이미 있는 「적용 조건」 칸이고(의도와 기억이 같은 이름·같은 뜻) 낱말·같은 말·위아래는 조직의 분류 표가 정본이다.
 * 태그로 찾기와 태그마다 세기가 같은 판정(hasTag)을 쓴다: 세어 보인 수와 골랐을 때 나오는 수가 어긋나지 않는다.
 * @intent principle:code.same-check@1 principle:code.pure-largest@1 principle:meta.one-source@1
 */
import { MEMORY_FIELDS } from "../../src/contracts/memory";
import { VOCAB_AXES } from "../../src/contracts/vocab";
import { conditionsOf } from "../../src/intent/format";
import type { Vocab } from "../../src/setup/domain/vocab";
import { dropped, type PackText, sortOf } from "./pack";
import type { WordRules } from "./store-entry";

export type TagAxis = keyof typeof VOCAB_AXES;
/** 태그 하나. count는 이 태그로 찾으면 나오는 수(아래 낱말을 단 것도 든다). 분류 표에 없는 태그는 axis가 null이다 */
export type TagLine = { name: string; axis: TagAxis | null; parent: string | null; means: string | null; count: number };
/** 조직의 분류 표와 그것을 읽는 판정(판정은 실행 때 가져온 것을 받는다) */
export type Words = { vocab: Vocab; rules: WordRules };
type Tagged = { kind: string; body: Record<string, unknown> };

/** 괄호 설명을 단 조건은 conditionsOf가 이름 둘(온 이름·괄호 앞 이름)로 준다: 한 조건은 태그 하나로 보인다(표에 있는 쪽, 둘 다 없으면 괄호 앞 이름) */
export function tagsOf({ vocab: v, rules: { tagName } }: Words, t: Tagged): string[] {
  const box = (sortOf(t.kind) === "memory" ? t.body.values : t.body.attrs) as Record<string, unknown> | undefined, text = box?.[MEMORY_FIELDS.when];
  if (typeof text !== "string") return [];
  const names = conditionsOf(text), out = new Set<string>(), done = new Set<string>();
  for (const n of names) {
    if (done.has(n)) continue;
    const short = /[)）]$/.test(n) ? names.find((m) => m !== n && n.startsWith(m) && /^\s*[(（]/.test(n.slice(m.length))) : undefined;
    if (short !== undefined) done.add(short);
    const known = v.byKey.has(n.toLowerCase());
    out.add(tagName(v, known || short === undefined ? n : short));
  }
  return [...out];
}

/** 이 태그들(찾는 이름의 같은 말도 된다)에 모두 맞나. 아래 낱말을 단 것은 위 낱말에도 맞는다 */
export function hasTags({ vocab: v, rules: { expandedTags, tagName } }: Words, tags: readonly string[], want: readonly string[]): boolean {
  const all = expandedTags(v, tags);
  return want.every((w) => all.includes(tagName(v, w)));
}

/** 바뀐 글이 저절로 담을 글이 됐나: 앞에는 이 태그 가운데 어느 것도 없다가(새 글, 안 쓰던 글도) 이제 하나라도 붙었다. 전부터 붙어 있던 글은 아니다 */
export function newlyTagged(words: Words, before: PackText | null, after: PackText, want: readonly string[]): boolean {
  const on = (t: PackText | null) => t !== null && sortOf(t.kind) !== null && !dropped(t) && want.some((w) => hasTags(words, tagsOf(words, t), [w]));
  return on(after) && !on(before);
}

const axisOf = (axis: string | undefined): TagAxis | null => (Object.keys(VOCAB_AXES) as TagAxis[]).find((k) => VOCAB_AXES[k] === axis) ?? null;
/** 태그마다 몇 개인가: 표의 낱말은 쓰이지 않아도 모두(표 차례), 표에 없는 태그는 뒤에 이름 차례로. none은 태그 없는 항목 수 */
export function tagLines({ vocab: v, rules: { expandedTags } }: Words, items: readonly (readonly string[])[]): { tags: TagLine[]; none: number } {
  const count = new Map<string, number>();
  for (const tags of items) for (const t of expandedTags(v, tags)) count.set(t, (count.get(t) ?? 0) + 1);
  const known = new Set(v.words.map((w) => w.name));
  return {
    tags: [
      ...v.words.map((w) => ({ name: w.name, axis: axisOf(w.axis), parent: w.parent ?? null, means: w.means ?? null, count: count.get(w.name) ?? 0 })),
      ...[...count].filter(([t]) => !known.has(t)).sort(([a], [b]) => a.localeCompare(b, "ko")).map(([name, n]) => ({ name, axis: null, parent: null, means: null, count: n })),
    ],
    none: items.filter((t) => t.length === 0).length,
  };
}
