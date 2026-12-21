/**
 * 자리의 원천을 neuron에 들인다(걸음 2 자리마다): 무엇을 어떤 모양으로 들이나는 선언에서 계산하고, 이 자리 원천 키로 읽어 neuron에 바뀐 것만 쓴다.
 * 다른 자리의 원천은 그 자리 키로만 읽힌다(rule:dna.key-no-fallback): 그래서 들이기는 자리마다 자기 안에서 돈다. 들인 뒤 render diff가 두 길을 견준다.
 * 하나라도 못 읽으면 반쯤 들이지 않고 그 목록으로 멈춘다(빈 값을 없는 행으로 들이지 않게)
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 rule:dna.key-no-fallback@1
 */
import type { DnaConfig } from "../domain/config";
import { HOOK_KIND, JUDGE_ITEMS } from "../domain/hook-items";
import { NOTICE_ITEMS } from "../domain/hook-notice";
import { JUDGES } from "../domain/judges";
import type { HeadRows, ItemOut, RowsDoc } from "../domain/neuron-rows";
import { canon, DOC_ITEM_KINDS, DOC_KIND, type DocHeadBody, MEMORY_BOOK_KIND } from "../domain/neuron-rows";
import { linksByFrom, memoryImports, type SyncPart, syncPlan } from "../domain/neuron-sync";
import { DNA_PROJECT_LIST } from "../../contracts/org";
import { SHELF_KIND } from "../../contracts/project";
import { PROJECT_LIST_FIELDS, type SourceStore } from "../domain/source-schema";
import { projectFromParts } from "../domain/project-pack";
import { bundledCovers, docsOf, editableOf, layerOfTopic, ORG_RULE_DOCS } from "../modules/intent";
import type { DocSource, NeuronStore } from "../ports";

/**
 * 선언 → 들일 문서와 모양. 의도 원천(메타·조직 규칙·전역 원칙·선언한 docs)은 의도, 그 가운데 맥락 층은 행,
 * 전역 문서(메타·조직 규칙·전역 원칙)는 주인 자리만 들인다(다른 자리는 그 원천을 못 읽을 수 있고 꾸러미 사본으로 돈다: 같은 조직의 neuron에 주인이 들인 것을 같이 읽는다).
 * 다만 꾸러미가 사본을 싣지 않는 전역 문서(covered가 false: start로 세운 조직의 메타·원칙)는 자리가 원천에서 읽어 그리니 그 자리가 들인다(2026-12-12 걸음 5e, 안 들이면 neuron 길에서 빠진다).
 * covered를 주지 않으면 모든 전역 문서를 꾸러미가 덮는다고 본다(순수 시험용, 들이는 문 renderSync는 꾸러미를 읽어 늘 준다),
 * .dna(home)는 아래 문서 머리가 행인 doc, 바뀐 기록은 change, 메모리는 memory, 제품 표는 product, 권한은 permission, 작업 기록·제보함은 행이다.
 * 받은 선반(목록 칸 "받는 선반")의 의도 문서와 메모리도 들인다: 그리기가 읽는 문서라서다(2026-12-09 선반을 받는 자리에서 빠져 diff가 멈췄다, 대화 3cec72ec98a0b3727e0f 차례 2).
 * 선반에는 따로 자리가 없어 받는 자리가 자기 키로 읽어 들인다(같은 글이면 같은 항목이라 여러 자리가 들여도 쓰기 0).
 * 그리기가 읽는 문서와 이 목록이 어긋나지 않는지는 render-sync.test가 모듈의 wants로 본다
 * 조직 규칙의 주인 자리(dna 집 주인)는 dna 집의 프로젝트 목록도 행으로 들인다: 받는 선반·묶음·repos가 그 목록을 원천 포트로 읽고 쓰는데,
 * 쓰기 정본이 neuron으로 넘어간 뒤(걸음 8) 목록이 neuron에 없어 "문서가 없어요"로 막혔다(2026-12-19 제보 6b5ecd35, 대화 ad7bab48ade1cf00161f)
 * 같은 문서가 두 모양으로 걸리면(선언 오류) 어느 쪽도 고르지 않고 멈춘다
 */
export function syncParts(c: DnaConfig, covered: (doc: string) => boolean = () => true): SyncPart[] {
  const out: SyncPart[] = [];
  const add = (doc: string | undefined, kind: HeadRows) => {
    if (!doc) return;
    const was = out.find((p) => p.doc === doc);
    if (was && was.kind !== kind) throw new Error(`문서 ${doc}가 ${was.kind}와 ${kind} 두 모양으로 선언돼 있어요`);
    if (!was) out.push({ doc, kind });
  };
  const i = c.intent;
  if (i) {
    const own = new Set(editableOf(i).map((d) => d.doc));
    for (const d of docsOf(i)) if (own.has(d.doc) || !covered(d.doc)) add(d.doc, layerOfTopic(i, d.topic) === "context" ? "row" : "intent");
    add(i.home, "doc");
    add(i.changelog, "change");
    if (ORG_RULE_DOCS.some((r) => own.has(r.doc))) add(DNA_PROJECT_LIST, "row");
    for (const s of i.shelves ?? []) {
      for (const d of s.docs) add(d.doc, d.layer === "context" ? "row" : "intent");
      add(s.memory, "memory");
      add(s.changelog, "change");
    }
  }
  add(c.session?.memory?.doc, "memory");
  add(c.products?.table, "product");
  add(c.permissions?.doc, "permission");
  add(c.worklog?.docs?.id, "row");
  add(c.feedback?.inbox, "row");
  return out;
}

export type SyncResult =
  | { ok: true; parts: number; parents?: number; written: number; same: number; linksAdded: number; linksRemoved: number; memory: { added: number; changed: number; same: number }; hooks: { written: number; same: number } }
  | { ok: false; unread: { doc: string; error: string }[] };

const WHY = "걸음 2 자리마다: 자리 원천 들이기";

/** 원천 문서 하나를 원천이 준 모양 그대로(글 문서는 칸·행 없이, 위·아래 문서와 위 데이터베이스의 행 값까지): source rows와 같은 모양 */
async function readDoc(source: DocSource, id: string): Promise<RowsDoc | { error: string }> {
  const d = await source.read(id, { fresh: true });
  if (!d.ok) return { error: d.error ?? "읽지 못함" };
  const { ok: _ok, ...rest } = d;
  return { id, ...rest, title: d.title ?? "", ...(d.fields ? { rows: d.rows ?? [] } : {}) };
}

/**
 * 프로젝트 목록을 들이는 자리(dna 집 주인)는 목록의 선반 행이 가리키는 선반도 들인다: .dna 머리(doc)와 그 부분(규칙은 의도, 맥락은 행, 메모리, 바뀐 기록).
 * 받는 자리는 선반을 .dna 머리의 부분부터 읽는데(withShelves) 선반에는 자리가 없어 아무도 머리를 들이지 않아 neuron 길에서 "문서가 없어요"로 막혔다(2026-12-20 대화 ad7bab48ade1cf00161f, 선반 자리 배움).
 * 부분은 받는 자리와 같은 판정(SourceStore.parts → projectFromParts)으로 고른다. shelfAt은 선반 .dna 하나의 프로젝트 DB(문이 준다). 목록·선반을 못 읽으면 그 문서로 멈춘다
 */
async function withListedShelves(parts: SyncPart[], list: DocSource, shelfAt: ((home: string) => SourceStore | null) | undefined): Promise<SyncPart[] | { doc: string; error: string }> {
  if (!shelfAt || !parts.some((p) => p.doc === DNA_PROJECT_LIST)) return parts;
  const d = await list.read(DNA_PROJECT_LIST, { fresh: true });
  if (!d.ok) return { doc: DNA_PROJECT_LIST, error: d.error ?? "읽지 못함" };
  const text = (r: { values: Readonly<Record<string, unknown>> }, f: string) => (typeof r.values[f] === "string" ? (r.values[f] as string).trim() : "");
  const homes = (d.rows ?? []).flatMap((r) => (!r.retired && text(r, PROJECT_LIST_FIELDS.kind) === SHELF_KIND && text(r, PROJECT_LIST_FIELDS.home) ? [text(r, PROJECT_LIST_FIELDS.home)] : []));
  const out = [...parts];
  const add = (doc: string | undefined, kind: HeadRows) => { if (doc && !out.some((p) => p.doc === doc)) out.push({ doc, kind }); };
  for (const home of homes) {
    const at = shelfAt(home);
    const found = at ? await at.parts() : { ok: false as const, error: "원천 키가 없어요" };
    if (!found.ok) return { doc: home, error: found.error };
    const pack = projectFromParts(found.parts);
    add(home, "doc");
    for (const x of pack.docs) if (x.layer === "rule" || x.layer === "context") add(x.doc, x.layer === "context" ? "row" : "intent");
    add(pack.memory, "memory");
    add(pack.changelog, "change");
  }
  return out;
}

/**
 * 위 문서(parent)를 잃은 문서 머리를 선언의 원천에서 되찾는다(위 데이터베이스의 행 값 row도 잃었으면 함께): 걸음 8 뒤 들이기가 neuron에서 읽어 되썼는데,
 * neuron 원천 길은 맨 위 문서(.dna) 아래 문서의 위를 null로 답해(store-wire docParent) 머리의 parent가 지워졌고, .dna의 행(부분)이 neuron에서 비었다
 * (2026-12-20 선반 자리 배움 메모리 부분 0개, 대화 ad7bab48ade1cf00161f). parent·row만 고치고 나머지 몸은 neuron 그대로 둔다(principle:data.no-loss).
 * 맨 위 문서(위가 정말 없음)는 들일 때마다 칸 없이 한 번씩 다시 읽는다(자리마다 몇 개)
 */
async function lostParents(parts: readonly SyncPart[], present: readonly ItemOut[], declared: DocSource): Promise<ItemOut[] | { doc: string; error: string }> {
  const want = new Set(parts.map((p) => p.doc));
  const lost = present.filter((i) => want.has(i.id) && (i.kind === DOC_KIND || i.kind === MEMORY_BOOK_KIND) && !(i.body as DocHeadBody).parent);
  const out: ItemOut[] = [];
  for (const i of lost) {
    const d = await declared.read(i.id, { fresh: true, rows: false });
    if (!d.ok) return { doc: i.id, error: d.error ?? "읽지 못함" };
    const b = i.body as DocHeadBody;
    if (d.parent) out.push({ ...i, body: { ...b, parent: d.parent, ...(!b.row && d.row ? { row: d.row } : {}) } });
  }
  return out;
}

/**
 * 머리를 다시 쓸 때 읽은 쪽이 위 문서를 모른다고(null·없음) 답하면 neuron에 있던 위(parent)·위 데이터베이스의 행 값(row)·차례(order)를 지우지 않고 둔다(principle:data.no-loss).
 * neuron 원천 길은 맨 위 문서(.dna) 아래 문서의 위를 null로 답해서(store-wire docParent), 0.641.0부터 시작 훅의 들이기(render compare)가 neuron을 읽어 neuron에 되쓰며
 * .dna 아래 규칙·맥락·작업 기록의 위를 세션마다 지웠다: 받는 자리가 부분을 못 찾아 규칙이 빠졌다(2026-12-21 review, 대화 3a97d9568d20157f0b41, 제보 3bd93d9a)
 */
function keptParent(it: ItemOut, was: ItemOut | undefined): ItemOut {
  if (!was || (it.kind !== DOC_KIND && it.kind !== MEMORY_BOOK_KIND)) return it;
  const b = it.body as DocHeadBody, w = was.body as DocHeadBody;
  if (b.parent || !w.parent) return it;
  return { ...it, body: { ...b, parent: w.parent, ...(!b.row && w.row ? { row: w.row } : {}), ...(w.order !== undefined ? { order: w.order } : {}) } };
}
const sameItem = (a: ItemOut, b: ItemOut) => a.kind === b.kind && a.line === b.line && canon(a.body) === canon(b.body);

/**
 * bundled: 꾸러미 파일 읽기(전역 문서 사본을 싣나 보려고, Ports.bundled).
 * declared: 쓰기 정본이 neuron인 자리(걸음 8, 문이 원천 포트에 neuron 길을 씌웠을 때)만 준다. 그때 source는 neuron 자신이라, 머리 항목이 neuron에 없는 문서만 declared에서 읽어 처음 들인다.
 * 0.641.0부터 선언의 원천 길은 걷혀 문은 neuron 길 자신을 준다: 이미 있는 문서는 다시 쓰지 않고, neuron에 없는 문서는 못 읽은 것으로 알린다(principle:data.fail-loudly).
 * shelfAt: 선반 .dna 하나의 프로젝트 DB(withListedShelves, 프로젝트 목록을 들이는 자리만 쓴다).
 * 이미 있는 문서는 neuron이 정본이라 읽지도 쓰지도 않는다(선언의 원천으로 덮지 않는다, principle:data.no-loss. neuron에서 읽어 neuron에 되쓰면 관계 칸 모양이 달라 메모리 길이 400으로 멈췄다)
 */
export async function renderSync(c: DnaConfig, source: DocSource, store: NeuronStore, bundled: (path: string) => string | null, declared?: DocSource, shelfAt?: (home: string) => SourceStore | null): Promise<SyncResult> {
  const present = declared ? await store.items(DOC_ITEM_KINDS) : null;
  const had = present ? new Set(present.map((i) => i.id)) : null;
  const all = await withListedShelves(syncParts(c, bundledCovers(bundled)), had?.has(DNA_PROJECT_LIST) ? source : (declared ?? source), shelfAt);
  if (!Array.isArray(all)) return { ok: false, unread: [all] };
  const parts = had ? all.filter((p) => !had.has(p.doc)) : all;
  const parents = present && declared ? await lostParents(all, present, declared) : [];
  if (!Array.isArray(parents)) return { ok: false, unread: [parents] };
  const reader = declared ?? source;
  const got = await Promise.all(parts.map(async (p) => ({ doc: p.doc, r: await readDoc(reader, p.doc) })));
  const unread = got.flatMap(({ doc, r }) => ("error" in r ? [{ doc, error: r.error }] : []));
  if (unread.length) return { ok: false, unread };
  const docs = got.map(({ r }) => r as RowsDoc);
  // 메모리 책은 메모리 길이 먼저 둔다(문서 머리는 그 위에 칸만 더한다)
  const memory = { added: 0, changed: 0, same: 0 };
  for (const m of memoryImports(parts, docs)) { const r = await store.putMemory(m, WHY); memory.added += r.added; memory.changed += r.changed; memory.same += r.same; }
  const [items, lines] = await Promise.all([store.items([...DOC_ITEM_KINDS, HOOK_KIND]), store.links()]);
  const before = new Map(items.map((i) => [i.id, i]));
  const plan = syncPlan(parts, docs, before, linksByFrom(lines));
  const n = { written: 0, linksAdded: 0, linksRemoved: 0 };
  for (const p of plan.puts) {
    const item = p.item ? keptParent(p.item, before.get(p.id)) : null;
    if (item && !(before.get(p.id) && sameItem(before.get(p.id)!, item))) { await store.putItem(item, WHY); n.written++; }
    if (p.links) { const r = await store.putLinks(p.id, p.links, WHY); n.linksAdded += r.added; n.linksRemoved += r.removed; }
  }
  for (const it of parents) await store.putItem(it, `${WHY}: 잃은 위 문서 되찾기`);
  // 걸음 6a·6d: 판정 8개와 승인 바람 알리기의 훅 항목(우리 층 데이터, 꾸러미 판이 정본)을 들인다. 같은 글이면 쓰지 않아 여러 자리가 들여도 쓰기 0
  const hooks = { written: 0, same: 0 };
  for (const { id, ...body } of [...JUDGE_ITEMS, ...NOTICE_ITEMS]) {
    const it: ItemOut = { id, kind: HOOK_KIND, line: `${body.judge ? JUDGES[body.judge as keyof typeof JUDGES].say : "승인 바람 알리기"} · ${body.moment}`, body };
    const b = before.get(id);
    if (b && b.kind === it.kind && b.line === it.line && canon(b.body) === canon(it.body)) { hooks.same++; continue; }
    await store.putItem(it, WHY);
    hooks.written++;
  }
  return { ok: true, parts: parts.length, same: plan.same, ...n, memory, hooks, ...(parents.length ? { parents: parents.length } : {}) };
}
