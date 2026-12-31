/**
 * 문서 저장 원천의 한 엔진(storeAnswer)과 저장 종류를 잇는 길(storeSendOf·storeWireOf). 저장 종류(파일 file-wire·SQL sql-wire·바깥 종류)는 제 파일에 저장 짓기 하나만 둔다.
 * 문서 하나는 { id, parent, title, body, revision, created, order, fields?, values }이고, 데이터베이스는 칸 정의(fields)를 가진 문서, 그 아래 문서(parent가 그 데이터베이스)가 행이다.
 * 칸 id·선택지 id는 이름 그대로다(읽는 쪽 memoryFieldsOf·memoryRowsOf가 같은 모양으로 읽는다). 요청(op)의 뜻·검사·답 모양은 엔진 하나가 정하고, 저장은 읽기(load·kids·all)·쓰기(save)·거래(tx)만 한다.
 * 입구 스크립트(session.mjs·agent.mjs)가 이 함수들을 글로 옮겨 싣고(그 종류의 저장 짓기·엔진만), 꾸러미의 어댑터(store-source)도 같은 보내기로 읽고 쓴다(구현은 하나).
 * 옮겨 실은 글은 다른 모듈에서 가져온 이름을 부르지 못해(embedFunctions), 저장 종류는 엔진을 부르지 않는 저장 짓기(StoreOf: 닿는 곳 → DocStore) 하나만 주고,
 * 엔진을 부르는 보내기는 storeSendOf가 그 짓기의 이름으로 짓는다. 그래서 새 저장 종류는 이 파일을 고치지 않는다(조정 전화 대화 76bf7680a066959c2b71 차례 37).
 * 틀이 함께 내는 파일·SQL 저장(fileStore·sqlStore)도 같은 길이다
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1 principle:data.no-loss@2 principle:code.one-engine@1
 */
import type { NewRow, SourceWire, WireAnswer, WireAt, WireField } from "../../contracts/source";

/** 문서 저장 원천 요청 하나: 할 일(op)과 그 인자. 이 파일과 꾸러미의 문서 저장 어댑터만 속을 본다 */
export type StoreCall = { op: string; [k: string]: unknown };
/** 칸 더하기에 싣는 칸(세우기가 고유·줄지 않음까지 준다) */
export type StoreField = WireField & { unique?: boolean; noDecrease?: boolean };
/** 저장에 둔 칸 하나 */
export type StoreFieldDef = { name: string; type: string; required?: boolean; unique?: boolean; noDecrease?: boolean; options?: string[]; target?: string };
/** 저장에 둔 문서 하나. retired는 저장이 지우지 않고 걷어 둔 행(contracts DocRow의 retired): 엔진은 읽은 답에 싣기만 하고 뜻은 읽는 쪽이 정한다. rows는 데이터베이스의 행 하나가 무엇인가(칸을 처음 둘 때 받은 것, contracts RowsAre): 행마다 따로 짓는 저장(neuron)만 쓰고 나머지는 그대로 둔다 */
export type StoreDoc = { id: string; parent: string | null; title: string; body: string; revision: number; created: string; order: string; fields?: StoreFieldDef[]; rows?: string; retired?: true; values: Record<string, unknown> };
/**
 * 엔진이 보는 저장: 이름(알림 글)·자리, 읽기·쓰기, 쓰기 요청 하나를 감싸는 거래(그 안의 읽고 고쳐 쓰기에 다른 세션이 끼지 않는다).
 * 엔진은 load에 id 모양(storeRefOk)을 본 뒤에만 id를 준다. 닿지 못함·거절은 { wire: WireAnswer }를 던져 뜻 그대로 돌려준다(그 밖의 던짐은 까닭 글이 된다).
 * 거래가 다른 세션을 막지 못하는 저장(잠금이 없는 바깥 종류)은 그 한계와 겹침을 알아채는 길을 계약 글(docs/source-adapter.md 종류 표)에 적는다
 */
export type DocStore = {
  readonly name: string;
  readonly place: string;
  load(id: string): StoreDoc | null | Promise<StoreDoc | null>;
  /** 여러 문서를 한 번에(있는 것만, 차례는 모른다): 둘 수 있는 저장만. 없으면 엔진이 load를 하나씩 부른다 */
  loadMany?(ids: readonly string[]): Promise<StoreDoc[]>;
  kids(id: string): StoreDoc[] | Promise<StoreDoc[]>;
  all(): StoreDoc[] | Promise<StoreDoc[]>;
  save(d: StoreDoc): void | Promise<void>;
  /** 문서 하나의 id와 위 문서만(load와 같은 문서, 관계·값은 짓지 않는다): 둘 수 있는 저장만. 없으면 엔진이 load로 읽는다 */
  head?(id: string): Promise<Pick<StoreDoc, "id" | "parent"> | null>;
  /** 문서 하나를 쓸 수 있나(행마다 권한이 있는 저장만, 없으면 묻지 않는다: 행마다의 권한이 없는 저장은 보이면 쓸 수 있다) */
  writable?(id: string): Promise<boolean>;
  tx(work: () => Promise<WireAnswer>): Promise<WireAnswer>;
};

/** 원천 자리 id 모양(contracts/source isSourceRef와 같은 글: 옮겨 실은 함수라 가져오지 않는다, 시험이 둘을 맞대 본다). 폴더 밖 길(../)도 여기서 막힌다 */
export function storeRefOk(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(id);
}

/**
 * 요청 하나를 저장 위에서 한다(엔진, 저장 종류를 모른다). 없는 자리·틀린 값은 { error }(던지지 않는다). 쓰기 요청은 저장의 거래 하나 안에서 한다
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2 principle:code.one-implementation@1
 */
export async function storeAnswer(store: DocStore, call: StoreCall): Promise<WireAnswer> {
  type Field = StoreFieldDef;
  type Doc = StoreDoc;
  // 글(text)은 싣지 않는다: 이 저장들의 답은 모두 json으로 읽고, 큰 데이터베이스(4.6MB)를 읽을 때마다 버릴 글을 짓는 데 엔진 시간의 절반이 들었다(2026-12-31)
  const ok = (json: unknown): WireAnswer => ({ json });
  const fail = (error: string): WireAnswer => ({ error });
  const WRITES = ["add", "addDoc", "set", "setText", "append", "addFields", "addOptions"];
  // 읽기 요청 하나 안에서는 같은 문서를 한 번만 읽는다: read가 관계 값마다 그 행과 위 데이터베이스를 다시 읽어 메모리 책 하나에 저장을 189번 불렀다
  // (neuron POST /v1/store 1초 넘음, 2026-12-20). 쓰기 요청은 쓴 뒤 다시 읽는 것이 새 값을 봐야 해서 담아 두지 않는다
  const seen = WRITES.includes(call.op) ? null : new Map<string, Promise<Doc | null>>();
  const load = (id: unknown): Promise<Doc | null> => {
    if (!storeRefOk(id)) return Promise.resolve(null);
    const had = seen?.get(id);
    if (had) return had;
    const p = Promise.resolve(store.load(id));
    seen?.set(id, p);
    return p;
  };
  /** 아직 읽지 않은 문서들을 저장이 한 번에 읽게 한다(loadMany가 있을 때만): 그 뒤의 load는 담아 둔 것을 쓴다. 없는 문서는 null로 담는다 */
  const preload = async (ids: readonly string[]) => {
    const want = [...new Set(ids)].filter((id) => storeRefOk(id) && !seen?.has(id));
    if (!seen || !store.loadMany || !want.length) return;
    const got = new Map((await store.loadMany(want)).map((d) => [d.id, d] as const));
    for (const id of want) seen.set(id, Promise.resolve(got.get(id) ?? null));
  };
  const kids = async (id: string) => await store.kids(id);
  // 행의 짧은 이름은 id 앞 8자다(세션 메모리의 bundle·--replaces): 앞 8자가 겹치지 않게 id는 무작위 uuid로 짓고, 만든 차례는 order에 따로 둔다
  const newId = () => (globalThis as { crypto: { randomUUID(): string } }).crypto.randomUUID();
  const newOrder = () => {
    const g = globalThis as { __dnaFileSeq?: number };
    g.__dnaFileSeq = (g.__dnaFileSeq ?? 0) + 1;
    return Date.now().toString(36).padStart(9, "0") + "-" + process.pid.toString(36).padStart(5, "0") + "-" + g.__dnaFileSeq.toString(36).padStart(6, "0");
  };
  const missing = (what: string, id: unknown) => fail(what + " " + String(id) + "이 없어요(" + store.name + " " + store.place + ")");
  /** 원천 포트가 보는 부모 문서: 공간(부모 없는 문서)은 문서가 아니라 그 맨 위 문서의 부모는 없다(기본 원천의 공간 맨 위 문서와 같다) */
  const docParent = (d: Doc, up: Doc | null): string | null => (up && up.parent !== null ? up.id : null);
  /** 행의 칸 값(칸 이름 → 값): 생성시각 칸은 만든 때로 채운다 */
  const valuesOf = (d: Doc, fields: readonly Field[]) => {
    const out: Record<string, unknown> = { ...d.values };
    for (const f of fields) if (f.type === "created_time") out[f.name] = d.created;
    return out;
  };
  /** 칸 정의(읽는 쪽 모양: 칸 id·선택지 id는 이름) */
  const defOf = (f: Field) => ({ id: f.name, name: f.name, type: f.type, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease, options: (f.options ?? []).map((o) => ({ id: o, name: o })), ...(f.target ? { target: f.target } : {}) });
  /** 넣을 값을 칸에 맞춰 본다: 없는 칸·없는 선택지·겹치는 고유 값은 까닭(짐작해 고치지 않는다). null은 그 칸을 비운다 */
  const checked = async (db: Doc, values: Readonly<Record<string, unknown>>, self?: string): Promise<{ ok: true; values: Record<string, unknown> } | { ok: false; error: string }> => {
    const fields = db.fields ?? [];
    const out: Record<string, unknown> = {};
    for (const [name, v] of Object.entries(values)) {
      const f = fields.find((x) => x.name === name);
      if (!f) return { ok: false, error: "데이터베이스 " + db.id + "에 칸 \"" + name + "\"이 없어요" };
      if (f.type === "created_time") return { ok: false, error: "칸 \"" + name + "\"은 만든 때라 쓰지 않아요" };
      if (v === null || v === undefined) { out[name] = null; continue; }
      if (f.type === "select" && !(f.options ?? []).includes(String(v))) return { ok: false, error: "칸 \"" + name + "\"에 선택지 \"" + String(v) + "\"이 없어요" };
      if (f.type === "relation") {
        const ids = Array.isArray(v) ? v : [v];
        if (!ids.every((x) => typeof x === "string")) return { ok: false, error: "칸 \"" + name + "\"(관계)은 행 id 목록이에요" };
        out[name] = ids;
        continue;
      }
      if (f.unique && (await kids(db.id)).some((r) => r.id !== self && r.values[name] === v)) return { ok: false, error: "칸 \"" + name + "\"은 고유한데 \"" + String(v) + "\"인 행이 이미 있어요" };
      out[name] = v;
    }
    return { ok: true, values: out };
  };
  const merge = (to: Record<string, unknown>, add: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(add)) if (v === null) delete to[k]; else to[k] = v;
  };
  const make = async (parent: string | null, title: string, body: string, values: Record<string, unknown>, id?: string, created?: string): Promise<Doc> => {
    const d: Doc = { id: id ?? newId(), parent, title, body, revision: 1, created: created ?? new Date().toISOString(), order: newOrder(), values };
    await store.save(d);
    return d;
  };
  const where = (d: Doc, w: unknown) => !w || typeof w !== "object" || Object.entries(w as Record<string, unknown>).every(([k, v]) => String(d.values[k] ?? "") === String(v));
  try {
    return WRITES.includes(call.op) ? await store.tx(() => answer(call)) : await answer(call);
  } catch (e) {
    const w = e && typeof e === "object" && "wire" in e ? (e as { wire: WireAnswer }).wire : null;
    return w ?? fail(store.name + " " + store.place + ": " + (e as Error).message);
  }

  async function answer(c: StoreCall): Promise<WireAnswer> {
    if (c.op === "doc") {
      const d = await load(c.ref);
      if (!d) return missing("문서", c.ref);
      const up = d.parent ? await load(d.parent) : null;
      return ok({ id: d.id, title: d.title, body: d.body, revision: d.revision, parent: docParent(d, up), editable: true, ...(d.fields ? { database: { fields: d.fields.map(defOf) } } : {}), ...(up?.fields ? { row: { databaseId: up.id, values: valuesOf(d, up.fields) } } : {}) });
    }
    if (c.op === "read") {
      // 꾸러미의 원천 포트(Source.read) 모양 그대로: 행 값은 칸 이름으로, 관계는 가리킨 행(제목과 그 행의 글·숫자 값, 한 겹)
      const d = await load(c.ref);
      if (!d) return missing("문서", c.ref);
      const up = d.parent ? await load(d.parent) : null;
      const scalar = (r: Doc, fields: readonly Field[]) => Object.fromEntries(Object.entries(valuesOf(r, fields)).filter(([, v]) => typeof v === "string" || typeof v === "number"));
      const children = await kids(d.id);
      // 관계는 거의 같은 데이터베이스의 행을 가리킨다: 이미 읽은 행은 다시 읽지 않는다
      for (const r of children) if (!seen?.has(r.id)) seen?.set(r.id, Promise.resolve(r));
      const base = { title: d.title, body: d.body, revision: d.revision, parent: docParent(d, up), children: children.map((x) => x.id), ...(up?.fields ? { row: scalar(d, up.fields) } : {}) };
      if (!d.fields) return ok(base);
      const fields = d.fields.map((f) => ({ name: f.name, type: f.type, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease, ...(f.type === "select" || f.type === "multi_select" ? { options: f.options ?? [] } : {}) }));
      if (c.rows === false) return ok({ ...base, fields, rows: [] });
      const named = async (r: Doc) => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(valuesOf(r, d.fields!))) {
          const f = d.fields!.find((x) => x.name === k);
          if (f?.type === "relation" && Array.isArray(v)) {
            const linked: unknown[] = [];
            for (const id of v as string[]) {
              const t = await load(id), tf = t?.parent ? (await load(t.parent))?.fields : undefined;
              linked.push(t ? { id, title: t.title, values: tf ? scalar(t, tf) : {} } : { id, title: "", values: {}, unread: { error: "행 " + id + "이 없어요" } });
            }
            out[k] = linked;
          } else if (typeof v === "string" || typeof v === "number") out[k] = v;
        }
        return out;
      };
      // 관계가 가리킨 행과 그 위 데이터베이스를 미리 모아 읽는다(행마다 하나씩 읽으면 저장 읽기가 관계 수만큼 는다)
      const relations = d.fields.filter((f) => f.type === "relation").map((f) => f.name);
      await preload(children.flatMap((r) => relations.flatMap((k) => (Array.isArray(r.values[k]) ? (r.values[k] as unknown[]).map(String) : []))));
      await preload((await Promise.all([...seen?.values() ?? []])).map((t) => t?.parent).filter((x): x is string => !!x));
      const rows: unknown[] = [];
      for (const r of children) rows.push({ id: r.id, title: r.title, body: r.body, revision: r.revision, values: await named(r), ...(r.retired ? { retired: true } : {}) });
      return ok({ ...base, fields, rows });
    }
    if (c.op === "add" || c.op === "addDoc") {
      const parent = c.op === "addDoc" ? (c.parent as string | null) : (c.ref as string);
      const up = parent === null ? null : await load(parent);
      if (parent !== null && !up) return missing("자리", parent);
      const row = (c.op === "add" ? c.row : { title: c.title, body: c.body }) as NewRow;
      // id를 주면 그 id로 만든다(나란히 쓰기: 정본이 정한 id를 그대로 받는다). 이미 있으면 덮지 않고 실패한다
      let given: string | undefined;
      if (c.id !== undefined) {
        if (!storeRefOk(c.id)) return fail("id 모양이 아니에요: " + String(c.id).slice(0, 140));
        if (await load(c.id)) return fail("문서 " + c.id + "가 이미 있어요");
        given = c.id;
      }
      // 만든 때도 정본이 정한 것을 그대로 받는다(나란히 쓰기: id와 함께만, 만든 때는 사실이라 그림자가 제 때로 새로 짓지 않는다)
      let born: string | undefined;
      if (c.created !== undefined) {
        if (given === undefined) return fail("만든 때(created)는 id와 함께만 줘요");
        if (typeof c.created !== "string" || Number.isNaN(Date.parse(c.created)) || new Date(c.created).toISOString() !== c.created) return fail("만든 때 모양이 아니에요(ISO 8601 UTC): " + String(c.created).slice(0, 60));
        born = c.created;
      }
      let values: Record<string, unknown> = {};
      if (row.values && Object.keys(row.values).length) {
        if (!up?.fields) return fail("자리 " + String(parent) + "는 데이터베이스가 아니라 칸 값을 받지 않아요");
        const v = await checked(up, row.values);
        if (!v.ok) return fail(v.error);
        values = Object.fromEntries(Object.entries(v.values).filter(([, x]) => x !== null));
      }
      return ok({ id: (await make(parent, String(row.title ?? ""), String(row.body ?? ""), values, given, born)).id });
    }
    if (c.op === "set" || c.op === "setText" || c.op === "append") {
      const d = await load(c.row);
      if (!d) return missing("행", c.row);
      if (c.op === "set") {
        const up = d.parent ? await load(d.parent) : null;
        if (!up?.fields) return fail("문서 " + d.id + "는 데이터베이스의 행이 아니에요");
        const v = await checked(up, c.values as Record<string, unknown>, d.id);
        if (!v.ok) return fail(v.error);
        merge(d.values, v.values);
      } else if (c.op === "setText") {
        if (typeof c.revision === "number" && c.revision !== d.revision) return fail("문서 " + d.id + "의 판이 " + d.revision + "이에요(읽은 판 " + c.revision + "): 다시 읽고 고쳐요");
        if (typeof c.title === "string") d.title = c.title;
        if (typeof c.body === "string") d.body = c.body;
      } else d.body = d.body ? d.body + "\n\n" + String(c.text) : String(c.text);
      d.revision++;
      await store.save(d);
      return ok({});
    }
    if (c.op === "addFields" || c.op === "addOptions") {
      const d = await load(c.ref);
      if (!d) return missing("자리", c.ref);
      // 행 종류는 데이터베이스가 될 때 한 번만 받는다: 이미 데이터베이스면 행의 뜻을 조용히 바꾸지 않는다
      if (!d.fields && typeof c.rows === "string") d.rows = c.rows;
      const fields = (d.fields ??= []);
      const want = (c.op === "addOptions" ? [{ name: c.field, options: c.names }] : c.fields) as (Partial<StoreField> & { name: string })[];
      for (const f of want) {
        const have = fields.find((x) => x.name === f.name);
        if (!have) {
          if (c.op === "addOptions") return fail("칸 \"" + f.name + "\"이 없어요");
          fields.push({ name: f.name, type: String(f.type), ...(f.required ? { required: true } : {}), ...(f.unique ? { unique: true } : {}), ...(f.noDecrease ? { noDecrease: true } : {}), ...(f.options ? { options: [...f.options] } : {}), ...(f.target ? { target: f.target } : {}) });
          continue;
        }
        if (f.type !== undefined && f.type !== have.type) return fail("칸 \"" + f.name + "\"은 " + have.type + "예요(" + f.type + "로 바꾸지 않아요)");
        for (const o of f.options ?? []) if (!(have.options ??= []).includes(o)) have.options.push(o);
        for (const k of ["required", "unique", "noDecrease"] as const) if (f[k]) have[k] = true;
        if (f.target && !have.target) have.target = f.target;
      }
      d.revision++;
      await store.save(d);
      return ok({});
    }
    if (c.op === "rows" || c.op === "page") {
      const db = await load(c.ref);
      if (!db) return missing("데이터베이스", c.ref);
      if (!db.fields) return fail("문서 " + db.id + "는 데이터베이스가 아니에요");
      const hit = (await kids(db.id)).filter((r) => where(r, c.where));
      if (c.op === "rows") return ok({ rows: hit.map((r) => ({ id: r.id, title: r.title })) });
      const from = Number(c.cursor ?? 0) || 0, limit = Number(c.limit) || 200, page = hit.slice(from, from + limit);
      return ok({ rows: page.map((r) => ({ id: r.id, title: r.title, body: r.body, revision: r.revision, values: valuesOf(r, db.fields!) })), ...(from + limit < hit.length ? { next: String(from + limit) } : {}) });
    }
    if (c.op === "all") return ok({ ids: (await store.all()).map((d) => d.id) });
    if (c.op === "space") {
      // 위로 걷기만 하니 머리만 읽는다: 문서마다 관계 줄까지 지어 질의 9번이 들었고, 몰림 때 이 할 일이 1초 넘음의 거의 모두였다(2026-12-29)
      const head = async (id: unknown): Promise<Pick<Doc, "id" | "parent"> | null> => (store.head && storeRefOk(id) ? store.head(id) : load(id));
      let d = await head(c.ref);
      if (!d) return missing("문서", c.ref);
      // 쓸 수 있나는 행마다 권한이 있는 저장만 답한다(그 저장의 쓰기와 같은 판정). 답이 없으면 받는 쪽은 보이면 쓸 수 있다고 읽는다
      const writable = store.writable ? await store.writable(d.id) : undefined;
      for (let i = 0; d.parent && i < 100; i++) { const up = await head(d.parent); if (!up) break; d = up; }
      return ok(writable === undefined ? { space: d.id } : { space: d.id, writable });
    }
    if (c.op === "proposals") return fail(store.name + "엔 따로 된 제안함이 없어요: 제안함은 neuron 집의 부분(데이터베이스)이에요");
    if (c.op === "brief") return fail(store.name + "은 그때 계산하는 글(지금 판)을 주지 않아요");
    if (c.op === "none") return fail(store.name + "은 키가 가리키는 공간을 알려 주지 않아요");
    return fail(store.name + "이 모르는 요청이에요: " + String(c.op));
  }
}

/** 문서 저장 원천에 보내기(그 종류의 보내기): 원천 길(SourceWire.send)과 같은 모양 */
export type StoreSend = (at: WireAt, call: StoreCall, waitMs: number) => Promise<WireAnswer>;
/**
 * 저장 짓기: 닿는 곳(주소·키·선언)과 기다림으로 그 종류의 저장(DocStore)을 짓는다. 엔진을 부르지 않는다.
 * 입구 스크립트에 이름으로 옮겨 실리니 이름 있는 함수(function 이름(…))로 두고, 다른 모듈에서 가져온 이름을 부르지 않는다. 짓지 못하면 { wire: WireAnswer }를 던진다
 */
export type StoreOf = (at: WireAt, waitMs: number) => DocStore | Promise<DocStore>;

/** 저장 짓기 하나로 요청 하나를 한다(모든 저장 종류의 보내기 몸, 입구 스크립트에도 옮겨 싣는다). 짓기가 { wire }를 던지면 그 뜻 그대로, 그 밖의 던짐은 까닭 글이다 */
export async function storeSendWith(storeOf: StoreOf, at: WireAt, call: StoreCall, waitMs: number): Promise<WireAnswer> {
  let store: DocStore;
  try { store = await storeOf(at, waitMs); } catch (e) {
    const w = e && typeof e === "object" && "wire" in e ? (e as { wire: WireAnswer }).wire : null;
    return w ?? { error: String((e as Error)?.message ?? e) };
  }
  return storeAnswer(store, call);
}

/**
 * 저장 짓기를 보내기로: 꾸러미 안에서는 그 짓기에 묶인 함수이고, 입구 스크립트에 옮겨 실을 글은 짓기의 이름(<짓기>Send)으로 storeSendWith를 부르는 한 줄이다.
 * 옮겨 실을 글이 가져온 이름을 부르지 않게 하는 길이라, 짓기는 이름 있는 함수여야 한다(아니면 여기서 멈춘다)
 */
export function storeSendOf(storeOf: StoreOf): StoreSend {
  if (!/^(async )?function [A-Za-z_$][\w$]*\s*\(/.test(String(storeOf))) throw new Error(`저장 짓기는 이름 있는 함수(function 이름(…))로 둬요: ${storeOf.name || "(이름 없음)"}`);
  const name = `${storeOf.name}Send`;
  const send = { [name]: (at: WireAt, call: StoreCall, waitMs: number) => storeSendWith(storeOf, at, call, waitMs) }[name]!;
  const text = `async function ${name}(at, call, waitMs) { return storeSendWith(${storeOf.name}, at, call, waitMs); }`;
  Object.defineProperty(send, "toString", { value: () => text });
  return send;
}

/** 요청 짓기·답 읽기(저장 종류를 모른다: 모든 저장 종류가 같이 쓴다) */
export function storeDocCall(ref: string): StoreCall {
  return { op: "doc", ref };
}
export function storeDocOf(json: unknown): { body?: string; revision?: number; editable?: boolean; fields?: string[]; fieldDefs?: unknown[] } {
  const d = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  const db = d.database && typeof d.database === "object" ? (d.database as { fields?: unknown }) : null;
  const fields = db && Array.isArray(db.fields) ? db.fields.map((x) => String((x as { name?: unknown })?.name ?? "").normalize("NFC")) : undefined;
  return {
    ...(typeof d.body === "string" ? { body: d.body } : {}),
    ...(typeof d.revision === "number" ? { revision: d.revision } : {}),
    ...(typeof d.editable === "boolean" ? { editable: d.editable } : {}),
    ...(fields ? { fields, fieldDefs: db!.fields as unknown[] } : {}),
  };
}
/** 넣기만(appendOnly)도 같은 길이다: 이 원천들엔 행마다의 권한이 없다 */
export function storeAddCall(ref: string, row: NewRow, _appendOnly?: boolean): StoreCall {
  return { op: "add", ref, row: { title: row.title, body: row.body ?? "", ...(row.values ? { values: row.values } : {}) } };
}
export function storeAddedOf(json: unknown): string | undefined {
  const id = json && typeof json === "object" ? (json as { id?: unknown }).id : undefined;
  return typeof id === "string" && id ? id : undefined;
}
export function storeSetCall(row: string, values: Readonly<Record<string, unknown>>): StoreCall {
  return { op: "set", row, values };
}
export function storeSetTextCall(row: string, t: { title?: string; body?: string; revision?: number }): StoreCall {
  return { op: "setText", row, ...t };
}
export function storeAppendCall(row: string, text: string): StoreCall {
  return { op: "append", row, text };
}
export function storeAddFieldsCall(ref: string, fields: readonly StoreField[], rows?: string): StoreCall {
  return { op: "addFields", ref, fields, ...(rows ? { rows } : {}) };
}
/**
 * 원천 길의 쓰기 요청(이름·인자) → 같은 쓰기의 문서 저장 요청(나란히 쓰기의 그림자 요청). 판(revision)은 싣지 않고(정본이 이미 봤다), 새 행은 정본이 정한 id를 싣는다(principle:data.fixed-ids).
 * 쓰기 요청이 아니거나 새 행인데 id가 없으면 null. 원천에 바로 쓰는 입구 스크립트가 옮겨 싣는다(같은 파일의 짓기만 부른다)
 * @intent principle:code.side-by-side@1 principle:data.fixed-ids@1
 */
export function storeCallOfWrite(name: string, args: readonly unknown[], id?: string): StoreCall | null {
  const ref = String(args[0] ?? "");
  if (name === "addCall") return id ? { ...storeAddCall(ref, args[1] as NewRow), id } : null;
  if (name === "setCall") return storeSetCall(ref, (args[1] ?? {}) as Readonly<Record<string, unknown>>);
  if (name === "setTextCall") {
    const t = (args[1] ?? {}) as { title?: string; body?: string };
    return storeSetTextCall(ref, { ...(t.title !== undefined ? { title: t.title } : {}), ...(t.body !== undefined ? { body: t.body } : {}) });
  }
  if (name === "appendCall") return storeAppendCall(ref, String(args[1] ?? ""));
  if (name === "addFieldsCall") return storeAddFieldsCall(ref, (args[1] ?? []) as readonly StoreField[]);
  return null;
}
export function storeRowsCall(ref: string, where: Readonly<Record<string, string>>): StoreCall {
  return { op: "rows", ref, where };
}
export function storeRowsOf(json: unknown): { id: string; title: string }[] | null {
  const rows = json && typeof json === "object" ? (json as { rows?: unknown }).rows : undefined;
  if (!Array.isArray(rows)) return null;
  return rows.filter((x) => x && typeof x === "object").map((x) => ({ id: String((x as { id?: unknown }).id ?? ""), title: String((x as { title?: unknown }).title ?? "") }));
}
export function storePageCall(ref: string, q: { where?: Readonly<Record<string, string>>; cursor?: string; limit: number }): StoreCall {
  return { op: "page", ref, limit: q.limit, ...(q.where ? { where: q.where } : {}), ...(q.cursor ? { cursor: q.cursor } : {}) };
}
export function storePageOf(json: unknown): { rows: unknown[]; next?: string } | null {
  const j = json && typeof json === "object" ? (json as { rows?: unknown; next?: unknown }) : {};
  if (!Array.isArray(j.rows)) return null;
  return { rows: j.rows, ...(typeof j.next === "string" && j.next ? { next: j.next } : {}) };
}
export function storeProposalsCall(ref: string): StoreCall {
  return { op: "proposals", ref };
}
/** 따로 된 제안함이 없다(제안함은 부분이라 행 찾기로 묻는다): 답이 와도 모양을 짐작하지 않는다 */
export function storeOpenOf(_json: unknown): { id: string; title: string }[] | null {
  return null;
}
export function storeBriefCall(path: string): StoreCall {
  return { op: "brief", path };
}
export function storeBriefOf(_json: unknown, _text: string | undefined): string | undefined {
  return undefined;
}

/** 꾸러미의 어댑터만 쓰는 요청(입구 스크립트는 싣지 않는다): 원천 포트 모양의 읽기, 맨 위(부모 없이)·아래 문서 만들기, 모든 문서, 문서의 맨 위 자리, 선택지 더하기 */
export const storeReadCall = (ref: string, rows: boolean): StoreCall => ({ op: "read", ref, rows });
export const storeAddDocCall = (parent: string | null, title: string, body: string): StoreCall => ({ op: "addDoc", parent, title, body });
export const storeAllCall = (): StoreCall => ({ op: "all" });
export const storeSpaceCall = (ref: string): StoreCall => ({ op: "space", ref });
export const storeAddOptionsCall = (ref: string, field: string, names: readonly string[]): StoreCall => ({ op: "addOptions", ref, field, names });

/** 문서 저장 길의 요청 짓기·답 읽기 묶음(종류마다 보내기·키·링크만 더해 SourceWire가 된다) */
export const STORE_CALLS = {
  docCall: storeDocCall,
  docOf: storeDocOf,
  addCall: storeAddCall,
  addedOf: storeAddedOf,
  setCall: storeSetCall,
  setTextCall: storeSetTextCall,
  appendCall: storeAppendCall,
  addFieldsCall: storeAddFieldsCall,
  rowsCall: storeRowsCall,
  rowsOf: storeRowsOf,
  pageCall: storePageCall,
  pageOf: storePageOf,
  proposalsCall: storeProposalsCall,
  openOf: storeOpenOf,
  briefCall: storeBriefCall,
  briefOf: storeBriefOf,
} as const;

/** 저장 종류 하나가 원천 길에 주는 것: 저장 짓기와 키·사람이 여는 자리(요청 짓기·답 읽기·엔진은 이 파일 하나다). 함수는 모두 이름 있는 함수로 옮겨 실리고, 스스로 완결된다(가져온 이름을 부르지 않는다) */
export type StoreWireParts = {
  readonly store: StoreOf;
  readonly keyNeeded: SourceWire["keyNeeded"];
  readonly unkeyedSay: SourceWire["unkeyedSay"];
  readonly docLink: SourceWire["docLink"];
};
/** 저장 종류 하나의 원천 길(SourceWire): 보내기는 storeSendOf가 짓고, 옮겨 실을 함수(uses)에 엔진과 그 종류의 짓기를 함께 둔다 */
export function storeWireOf(p: StoreWireParts): SourceWire {
  return {
    send: storeSendOf(p.store) as SourceWire["send"],
    keyNeeded: p.keyNeeded,
    unkeyedSay: p.unkeyedSay,
    ...STORE_CALLS,
    docLink: p.docLink,
    uses: [storeAnswer, storeRefOk, storeSendWith, p.store],
  };
}
