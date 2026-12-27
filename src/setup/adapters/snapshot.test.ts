/** 원천 사본 층: 띄우는 길이 원천 한도·잠깐 장애에 기대지 않는다(제보 92a07516) */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PAST_DEADLINE, SNAPSHOT_FRESH, servedSay, snapshotPolicyOf, staleSay } from "../domain/source-snapshot";
import type { DocSource } from "../ports";
import { sourceProjects } from "./source-projects";
import { BLOCKED_LOG, nodeSnapshots, type Snapshot, type SnapshotStore, snapshotDocs, snapshotRemote, snapshotScope, stampBook, sweepSnapshots } from "./snapshot";

/** 기기 한 곳(여러 실행이 같이 보는 사본 자리) */
function memStore(): SnapshotStore {
  const m = new Map<string, Snapshot>();
  const locks = new Set<string>();
  return {
    get: (k) => m.get(k) ?? null,
    put: (k, value, at, stamp) => void m.set(k, { at, value: JSON.parse(JSON.stringify(value)), ...(stamp !== undefined ? { stamp } : {}) }),
    lock: (k) => (locks.has(k) ? null : (locks.add(k), () => void locks.delete(k))),
    ids: () => [...new Set([...m.keys()].flatMap((k) => /^(?:read|fields|writable|space)\.(.+)$/.exec(k)?.slice(1) ?? []))],
  };
}
type Answer = Awaited<ReturnType<DocSource["read"]>>;
/** 원천: 읽은 수를 세고, 답은 바꿀 수 있다 */
function source(answer: (id: string) => Answer, delay = 0) {
  const calls: string[] = [];
  const d: DocSource = {
    read: async (id) => { calls.push(id); if (delay) await new Promise((go) => setTimeout(go, delay)); return answer(id); },
    whoami: async () => undefined,
  };
  return { d, calls };
}
const doc = (body: string): Answer => ({ ok: true, body, revision: 1 });
const LAUNCH = snapshotPolicyOf("prepare", new Set(["list"]));
const LIVE = snapshotPolicyOf("apply", new Set(["list"]));

describe("원천 사본 층", () => {
  it("띄우는 길은 사본을 그대로 쓰는 동안 원천에 묻지 않는다(다른 실행도 같은 사본을 본다)", async () => {
    const store = memStore();
    let t = 1_000;
    const a = source(() => doc("v1"));
    await snapshotDocs(a.d, store, LAUNCH, { now: () => t }).read("rules");
    t += 60_000;
    const b = source(() => doc("v2"));
    const r = await snapshotDocs(b.d, store, LAUNCH, { now: () => t }).read("rules");
    expect(r).toMatchObject({ ok: true, body: "v1" });
    expect(b.calls).toEqual([]);
    // 글은 짧게(2분), 잘 안 바뀌는 것(목록)은 길게(10분)
    t += 120_000;
    expect(await snapshotDocs(b.d, store, LAUNCH, { now: () => t }).read("rules")).toMatchObject({ body: "v2" });
    await snapshotDocs(a.d, store, LAUNCH, { now: () => t }).read("list");
    t += 8 * 60_000;
    const c = source(() => doc("x"));
    await snapshotDocs(c.d, store, LAUNCH, { now: () => t }).read("list");
    expect(c.calls).toEqual([]);
  });

  it("훅 묶음(바깥 글)은 띄우는 길에서 2분 동안 사본으로 답하고, 그 밖의 명령은 늘 받으며, 받지 못하면 사본으로 돌아가지 않는다", async () => {
    const store = memStore();
    let t = 1_000, answer: string | null = "v1";
    const got: string[] = [];
    const inner = { get: async (u: string) => (got.push(u), answer) };
    const launch = snapshotRemote(inner, store, LAUNCH, () => t);
    expect(await launch.get("u")).toBe("v1");
    answer = "v2";
    t += 119_000;
    expect(await launch.get("u")).toBe("v1");
    expect(got).toEqual(["u"]);
    t += 2_000;
    expect(await launch.get("u")).toBe("v2");
    expect(await snapshotRemote(inner, store, LIVE, () => t).get("u")).toBe("v2");
    expect(got).toEqual(["u", "u", "u"]);
    answer = null;
    expect(await snapshotRemote(inner, store, LIVE, () => t).get("u")).toBeNull();
  });
  it("몰아 띄운 실행 여섯이 같은 문서를 원천에 한 번만 묻는다", async () => {
    const store = memStore();
    const s = source(() => doc("v"), 30);
    const rs = await Promise.all(Array.from({ length: 6 }, () => snapshotDocs(s.d, store, LAUNCH, { sleep: (ms) => new Promise((go) => setTimeout(go, ms / 10)) }).read("rules")));
    expect(s.calls).toEqual(["rules"]);
    expect(rs.every((r) => r.ok && r.body === "v")).toBe(true);
  });

  it("원천이 잠깐 막히면(429) 지난 사본으로 답하고 알린다", async () => {
    const store = memStore();
    let t = 0;
    await snapshotDocs(source(() => doc("v1")).d, store, LAUNCH, { now: () => t }).read("rules");
    t += 10 * 60_000;
    const stale: unknown[] = [];
    const r = await snapshotDocs(source(() => ({ ok: false, error: "HTTP 429", cause: "network" })).d, store, LAUNCH, { now: () => t, onStale: (x) => stale.push(x) }).read("rules");
    expect(r).toMatchObject({ ok: true, body: "v1" });
    expect(stale).toEqual([{ id: "rules", at: 0, error: "HTTP 429" }]);
    expect(staleSay(stale as never, t)).toContain("10분 전");
  });

  it("한 실행이 원천이 막힌 것을 알면 같은 기기의 다른 실행은 잠깐 사본이 있는 것을 묻지 않는다", async () => {
    const store = memStore();
    let t = 0;
    const warm = snapshotDocs(source(() => doc("v1")).d, store, LAUNCH, { now: () => t });
    await warm.read("a"); await warm.read("b");
    t += 10 * 60_000;
    const busy = (): Answer => ({ ok: false, error: "HTTP 429", cause: "network" });
    await snapshotDocs(source(busy).d, store, LAUNCH, { now: () => t }).read("a");
    const next = source(busy);
    t += 5_000;
    expect(await snapshotDocs(next.d, store, LAUNCH, { now: () => t }).read("b")).toMatchObject({ ok: true, body: "v1" });
    expect(next.calls).toEqual([]);
    // 사본이 없는 것은 그래도 묻는다. 표시는 30초만 믿는다
    await snapshotDocs(next.d, store, LAUNCH, { now: () => t }).read("c");
    expect(next.calls).toEqual(["c"]);
    t += 30_000;
    await snapshotDocs(next.d, store, LAUNCH, { now: () => t }).read("b");
    expect(next.calls).toEqual(["c", "b"]);
  });

  it("사본으로 답한 것은 그 나이와 함께 알리고, 상한은 원천을 고친 뒤 반영되기까지다(목록·DB 10분, 글 2분)", async () => {
    expect(SNAPSHOT_FRESH).toEqual({ stable: 10 * 60_000, content: 2 * 60_000 });
    const store = memStore();
    let t = 0;
    await snapshotDocs(source(() => doc("v1")).d, store, LAUNCH, { now: () => t }).read("rules");
    t += 90_000;
    const served: { id: string; at: number }[] = [];
    await snapshotDocs(source(() => doc("v2")).d, store, LAUNCH, { now: () => t, onServed: (x) => served.push(x) }).read("rules");
    expect(served).toEqual([{ id: "rules", at: 0 }]);
    expect(servedSay(served, t)).toMatch(/1개, 가장 오래된 것 90초 전.*10분.*2분.*node \.neuron\/neuron\.mjs prepare --fresh/);
    expect(servedSay([], t)).toBe("");
    // 원천을 고친 뒤 상한(글 2분)을 넘긴 띄우기는 새 글을 받는다
    t += 31_000;
    expect(await snapshotDocs(source(() => doc("v2")).d, store, LAUNCH, { now: () => t }).read("rules")).toMatchObject({ body: "v2" });
  });

  it("지난 사본은 원천의 표로 확인한다: 함께 온 읽기는 요청 하나, 같으면 사본으로(그때부터 다시 2분), 다르거나 없으면 다시 받고 새 표를 둔다", async () => {
    const store = memStore();
    let t = 0;
    const stampsOf = (m: Record<string, string | null>) => {
      const asked: string[][] = [];
      return { asked, stamps: async (ids: readonly string[]) => { asked.push([...ids]); return new Map(ids.filter((i) => i in m).map((i) => [i, { stamp: m[i]! }])); } };
    };
    const first = stampsOf({ a: "s1", b: "s1", c: null });
    await Promise.all(["a", "b", "c"].map((id) => snapshotDocs({ ...source(() => doc("v1")).d, stamps: first.stamps }, store, LAUNCH, { now: () => t }).read(id)));
    // 처음 읽을 때(사본 없음)는 표를 묻지 않는다: 그대로 읽고 표 없이 둔다
    expect(first.asked).toEqual([]);
    expect(store.get("read.a")).toEqual({ at: 0, value: doc("v1") });
    // 2분이 지나 표가 없는 사본: 표를 묻고 다시 받으며 그 표를 둔다
    t = 5 * 60_000;
    const second = stampsOf({ a: "s1", b: "s1", c: null });
    const r2 = source((id) => doc(`${id}2`));
    const layer2 = snapshotDocs({ ...r2.d, stamps: second.stamps }, store, LAUNCH, { now: () => t });
    await Promise.all(["a", "b", "c"].map((id) => layer2.read(id)));
    expect(second.asked).toEqual([["a", "b", "c"]]);
    expect(r2.calls.sort()).toEqual(["a", "b", "c"]);
    expect(store.get("read.a")).toEqual({ at: 5 * 60_000, value: doc("a2"), stamp: "s1" });
    expect(store.get("read.c")).toEqual({ at: 5 * 60_000, value: doc("c2") });
    // 다시 띄우기(20분 뒤): a는 표가 같아 사본으로, b는 표가 달라, c는 null, d는 답에 없어(못 읽음) 다시 받는다. 묻기는 한 번
    t = 25 * 60_000;
    const third = stampsOf({ a: "s1", b: "s2", c: null });
    const r3 = source((id) => doc(`${id}3`));
    const served: { id: string; at: number; checked?: boolean }[] = [];
    const layer3 = snapshotDocs({ ...r3.d, stamps: third.stamps }, store, LAUNCH, { now: () => t, onServed: (x) => served.push(x) });
    const got = await Promise.all(["a", "b", "c"].map((id) => layer3.read(id)));
    expect(third.asked).toEqual([["a", "b", "c"]]);
    expect(got.map((x) => (x.ok ? x.body : x.error))).toEqual(["a2", "b3", "c3"]);
    expect(r3.calls.sort()).toEqual(["b", "c"]);
    expect(served).toEqual([{ id: "a", at: 25 * 60_000, checked: true }]);
    expect(store.get("read.b")).toEqual({ at: 25 * 60_000, value: doc("b3"), stamp: "s2" });
    // 확인한 때부터 다시 2분은 묻지도 않는다
    t += 60_000;
    const fourth = stampsOf({ a: "s9" });
    expect(await snapshotDocs({ ...source(() => doc("x")).d, stamps: fourth.stamps }, store, LAUNCH, { now: () => t }).read("a")).toMatchObject({ body: "a2" });
    expect(fourth.asked).toEqual([]);
  });

  it("물을 때 사본 자리의 문서들을 함께 묻고, 같은 자리의 뒤 층·뒤 읽기는 30초 동안 다시 묻지 않는다(앞 답을 보고 읽는 길이 줄줄이 기다리지 않게)", async () => {
    const store = memStore();
    store.put("read.list", doc("l1"), 0, "s1");
    store.put("fields.db", doc("d1"), 0, "s1");
    store.put("read.gone", doc("g1"), 0, "s1");
    const asked: string[][] = [];
    const r = source(() => doc("new"));
    const d = { ...r.d, stamps: async (ids: readonly string[]) => { asked.push([...ids]); return new Map([["list", { stamp: "s1" }], ["db", { stamp: "s1" }]]); } };
    let t = 15 * 60_000;
    const book = stampBook();
    expect(await snapshotDocs(d, store, LAUNCH, { now: () => t, stampBook: book }).read("list")).toMatchObject({ body: "l1" });
    const next = snapshotDocs(d, store, LAUNCH, { now: () => t, stampBook: book });
    expect(await next.read("db", { rows: false })).toMatchObject({ body: "d1" });
    expect(await next.read("gone")).toMatchObject({ body: "new" });
    expect(asked).toEqual([["list", "db", "gone"]]);
    expect(r.calls).toEqual(["gone"]);
    // 30초가 지나면 그 답을 쓰지 않고 다시 묻는다
    t += 11 * 60_000;
    await snapshotDocs(d, store, LAUNCH, { now: () => t, stampBook: book }).read("list");
    expect(asked).toHaveLength(2);
  });

  it("고칠 수 있나·공간은 바뀌었나 물은 답에 실려 오면 그것으로 하고(문서마다 묻지 않는다), 없으면 키 정보로 묻는다", async () => {
    const store = memStore();
    store.put("read.a", doc("a1"), 0, "s1");
    store.put("writable.a", true, 0);
    store.put("space.a", "old", 0);
    const asked: string[][] = [];
    const keyAsked: string[] = [];
    const r = source(() => doc("new"));
    const d: DocSource = {
      ...r.d,
      stamps: async (ids) => { asked.push([...ids]); return new Map([["a", { stamp: "s1", writable: false, space: "sp" }], ["b", { stamp: null, writable: true, space: null }], ["c", { stamp: "s3" }]]); },
      writable: async (id) => { keyAsked.push(`w.${id}`); return true; },
      space: async (id) => { keyAsked.push(`s.${id}`); return "key-sp"; },
    };
    const layer = snapshotDocs(d, store, LAUNCH, { now: () => 25 * 60_000, stampBook: stampBook() });
    const got = await Promise.all([layer.read("a"), layer.writable!("a"), layer.space!("a"), layer.writable!("b"), layer.space!("b"), layer.writable!("c"), layer.space!("c")]);
    expect(got.slice(1)).toEqual([false, "sp", true, undefined, true, "key-sp"]);
    expect(got[0]).toMatchObject({ body: "a1" });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.sort()).toEqual(["a", "b", "c"]);
    expect(keyAsked.sort()).toEqual(["s.c", "w.c"]);
    expect(store.get("writable.a")).toEqual({ at: 25 * 60_000, value: false });
  });

  it("표를 묻지 않는 명령이 다시 읽어도 답이 같으면 사본의 표를 지키고, 달라지면 버린다", async () => {
    const store = memStore();
    store.put("read.a", doc("v1"), 0, "s1");
    await snapshotDocs(source(() => doc("v1")).d, store, LIVE, { now: () => 10 }).read("a");
    expect(store.get("read.a")).toEqual({ at: 10, value: doc("v1"), stamp: "s1" });
    await snapshotDocs(source(() => doc("v2")).d, store, LIVE, { now: () => 20 }).read("a");
    expect(store.get("read.a")).toEqual({ at: 20, value: doc("v2") });
  });

  it("표를 묻지 못하거나 기한을 넘기면 다시 받기로 돌아간다(기한이면 지난 사본)", async () => {
    const store = memStore();
    store.put("read.a", doc("v1"), 0, "s1");
    const r = source(() => doc("v2"));
    expect(await snapshotDocs({ ...r.d, stamps: async () => undefined }, store, LAUNCH, { now: () => 5 * 60_000 }).read("a")).toMatchObject({ body: "v2" });
    expect(r.calls).toEqual(["a"]);
    store.put("read.a", doc("v1"), 0, "s1");
    const slow = snapshotPolicyOf("prepare", new Set(), false, Date.now() + 30);
    const late = source(() => doc("v3"));
    const stale: unknown[] = [];
    expect(await snapshotDocs({ ...late.d, stamps: () => new Promise(() => {}) }, store, slow, { onStale: (x) => stale.push(x) }).read("a")).toMatchObject({ body: "v1" });
    expect(late.calls).toEqual([]);
    expect(stale).toHaveLength(1);
  });

  it("--fresh는 사본을 쓰지 않고 지금 원천에서 읽되, 원천이 막히면 그래도 사본으로 연다", async () => {
    const store = memStore();
    await snapshotDocs(source(() => doc("v1")).d, store, LAUNCH).read("rules");
    const fresh = snapshotPolicyOf("prepare", new Set(), true);
    const now = source(() => doc("v2"));
    expect(await snapshotDocs(now.d, store, fresh).read("rules")).toMatchObject({ body: "v2" });
    expect(now.calls).toEqual(["rules"]);
    expect(await snapshotDocs(source(() => ({ ok: false, error: "HTTP 429", cause: "network" })).d, store, fresh).read("rules")).toMatchObject({ ok: true, body: "v2" });
  });

  it("키·권한 실패와 모르는 까닭은 사본으로 돌아가지 않는다(rule:dna.key-no-fallback)", async () => {
    const store = memStore();
    let t = 0;
    await snapshotDocs(source(() => doc("v1")).d, store, LAUNCH, { now: () => t }).read("rules");
    t += 10 * 60_000;
    expect(await snapshotDocs(source(() => ({ ok: false, error: "HTTP 403", cause: "auth" })).d, store, LAUNCH, { now: () => t }).read("rules")).toMatchObject({ ok: false, error: "HTTP 403" });
    expect(await snapshotDocs(source(() => ({ ok: false, error: "HTTP 404" })).d, store, LAUNCH, { now: () => t }).read("rules")).toMatchObject({ ok: false });
  });

  it("사본이 없으면 막힌 것을 그대로 알린다", async () => {
    const r = await snapshotDocs(source(() => ({ ok: false, error: "HTTP 429", cause: "network" })).d, memStore(), LAUNCH).read("rules");
    expect(r).toMatchObject({ ok: false, error: "HTTP 429" });
  });

  it("띄우는 길이 아닌 명령은 늘 원천에서 읽고 사본만 고치며, 막히면 그대로 실패한다", async () => {
    const store = memStore();
    const a = source(() => doc("v1"));
    await snapshotDocs(a.d, store, LIVE).read("rules");
    const b = source(() => doc("v2"));
    expect(await snapshotDocs(b.d, store, LIVE).read("rules")).toMatchObject({ body: "v2" });
    expect(b.calls).toEqual(["rules"]);
    // 고친 사본을 띄우는 길이 쓴다
    expect(await snapshotDocs(source(() => doc("x")).d, store, LAUNCH).read("rules")).toMatchObject({ body: "v2" });
    expect(await snapshotDocs(source(() => ({ ok: false, error: "HTTP 429", cause: "network" })).d, store, LIVE).read("rules")).toMatchObject({ ok: false });
  });

  it("fresh는 사본이 있어도 지금 원천에서 읽는다", async () => {
    const store = memStore();
    await snapshotDocs(source(() => doc("v1")).d, store, LAUNCH).read("rules");
    const b = source(() => doc("v2"));
    expect(await snapshotDocs(b.d, store, LAUNCH).read("rules", { fresh: true })).toMatchObject({ body: "v2" });
  });

  // 2026-11-15 원천이 한 읽기에 10~30초 걸려 prepare가 훅 시간(60초)에 끊기고 시작 훅 증거가 서지 않아 세션이 뜨지 못했다(전화 대화 3437c6bb31eabe2fbe7c)
  it("훅 기한까지 원천이 답하지 않으면 기다리지 않고 지난 사본으로 답하고 알린다(막힘도 남긴다)", async () => {
    const store = memStore();
    await snapshotDocs(source(() => doc("old")).d, store, LAUNCH, { now: () => 0 }).read("rules");
    const stale: string[] = [];
    const hang: DocSource = { read: () => new Promise<Answer>(() => {}) };
    const started = Date.now();
    const policy = snapshotPolicyOf("prepare", new Set(), true, Date.now() + 50);
    const r = await snapshotDocs(hang, store, policy, { onStale: (u) => stale.push(`${u.id}:${u.error}`) }).read("rules");
    expect(r).toMatchObject({ ok: true, body: "old" });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(stale).toEqual([`rules:${PAST_DEADLINE}`]);
    expect(store.get("source.blocked")?.value).toEqual({ error: PAST_DEADLINE });
  });

  it("훅 기한이 지났으면 원천에 묻지 않고, 사본이 없으면 답하지 않은 것(network)으로 실패한다", async () => {
    const s = source(() => doc("new"));
    const policy = snapshotPolicyOf("prepare", new Set(), true, Date.now() - 1);
    const r = await snapshotDocs(s.d, memStore(), policy).read("rules");
    expect(r).toEqual({ ok: false, error: PAST_DEADLINE, cause: "network" });
    expect(s.calls).toEqual([]);
    expect(await snapshotDocs(s.d, memStore(), policy).whoami!()).toBeUndefined();
  });

  it("키 자신의 답은 key.whoami로 두고, 읽지 못한 답(모르는 값)은 두지 않고 그대로 돌려준다", async () => {
    const good = { ok: true as const, key: { grants: [{ ref: "x", can: ["write" as const] }] } };
    const store = memStore();
    expect(await snapshotDocs({ read: async () => doc("b"), whoami: async () => good }, store, LAUNCH).whoami!()).toEqual(good);
    expect(store.get("key.whoami")?.value).toEqual(good);
    const bad = { ok: false as const, error: "모르는 권한 값" };
    const store2 = memStore();
    expect(await snapshotDocs({ read: async () => doc("b"), whoami: async () => bad }, store2, LAUNCH).whoami!()).toEqual(bad);
    expect(store2.get("key.whoami")).toBeNull();
  });

  it("다른 실행의 잠금을 훅 기한 넘어 기다리지 않는다", async () => {
    const store = memStore();
    await snapshotDocs(source(() => doc("old")).d, store, LAUNCH, { now: () => 0 }).read("rules");
    store.lock("read.rules"); // 다른 실행이 잡고 놓지 않는다
    const started = Date.now();
    const policy = snapshotPolicyOf("prepare", new Set(), false, Date.now() + 50);
    const r = await snapshotDocs(source(() => doc("new")).d, store, policy).read("rules");
    expect(r).toMatchObject({ ok: true, body: "old" });
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("기한은 띄우는 길에만: 다른 명령은 기다림을 자르지 않는다", () => {
    expect(snapshotPolicyOf("apply", new Set(), false, 5).until).toBeUndefined();
    expect(snapshotPolicyOf("prepare", new Set(), false, 5).until).toBe(5);
    expect(snapshotPolicyOf("prepare", new Set(), false).until).toBeUndefined();
  });

  it("프로젝트 목록 사본에 찾는 행이 없으면 지금 목록을 한 번 더 본다", async () => {
    const store = memStore();
    const rows = (ids: string[]): Answer => ({ ok: true, body: "", revision: 1, fields: [], rows: ids.map((id) => ({ id, title: id, body: "", revision: 1, values: { ".dna": `home-${id}` } })) });
    await snapshotDocs(source(() => rows(["a"])).d, store, LAUNCH).read("list");
    const now = source(() => rows(["a", "b"]));
    const projects = sourceProjects(snapshotDocs(now.d, store, LAUNCH), "list");
    expect(await projects.get("a")).toMatchObject({ ok: true });
    expect(now.calls).toEqual([]);
    expect(await projects.get("b")).toMatchObject({ ok: true, project: { id: "b", home: "home-b" } });
    expect(now.calls).toEqual(["list"]);
  });
});

describe("기기의 사본 자리(node)", () => {
  it("두고 읽고, 잠금은 하나만 잡고, 죽은 잠금은 넘겨받는다", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "dna-snap-")), "s");
    const a = nodeSnapshots(dir), b = nodeSnapshots(dir);
    expect(a.get("read.x")).toBeNull();
    a.put("read.x", { ok: true, body: "v" }, 5);
    expect(b.get("read.x")).toEqual({ at: 5, value: { ok: true, body: "v" } });
    const release = a.lock("read.x");
    expect(release).toBeTypeOf("function");
    expect(b.lock("read.x")).toBeNull();
    release!();
    expect(b.lock("read.x")).toBeTypeOf("function");
    // 잡은 실행이 죽어 남은 잠금
    const dead = join(dir, `${encodeURIComponent("read.y")}.json.lock`);
    writeFileSync(dead, "1");
    const old = (Date.now() - 60_000) / 1000;
    utimesSync(dead, old, old);
    expect(a.lock("read.y")).toBeTypeOf("function");
  });

  it("막힘 기록: 원천이 잠깐 막히면 때·문서·까닭(머리글)을 사본 자리의 blocked.log에 한 줄씩 남긴다", async () => {
    const dir = join(mkdtempSync(join(tmpdir(), "dna-snap-")), "s");
    const store = nodeSnapshots(dir);
    const err = "HTTP 429 (x-vercel-id: icn1::abc, x-vercel-mitigated: deny; 본문 Too Many Requests)";
    const stale: { error: string }[] = [];
    await snapshotDocs(source(() => doc("v1")).d, store, snapshotPolicyOf("apply", new Set())).read("rules");
    await snapshotDocs(source(() => ({ ok: false, error: err, cause: "network" })).d, store, snapshotPolicyOf("prepare", new Set(), true), { onStale: (x) => stale.push(x) }).read("rules");
    const log = readFileSync(join(dir, BLOCKED_LOG), "utf8").trim().split("\n");
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/^\d{4}-\d\d-\d\dT.*\trules\tHTTP 429 \(x-vercel-id: icn1::abc, x-vercel-mitigated: deny; 본문 Too Many Requests\)$/);
    // 시작 글에는 줄만 싣고 머리글은 기록을 가리킨다
    expect(staleSay(stale as never, Date.now())).toContain("(HTTP 429, 머리글은 사본 자리의 blocked.log)");
  });

  it("자리는 원천 주소와 키마다 다르고 키 글을 담지 않는다", () => {
    expect(snapshotScope("https://docs.example", "k1")).not.toBe(snapshotScope("https://docs.example", "k2"));
    expect(snapshotScope("https://docs.example", "secret-key")).not.toContain("secret");
  });
});

describe("쓰지 않는 사본 자리 걷기", () => {
  const NOW = Date.parse("2026-12-27T00:00:00Z"), HOUR = 3_600_000, DAY = 24 * HOUR;
  /** 자리 하나: 파일을 고친 때와 폴더를 고친 때(며칠 전) */
  const place = (root: string, name: string, fileAgo: number, dirAgo = fileAgo) => {
    const dir = join(root, name), file = join(dir, "blocked.log");
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, "x");
    utimesSync(file, (NOW - fileAgo) / 1000, (NOW - fileAgo) / 1000);
    utimesSync(dir, (NOW - dirAgo) / 1000, (NOW - dirAgo) / 1000);
  };
  const root = () => mkdtempSync(join(tmpdir(), "dna-sweep-"));

  it("7일 넘게 쓰지 않은 자리와 1시간 넘은 이번 띄우기 자리만 걷고, 쓰는 자리·remote·모르는 이름은 둔다", () => {
    const r = root();
    place(r, "aaaaaaaaaaaaaaa1", 8 * DAY);
    place(r, "aaaaaaaaaaaaaaa2", 6 * DAY);
    // 폴더는 오래됐어도 막힘 기록에 이어 쓴 자리는 쓰는 중이다
    place(r, "aaaaaaaaaaaaaaa3", HOUR, 30 * DAY);
    // 오래된 파일만 있어도 방금 잠근(폴더를 고친) 자리는 쓰는 중이다
    place(r, "aaaaaaaaaaaaaaa4", 30 * DAY, 0);
    place(r, "once-aaaaaaaaaaaaaaa5", 2 * HOUR);
    place(r, "once-aaaaaaaaaaaaaaa6", HOUR / 2);
    // 지우다 만 자리는 마저 지운다
    place(r, "swept-aaaaaaaaaaaaaaa7.12", 0);
    place(r, "remote", 90 * DAY);
    place(r, "남의 폴더", 90 * DAY);
    expect(sweepSnapshots(r, NOW)).toBe(3);
    expect(readdirSync(r).map((n) => n.normalize("NFC")).sort()).toEqual(["aaaaaaaaaaaaaaa2", "aaaaaaaaaaaaaaa3", "aaaaaaaaaaaaaaa4", "once-aaaaaaaaaaaaaaa6", "remote", "남의 폴더"]);
  });

  it("한 번에 정한 수까지만 걷고 다음에 이어 걷는다. 자리가 없으면 그냥 지나간다", () => {
    const r = root();
    for (const n of [1, 2, 3]) place(r, `bbbbbbbbbbbbbbb${n}`, 8 * DAY);
    expect(sweepSnapshots(r, NOW, 2)).toBe(2);
    expect(readdirSync(r)).toHaveLength(1);
    expect(sweepSnapshots(r, NOW, 2)).toBe(1);
    expect(sweepSnapshots(join(r, "없는 자리"), NOW)).toBe(0);
  });
});
