/**
 * 시험용 Hrana v3 HTTP 창구(libsql docs/HRANA_3_SPEC.md의 pipeline만): node:sqlite의 SQLite 파일 하나를 흐름(baton)마다 연결 하나로 연다.
 * 실제 sqld처럼 흐름마다 연결이 따로라 BEGIN IMMEDIATE가 다른 흐름과 겨루고, 잠금이 바쁘면 기다리지 않고 SQLITE_BUSY로 답한다(부르는 쪽이 다시 묻는 것을 시험한다).
 * 키는 Authorization: Bearer <token>(틀리면 401). moved를 주면 첫 답부터 base_url로 그 길을 알려, 흐름의 뒤 요청이 그리로 오는지 센다
 */
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";

type Value = { type: "null" } | { type: "integer"; value: string } | { type: "float"; value: number } | { type: "text"; value: string } | { type: "blob"; base64: string };
export type HranaGate = { origin: string; file: string; seen: { path: string; baton: string | null }[]; close(): Promise<void> };

const valueOf = (v: Value): string | number | bigint | null => (v.type === "null" ? null : v.type === "integer" ? BigInt(v.value) : v.type === "float" ? v.value : v.type === "text" ? v.value : null);
const protoOf = (x: unknown): Value => (x === null || x === undefined ? { type: "null" } : typeof x === "bigint" || (typeof x === "number" && Number.isInteger(x)) ? { type: "integer", value: String(x) } : typeof x === "number" ? { type: "float", value: x } : { type: "text", value: String(x) });
const codeOf = (e: { errcode?: number }) => (e.errcode === 5 ? "SQLITE_BUSY" : e.errcode === 6 ? "SQLITE_LOCKED" : "SQLITE_ERROR");

export async function hranaGate(file: string, token: string, opts: { moved?: string } = {}): Promise<HranaGate> {
  const streams = new Map<string, DatabaseSync>();
  const seen: HranaGate["seen"] = [];
  const open = () => { const db = new DatabaseSync(file, { timeout: 0 }); db.exec("PRAGMA journal_mode = WAL"); return db; };
  let server: Server;
  const origin = await new Promise<string>((ok) => {
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const send = (status: number, json: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
        if (req.method !== "POST" || !req.url?.endsWith("/v3/pipeline")) return send(404, { error: "not found" });
        if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: "Unauthorized" });
        const body = JSON.parse(raw) as { baton: string | null; requests: { type: string; stmt?: { sql: string; args?: Value[] } }[] };
        seen.push({ path: req.url, baton: body.baton });
        let db = body.baton === null ? open() : streams.get(body.baton);
        if (!db) return send(400, { error: "baton이 없어요" });
        if (body.baton) streams.delete(body.baton);
        const results: unknown[] = [];
        for (const r of body.requests) {
          if (r.type === "close") { if (db.isOpen) db.close(); results.push({ type: "ok", response: { type: "close" } }); continue; }
          if (r.type !== "execute" || !r.stmt) { results.push({ type: "error", error: { message: "모르는 요청 " + r.type } }); continue; }
          if (!db.isOpen) { results.push({ type: "error", error: { message: "흐름이 닫혔어요" } }); continue; }
          try {
            const st = db.prepare(r.stmt.sql);
            const rows = st.all(...(r.stmt.args ?? []).map(valueOf) as never[]) as Record<string, unknown>[];
            const cols = st.columns().map((c) => ({ name: c.name, decltype: null }));
            results.push({ type: "ok", response: { type: "execute", result: { cols, rows: rows.map((row) => cols.map((c) => protoOf(row[c.name]))), affected_row_count: 0, last_insert_rowid: null } } });
          } catch (e) { results.push({ type: "error", error: { message: (e as Error).message, code: codeOf(e as { errcode?: number }) } }); }
        }
        let baton: string | null = null;
        if (db.isOpen) { baton = randomUUID(); streams.set(baton, db); }
        send(200, { baton, base_url: opts.moved ? origin + opts.moved : null, results });
      });
    }).listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  });
  return {
    origin,
    file,
    seen,
    close: () => new Promise((ok) => { for (const db of streams.values()) if (db.isOpen) db.close(); server.close(() => ok()); }),
  };
}
