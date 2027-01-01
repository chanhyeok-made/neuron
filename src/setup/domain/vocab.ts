/**
 * 분류 표 읽기와 낱말 판정(순수): 표의 행에서 낱말(이름·축·위·뜻·같은 말)을 읽고, 배움에 단 태그를 표의 이름으로 바로잡고(같은 말 → 이름),
 * 위 낱말을 펼친다(렌더링을 단 배움은 성능 줄에도 맞는다). 표에 없는 태그는 짐작해 받지 않고 가장 가까운 낱말을 알려 실패한다.
 * 쓰기(learn add)의 판정과 싣기(선반 절)·찾기(learn find)의 펼침이 이 한 곳에서 나온다.
 * 설계 문서 694c2a01 2절
 * @intent principle:code.same-check@1 principle:data.fail-loudly@1 principle:data.fixed-ids@1
 */
import { VOCAB_AXES, VOCAB_FIELDS } from "../../contracts/vocab";
import { NEURON_CLI } from "../../contracts/cli-name";
import { conditionsOf } from "../../intent/format";

export type Word = { id: string; name: string; axis?: string; parent?: string; means?: string; same: readonly string[] };
export type Vocab = { words: readonly Word[]; /** 이름·같은 말(작은 글자) → 낱말 */ byKey: ReadonlyMap<string, Word> };
type Row = { id: string; title: string; values: Readonly<Record<string, unknown>> };

const key = (s: string) => s.trim().toLowerCase();
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** 관계 칸 값: 원천 행 답은 id 목록, 문서 읽기 답은 {id, …} 목록 */
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" ? (x as { id: string }).id : "")).filter(Boolean) : []);

/** 표의 행 → 낱말. problems: 겹친 이름·같은 말, 모르는 축, 없는 위, 위의 위(한 층만 둔다). 틀린 낱말도 이름으로는 남긴다(쓰기를 막지 않는다) */
export function vocabOf(rows: readonly Row[]): { vocab: Vocab; problems: string[] } {
  const problems: string[] = [];
  const axes = new Set<string>(Object.values(VOCAB_AXES));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const words: Word[] = [];
  const byKey = new Map<string, Word>();
  for (const r of rows) {
    const name = r.title.trim();
    if (!name) continue;
    const axis = text(r.values[VOCAB_FIELDS.axis]);
    if (axis && !axes.has(axis)) problems.push(`낱말 ${name}: 축 "${axis}"는 표의 축(${[...axes].join(", ")})이 아니에요`);
    const ups = ids(r.values[VOCAB_FIELDS.parent]);
    if (ups.length > 1) problems.push(`낱말 ${name}: 위 낱말이 ${ups.length}개예요(하나까지)`);
    const up = ups[0] ? byId.get(ups[0]) : undefined;
    if (ups[0] && !up) problems.push(`낱말 ${name}: 위 낱말(${ups[0]})이 표에 없어요`);
    if (up && ids(up.values[VOCAB_FIELDS.parent]).length) problems.push(`낱말 ${name}: 위 낱말 ${up.title.trim()}에도 위가 있어요(위는 한 층만 둬요)`);
    const means = text(r.values[VOCAB_FIELDS.means]);
    const same = conditionsOf(text(r.values[VOCAB_FIELDS.same]));
    const w: Word = { id: r.id, name, ...(axis ? { axis } : {}), ...(up ? { parent: up.title.trim() } : {}), ...(means ? { means } : {}), same };
    words.push(w);
    for (const k of [name, ...same].map(key)) {
      const had = byKey.get(k);
      if (had && had !== w) problems.push(`"${k}"가 낱말 ${had.name}과 ${name}에 겹쳐요: 한쪽에서 빼요`);
      else byKey.set(k, w);
    }
  }
  return { vocab: { words, byKey }, problems };
}

/** 두 글자열의 고침 거리(가장 가까운 낱말 알리기) */
function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length]!;
}
/** 표에서 가장 가까운 낱말(이름 또는 같은 말과 견준다). 한쪽이 다른 쪽을 품거나 다른 글자가 절반까지일 때만 가깝다고 하고, 아니면 없다(상관없는 낱말을 권하지 않는다) */
export function nearestWord(v: Vocab, tag: string): Word | undefined {
  const k = key(tag);
  let best: { w: Word; d: number } | undefined;
  for (const [s, w] of v.byKey) {
    const d = s.includes(k) || k.includes(s) ? 0.5 : distance(k, s);
    if (d * 2 > Math.max(k.length, s.length)) continue;
    if (!best || d < best.d) best = { w, d };
  }
  return best?.w;
}

/**
 * 적는 태그 판정(learn add): 모두 표에 있으면 표의 이름으로 바로잡아(같은 말 → 이름, 겹친 것은 하나로) 돌려준다.
 * 하나라도 없으면 짐작해 바꾸지 않고, 없는 태그마다 가까운 낱말이 있으면 붙여 실패한다
 */
export function tagsChecked(v: Vocab, tags: readonly string[]): { ok: true; tags: string[] } | { ok: false; unknown: { tag: string; near?: string }[] } {
  const unknown: { tag: string; near?: string }[] = [];
  const out: string[] = [];
  for (const t of tags) {
    const w = v.byKey.get(key(t));
    if (w) { if (!out.includes(w.name)) out.push(w.name); continue; }
    const near = nearestWord(v, t);
    unknown.push({ tag: t, ...(near ? { near: near.name } : {}) });
  }
  return unknown.length ? { ok: false, unknown } : { ok: true, tags: out };
}

/** 표에 없는 태그를 알리는 글(더하기·찾기·메모리 태그·적용 조건이 같은 글을 쓴다) */
export const unknownTagsSay = (unknown: readonly { tag: string; near?: string }[]): string => `분류 표에 없는 태그예요: ${unknown.map((u) => `"${u.tag}"${u.near ? `(가까운 낱말: ${u.near})` : ""}`).join(", ")}`;
/** 찾는 쪽에 붙이는 다음 걸음: 있는 낱말 보기 */
export const WORDS_SEE = `있는 낱말은 \`${NEURON_CLI} learn words\`로 봐요`;
/** 태그가 표에 없을 때 갈 길: 있는 낱말로 바꾸거나 새 낱말을 제안한다(배움·메모리·적용 조건이 같은 글) */
export const WORD_WAY = `표의 낱말로 바꾸거나(\`${NEURON_CLI} learn words\`), 이 낱말을 쓸 것이 둘 이상이면 \`${NEURON_CLI} propose "분류 표 낱말 <낱말>: <뜻 한 줄>" --link <근거> --notes "<축, 위 낱말, 쓸 배움·규칙>"\`로 제안해요`;

/**
 * 규칙의 적용 조건 글 판정(intent add|edit): 배움의 태그와 같은 표로 본다. 괄호 설명은 뗀 이름이 표에 있으면 되고(글은 그대로 둔다), 괄호가 없으면 같은 말을 표의 이름으로 바로잡는다.
 * declared는 이 프로젝트가 선언(intent.when·whenPaths)에 적은 조건 이름이다: 그 이름은 글자 그대로 맞춰 쓰이니 표에 없어도 받고 바꾸지 않는다
 */
export function conditionChecked(v: Vocab, text: string, declared: ReadonlySet<string> = new Set()): { ok: true; text: string } | { ok: false; unknown: { tag: string; near?: string }[] } {
  const names = conditionsOf(text);
  const fine = (t: string) => declared.has(t) || v.byKey.has(key(t));
  const bad = names.filter((t) => !fine(t) && !(/[)）]$/.test(t) && names.some((n) => n !== t && t.startsWith(n) && fine(n))));
  if (bad.length) { const t = tagsChecked(v, bad); return { ok: false, unknown: t.ok ? [] : t.unknown }; }
  if (/[(（]/.test(text)) return { ok: true, text: text.trim() };
  return { ok: true, text: [...new Set(names.map((n) => (declared.has(n) ? n : tagName(v, n))))].join(", ") };
}

/** 받는 줄의 태그 하나를 표의 이름으로(같은 말 → 이름). 표에 없으면 그대로(옛 줄을 끊지 않는다) */
export const tagName = (v: Vocab, tag: string): string => v.byKey.get(key(tag))?.name ?? tag;

/** 배움 행의 태그를 펼친다: 표의 이름으로 바로잡고 위 낱말을 더한다. 표에 없는 태그(표 전에 적은 행)는 그대로 둔다 */
export function expandedTags(v: Vocab, tags: readonly string[]): string[] {
  const out: string[] = [];
  const put = (t: string) => { if (!out.includes(t)) out.push(t); };
  for (const t of tags) {
    const w = v.byKey.get(key(t));
    if (!w) { put(t); continue; }
    put(w.name);
    if (w.parent) put(w.parent);
  }
  return out;
}

/** 분류 표 보기(learn words): 축마다 위 낱말 아래에 아래 낱말을 들여 쓴다 */
export function vocabText(v: Vocab): string {
  if (!v.words.length) return "분류 표가 비었어요";
  const line = (w: Word) => `${w.name}${w.same.length ? ` (같은 말 ${w.same.join(", ")})` : ""}${w.means ? `: ${w.means}` : ""}`;
  const out: string[] = [];
  for (const axis of [...Object.values(VOCAB_AXES), undefined]) {
    const at = v.words.filter((w) => w.axis === axis || (axis === undefined && !Object.values(VOCAB_AXES).includes(w.axis as never)));
    if (!at.length) continue;
    out.push(`${axis ?? "축 없음"}:`);
    for (const w of at.filter((x) => !x.parent || !at.some((y) => y.name === x.parent))) {
      out.push(`- ${line(w)}`);
      for (const c of at.filter((x) => x.parent === w.name)) out.push(`  - ${line(c)}`);
    }
  }
  return out.join("\n");
}
