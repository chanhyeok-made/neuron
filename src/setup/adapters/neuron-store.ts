/**
 * neuron 항목·관계 줄 ↔ 문서 저장 문서(StoreDoc)(순수, 설계 95cb1896 11-2절 길 A′). 서버가 원천 요청을 엔진 하나(storeAnswer)로 받으려면
 * 엔진이 보는 저장(DocStore)의 문서 하나를 항목에서 짓고, 엔진이 고친 문서를 항목과 관계 줄로 되돌려야 한다. 그 두 방향이 여기 하나다.
 * 항목의 모양은 들이는 쪽(neuron-rows)이 정한 그대로다: 문서 머리(doc·memory-book), 행 종류 항목(몸의 doc), 의도 항목(id = 의도 id, 원천 행 자리는 몸의 row),
 * 메모리 항목(범위 = 책). 저장 문서의 id는 원천 id다(의도 항목은 몸의 row.id): 엔진과 원천 길은 원천 id로만 부른다.
 * 관계는 저장 문서에선 원천 id 목록, 항목에선 관계 줄(가리킨 항목 id)이다. 가리킨 것을 찾지 못하면 짐작하지 않고 멈춘다
 * @intent principle:code.one-implementation@1 principle:data.fixed-ids@1 principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { type DocField, isRetired } from "../../contracts/source";
import type { DocStore, StoreDoc, StoreFieldDef } from "../../source/adapters/store-wire";
import { ATTR_NAMES, DOC_KIND, HEAD_ROWS, intentValues, isIntentKind, kindOfLabel, type DocHeadBody, type HeadRows, type IntentRow, type ItemOut, type LinkOut, MEMORY_BOOK_KIND, MEMORY_ITEM_KIND, nameList, ROW_KINDS, type RowBody, type RowKind, TEXT_REFS } from "../domain/neuron-rows";

/** 항목 하나가 바뀐 뒤의 관계 줄(그 항목에서 나가는 것 모두) */
export type StoreLink = { name: string; to: string };
/** 저장 문서를 짓고 되돌릴 때 보는 항목들: id로, 원천 id로(의도 항목은 몸의 row.id), 나가는 관계 줄 */
export type ItemsView = {
  byId(id: string): ItemOut | undefined;
  byStoreId(id: string): ItemOut | undefined;
  linksFrom(id: string): readonly LinkOut[];
  /** 같은 데이터베이스의 행 항목(가리키는 글 칸의 이름 → id) */
  rowsOf(doc: string): readonly ItemOut[];
};

const isRowKind = (k: string): k is RowKind => (ROW_KINDS as readonly string[]).includes(k);
type MemBody = { values: Record<string, unknown>; order: number; body?: string; revision?: number; created?: string; expires?: string | null };

/** 숫자 차례 ↔ 저장 문서의 차례 글(글자 차례가 숫자 차례다). 차례가 없던 항목은 빈 글(맨 앞, 파일 저장과 같다) */
export const orderText = (n: number | undefined): string => (typeof n === "number" ? String(n).padStart(12, "0") : "");
export const orderNumber = (t: string): number | undefined => (/^\d{1,15}$/.test(t) ? Number(t) : undefined);

/** 저장 문서의 id: 의도 항목은 원천 행 id(몸의 row.id), 나머지는 항목 id */
export function storeIdOf(i: ItemOut): string {
  const row = (i.body as { row?: Partial<IntentRow> }).row;
  return isIntentKind(i.kind) && typeof row?.id === "string" ? row.id : i.id;
}

const defOfField = (f: DocField & { target?: string }): StoreFieldDef => ({
  name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.unique ? { unique: true } : {}), ...(f.noDecrease ? { noDecrease: true } : {}),
  ...(f.options ? { options: [...f.options] } : {}), ...(f.target ? { target: f.target } : {}),
});
const fieldOfDef = (f: StoreFieldDef): DocField & { target?: string } => ({
  name: f.name, type: f.type as DocField["type"], required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease,
  ...(f.options ? { options: [...f.options] } : {}), ...(f.target ? { target: f.target } : {}),
});

/** 관계 줄 → 저장 문서 칸 값: 가리키는 글 칸(제품의 기대는 제품)은 이름 글, 나머지는 가리킨 원천 id 목록(neuron에 없으면 받은 id 그대로) */
function linkValues(i: ItemOut, kind: RowKind | "intent", view: ItemsView): Record<string, unknown> {
  const ref = kind === "intent" ? undefined : TEXT_REFS[kind];
  const out: Record<string, unknown> = {};
  for (const l of view.linksFrom(i.id)) {
    const t = view.byId(l.to);
    if (ref && l.name === ref.field) {
      const name = kind === "product" ? t?.line : l.to;
      if (name === undefined) throw new Error(`${i.id}의 "${l.name}"이 가리키는 ${l.to}가 neuron에 없어요`);
      out[l.name] = [...(typeof out[l.name] === "string" && out[l.name] ? nameList(out[l.name] as string) : []), name].join(", ");
    } else out[l.name] = [...((out[l.name] as string[] | undefined) ?? []), t ? storeIdOf(t) : l.to];
  }
  return out;
}

/**
 * 항목 → 저장 문서. 문서가 아닌 항목(바뀐 기록 밖의 종류·맥락 줄 등)은 null. 머리의 parent가 없으면(맨 위 문서) null이다.
 * 행 종류·의도·메모리 항목의 parent는 그 데이터베이스(몸의 doc·row.doc·범위)다
 */
export function storeDocOfItem(i: ItemOut, view: ItemsView): StoreDoc | null {
  /**
   * 만든 때: 몸의 created, 없으면 위 데이터베이스의 생성시각 칸 값(들인 행·remember가 쓴 행은 만든 때를 칸 값에만 둔다). 둘 다 없으면 빈 글.
   * 칸 값을 보지 않으면 엔진이 생성시각 칸을 빈 글로 덮어 원천과 다르게 읽혔다(나란히 쓰기 다름 row, 2026-12-18)
   */
  const createdOf = (created: string | undefined, values: Readonly<Record<string, unknown>> | undefined, parent: string | null | undefined): string => {
    if (created) return created;
    const up = parent ? view.byId(parent) ?? view.byStoreId(parent) : undefined;
    const name = (((up?.body as Partial<DocHeadBody> | undefined)?.fields ?? []) as readonly DocField[]).find((f) => f.type === "created_time")?.name;
    const v = name ? values?.[name] : undefined;
    return typeof v === "string" ? v : "";
  };
  if (i.kind === DOC_KIND || i.kind === MEMORY_BOOK_KIND) {
    const h = i.body as Partial<DocHeadBody> & { intro?: string; created?: string };
    return {
      id: i.id, parent: h.parent ?? null, title: i.line, body: (i.kind === MEMORY_BOOK_KIND ? h.intro : h.body) ?? "", revision: h.revision ?? 0,
      created: createdOf(h.created, h.row, h.parent), order: orderText(h.order), ...(h.fields ? { fields: h.fields.map(defOfField) } : {}), ...(h.rowKind ? { rows: h.rowKind } : {}), values: { ...h.row },
    };
  }
  if (i.kind === MEMORY_ITEM_KIND) {
    const b = i.body as unknown as MemBody;
    if (!i.scope) throw new Error(`메모리 항목 ${i.id}에 책(범위)이 없어요`);
    return { id: i.id, parent: i.scope, title: i.line, body: b.body ?? "", revision: b.revision ?? 0, created: createdOf(b.created, b.values, i.scope), order: orderText(b.order), values: { ...b.values } };
  }
  if (isIntentKind(i.kind)) {
    const b = i.body as { text: string; row?: IntentRow; created?: string };
    if (!b.row) return null;
    const values = { ...intentValues(i), ...linkValues(i, "intent", view) };
    return { id: b.row.id, parent: b.row.doc, title: i.line, body: b.text, revision: b.row.revision, created: createdOf(b.created, b.row.values, b.row.doc), order: orderText(b.row.order), values };
  }
  if (isRowKind(i.kind)) {
    const b = i.body as unknown as RowBody & { created?: string };
    return { id: i.id, parent: b.doc, title: i.line, body: b.body, revision: b.revision, created: createdOf(b.created, b.values, b.doc), order: orderText(b.order), ...(isRetired(b) ? { retired: true as const } : {}), values: { ...b.values, ...linkValues(i, i.kind, view) } };
  }
  return null;
}

/** 받은 행 종류 글 → 행 종류. 모르는 말은 짐작하지 않고 멈춘다(@intent principle:data.fail-loudly@1) */
function headRowsOf(rows: string | undefined): HeadRows | undefined {
  if (rows === undefined) return undefined;
  if ((HEAD_ROWS as readonly string[]).includes(rows)) return rows as HeadRows;
  throw new Error(`행 종류 ${rows}를 몰라요(${HEAD_ROWS.join("·")} 가운데 하나)`);
}

/** 저장 문서를 둘 자리: 위 데이터베이스 머리 항목(없으면 맨 위 문서)과 그 행 종류 */
const rowKindOf = (up: ItemOut | undefined): HeadRows | undefined => (up ? (up.body as Partial<DocHeadBody>).rowKind ?? (up.kind === MEMORY_BOOK_KIND ? "memory" : undefined) : undefined);

/** 관계 칸 값(원천 id 목록) → 관계 줄(가리킨 항목 id). neuron에 없는 원천 id는 그대로 둔다(행 종류는 원천 id가 항목 id다) */
function linksOfValue(name: string, v: unknown, view: ItemsView, intentOnly: boolean, self: string): StoreLink[] {
  const ids = Array.isArray(v) ? v : [];
  return ids.map((x) => {
    const t = view.byStoreId(String(x));
    if (!t && intentOnly) throw new Error(`${self}의 "${name}"이 가리킨 행 ${String(x)}의 의도를 neuron에서 몰라요`);
    return { name, to: t ? t.id : String(x) };
  });
}

/**
 * 저장 문서 → 항목과 나가는 관계 줄(엔진이 만들거나 고친 뒤). before는 같은 문서의 지금 항목(없으면 새 문서), up은 위 데이터베이스 머리 항목.
 * 이 길이 쓰지 않는 몸 칸(사본 자리·expires 등)은 둔다. 새 행의 종류는 위 머리의 행 종류에서 고르고, 그것이 없으면 짐작하지 않고 멈춘다
 */
export function itemOfStoreDoc(d: StoreDoc, up: ItemOut | undefined, before: ItemOut | undefined, view: ItemsView): { item: ItemOut; links: StoreLink[] | null } {
  const order = orderNumber(d.order);
  const created = d.created ? { created: d.created } : {};
  const upFields = ((up?.body as Partial<DocHeadBody> | undefined)?.fields ?? []) as readonly DocField[];
  const relations = new Set(upFields.filter((f) => f.type === "relation").map((f) => f.name));
  const createdField = upFields.find((f) => f.type === "created_time")?.name;
  const rowKind = before && !(before.kind === DOC_KIND || before.kind === MEMORY_BOOK_KIND) ? kindOfItem(before) : rowKindOf(up);
  if (!before || before.kind === DOC_KIND || before.kind === MEMORY_BOOK_KIND) {
    if (!before && d.parent !== null && up && rowKind && rowKind !== "doc") return rowItem(rowKind);
    const kept = (before?.body ?? {}) as Record<string, unknown>;
    const memoryBook = before?.kind === MEMORY_BOOK_KIND;
    // 행 종류: 이미 둔 것, 없으면 데이터베이스가 될 때 받은 것(d.rows), 그것도 없으면 메모리 책은 memory·나머지는 일반 행
    const fields = d.fields ? { fields: d.fields.map(fieldOfDef), rowKind: (kept.rowKind as HeadRows | undefined) ?? headRowsOf(d.rows) ?? (memoryBook ? "memory" : "row") } : {};
    // row도 뺀다: 받은 값이 모두 비면 옛 행 값이 남지 않게
    const { body: _b, intro: _i, row: _r, ...rest } = kept;
    const head = {
      ...rest, revision: d.revision, ...(memoryBook ? { intro: d.body } : { body: d.body }), ...fields, ...created,
      parent: d.parent, ...(Object.keys(d.values).length ? { row: d.values as Record<string, string | number> } : {}), ...(order !== undefined ? { order } : {}),
    };
    return { item: { id: d.id, kind: memoryBook ? MEMORY_BOOK_KIND : DOC_KIND, line: d.title, body: head, ...(before?.scope !== undefined ? { scope: before.scope } : {}) }, links: null };
  }
  return rowItem(rowKind!);

  function rowItem(kind: HeadRows): { item: ItemOut; links: StoreLink[] | null } {
    if (kind === "memory") {
      const kept = (before?.body ?? { expires: null }) as Record<string, unknown>;
      const values = { ...d.values, ...(createdField && d.created ? { [createdField]: d.created } : {}) };
      return { item: { id: d.id, kind: MEMORY_ITEM_KIND, line: d.title, body: { ...kept, values, order: order ?? 0, body: d.body, revision: d.revision, ...created }, scope: d.parent }, links: null };
    }
    if (kind === "intent") {
      const id = d.values.id, k = kindOfLabel(d.values["종류"]), version = d.values["판"];
      if (typeof id !== "string") throw new Error(`${String(d.parent)}의 행 ${d.id}에 의도 id가 없어요`);
      if (before && before.id !== id) throw new Error(`행 ${d.id}의 의도 id를 ${before.id}에서 ${id}로 바꾸지 않아요(의도 id는 고정이에요)`);
      if (!k) throw new Error(`${id}의 종류를 몰라요: ${String(d.values["종류"])}`);
      if (typeof version !== "number") throw new Error(`${id}에 판이 없어요`);
      // 새 의도의 id는 종류로 시작한다: 있던 옛 id(OLD_ID_PREFIXES)는 고칠 수 있고 새로 생기지만 않는다
      if (!before && !id.startsWith(`${k}:`)) throw new Error(`새 의도 id ${id}는 종류 ${k}로 시작해야 해요(${k}:<이름>)`);
      const attrs: Record<string, string> = {}, rest: Record<string, string | number> = {}, links: StoreLink[] = [];
      for (const [name, v] of Object.entries(d.values)) {
        if (name === "id" || name === "종류" || name === "판") continue;
        if (relations.has(name) || Array.isArray(v)) links.push(...linksOfValue(name, v, view, true, id));
        else if (ATTR_NAMES.includes(name)) { if (v !== "" && v !== null && v !== undefined) attrs[name] = String(v); }
        else rest[name] = v as string | number;
      }
      const { attrs: _a, row: _r, ...kept } = (before?.body ?? {}) as Record<string, unknown>;
      const row: IntentRow = { doc: d.parent!, id: d.id, revision: d.revision, order: order ?? 0, values: rest };
      return { item: { id, kind: k, line: d.title, body: { ...kept, version, text: d.body, ...(Object.keys(attrs).length ? { attrs } : {}), row, ...created } }, links };
    }
    if (kind === "doc") throw new Error(`${String(d.parent)}의 행은 아래 문서 머리예요: 행 종류 doc은 머리로 둬요`);
    const ref = TEXT_REFS[kind];
    const values: Record<string, string | number> = {}, links: StoreLink[] = [];
    for (const [name, v] of Object.entries(d.values)) {
      if (relations.has(name) || Array.isArray(v)) links.push(...linksOfValue(name, v, view, false, d.id));
      else if (ref && name === ref.field) {
        const byTitle = new Map(view.rowsOf(d.parent!).map((r) => [r.line.trim(), r.id] as const));
        const to = ref.to(String(v), byTitle);
        if (to) links.push(...to.map((x) => ({ name, to: x })));
        else values[name] = v as string | number;
      } else values[name] = v as string | number;
    }
    const kept = (before?.body ?? {}) as Record<string, unknown>;
    const body: RowBody & { created?: string } = { ...kept, doc: d.parent!, body: d.body, revision: d.revision, values, ...(order !== undefined ? { order } : {}), ...created };
    return { item: { id: d.id, kind, line: d.title, body }, links };
  }
}

function kindOfItem(i: ItemOut): HeadRows {
  if (i.kind === MEMORY_ITEM_KIND) return "memory";
  if (isIntentKind(i.kind)) return "intent";
  if (isRowKind(i.kind)) return i.kind;
  throw new Error(`항목 ${i.id}의 종류 ${i.kind}는 원천 문서가 아니에요`);
}


/**
 * 항목 저장의 포트(서버가 조직 항목 위에 짓는다): 저장 문서 id·위 문서로 항목을 찾고, 항목 하나와 그 관계 줄을 쓴다(links null이면 관계 줄은 그대로).
 * 쓰기의 판정(누가 닿나·번호 책 경계·바뀐 기록)은 포트의 put이 항목 쓰기와 같은 함수로 한다. tx는 쓰기 요청 하나를 감싸는 잠금이다
 */
export type ItemsPort = {
  item(id: string): Promise<ItemOut | undefined>;
  byStoreId(id: string): Promise<ItemOut | undefined>;
  /** 여러 id를 한 번에(item 여럿과 같다, 없는 id는 빠진다): 관계가 가리킨 항목을 하나씩 읽으면 읽기 한 번에 질의가 95번 들었다(운영 op=read 1초 넘음, 2026-12-24) */
  itemsOf(ids: readonly string[]): Promise<ItemOut[]>;
  /** 여러 원천 id를 한 번에(byStoreId 여럿과 같다: 항목 id가 맞는 것이 먼저, 없는 id는 빠진다) */
  byStoreIds(ids: readonly string[]): Promise<ItemOut[]>;
  /** 위 문서가 parent인 항목들(머리의 parent, 행의 doc, 의도의 row.doc, 메모리의 범위) */
  under(parent: string): Promise<ItemOut[]>;
  /** 문서인 항목 모두(엔진의 all) */
  docs(): Promise<ItemOut[]>;
  links(from: readonly string[]): Promise<LinkOut[]>;
  put(item: ItemOut, links: readonly StoreLink[] | null): Promise<void>;
  /** 이 항목을 그 범위 그대로 쓸 수 있나: put과 같은 판정이다(서버가 판정한다) */
  writable(item: ItemOut): Promise<boolean>;
  tx<T>(work: () => Promise<T>): Promise<T>;
};

/** 항목의 위 문서(저장 문서 id): 메모리는 범위(책), 의도는 원천 행 자리의 doc, 행은 몸의 doc, 머리는 몸의 parent */
function parentOfItem(i: ItemOut): string | null {
  const b = (i.body ?? {}) as { parent?: string | null; doc?: string; row?: { doc?: string } };
  if (i.kind === MEMORY_ITEM_KIND) return i.scope ?? null;
  return (isIntentKind(i.kind) ? b.row?.doc : undefined) ?? b.doc ?? b.parent ?? null;
}

const NO_VIEW: ItemsView = { byId: () => undefined, byStoreId: () => undefined, linksFrom: () => [], rowsOf: () => [] };

/** 항목 위의 문서 저장(엔진 storeAnswer가 본다): 읽을 때마다 항목을 저장 문서로 짓고, 쓸 때 되돌려 포트로 쓴다. 새 문서의 차례는 형제 가운데 가장 큰 것 다음이다 */
export function neuronDocStore(port: ItemsPort, place: string): DocStore {
  // 찾기는 모두 Map으로 한다: 배열을 훑으면 행·관계 줄 수의 곱이라, 3천 행 데이터베이스 하나를 읽는 데 질의 7번에 400ms가 들었다(운영 op=read 1초 넘음, 2026-12-23)
  const viewOf = async (items: readonly ItemOut[]): Promise<ItemsView> => {
    const links = await port.links(items.map((i) => i.id));
    const byId = new Map<string, ItemOut>(), byStore = new Map<string, ItemOut>();
    // 같은 id가 둘이면 앞의 것(옛 find와 같다)
    const keep = (i: ItemOut) => { if (!byId.has(i.id)) byId.set(i.id, i); const s = storeIdOf(i); if (!byStore.has(s)) byStore.set(s, i); };
    for (const i of items) keep(i);
    // 가리킨 항목과 위 데이터베이스 머리는 모아서 한 번씩 읽는다(하나씩 읽으면 질의 수가 관계 수만큼 는다)
    const targets = [...new Set(links.map((l) => l.to).filter((id) => !byId.has(id)))];
    for (const t of targets.length ? await port.itemsOf(targets) : []) keep(t);
    // 위 데이터베이스 머리도 본다: 만든 때를 칸 값에만 둔 항목은 머리의 created_time 칸 이름으로 찾는다(storeDocOfItem의 createdOf)
    const inItems = new Set(items.map(storeIdOf)), asked = new Set(targets);
    const parents = [...new Set(items.map(parentOfItem))].filter((p): p is string => !!p && !inItems.has(p) && !asked.has(p));
    for (const t of parents.length ? await port.byStoreIds(parents) : []) keep(t);
    const from = new Map<string, LinkOut[]>();
    for (const l of links) { const f = from.get(l.from); if (f) f.push(l); else from.set(l.from, [l]); }
    return {
      byId: (id) => byId.get(id),
      byStoreId: (id) => byStore.get(id),
      linksFrom: (id) => from.get(id) ?? [],
      rowsOf: () => [],
    };
  };
  const docsOf = async (items: readonly ItemOut[]) => {
    const view = await viewOf(items);
    return items.map((i) => storeDocOfItem(i, view)).filter((d): d is StoreDoc => d !== null).sort((a, b) => (a.order + "\u0000" + a.id < b.order + "\u0000" + b.id ? -1 : 1));
  };
  return {
    name: "neuron 원천",
    place,
    load: async (id) => {
      const i = await port.byStoreId(id);
      return i ? ((await docsOf([i]))[0] ?? null) : null;
    },
    // 관계 줄 없이 같은 함수로 짓는다: 어느 항목이 문서인가와 위 문서는 load와 같다
    head: async (id) => {
      const i = await port.byStoreId(id);
      const d = i ? storeDocOfItem(i, NO_VIEW) : null;
      return d && { id: d.id, parent: d.parent };
    },
    loadMany: async (ids) => (ids.length ? docsOf(await port.byStoreIds(ids)) : []),
    kids: async (id) => docsOf(await port.under(id)),
    all: async () => docsOf(await port.docs()),
    save: async (d) => {
      const before = await port.byStoreId(d.id);
      const up = d.parent ? await port.byStoreId(d.parent) : undefined;
      const sibs = d.parent ? await port.under(d.parent) : [];
      let doc = d;
      // 엔진이 지은 새 차례(만든 때 글)는 neuron의 숫자 차례가 아니다: 형제 가운데 가장 큰 차례 다음으로 둔다
      if (!before && orderNumber(d.order) === undefined) {
        const view = await viewOf(sibs);
        const top = sibs.map((s) => orderNumber(storeDocOfItem(s, view)?.order ?? "")).reduce<number>((m, n) => (n !== undefined && n > m ? n : m), -1);
        doc = { ...d, order: orderText(top + 1) };
      }
      const view = await viewOf(before ? [before, ...sibs] : sibs);
      const full: ItemsView = { ...view, byStoreId: (id) => view.byStoreId(id), rowsOf: (p) => (p === d.parent ? sibs : []) };
      const linked = Object.values(doc.values).flatMap((v) => (Array.isArray(v) ? (v as unknown[]).map(String) : []));
      const extra = new Map<string, ItemOut>();
      for (const x of linked) if (!full.byStoreId(x)) { const t = await port.byStoreId(x); if (t) extra.set(x, t); }
      const { item, links } = itemOfStoreDoc(doc, up, before, { ...full, byStoreId: (id) => full.byStoreId(id) ?? extra.get(id) });
      await port.put(item, links);
    },
    writable: async (id) => {
      const i = await port.byStoreId(id);
      return i ? port.writable(i) : false;
    },
    tx: (work) => port.tx(work),
  };
}
