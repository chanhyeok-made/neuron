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
import { canon, DOC_ITEM_KINDS } from "../domain/neuron-rows";
import { linksByFrom, memoryImports, type SyncPart, syncPlan } from "../domain/neuron-sync";
import { bundledCovers, docsOf, editableOf, layerOfTopic } from "../modules/intent";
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
  | { ok: true; parts: number; written: number; same: number; linksAdded: number; linksRemoved: number; memory: { added: number; changed: number; same: number }; hooks: { written: number; same: number } }
  | { ok: false; unread: { doc: string; error: string }[] };

const WHY = "걸음 2 자리마다: 자리 원천 들이기";

/** 원천 문서 하나를 원천이 준 모양 그대로(글 문서는 칸·행 없이, 위·아래 문서와 위 데이터베이스의 행 값까지): source rows와 같은 모양 */
async function readDoc(source: DocSource, id: string): Promise<RowsDoc | { error: string }> {
  const d = await source.read(id, { fresh: true });
  if (!d.ok) return { error: d.error ?? "읽지 못함" };
  const { ok: _ok, ...rest } = d;
  return { id, ...rest, title: d.title ?? "", ...(d.fields ? { rows: d.rows ?? [] } : {}) };
}

/** bundled: 꾸러미 파일 읽기(전역 문서 사본을 싣나 보려고, Ports.bundled) */
export async function renderSync(c: DnaConfig, source: DocSource, store: NeuronStore, bundled: (path: string) => string | null): Promise<SyncResult> {
  const parts = syncParts(c, bundledCovers(bundled));
  const got = await Promise.all(parts.map(async (p) => ({ doc: p.doc, r: await readDoc(source, p.doc) })));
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
    if (p.item) { await store.putItem(p.item, WHY); n.written++; }
    if (p.links) { const r = await store.putLinks(p.id, p.links, WHY); n.linksAdded += r.added; n.linksRemoved += r.removed; }
  }
  // 걸음 6a·6d: 판정 8개와 승인 바람 알리기의 훅 항목(우리 층 데이터, 꾸러미 판이 정본)을 들인다. 같은 글이면 쓰지 않아 여러 자리가 들여도 쓰기 0
  const hooks = { written: 0, same: 0 };
  for (const { id, ...body } of [...JUDGE_ITEMS, ...NOTICE_ITEMS]) {
    const it: ItemOut = { id, kind: HOOK_KIND, line: `${body.judge ? JUDGES[body.judge as keyof typeof JUDGES].say : "승인 바람 알리기"} · ${body.moment}`, body };
    const b = before.get(id);
    if (b && b.kind === it.kind && b.line === it.line && canon(b.body) === canon(it.body)) { hooks.same++; continue; }
    await store.putItem(it, WHY);
    hooks.written++;
  }
  return { ok: true, parts: parts.length, same: plan.same, ...n, memory, hooks };
}
