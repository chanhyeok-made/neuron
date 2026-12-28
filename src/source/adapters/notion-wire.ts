/**
 * Notion 원천 종류의 저장 짓기(notionStore)·키·가리키는 자리·키 묻는 길. 요청 짓기·답 읽기와 엔진은 틀의 문서 저장 길 하나이고(파일·SQL과 같은 뜻),
 * 이 파일은 틀의 문(src/frame.ts)에서 모양(DocStore·StoreDoc·KeyProbe)만 가져온다(조정 전화 대화 76bf7680a066959c2b71 차례 37: Notion PR의 틀 고침 0).
 * 키는 Notion 연결(integration) 토큰 하나라 그 연결에 공유된 쪽 전체에 닿는다(행마다의 권한이 없다, neuron이 만들지 않는다)
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:code.one-engine@1 principle:data.fail-loudly@1
 */
import type { DocStore, KeyProbe, StoreDoc, WireAnswer, WireAt } from "../frame";

/** 꾸러미가 Notion 원천에 기다리는 때(요청 하나·잠금): 훅은 제 기한을 준다. Notion은 연결 하나에 초당 3번 안팎만 받아 SQL보다 느리다 */
export const NOTION_WAIT_MS = 30_000;

/**
 * Notion 저장: 원천 쪽(자리의 쪽 id) 아래 neuron이 모양을 정한 장부 데이터베이스 하나("dna 장부")의 행 하나가 문서 하나다. 장부가 정본이고 Notion 쪽 id는 Notion 쪽 주소일 뿐이다:
 * neuron id는 엔진이 짓고(칸 "dna id"), 부모·차례·판·만든 때·글·칸 정의·칸 값도 장부의 칸에 둔다(글은 Notion 쪽 블록이 아니라 칸이라 한 번의 질의로 여러 문서를 읽는다).
 * 칸 하나는 2000자 조각 100개(20만 자)까지 받고, 넘으면 쓰지 않고 분명히 실패한다.
 * 거래는 잠금 쪽("dna 잠금")에 줄 하나를 덧붙이고 그 쪽의 줄 차례에서 맨 앞일 때 받는 잠금이다(Notion이 한 쪽에 덧붙인 차례를 지킨다, 잠금 API는 없다).
 * 쥔 지 45초·줄을 더한 지 90초가 넘으면 쓰지 않고, 3분 넘어 보이는 줄(멈춘 세션이 남긴 것, Notion이 만든 때를 분 단위로 잘라 실제로는 2분 넘은 것)은 다음 세션이 걷는다(시각은 Notion 서버 시각: 답의 Date와 줄의 만든 때).
 * Notion 화면에서 사람이 장부를 손으로 고치면 잠금을 거치지 않는다: 고유 칸 값이 둘인 행·같은 neuron id의 행·장부 둘은 읽을 때 분명히 실패한다(소리 없이 둘을 두지 않는다).
 * 401·403은 refused, 원천 쪽이 없거나 연결에 공유되지 않았으면(404) refused, 닿지 못하면 unreached. 429·409·5xx는 기다림 안에서 다시 묻는다
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2 principle:data.fixed-ids@1
 */
export function notionStore(at: WireAt, waitMs: number): DocStore {
  type Rich = { plain_text?: string; text?: { content?: string } };
  type Prop = { title?: Rich[]; rich_text?: Rich[]; number?: number | null };
  type Page = { id: string; archived?: boolean; in_trash?: boolean; properties?: Record<string, Prop> };
  type Block = { id: string; type: string; archived?: boolean; in_trash?: boolean; created_time?: string; child_database?: { title?: string }; child_page?: { title?: string }; paragraph?: { rich_text?: Rich[] } };
  type Listed<T> = { results: T[]; has_more?: boolean; next_cursor?: string | null };
  const m = /^(https?:\/\/[^?#]+)\/v1\/pages\/([0-9a-f]{32})$/.exec(at.where);
  if (!m) throw { wire: { error: "Notion 원천 자리는 <API>/v1/pages/<쪽 id 32자>예요: " + at.where, unreached: true } };
  const api = m[1] + "/v1", root = m[2]!;
  const wait = waitMs > 0 ? waitMs : 30_000;
  const until = Date.now() + wait;
  // 잠금 줄의 나이는 Notion이 분 단위로 자른 만든 때로 재서 실제보다 60초까지 많아 보인다: 걷는 쪽은 3분(실제로 2분 넘은 줄)부터 걷고,
  // 쥔 쪽은 줄을 더한 지 90초·잠금을 쥔 지 45초가 넘으면 쓰지 않는다(걷힐 수 있는 때보다 30초 앞에서 멈춘다)
  const LEDGER = "dna 장부", LOCK = "dna 잠금", LOCK_LINE = "dna 잠금 ", LEASE = 45_000, LINE_LIFE = 90_000, STALE = 180_000;
  const P = { title: "제목", id: "dna id", parent: "부모", order: "차례", rev: "판", created: "만든 때", body: "글", fields: "칸", values: "값" };
  const SCHEMA = { [P.title]: { title: {} }, [P.id]: { rich_text: {} }, [P.parent]: { rich_text: {} }, [P.order]: { rich_text: {} }, [P.rev]: { number: {} }, [P.created]: { rich_text: {} }, [P.body]: { rich_text: {} }, [P.fields]: { rich_text: {} }, [P.values]: { rich_text: {} } };
  const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const bare = (id: string) => id.replace(/-/g, "");
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  /** 마지막 답의 서버 시각(ms): 잠금 줄의 나이는 서버 시각끼리 잰다 */
  let serverNow = 0;
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    for (let tries = 0; ; tries++) {
      let r: Response;
      try {
        r = await globalThis["fetch"](api + path, { method, headers: { "notion-version": "2022-06-28", ...(at.key ? { authorization: "Bearer " + at.key } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(Math.max(1, until - Date.now())) });
      } catch (e) { throw { wire: { error: "Notion 원천 " + at.where + "에 닿지 못했어요: " + (e as Error).message, unreached: true } }; }
      const date = Date.parse(r.headers.get("date") ?? "");
      if (date) serverNow = date;
      const text = await r.text();
      if (r.status === 401 || r.status === 403) throw { wire: { error: "HTTP " + r.status, text, refused: true } };
      if (r.status === 404 && path.startsWith("/blocks/" + root + "/")) throw { wire: { error: "Notion 쪽 " + root + "이 없거나 이 연결(키)에 공유되지 않았어요: Notion에서 그 쪽의 연결에 neuron이 쓰는 연결을 더해요", refused: true } };
      if (r.status === 429 || r.status === 409 || r.status >= 500) {
        const after = (Number(r.headers.get("retry-after")) || 0) * 1000;
        const ms = after || 300 * Math.min(tries + 1, 5) + Math.floor(Math.random() * 200);
        // 기한 안에 못 끝나면 바로 멈춘다: Notion이 준 기다림(Retry-After)이 기한을 넘으면 그 수를 말한다(연결 하나의 초당 요청 한도가 찼을 때)
        if (Date.now() + ms > until) throw new Error(after ? "Notion이 HTTP " + r.status + "로 " + Math.round(after / 1000) + "초 뒤에 다시 하라고 했어요(이 연결의 요청 한도가 찼어요). 기다림 " + Math.round(wait / 1000) + "초를 넘어 쓰지 않았어요: 잠시 뒤 다시 해요" : "Notion이 " + Math.round(wait / 1000) + "초 안에 받지 않았어요(HTTP " + r.status + " " + text.replace(/\s+/g, " ").trim().slice(0, 200) + ")");
        await nap(ms);
        continue;
      }
      if (r.status < 200 || r.status >= 300) throw new Error("Notion HTTP " + r.status + " " + method + " " + path + ": " + text.replace(/\s+/g, " ").trim().slice(0, 300));
      try { return JSON.parse(text) as T; } catch { throw new Error("Notion 답이 JSON이 아니에요: " + text.replace(/\s+/g, " ").trim().slice(0, 200)); }
    }
  };
  const textOf = (p: { title?: Rich[]; rich_text?: Rich[] } | undefined) => (p?.title ?? p?.rich_text ?? []).map((x) => x.plain_text ?? x.text?.content ?? "").join("");
  /** 글 → Notion 글 조각(2000자씩, 짝 글자를 가르지 않는다). 100조각을 넘으면 쓰지 않는다 */
  const rich = (s: string, what: string) => {
    const out: string[] = [];
    let cur = "";
    for (const ch of s) { if (cur.length + ch.length > 2000) { out.push(cur); cur = ""; } cur += ch; }
    if (cur) out.push(cur);
    if (out.length > 100) throw { wire: { error: "Notion 칸 하나엔 2000자 조각 100개(20만 자)까지 들어가요: " + what + "이 " + s.length + "자예요(쓰지 않았어요)" } };
    return out.map((content) => ({ type: "text", text: { content } }));
  };
  const children = async (id: string): Promise<Block[]> => {
    const out: Block[] = [];
    let cursor: string | null | undefined;
    do {
      const j = await call<Listed<Block>>("GET", "/blocks/" + id + "/children?page_size=100" + (cursor ? "&start_cursor=" + encodeURIComponent(cursor) : ""));
      out.push(...j.results);
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
    return out.filter((b) => !b.archived && !b.in_trash);
  };

  /** 장부·잠금 쪽 찾기(이 프로세스에서 한 번): 둘 이상이면 처음 지을 때 겹친 것이라 짐작해 고르지 않고 멈춘다 */
  const g = globalThis as { __dnaNotion?: Record<string, { ledger: string; lock: string }> };
  const cache = (g.__dnaNotion ??= {});
  const found = async () => {
    const kids = await children(root);
    const ids = (type: "child_database" | "child_page", title: string) => kids.filter((b) => b.type === type && b[type]?.title === title).map((b) => bare(b.id)).sort();
    return { ledger: ids("child_database", LEDGER), lock: ids("child_page", LOCK) };
  };
  const one = (list: string[], what: string): string | null => {
    if (list.length > 1) throw { wire: { error: "Notion 쪽 " + root + " 아래에 " + what + "이 " + list.length + "개예요(" + list.join(", ") + "): 처음 지을 때 다른 세션과 겹쳤어요. 하나만 두고 지워요(장부면 행이 있는 것을 둬요)" } };
    return list[0] ?? null;
  };
  /** make면 없는 것을 짓는다: 같은 때 처음 지은 세션들은 다시 찾아 id가 가장 작은 것을 같이 고르고, 진 쪽은 자기가 지은 것을 걷는다 */
  const places = async (make: boolean): Promise<{ ledger: string | null; lock: string | null }> => {
    const c = cache[at.where];
    if (c) return c;
    let f = await found();
    if (make && (!f.ledger.length || !f.lock.length)) {
      const made = {
        ledger: f.ledger.length ? null : bare((await call<{ id: string }>("POST", "/databases", { parent: { type: "page_id", page_id: root }, title: [{ type: "text", text: { content: LEDGER } }], properties: SCHEMA })).id),
        lock: f.lock.length ? null : bare((await call<{ id: string }>("POST", "/pages", { parent: { page_id: root }, properties: { title: { title: [{ type: "text", text: { content: LOCK } }] } } })).id),
      };
      await nap(500);
      f = await found();
      for (const k of ["ledger", "lock"] as const) {
        const mine = made[k];
        const list = [...new Set([...f[k], ...(mine ? [mine] : [])])].sort();
        if (mine && list[0] !== mine) await call("DELETE", "/blocks/" + mine);
        f[k] = list.slice(0, 1);
      }
    }
    const p = { ledger: one(f.ledger, "장부(" + LEDGER + ")"), lock: one(f.lock, "잠금 쪽(" + LOCK + ")") };
    if (p.ledger && p.lock) cache[at.where] = { ledger: p.ledger, lock: p.lock };
    return p;
  };

  /** 읽은 문서(neuron id → Notion 쪽 id·읽은 모습): 쓸 때 바뀐 칸만 보낸다(사람이 Notion에서 고친 다른 칸을 덮지 않는다) */
  const seen = new Map<string, { page: string; doc: StoreDoc }>();
  const docOf = (p: Page): StoreDoc => {
    const pr = p.properties ?? {};
    const json = <T>(name: string, empty: T): T => {
      const t = textOf(pr[name]);
      if (!t) return empty;
      try { return JSON.parse(t) as T; } catch { throw { wire: { error: "Notion 장부의 행 " + p.id + "의 칸 \"" + name + "\"이 JSON이 아니에요: Notion에서 손으로 고쳤으면 되돌려요" } }; }
    };
    const id = textOf(pr[P.id]);
    if (!id) throw { wire: { error: "Notion 장부의 행 " + p.id + "에 dna id가 없어요: neuron이 쓴 행이 아니면 장부에서 지워요" } };
    const fields = json<StoreDoc["fields"] | null>(P.fields, null);
    const rev = pr[P.rev]?.number;
    const doc: StoreDoc = { id, parent: textOf(pr[P.parent]) || null, title: textOf(pr[P.title]), body: textOf(pr[P.body]), revision: typeof rev === "number" ? rev : 1, created: textOf(pr[P.created]), order: textOf(pr[P.order]), values: json<Record<string, unknown>>(P.values, {}), ...(fields ? { fields } : {}) };
    seen.set(id, { page: p.id, doc: clone(doc) });
    return doc;
  };
  const query = async (filter?: unknown): Promise<StoreDoc[]> => {
    const { ledger } = await places(false);
    if (!ledger) return [];
    const pages: Page[] = [];
    let cursor: string | null | undefined;
    do {
      const j = await call<Listed<Page>>("POST", "/databases/" + ledger + "/query", { page_size: 100, ...(filter ? { filter } : {}), ...(cursor ? { start_cursor: cursor } : {}) });
      pages.push(...j.results);
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
    const key = (d: StoreDoc) => (typeof d.order === "string" ? d.order : "") + "\u0000" + d.id;
    return pages.filter((p) => !p.archived && !p.in_trash).map(docOf).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  };
  const textIs = (property: string, equals: string) => ({ property, rich_text: { equals } });
  const load = async (id: string): Promise<StoreDoc | null> => {
    const hit = (await query(textIs(P.id, id))).filter((d) => d.id === id);
    if (hit.length > 1) throw { wire: { error: "Notion 장부에 dna id " + id + "인 행이 " + hit.length + "개예요: 하나만 두고 지워요" } };
    return hit[0] ?? null;
  };
  /** 고유 칸 값이 둘인 행이 있으면 읽기가 실패한다(Notion에서 손으로 고쳤거나 잠금이 깨진 것: 소리 없이 둘을 두지 않는다) */
  const unique = (db: StoreDoc, rows: readonly StoreDoc[]) => {
    for (const f of db.fields ?? []) {
      if (!f.unique) continue;
      const had = new Map<string, string>();
      for (const r of rows) {
        const v = r.values[f.name];
        if (v === undefined || v === null) continue;
        const k = JSON.stringify(v), other = had.get(k);
        if (other) throw { wire: { error: "Notion 원천의 데이터베이스 " + db.id + " 칸 \"" + f.name + "\"은 고유한데 값 " + k + "인 행이 둘이에요(" + other + ", " + r.id + "): Notion 장부에서 하나를 지우거나 값을 고쳐요" } };
        had.set(k, r.id);
      }
    }
  };
  const kids = async (id: string): Promise<StoreDoc[]> => {
    const rows = (await query(textIs(P.parent, id))).filter((d) => d.parent === id);
    const db = seen.get(id)?.doc ?? (await load(id));
    if (db) unique(db, rows);
    return rows;
  };
  const all = async (): Promise<StoreDoc[]> => {
    const docs = await query();
    for (const d of docs) if (d.fields?.some((f) => f.unique)) unique(d, docs.filter((r) => r.parent === d.id));
    return docs;
  };

  /** 잠금을 쥔 때·잠금 줄을 더한 때(이 프로세스 시계, 0이면 쥐지 않음) */
  let held = 0, lined = 0;
  const props = (d: StoreDoc): Record<string, unknown> => ({
    [P.title]: { title: rich(d.title, "제목") },
    [P.id]: { rich_text: rich(d.id, "dna id") },
    [P.parent]: { rich_text: rich(d.parent ?? "", "부모") },
    [P.order]: { rich_text: rich(d.order, "차례") },
    [P.rev]: { number: d.revision },
    [P.created]: { rich_text: rich(d.created, "만든 때") },
    [P.body]: { rich_text: rich(d.body, "글") },
    [P.fields]: { rich_text: rich(d.fields ? JSON.stringify(d.fields) : "", "칸") },
    [P.values]: { rich_text: rich(JSON.stringify(d.values ?? {}), "값") },
  });
  const save = async (d: StoreDoc): Promise<void> => {
    if (held && (Date.now() - held > LEASE || Date.now() - lined > LINE_LIFE)) throw { wire: { error: "Notion 원천의 잠금을 쥔 지 " + LEASE / 1000 + "초(줄을 더한 지 " + LINE_LIFE / 1000 + "초)가 넘어 쓰지 않았어요(다른 세션이 오래된 잠금으로 걷을 수 있어요): 다시 해요" } };
    const now = props(d);
    const was = seen.get(d.id);
    if (was) {
      const before = props(was.doc);
      const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));
      if (Object.keys(changed).length) await call("PATCH", "/pages/" + was.page, { properties: changed });
      seen.set(d.id, { page: was.page, doc: clone(d) });
      return;
    }
    const { ledger } = await places(true);
    const p = await call<{ id: string }>("POST", "/pages", { parent: { database_id: ledger }, properties: now });
    seen.set(d.id, { page: p.id, doc: clone(d) });
  };
  const tx = async (work: () => Promise<WireAnswer>): Promise<WireAnswer> => {
    const { lock } = await places(true);
    const line = LOCK_LINE + (globalThis as { crypto: { randomUUID(): string } }).crypto.randomUUID();
    const start = Date.now();
    const added = await call<Listed<Block>>("PATCH", "/blocks/" + lock + "/children", { children: [{ object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: line } }] } }] });
    const mine = added.results.find((b) => b.type === "paragraph" && textOf(b.paragraph) === line)?.id;
    if (!mine) throw new Error("Notion 잠금 쪽에 줄을 더했는데 답에 그 줄이 없어요");
    try {
      for (;;) {
        const live: Block[] = [];
        for (const b of await children(lock!)) {
          if (b.type !== "paragraph" || !textOf(b.paragraph).startsWith(LOCK_LINE)) continue;
          if (b.id !== mine && serverNow - Date.parse(b.created_time ?? "") > STALE) { try { await call("DELETE", "/blocks/" + b.id); } catch {} continue; }
          live.push(b);
        }
        if (!live.some((b) => b.id === mine)) return { error: "Notion 원천의 잠금 줄이 기다리는 사이 없어졌어요(오래된 잠금으로 걷혔어요): 다시 해요" };
        if (live[0]!.id === mine) break;
        if (Date.now() + 1000 > until || Date.now() - start > LINE_LIFE) return { error: "Notion 원천 " + at.where + "의 잠금을 " + Math.round((Date.now() - start) / 1000) + "초 기다려도 못 받았어요: 다른 세션이 쓰는 중이거나, 멈춘 세션이 남긴 잠금이면 3분 안에 걷혀요" };
        // 기다리는 세션이 다 같이 자주 물으면 Notion의 초당 3번을 써 버려 쥔 세션이 늦어진다: 줄 차례만큼 늦게 묻는다(맨 앞 다음은 0.4~0.8초, 뒤로 갈수록 길게, 5초까지)
        const place = live.findIndex((b) => b.id === mine);
        await nap(Math.min(5000, (400 + Math.floor(Math.random() * 400)) * place));
      }
      held = Date.now();
      lined = start;
      return await work();
    } finally {
      held = 0;
      lined = 0;
      try { await call("DELETE", "/blocks/" + mine); } catch {}
    }
  };
  return { name: "Notion 원천", place: at.where, load, kids, all, save, tx };
}

/** 키(연결 토큰)를 Authorization: Bearer로 붙인다: 키 없는 세션은 원천을 부르지 않는다 */
export function notionKeyNeeded(): boolean {
  return true;
}
/** 세션 환경의 네트워크 시크릿이 붙이는 머리를 이 종류는 확인하지 않는다(모른다) */
export async function notionUnkeyedSay(_at: WireAt, _ref: string, _waitMs: number): Promise<{ missing: string; fix: string } | null> {
  return null;
}
/** 사람이 여는 자리: neuron id에서 Notion 쪽 id를 셈 없이 알 수 없어(장부가 안다) 원천 쪽과 neuron id(#)로 가리킨다. 장부에서 칸 "dna id"로 찾는다 */
export function notionDocLink(origin: string, ref: string): string {
  const m = /^https:\/\/api\.notion\.com\/v1\/pages\/([0-9a-f]{32})$/.exec(origin);
  return (m ? "https://www.notion.so/" + m[1] : origin) + "#" + ref;
}

/** Notion 연결 토큰은 연결에 공유된 쪽 전체라 가리키는 프로젝트 공간이 없다: 물으면 까닭으로 답한다 */
export function notionKeyHomeOfAnswer(_answer: WireAnswer): { kind: "bad"; reason: string } {
  return { kind: "bad", reason: "Notion 원천의 키(연결 토큰)는 연결에 공유된 쪽 전체라 가리키는 공간이 없어요: 세션 설정에 프로젝트 id(projectId)를 적어요" };
}
export function notionKeyName(_json: unknown): string | undefined {
  return undefined;
}
export const NOTION_KEY_PROBE: KeyProbe = { call: { op: "none" }, homeOfAnswer: notionKeyHomeOfAnswer, nameOfAnswer: notionKeyName, uses: [] };
