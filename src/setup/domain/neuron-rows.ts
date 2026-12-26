/**
 * 원천 문서 ↔ neuron 항목·관계 줄(순수, 걸음 1b·2): 문서 하나는 머리 항목(종류 doc, id = 문서 id) 하나, 데이터베이스의 행은 행 id 그대로 항목 하나,
 * 행 사이를 가리키는 칸(관계 칸 값, 가리키는 글 칸)은 관계 줄이다. 들이는 쪽(server/scripts/source-compare)과 되읽는 쪽(neuron 원천 어댑터)이 이 하나를 같이 쓴다.
 * 되읽은 문서는 원천이 준 모양(SourceDoc) 그대로라서 그 뒤(모으기·모듈 17개)는 지금 길과 같은 코드로 돈다(걸음 2 새 그리기 나란히).
 * 가리킨 곳을 찾지 못하면 짐작하지 않고 멈춘다. 옛 길을 걷을 때(걸음 8) 들이는 쪽은 함께 걷는다
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:data.fixed-ids@1 principle:code.one-implementation@1
 */
import { isRetired, type DocField, type DocRow, type DocValue, type RowsAre, type SourceDoc } from "../../contracts/source";
import { hasOwnKey } from "../../contracts/own";
import { PRODUCT_FIELDS } from "../../directory/index";
import { INTENT_ATTRS, INTENT_KINDS, type IntentKind } from "../../intent/vocabulary";

/** 행 종류: neuron이 따로 모양을 두지 않은 데이터베이스(스펙·맥락·제보·프로젝트 문서 목록)의 행은 row로 들인다 */
export const ROW_KINDS = ["product", "change", "permission", "project", "skill", "row"] as const;
export type RowKind = (typeof ROW_KINDS)[number];
/** 원천 문서: 데이터베이스면 칸과 행, 글 문서면 둘 다 없다. 위 문서(parent)·위 데이터베이스의 행 값(row)·아래 문서(children)는 원천이 준 때만 */
export type RowsDoc = { id: string; title: string; revision?: number; body?: string; fields?: readonly DocField[]; rows?: readonly DocRow[]; parent?: string | null; row?: Readonly<Record<string, string | number>>; children?: readonly string[] };
export type DbDoc = RowsDoc & { fields: readonly DocField[]; rows: readonly DocRow[] };
export type ItemOut = { id: string; kind: string; line: string; body: Record<string, unknown>; scope?: string | null };
export type LinkOut = { from: string; name: string; to: string; rev: number | null };
type Link = { name: string; to: string; rev: null };

/**
 * 문서 머리 항목의 종류와 몸: 원천 판·글·칸(데이터베이스면). 행 종류(rowKind)는 되읽을 때 무엇이 행인가를 고른다:
 * 행 항목 종류(RowKind, 문서가 행을 가진다), intent(의도 항목이 행: 의도 id가 항목 id라서 원천 행 id·판·차례는 의도 몸의 row에),
 * memory(메모리 책이 머리, 같은 범위의 메모리 항목이 행), doc(아래 문서 머리가 행: .dna처럼 행이 곧 아래 문서인 데이터베이스).
 * parent·row·order는 이 문서가 위 데이터베이스의 행일 때 그 자리(위 문서, 행 값, 행 차례), children은 원천이 아래 문서를 준 글 문서만
 */
export const DOC_KIND = "doc", MEMORY_BOOK_KIND = "memory-book", MEMORY_ITEM_KIND = "memory";
/**
 * 문서를 되읽는 데 드는 항목 종류(머리·메모리·행·의도): 되읽기·들이기는 이 종류만 neuron에 묻는다. 조직 항목 모두(파일 항목까지 10MB)를
 * 세션 시작마다 받으면 서버가 1초를 넘었다(운영 지연 재기 2026-12-13~14). 종류 목록은 위 형(RowKind·의도 종류)에서 나와 새 종류도 따라 든다
 */
export const DOC_ITEM_KINDS: readonly string[] = [DOC_KIND, MEMORY_BOOK_KIND, MEMORY_ITEM_KIND, ...ROW_KINDS, ...Object.keys(INTENT_KINDS)];
/** 종류로 거른 항목 목록 길(GET /v1/items?kind=…) */
export const itemsPath = (kinds: readonly string[]) => `/v1/items${kinds.length ? `?${kinds.map((k) => `kind=${encodeURIComponent(k)}`).join("&")}` : ""}`;
export type HeadRows = RowKind | "intent" | "memory" | "doc";
export const HEAD_ROWS: readonly HeadRows[] = [...ROW_KINDS, "intent", "memory", "doc"];
/** 원천 계약의 행 종류(RowsAre)와 같은 말인가: 한쪽에만 더하면 타입 검사가 막는다 */
const _sameRows: [RowsAre] extends [HeadRows] ? ([HeadRows] extends [RowsAre] ? true : never) : never = true;
void _sameRows;
export type DocHeadBody = { revision: number; body: string; fields?: readonly DocField[]; rowKind?: HeadRows; parent?: string | null; row?: Readonly<Record<string, string | number>>; order?: number; children?: readonly string[] };
/** 메모리 책의 몸: 글은 intro(neuron 메모리 길의 이름), 나머지는 문서 머리와 같다 */
export type MemoryBookBody = Omit<DocHeadBody, "body"> & { intro: string };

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

/** 문서 머리 항목(문서 id 그대로). order는 위 데이터베이스(.dna)의 몇째 행인가(들이는 쪽이 위 문서의 행 차례에서 준다) */
export function docHead(doc: RowsDoc, kind: HeadRows, order?: number): ItemOut {
  const body: DocHeadBody = {
    revision: doc.revision ?? 0, body: doc.body ?? "", ...(doc.fields ? { fields: doc.fields, rowKind: kind } : {}),
    ...(doc.parent !== undefined ? { parent: doc.parent } : {}), ...(doc.row ? { row: doc.row } : {}), ...(order !== undefined ? { order } : {}), ...(doc.children ? { children: doc.children } : {}),
  };
  return { id: doc.id, kind: DOC_KIND, line: doc.title, body };
}

/** 메모리 책을 문서 머리로: 있던 몸(neuron 메모리 길이 쓴 칸)은 두고 머리 칸을 더한다. 글은 intro 하나에만 둔다 */
export function memoryHead(doc: RowsDoc, before: ItemOut | undefined, order?: number): ItemOut {
  const { body, ...head } = docHead(doc, "memory", order).body as DocHeadBody;
  const was = before?.body as Partial<MemoryBookBody> | undefined;
  if (was?.intro !== undefined && was.intro !== body) throw new Error(`메모리 책 ${doc.id}의 소개 글이 원천 글과 달라요: 메모리를 먼저 다시 들여요`);
  return { id: doc.id, kind: MEMORY_BOOK_KIND, line: doc.title, body: { ...before?.body, ...head, intro: body } satisfies MemoryBookBody, scope: before?.scope ?? doc.id };
}

/** 의도 항목의 원천 행 자리: 의도 몸(version·text·attrs)과 관계 줄에 없는 것만(원천 행 id·행 판·차례·남은 칸 값). 같은 사실을 두 번 두지 않는다 */
export type IntentRow = { doc: string; id: string; revision: number; order: number; values: Record<string, string | number> };
/** 의도 속성 칸 이름·종류 이름 → 종류·의도 종류인가(되읽기와 항목 위 문서 저장 neuron-store가 같이 쓴다) */
export const ATTR_NAMES = Object.keys(INTENT_ATTRS);
export const kindOfLabel = (label: unknown): IntentKind | undefined => (Object.entries(INTENT_KINDS) as [IntentKind, string][]).find(([, l]) => l === label)?.[0];
export const isIntentKind = (k: string): k is IntentKind => hasOwnKey(INTENT_KINDS, k);

/**
 * 의도 데이터베이스 → 의도 항목(id = 의도 id)과 관계 줄(가리킨 의도 id). 원천 행이 정본이라 제목·글·판·속성은 행에서 쓰고(그린 사본에서 들인 옛 몸은 사본이 다듬은 글이다),
 * 있던 몸의 다른 칸(사본 자리 source)은 둔다. 의도 id·종류·판이 없거나 가리킨 행의 의도 id를 모르면 짐작하지 않고 멈춘다
 */
export function intentItemsOf(doc: DbDoc, before: ReadonlyMap<string, ItemOut>): { items: ItemOut[]; links: Map<string, Link[]> } {
  const relations = new Set(doc.fields.filter((f) => f.type === "relation").map((f) => f.name));
  const items: ItemOut[] = [], links = new Map<string, Link[]>();
  doc.rows.forEach((r, order) => {
    const id = r.values.id, kind = kindOfLabel(r.values["종류"]), version = r.values["판"];
    if (typeof id !== "string" || !ITEM_ID.test(id)) throw new Error(`${doc.id}의 행 ${r.id}에 의도 id가 없어요`);
    if (!kind) throw new Error(`${id}의 종류를 몰라요: ${String(r.values["종류"])}`);
    if (typeof version !== "number") throw new Error(`${id}에 판이 없어요`);
    if (links.has(id)) throw new Error(`같은 의도 id가 두 행에 있어요: ${id}`);
    const attrs: Record<string, string> = {}, rest: Record<string, string | number> = {}, ls: Link[] = [];
    for (const [name, v] of Object.entries(r.values)) {
      if (name === "id" || name === "종류" || name === "판") continue;
      if (relations.has(name) || Array.isArray(v)) {
        for (const t of v as readonly { id: string; values: Readonly<Record<string, unknown>> }[]) {
          const to = t.values.id;
          if (typeof to !== "string") throw new Error(`${id}의 "${name}"이 가리킨 행 ${t.id}의 의도 id를 몰라요`);
          ls.push({ name, to, rev: null });
        }
      } else if (ATTR_NAMES.includes(name)) { if (v !== "") attrs[name] = String(v); }
      else rest[name] = v as string | number;
    }
    const { attrs: _a, row: _r, ...kept } = (before.get(id)?.body ?? {}) as Record<string, unknown>;
    const row: IntentRow = { doc: doc.id, id: r.id, revision: r.revision, order, values: rest };
    items.push({ id, kind, line: r.title, body: { ...kept, version, text: r.body, ...(Object.keys(attrs).length ? { attrs } : {}), row } });
    links.set(id, ls);
  });
  return { items, links };
}

/** 관계 값에 싣는 가리킨 행의 칸(한 겹, 관계는 빼고): 의도 항목은 되살린 값, 행 항목은 몸의 값 */
function plainValues(i: ItemOut): Record<string, string | number> {
  const b = i.body as { values?: Record<string, unknown>; row?: IntentRow };
  const v = b.row && isIntentKind(i.kind) ? intentValues(i) : (b.values ?? {});
  return Object.fromEntries(Object.entries(v).filter(([, x]) => !Array.isArray(x))) as Record<string, string | number>;
}
export function intentValues(i: ItemOut): Record<string, string | number> {
  const b = i.body as { version: number; attrs?: Record<string, string>; row: IntentRow };
  return { id: i.id, 종류: INTENT_KINDS[i.kind as IntentKind], 판: b.version, ...b.attrs, ...b.row.values };
}
/**
 * 이 항목이 문서 ref의 행인가(머리의 행 종류로): 되읽기와, 문서 하나분만 주는 서버 길(GET /v1/docs)이 같은 함수로 고른다
 * @intent principle:code.one-implementation@1
 */
export function isRowOf(ref: string, rowKind: HeadRows | undefined, i: Pick<ItemOut, "kind" | "body" | "scope">): boolean {
  if (!rowKind) return false;
  if (rowKind === "intent") return isIntentKind(i.kind) && (i.body as { row?: IntentRow }).row?.doc === ref;
  if (rowKind === "memory") return i.kind === MEMORY_ITEM_KIND && i.scope === ref;
  if (rowKind === "doc") return (i.kind === DOC_KIND || i.kind === MEMORY_BOOK_KIND) && (i.body as DocHeadBody).parent === ref;
  return i.kind === rowKind && (i.body as Partial<RowBody>).doc === ref;
}
/** 메모리 행의 관계 칸이 가리킨 id들(메모리의 관계는 관계 줄이 아니라 몸의 id 목록에 있다) */
export const memoryTargets = (i: ItemOut): string[] => Object.values((i.body as { values?: Record<string, unknown> }).values ?? {}).flatMap((v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []));
/** 가리켜지기만 한 항목에서 되읽기가 쓰는 것(relOf: 제목·값·원천 행 자리)만: 글(text·body)은 뺀다 */
export function asTarget(i: ItemOut): ItemOut {
  const { text: _t, body: _b, ...body } = i.body;
  return { ...i, body };
}
type Rel = Extract<DocValue, readonly unknown[]>[number];
/** 가리킨 항목 → 관계 값 하나: 원천 행 id(의도 항목은 몸의 row.id)·제목·값. neuron에 없으면 못 읽은 행으로 둔다(짐작해 채우지 않는다) */
function relOf(to: string, byId: ReadonlyMap<string, ItemOut>): Rel {
  const t = byId.get(to);
  if (!t) return { id: to, title: "", values: {}, unread: { error: "neuron에 없는 항목이에요" } };
  return { id: (t.body as { row?: IntentRow }).row?.id ?? to, title: t.line, values: plainValues(t) };
}
const addRel = (values: Record<string, DocValue>, name: string, one: Rel) => {
  values[name] = [...((values[name] as readonly Rel[] | undefined) ?? []), one];
};

/** 의도 항목 → 의도 데이터베이스의 행(원천 행 id·차례로) */
export function intentRowsFromNeuron(ref: string, items: readonly ItemOut[], links: readonly LinkOut[]): DocRow[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const mine = items.filter((i) => isRowOf(ref, "intent", i));
  const rowOf = (i: ItemOut) => (i.body as { row: IntentRow }).row;
  return mine.sort((a, b) => rowOf(a).order - rowOf(b).order).map((i) => {
    const values: Record<string, DocValue> = intentValues(i);
    for (const l of links) if (l.from === i.id) addRel(values, l.name, relOf(l.to, byId));
    return { id: rowOf(i).id, title: i.line, body: (i.body as { text: string }).text, revision: rowOf(i).revision, values };
  });
}

/**
 * 메모리 항목 → 메모리 데이터베이스의 행(neuron 메모리 길의 차례로). 관계 칸(묶는 것)은 메모리 몸에 id 목록으로 있어 관계 값으로 되살린다.
 * 메모리 항목은 행 글·행 판을 두지 않는다(neuron 메모리 길의 모양): 없으면 글은 빈 글, 판은 0(모름)으로 둔다. 그리기에서 메모리는 읽히나만 본다(checkOnly)
 */
export function memoryRowsFromNeuron(ref: string, fields: readonly DocField[], items: readonly ItemOut[]): DocRow[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const relations = new Set(fields.filter((f) => f.type === "relation").map((f) => f.name));
  type MemBody = { values: Record<string, unknown>; order: number; body?: string; revision?: number };
  const mine = items.filter((i) => isRowOf(ref, "memory", i));
  return mine.sort((a, b) => (a.body as MemBody).order - (b.body as MemBody).order).map((i) => {
    const b = i.body as MemBody;
    const values: Record<string, DocValue> = {};
    for (const [k, v] of Object.entries(b.values)) {
      if (relations.has(k) && Array.isArray(v)) for (const to of v as string[]) addRel(values, k, relOf(to, byId));
      else values[k] = v as string | number;
    }
    return { id: i.id, title: i.line, body: b.body ?? "", revision: b.revision ?? 0, values };
  });
}

/** 아래 문서 머리 → 행(.dna처럼 행이 곧 아래 문서): 위 문서가 ref인 머리를 행 차례로, 칸 값은 그 문서의 row */
export function headRowsFromNeuron(ref: string, items: readonly ItemOut[]): DocRow[] {
  const heads = items.filter((i) => isRowOf(ref, "doc", i));
  const at = (i: ItemOut) => (i.body as DocHeadBody).order ?? Number.MAX_SAFE_INTEGER;
  return heads.sort((a, b) => at(a) - at(b)).map((i) => {
    const h = i.body as DocHeadBody & { intro?: string };
    return { id: i.id, title: i.line, body: h.body ?? h.intro ?? "", revision: h.revision, values: { ...h.row } };
  });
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
 * neuron에서 읽은 항목·관계 줄 → 행(원천이 준 모양). 관계 줄은 가리키는 글 칸이면 그 글로(제품은 이름), 아니면 관계 값으로 되돌린다. 차례는 neuron이 읽어 준 줄 차례(쓴 차례) 그대로:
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
        values[l.name] = [...(values[l.name] ? nameList(String(values[l.name])) : []), t].join(", ");
      } else {
        addRel(values, l.name, relOf(l.to, byId));
      }
    }
    return { id: i.id, title: i.line, body: b.body, revision: b.revision, values, ...(isRetired(i.body) ? { retired: true as const } : {}) };
  });
}

/** 문서 하나를 neuron에서 되읽는다: 머리 항목(문서 머리나 메모리 책)이 없으면 undefined(neuron이 모르는 문서). 데이터베이스면 칸과 행까지 */
export function docOfNeuron(ref: string, items: readonly ItemOut[], links: readonly LinkOut[]): SourceDoc | undefined {
  const head = items.find((i) => i.id === ref && (i.kind === DOC_KIND || i.kind === MEMORY_BOOK_KIND));
  if (!head) return undefined;
  const h = head.body as unknown as DocHeadBody & { intro?: string };
  const place = { ...(h.parent !== undefined ? { parent: h.parent } : {}), ...(h.row ? { row: h.row } : {}), ...(h.children ? { children: h.children } : {}) };
  const top = { revision: h.revision, body: h.body ?? h.intro ?? "", title: head.line, ...place };
  if (!h.fields) return top;
  return { ...top, fields: h.fields, rows: rowsOf(ref, h, items, links) };
}

function rowsOf(ref: string, h: DocHeadBody, items: readonly ItemOut[], links: readonly LinkOut[]): DocRow[] {
  if (h.rowKind === "intent") return intentRowsFromNeuron(ref, items, links);
  if (h.rowKind === "memory") return memoryRowsFromNeuron(ref, h.fields ?? [], items);
  if (h.rowKind === "doc") return headRowsFromNeuron(ref, items);
  if (!h.rowKind) return [];
  const mine = items.filter((i) => isRowOf(ref, h.rowKind, i));
  const ids = new Set(mine.map((i) => i.id));
  return rowsFromNeuron(mine, links.filter((l) => ids.has(l.from)), h.rowKind, items);
}

/** 행 하나의 견줄 꼴: 가리키는 글 칸은 이름 목록으로, 관계 값은 가리킨 id로(둘 다 원천 차례 그대로: 차례도 사실이다) */
export function rowKey(kind: RowKind, r: { title: string; body: string; revision: number; values: Readonly<Record<string, unknown>> }): string {
  const ref = TEXT_REFS[kind];
  const values = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, ref && k === ref.field ? nameList(String(v)).join(", ")
    : Array.isArray(v) ? (v as { id: string }[]).map((t) => t.id) : v]).filter(([k, v]) => !(ref && k === ref.field && v === "")));
  return canon({ title: r.title, body: r.body, revision: r.revision, values });
}

export const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
