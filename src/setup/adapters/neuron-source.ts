/**
 * neuron 원천 어댑터(걸음 2 새 그리기 나란히): 원천 포트(Source)를 neuron의 항목·관계 줄로 구현한다. 문서는 머리 항목과 행 항목에서 되읽어
 * 원천이 준 모양(SourceDoc) 그대로 돌려주므로, 모으기·모듈 17개는 바꾸지 않고 같은 코드로 돈다(rule:neuron.abstract-first: 추상은 그대로, 구현만 더함).
 * 나란히 도는 동안은 읽기만 한다: 쓰기는 지금 길(원천)이 정본이라 여기서 쓰면 정본이 둘이 된다(principle:meta.one-source). 쓰기를 부르면 분명히 실패한다.
 * 읽을 문서 몫만 받는다(GET /v1/docs, 함께 온 읽기는 요청 하나로): 문서 몇 개를 읽으려고 조직의 문서 항목 모두(gzip 3.4MB)를 시작마다 받아
 * 공개 문이 내보내는 양의 88%가 이 서버였다(2026-12-26, 전화 대화 0f024e86a9ba5cb03b59). HTTP는 포트로 받는다(시험은 가짜)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
import type { Source } from "../../contracts/source";
import { DOCS_MAX, docsPath } from "../../contracts/docs-path";
import { DOC_ITEM_KINDS, docOfNeuron, itemsPath, type ItemOut, type LinkOut } from "../domain/neuron-rows";

/** neuron에 GET 하나(경로 → JSON). 실패는 던진다 */
export type NeuronGet = (path: string) => Promise<unknown>;

/**
 * neuron에 내는 Bearer 값을 부를 때마다 주는 길: 서비스 열쇠는 늘 같은 값, 전화망 확인표는 기한 전에 새로 받는다(adapters/neuron-assertion).
 * org가 있으면(조직 값 neuron.org) 부름마다 neuron-org 머리로 실어, 그 조직의 번호·열쇠가 아니면 neuron이 막는다
 */
export type NeuronBearer = (() => Promise<string>) & { readonly org?: string };

/** 부르는 쪽이 고른 neuron 조직을 싣는 머리(서버 callerOf가 읽는다) */
export const NEURON_ORG_HEADER = "neuron-org";

/** Bearer 길에 조직을 붙인다(없으면 그대로) */
export const bearerOfOrg = (bearer: () => Promise<string>, org: string | undefined): NeuronBearer => (org ? Object.assign(() => bearer(), { org }) : bearer);

/**
 * neuron 부름의 들어가는 머리: Bearer와, 고른 조직이 있으면 neuron-org. 부르는 곳마다 이 하나로 짓는다(principle:code.one-implementation)
 * @intent principle:data.fail-loudly@1 principle:code.server-judges@1
 */
export const neuronAuth = async (bearer: NeuronBearer): Promise<Record<string, string>> => ({ authorization: `Bearer ${await bearer()}`, ...(bearer.org ? { [NEURON_ORG_HEADER]: bearer.org } : {}) });

/** neuron 서비스 주소와 Bearer 길(서비스 열쇠나 전화망 확인표)로 GET 하는 길 */
export const neuronGet = (url: string, bearer: NeuronBearer, fetcher: typeof fetch = fetch): NeuronGet => async (path) => {
  const r = await fetcher(`${url.replace(/\/$/, "")}${path}`, { headers: await neuronAuth(bearer) });
  if (!r.ok) throw new Error(`neuron GET ${path} ${r.status}: ${await r.text()}`);
  return r.json();
};

/** neuron 서버 그리기(POST /v1/renders, 계약 contracts/render)를 부르는 길: 본문을 보내고 응답 JSON을 돌려준다(모양은 쓰임새가 경계에서 본다). 실패는 던진다 */
export const neuronRender = (url: string, bearer: NeuronBearer, fetcher: typeof fetch = fetch) => async (req: unknown): Promise<unknown> => {
  const r = await fetcher(`${url.replace(/\/$/, "")}/v1/renders`, { method: "POST", body: JSON.stringify(req), headers: { ...(await neuronAuth(bearer)), "content-type": "application/json" } });
  if (!r.ok) throw new Error(`neuron POST /v1/renders ${r.status}: ${await r.text()}`);
  return r.json();
};

const READ_ONLY = "neuron 원천은 나란히 도는 동안 읽기만 해요(쓰기는 지금 원천이 정본)";

type Lines = { items: ItemOut[]; links: LinkOut[] };
/** 옛 서버(문서 길을 모름)의 답: 모르는 문서는 404가 아니라 빈 답이라, 404는 길이 없다는 뜻뿐이다 */
const noDocsPath = (e: unknown) => / 404: /.test((e as Error).message);

export function neuronSource(get: NeuronGet): Source {
  // @until 2027-01-31 문서 길(/v1/docs)을 모르는 옛 서버에서 모두 받던 길(all)
  let all: Promise<Lines> | undefined;
  const loadAll = () => (all ??= Promise.all([get(itemsPath(DOC_ITEM_KINDS)), get("/v1/links")]).then(([i, l]) => ({ items: (i as Lines).items, links: (l as Lines).links })));
  const load = async (refs: readonly string[], heads: readonly string[]): Promise<Lines> => {
    if (all) return all;
    try { return (await get(docsPath(refs, heads))) as Lines; } catch (e) {
      if (!noDocsPath(e)) throw e;
      return loadAll().catch((x: unknown) => { all = undefined; throw x; });
    }
  };
  // 한 차례(같은 매크로태스크)에 온 읽기는 요청 하나로 묶는다
  type Ask = { ref: string; rows: boolean; go: (l: Lines) => void; no: (e: unknown) => void };
  let asks: Ask[] = [];
  const flush = () => {
    const q = asks;
    asks = [];
    for (let i = 0; i < q.length; i += DOCS_MAX) {
      const part = q.slice(i, i + DOCS_MAX), of = (rows: boolean) => part.filter((a) => a.rows === rows).map((a) => a.ref);
      load(of(true), of(false)).then((l) => part.forEach((a) => a.go(l)), (e: unknown) => part.forEach((a) => a.no(e)));
    }
  };
  const ask = (ref: string, rows: boolean) => new Promise<Lines>((go, no) => { if (!asks.length) setTimeout(flush, 0); asks.push({ ref, rows, go, no }); });
  // 같은 문서는 어댑터 하나(세션 하나의 모으기)에 한 번만 받는다. 못 받은 것은 두지 않는다
  const got = new Map<string, Promise<Lines>>();
  // 가져오지 못하면 원천에 닿지 못한 것(network)으로, neuron이 모르는 문서는 까닭 없이(모으기가 키 실패처럼 막는다: 조용히 빈 문서로 두지 않는다)
  const read: Source["read"] = async (ref, opts) => {
    const rows = opts?.rows !== false, key = `${rows ? "read" : "head"}.${ref}`;
    if (opts?.fresh) got.delete(key);
    let p = got.get(key);
    if (!p) { p = ask(ref, rows); got.set(key, p); }
    let l: Lines;
    try { l = await p; } catch (e) { got.delete(key); return { ok: false, error: (e as Error).message, cause: "network" }; }
    const doc = rows ? docOfNeuron(ref, l.items, l.links) : docOfNeuron(ref, l.items.filter((i) => i.id === ref), []);
    return doc ? { ok: true, ...doc } : { ok: false, error: `neuron에 ${ref} 문서가 없어요(들이지 않은 문서)` };
  };
  const no = async () => ({ ok: false as const, error: READ_ONLY });
  return {
    read,
    async rows(ref) {
      const d = await read(ref);
      if (!d.ok) return { ok: false, error: d.error };
      if (!d.rows) return { ok: false, error: `${ref}는 데이터베이스가 아니에요` };
      return { ok: true, rows: d.rows.map((r) => ({ id: r.id, title: r.title, body: r.body, revision: r.revision, values: r.values })) };
    },
    add: no, set: no, setText: no, append: no, addFields: no, addDoc: no,
  };
}

/**
 * neuron에 들이는 길(걸음 2 자리마다, 쓰임새 render-sync의 포트 NeuronStore): 이 자리 키로 읽은 원천을 항목·관계 줄·메모리로 쓴다.
 * 위의 원천 어댑터는 그대로 읽기만 한다: 들이기는 나란히 보기의 바탕(지금 원천이 정본, neuron은 그 사본)을 놓는 일이라 원천 포트의 쓰기와 다르다
 */
export function neuronStore(url: string, bearer: NeuronBearer, fetcher: typeof fetch = fetch) {
  const call = async (path: string, init?: { method: string; body: unknown }) => {
    const r = await fetcher(`${url.replace(/\/$/, "")}${path}`, { ...(init ? { method: init.method, body: JSON.stringify(init.body) } : {}), headers: { ...(await neuronAuth(bearer)), "content-type": "application/json" } });
    if (!r.ok) throw new Error(`neuron ${init?.method ?? "GET"} ${path} ${r.status}: ${await r.text()}`);
    return (await r.json()) as Record<string, unknown>;
  };
  return {
    items: async (kinds: readonly string[]) => (await call(itemsPath(kinds))).items as ItemOut[],
    links: async () => (await call("/v1/links")).links as { from: string; name: string; to: string; rev: number | null }[],
    putItem: async (it: ItemOut, why: string) => { await call(`/v1/items/${encodeURIComponent(it.id)}`, { method: "PUT", body: { kind: it.kind, line: it.line, body: it.body, ...(it.scope ? { scope: it.scope } : {}), why } }); },
    putLinks: async (id: string, links: readonly { name: string; to: string; rev: null }[], why: string) => {
      const r = await call(`/v1/links/${encodeURIComponent(id)}`, { method: "PUT", body: { links, why } });
      return { added: r.added as number, removed: r.removed as number };
    },
    putMemory: async (m: { doc: string; intro: string; rows: readonly unknown[] }, why: string) => {
      const r = await call(`/v1/memory/${encodeURIComponent(m.doc)}`, { method: "PUT", body: { intro: m.intro, rows: m.rows, why } });
      return { added: r.added as number, changed: r.changed as number, same: r.same as number };
    },
  };
}
