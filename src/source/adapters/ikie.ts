/**
 * 원천 포트(Source)를 ikie 공개 API로(HTTP, fetch): 문서 읽기(키 문서 읽기 길과 행을 한 번에 받는 길)와 행·칸·문서 쓰기. ikie의 길·답 모양·칸 입력은 이 어댑터만 안다.
 * 비밀은 조립 지점이 넘긴다(여기서 환경 변수를 읽지 않는다). 옛 세 어댑터(httpDocSource·httpSourceWrites·httpFeedbackInbox)의 HTTP를 하나로 모았고, 그 이름들은 이것의 보기다
 * 쓰기 요청(행 넣기·칸 값·제목·글·칸 더하기)은 ikie 원천 길(ikie-wire)로 짓는다: 입구 스크립트가 옮겨 싣는 것과 같은 함수다. 덧붙이기도 같은 길이고, 문서 만들기만 여기서 짓는다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-implementation@1 principle:code.one-engine@1
 */
import { blockedSay, causeOf, CONCURRENCY, type DocField, type DocRow, type DocValue, type FieldDef, getRetry, jsonOf, limiter, type ReadFailure, type Result, ROWS_PAGE, type Source } from "../frame";
import { ikieAddCall, ikieAddedOf, ikieAddFieldsCall, ikieSetCall, ikieSetTextCall, ikieAppendCall, type IkieCall } from "./ikie-wire";
import { ikieRevisions, type IkieRevisions } from "./ikie-revisions";

/**
 * ikie의 읽는 길: GET {origin}{docPath의 {id}}, 머리글 {header}: 키. 답은 { body, revision }.
 * rowsPath: 데이터베이스({id})의 행을 본문·판·칸 값과 함께 쪽으로 한 번에 읽는 길(있으면 행마다 요청하지 않는다). limit·cursor를 붙이고, 답은 { rows: [{ id, title, body, revision, values, children? }], next? }
 * stampsPath: 문서들이 바뀌었나를 한 번에 묻는 길(Source.stamps). id를 하나씩 붙이고(STAMPS_PAGE개까지), 답은 { docs: [{ id, stamp, spaceId?, editable? }] }(stamp는 데이터베이스가 아니면 null, 못 읽는 문서는 빠진다)
 */
export type IkieReadPaths = { docPath: string; rowsPath?: string; stampsPath?: string; header: string };
/** ikie 원천 하나: 주소와 키(""이면 붙이지 않는다: 클라우드 세션은 네트워크 시크릿이 붙인다). read가 없으면 쓰기만 한다(읽으면 분명히 실패한다) */
export type IkieAt = { origin: string; key: string; read?: IkieReadPaths; /** 같은 원천에 함께 보내는 요청의 상한(키 정보 읽기와 나눠 쓴다) */ limit?: <T>(job: () => Promise<T>) => Promise<T>; /** 바뀌었나 묻는 길(키 정보와 나눠 쓴다). 없으면 stampsPath로 짓는다 */ revisions?: IkieRevisions };

/** 원천의 답(ikie 키 문서 읽기 모양): 글·판, 데이터베이스면 database.fields, 행이면 row.values(칸 id → 값), 하위 페이지 children */
type Field = Omit<DocField, "options"> & { id: string; options: { id: string; name: string }[] };
type Raw = { title?: unknown; body?: unknown; revision?: unknown; database?: { fields: Field[] }; row?: { databaseId: string; fields: Field[]; values: Record<string, unknown> }; children?: { id: string }[]; parentId?: unknown };

/** 쓰기의 시간 상한 */
const WRITE_TIMEOUT = 15_000;
/** 칸 정의 → 원천 길의 칸: 이름·종류·필수·선택지만(옛 쓰기 어댑터와 같은 몸). 고유·줄지 않음·관계 대상이 드는 칸은 SourceStore.addFields(세우기)가 둔다 */
const wireField = (f: FieldDef) => ({ name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.options ? { options: f.options } : {}) });

export function ikieHttpSource(at: IkieAt): Source {
  const { origin, key } = at;
  const cache = new Map<string, Promise<{ ok: true; d: Raw } | ({ ok: false } & ReadFailure)>>();
  const limit = at.limit ?? limiter(CONCURRENCY);
  const noRead = { ok: false as const, error: "이 원천은 읽는 길(docPath)을 받지 않았어요: 쓰기만 해요" };
  const paths: IkieReadPaths = at.read ?? { docPath: "", header: "" };
  const revs = at.revisions ?? (paths.stampsPath ? ikieRevisions({ origin, key, path: paths.stampsPath, header: paths.header, limit }) : undefined);
  const get = (id: string) => {
    if (!cache.has(id)) cache.set(id, limit(async () => {
      const r = await getRetry(`${origin}${paths.docPath.replace("{id}", encodeURIComponent(id))}`, key ? { [paths.header]: key } : {});
      if (r instanceof Error) return { ok: false as const, error: `연결 안 됨: ${r.message}`, cause: "network" as const };
      if (!r.ok) {
        const c = causeOf(r.status);
        const why = c.cause === "network" ? await blockedSay(r) : "";
        return { ok: false as const, error: `HTTP ${r.status}${why ? ` (${why})` : ""}`, ...c };
      }
      const j = await jsonOf(r);
      if (!j.ok) return { ok: false as const, error: j.error, cause: j.cause };
      const d = (j.d ?? {}) as Raw;
      return typeof d === "object" && typeof d.body === "string" && typeof d.revision === "number" ? { ok: true as const, d } : { ok: false as const, error: "답의 모양이 달라요({ body, revision })" };
    }));
    return cache.get(id)!;
  };
  /**
   * 한 번에 받는 길(rowsPath, {id}는 데이터베이스): 행마다 id·제목·본문·판·칸 값(칸 id → 값)을 쪽(next)으로 받아 행 읽기 캐시에 채운다.
   * 행마다 요청하던 것이 데이터베이스마다 한 번(행 200개마다 한 쪽)이 된다(2026-11-03 CI 요청 54번). 길이 없거나 답의 모양이 다르면 false(행마다 받는다)
   */
  const rowCache = new Map<string, ReturnType<typeof get>>();
  /** 행으로 읽기: 한 번에 받은 행이 있으면 그것, 없으면 문서 읽기 */
  const rowGet = (id: string) => rowCache.get(id) ?? get(id);
  const bulk = async (id: string, fields: Field[], fresh: boolean): Promise<boolean> => {
    let cursor: string | undefined;
    const rows: { id: string; title?: unknown; body?: unknown; revision?: unknown; values?: Record<string, unknown>; children?: { id: string }[] }[] = [];
    do {
      const u = new URL(`${origin}${paths.rowsPath!.replace("{id}", encodeURIComponent(id))}`);
      u.searchParams.set("limit", String(ROWS_PAGE));
      if (cursor) u.searchParams.set("cursor", cursor);
      const r = await limit(() => getRetry(u, key ? { [paths.header]: key } : {}));
      if (r instanceof Error || !r.ok) return false;
      const d = (await r.json().catch(() => null)) as { rows?: unknown; next?: unknown } | null;
      if (!d || !Array.isArray(d.rows)) return false;
      rows.push(...(d.rows as typeof rows));
      cursor = typeof d.next === "string" && d.next ? d.next : undefined;
    } while (cursor);
    // 본문·판이 없는 답(칸 값만 주는 길)은 쓰지 않는다: 사본과 지시 글이 행의 본문·판을 쓴다
    if (!rows.every((x) => typeof x.id === "string" && typeof x.body === "string" && typeof x.revision === "number" && x.values && typeof x.values === "object")) return false;
    // 행 캐시는 문서 캐시와 따로 둔다: 행이 그 자체로 데이터베이스일 수 있어서(프로젝트 DB의 부분) 행 모양을 문서 읽기에 돌려주면 칸을 잃는다
    for (const x of rows) if (fresh || !rowCache.has(x.id)) rowCache.set(x.id, Promise.resolve({ ok: true as const, d: { title: x.title, body: x.body, revision: x.revision, row: { databaseId: id, fields, values: x.values! }, children: x.children ?? [] } }));
    return true;
  };
  /** 칸 id → 이름, 선택지 id → 이름. scalar만이면 관계는 뺀다(가리킨 행의 값은 한 겹만) */
  const named = async (fields: readonly Field[], values: Record<string, unknown>, scalar: boolean) => {
    const out: Record<string, DocValue> = {};
    // 칸 이름은 NFC로 읽는다: macOS 셸 등에서 만든 칸 이름은 한글이 풀어 쓴 꼴(NFD)이라 같은 이름이 다르게 보인다(2026-11-03 칸 `옮긴 곳`)
    for (const f of fields.map((x) => ({ ...x, name: x.name.normalize("NFC") }))) {
      const v = values[f.id];
      if (v === undefined || v === null) continue;
      if (f.type === "select") out[f.name] = f.options.find((o) => o.id === v)?.name ?? String(v);
      else if (f.type === "relation") {
        // 가리킨 행을 못 읽으면 값을 비우되 까닭을 남긴다: 키가 못 보는 것(auth·404)과 원천이 늦은 것(network)을 읽는 쪽이 가른다
        if (!scalar && Array.isArray(v)) out[f.name] = await Promise.all(v.map(async (id: string) => {
          const t = await rowGet(id);
          if (!t.ok) return { id, title: "", values: {}, unread: { error: t.error, ...(t.cause ? { cause: t.cause } : {}) } };
          const row = t.d.row;
          return row ? { id, title: String(t.d.title ?? ""), values: (await named(row.fields, row.values, true)) as Record<string, string | number> } : { id, title: String(t.d.title ?? ""), values: {}, unread: { error: "데이터베이스의 행이 아니에요" } };
        }));
      }
      else if (typeof v === "string" || typeof v === "number") out[f.name] = v;
    }
    return out;
  };

  /**
   * 쓰기 하나(다시 보내지 않는다). short: 넣기 길과 덧붙이기의 실패 글(옛 제보 어댑터 모양 "HTTP 상태 답"), 아니면 "방법 길: HTTP 상태 답"
   */
  const send = async (method: string, path: string, body: unknown, short = false): Promise<{ ok: true; d: Record<string, unknown> } | { ok: false; error: string }> => {
    const r = await fetch(`${origin}${path}`, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WRITE_TIMEOUT) }).catch((e: Error) => e);
    if (r instanceof Error) return { ok: false, error: `연결 안 됨: ${r.message}` };
    if (!r.ok) { const t = await r.text().catch(() => ""); return { ok: false, error: short ? `HTTP ${r.status} ${t.slice(0, 200)}` : `${method} ${path}: HTTP ${r.status} ${t.slice(0, 300)}` }; }
    return { ok: true, d: ((await r.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
  };
  const call = (c: IkieCall, short = false) => send(c.method, c.path, c.body, short);
  const made = (r: Awaited<ReturnType<typeof send>>): Result<{ id: string }> => { if (!r.ok) return r; const id = ikieAddedOf(r.d); return id ? { ok: true, id } : { ok: false, error: "원천 답에 새 문서 id가 없어요" }; };
  const done = (r: Awaited<ReturnType<typeof send>>): Result<object> => (r.ok ? { ok: true } : r);
  const source: Source = {
    /** fresh: 이 실행에서 앞서 읽은 것(문서·행 캐시)을 쓰지 않고 원천에서 다시 받는다. 쓴 뒤 다시 읽어 사본을 고치는 길(intent-change)이 쓰기 전 값을 받지 않게(review F23) */
    async read(id, opts) {
      if (!at.read) return noRead;
      const fresh = opts?.fresh === true;
      if (fresh) cache.delete(id);
      const r = await get(id);
      if (!r.ok) return r;
      const { body, revision, database, children, parentId, title: t } = r.d as Raw & { body: string; revision: number; title?: unknown };
      const parent = parentId === null || typeof parentId === "string" ? { parent: parentId } : {};
      const title = typeof t === "string" ? { title: t } : {};
      const own = (r.d as Raw).row;
      const ownRow = own ? { row: (await named(own.fields, own.values, true)) as Record<string, string | number> } : {};
      if (!database) return { ok: true, body, revision, ...title, ...(children ? { children: children.map((c) => c.id) } : {}), ...parent, ...ownRow };
      const fields = database.fields.map(({ name, type, required, unique, noDecrease, options }) => ({ name: name.normalize("NFC"), type, required, unique, noDecrease, ...(type === "select" || type === "multi_select" ? { options: (options ?? []).map((o) => o.name) } : {}) }));
      // 칸만 읽어도 아래 자리(행) id는 준다: .dna 자리 검사가 프로젝트 DB의 행을 본다
      if (opts?.rows === false) return { ok: true, body, revision, ...title, fields, rows: [], ...(children ? { children: children.map((c) => c.id) } : {}), ...parent, ...ownRow };
      // 한 번에 받는 길이 있으면 데이터베이스의 행을 쪽마다 한 번에 받아 캐시에 채운다(행마다 요청하지 않는다). 못 쓰면 행마다 받는다
      const bulked = paths.rowsPath ? await bulk(id, database.fields, fresh) : false;
      // fresh면 이번에 한 번에 받은 행만 쓰고, 나머지는 문서 캐시를 비워 다시 받는다
      const rowOf = (rid: string) => {
        if (!fresh) return rowGet(rid);
        if (bulked && rowCache.has(rid)) return rowCache.get(rid)!;
        cache.delete(rid);
        return get(rid);
      };
      // 행은 같이 받는다(차례는 children 그대로). 하나라도 못 받으면 처음 못 받은 행을 알린다
      const got = await Promise.all((children ?? []).map(async (c) => ({ c, k: await rowOf(c.id) })));
      const bad = got.find((x) => !x.k.ok);
      if (bad && !bad.k.ok) return { ok: false, error: `행 ${bad.c.id}: ${bad.k.error}`, ...(bad.k.cause ? { cause: bad.k.cause } : {}) };
      const rows = (await Promise.all(got.map(async ({ c, k }): Promise<DocRow | null> => {
        if (!k.ok || k.d.row?.databaseId !== id) return null; // 칸 없는 하위 페이지
        return { id: c.id, title: String(k.d.title ?? ""), body: k.d.body as string, revision: k.d.revision as number, values: await named(k.d.row.fields, k.d.row.values, false) };
      }))).filter((x): x is DocRow => x !== null);
      // 행이 아니라 뺀 하위 페이지의 수: 행 0개가 "비었다"인지 "행 아닌 것만 있다"인지 읽는 쪽이 가른다
      const pages = got.length - rows.length;
      return { ok: true, body, revision, ...title, fields, rows, ...(pages ? { pages } : {}), ...parent, ...ownRow };
    },
    /** 바뀌었나(stampsPath, STAMPS_PAGE개씩 함께): 받은 쪽의 문서만 답에 둔다(못 받은 쪽·답에 없는 문서는 부르는 쪽이 다시 읽는다). 길이 없거나 하나도 못 받으면 undefined */
    async stamps(ids) {
      const got = revs ? await revs.ask(ids) : undefined;
      return got && new Map([...got].map(([id, r]) => [id, { stamp: r.stamp, ...(r.editable !== undefined ? { writable: r.editable } : {}), ...(r.spaceId !== undefined ? { space: r.spaceId || null } : {}) }]));
    },
    async rows(ref) {
      const d = await source.read(ref);
      if (!d.ok) return d;
      return d.rows ? { ok: true, rows: d.rows.map((x) => ({ id: x.id, title: x.title, body: x.body, values: x.values, revision: x.revision })) } : { ok: false, error: `${ref}는 데이터베이스가 아니에요` };
    },
    /** 넣기만(appendOnly)이면 넣기 길(POST /docs/{id}/children): 남의 함(neuron 제보함)에도 문서 하나 단위로 줄 수 있는 권한이다. 쓰기는 넣기를 품는다 */
    async add(ref, row, opts) {
      return made(await call(ikieAddCall(ref, row, opts?.appendOnly), opts?.appendOnly));
    },
    async set(row, values) { return done(await call(ikieSetCall(row, values))); },
    async setText(row, t) { return done(await call(ikieSetTextCall(row, t))); },
    async append(row, text) { return done(await call(ikieAppendCall(row, text), true)); },
    async addFields(ref, fields) { return done(await call(ikieAddFieldsCall(ref, fields.map(wireField)))); },
    async addDoc(parent, title, body) { return made(await send("POST", "/api/v1/docs", { parentId: parent, title, body })); },
  };
  return source;
}
