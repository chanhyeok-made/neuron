/**
 * 배움(쓰임새, dna learn): 선반 메모리 행 하나가 배움 하나다. add는 무엇·열 때·태그·근거를 받아 분류 표로 태그를 판정하고 덧붙이며(고치지 않는다),
 * find는 태그(위 낱말이면 아래 낱말까지)로 배움을 찾고, missed는 놓친 배움 행 끝에 놓침 한 줄을 덧붙이고, drop은 틀린 배움을 안 씀(대체됨)으로 걷고, word add는 표에 낱말을 더한다(표 주인).
 * 태그 판정·펼침은 domain/vocab 한 곳이라 쓰기와 싣기·찾기가 같은 판정을 쓴다.
 * 설계 문서 694c2a01 1·2·5절
 * @intent principle:code.same-check@1 principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { liveMemory, memoryAddedAt, MEMORY_CHECKS, MEMORY_FIELDS, MEMORY_STATES, REMEMBER_MAX, type MemoryRow } from "../../contracts/memory";
import { DROP_HEAD, MISSED_HEAD, MISSED_WHY, VOCAB_AXES, VOCAB_FIELDS } from "../../contracts/vocab";
import { NEURON_CLI } from "../../contracts/cli-name";
import type { FoundPart, Result, SourceStore } from "../../contracts/source";
import { conditionsOf } from "../../intent/format";
import { refLine } from "../domain/shelf";
import { expandedTags, tagsChecked, unknownTagsSay, vocabOf, type Vocab } from "../domain/vocab";
import type { ProjectRecord, ProjectStore } from "../../contracts/project";
import { shelfAsked } from "./shelves";

/** 배움을 둘 선반: --shelf로 주면 그것, 안 주면 목록의 선반이 하나일 때만 그것(여럿이면 짐작하지 않는다) */
export function learnShelf(all: readonly ProjectRecord[], ask: string | undefined): Result<{ shelf: ProjectRecord }> {
  if (ask) return shelfAsked(all, ask);
  const shelves = all.filter((p) => p.kind === "shelf");
  if (shelves.length === 1) return { ok: true, shelf: shelves[0]! };
  return { ok: false, error: shelves.length ? `선반이 ${shelves.length}개예요(${shelves.map((s) => s.name).join(", ")}): --shelf <선반>으로 골라요` : `선반이 없어요: \`${NEURON_CLI} shelf new <이름>\`로 세워요` };
}

/** 선반에서 배움이 쓰는 부분: 메모리 하나(꼭), 분류 표 하나(없을 수 있다: 옛 선반) */
export function learnParts(parts: readonly FoundPart[], shelf: string): Result<{ memory: string; vocab?: string }> {
  const memory = parts.filter((p) => p.part === "memory"), vocab = parts.filter((p) => p.part === "vocab");
  if (memory.length !== 1) return { ok: false, error: `선반 ${shelf}에 메모리 부분이 ${memory.length}개예요(하나여야 해요)` };
  if (vocab.length > 1) return { ok: false, error: `선반 ${shelf}에 분류 표가 ${vocab.length}개예요(하나여야 해요)` };
  return { ok: true, memory: memory[0]!.ref, ...(vocab[0] ? { vocab: vocab[0].ref } : {}) };
}

/** 분류 표 읽기: 문제가 있으면 싣기처럼 알리기만 하지 않고 멈춘다(틀린 표로 쓰면 틀린 태그가 쌓인다) */
export async function vocabAt(store: SourceStore, ref: string | undefined, shelf: string): Promise<Result<{ vocab: Vocab }>> {
  if (!ref) return { ok: false, error: `선반 ${shelf}에 분류 표가 없어요: 표 주인이 \`${NEURON_CLI} learn word add "${shelf}" <낱말> --axis <영역|관심>\`로 첫 낱말을 넣으면 생겨요` };
  const rows = await store.rows(ref);
  if (!rows.ok) return { ok: false, error: `선반 ${shelf}의 분류 표를 읽지 못했어요: ${rows.error}` };
  const v = vocabOf(rows.rows);
  if (v.problems.length) return { ok: false, error: `선반 ${shelf}의 분류 표가 틀려 있어요(${v.problems.join("; ")}): 표 주인에게 고쳐 달라고 해요` };
  return { ok: true, vocab: v.vocab };
}

/** 배움 선반 하나를 연다(선반 고르기 → 부분 → 메모리·분류 표 자리): learn과 규칙 적용 조건 판정이 같은 길로 연다 */
export async function openLearnShelf(p: { projects: Pick<ProjectStore, "all">; sourceAt(home: string): SourceStore | null | undefined }, asked?: string): Promise<Result<{ shelf: { id: string; name: string; home: string }; at: SourceStore; refs: { memory: string; vocab?: string } }>> {
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all();
  if (!all.ok) return all;
  const sh = learnShelf(all.projects, asked);
  if (!sh.ok) return sh;
  const at = p.sourceAt(sh.shelf.home);
  const parts = at ? await at.parts() : { ok: false as const, error: "원천 키가 없어요" };
  if (!at || !parts.ok) return { ok: false, error: `선반 ${sh.shelf.name}을 읽지 못했어요: ${parts.ok ? "원천이 없어요" : parts.error}` };
  const refs = learnParts(parts.parts, sh.shelf.name);
  return refs.ok ? { ok: true, shelf: sh.shelf, at, refs: { memory: refs.memory, ...(refs.vocab ? { vocab: refs.vocab } : {}) } } : refs;
}

/** 태그가 표에 없을 때 갈 길: 있는 낱말로 바꾸거나 새 낱말을 제안한다(배움·메모리·적용 조건이 같은 글) */
export const WORD_WAY = `표의 낱말로 바꾸거나(\`${NEURON_CLI} learn words\`), 이 낱말을 쓸 것이 둘 이상이면 \`${NEURON_CLI} propose "분류 표 낱말 <낱말>: <뜻 한 줄>" --link <근거> --notes "<축, 위 낱말, 쓸 배움·규칙>"\`로 제안해요`;

export type LearnInput = { what: string; opens?: string; tags?: string; basis?: string; guess?: boolean };

/**
 * 배움 한 줄 더하기(learn add): 열 때·태그·근거는 꼭. 태그는 분류 표의 낱말만이고(같은 말은 이름으로 바로잡는다), 없으면 가까운 낱말과 새 낱말 제안 길을 알려 멈춘다.
 * 덧붙이기만 한다(고치기·대체는 쓴 번호와 표 주인 몫). 처음 쓰는 칸(적용 조건·열 때)은 더한다
 */
export async function learnAdd(store: SourceStore, at: { memory: string; vocab?: string }, shelf: string, x: LearnInput, today: string): Promise<Result<{ id: string; tags: string[] }>> {
  const what = x.what.trim(), opens = x.opens?.trim() ?? "", basis = x.basis?.trim() ?? "";
  const tags = x.tags ? conditionsOf(x.tags) : [];
  const missing = [!what && "무엇(한 줄)", !opens && "--open \"<열 때: 증상과 짓는 일>\"", !tags.length && "--tags <낱말,…>", !basis && "--basis <PR·문서·대화 주소>"].filter(Boolean);
  if (missing.length) return { ok: false, error: `배움에 ${missing.join(", ")}이 없어요` };
  if (what.length > REMEMBER_MAX) return { ok: false, error: `무엇은 ${REMEMBER_MAX}자까지예요(${what.length}자)` };
  if (opens.length > REMEMBER_MAX) return { ok: false, error: `열 때는 ${REMEMBER_MAX}자까지예요(${opens.length}자)` };
  const v = await vocabAt(store, at.vocab, shelf);
  if (!v.ok) return v;
  const t = tagsChecked(v.vocab, tags);
  if (!t.ok) return { ok: false, error: `${unknownTagsSay(t.unknown)}. ${WORD_WAY}` };
  // 빠진 칸만 더한다: 덧붙이기만 하는 키(표 주인이 아닌 에이전트)는 칸을 더하지 못하니, 칸이 있으면 부르지 않는다
  const seen = await store.fields(at.memory);
  if (!seen.ok) return { ok: false, error: `선반 메모리의 칸을 읽지 못했어요(더하지 않았어요): ${seen.error}` };
  const lack = [MEMORY_FIELDS.when, MEMORY_FIELDS.opens].filter((n) => !seen.fields.some((f) => f.name === n));
  if (lack.length) {
    const f = await store.addFields(at.memory, lack.map((name) => ({ name, type: "text" as const })));
    if (!f.ok) return { ok: false, error: `선반 메모리에 "${lack.join(", ")}" 칸을 두지 못했어요(더하지 않았어요, 선반 주인에게 칸을 부탁해요): ${f.error}` };
  }
  const r = await store.add(at.memory, {
    title: what,
    values: {
      [MEMORY_FIELDS.date]: today, [MEMORY_FIELDS.state]: MEMORY_STATES.live, [MEMORY_FIELDS.when]: t.tags.join(", "), [MEMORY_FIELDS.opens]: opens,
      [MEMORY_FIELDS.basis]: basis, [MEMORY_FIELDS.check]: x.guess ? MEMORY_CHECKS.guess : MEMORY_CHECKS.checked, ...(x.guess ? {} : { [MEMORY_FIELDS.checkedOn]: today }),
    },
  });
  return r.ok ? { ok: true, id: r.id, tags: t.tags } : r;
}

/** 배움 찾기(learn find, 순수): 쓰는 중인 행 가운데 태그(같은 말·위 낱말 펼침)가 맞는 것, 최근 것부터 ref 줄로. 표에 없는 태그는 짐작하지 않고 실패한다 */
export function learnFind(rows: readonly MemoryRow[], vocab: Vocab, ask: string, read: string): Result<{ text: string; count: number }> {
  const want = tagsChecked(vocab, conditionsOf(ask));
  if (!want.ok) return { ok: false, error: `${unknownTagsSay(want.unknown)}. 있는 낱말은 \`${NEURON_CLI} learn words\`로 봐요` };
  const hit = liveMemory(rows).filter((r) => {
    const w = r.values[MEMORY_FIELDS.when];
    const tags = expandedTags(vocab, typeof w === "string" ? conditionsOf(w) : []);
    return want.tags.every((t) => tags.includes(t));
  }).sort((a, b) => memoryAddedAt(b).localeCompare(memoryAddedAt(a)));
  return { ok: true, count: hit.length, text: hit.length ? hit.map((r) => refLine(r, read)).join("\n") : `${want.tags.join(", ")}에 맞는 배움이 없어요` };
}

/** 놓침 까닭: 계약의 이름 그대로 받는다(띄어쓰기는 보지 않는다) */
export function missedWhy(ask: string | undefined): Result<{ why: string }> {
  const k = (s: string) => s.replace(/\s+/g, "");
  const hit = Object.values(MISSED_WHY).find((w) => ask && k(w) === k(ask));
  return hit ? { ok: true, why: hit } : { ok: false, error: `--why는 ${Object.values(MISSED_WHY).join(" · ")} 가운데 하나예요` };
}

/**
 * 놓침 한 줄(learn missed): 배움 행 본문 끝에 `- 놓침 <날> <까닭>: <글>`을 덧붙인다(덧붙이기만 하는 키로도 적힌다, 행 칸은 고치지 않는다).
 * 행 id 앞자리가 둘 이상에 맞거나 없으면 짐작하지 않는다
 */
export async function learnMissed(p: { rows: readonly MemoryRow[]; append(row: string, text: string): Promise<Result<object>> }, prefix: string, why: string | undefined, note: string | undefined, today: string): Promise<Result<{ id: string; line: string }>> {
  const w = missedWhy(why);
  if (!w.ok) return w;
  const hit = p.rows.filter((r) => r.id.startsWith(prefix));
  if (hit.length !== 1) return { ok: false, error: hit.length ? `${prefix}로 시작하는 배움이 ${hit.length}개예요: 더 길게 줘요` : `선반 메모리에 ${prefix}로 시작하는 배움이 없어요(적지 않은 배움이면 먼저 learn add로 적고 그 id로 불러요)` };
  const line = `- ${MISSED_HEAD} ${today} ${w.why}${note?.trim() ? `: ${note.trim()}` : ""}`;
  const r = await p.append(hit[0]!.id, line);
  return r.ok ? { ok: true, id: hit[0]!.id, line } : { ok: false, error: `배움 ${hit[0]!.id}에 놓침을 덧붙이지 못했어요: ${r.error}` };
}

/**
 * 표에 낱말 하나(learn word add, 표 주인): 이름·같은 말이 표에 이미 있으면 멈추고, 위 낱말은 표에 있어야 하며 위의 위는 두지 않는다.
 * 표가 없는 옛 선반이면 make로 표 부분을 먼저 만든다
 */
export async function wordAdd(store: SourceStore, at: { vocab?: string }, make: () => Promise<Result<{ ref: string }>>, w: { name: string; axis?: string; parent?: string; means?: string; same?: string }): Promise<Result<{ id: string; made: boolean }>> {
  const name = w.name.trim();
  if (!name) return { ok: false, error: "낱말 이름을 줘요" };
  const axes = Object.values(VOCAB_AXES) as string[];
  if (!w.axis || !axes.includes(w.axis)) return { ok: false, error: `--axis는 ${axes.join(" · ")} 가운데 하나예요` };
  let ref = at.vocab, made = false;
  if (!ref) {
    const m = await make();
    if (!m.ok) return { ok: false, error: `분류 표를 만들지 못했어요: ${m.error}` };
    ref = m.ref;
    made = true;
  }
  const rows = await store.rows(ref);
  if (!rows.ok) return { ok: false, error: `분류 표를 읽지 못했어요: ${rows.error}` };
  const v = vocabOf(rows.rows).vocab;
  const same = w.same ? conditionsOf(w.same) : [];
  for (const k of [name, ...same]) {
    const had = v.byKey.get(k.trim().toLowerCase());
    if (had) return { ok: false, error: `"${k}"는 표에 이미 낱말 ${had.name}(으)로 있어요` };
  }
  const up = w.parent ? v.byKey.get(w.parent.trim().toLowerCase()) : undefined;
  if (w.parent && !up) return { ok: false, error: `위 낱말 "${w.parent}"가 표에 없어요: 먼저 더해요` };
  if (up?.parent) return { ok: false, error: `위 낱말 ${up.name}에도 위(${up.parent})가 있어요: 위는 한 층만 둬요(${up.parent}를 위로 줘요)` };
  if (up && up.axis !== w.axis) return { ok: false, error: `위 낱말 ${up.name}의 축은 ${up.axis ?? "없음"}이에요: 같은 축만 위로 둬요` };
  const r = await store.add(ref, { title: name, values: { [VOCAB_FIELDS.axis]: w.axis, ...(w.means?.trim() ? { [VOCAB_FIELDS.means]: w.means.trim() } : {}), ...(same.length ? { [VOCAB_FIELDS.same]: same.join(", ") } : {}), ...(up ? { [VOCAB_FIELDS.parent]: [up.id] } : {}) } });
  return r.ok ? { ok: true, id: r.id, made } : r;
}

/**
 * 배움 걷기(learn drop): 틀렸거나 잘못 넣은 배움 행을 지우지 않고 상태를 대체됨으로 두고(싣기·찾기·보기에서 빠진다), 본문 끝에 `- 걷음 <날> <까닭>` 한 줄을 남긴다(principle:data.no-loss).
 * 고친 배움이 있으면 by(행 id 앞자리)로 가리킨다. 앞자리가 둘 이상에 맞거나 없으면 짐작하지 않고, 이미 걷은 행은 다시 걷지 않는다.
 * 상태 고치기는 쓰기 키가 있어야 한다: 덧붙이기만 하는 키면 막히고, 누구에게 부탁할지(owner)를 알린다
 */
export async function learnDrop(
  p: { rows: readonly MemoryRow[]; set(row: string, values: Record<string, unknown>): Promise<Result<object>>; append(row: string, text: string): Promise<Result<object>> },
  prefix: string, x: { why?: string; by?: string; owner: string }, today: string,
): Promise<Result<{ id: string; line: string }>> {
  const why = x.why?.trim();
  if (!why) return { ok: false, error: "--why <까닭>을 줘요(왜 걷는지가 행에 남아요)" };
  const one = (pre: string, what: string): Result<{ row: MemoryRow }> => {
    const hit = p.rows.filter((r) => r.id.startsWith(pre));
    return hit.length === 1 ? { ok: true, row: hit[0]! } : { ok: false, error: hit.length ? `${pre}로 시작하는 ${what}이 ${hit.length}개예요: 더 길게 줘요` : `선반 메모리에 ${pre}로 시작하는 ${what}이 없어요` };
  };
  const h = one(prefix, "배움");
  if (!h.ok) return h;
  const row = h.row;
  if (row.values[MEMORY_FIELDS.state] === MEMORY_STATES.replaced) return { ok: false, error: `배움 ${row.id.slice(0, 8)}은 이미 걷었어요(대체됨)` };
  let by = "";
  if (x.by) {
    const b = one(x.by, "고친 배움");
    if (!b.ok) return b;
    if (b.row.id === row.id) return { ok: false, error: "--by에 걷는 배움 자신을 줬어요" };
    if (b.row.values[MEMORY_FIELDS.state] === MEMORY_STATES.replaced) return { ok: false, error: `--by의 배움 ${b.row.id.slice(0, 8)}도 걷은 것이에요` };
    by = ` (고친 배움 ${b.row.id.slice(0, 8)})`;
  }
  const line = `- ${DROP_HEAD} ${today} ${why}${by}`;
  const s = await p.set(row.id, { [MEMORY_FIELDS.state]: MEMORY_STATES.replaced });
  if (!s.ok) return { ok: false, error: `배움 ${row.id.slice(0, 8)}을 걷지 못했어요(이 키로는 선반 행을 고치지 못해요: ${s.error}). 선반 주인 ${x.owner}에게 행 id와 까닭으로 부탁해요` };
  const a = await p.append(row.id, line);
  if (!a.ok) return { ok: false, error: `배움 ${row.id.slice(0, 8)}은 걷었는데 까닭 줄을 덧붙이지 못했어요: ${a.error}` };
  return { ok: true, id: row.id, line };
}
