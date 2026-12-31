/** HTTP 문(스스로 띄운 서버·우리 서비스 꼴): 열쇠로 부르는 쪽을 찾고 문(door)만 부른다. 판단은 문과 DB에 있다 @intent principle:code.one-api@1 principle:code.checked-at-boundary@1 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { DOCS_MAX, DOCS_PATH } from "../../src/contracts/docs-path";
import type { MemoryRow } from "../../src/contracts/memory";
import { type RenderRequest, renderRequestIn, type RenderResponse } from "../../src/contracts/render";
import type { RenderFiles } from "./bundle";
import type { Fill } from "./fill";
import { proposalIn } from "./approval";
import { intentEditIn } from "./intent-edit";
import { publishIn, receiveIn } from "./bundle";
import { agentMove, firstIn, packEdit, packFind, packIn, sortIn } from "./pack";
import { type AssertionCheck, looksLikeAssertion } from "./assertion";
import type { Login } from "./login";
import type { PoolLoad } from "./ports";
import { gzipParts } from "./gzip-parts";
import { gzipSame } from "./gzip-same";
import { type Door, ID, type ItemsJson, type ItemIn, type Link, LINK_NAME, LINK_TO, NO_ORG, type QueryMeter, Refused } from "./door";
import { MEMBER_KINDS, type MemberKind, ORG_SCOPE, type Role, ROLES } from "./policy";
import { type Caller, DOOR_ONLY, NUMBER, READ_ONLY, WHO } from "./shapes";
import { addressOf, counter, type RateLimits, rateLimits } from "./rate";
import { serveWeb } from "./web";

/** 이보다 짧은 답은 압축하지 않는다(글자 수): 줄어드는 양보다 품이 크다 */
const GZIP_MIN = 1024;
/** 같은 글의 답은 한 번만 압축한다(gzip-same.ts) */
const gzipText = gzipSame();
/** JSON 답. 받는 쪽이 gzip을 받고 답이 길면 압축한다(압축은 스레드 풀에서): 관계 줄·원천 읽기 답이 압축 없이 나가 몇 배를 내보냈다(2026-12-26, 전화 대화 0f024e86a9ba5cb03b59) */
const send = (res: ServerResponse, code: number, body: unknown): void => {
  const text = JSON.stringify(body), plain = () => { res.writeHead(code, { "content-type": "application/json", vary: "accept-encoding" }); res.end(text); };
  if (text.length < GZIP_MIN || !acceptsGzip(res.req)) return plain();
  gzipText(text).then((z) => {
    res.writeHead(code, { "content-type": "application/json", "content-encoding": "gzip", vary: "accept-encoding" });
    res.end(z);
  }, plain);
};
/** 본문 상한: 넘으면 읽기를 멈추고 413(공개 문 뒤에서 메모리를 지킨다) */
export const MAX_BODY = 1 << 20;
class Bad extends Error { readonly code: number; constructor(code: number, msg: string) { super(msg); this.code = code; } }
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

/**
 * 메모리 들이기 본문: { intro: 글, rows: [{ id, title, values }] }. 관계 칸(목록)은 행 id 목록으로 바로잡아 들인다
 * @intent principle:code.checked-at-boundary@1
 */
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
    // 관계 칸은 행 id 목록으로만 둔다: 원천 문서 읽기 모양({id, title, values})을 그대로 들이면 저장된 관계가 객체가 되어 되읽을 때 가리킨 행을 못 찾는다
    const values: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(x.values as Record<string, unknown>)) {
      if (!Array.isArray(val)) { values[k] = val; continue; }
      const ids = val.map((e) => (typeof e === "string" ? e : e && typeof e === "object" && typeof (e as { id?: unknown }).id === "string" ? (e as { id: string }).id : null));
      if (ids.some((e) => e === null || !ID.test(e))) return `rows[${i}]의 칸 "${k}"(관계)은 행 id 목록이어야 해요`;
      values[k] = ids;
    }
    rows.push({ id: x.id, title: x.title, values });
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

/** 구성원 본문: { kind: person|agent, roles: [{ scope(빈 글이면 조직), role }] } */
function memberIn(v: unknown): { kind: MemberKind; roles: { scope: string; role: Role }[] } | string {
  if (!v || typeof v !== "object") return "본문이 JSON 객체가 아니에요";
  const o = v as Record<string, unknown>;
  if (!(MEMBER_KINDS as readonly string[]).includes(o.kind as string)) return "kind는 person이나 agent예요";
  const roles: { scope: string; role: Role }[] = [];
  for (const [i, r] of (Array.isArray(o.roles) ? o.roles : []).entries()) {
    const x = r as Record<string, unknown> | null;
    const scope = (x?.scope ?? ORG_SCOPE) as unknown;
    if (typeof scope !== "string" || !(scope === ORG_SCOPE || ID.test(scope))) return `roles[${i}]의 scope 모양이 아니에요`;
    if (!(ROLES as readonly string[]).includes(x?.role as string)) return `roles[${i}]의 role은 ${ROLES.join("·")}예요`;
    roles.push({ scope, role: x!.role as Role });
  }
  return { kind: o.kind as MemberKind, roles };
}
/** 막힘의 HTTP: 까닭이 있으면(정책·차례가 막음) 409, 없으면(못 보는 것) 403 */
const blockedCode = (r: { ok: boolean; reason?: string }) => (r.ok ? 200 : r.reason ? 409 : 403);

/** 부르는 쪽을 찾지 못한 까닭: code는 화면이 가를 수 있는 까닭에만 있다 */
type Denied = { error: string; code?: string };
/**
 * 부르는 쪽 찾기: Bearer 값이 확인표 모양이면 전화망 확인표(받는 이름이 설정된 서버만), 아니면 열쇠.
 * Bearer가 없으면 로그인 세션 쿠키(사람, 걸음 5a): 확인표와 같은 길(번호 → 구성원)로 부른다.
 * 확인표·세션에는 조직이 없어 번호가 여러 조직에 이어졌으면 neuron-org 머리로 고른다. 열쇠는 조직 하나에 묶여, 머리가 다른 조직이면 막는다
 */
async function callerOf(d: Door, check: AssertionCheck | undefined, login: Login | undefined, req: IncomingMessage): Promise<Caller | Denied> {
  const raw = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
  const org = req.headers["neuron-org"];
  if (!raw) {
    const number = login?.session(req.headers.cookie);
    if (!number) return { error: "열쇠가 없어요" };
    // 쿠키는 다른 사이트의 요청에도 실린다: 읽기 아닌 부르기는 화면만 다는 머리가 있어야 한다(다른 사이트의 폼은 머리를 달지 못한다)
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["neuron-web"] !== "1") return { error: "로그인 세션의 쓰기에는 neuron-web 머리가 있어야 해요" };
    const r = await d.callerOfAssertion({ number, kind: "person", scope: "write" }, typeof org === "string" ? org : undefined);
    return r.ok ? r.caller : { error: r.reason, ...(r.code ? { code: r.code } : {}) };
  }
  if (!looksLikeAssertion(raw)) {
    // 열쇠는 조직 하나에 묶인다: 부르는 쪽이 다른 조직을 골랐으면(조직 값 neuron.org) 그 조직의 것인 양 답하지 않는다
    const c = await d.callerOfKey(raw);
    if (!c) return { error: "열쇠가 맞지 않아요" };
    return typeof org === "string" && org !== c.org ? { error: "이 열쇠는 고른 조직의 열쇠가 아니에요" } : c;
  }
  if (!check) return { error: "이 서버는 전화망 확인표를 받지 않아요" };
  const a = await check(raw);
  if (!a.ok) return { error: `확인표가 맞지 않아요: ${a.reason}` };
  const r = await d.callerOfAssertion(a.who, typeof org === "string" ? org : undefined, raw);
  return r.ok ? r.caller : { error: r.reason, ...(r.code ? { code: r.code } : {}) };
}

/**
 * 같은 Bearer 값(과 고른 조직)의 부르는 쪽 찾기가 이미 돌고 있으면 그 결과를 같이 받는다. 끝나면 곧 잊어서(기억해 두지 않아서) 판정이 늦게 바뀌지 않는다.
 * 세션 하나가 띄울 때 같은 확인표로 원천 여럿을 한꺼번에 부르는데, 부름마다 찾기가 DB 거래 여러 개를 따로 잡아 연결 풀(10)을 기다렸다.
 * 그래서 열쇠 단계만 1초를 넘었다(운영 2026-12-20 10:34Z·13:22Z, 열쇠 1~2초·읽기 0.1초)
 */
export function sharedLookups() {
  const running = new Map<string, Promise<Caller | Denied>>();
  return (req: IncomingMessage, find: () => Promise<Caller | Denied>): Promise<Caller | Denied> => {
    const raw = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (!raw) return find();
    const org = req.headers["neuron-org"];
    const key = `${raw}\u0000${typeof org === "string" ? org : ""}`;
    const now = running.get(key);
    if (now) return now;
    const p = find().finally(() => running.delete(key));
    running.set(key, p);
    return p;
  };
}

/** 사람 로그인을 여는 길(GET, 발급자로 302) */
export const LOGIN_PATH = "/web/auth/login";
/** 로그인한 사람이 새 조직을 만드는 길(POST { name }, neuron-web 머리) */
export const FOUND_PATH = "/web/auth/org";

/** 로그인한 사람이 초대를 받는 길(POST { token }, neuron-web 머리) */
export const INVITE_PATH = "/web/auth/invite";

/** 로그인 길(/web/auth/*): 다룬 길이면 true. 로그인을 달지 않은 서버는 404 */
async function serveLogin(d: Door, login: Login | undefined, url: URL, req: IncomingMessage, res: ServerResponse, log: (line: string) => void): Promise<boolean> {
  if (!url.pathname.startsWith("/web/auth/")) return false;
  if (!login) { send(res, 404, { error: "이 서버는 로그인을 달지 않았어요" }); return true; }
  const path = url.pathname.slice("/web/auth/".length);
  if (path === "login" && req.method === "GET") {
    // agents=1: 에이전트 목록 동의까지 청하는 로그인(잇기 화면에서 고를 때). 목록 읽기를 달지 않은 서버는 막는다
    const agents = url.searchParams.get("agents") === "1";
    if (agents && !login.agentsOn) { send(res, 404, { error: "이 서버는 에이전트 목록 읽기를 달지 않았어요" }); return true; }
    const s = login.start({ agents });
    res.writeHead(302, { location: s.location, "set-cookie": s.cookie, "cache-control": "no-store", "referrer-policy": "no-referrer" });
    res.end();
    return true;
  }
  if (path === "callback" && req.method === "GET") {
    const r = await login.finish(url.searchParams, req.headers.cookie);
    if (!r.ok) {
      res.writeHead(400, { "content-type": "application/json", "set-cookie": r.cookies, "cache-control": "no-store" });
      res.end(JSON.stringify({ error: `로그인하지 못했어요: ${r.reason}` }));
      return true;
    }
    // 든 조직 줄: userinfo orgs와 사본이 GET /org/{id}에서 읽은 판을 한 줄로 남긴다(두 읽기 길이 같은 판을 싣나). 맞대기 실패는 로그인을 막지 않는다
    if (r.orgs) {
      const compare = await d.compareLoginOrgs(r.orgs).catch((e: Error) => ({ error: e.message }));
      log(JSON.stringify({ event: "login_orgs", number: r.number, orgs: r.orgs, compare }));
    }
    res.writeHead(302, { location: r.agents ? "/web#/people" : "/web", "set-cookie": r.cookies, "cache-control": "no-store", "referrer-policy": "no-referrer" });
    res.end();
    return true;
  }
  if (path === "org" && req.method === "POST") {
    const number = login.session(req.headers.cookie);
    if (!number) { send(res, 401, { error: "로그인 세션이 없어요", login: LOGIN_PATH }); return true; }
    // 다른 사이트의 폼이 쿠키만으로 조직을 만들지 못하게 화면만 다는 머리가 있어야 한다
    if (req.headers["neuron-web"] !== "1") { send(res, 403, { error: "neuron-web 머리가 있어야 해요" }); return true; }
    const o = (await json(req)) as Record<string, unknown> | undefined;
    if (typeof o?.name !== "string") { send(res, 400, { error: "name은 글이어야 해요" }); return true; }
    const r = await d.foundOrg(number, o.name);
    send(res, r.ok ? 201 : 409, r);
    return true;
  }
  if (path === "invite" && req.method === "POST") {
    const number = login.session(req.headers.cookie);
    if (!number) { send(res, 401, { error: "로그인 세션이 없어요", login: LOGIN_PATH }); return true; }
    if (req.headers["neuron-web"] !== "1") { send(res, 403, { error: "neuron-web 머리가 있어야 해요" }); return true; }
    const o = (await json(req)) as Record<string, unknown> | undefined;
    if (typeof o?.token !== "string" || !o.token) { send(res, 400, { error: "token은 글이어야 해요" }); return true; }
    const r = await d.acceptInvite(number, o.token);
    send(res, r.ok ? 200 : 409, r);
    return true;
  }
  if (path === "logout" && req.method === "POST") {
    res.writeHead(200, { "content-type": "application/json", "set-cookie": login.logout() });
    res.end(JSON.stringify({ ok: true }));
    return true;
  }
  send(res, 405, { error: "없는 동작이에요" });
  return true;
}

/**
 * 서버 그리기 포트(계약 src/contracts/render): 부른 쪽이 볼 수 있는 항목·관계 줄과 그 조직의 그리기 파일(받은 묶음)로 그린다.
 * 줄 그림과, 셀 갈래(fill, 받은 묶음이 없거나 못 읽어 그리지 않았으면 unread, 셀 것이 없으면 null)를 낸다. 입구가 조직 값·조립을 둔 뒤에 단다(없으면 이 서버는 그리지 않는다)
 */
export type Renderer = (req: RenderRequest, items: Awaited<ReturnType<Door["listItems"]>>, links: Awaited<ReturnType<Door["links"]>>, files: RenderFiles) => { response: RenderResponse; fill: Fill | null };

/**
 * 요청 한도(걸음 9c): 한도 값과, 앞에 선 프록시 수(hops). hops가 null이면 부른 주소를 믿을 수 없어 주소 한도를 세지 않는다
 * (모든 부름이 프록시 주소 하나로 보여 남의 부름까지 막게 된다). 부르는 쪽 한도는 늘 센다
 */
export type Rate = { limits: RateLimits; hops: number | null };
const tooMany = (res: ServerResponse, retryAfter: number) => {
  res.writeHead(429, { "content-type": "application/json", "retry-after": String(retryAfter) });
  res.end(JSON.stringify({ error: `요청이 너무 잦아요. ${retryAfter}초 뒤에 다시 보내요` }));
};

/** 받는 쪽이 gzip을 받나(q=0으로 막은 것은 받지 않음으로) */
export const acceptsGzip = (req: IncomingMessage) => String(req.headers["accept-encoding"] ?? "").split(",").some((part) => {
  const [name, ...params] = part.split(";").map((x) => x.trim().toLowerCase());
  const q = params.find((x) => x.startsWith("q="));
  return name === "gzip" && !(q && Number(q.slice(2)) === 0);
});
/**
 * 항목 목록 글의 gzip(판마다 한 번, 문이 같은 판에 같은 값을 주니 그 값에 붙여 둔다): 조직 항목은 10MB라 세션이 함께 뜨면 보내기만으로 1초를 넘었다
 * (운영 2026-12-15). gzip이면 3분의 1로 준다. 압축은 조각마다(gzipParts): 항목 하나를 쓰면 그 조각만 다시 압축한다. 판마다 10MB를 통째로 압축하던 때는
 * 쓰기가 잦은 때(세션이 함께 뜰 때) 압축이 CPU를 먹어 같은 때의 다른 길까지 1초를 넘었다(2026-12-16 00:00Z)
 */
const itemsGzip = gzipParts();
const gzips = new WeakMap<ItemsJson, Promise<Buffer>>();
const gzipped = (items: ItemsJson) => {
  let p = gzips.get(items);
  if (!p) { p = itemsGzip.gzip(`{"items":[`, items.parts, "]}"); gzips.set(items, p); p.catch(() => gzips.delete(items)); }
  return p;
};

/** 느림 문턱(ms): 응답 예산(infra 1초)을 넘은 부름만 길·상태·걸린 때를 로그에 남긴다. 바깥 측정은 길을 묶어 세서(GET /v1/*) 어느 길인지 여기서 가린다 */
export const SLOW_MS = 1000;
/**
 * head: 머리를 보낸 때(ms, 몸을 다 지은 때). 걸린 때에서 이것을 빼면 보내기(받는 쪽 망)에 든 때다.
 * steps: 머리 전에 잰 단계(열쇠·읽기·압축)마다 든 때. 머리에서 단계 합을 빼면 단계 밖(차례 기다림·직렬화)에 든 때다:
 * 파드가 한창 돌 때 items·links가 함께 1초를 넘은 것(2026-12-17 10:01Z·16:23Z)을 로그만으로 가리지 못해서 단다
 */
export const slowLine = (method: string | undefined, path: string, status: number, ms: number, org: string | undefined, done: boolean, head?: number, steps: readonly (readonly [string, number])[] = [], pool?: PoolLoad, by?: string) =>
  `neuron: 느림 ${method ?? "?"} ${path} ${done ? status : "끊김"} ${Math.round(ms)}ms${head === undefined ? "" : ` 머리 ${Math.round(head)}ms`}${steps.map(([n, t]) => ` ${n} ${Math.round(t)}ms`).join("")}${pool ? ` 풀 대기 ${pool.waiting} 씀 ${pool.busy}` : ""}${org ? ` org=${org}` : ""}${by ? ` by=${by}` : ""}`;

/**
 * 이벤트 루프 막힘: every ms마다 깨는 타이머가 늦게 깬 만큼을 모두 더한다. 부름 동안 늘어난 양이 걸린 때에 가까우면 그 부름은 앱 계산(한 스레드)을 기다린 것이고, 작으면 DB·망을 기다린 것이다.
 * 몰림 때 1줄 기본 키 찾기가 183~347ms로 잡혔는데 CPU 상한·노드 포화는 없었다(2026-12-25 infra, 이 둘을 로그로 가르려고 단다)
 */
export function loopLag(every = 10, now: () => number = () => performance.now()) {
  let last = now();
  let total = 0;
  const tick = () => { const t = now(); total += Math.max(0, t - last - every); last = t; };
  return { tick, total: () => total };
}
const lag = loopLag();
setInterval(lag.tick, 10).unref();

/** 데우기: 항목 목록 글을 짓고 gzip까지 해 둔다(부르는 길과 같은 사본에). 새 파드는 이것을 마친 뒤에 /healthz가 준비됨을 낸다 */
export async function warmItems(d: Door): Promise<number> {
  const all = await d.warmItems();
  for (const items of all) await gzipped(items);
  return all.length;
}

/** 다른 출처에 여는 것: 동작과 머리 */
const PREFLIGHT = { "access-control-allow-methods": "GET, POST, PUT", "access-control-allow-headers": "authorization, content-type", "access-control-max-age": "7200" };
/** 묶음의 길만 지우기도 연다(다른 길의 지우기는 다른 출처에 닫힌 그대로) */
const PACK_PREFLIGHT = { ...PREFLIGHT, "access-control-allow-methods": "GET, POST, PUT, DELETE" };
/** 조직 안 묶음의 길들 */
const PACK_PATH = /^\/v1\/(?:packs(?:\/.*)?|agents\/(?:[^/]+\/)?packs)$/;

/** ready: 준비됐나(문의 readinessProbe가 /healthz로 본다). 아니면 /healthz는 503이라 문이 이 파드에 부름을 보내지 않는다 */
export function httpServer(d: Door, check?: AssertionCheck, render?: Renderer, login?: Login, rate: Rate = { limits: rateLimits, hops: null }, log: (line: string) => void = console.log, ready: () => boolean = () => true, load?: () => PoolLoad): Server {
  const counted = counter();
  const sharedCaller = sharedLookups();
  return createServer(async (req, res) => {
    const t0 = performance.now();
    // 이 프로세스가 부름 동안 쓴 CPU: 걸린 때에 가까우면 그동안 CPU가 꽉 차 차례를 기다린 것이다(DB가 아니라)
    const cpu0 = process.cpuUsage();
    const lag0 = lag.total();
    // 받을 때의 풀 붐빔: 느린 부름이 DB 연결 차례를 기다렸나를 가린다(열쇠 단계가 저장보다 긴 느림이 한 파드에 몰렸다, 2026-12-20 10:34Z)
    const pool = load?.();
    let path = "?";
    let org: string | undefined;
    // 느림 줄에 부른 쪽(번호·계정·문 열쇠)을 적는다: 풀을 다 쥔 몰림(12-21 18:33Z 1초에 30여 건)을 누가 일으켰나를 org만으로는 못 가렸다
    let by: string | undefined;
    let head: number | undefined;
    const steps: [string, number][] = [];
    const step = async <T>(name: string, p: () => Promise<T>): Promise<T> => { const t = performance.now(); try { return await p(); } finally { steps.push([name, performance.now() - t]); } };
    const writeHead = res.writeHead;
    res.writeHead = function (this: ServerResponse, ...a: Parameters<ServerResponse["writeHead"]>) { head ??= performance.now() - t0; return writeHead.apply(this, a); } as ServerResponse["writeHead"];
    const end = (done: boolean) => () => { const ms = performance.now() - t0; if (ms >= SLOW_MS) { const u = process.cpuUsage(cpu0); log(slowLine(req.method, path, res.statusCode, ms, org, done, head, [...steps, ["CPU", (u.user + u.system) / 1000], ["루프 막힘", lag.total() - lag0]], pool, by)); } };
    res.once("finish", end(true));
    res.once("close", () => { if (!res.writableFinished) end(false)(); });
    try {
      const url = new URL(req.url ?? "/", "http://x");
      // 느림 줄에 종류 거름을 함께 적는다: 데운 전체 목록과 다른 종류 묶음은 파드마다 처음 한 번 짓고 압축해 1초를 넘었다(운영 2026-12-18 03:54Z, 읽기 612·압축 474ms)
      const kinds = url.searchParams.getAll("kind");
      path = kinds.length ? `${url.pathname}?kind=${kinds.join(",")}` : url.pathname;
      if (url.pathname === "/healthz") return ready() ? send(res, 200, { ok: true }) : send(res, 503, { error: "데우는 중이에요" });
      // 웹 껍데기(데이터 없음)는 열쇠 없이 내준다: 데이터는 화면이 열쇠로 아래 /v1/*를 불러 받는다
      if (serveWeb(url.pathname, req.method, res)) return;
      // 다른 출처의 화면도 표를 실어 부른다. 쿠키는 받지 않고(credentials를 열지 않는다) 쿠키 쓰기에 필요한 neuron-web 머리도 열지 않아, 로그인 세션은 다른 출처에서 쓰이지 않는다
      if (url.pathname.startsWith("/v1/")) {
        res.setHeader("access-control-allow-origin", "*");
        if (req.method === "OPTIONS") { res.writeHead(204, PACK_PATH.test(url.pathname) ? PACK_PREFLIGHT : PREFLIGHT); return res.end(); }
      }
      // 주소 한도는 열쇠를 찾기 전에 센다: 틀린 열쇠·로그인 길을 쏟는 부름도 DB에 닿기 전에 막는다
      if (rate.hops !== null) {
        const t = counted.take(`a:${addressOf(req.headers["x-forwarded-for"], req.socket.remoteAddress, rate.hops)}`, rate.limits.address.perMinute, Date.now());
        if (!t.ok) return tooMany(res, t.retryAfter);
      }
      if (await serveLogin(d, login, url, req, res, log)) return;
      // 조직 요약은 주소의 조직(neuron 조직 id나 이은 Emer 조직 id)을 고른 조직으로 삼는다: 그 뒤 판정은 neuron-org 머리와 같다(열쇠는 제 조직만, 번호는 든 조직만)
      const sum = /^\/v1\/orgs\/([^/]+)\/summary$/.exec(url.pathname);
      // 묶음 길은 ?org=로 같은 것을 고른다: 다른 출처의 화면이 neuron 머리를 몰라도 되게
      const asked = sum ? decodeURIComponent(sum[1]!) : PACK_PATH.test(url.pathname) ? url.searchParams.get("org") || null : null;
      if (asked !== null) {
        const target = await d.orgOfId(asked);
        const picked = req.headers["neuron-org"];
        if (typeof picked === "string" && picked !== target) return send(res, 400, { error: "neuron-org 머리와 주소의 조직이 달라요" });
        req.headers["neuron-org"] = target;
      }
      const caller = await step("열쇠", () => sharedCaller(req, () => callerOf(d, check, login, req)));
      // 로그인을 단 서버는 막을 때 로그인 길을 함께 알린다: 화면은 이 칸이 있을 때만 로그인 단추를 그린다(판정은 서버).
      // 로그인 세션의 번호가 어느 조직에도 없으면 새 조직을 만드는 길도 알린다
      if ("error" in caller) {
        const number = login && !req.headers.authorization ? login.session(req.headers.cookie) : undefined;
        const found = number && caller.error === NO_ORG ? { found: FOUND_PATH } : {};
        // 로그인한 번호가 여러 조직에 들었거나 고른 조직에 없으면 든 조직들을 알린다: 화면은 이 칸이 있을 때만 조직 고르기를 그린다
        const orgs = number && caller.error !== NO_ORG ? await d.numberOrgs(number) : [];
        return send(res, 401, login ? { ...caller, login: LOGIN_PATH, ...found, ...(orgs.length ? { orgs } : {}) } : caller);
      }
      org = caller.org;
      by = caller.number ?? caller.who ?? (caller.door !== undefined ? `door:${caller.door}` : undefined);
      // 부르는 쪽 한도: 조직·계정·범위마다 센다(한 조직의 쏟는 부름이 다른 조직을 늦추지 않게)
      {
        const t = counted.take(`c:${caller.org}\u0000${caller.who ?? ""}\u0000${caller.scope ?? ""}`, rate.limits.caller.perMinute, Date.now());
        if (!t.ok) return tooMany(res, t.retryAfter);
      }
      // 그리기는 읽기만 한다(그린 것을 저장하지 않는다): 읽기만 허락한 확인표도 부른다
      if (url.pathname === "/v1/renders") {
        if (req.method !== "POST") return send(res, 405, { error: "없는 동작이에요" });
        if (!render) return send(res, 501, { error: "이 서버는 그리기를 달지 않았어요" });
        const v = renderRequestIn(await json(req));
        if (typeof v === "string") return send(res, 400, { error: v });
        // 주입 요청을 센다(플랜 한도): 세기가 실패해도 그리기는 그대로 준다(한 부분의 실패는 그 안에)
        await d.countRender(caller).catch((e: unknown) => console.error(`neuron: 주입 요청을 세지 못했어요(${caller.org}): ${e instanceof Error ? e.message : String(e)}`));
        const [items, links, files] = await Promise.all([d.docItems(caller), d.links(caller), d.renderFiles(caller)]);
        const drawn = render(v, items, links, files);
        // 못 그린 것(unread)을 센다: 세기가 실패해도 그리기는 그대로 준다
        if (drawn.fill) await d.countFill(caller, drawn.fill).catch((e: unknown) => console.error(`neuron: 그리기 채우기를 세지 못했어요(${caller.org}): ${e instanceof Error ? e.message : String(e)}`));
        return send(res, 200, drawn.response);
      }
      // 문 열쇠는 원천 요청 길만 부른다(그 안의 판정은 door.store가 한다)
      if (caller.door !== undefined && url.pathname !== "/v1/store") return send(res, 403, { error: DOOR_ONLY });
      // 원천 요청 길은 읽기 할 일이 POST로 온다: 읽기만 허락한 확인표의 쓰기는 door.store의 쓰기 문(put·tx)이 막는다
      if (caller.readOnly && req.method !== "GET" && url.pathname !== "/v1/store") return send(res, 403, { error: READ_ONLY });
      const life = /^\/v1\/memory\/([^/]+)\/lifecycle$/.exec(url.pathname);
      if (life) {
        const book = decodeURIComponent(life[1]!);
        if (!ID.test(book)) return send(res, 400, { error: `책 id 모양이 아니에요: ${book}` });
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const g = await d.memoryLifecycle(caller, book);
        return send(res, g.ok ? 200 : g.reason ? 409 : 403, g);
      }
      // 맥락(concept:context): GET은 최근 맥락(창은 서버가 정한다), POST는 한 줄 더하기. 기억(facts)과 다른 길이다
      const ctx = /^\/v1\/memory\/([^/]+)\/context$/.exec(url.pathname);
      if (ctx) {
        const book = decodeURIComponent(ctx[1]!);
        if (!ID.test(book)) return send(res, 400, { error: `책 id 모양이 아니에요: ${book}` });
        if (req.method === "GET") { const g = await d.contextSection(caller, book); return send(res, g.ok ? 200 : 403, g); }
        if (req.method !== "POST") return send(res, 405, { error: "없는 동작이에요" });
        const o = ((await json(req)) ?? {}) as Record<string, unknown>;
        if (typeof o.line !== "string") return send(res, 400, { error: "line은 글이어야 해요" });
        if (o.why !== undefined && typeof o.why !== "string") return send(res, 400, { error: "why는 글이어야 해요" });
        const r = await d.addContext(caller, book, o.line, o.why as string | undefined);
        return send(res, r.ok ? 200 : 403, r);
      }
      const fact = /^\/v1\/memory\/([^/]+)\/facts$/.exec(url.pathname);
      if (fact) {
        const book = decodeURIComponent(fact[1]!);
        if (!ID.test(book)) return send(res, 400, { error: `책 id 모양이 아니에요: ${book}` });
        if (req.method !== "POST") return send(res, 405, { error: "없는 동작이에요" });
        const o = ((await json(req)) ?? {}) as Record<string, unknown>;
        if (typeof o.title !== "string") return send(res, 400, { error: "title은 글이어야 해요" });
        if (o.replaces !== undefined && (typeof o.replaces !== "string" || !ID.test(o.replaces))) return send(res, 400, { error: "replaces는 행 id여야 해요" });
        if (o.why !== undefined && typeof o.why !== "string") return send(res, 400, { error: "why는 글이어야 해요" });
        const r = await d.addFact(caller, book, o.title, o.replaces as string | undefined, o.why as string | undefined);
        return send(res, r.ok ? 200 : 403, r);
      }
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
      if (url.pathname === "/v1/agents") {
        if (req.method !== "POST") return send(res, 405, { error: "없는 동작이에요" });
        const o = ((await json(req)) ?? {}) as Record<string, unknown>;
        if (typeof o.who !== "string" || typeof o.role !== "string" || !(ROLES as readonly string[]).includes(o.role)) return send(res, 400, { error: "who는 글, role은 owner·admin·edit·read 가운데 하나여야 해요" });
        // number가 있으면 번호로 잇기(열쇠 없음): 고를 수 있는 번호는 로그인이 받아 서명해 둔 내 에이전트 목록뿐이다
        if (o.number !== undefined) {
          if (typeof o.number !== "string") return send(res, 400, { error: "number는 글이어야 해요" });
          const owned = (!req.headers.authorization && login?.agents(req.headers.cookie)?.agents.map((a) => a.number)) || [];
          const r = await d.connectAgentNumber(caller, owned, o.number, o.who, o.role as Role);
          return send(res, r.ok ? 201 : blockedCode(r), r);
        }
        const r = await d.addAgent(caller, o.who, o.role as Role);
        return send(res, r.ok ? 201 : blockedCode(r), r);
      }
      if (url.pathname === "/v1/agents/owned") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        // 로그인한 사람이 번호 망에 가진 에이전트(그때 받은 목록)와 이 조직에 이미 이어진 번호. 목록이 없으면 받으러 갈 길(pick)을 알린다
        const got = !req.headers.authorization ? login?.agents(req.headers.cookie) : undefined;
        const pick = login?.agentsOn && !req.headers.authorization ? `${LOGIN_PATH}?agents=1` : null;
        return send(res, 200, { agents: got?.agents ?? null, ...(got?.cut ? { cut: got.cut } : {}), linked: await d.linkedNumbers(caller), pick });
      }
      if (url.pathname === "/v1/keys") {
        // 문 열쇠 등록(서비스 열쇠만): { id, door, keyHash }. 값은 받지 않고 sha256만 받는다
        if (req.method === "POST") {
          const o = ((await json(req)) ?? {}) as Record<string, unknown>;
          if (typeof o.id !== "string" || typeof o.door !== "string" || typeof o.keyHash !== "string") return send(res, 400, { error: "id·door·keyHash는 글이어야 해요" });
          const r = await d.doorKey(caller, o.id, o.door, o.keyHash);
          return send(res, r.ok ? 201 : blockedCode(r), r);
        }
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const r = await d.agentKeys(caller);
        return send(res, blockedCode(r), r);
      }
      const ky = /^\/v1\/keys\/([^/]+)$/.exec(url.pathname);
      if (ky) {
        if (req.method !== "DELETE") return send(res, 405, { error: "없는 동작이에요" });
        const r = await d.revokeKey(caller, decodeURIComponent(ky[1]!));
        return send(res, blockedCode(r), r);
      }
      if (url.pathname === "/v1/members") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        return send(res, 200, { members: await d.members(caller) });
      }
      const mb = /^\/v1\/members\/([^/]+)(\/keys|\/number)?$/.exec(url.pathname);
      if (mb) {
        const who = decodeURIComponent(mb[1]!);
        if (!WHO.test(who)) return send(res, 400, { error: `계정 모양이 아니에요: ${who}` });
        if (mb[2] === "/keys" && req.method === "POST") { const r = await d.memberKey(caller, who); return send(res, blockedCode(r), r); }
        if (mb[2] === "/number" && req.method === "PUT") {
          const n = ((await json(req)) ?? {}) as Record<string, unknown>;
          if (typeof n.number !== "string") return send(res, 400, { error: "number는 글이어야 해요" });
          const r = await d.memberNumber(caller, who, n.number);
          return send(res, blockedCode(r), r);
        }
        if (!mb[2] && req.method === "DELETE") { const r = await d.dropMember(caller, who); return send(res, blockedCode(r), r); }
        if (!mb[2] && req.method === "PUT") {
          const v = memberIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.putMember(caller, who, v.kind, v.roles);
          return send(res, blockedCode(r), r);
        }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      const sc = /^\/v1\/scopes\/([^/]+)$/.exec(url.pathname);
      if (sc) {
        const id = decodeURIComponent(sc[1]!);
        if (req.method !== "PUT") return send(res, 405, { error: "없는 동작이에요" });
        const o = ((await json(req)) ?? {}) as Record<string, unknown>;
        const parent = o.parent ?? null, owner = o.owner ?? null;
        if (!ID.test(id) || (parent !== null && (typeof parent !== "string" || !ID.test(parent))) || (owner !== null && (typeof owner !== "string" || !WHO.test(owner)))) return send(res, 400, { error: "범위·위 범위·주인 모양이 아니에요" });
        const r = await d.putScope(caller, id, parent as string | null, owner as string | null);
        return send(res, blockedCode(r), r);
      }
      const pr = /^\/v1\/proposals(?:\/([^/]+)(\/votes)?)?$/.exec(url.pathname);
      if (pr) {
        const id = pr[1] ? decodeURIComponent(pr[1]) : undefined;
        if (id !== undefined && !/^p-[0-9a-f]{12}$/.test(id)) return send(res, 400, { error: `제안 id 모양이 아니에요: ${id}` });
        if (!id && req.method === "GET") return send(res, 200, { proposals: await d.proposals(caller, url.searchParams.get("mine") === "1") });
        if (!id && req.method === "POST") {
          const v = proposalIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.propose(caller, v);
          return send(res, blockedCode(r), r);
        }
        if (id && !pr[2] && req.method === "GET") { const r = await d.proposal(caller, id); return send(res, blockedCode(r), r); }
        if (id && pr[2] && req.method === "POST") {
          const o = (await json(req)) as Record<string, unknown> | undefined;
          if (!o || (o.decision !== "approve" && o.decision !== "reject")) return send(res, 400, { error: "decision은 approve나 reject예요" });
          if (o.why !== undefined && typeof o.why !== "string") return send(res, 400, { error: "why는 글이어야 해요" });
          const r = await d.vote(caller, id, { decision: o.decision, ...(typeof o.why === "string" ? { why: o.why } : {}), onBehalf: o.onBehalf === true });
          return send(res, blockedCode(r), r);
        }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      // 사람이 화면에서 원천 의도를 바로 고치기: GET은 고칠 수 있나와 까닭, POST는 고치기·버리기
      const it = /^\/v1\/intents\/([^/]+)$/.exec(url.pathname);
      if (it) {
        const id = decodeURIComponent(it[1]!);
        if (!ID.test(id)) return send(res, 400, { error: `항목 id 모양이 아니에요: ${id}` });
        if (req.method === "GET") { const r = await d.intentEdit(caller, id); return send(res, blockedCode(r), r); }
        if (req.method !== "POST") return send(res, 405, { error: "없는 동작이에요" });
        const v = intentEditIn(await json(req));
        if (typeof v === "string") return send(res, 400, { error: v });
        const r = await d.editIntent(caller, id, v);
        return send(res, blockedCode(r), r);
      }
      const inv = /^\/v1\/invites(?:\/([^/]+))?$/.exec(url.pathname);
      if (inv) {
        if (!inv[1] && req.method === "GET") { const r = await d.invites(caller); return send(res, blockedCode(r), r); }
        if (!inv[1] && req.method === "POST") {
          const o = ((await json(req)) ?? {}) as Record<string, unknown>;
          if (typeof o.who !== "string") return send(res, 400, { error: "who는 글이어야 해요" });
          if (!(ROLES as readonly string[]).includes(o.role as string)) return send(res, 400, { error: `role은 ${ROLES.join("·")}예요` });
          const r = await d.invite(caller, o.who, o.role as Role);
          return send(res, r.ok ? 201 : blockedCode(r), r);
        }
        if (inv[1] && req.method === "DELETE") { const r = await d.revokeInvite(caller, decodeURIComponent(inv[1])); return send(res, blockedCode(r), r); }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      const bu = /^\/v1\/bundles(?:\/([^/]+)(?:\/(publish|[1-9]\d{0,8}))?)?$/.exec(url.pathname);
      if (bu) {
        const id = bu[1] ? decodeURIComponent(bu[1]) : undefined;
        if (id !== undefined && !ID.test(id)) return send(res, 400, { error: `묶음 id 모양이 아니에요: ${id}` });
        // ?from=<조직>: 다른 조직이 낸 묶음 읽기(묶음은 공개). 비우면 제 조직
        const from = url.searchParams.get("from") ?? caller.org;
        if (!ID.test(from)) return send(res, 400, { error: `조직 id 모양이 아니에요: ${from}` });
        if (!id && req.method === "GET") return send(res, 200, { bundles: await d.bundles(caller, from) });
        if (id && bu[2] === "publish" && req.method === "POST") {
          const v = publishIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.publishBundle(caller, id, v);
          return send(res, r.ok ? 201 : blockedCode(r), r);
        }
        if (id && bu[2] && bu[2] !== "publish" && req.method === "GET") {
          if (url.searchParams.get("heads") === "1") { const h = await d.bundleHeads(caller, id, Number(bu[2]), from); return send(res, h.ok ? 200 : 403, h); }
          const r = await d.bundleVersion(caller, id, Number(bu[2]), from);
          return send(res, r.ok ? 200 : 403, r.ok ? r.copy : r);
        }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      if (url.pathname === "/v1/packs/waiting") return req.method === "GET" ? send(res, 200, await d.packsWaiting(caller)) : send(res, 405, { error: "없는 동작이에요" });
      if (url.pathname === "/v1/packs/items") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const f = packFind(url.searchParams);
        return typeof f === "string" ? send(res, 400, { error: f }) : send(res, 200, await d.findItems(caller, f));
      }
      if (url.pathname === "/v1/packs/tags") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const f = sortIn(url.searchParams);
        return typeof f === "string" ? send(res, 400, { error: f }) : send(res, 200, await d.itemTags(caller, f.sort));
      }
      const pk = /^\/v1\/packs(?:\/([^/]+)(?:\/([1-9]\d{0,8}))?)?$/.exec(url.pathname);
      if (pk) {
        const id = pk[1] ? decodeURIComponent(pk[1]) : undefined;
        if (id !== undefined && !ID.test(id)) return send(res, 400, { error: `묶음 id 모양이 아니에요: ${id}` });
        const none = { ok: false, blocked: true };
        if (!id && req.method === "GET") return send(res, 200, await d.packs(caller));
        if (!id && req.method === "POST") {
          const v = packIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.makePack(caller, v);
          return send(res, r.ok ? 201 : blockedCode(r), r);
        }
        if (id && pk[2] && req.method === "GET") {
          // ?from=<버전>: 그 버전에서 무엇이 바뀌었나. 비우면 바로 앞 버전
          const from = url.searchParams.get("from");
          if (from !== null && !/^[1-9]\d{0,8}$/.test(from)) return send(res, 400, { error: "from은 버전 번호예요" });
          const r = await d.packVersion(caller, id, Number(pk[2]), from === null ? undefined : Number(from));
          return send(res, r ? 200 : 403, r ?? none);
        }
        if (id && !pk[2] && req.method === "GET") { const r = await d.pack(caller, id); return send(res, r ? 200 : 403, r ?? none); }
        if (id && !pk[2] && req.method === "PUT") {
          const v = packEdit(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.editPack(caller, id, v);
          return send(res, blockedCode(r), r);
        }
        if (id && !pk[2] && req.method === "DELETE") { const r = await d.removePack(caller, id); return send(res, blockedCode(r), r); }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      const ap = /^\/v1\/agents(?:\/([^/]+))?\/packs$/.exec(url.pathname);
      if (ap) {
        if (!ap[1] && req.method === "PUT") {
          const v = firstIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.setFirst(caller, v);
          return send(res, blockedCode(r), r);
        }
        if (!ap[1]) return req.method === "GET" ? send(res, 200, await d.agentsPacks(caller)) : send(res, 405, { error: "없는 동작이에요" });
        if (!NUMBER.test(ap[1])) return send(res, 400, { error: "에이전트 번호(16자리)예요" });
        if (req.method === "GET") return send(res, 200, await d.agentPacks(caller, ap[1]));
        if (req.method === "POST") {
          const v = agentMove(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.moveAgent(caller, ap[1], v);
          return send(res, blockedCode(r), r);
        }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      const rc = /^\/v1\/receipts(?:\/([^/]+)\/([^/]+))?$/.exec(url.pathname);
      if (rc) {
        if (!rc[1] && req.method === "GET") return send(res, 200, { receipts: await d.receipts(caller) });
        if (!rc[1]) return send(res, 405, { error: "없는 동작이에요" });
        const from = decodeURIComponent(rc[1]), bundle = decodeURIComponent(rc[2]!);
        if (!ID.test(from) || !ID.test(bundle)) return send(res, 400, { error: "조직·묶음 id 모양이 아니에요" });
        if (req.method === "PUT") {
          const v = receiveIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.receive(caller, from, bundle, v.pin);
          return send(res, blockedCode(r), r);
        }
        if (req.method === "DELETE") { const r = await d.unreceive(caller, from, bundle); return send(res, blockedCode(r), r); }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      if (url.pathname === "/v1/export") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const r = await d.exportOrg(caller);
        return send(res, blockedCode(r), r.ok ? r.export : r);
      }
      if (url.pathname === "/v1/org/emer") {
        if (req.method !== "PUT") return send(res, 405, { error: "없는 동작이에요" });
        const o = ((await json(req)) ?? {}) as Record<string, unknown>;
        if (typeof o.id !== "string") return send(res, 400, { error: "id에 Emer 조직 id를 적어요" });
        if (o.assertion !== undefined && typeof o.assertion !== "string") return send(res, 400, { error: "assertion은 전화망 확인표 글이에요" });
        const r = await d.linkEmerOrg(caller, o.id, o.assertion as string | undefined);
        return send(res, blockedCode(r), r);
      }
      if (url.pathname === "/v1/org") {
        if (req.method !== "DELETE") return send(res, 405, { error: "없는 동작이에요" });
        const o = ((await json(req)) ?? {}) as Record<string, unknown>;
        if (typeof o.confirm !== "string") return send(res, 400, { error: "confirm에 지울 조직 id를 적어요" });
        const r = await d.eraseOrg(caller, o.confirm);
        return send(res, blockedCode(r), r);
      }
      if (sum) {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        return send(res, 200, await d.orgSummary(caller));
      }
      if (url.pathname === "/v1/me") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        return send(res, 200, await d.me(caller));
      }
      if (url.pathname === "/v1/policy") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const scope = url.searchParams.get("scope") ?? ORG_SCOPE;
        if (scope !== ORG_SCOPE && !ID.test(scope)) return send(res, 400, { error: `범위 모양이 아니에요: ${scope}` });
        const r = await d.policy(caller, scope);
        return send(res, blockedCode(r), r);
      }
      if (url.pathname === "/v1/events") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const after = Number(url.searchParams.get("after") ?? 0), proposal = url.searchParams.get("proposal") ?? undefined;
        if (!Number.isInteger(after) || after < 0) return send(res, 400, { error: "after는 0 이상의 정수예요" });
        return send(res, 200, { events: await d.events(caller, after, proposal) });
      }
      if (url.pathname === "/v1/tick") {
        if (req.method !== "POST") return send(res, 405, { error: "없는 동작이에요" });
        return send(res, 200, { ok: true, events: await d.tick(caller) });
      }
      // 문서 몇 개분만: 자리의 시작 훅이 문서 몇 개를 읽으려고 항목 목록을 통째로 받지 않게
      if (url.pathname === DOCS_PATH) {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const refs = url.searchParams.getAll("ref"), heads = url.searchParams.getAll("head");
        if (refs.length + heads.length > DOCS_MAX) return send(res, 400, { error: `한 번에 문서 ${DOCS_MAX}개까지예요` });
        return send(res, 200, await step("읽기", () => d.docs(caller, refs, heads)));
      }
      const lk = /^\/v1\/links(?:\/([^/]+))?$/.exec(url.pathname);
      if (lk) {
        const from = lk[1] ? decodeURIComponent(lk[1]) : url.searchParams.get("from") ?? undefined;
        if (from !== undefined && !ID.test(from)) return send(res, 400, { error: `항목 id 모양이 아니에요: ${from}` });
        if (req.method === "GET") return send(res, 200, { links: await step("읽기", () => d.links(caller, from)) });
        if (req.method === "PUT" && lk[1]) {
          const v = linksIn(await json(req));
          if (typeof v === "string") return send(res, 400, { error: v });
          const r = await d.putLinks(caller, from!, v.links, v.why);
          return send(res, r.ok ? 200 : 403, r);
        }
        return send(res, 405, { error: "없는 동작이에요" });
      }
      // 원천 요청 하나(설계 95cb1896 11-2 길 A′): 원천 길의 요청을 엔진 하나가 조직 항목 위에서 한다. 답은 원천 길의 답 모양({ json } 또는 { error }) 그대로
      if (url.pathname === "/v1/store") {
        if (req.method !== "POST") return send(res, 405, { error: "없는 동작이에요" });
        const v = (await json(req)) as { call?: unknown; why?: unknown } | null;
        const call = v && typeof v === "object" ? v.call : undefined;
        if (!call || typeof call !== "object" || Array.isArray(call) || typeof (call as { op?: unknown }).op !== "string") return send(res, 400, { error: "call은 할 일(op)이 든 원천 요청이에요" });
        if (v!.why !== undefined && typeof v!.why !== "string") return send(res, 400, { error: "why는 글이에요" });
        // 느림 줄에 할 일(op)을 함께 적는다: 원천 정본을 neuron으로 옮긴 뒤(0.616.0) 이 길이 모든 원천 읽기·쓰기를 받아, 어느 할 일이 1초를 넘는지 길만으로는 못 가렸다
        const op = (call as { op: string }).op;
        // 읽기는 읽은 문서(ref)도 적는다: 몰림 때 같은 문서를 여럿이 읽는지(답을 나눠 쓸 수 있나)를 가른다
        const ref = (call as { ref?: unknown }).ref;
        if (/^[A-Za-z]{1,32}$/.test(op)) path = `${url.pathname}?op=${op}${typeof ref === "string" && ID.test(ref) ? `&ref=${ref}` : ""}`;
        const meter: QueryMeter = { n: 0, ms: 0 };
        const a = await step("저장", () => d.store(caller, call as { op: string }, v!.why as string | undefined, meter));
        steps.push([`질의 ${meter.n}회`, meter.ms]);
        if (meter.top) steps.push([`가장 느린 질의(${meter.top.rows}줄 ${meter.top.what})`, meter.top.ms]);
        return send(res, 200, a.error !== undefined ? { error: a.error } : { json: a.json ?? null });
      }
      if (url.pathname === "/v1/index") {
        if (req.method !== "GET") return send(res, 405, { error: "없는 동작이에요" });
        const kind = url.searchParams.get("kind") ?? undefined;
        if (kind !== undefined && !ID.test(kind)) return send(res, 400, { error: `종류 모양이 아니에요: ${kind}` });
        return send(res, 200, { lines: await d.index(caller, kind, url.searchParams.get("print") === "1") });
      }
      const m = /^\/v1\/items(?:\/([^/]+))?$/.exec(url.pathname);
      if (!m) return send(res, 404, { error: "없는 길이에요" });
      const id = m[1] ? decodeURIComponent(m[1]) : undefined;
      if (req.method === "GET" && !id) {
        const kinds = url.searchParams.getAll("kind");
        const bad = kinds.find((k) => !ID.test(k));
        if (bad !== undefined) return send(res, 400, { error: `종류 모양이 아니에요: ${bad}` });
        const items = await step("읽기", () => d.listItemsJson(caller, kinds));
        if (!acceptsGzip(req)) { res.writeHead(200, { "content-type": "application/json", vary: "accept-encoding" }); return res.end(`{"items":${items.text}}`); }
        const gz = await step("압축", () => gzipped(items));
        res.writeHead(200, { "content-type": "application/json", "content-encoding": "gzip", vary: "accept-encoding" });
        return res.end(gz);
      }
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
      if (e instanceof Refused) return send(res, 409, { error: e.message });
      // 안쪽 실패의 글(SQL·스택)은 밖에 내지 않고 로그에만 남긴다 @intent principle:data.fail-loudly@1
      console.error(`neuron: ${req.method} ${req.url} 실패: ${(e as Error).stack ?? String(e)}`);
      return send(res, 500, { error: "서버 안에서 실패했어요" });
    }
  });
}
