/** HTTP 문(스스로 띄운 서버·우리 서비스 꼴): 열쇠로 부르는 쪽을 찾고 문(door)만 부른다. 판단은 문과 DB에 있다 @intent principle:code.one-api@1 principle:code.checked-at-boundary@1 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Door, ItemIn } from "./door";

const send = (res: ServerResponse, code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
async function json(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
}
/** 바깥 값은 여기서 한 번 모양을 본다 */
function itemIn(id: string, v: unknown): (ItemIn & { why?: string }) | string {
  if (!v || typeof v !== "object") return "본문이 JSON 객체가 아니에요";
  const o = v as Record<string, unknown>;
  if (typeof o.kind !== "string" || !o.kind) return "kind가 없어요";
  if (o.line !== undefined && typeof o.line !== "string") return "line은 글이어야 해요";
  if (o.body !== undefined && (typeof o.body !== "object" || o.body === null || Array.isArray(o.body))) return "body는 객체여야 해요";
  return { id, kind: o.kind, ...(o.line !== undefined ? { line: o.line as string } : {}), ...(o.body ? { body: o.body as Record<string, unknown> } : {}), ...(typeof o.why === "string" ? { why: o.why } : {}) };
}

export function httpServer(d: Door): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://x");
      if (url.pathname === "/healthz") return send(res, 200, { ok: true });
      const raw = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
      const caller = raw ? await d.callerOfKey(raw) : undefined;
      if (!caller) return send(res, 401, { error: "열쇠가 없거나 맞지 않아요" });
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
      return send(res, 500, { error: (e as Error).message });
    }
  });
}
