/**
 * 원천 문서 ↔ neuron 항목·관계 줄(순수, 걸음 1b·2): 문서 하나는 머리 항목(종류 doc, id = 문서 id) 하나, 데이터베이스의 행은 행 id 그대로 항목 하나,
 * 행 사이를 가리키는 칸(관계 칸 값, 가리키는 글 칸)은 관계 줄이다. 들이는 쪽(server/scripts/source-compare)과 되읽는 쪽(neuron 원천 어댑터)이 이 하나를 같이 쓴다.
 * 되읽은 문서는 원천이 준 모양(SourceDoc) 그대로라서 그 뒤(모으기·모듈 17개)는 지금 길과 같은 코드로 돈다(걸음 2 새 그리기 나란히).
 * 가리킨 곳을 찾지 못하면 짐작하지 않고 멈춘다. 옛 길을 걷을 때(걸음 8) 들이는 쪽은 함께 걷는다
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:data.fixed-ids@1 principle:code.one-implementation@1
 */
import type { DocField, DocRow, DocValue, SourceDoc } from "../../contracts/source";
import { PRODUCT_FIELDS } from "../../directory/index";

/** 행 종류: neuron이 따로 모양을 두지 않은 데이터베이스(스펙·맥락·제보·프로젝트 문서 목록)의 행은 row로 들인다 */
export type RowKind = "product" | "change" | "permission" | "project" | "skill" | "row";
/** 원천 문서: 데이터베이스면 칸과 행, 글 문서면 둘 다 없다 */
export type RowsDoc = { id: string; title: string; revision?: number; body?: string; fields?: readonly DocField[]; rows?: readonly DocRow[] };
export type DbDoc = RowsDoc & { fields: readonly DocField[]; rows: readonly DocRow[] };
export type ItemOut = { id: string; kind: string; line: string; body: Record<string, unknown> };
export type LinkOut = { from: string; name: string; to: string; rev: number | null };
type Link = { name: string; to: string; rev: null };

/** 문서 머리 항목의 종류와 몸: 원천 판·글·칸(데이터베이스면). 행 종류(kind)는 되읽을 때 가리키는 글 칸을 고른다 */
export const DOC_KIND = "doc";
export type DocHeadBody = { revision: number; body: string; fields?: readonly DocField[]; rowKind?: RowKind };

/** 가리키는 글 칸: 칸 이름과 값 → 가리킨 id들(못 찾으면 던진다), 항목을 가리키는 값이 아니면 null(글 그대로 둔다) */
type TextRef = { field: string; to: (value: string, byTitle: ReadonlyMap<string, string>) => string[] | null };
const RELIES = PRODUCT_FIELDS.relies;
export const ITEM_ID = /^[a-z0-9][a-z0-9-]*(?::[a-z0-9][a-z0-9.-]*)*$/;
export const nameList = (v: string) => v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean);
export const TEXT_REFS: Partial<Record<RowKind, TextRef>> = {
  product: { field: RELIES, to: (v, byTitle) => nameList(v).map((n) => { const id = byTitle.get(n); if (!id) throw new Error(`"${RELIES}"의 "${n}"이 표에 없어요`); return id; }) },
  // 바뀐 기록의 의도 칸은 의도 id 말고 목록 칸 바꿈(목록:<행>/<칸>)도 적는다: 항목 id 모양일 때만 관계 줄로
  change: { field: "의도", to: (v) => (ITEM_ID.test(v.trim()) ? [v.trim()] : null) },
};

/** 행 → 항목 몸: 관계 칸과 가리키는 글 칸은 관계 줄로 가므로 몸에서 뺀다. 원천 판(revision)은 항목 판과 다른 값이다. order는 원천의 행 차례 */
export type RowBody = { doc: string; body: string; revision: number; values: Record<string, string | number>; order?: number };

/** 문서 머리 항목(문서 id 그대로) */
export function docHead(doc: RowsDoc, kind: RowKind): ItemOut {
  const body: DocHeadBody = { revision: doc.revision ?? 0, body: doc.body ?? "", ...(doc.fields ? { fields: doc.fields, rowKind: kind } : {}) };
  return { id: doc.id, kind: DOC_KIND, line: doc.title, body };
}

/** 데이터베이스 하나 → 항목과 관계 줄. 같은 행 id·같은 관계 줄이 둘이면 짐작하지 않고 실패한다 */
export function rowsToNeuron(doc: RowsDoc, kind: RowKind): { items: ItemOut[]; links: Map<string, Link[]>; refs: number } {
  const rows = doc.rows ?? [];
  const relations = new Set((doc.fields ?? []).filter((f) => f.type === "relation").map((f) => f.name));
  const ref = TEXT_REFS[kind];
  const byTitle = new Map(rows.map((r) => [r.title.trim(), r.id]));
  const items: ItemOut[] = [], links = new Map<string, Link[]>();
  let refs = 0;
  rows.forEach((r, order) => {
    if (links.has(r.id)) throw new Error(`같은 행 id가 두 번 있어요: ${r.id}`);
    const values: Record<string, string | number> = {}, ls: Link[] = [];
    for (const [name, v] of Object.entries(r.values)) {
      if (relations.has(name) || Array.isArray(v)) {
        // 가리킨 행을 못 읽었어도(unread) id는 있다: 관계 줄은 id만 쓴다
        for (const t of v as readonly { id: string }[]) { ls.push({ name, to: t.id, rev: null }); refs++; }
      } else if (ref && name === ref.field && ref.to(String(v), byTitle)) {
        for (const to of ref.to(String(v), byTitle)!) { ls.push({ name, to, rev: null }); refs++; }
      } else values[name] = v as string | number;
    }
    if (new Set(ls.map((l) => `${l.name}\u0000${l.to}`)).size !== ls.length) throw new Error(`${r.id}에 같은 관계 줄이 두 번 있어요`);
    const body: RowBody = { doc: doc.id, body: r.body, revision: r.revision, values, order };
    items.push({ id: r.id, kind, line: r.title, body });
    links.set(r.id, ls);
  });
  return { items, links, refs };
}

/**
 * neuron에서 읽은 항목·관계 줄 → 행(원천이 준 모양). 관계 줄은 가리키는 글 칸이면 그 글로(제품은 이름, 이름 차례), 아니면 관계 값으로 되돌린다:
 * 관계 값은 가리킨 행의 제목·값(한 겹)까지 채우고, 가리킨 행이 neuron에 없으면 원천이 못 읽은 행과 같은 꼴(unread)로 둔다(짐작해 채우지 않는다)
 */
export function rowsFromNeuron(items: readonly ItemOut[], links: readonly LinkOut[], kind: RowKind, all: readonly ItemOut[] = items): DocRow[] {
  const mine = items.filter((i) => i.kind === kind);
  const byId = new Map(all.map((i) => [i.id, i]));
  const by = new Map<string, LinkOut[]>();
  for (const l of links) by.set(l.from, [...(by.get(l.from) ?? []), l]);
  const ref = TEXT_REFS[kind];
  const order = (i: ItemOut) => (i.body as unknown as RowBody).order ?? Number.MAX_SAFE_INTEGER;
  return [...mine].sort((a, b) => order(a) - order(b)).map((i) => {
    const b = i.body as unknown as RowBody;
    const values: Record<string, DocValue> = { ...b.values };
    for (const l of by.get(i.id) ?? []) {
      if (ref && l.name === ref.field) {
        const t = kind === "product" ? byId.get(l.to)?.line : l.to;
        if (t === undefined) throw new Error(`${i.id}의 "${l.name}"이 가리키는 ${l.to}가 neuron에 없어요`);
        values[l.name] = [...(values[l.name] ? nameList(String(values[l.name])) : []), t].sort().join(", ");
      } else {
        const to = byId.get(l.to);
        const one = to ? { id: l.to, title: to.line, values: ((to.body as { values?: Record<string, string | number> }).values ?? {}) } : { id: l.to, title: "", values: {}, unread: { error: "neuron에 없는 항목이에요" } };
        type Rel = Extract<DocValue, readonly unknown[]>[number];
        values[l.name] = [...((values[l.name] as readonly Rel[] | undefined) ?? []), one as Rel].sort((x, y) => x.id.localeCompare(y.id));
      }
    }
    return { id: i.id, title: i.line, body: b.body, revision: b.revision, values };
  });
}

/** 문서 하나를 neuron에서 되읽는다: 머리 항목이 없으면 undefined(neuron이 모르는 문서). 데이터베이스면 칸과 행까지 */
export function docOfNeuron(ref: string, items: readonly ItemOut[], links: readonly LinkOut[]): SourceDoc | undefined {
  const head = items.find((i) => i.id === ref && i.kind === DOC_KIND);
  if (!head) return undefined;
  const h = head.body as unknown as DocHeadBody;
  if (!h.fields) return { revision: h.revision, body: h.body, title: head.line };
  const mine = items.filter((i) => (i.body as Partial<RowBody>).doc === ref && i.kind === h.rowKind);
  const ids = new Set(mine.map((i) => i.id));
  return { revision: h.revision, body: h.body, title: head.line, fields: h.fields, rows: h.rowKind ? rowsFromNeuron(mine, links.filter((l) => ids.has(l.from)), h.rowKind, items) : [] };
}

/** 행 하나의 견줄 꼴: 가리키는 글 칸은 이름 차례를 빼고, 관계 값은 id 차례로 */
export function rowKey(kind: RowKind, r: { title: string; body: string; revision: number; values: Readonly<Record<string, unknown>> }): string {
  const ref = TEXT_REFS[kind];
  const values = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, ref && k === ref.field ? nameList(String(v)).sort().join(", ")
    : Array.isArray(v) ? (v as { id: string }[]).map((t) => t.id).sort() : v]).filter(([k, v]) => !(ref && k === ref.field && v === "")));
  return canon({ title: r.title, body: r.body, revision: r.revision, values });
}

export const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
