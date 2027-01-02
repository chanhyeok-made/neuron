/**
 * 프로젝트 자기 메모리에 태그 달기와 조직 선반으로 올리기(쓰임새, neuron learn tag·learn up). 태그는 배움과 같은 분류 표로 판정한다.
 * 올리기: 메모리의 사실 하나를 선반 배움으로 더하고, 원래 행은 쓰는 중으로 둔 채 제목을 그 배움을 가리키는 줄로 바꾼다. 같은 사실이 두 벌이 되지 않고, 원문은 행 본문에 남는다.
 * 선반에 같거나 닮은 배움이 이미 있으면 더하지 않고 그 id를 알린다(--by로 잇는다)
 * @intent principle:meta.one-source@3 principle:data.no-loss@2 principle:code.same-check@1 principle:data.fail-loudly@1
 */
import { liveMemory, MEMORY_CHECKS, MEMORY_FIELDS, MEMORY_KINDS, REMEMBER_MAX, sameFact, similarFact, type MemoryRow } from "../../contracts/memory";
import { NEURON_CLI } from "../../contracts/cli-name";
import type { Result, Source, SourceStore } from "../../contracts/source";
import { conditionsOf } from "../../intent/format";
import { tagsChecked, unknownTagsSay, WORD_WAY } from "../domain/vocab";
import { learnAdd, vocabAt } from "./learn";
import { SESSION_FILE } from "../modules/session";

/** 이 프로젝트 메모리의 행 하나를 펼치는 명령(뒤에 행 id) */
export const MEMORY_SHOW = `node ${SESSION_FILE} show`;

const text = (r: MemoryRow, k: string) => { const v = r.values[k]; return typeof v === "string" ? v.trim() : ""; };

/** 쓰는 중인 행 하나를 id 앞자리로 고른다. 없거나 여럿이면 짐작하지 않는다 */
function liveRow(rows: readonly MemoryRow[], prefix: string, where: string): Result<{ row: MemoryRow }> {
  const hit = prefix ? liveMemory(rows).filter((r) => r.id.startsWith(prefix)) : [];
  return hit.length === 1 ? { ok: true, row: hit[0]! } : { ok: false, error: hit.length ? `${prefix}로 시작하는 행이 ${where}에 ${hit.length}개예요: 더 길게 줘요` : `${where}에 ${prefix}로 시작하는 쓰는 중인 행이 없어요` };
}

/** 올린 행의 제목: 선반 배움을 여는 줄(선반 절의 ref 줄과 같은 꼴). 열 때가 길면 제목 상한에 맞게 자른다(온 글은 선반에 있다) */
const POINT = (shelf: string, id: string) => ` → \`${NEURON_CLI} shelf show "${shelf}" ${id.slice(0, 8)}\``;
export function pointerTitle(shelf: string, id: string, opens: string): string {
  const tail = POINT(shelf, id), room = REMEMBER_MAX - tail.length - "열 때: ".length;
  return `열 때: ${opens.length > room ? `${opens.slice(0, room - 1)}…` : opens}${tail}`;
}
/** 이미 올린 행인가: 선반의 이름과 상관없이 가리킴 꼴로 본다 */
export const isPointer = (title: string): boolean => title.includes(` → \`${NEURON_CLI} shelf show `);

/** 메모리 행 하나에 태그 달기(learn tag): 준 태그로 칸을 통째로 바꾼다. 칸이 없으면 더한다 */
export async function tagMemory(p: { own: SourceStore; memory: string; shelf: SourceStore; vocab?: string; shelfName: string }, prefix: string, tagsText: string): Promise<Result<{ id: string; tags: string[]; title: string }>> {
  const want = conditionsOf(tagsText);
  if (!want.length) return { ok: false, error: "태그를 줘요(쉼표로 여럿)" };
  const v = await vocabAt(p.shelf, p.vocab, p.shelfName);
  if (!v.ok) return v;
  const t = tagsChecked(v.vocab, want);
  if (!t.ok) return { ok: false, error: `${unknownTagsSay(t.unknown)}. ${WORD_WAY}`, slip: "unknown-tag" };
  const rows = await p.own.rows(p.memory);
  if (!rows.ok) return { ok: false, error: `메모리를 읽지 못했어요: ${rows.error}` };
  const r = liveRow(rows.rows, prefix, "이 프로젝트 메모리");
  if (!r.ok) return r;
  const seen = await p.own.fields(p.memory);
  if (!seen.ok) return { ok: false, error: `메모리의 칸을 읽지 못했어요: ${seen.error}` };
  if (!seen.fields.some((f) => f.name === MEMORY_FIELDS.when)) {
    const f = await p.own.addFields(p.memory, [{ name: MEMORY_FIELDS.when, type: "text" }]);
    if (!f.ok) return { ok: false, error: `메모리에 "${MEMORY_FIELDS.when}" 칸을 두지 못했어요: ${f.error}` };
  }
  const s = await p.own.set(r.row.id, { [MEMORY_FIELDS.when]: t.tags.join(", ") });
  return s.ok ? { ok: true, id: r.row.id, tags: t.tags, title: r.row.title } : { ok: false, error: `태그를 달지 못했어요: ${s.error}` };
}

export type RaiseInput = { opens?: string; tags?: string; basis?: string; by?: string };

/** 메모리 행 하나를 선반 배움으로 올리기(learn up). 태그·근거를 안 주면 행의 것을 쓰고, 확인하지 않은 행은 짐작으로 올린다 */
export async function raiseMemory(
  p: { own: SourceStore; memory: string; text: Pick<Source, "read" | "setText">; shelf: SourceStore; at: { memory: string; vocab?: string }; shelfName: string },
  prefix: string, x: RaiseInput, today: string,
): Promise<Result<{ id: string; learn: string; added: boolean; title: string }>> {
  const mine = await p.own.rows(p.memory);
  if (!mine.ok) return { ok: false, error: `메모리를 읽지 못했어요: ${mine.error}` };
  const m = liveRow(mine.rows, prefix, "이 프로젝트 메모리");
  if (!m.ok) return m;
  const row = m.row;
  if (row.values[MEMORY_FIELDS.kind] === MEMORY_KINDS.bundle) return { ok: false, error: `행 ${row.id.slice(0, 8)}은 묶음이에요: 안의 사실을 하나씩 올려요` };
  // 가리키던 배움을 고쳐 다시 냈으면(learn drop --by) --by로 새 배움에 다시 잇는다. 원문은 처음 올릴 때 남겼다
  const pointed = isPointer(row.title);
  if (pointed && !x.by) return { ok: false, error: `행 ${row.id.slice(0, 8)}은 이미 올렸어요: ${row.title}. 배움을 고쳐 다시 냈으면 --by <새 배움 id>로 다시 이어요` };
  const there = await p.shelf.rows(p.at.memory);
  if (!there.ok) return { ok: false, error: `선반 ${p.shelfName}의 메모리를 읽지 못했어요: ${there.error}` };
  let learn: string, opens = x.opens?.trim() ?? "";
  if (x.by) {
    const b = liveRow(there.rows, x.by, `선반 ${p.shelfName}`);
    if (!b.ok) return b;
    learn = b.row.id;
    opens ||= text(b.row, MEMORY_FIELDS.opens) || b.row.title;
  } else {
    const near = liveMemory(there.rows).find((r) => sameFact(r.title, row.title) || similarFact(r.title, row.title));
    if (near) return { ok: false, error: `선반 ${p.shelfName}에 같거나 닮은 배움이 있어요: ${near.id.slice(0, 8)} ${near.title}. 같은 사실이면 --by ${near.id.slice(0, 8)}로 이어요` };
    const a = await learnAdd(p.shelf, p.at, p.shelfName, { what: row.title, opens, tags: x.tags ?? text(row, MEMORY_FIELDS.when), basis: x.basis ?? text(row, MEMORY_FIELDS.basis), guess: row.values[MEMORY_FIELDS.check] !== MEMORY_CHECKS.checked }, today);
    if (!a.ok) return a;
    learn = a.id;
  }
  // 여기부터 실패하면 선반엔 이미 있다: 다시 부를 명령을 --by로 알려 두 번 더하지 않게 한다
  const again = `선반 배움은 \`${learn.slice(0, 8)}\`로 있어요. 원래 행만 다시 바꿔요: \`${NEURON_CLI} learn up ${row.id.slice(0, 8)} --by ${learn.slice(0, 8)}\``;
  const d = await p.text.read(row.id, { fresh: true });
  if (!d.ok) return { ok: false, error: `원래 행을 읽지 못했어요: ${d.error}. ${again}` };
  const title = pointerTitle(p.shelfName, learn, opens);
  const body = [d.body.trim(), pointed ? "" : `원문: ${row.title}`, `- 올림 ${today} 선반 ${p.shelfName} 배움 ${learn}`].filter(Boolean).join("\n\n");
  const w = await p.text.setText(row.id, { title, body, revision: d.revision });
  if (!w.ok) return { ok: false, error: `원래 행을 가리킴으로 바꾸지 못했어요: ${w.error}. ${again}` };
  return { ok: true, id: row.id, learn, added: !x.by, title };
}
