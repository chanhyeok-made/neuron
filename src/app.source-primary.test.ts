/**
 * 원천 정본 neuron(키 걷기 2단계, 대화 e2d87d4b7d9755ca36b7): 정본을 정하면 선언의 원천을 짓지 않고 원천 포트·프로젝트 DB·키 사실(남은 날·쓸 수 있나·공간)이 정본에서 온다.
 * 키 자신(whoami·keyName)만 원천 키가 있을 때 부를 때 선언의 원천에 묻는다
 * @intent rule:org.source-in-neuron@1 rule:neuron.key-no-fallback@1
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { declaredDocsFor, noKeySay, portsFor, projectStoreFor, proposalsFor, sourceAdminFor, sourceDocsFor, sourceFor, sourceStoreFor, useSourceBlocked, useSourcePrimary, type SourcePrimary } from "./app";
import { sources } from "./assembly";
import type { SourceStore } from "./setup/domain/source-schema";

const S = { origin: "https://docs.test", originEnv: "DOCS_ORIGIN", docPath: "/docs/{id}", header: "x-docs-key", keyEnv: "DOCS_KEY" };

const ADMIN = { async standing() { return { ok: false as const, error: "neuron" }; }, async addTop() { return { ok: true as const, id: "t1" }; } };
const primaryOf = (log: string[]): SourcePrimary => ({
  source: {
    async read(ref) { log.push(`read ${ref}`); return { ok: true, revision: 1, body: "neuron" }; },
    async rows() { return { ok: true, rows: [] }; },
    async add() { return { ok: true, id: "n1" }; },
    async set() { return { ok: true }; },
    async setText() { return { ok: true }; },
    async append() { return { ok: true }; },
    async addFields() { return { ok: true }; },
    async addDoc() { return { ok: true, id: "n2" }; },
    async daysLeft() { return null; },
    async writable(id) { log.push(`writable ${id}`); return false; },
    async space(id) { log.push(`space ${id}`); return "sp-neuron"; },
  },
  store: (home) => { log.push(`store ${home}`); return { home } as unknown as SourceStore; },
  admin: ADMIN,
  origin: "https://neuron.test",
  scope: "number:1",
});

let fetched: string[] = [];
const stubFetch = () => { fetched = []; vi.stubGlobal("fetch", async (u: string) => { fetched.push(String(u)); return new Response("{}", { status: 404 }); }); };
afterEach(() => { useSourceBlocked(null); useSourcePrimary(null); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("정본 neuron을 정하면", () => {
  it("원천 키가 없어도 원천 포트와 키 사실이 정본에서 오고 선언의 원천에는 아무것도 묻지 않는다", async () => {
    stubFetch();
    const log: string[] = [];
    useSourcePrimary(primaryOf(log));
    const at = sourceFor(S, {})!;
    expect(at).not.toBeNull();
    expect(await at.source.read("d1")).toMatchObject({ ok: true, body: "neuron" });
    expect(await at.source.writable!("d1")).toBe(false);
    expect(await at.source.space!("d1")).toBe("sp-neuron");
    expect(await at.source.daysLeft!()).toBeNull();
    // 키 자신은 neuron에 답이 없고 원천 키도 없다: 짐작하지 않는다
    expect(await at.source.whoami!()).toBeUndefined();
    expect(await at.source.keyName!()).toBeUndefined();
    expect(await sourceDocsFor(S, {})!.read("d2")).toMatchObject({ ok: true, body: "neuron" });
    expect(fetched).toEqual([]);
    expect(log).toEqual(["read d1", "writable d1", "space d1", "read d2"]);
  });

  it("프로젝트 DB(부분 쓰기)도 정본의 것이다", () => {
    const log: string[] = [];
    useSourcePrimary(primaryOf(log));
    expect(sourceStoreFor(S, "home1", {})).toEqual({ home: "home1" });
    expect(log).toEqual(["store home1"]);
  });

  it("원천 키가 있으면 키 자신(whoami)을 물을 때만 그 키로 선언의 원천에 묻는다", async () => {
    stubFetch();
    useSourcePrimary(primaryOf([]));
    const at = sourceFor(S, { DOCS_KEY: "k" })!;
    await at.source.read("d1");
    expect(fetched).toEqual([]);
    await at.source.whoami!();
    expect(fetched.length).toBeGreaterThan(0);
    expect(fetched.every((u) => u.startsWith("https://docs.test"))).toBe(true);
  });

  it("자리 짓기(init·project new·home new)도 원천 키 없이 정본의 것이고, 설정 키 칸으로 키를 만드는 길은 선언의 원천 그대로다", () => {
    useSourcePrimary(primaryOf([]));
    expect(sourceAdminFor(S, {})).toBe(ADMIN);
    expect(sourceAdminFor(S, { DOCS_SETUP: "k" }, "DOCS_SETUP")).not.toBe(ADMIN);
    expect(sourceAdminFor(S, {}, "DOCS_SETUP")).toBeNull();
  });
});

it("init이 원천 키 칸(null)으로 프로젝트 목록에 행을 더하면 원천 키 없이 정본에 더한다", async () => {
  stubFetch();
  const log: string[] = [];
  const p = primaryOf(log);
  useSourcePrimary({ ...p, source: { ...p.source, async add(ref, row) { log.push(`add ${ref} ${row.title}`); return { ok: true, id: "n1" }; } } });
  const store = projectStoreFor(S, {}, null)!;
  expect(store.add).toBeTypeOf("function");
  expect(await store.add!({ name: "co-test", home: "h1" })).toMatchObject({ ok: true, id: "n1" });
  expect(log.some((l) => l.startsWith("add ") && l.endsWith(" co-test"))).toBe(true);
  expect(fetched).toEqual([]);
});

it("정본을 정하지 않으면 원천 키가 없을 때 원천이 없다", () => {
  expect(sourceFor(S, {})).toBeNull();
  expect(sourceAdminFor(S, {})).toBeNull();
  expect(sourceStoreFor(S, "home1", {})).toBeNull();
});

describe("정본 neuron의 제안함", () => {
  it("집의 부분 제안함은 원천 키 없이 정본에 넣는다", async () => {
    stubFetch();
    const log: string[] = [];
    const p = primaryOf(log);
    useSourcePrimary({ ...p, source: { ...p.source, async add(ref, row, opts) { log.push(`add ${ref} ${row.title} ${opts?.appendOnly}`); return { ok: true, id: "n1" }; } } });
    vi.spyOn(sources(), "proposalBoxOf").mockReturnValue({ ref: "box", keyRef: "box", part: true });
    expect(await proposalsFor(S, {})!.send("box", { title: "고침", link: "https://x.test/1" })).toEqual({ ok: true, id: "n1" });
    expect(log).toEqual(["add box 고침 true"]);
    expect(fetched).toEqual([]);
  });
  it("원천 고유의 제안함(캘린더 안 항목)은 원천 키 없이 닿지 못해 없다고 한다", () => {
    useSourcePrimary(primaryOf([]));
    vi.spyOn(sources(), "proposalBoxOf").mockReturnValue({ ref: "box", keyRef: "cal", part: false });
    expect(proposalsFor(S, {})).toBeNull();
  });
});

describe("정본 neuron에 닿을 길이 없으면(막힘)", () => {
  it("원천 키가 있어도 선언의 원천으로 돌아가지 않고 원천 포트가 없으며 까닭을 그대로 말한다", () => {
    stubFetch();
    const env = { DOCS_KEY: "k" };
    useSourceBlocked("neuron 길 없음");
    expect(sourceFor(S, env)).toBeNull();
    expect(declaredDocsFor(S, env)).toBeNull();
    expect(sourceStoreFor(S, "home1", env)).toBeNull();
    expect(sourceAdminFor(S, env)).toBeNull();
    expect(noKeySay(S, "원천")).toBe("neuron 길 없음");
    expect(fetched).toEqual([]);
  });

  it("문서 읽기는 선언의 키 칸이 없다고 하지 않고 막은 까닭으로 실패한다(옛 새 판 받기 워크플로가 NEURON_KEY를 넘기지 않던 때)", async () => {
    stubFetch();
    useSourceBlocked("neuron 길 없음: NEURON_KEY를 줘요");
    const r = await portsFor("/tmp", {}).docs(S)!.read("d");
    expect(r).toEqual({ ok: false, error: "neuron 길 없음: NEURON_KEY를 줘요", cause: "missing" });
    expect(fetched).toEqual([]);
  });
});
