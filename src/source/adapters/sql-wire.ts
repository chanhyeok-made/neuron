/**
 * SQL 원천 종류: Hrana HTTP(libsql·sqld·Turso) 위의 SQLite에 neuron이 모양을 정한 표 하나(dna_docs)를 원천으로 쓴다. 여러 PC가 같은 원천을 쓴다.
 * 요청 짓기·답 읽기와 엔진은 문서 저장 길(store-wire) 하나이고(파일 원천과 같은 뜻), 이 종류는 저장 짓기(sqlStore)·키(사람이 준 DB 토큰)·가리키는 자리·키 묻는 길만 준다.
 * 키는 DB 하나 전체라 행마다의 권한이 없다(neuron이 만들지 않는다). 키 묻는 길(SQL_KEY_PROBE)은 키가 가리키는 공간이 없음을 까닭으로 돌려준다: 세션 설정은 프로젝트 id로 프로젝트를 고른다
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:code.one-engine@1 principle:data.fail-loudly@1
 */
import type { KeyProbe, WireAnswer, WireAt } from "../../contracts/source";
import type { DocStore, StoreDoc } from "./store-wire";

/** 꾸러미가 SQL 원천에 기다리는 때(요청 하나·쓰기 잠금): 훅은 제 기한을 준다 */
export const SQL_WAIT_MS = 30_000;

/**
 * SQL 저장: Hrana(libsql·sqld·Turso의 HTTP 길, v3 pipeline) 위의 SQLite에 neuron이 모양을 정한 표 하나(dna_docs: id·parent·ord·doc JSON). 남의 표는 읽지 않는다(설계 9611e4f1 "ㄴ(SQL)의 범위").
 * POST {원천}/v3/pipeline, 키는 Authorization: Bearer(libsql 클라이언트와 같다). 읽기는 요청마다 흐름 하나(실행·닫기를 한 번에), 쓰기는 한 흐름에서 BEGIN IMMEDIATE … COMMIT:
 * 여러 PC의 세션이 같은 행을 같은 때 고쳐도 한쪽 글이 없어지지 않는다. 쓰기 잠금이 바쁘면 기다림(waitMs, 0이면 30초) 안에서 다시 묻고, 넘으면 분명히 실패한다.
 * 표가 없으면 읽기는 빈 것이고, 쓰기는 거래 앞에서 표를 만든다(여러 번 돌려도 같다). 401·403은 refused, 닿지 못하면 unreached
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2 principle:data.safe-migrations@1
 */
export function sqlStore(at: WireAt, waitMs: number): DocStore {
  type Value = { type: string; value?: unknown };
  type Result = { type: "ok"; response: { type: string; result?: { rows?: Value[][] } } } | { type: "error"; error: { message: string; code?: string } };
  const wait = waitMs > 0 ? waitMs : 30_000;
  const until = Date.now() + wait;
  const root = at.where.replace(/\/+$/, "");
  let base = root, baton: string | null = null, inTx = false;
  const post = async (requests: unknown[]): Promise<Result[]> => {
    let r: Response;
    try {
      r = await globalThis["fetch"](base + "/v3/pipeline", { method: "POST", headers: { "content-type": "application/json", ...(at.key ? { authorization: "Bearer " + at.key } : {}) }, body: JSON.stringify({ baton, requests }), signal: AbortSignal.timeout(Math.max(1, until - Date.now())) });
    } catch (e) { throw { wire: { error: "SQL 원천 " + at.where + "에 닿지 못했어요: " + (e as Error).message, unreached: true } }; }
    const text = await r.text();
    if (r.status === 401 || r.status === 403) throw { wire: { error: "HTTP " + r.status, text, refused: true } };
    if (r.status < 200 || r.status >= 300) throw new Error("HTTP " + r.status + " " + text.replace(/\s+/g, " ").trim().slice(0, 300)); // 본문은 한 줄로(neuronAnswerOf와 같은 까닭)
    let j: { baton?: unknown; base_url?: unknown; results?: unknown };
    try { j = JSON.parse(text); } catch { throw new Error("Hrana 답이 JSON이 아니에요: " + text.replace(/\s+/g, " ").trim().slice(0, 200)); }
    if (!Array.isArray(j.results) || j.results.length !== requests.length) throw new Error("Hrana 답 모양이 아니에요(results가 요청 수와 달라요): " + text.replace(/\s+/g, " ").trim().slice(0, 200));
    baton = typeof j.baton === "string" ? j.baton : null;
    if (typeof j.base_url === "string" && j.base_url) base = j.base_url.replace(/\/+$/, "");
    return j.results as Result[];
  };
  const exec = (sql: string, args: readonly (string | null)[] = []) => ({ type: "execute", stmt: { sql, args: args.map((v) => (v === null ? { type: "null" } : { type: "text", value: v })), want_rows: true } });
  const CLOSE = { type: "close" };
  const sqlError = (x: Result) => new Error(x.type === "error" ? "SQL: " + x.error.message + (x.error.code ? " (" + x.error.code + ")" : "") : "SQL");
  const busy = (x: Result) => x.type === "error" && /SQLITE_BUSY|SQLITE_LOCKED|database is locked|database table is locked/i.test(String(x.error.code ?? "") + " " + x.error.message);
  const rowsOf = (x: Result | undefined): Value[][] => {
    if (!x) throw new Error("Hrana 답이 비었어요");
    if (x.type === "error") throw sqlError(x);
    return x.response.result?.rows ?? [];
  };
  /** 질의 하나: 거래 안이면 그 흐름, 밖이면 흐름 하나(실행·닫기를 한 번에). 거래 밖의 읽기는 표가 없으면 빈 것이다 */
  const query = async (sql: string, args: readonly (string | null)[], read: boolean): Promise<Value[][]> => {
    if (inTx) {
      const [x] = await post([exec(sql, args)]);
      if (baton === null) throw new Error("거래 중에 SQL 원천이 흐름을 닫았어요: 쓴 것은 맺지 않았어요");
      return rowsOf(x);
    }
    baton = null;
    base = root;
    const [x] = await post([exec(sql, args), CLOSE]);
    if (read && x && x.type === "error" && /no such table/i.test(x.error.message)) return [];
    return rowsOf(x);
  };
  const docsOf = (rows: Value[][]): StoreDoc[] => rows.map((r) => JSON.parse(String(r[0]?.value)) as StoreDoc);
  const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const tx = async (work: () => Promise<WireAnswer>): Promise<WireAnswer> => {
    const SCHEMA = [
      exec("CREATE TABLE IF NOT EXISTS dna_docs (id TEXT PRIMARY KEY, parent TEXT, ord TEXT NOT NULL, doc TEXT NOT NULL)"),
      exec("CREATE INDEX IF NOT EXISTS dna_docs_parent ON dna_docs (parent, ord, id)"),
    ];
    for (;;) {
      baton = null;
      base = root;
      const res = await post([...SCHEMA, exec("BEGIN IMMEDIATE")]);
      const bad = res.find((x) => x.type === "error");
      if (!bad) break;
      if (baton !== null) { try { await post([CLOSE]); } catch {} }
      if (!busy(bad)) throw sqlError(bad);
      if (Date.now() + 50 > until) return { error: "SQL 원천 " + at.where + "의 쓰기 잠금을 " + Math.round(wait / 1000) + "초 기다려도 못 받았어요: 다른 세션이 쓰는 중이에요" };
      await nap(10 + Math.floor(Math.random() * 40));
    }
    if (baton === null) throw new Error("SQL 원천이 거래를 연 흐름을 닫았어요");
    inTx = true;
    let a: WireAnswer;
    try { a = await work(); } catch (e) {
      inTx = false;
      try { await post([exec("ROLLBACK"), CLOSE]); } catch {}
      throw e;
    }
    inTx = false;
    // 고칠 것이 없던 요청(까닭으로 끝난 것)은 되돌리고, 나머지는 맺는다. 맺기가 실패하면 흐름을 닫아 되돌려지니 쓴 것이 없다고 알린다
    const [end] = await post([exec(a.error !== undefined ? "ROLLBACK" : "COMMIT"), CLOSE]);
    if (a.error === undefined && end?.type === "error") return { error: "SQL 원천 " + at.where + "에 쓴 것을 맺지 못했어요(쓴 것은 없어요): " + end.error.message };
    return a;
  };
  return {
    name: "SQL 원천",
    place: at.where,
    load: async (id) => docsOf(await query("SELECT doc FROM dna_docs WHERE id = ?", [id], true))[0] ?? null,
    kids: async (id) => docsOf(await query("SELECT doc FROM dna_docs WHERE parent = ? ORDER BY ord, id", [id], true)),
    all: async () => docsOf(await query("SELECT doc FROM dna_docs ORDER BY ord, id", [], true)),
    save: async (d) => { await query("INSERT INTO dna_docs (id, parent, ord, doc) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET parent = excluded.parent, ord = excluded.ord, doc = excluded.doc", [d.id, d.parent, d.order, JSON.stringify(d)], false); },
    tx,
  };
}

/** 키(DB 토큰)를 Authorization: Bearer로 붙인다: 키 없는 세션은 원천을 부르지 않는다 */
export function sqlKeyNeeded(): boolean {
  return true;
}
/** 세션 환경의 네트워크 시크릿이 붙이는 머리를 이 종류는 확인하지 않는다(모른다) */
export async function sqlUnkeyedSay(_at: WireAt, _ref: string, _waitMs: number): Promise<{ missing: string; fix: string } | null> {
  return null;
}
/** SQL 원천엔 사람이 여는 화면이 없다: 원천 주소와 문서 id(#)로 가리킨다 */
export function sqlDocLink(origin: string, ref: string): string {
  return origin.replace(/\/+$/, "") + "#" + ref;
}

/** SQL 원천의 키는 DB 하나 전체라 가리키는 공간이 없다: 물으면 까닭으로 답한다 */
export function sqlKeyHomeOfAnswer(_answer: WireAnswer): { kind: "bad"; reason: string } {
  return { kind: "bad", reason: "SQL 원천의 키(DB 토큰)는 DB 하나 전체라 가리키는 공간이 없어요: 세션 설정에 프로젝트 id(projectId)를 적어요" };
}
export function sqlKeyName(_json: unknown): string | undefined {
  return undefined;
}
export const SQL_KEY_PROBE: KeyProbe = { call: { op: "none" }, homeOfAnswer: sqlKeyHomeOfAnswer, nameOfAnswer: sqlKeyName, uses: [] };
