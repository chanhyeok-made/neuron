/**
 * 세 꼴(설계 판 2 7절): 같은 엔진을 파일 하나 · 스스로 띄운 서버 · 우리 서비스로 연다. 시나리오는 Client만 알고 꼴을 모른다.
 * - 파일 하나: 로그인 없음, 조직 1·주인 1 고정, 문을 바로 부른다
 * - 스스로 띄움: HTTP 서버 + 진짜 Postgres(NEURON_TEST_PG가 오면 그것, 없으면 embedded-postgres, engines.ts)
 * - 서비스: 띄워 둔 주소 NEURON_SERVICE_URL과 두 조직의 열쇠 NEURON_SERVICE_KEY_A·_B가 있을 때만
 */
import type { AddressInfo } from "node:net";
import type { MemoryRow } from "../../src/contracts/memory";
import type { EventOut, ProposalGot, ProposalIn, ProposalOut, Proposed, TurnOut, Voted } from "../src/approval";
import { type Caller, door, type Got, type IndexLine, type Item, type ItemIn, type Link, type LinkLine, type LinksPut, type MemoryImport } from "../src/door";
import { httpServer } from "../src/http";
import { migrate } from "../src/migrate";
import { enginePglite, enginePostgres } from "./engines";

export type Client = {
  put(it: ItemIn): Promise<{ status: number; item?: Item }>;
  get(id: string): Promise<{ status: number } & Got>;
  list(): Promise<Item[]>;
  index(kind?: string): Promise<{ status: number; lines?: IndexLine[] }>;
  importMemory(book: string, intro: string, rows: readonly MemoryRow[]): Promise<{ status: number } & Partial<MemoryImport>>;
  memorySection(book: string): Promise<{ status: number; text?: string; count?: number }>;
  putLinks(from: string, links: readonly Link[]): Promise<{ status: number } & LinksPut>;
  links(from?: string): Promise<LinkLine[]>;
  /** 승인(걸음 1c): 구성원·범위는 서비스 열쇠로, as(계정)는 그 계정으로 부르는 쪽 */
  member(who: string, kind: "person" | "agent", roles?: { scope: string; role: string }[]): Promise<{ status: number }>;
  scope(id: string, parent?: string | null, owner?: string | null): Promise<{ status: number }>;
  as(who: string): Promise<Client>;
  propose(p: ProposalIn): Promise<{ status: number } & Proposed>;
  vote(id: string, v: { decision: "approve" | "reject"; why?: string; onBehalf?: boolean }): Promise<{ status: number } & Voted>;
  proposal(id: string): Promise<{ status: number } & ProposalGot>;
  inbox(mine?: boolean): Promise<{ proposal: ProposalOut; turn: TurnOut }[]>;
  policy(scope?: string): Promise<{ status: number; scope?: string | null; lines?: { id: string }[] }>;
  events(proposal?: string): Promise<EventOut[]>;
  tick(): Promise<number>;
};
export type Opened = {
  /** 조직 하나의 부르는 쪽(파일 하나 꼴은 늘 같은 조직) */
  org(name: string): Promise<Client>;
  /** 열쇠를 들고 부르기(로그인이 있는 꼴만) */
  withKey?(raw: string): Client;
  close(): Promise<void>;
};
export type Form = { name: "file" | "self" | "service"; multiOrg: boolean; login: boolean; open(): Promise<Opened> | undefined };

const code = (r: { ok: boolean; reason?: string }) => (r.ok ? 200 : r.reason ? 409 : 403);

function httpClient(base: string, key: string): Client {
  const call = async (path: string, init?: RequestInit) => {
    const r = await fetch(`${base}${path}`, { ...init, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" } });
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  return {
    put: async (it) => { const { id, ...rest } = it; const r = await call(`/v1/items/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(rest) }); return { status: r.status, ...(r.body.item ? { item: r.body.item as Item } : {}) }; },
    get: async (id) => { const r = await call(`/v1/items/${encodeURIComponent(id)}`); return { status: r.status, ...(r.body as Got) }; },
    list: async () => ((await call("/v1/items")).body.items as Item[]) ?? [],
    index: async (kind) => { const r = await call(`/v1/index${kind === undefined ? "" : `?kind=${encodeURIComponent(kind)}`}`); return { status: r.status, ...(r.body.lines ? { lines: r.body.lines as IndexLine[] } : {}) }; },
    importMemory: async (book, intro, rows) => { const r = await call(`/v1/memory/${encodeURIComponent(book)}`, { method: "PUT", body: JSON.stringify({ intro, rows }) }); return { status: r.status, ...(r.body as Partial<MemoryImport>) }; },
    memorySection: async (book) => { const r = await call(`/v1/memory/${encodeURIComponent(book)}`); return { status: r.status, ...(r.body as { text?: string; count?: number }) }; },
    putLinks: async (from, links) => { const r = await call(`/v1/links/${encodeURIComponent(from)}`, { method: "PUT", body: JSON.stringify({ links }) }); return { status: r.status, ...(r.body as LinksPut) }; },
    links: async (from) => ((await call(`/v1/links${from === undefined ? "" : `?from=${encodeURIComponent(from)}`}`)).body.links as LinkLine[]) ?? [],
    member: async (who, kind, roles = []) => ({ status: (await call(`/v1/members/${encodeURIComponent(who)}`, { method: "PUT", body: JSON.stringify({ kind, roles }) })).status }),
    scope: async (id, parent = null, owner = null) => ({ status: (await call(`/v1/scopes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ parent, owner }) })).status }),
    as: async (who) => {
      const r = await call(`/v1/members/${encodeURIComponent(who)}/keys`, { method: "POST" });
      if (typeof r.body.key !== "string") throw new Error(`구성원 열쇠를 못 받았어요(${r.status}): ${JSON.stringify(r.body)}`);
      return httpClient(base, r.body.key);
    },
    propose: async (p) => { const r = await call("/v1/proposals", { method: "POST", body: JSON.stringify(p) }); return { status: r.status, ...(r.body as Proposed) }; },
    vote: async (id, v) => { const r = await call(`/v1/proposals/${id}/votes`, { method: "POST", body: JSON.stringify(v) }); return { status: r.status, ...(r.body as Voted) }; },
    proposal: async (id) => { const r = await call(`/v1/proposals/${id}`); return { status: r.status, ...(r.body as ProposalGot) }; },
    inbox: async (mine) => ((await call(`/v1/proposals${mine ? "?mine=1" : ""}`)).body.proposals as { proposal: ProposalOut; turn: TurnOut }[]) ?? [],
    policy: async (scope) => { const r = await call(`/v1/policy${scope === undefined ? "" : `?scope=${encodeURIComponent(scope)}`}`); return { status: r.status, ...(r.body as { scope?: string | null; lines?: { id: string }[] }) }; },
    events: async (proposal) => ((await call(`/v1/events${proposal ? `?proposal=${proposal}` : ""}`)).body.events as EventOut[]) ?? [],
    tick: async () => (await call("/v1/tick", { method: "POST" })).body.events as number,
  };
}

const file: Form = {
  name: "file", multiOrg: false, login: false,
  open: async () => {
    const e = await enginePglite.open();
    await migrate(e.owner);
    const d = door(await e.app());
    await d.createOrg("local");
    // 파일 하나 꼴은 로그인이 없다: 부르는 쪽을 바로 정한다(조직은 늘 local, as(계정)는 그 계정)
    const client = (who?: string): Client => {
      const me: Caller = who ? { org: "local", who } : { org: "local" };
      return {
        put: async (it) => ({ status: 200, item: await d.putItem(me, it) }),
        get: async (id) => { const g = await d.getItem(me, id); return { status: g.ok ? 200 : 403, ...g }; },
        list: () => d.listItems(me),
        index: async (kind) => ({ status: 200, lines: await d.index(me, kind) }),
        importMemory: async (book, intro, rows) => ({ status: 200, ...(await d.importMemory(me, book, intro, rows)) }),
        memorySection: async (book) => { const g = await d.memorySection(me, book); return g.ok ? { status: 200, text: g.text, count: g.count } : { status: 403 }; },
        putLinks: async (from, links) => { const r = await d.putLinks(me, from, links); return { status: r.ok ? 200 : 403, ...r }; },
        links: (from) => d.links(me, from),
        member: async (w, kind, roles = []) => ({ status: code(await d.putMember(me, w, kind, roles as { scope: string; role: "owner" }[])) }),
        scope: async (id, parent = null, owner = null) => ({ status: code(await d.putScope(me, id, parent, owner)) }),
        as: async (w) => client(w),
        propose: async (p) => { const r = await d.propose(me, p); return { status: code(r), ...r }; },
        vote: async (id, v) => { const r = await d.vote(me, id, v); return { status: code(r), ...r }; },
        proposal: async (id) => { const r = await d.proposal(me, id); return { status: code(r), ...r }; },
        inbox: (mine) => d.proposals(me, mine),
        policy: async (scope) => { const r = await d.policy(me, scope); return r.ok ? { status: 200, scope: r.scope, lines: r.lines } : { status: code(r) }; },
        events: (proposal) => d.events(me, 0, proposal),
        tick: () => d.tick(me),
      };
    };
    const c = client();
    return { org: async () => c, close: e.close };
  },
};

const self: Form = {
  name: "self", multiOrg: true, login: true,
  open: async () => {
    const e = await enginePostgres.open();
    await migrate(e.owner);
    const d = door(await e.app());
    const server = httpServer(d);
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return {
      org: async (name) => { await d.createOrg(name); return httpClient(base, await d.issueKey({ org: name }, `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)); },
      withKey: (raw) => httpClient(base, raw),
      close: async () => { await new Promise((ok) => server.close(ok)); await e.close(); },
    };
  },
};

const service: Form = {
  name: "service", multiOrg: true, login: true,
  open: () => {
    const { NEURON_SERVICE_URL: url, NEURON_SERVICE_KEY_A: a, NEURON_SERVICE_KEY_B: b } = process.env;
    if (!url || !a || !b) return undefined;
    // 조직 이름마다 열쇠 하나(처음 부른 이름이 a, 두 번째가 b): 시나리오 차례와 상관없이 같은 이름은 같은 조직이다
    const named = new Map<string, string>(), keys = [a, b];
    const keyOf = (name: string) => { if (!named.has(name)) { const k = keys[named.size]; if (!k) throw new Error(`서비스 꼴의 열쇠는 둘뿐이에요: ${name}`); named.set(name, k); } return named.get(name)!; };
    return Promise.resolve({ org: async (name: string) => httpClient(url, keyOf(name)), withKey: (raw: string) => httpClient(url, raw), close: async () => {} });
  },
};

export const FORMS: readonly Form[] = [file, self, service];
