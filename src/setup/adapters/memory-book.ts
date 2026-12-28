/**
 * 기억 책 한 조각(neuron 서버 책을 세션에 싣고 사실을 더하는 길): 저장소도 선언도 없는 자리(NPC 뿌리)에서 돌고, 프로젝트 세션 메모리가 서버 책으로 옮겨 오면 같은 조각을 쓴다(principle:code.one-implementation).
 * 어느 책인지(책 id)와 그 책에 드는 표는 띄우는 쪽(자리)이 정해 넘긴다: 조각은 책을 고르지 않고, 받은 책 하나만 읽고 쓴다(principle:code.know-nothing-now).
 * 색인 그리기·더하기·대체·막기 판정은 모두 서버가 한다(GET /v1/memory/<책>, POST /v1/memory/<책>/facts): 여기는 부르고 글로 옮기기만 한다(principle:code.server-judges).
 * 문은 둘이다: 시작 훅(start, 색인을 맥락으로 싣는다, 못 읽어도 세션은 막지 않는다)과 stdio MCP(Bash 없는 세션도 쓰는 memory_remember·memory_read). HTTP와 Bearer는 포트로 받는다
 * @intent principle:code.one-implementation@1 principle:code.server-judges@3 principle:code.ports-adapters@1 principle:code.contain-failure@1 principle:data.fail-loudly@1 rule:neuron.repo-free@1
 */
import { REMEMBER_MAX } from "../../contracts/memory";
import { bodyLine } from "./http";
import { type NeuronBearer, neuronAuth } from "./neuron-source";

/** 띄우는 쪽이 책 id를 넘기는 환경 변수(시작 훅과 MCP가 같은 값을 읽는다) */
export const MEMORY_BOOK_ENV = "NEURON_MEMORY_BOOK";

/** 서버가 그린 색인: text는 싣는 글(상한까지), hidden은 상한에 걸려 싣지 않은 줄 수 */
export type BookIndex = { text: string; count: number; over: boolean; hidden: number };

export type MemoryBook = {
  read(): Promise<{ ok: true; index: BookIndex } | { ok: false; why: string }>;
  add(line: string, replaces?: string): Promise<{ ok: true; id: string } | { ok: false; why: string }>;
};

/** 책 하나의 서버 길 부르기(기억과 맥락이 같은 길·같은 표를 쓴다) */
function bookCall(url: string, bearer: NeuronBearer, book: string, fetcher: typeof fetch) {
  const at = `${url.replace(/\/$/, "")}/v1/memory/${encodeURIComponent(book)}`;
  return async (path: string, init?: { method: string; body: unknown }): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; why: string }> => {
    let r: Response;
    try {
      r = await fetcher(at + path, { method: init?.method ?? "GET", headers: { ...(await neuronAuth(bearer)), ...(init ? { "content-type": "application/json" } : {}) }, ...(init ? { body: JSON.stringify(init.body) } : {}) });
    } catch (e) { return { ok: false, why: `neuron에 닿지 못했어요: ${e instanceof Error ? e.message : String(e)}` }; }
    const text = await r.text();
    let body: unknown;
    try { body = JSON.parse(text); } catch { return { ok: false, why: `neuron ${r.status}: ${bodyLine(text, 200)}` }; }
    const o = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    if (!r.ok || o.ok === false) return { ok: false, why: `neuron ${r.status}: ${typeof o.reason === "string" ? o.reason : typeof o.error === "string" ? o.error : "막혔어요"}` };
    return { ok: true, body: o };
  };
}

/** 책 하나에 드는 길(어댑터): 서버 주소·Bearer 길·책 id */
export function memoryBook(url: string, bearer: NeuronBearer, book: string, fetcher: typeof fetch = fetch): MemoryBook {
  const call = bookCall(url, bearer, book, fetcher);
  return {
    async read() {
      const r = await call("");
      if (!r.ok) return r;
      const b = r.body;
      if (typeof b.text !== "string" || typeof b.count !== "number") return { ok: false, why: "neuron 색인 답의 모양이 틀렸어요(text 글과 count 수가 있어야 해요)" };
      return { ok: true, index: { text: b.text, count: b.count, over: b.over === true, hidden: typeof b.hidden === "number" ? b.hidden : 0 } };
    },
    async add(line, replaces) {
      const r = await call("/facts", { method: "POST", body: { title: line, ...(replaces ? { replaces } : {}), why: "memory remember" } });
      if (!r.ok) return r;
      return typeof r.body.id === "string" ? { ok: true, id: r.body.id } : { ok: false, why: "neuron 더하기 답에 id가 없어요" };
    },
  };
}

/** 서버가 창(상한·기간)으로 고른 최근 맥락: 판정은 서버(contracts/context recentContext)가 한다 */
export type ContextRead = { ok: true; text: string; shown: number; hidden: number; old: number; count: number } | { ok: false; why: string };
/** 맥락 책(concept:context): 기억 책 id가 열쇠인 짝 책. 끝 훅만 더하고 시작 훅이 읽는다 */
export type ContextBook = { recent(): Promise<ContextRead>; add(line: string): Promise<{ ok: true; id: string } | { ok: false; why: string }> };

export function contextBook(url: string, bearer: NeuronBearer, book: string, fetcher: typeof fetch = fetch): ContextBook {
  const call = bookCall(url, bearer, book, fetcher);
  return {
    async recent() {
      const r = await call("/context");
      if (!r.ok) return r;
      const b = r.body, n = (k: string) => (typeof b[k] === "number" ? (b[k] as number) : NaN);
      if (typeof b.text !== "string" || [n("shown"), n("hidden"), n("old"), n("count")].some(Number.isNaN)) return { ok: false, why: "neuron 맥락 답의 모양이 틀렸어요(text 글과 shown·hidden·old·count 수가 있어야 해요)" };
      return { ok: true, text: b.text, shown: n("shown"), hidden: n("hidden"), old: n("old"), count: n("count") };
    },
    async add(line) {
      const r = await call("/context", { method: "POST", body: { line, why: "memory end" } });
      if (!r.ok) return r;
      return typeof r.body.id === "string" ? { ok: true, id: r.body.id } : { ok: false, why: "neuron 맥락 더하기 답에 id가 없어요" };
    },
  };
}

/**
 * "최근 맥락" 절(순수): 기억 색인 아래 싣는다. 맥락 줄은 있었던 일이라 답의 근거로 쓰라고 말하고, 오래되면 빠지니 계속 알아야 할 것은 기억으로 올리라고 말한다(concept:context)
 * "기억이 아니라"로만 밝혔더니 모델이 줄에 실린 선호를 근거로 쓰지 않고 모른다고 답했다(2026-12-18 NPC 재기 G, 대화 b9fb61e8e296451566fa 차례 7)
 * 못 읽었으면 까닭 한 줄, 쌓인 것이 없으면 빈 글(절을 싣지 않는다)
 * @intent concept:context@1 principle:code.contain-failure@1 principle:data.fail-loudly@1 rule:neuron.repo-free@1
 */
export function contextText(r: ContextRead): string {
  if (!r.ok) return `최근 맥락을 싣지 못했어요(세션은 이어 가요): ${r.why}`;
  if (!r.shown) return "";
  const cut = r.hidden ? ` 상한에 걸려 더 오래된 ${r.hidden}줄은 싣지 않았어요.` : "";
  return `## 최근 맥락\n\n앞 대화에서 실제로 있었던 일이에요(끝 훅이 대화마다 적었어요, 최근 것부터). 상대가 알려 준 것·정한 것은 이 줄을 근거로 알고 답해요: 어떤 줄이 그때 몰랐다고 적었어도 다른 줄에 그 사실이 있으면 그 사실을 써요. 오래되면 실리지 않으니 계속 알아야 할 것은 기억으로 올려요.${cut}\n\n${r.text.trim()}`;
}

/**
 * 쓰는 법(시작 글 끝과 MCP 도구 설명이 같은 말을 쓴다): 언제 적는지를 분명히 말한다. "새로 안 사실은"만으로는 모델이 부르지 않아 책이 비었다(2026-12-17 NPC 재기, 대화 a34e979189029671375d 차례 53)
 * 책을 쓰는 쪽(사람 상대·일 세션)을 모르게 일반 말로 둔다(principle:code.know-nothing-now)
 */
const HOW = `다음 세션에도 알아야 할 사실(상대가 알려 준 것·정한 것·알아낸 것)을 듣거나 알게 되면, 그 차례 안에서 답하기 전에 memory_remember 도구로 한 줄(${REMEMBER_MAX}자까지)씩 더해요. 대화 글은 다음 세션에 실리지 않을 수 있고 이 책만 남아요. 바뀐 사실은 replaces에 옛 행 id를 주면 옛 줄은 지우지 않고 대체됨으로 둬요.`;

/**
 * 시작 글(순수): 책을 읽었으면 색인과 쓰는 법, 못 읽었으면 까닭 한 줄(세션은 막지 않는다: 기억 없이도 일은 이어진다)
 * @intent principle:code.contain-failure@1 principle:data.fail-loudly@1 rule:neuron.repo-free@1
 */
export function startText(book: string, r: Awaited<ReturnType<MemoryBook["read"]>>, context?: ContextRead): string {
  const ctx = context ? contextText(context) : "";
  if (!r.ok) return [`기억 책(${book})을 싣지 못했어요(세션은 이어 가요): ${r.why}`, ctx].filter(Boolean).join("\n\n");
  const i = r.index;
  const head = `## 기억 책(${book})\n\n${i.count ? "이 자리에서 전에 안 사실이에요." : "아직 적은 사실이 없어요."} ${HOW}`;
  const cut = i.over ? `\n\n(상한에 걸려 오래된 줄 ${i.hidden}개는 싣지 않았어요: memory_read로도 같은 색인이 와요)` : "";
  return [[head, i.text.trim()].filter(Boolean).join("\n\n") + cut, ctx].filter(Boolean).join("\n\n");
}

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string } };

export const MEMORY_MCP_PROTOCOL = "2025-06-18";
export const MEMORY_TOOLS = [
  {
    name: "memory_remember",
    description: `기억 책에 사실 한 줄을 더해요(다음 세션 시작에 실려요). ${HOW}`,
    inputSchema: { type: "object", properties: { line: { type: "string", description: `사실 한 줄(${REMEMBER_MAX}자까지, 줄바꿈 없이)` }, replaces: { type: "string", description: "이 줄이 바꾸는 옛 사실의 행 id(선택)" } }, required: ["line"] },
  },
  { name: "memory_read", description: "기억 책의 지금 색인을 다시 읽어요(시작에 실린 것과 같은 모양, 그사이 더한 줄 포함).", inputSchema: { type: "object", properties: {} } },
] as const;

const reply = (id: Msg["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const error = (id: Msg["id"], code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
const text = (ok: boolean, t: string) => ({ content: [{ type: "text", text: t }], isError: !ok });

/**
 * MCP 메시지 하나에 돌려줄 것(알림이면 null): 책은 띄울 때 받은 하나뿐이라 도구 인자에 책이 없다(세션이 다른 책을 고를 길을 주지 않는다)
 * @intent principle:code.server-judges@3
 */
export async function handleMemoryMcp(msg: Msg, book: string, port: MemoryBook, version: string): Promise<object | null> {
  if (msg.id === undefined || msg.id === null) return null;
  switch (msg.method) {
    case "initialize": return reply(msg.id, { protocolVersion: msg.params?.protocolVersion ?? MEMORY_MCP_PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: "neuron-memory", version } });
    case "ping": return reply(msg.id, {});
    case "tools/list": return reply(msg.id, { tools: MEMORY_TOOLS });
    case "tools/call": {
      const a = msg.params?.arguments ?? {};
      if (msg.params?.name === "memory_read") return reply(msg.id, text(true, startText(book, await port.read())));
      if (msg.params?.name === "memory_remember") {
        const line = typeof a.line === "string" ? a.line.trim() : "";
        if (!line) return reply(msg.id, text(false, "line(사실 한 줄)이 비었어요"));
        if (a.replaces !== undefined && typeof a.replaces !== "string") return reply(msg.id, text(false, "replaces는 행 id 글이에요"));
        const r = await port.add(line, a.replaces as string | undefined);
        return reply(msg.id, r.ok ? text(true, `더했어요: ${r.id}`) : text(false, `더하지 못했어요: ${r.why}`));
      }
      return error(msg.id, -32602, `모르는 도구 ${msg.params?.name}`);
    }
    default: return error(msg.id, -32601, `모르는 메서드 ${msg.method}`);
  }
}
