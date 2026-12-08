/** HTTP 문(스스로 띄운 서버·우리 서비스 꼴): 열쇠로 부르는 쪽을 찾고 문(door)만 부른다. 판단은 문과 DB에 있다 @intent principle:code.one-api@1 principle:code.checked-at-boundary@1 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { MemoryRow } from "../../src/contracts/memory";
import { type Door, ID, type ItemIn, type Link, LINK_NAME, LINK_TO } from "./door";

const send = (res: ServerResponse, code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
/** 본문 상한: 넘으면 읽기를 멈추고 413(공개 문 뒤에서 메모리를 지킨다) */
export const MAX_BODY = 1 << 20;
class Bad extends Error { constructor(readonly code: number, msg: string) { super(msg); } }
async function json(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Bad(413, `본문이 ${MAX_BODY}바이트를 넘어요`);
    chunks.push(c as Buffer);
  }
  if (!chunks.length) return undefined;
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new Bad(400, "본문이 JSON이 아니에요"); }
}
/** 바깥 값은 여기서 한 번 모양을 본다 */
function itemIn(id: string, v: unknown): (ItemIn & { why?: string }) | string {
  if (!ID.test(id)) return `항목 id 모양이 아니에요: ${id}`;
  if (!v || typeof v !== "object") return "본문이 JSON 객체가 아니에요";
  const o = v as Record<string, unknown>;
  if (typeof o.kind !== "string" || !o.kind) return "kind가 없어요";
  if (o.line !== undefined && typeof o.line !== "string") return "line은 글이어야 해요";
  if (o.body !== undefined && (typeof o.body !== "object" || o.body === null || Array.isArray(o.body))) return "body는 객체여야 해요";
  return { id, kind: o.kind, ...(o.line !== undefined ? { line: o.line as string } : {}), ...(o.body ? { body: o.body as Record<string, unknown> } : {}), ...(typeof o.why === "string" ? { why: o.why } : {}) };
}

/** 메모리 들이기 본문: { intro: 글, rows: [{ id, title, values }] } */
function memoryIn(v: unknown): { intro: string; rows: MemoryRow[]; why?: string } | string {
  if (!v || typeof v !== "object") return "본문이 JSON 객체가 아니에요";
  const o = v as Record<string, unknown>;
  if (typeof o.intro !== "string") return "intro는 글이어야 해요";
  if (!Array.isArray(o.rows)) return "rows는 목록이어야 해요";
  const rows: MemoryRow[] = [];
  for (const [i, r] of o.rows.entries()) {
    const x = r as Record<string, unknown> | null;
    if (!x || typeof x !== "object" || typeof x.id !== "string" || !ID.test(x.id)) return `rows[${i}]의 id 모양이 아니에요`;
    if (typeof x.title !== "string") return `rows[${i}]의 title은 글이어야 해요`;
    if (!x.values || typeof x.values !== "object" || Array.isArray(x.values)) return `rows[${i}]의 values는 객체여야 해요`;
    rows.push({ id: x.id, title: x.title, values: x.values as Record<string, unknown> });
  }
  if (new Set(rows.map((r) => r.id)).size !== rows.length) return "rows에 같은 id가 두 번 있어요";
  return { intro: o.intro, rows, ...(typeof o.why === "string" ? { why: o.why } : {}) };
}

/** 관계 줄 본문: { links: [{ name, to, rev? }], why? } */
function linksIn(v: unknown): { links: Link[]; why?: string } | string {
  if (!v || typeof v !== "object") return "본문이 JSON 객체가 아니에요";
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.links)) return "links는 목록이어야 해요";
  const links: Link[] = [];
  for (const [i, l] of o.links.entries()) {
    const x = l as Record<string, unknown> | null;
    if (!x || typeof x !== "object" || typeof x.name !== "string" || !LINK_NAME.test(x.name)) return `links[${i}]의 name 모양이 아니에요`;
    if (typeof x.to !== "string" || !LINK_TO.test(x.to)) return `links[${i}]의 to 모양이 아니에요`;
    if (x.rev !== undefined && x.rev !== null && !(Number.isInteger(x.rev) && (x.rev as number) > 0)) return `links[${i}]의 rev는 양의 정수여야 해요`;
    links.push({ name: x.name, to: x.to, rev: (x.rev as number | undefined) ?? null });
  }
  if (new Set(links.map((l) => `${l.name}\u0000${l.to}`)).size !== links.length) return "links에 같은 줄이 두 번 있어요";
  return { links, ...(typeof o.why === "string" ? { why: o.why } : {}) };
}

export function httpServer(d: Door): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://x");
      if (url.pathname === "/healthz") return send(res, 200, { ok: true });
      const raw = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
      const caller = raw ? await d.callerOfKey(raw) : undefined;
      if (!caller) return send(res, 401, { error: "열쇠가 없거나 맞지 않아요" });
      const mem = /^\/v1\/memory\/([^/]+)$/.exec(url.pathname);
      if (mem) {
        const book = decodeURIComponent(mem[1]!);
        if (!ID.test(book)) return send(res, 400, { error: `책 id 모양이 아니에요: ${book}` });
        if (req.method === "GET") { const g = await d.memorySection(caller, book); return send(res, g.ok ? 200 : 403, g); }
        if (req.method === "PUT") {
          const v = memoryIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          return send(res, 200, { ok: true, ...(await d.importMemory(caller, book, v.intro, v.rows, v.why)) });
        }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      const lk = /^\/v1\/links(?:\/([^/]+))?$/.exec(url.pathname);
      if (lk) {
        const from = lk[1] ? decodeURIComponent(lk[1]) : url.searchParams.get("from") ?? undefined;
        if (from !== undefined && !ID.test(from)) return send(res, 400, { error: `항목 id 모양이 아니에요: ${from}` });
        if (req.method === "GET") return send(res, 200, { links: await d.links(caller, from) });
        if (req.method === "PUT" && lk[1]) {
          const v = linksIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.putLinks(caller, from!, v.links, v.why);
          return send(res, r.ok ? 200 : 403, r);
        }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      if (url.pathname === "/v1/index") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const kind = url.searchParams.get("kind") ?? undefined;
        if (kind !== undefined && !ID.test(kind)) return send(res, 400, { error: `종류 모양이 아니에요: ${kind}` });
        return send(res, 200, { lines: await d.index(caller, kind) });
      }
      const m = /^\/v1\/items(?:\/([^/]+))?$/.exec(url.pathname);
      if (!m) return send(res, 404, { error: "없는 길이에요" });
      const id = m[1] ? decodeURIComponent(m[1]) : undefined;
      if (req.method === "GET" && !id) return send(res, 200, { items: await d.listItems(caller) });
      if (req.method === "GET" && id) { const g = await d.getItem(caller, id); return g.ok ? send(res, 200, g) : send(res, 403, g); }
      if (req.method === "PUT" && id) {
        const v = itemIn(id, await json(req));
        if (typeof v === "string") return send(res, 400, { error: v });
        const { why, ...it } = v;
        return send(res, 200, { ok: true, item: await d.putItem(caller, it, why) });
      }
      return send(res, 405, { error: "없는 동작이에요" });
    } catch (e) {
      if (e instanceof Bad) { res.setHeader("connection", "close"); return send(res, e.code, { error: e.message }); }
      // 안쪽 실패의 글(SQL·스택)은 밖에 내지 않고 로그에만 남긴다 @intent principle:data.fail-loudly@1
      console.error(`neuron: ${req.method} ${req.url} 실패: ${(e as Error).stack ?? String(e)}`);
      return send(res, 500, { error: "서버 안에서 실패했어요" });
    }
  });
}
