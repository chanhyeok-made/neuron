/**
 * 자리의 원천을 neuron에 들이는 계획(순수, 걸음 2 자리마다): 문서마다 모양(SyncPart, 선언에서 계산하는 것은 쓰임새 render-sync)을 받아,
 * 들일 항목·관계 줄은 neuron에 이미 있는 것과 견주어 바뀐 것만 고른다. 들이는 문(render sync)과 나란히 보기 스크립트(server/scripts/source-compare)가 이 하나를 같이 쓴다.
 * 모양을 모르는 문서는 짐작해 row로 넣지 않고 그 목록으로 멈춘다. 걸음 8에 옛 길과 함께 걷는다
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:code.one-implementation@1 principle:code.pure-largest@1
 */
import type { DocRow } from "../../contracts/source";
import { canon, type DbDoc, docHead, type HeadRows, intentItemsOf, type ItemOut, MEMORY_ITEM_KIND, memoryHead, type RowKind, rowsToNeuron, type RowsDoc } from "./neuron-rows";

/** 들일 문서 하나와 그 모양 */
export type SyncPart = { doc: string; kind: HeadRows };
type Link = { name: string; to: string; rev: null };

/** 들일 것: 항목(null이면 neuron과 같아 쓰지 않는다)과 관계 줄(null이면 건드리지 않는다), 메모리 길로 들일 메모리 책, 견줌에서 같아 쓰지 않은 수 */
export type SyncPlan = { puts: { id: string; item: ItemOut | null; links: Link[] | null }[]; same: number };
export type MemoryImport = { doc: string; intro: string; rows: { id: string; title: string; values: DocRow["values"] }[] };

/** 메모리 책은 neuron 메모리 길(PUT /v1/memory/{doc})로 먼저 들인다: 문서 머리(memoryHead)는 그 길이 둔 소개 글과 범위 위에 칸만 더한다 */
export function memoryImports(parts: readonly SyncPart[], docs: readonly RowsDoc[]): MemoryImport[] {
  return parts.filter((p) => p.kind === "memory").map((p) => {
    const d = docs.find((x) => x.id === p.doc);
    if (!d?.rows) throw new Error(`메모리 ${p.doc}가 데이터베이스가 아니에요(행이 없어요)`);
    return { doc: d.id, intro: d.body ?? "", rows: d.rows.map((r) => ({ id: r.id, title: r.title, values: r.values })) };
  });
}

/**
 * 들일 항목: 모양마다 문서 머리와 행 항목(관계 줄과 함께). 이미 neuron에 같은 종류·줄·몸으로 있으면 쓰지 않는다(다시 돌려도 쓰기 0).
 * 메모리는 머리만(행은 메모리 길), .dna는 머리만(행은 아래 문서 머리에서 되읽는다), 의도는 원천 행에서 의도 항목을 다시 짓는다
 */
/** neuron에 이미 있는 관계 줄: 항목 id → 나가는 줄(서버가 준 차례 그대로) */
export type LinksBefore = ReadonlyMap<string, readonly { name: string; to: string; rev: number | null }[]>;

/** 나가는 줄 묶음 → 항목 id마다(GET /v1/links의 차례를 지킨다) */
export function linksByFrom(lines: readonly { from: string; name: string; to: string; rev: number | null }[]): LinksBefore {
  const out = new Map<string, { name: string; to: string; rev: number | null }[]>();
  for (const l of lines) { const a = out.get(l.from) ?? []; a.push({ name: l.name, to: l.to, rev: l.rev ?? null }); out.set(l.from, a); }
  return out;
}

/** 관계 줄이 같은가: 이름·가리킴·판·차례까지(차례가 곧 서버의 자리) */
const sameLinks = (a: readonly Link[], b: readonly { name: string; to: string; rev: number | null }[] = []) =>
  a.length === b.length && a.every((l, i) => l.name === b[i]!.name && l.to === b[i]!.to && (l.rev ?? null) === (b[i]!.rev ?? null));

/**
 * linksBefore를 주면 관계 줄도 neuron에 있는 것과 견주어 바뀐 항목만 보낸다(@intent principle:data.send-touched@1).
 * 주지 않으면 늘 보낸다(서버가 같으면 더함·뺌 0으로 답한다). 자리마다 세션을 열 때 도는 들이기가 줄마다 PUT을 보내 neuron이 시간에 수만 번 받던 것을 막는다(2026-12-13, 전화 대화 9d54bf40d2573d074e9a)
 */
export function syncPlan(parts: readonly SyncPart[], docs: readonly RowsDoc[], before: ReadonlyMap<string, ItemOut>, linksBefore?: LinksBefore): SyncPlan {
  const doc = (id: string) => { const d = docs.find((x) => x.id === id); if (!d) throw new Error(`들일 문서 ${id}를 받지 못했어요`); return d; };
  // 위 데이터베이스(.dna)에서 몇째 행인가: 위 문서가 받은 문서들에 있으면 그 행 차례
  const orderIn = (d: RowsDoc) => { const up = d.parent ? docs.find((x) => x.id === d.parent) : undefined; const i = up?.rows?.findIndex((r) => r.id === d.id) ?? -1; return i >= 0 ? i : undefined; };
  const puts: SyncPlan["puts"] = [];
  let same = 0;
  const put = (item: ItemOut, links: Link[] | null) => {
    const b = before.get(item.id);
    const sameItem = !!b && b.kind === item.kind && b.line === item.line && canon(b.body) === canon(item.body);
    // 항목이 같아도 관계 줄만 바뀌었을 수 있다: 있는 줄을 모르면 늘 보내고, 알면 다를 때만 보낸다
    if (links && linksBefore && sameLinks(links, linksBefore.get(item.id))) links = null;
    if (sameItem) same++;
    if (!sameItem || links) puts.push({ id: item.id, item: sameItem ? null : item, links });
  };
  for (const p of parts) {
    const d = doc(p.doc);
    if (p.kind === "intent" && d.rows && d.fields) {
      put(docHead(d, "intent", orderIn(d)), null);
      const { items, links } = intentItemsOf(d as DbDoc, before);
      for (const it of items) put(it, links.get(it.id)!);
    } else if (p.kind === "memory") {
      put(memoryHead(d, before.get(d.id), orderIn(d)), null);
      const missing = (d.rows ?? []).filter((r) => before.get(r.id)?.kind !== MEMORY_ITEM_KIND).map((r) => r.id);
      if (missing.length) throw new Error(`메모리 ${d.id}의 행 ${missing.length}개가 neuron에 없어요(메모리 길로 먼저 들여요): ${missing.slice(0, 3).join(", ")}`);
    } else if (p.kind === "doc") put(docHead(d, "doc", orderIn(d)), null);
    else {
      // 글 문서(칸·행 없음)는 머리 하나: 의도 원천이 아직 글이면 행으로 볼 것이 없다
      const kind: RowKind = p.kind === "intent" ? "row" : p.kind;
      put(docHead(d, kind, orderIn(d)), null);
      if (!d.rows) continue;
      const { items, links } = rowsToNeuron(d, kind);
      for (const it of items) put(it, links.get(it.id)!);
    }
  }
  return { puts, same };
}
