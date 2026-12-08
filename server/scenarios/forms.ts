/**
 * 세 꼴(설계 판 2 7절): 같은 엔진을 파일 하나 · 스스로 띄운 서버 · 우리 서비스로 연다. 시나리오는 Client만 알고 꼴을 모른다.
 * - 파일 하나: 로그인 없음, 조직 1·주인 1 고정, 문을 바로 부른다
 * - 스스로 띄움: HTTP 서버 + Postgres(시험에서는 PGlite, NEURON_TEST_PG가 오면 그 Postgres — 어댑터는 다음 PR)
 * - 서비스: 띄워 둔 주소 NEURON_SERVICE_URL과 두 조직의 열쇠 NEURON_SERVICE_KEY_A·_B가 있을 때만
 */
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { door, type Got, type Item, type ItemIn } from "../src/door";
import { httpServer } from "../src/http";
import { migrate } from "../src/migrate";
import { openPglite } from "../src/pglite";

export type Client = {
  put(it: ItemIn): Promise<{ status: number; item?: Item }>;
  get(id: string): Promise<{ status: number } & Got>;
  list(): Promise<Item[]>;
};
export type Opened = {
  /** 조직 하나의 부르는 쪽(파일 하나 꼴은 늘 같은 조직) */
  org(name: string): Promise<Client>;
  /** 열쇠를 들고 부르기(로그인이 있는 꼴만) */
  withKey?(raw: string): Client;
  close(): Promise<void>;
};
export type Form = { name: "file" | "self" | "service"; multiOrg: boolean; login: boolean; open(): Promise<Opened> | undefined };

function httpClient(base: string, key: string): Client {
  const call = async (path: string, init?: RequestInit) => {
    const r = await fetch(`${base}${path}`, { ...init, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" } });
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  return {
    put: async (it) => { const { id, ...rest } = it; const r = await call(`/v1/items/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(rest) }); return { status: r.status, ...(r.body.item ? { item: r.body.item as Item } : {}) }; },
    get: async (id) => { const r = await call(`/v1/items/${encodeURIComponent(id)}`); return { status: r.status, ...(r.body as Got) }; },
    list: async () => ((await call("/v1/items")).body.items as Item[]) ?? [],
  };
}

const file: Form = {
  name: "file", multiOrg: false, login: false,
  open: async () => {
    const { owner, asRole } = await openPglite(join(mkdtempSync(join(tmpdir(), "neuron-file-")), "neuron.db"));
    await migrate(owner);
    const d = door(await asRole());
    await d.createOrg("local");
    const c: Client = {
      put: async (it) => ({ status: 200, item: await d.putItem({ org: "local" }, it) }),
      get: async (id) => { const g = await d.getItem({ org: "local" }, id); return { status: g.ok ? 200 : 403, ...g }; },
      list: () => d.listItems({ org: "local" }),
    };
    return { org: async () => c, close: () => owner.close() };
  },
};

const self: Form = {
  name: "self", multiOrg: true, login: true,
  open: async () => {
    const { owner, asRole } = await openPglite();
    await migrate(owner);
    const d = door(await asRole());
    const server = httpServer(d);
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return {
      org: async (name) => { await d.createOrg(name); return httpClient(base, await d.issueKey({ org: name }, `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)); },
      withKey: (raw) => httpClient(base, raw),
      close: async () => { await new Promise((ok) => server.close(ok)); await owner.close(); },
    };
  },
};

const service: Form = {
  name: "service", multiOrg: true, login: true,
  open: () => {
    const { NEURON_SERVICE_URL: url, NEURON_SERVICE_KEY_A: a, NEURON_SERVICE_KEY_B: b } = process.env;
    if (!url || !a || !b) return undefined;
    const keys = [a, b];
    return Promise.resolve({ org: async () => httpClient(url, keys.shift() ?? a), withKey: (raw: string) => httpClient(url, raw), close: async () => {} });
  },
};

export const FORMS: readonly Form[] = [file, self, service];
