/** 조직 안 묶음: 든 글이 바뀌면 버전이 저절로 오르고, 에이전트마다 받는 법에 따라 쓰는 버전이 정해지고, 그 주인만 바꾼다. 행 보안이 걸린 진짜 Postgres에서도 같은 시험을 돈다 @intent principle:data.facts-only@1 principle:code.server-judges@1 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENGINES } from "../scenarios/engines";
import { door } from "./door";
import { httpServer } from "./http";
import { migrate } from "./migrate";
import type { OwnsAgent } from "./packs";
import type { Sql } from "./ports";

const OWNER = "0123456789abcdef", OTHER = "00000000000000aa";
const A = "00000000000000a1", B = "00000000000000b1", UNKNOWN = "00000000000000c1";
/** 하나씩 묻는 자리와 한 번에 묻는 자리가 같은 답을 하게 단다 */
const owns = (one: OwnsAgent) => ({ ownsAgent: one, ownsAgents: (c: Parameters<OwnsAgent>[0], agents: readonly string[], person: string, linked: string | null) => Promise.all(agents.map((a) => one(c, a, person, linked))) });
const OWNERS: Record<string, string> = { [A]: OWNER, [B]: OTHER };

describe.each(ENGINES)("묶음($name)", (engine) => {
  let d: ReturnType<typeof door>, app: Sql, engineOwner: Sql, org: string, close: () => Promise<void>, stop = () => {}, base = "", key = "";
  const me = () => ({ org, who: "owner" });
  const rule = (id: string, line: string, body: Record<string, unknown> = {}) => d.putItem({ org }, { id: `rule:${id}`, kind: "rule", line, body });
  const make = async (line: string, ...items: string[]) => { const r = await d.makePack(me(), { line, items }); if (!r.ok) throw new Error(r.reason); return r.id; };
  type Move = { do: "on" | "off"; packs: string[] } | { do: "on"; packs: string[]; read: "always" | "find" } | { do: "take"; take: "auto" | "check" } | { do: "update" | "skip" | "back"; seen: Record<string, number> };
  const move = async (v: Move, agent = A) => { const r = await d.moveAgent(me(), agent, "seen" in v ? v : { ...v, base: (await d.agentPacks(me(), agent)).rev }); if (!r.ok) throw new Error(r.reason); return r.now; };
  const at = async (id: string, agent = A) => { const u = (await d.agentPacks(me(), agent)).packs.find((p) => p.id === id); return u && [u.used, u.latest, u.waiting, u.skipped, u.back]; };
  const inOrg = <T>(q: string, args: unknown[] = []) => app.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [org]); return s.query<T>(q, args); });

  beforeAll(async () => {
    const p = await engine.open();
    engineOwner = p.owner;
    await migrate(p.owner);
    app = await p.app();
    close = p.close;
    d = door(app, owns(async (_c, agent, person) => (OWNERS[agent] ? { ok: true, owned: OWNERS[agent] === person } : { ok: false, code: "owner_unknown", reason: "주인을 몰라요" })));
    const f = await d.foundOrg(OWNER, "묶음 조직");
    if (!f.ok) throw new Error(f.reason);
    org = f.org;
    await d.addAgent(me(), "writer", "edit");
    await d.addAgent(me(), "reader", "read");
    key = await d.issueKey({ org }, "svc");
    const s = httpServer(d);
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    stop = () => s.close();
  }, 120_000);
  afterAll(async () => { stop(); await close(); });

  it("든 글이 바뀔 때만 버전이 하나 오르고, 옛 버전은 그때 글 그대로 읽힌다", async () => {
    await rule("v.a", "가", { text: "하나" });
    await rule("v.b", "나");
    await rule("v.out", "밖");
    const id = await make("글쓰기", "rule:v.a", "rule:v.b");
    await rule("v.out", "밖 고침");
    await rule("v.a", "가", { text: "하나" });
    expect((await d.pack(me(), id))?.version).toBe(1);
    await rule("v.a", "가 고침", { text: "둘" });
    expect(await d.pack(me(), id)).toMatchObject({ version: 2, counts: { principle: 0, guide: 2, memory: 0 }, versions: [{ version: 2 }, { version: 1 }] });
    expect((await d.packVersion(me(), id, 1))?.items[0]).toEqual({ id: "rule:v.a", kind: "rule", sort: "guide", line: "가", body: { text: "하나" } });
    expect(await d.packVersion(me(), id, 2)).toMatchObject({ from: 1, changes: { added: [], changed: [{ id: "rule:v.a", sort: "guide", line: "가 고침" }], removed: [] } });
    // 안 쓰기로 한 글은 뺀 것으로 보인다
    await rule("v.b", "나", { attrs: { 상태: "안 씀" } });
    expect(await d.packVersion(me(), id, 3)).toMatchObject({ items: [{ id: "rule:v.a" }], changes: { added: [], changed: [], removed: [{ id: "rule:v.b", line: "나" }] } });
  });

  it("한 거래에서 여러 글이 바뀌면 버전은 하나만 오른다", async () => {
    await rule("t.a", "가");
    await rule("t.b", "나");
    const id = await make("한 번에", "rule:t.a", "rule:t.b");
    await app.tx(async (s) => {
      await s.query("select set_config('neuron.org', $1, true)", [org]);
      for (const [i, line] of [["rule:t.a", "가2"], ["rule:t.b", "나2"]])
        await s.query("insert into item_changes(org_id, item_id, after) values ($1, $2, $3)", [org, i, JSON.stringify({ id: i, kind: "rule", line, body: {}, scope: null, rev: 2 })]);
    });
    expect((await d.pack(me(), id))?.items.map((i) => i.line)).toEqual(["가2", "나2"]);
    expect((await d.pack(me(), id))?.version).toBe(2);
  });

  it("묶음 고치기: 든 것이 달라지면 버전이 오르고, 이름만이면 그대로고, 옛 버전을 읽고 고치면 막힌다", async () => {
    await rule("e.a", "가");
    await rule("e.b", "나");
    const id = await make("처음", "rule:e.a");
    expect(await d.editPack(me(), id, { base: 1, line: "바꾼 이름" })).toEqual({ ok: true, id, version: 1 });
    expect(await d.editPack(me(), id, { base: 1, items: ["rule:e.a", "rule:e.b"] })).toEqual({ ok: true, id, version: 2 });
    expect(await d.editPack(me(), id, { base: 1, items: ["rule:e.b"] })).toEqual({ ok: false, blocked: true, code: "pack_changed", reason: "그새 묶음이 바뀌었어요", stale: true });
    expect(await d.pack(me(), id)).toMatchObject({ line: "바꾼 이름", version: 2 });
    expect(await d.editPack({ org, who: "writer" }, id, { base: 2, line: "x" })).toMatchObject({ ok: false, reason: "묶음은 만든 이와 조직 주인·관리자만 고쳐요" });
    expect(await d.makePack({ org, who: "reader" }, { line: "x", items: ["rule:e.a"] })).toMatchObject({ ok: false, reason: "묶음은 조직의 글을 고칠 수 있는 구성원만 만들어요" });
  });

  it("묶음 치우기: 받는 에이전트가 있으면 막고, 치우면 어디에도 없지만 줄과 버전은 남는다", async () => {
    await rule("x.a", "1");
    const id = await make("치울 것", "rule:x.a"), none = { ok: false, blocked: true, code: "no_pack", reason: `없는 묶음이에요: ${id}` };
    await move({ do: "on", packs: [id] });
    expect(await d.removePack(me(), id)).toEqual({ ok: false, blocked: true, code: "pack_in_use", reason: "이 묶음을 받는 에이전트가 1개 있어요" });
    await move({ do: "off", packs: [id] });
    expect(await d.removePack({ org, who: "writer" }, id)).toMatchObject({ ok: false, code: "cannot_edit" });
    expect(await d.removePack(me(), id)).toEqual({ ok: true, id });
    expect((await d.packs(me())).packs.map((p) => p.id)).not.toContain(id);
    expect([await d.pack(me(), id), await d.packVersion(me(), id, 1)]).toEqual([null, null]);
    expect(await d.editPack(me(), id, { base: 1, line: "x" })).toEqual(none);
    expect(await d.moveAgent(me(), A, { do: "on", base: (await d.agentPacks(me(), A)).rev, packs: [id] })).toEqual(none);
    expect(await d.removePack(me(), id)).toEqual(none);
    expect(await inOrg("select p.removed_by, v.version from packs p join pack_versions v on v.org_id = p.org_id and v.pack_id = p.id where p.id = $1", [id])).toEqual([{ removed_by: "owner", version: 1 }]);
  });

  it("없는 글과 지식이 아닌 항목은 담지 않는다", async () => {
    await d.putItem({ org }, { id: "note-x", kind: "note", line: "메모" });
    expect(await d.makePack(me(), { line: "x", items: ["rule:nope"] })).toEqual({ ok: false, blocked: true, code: "items_missing", reason: "없는 항목이에요: rule:nope" });
    expect(await d.makePack(me(), { line: "x", items: ["note-x"] })).toEqual({ ok: false, blocked: true, code: "items_kind", reason: "원칙·지침·기억만 담아요: note-x" });
  });

  it("자동은 새 버전을 따라가고, 직접 확인은 누를 때까지 머물고, 건너뛰면 다음 버전에서 다시 알린다", async () => {
    await rule("m.a", "1");
    const id = await make("받는 법", "rule:m.a");
    expect((await d.agentPacks(me(), A)).take).toBe("auto");
    await move({ do: "on", packs: [id] });
    await rule("m.a", "2");
    expect(await at(id)).toEqual([2, 2, false, false, 1]);
    await move({ do: "take", take: "check" });
    await rule("m.a", "3");
    expect(await at(id)).toEqual([2, 3, true, false, 1]);
    expect((await d.agentPacks(me(), A)).packs.find((p) => p.id === id)?.changes).toEqual({ added: [], changed: [{ id: "rule:m.a", sort: "guide", line: "3" }], removed: [] });
    await move({ do: "skip", seen: { [id]: 3 } });
    expect(await at(id)).toEqual([2, 3, false, true, 1]);
    await rule("m.a", "4");
    expect(await at(id)).toEqual([2, 4, true, false, 1]);
    // 본 버전이 마지막이 아니면 올리지 않는다
    expect(await d.moveAgent(me(), A, { do: "update", seen: { [id]: 3 } })).toEqual({ ok: false, blocked: true, code: "newer_version", reason: `그새 더 새 버전이 나왔어요: ${id}`, stale: true });
    expect(await at(id)).toEqual([2, 4, true, false, 1]);
    await move({ do: "update", seen: { [id]: 4 } });
    expect(await at(id)).toEqual([4, 4, false, false, 2]);
    // 기다리던 버전은 자동으로 바꾸면 받는다
    await rule("m.a", "5");
    await move({ do: "take", take: "auto" });
    expect(await at(id)).toEqual([5, 5, false, false, 4]);
    // 되돌리면 자동이어도 다음 버전까지 머문다
    await move({ do: "back", seen: { [id]: 5 } });
    expect(await at(id)).toEqual([4, 5, false, true, null]);
    expect(await d.moveAgent(me(), A, { do: "back", seen: { [id]: 4 } })).toMatchObject({ ok: false, reason: `되돌릴 앞 버전이 없어요: ${id}` });
    await move({ do: "take", take: "check" });
    await move({ do: "take", take: "auto" });
    expect(await at(id)).toEqual([4, 5, false, true, null]);
    await rule("m.a", "6");
    expect(await at(id)).toEqual([6, 6, false, false, 4]);
    await move({ do: "off", packs: [id] });
    expect(await at(id)).toBeUndefined();
  });

  it("읽는 법: 고르지 않고 켜면 늘 읽기, 이미 켠 묶음은 쓰는 버전을 두고 읽는 법만 바뀌고, 다시 켜면 처음 값이다", async () => {
    await rule("r.a", "1");
    const id = await make("읽는 법", "rule:r.a");
    const read = async () => (await d.agentPacks(me(), A)).packs.find((p) => p.id === id)?.read;
    await move({ do: "take", take: "check" });
    await move({ do: "on", packs: [id] });
    expect(await read()).toBe("always");
    await rule("r.a", "2");
    await move({ do: "on", packs: [id], read: "find" });
    expect([await read(), await at(id)]).toEqual(["find", [1, 2, true, false, null]]);
    // 읽는 법 없이 다시 켜거나 같은 것을 고르면 아무 줄도 남기지 않는다
    const { rev } = await d.agentPacks(me(), A);
    await move({ do: "on", packs: [id] });
    await move({ do: "on", packs: [id], read: "find" });
    expect((await d.agentPacks(me(), A)).rev).toBe(rev);
    expect((await d.agentsPacks(me())).agents.find((a) => a.agent === A)?.packs.find((p) => p.id === id)?.read).toBe("find");
    await move({ do: "off", packs: [id] });
    await move({ do: "on", packs: [id] });
    expect(await read()).toBe("always");
    await move({ do: "off", packs: [id] });
    await move({ do: "take", take: "auto" });
  });

  it("읽는 양: 늘 읽기 묶음의 전문을 더하고, 상한을 넘으면 큰 묶음이 제목만 실린다고 답한다", async () => {
    await rule("z.a", "작은", { text: "글자" });
    await rule("z.b", "큰글", { text: "x".repeat(8_000) });
    const had = (await d.agentPacks(me(), A)).packs.map((p) => p.id);
    if (had.length) await move({ do: "off", packs: had });
    const small = await make("작은 묶음", "rule:z.a"), big = await make("큰 묶음", "rule:z.b");
    // 켜기 전에도 묶음의 답에서 읽는 양을 안다: 켠 뒤의 값과 같다
    expect((await Promise.all([small, big].map((id) => d.pack(me(), id)))).map((p) => p?.size)).toEqual([24, 8_022]);
    const seen = (now: Awaited<ReturnType<typeof d.agentPacks>>) => [now.reading, ...[small, big].map((id) => { const p = now.packs.find((u) => u.id === id)!; return [p.size, p.over]; })];
    expect(seen(await move({ do: "on", packs: [small, big] }))).toEqual([{ size: 8_046, max: 8_000 }, [24, false], [8_022, true]]);
    expect(seen(await move({ do: "on", packs: [big], read: "find" }))).toEqual([{ size: 24, max: 8_000 }, [24, false], [8_022, false]]);
    await move({ do: "off", packs: [small, big] });
    if (had.length) await move({ do: "on", packs: had });
  });

  it("여러 묶음 업데이트는 하나라도 본 버전이 다르면 아무것도 올리지 않는다", async () => {
    await rule("s.a", "1");
    await rule("s.b", "1");
    const a = await make("에이", "rule:s.a"), b = await make("비", "rule:s.b");
    await move({ do: "take", take: "check" });
    await move({ do: "on", packs: [a, b] });
    await rule("s.a", "2");
    await rule("s.b", "2");
    expect(await d.moveAgent(me(), A, { do: "update", seen: { [a]: 2, [b]: 1 } })).toMatchObject({ ok: false, stale: true });
    expect([await at(a), await at(b)]).toEqual([[1, 2, true, false, null], [1, 2, true, false, null]]);
    expect((await move({ do: "update", seen: { [a]: 2, [b]: 2 } })).waiting).toBe(0);
  });

  it("그 에이전트의 주인만 바꾸고, 주인을 모르면 막는다", async () => {
    await rule("o.a", "1");
    const id = await make("주인", "rule:o.a"), on = { do: "on" as const, base: (await d.agentPacks(me(), A)).rev, packs: [id] };
    const notOwner = { ok: false, blocked: true, code: "not_owner", reason: "이 에이전트의 주인만 바꿔요" };
    expect(await d.moveAgent(me(), B, on)).toEqual(notOwner);
    expect(await d.moveAgent({ org }, A, on)).toEqual(notOwner);
    expect(await d.moveAgent({ org, who: "writer", number: OWNER, kind: "agent" }, A, on)).toEqual(notOwner);
    expect(await d.moveAgent(me(), UNKNOWN, on)).toEqual({ ok: false, blocked: true, code: "owner_unknown", reason: "주인을 몰라요" });
    // 확인 길이 준 까닭은 화면이 가르게 그대로 나온다
    const unlinked = door(app, { ownsAgent: async () => ({ ok: false, code: "org_not_linked", reason: "안 이어짐" }) });
    expect((await unlinked.agentPacks(me(), A)).can).toEqual({ change: false, code: "org_not_linked", why: "안 이어짐" });
    expect(await door(app).moveAgent(me(), A, on)).toEqual({ ok: false, blocked: true, code: "owner_unknown", reason: "이 에이전트의 주인을 아직 확인할 수 없어요" });
    expect((await d.agentPacks(me(), B)).can).toEqual({ change: false, code: "not_owner", why: "이 에이전트의 주인만 바꿔요" });
    expect((await d.agentPacks(me(), A)).can).toEqual({ change: true, code: null, why: null });
    expect(await inOrg("select 1 from pack_moves where agent <> $1", [A])).toEqual([]);
  });

  it("화면이 읽은 뒤 고름이 바뀌었으면 늦게 닿은 켜기·끄기·받는 법을 막는다", async () => {
    await rule("r.a", "1");
    const id = await make("늦은 요청", "rule:r.a"), { rev } = await d.agentPacks(me(), A);
    await move({ do: "on", packs: [id] });
    const late = { ok: false, blocked: true, code: "agent_changed", reason: "그새 이 에이전트의 묶음이 바뀌었어요", stale: true };
    expect(await d.moveAgent(me(), A, { do: "off", base: rev, packs: [id] })).toEqual(late);
    expect(await d.moveAgent(me(), A, { do: "take", base: rev, take: "auto" })).toEqual(late);
    expect(await at(id)).toEqual([1, 1, false, false, null]);
  });

  it("에이전트 표: 바꿀 수 있나와 기다리는 버전에서 바뀐 수, 같은 묶음을 여럿이 받아도 수가 불지 않는다", async () => {
    await rule("l.a", "1");
    await rule("l.b", "1");
    const id = await make("표", "rule:l.a", "rule:l.b"), theirs = { org, who: "other" };
    await d.putMember({ org }, "other", "person", [{ scope: "", role: "edit" }]);
    await d.memberNumber({ org }, "other", OTHER);
    await move({ do: "take", take: "check" });
    await move({ do: "on", packs: [id] });
    for (const v of [{ do: "take" as const, take: "check" as const }, { do: "on" as const, packs: [id] }])
      expect(await d.moveAgent(theirs, B, { ...v, base: (await d.agentPacks(theirs, B)).rev })).toMatchObject({ ok: true });
    await rule("l.a", "2");
    await rule("l.b", "1", { attrs: { 상태: "안 씀" } });
    const t = await d.agentsPacks(me());
    expect(t.first).toMatchObject({ rev: 0, take: "auto", packs: [] });
    expect(t.agents.map((a) => [a.agent, a.can.code, a.packs.find((p) => p.id === id)?.counts])).toEqual([
      [A, null, { added: 0, changed: 1, removed: 1 }], [B, "not_owner", { added: 0, changed: 1, removed: 1 }],
    ]);
  });

  it("홈의 알림: 내 에이전트에 새 버전이 기다릴 때만 참이고, 주인을 모르면 없다고 하지 않는다", async () => {
    await rule("w.a", "1");
    const id = await make("알림", "rule:w.a");
    await move({ do: "take", take: "check" });
    await move({ do: "on", packs: [id] });
    const clear = async () => { const p = (await d.agentPacks(me(), A)).packs.filter((u) => u.waiting); if (p.length) await move({ do: "update", seen: Object.fromEntries(p.map((u) => [u.id, u.latest])) }); };
    await clear();
    const waiting = async (c = me(), x = d) => { const { org: _, ...r } = await x.packsWaiting(c); return r; };
    // 남의 에이전트(B)에는 앞 시험이 남긴 새 버전이 기다린다: 내 것이 아니라 거짓
    expect((await d.agentPacks(me(), B)).waiting).toBeGreaterThan(0);
    expect(await waiting()).toEqual({ waiting: false, code: null, why: null });
    await rule("w.a", "2");
    expect(await waiting()).toEqual({ waiting: true, code: null, why: null });
    expect(await waiting({ org, who: "writer" })).toEqual({ waiting: false, code: null, why: null });
    expect(await waiting(me(), door(app))).toEqual({ waiting: null, code: "owner_unknown", why: "이 에이전트의 주인을 아직 확인할 수 없어요" });
    expect(await waiting(me(), door(app, owns(async () => ({ ok: false, code: "not_member", reason: "구성원이 아님" }))))).toEqual({ waiting: false, code: null, why: null });
    // 하나를 몰라도 내 것이 기다리면 참이다
    expect(await waiting(me(), door(app, owns(async (_c, a) => (a === A ? { ok: true, owned: true } : { ok: false, code: "owner_unknown", reason: "모름" }))))).toMatchObject({ waiting: true });
  });

  it("담을 항목 찾기: 담을 수 있는 것만, 말과 종류로 거르고, 끝까지 이어 읽는다", async () => {
    for (let i = 0; i < 53; i++) await rule(`f.${String(i).padStart(2, "0")}`, i === 7 ? "찾을 100% Word" : "찾기 줄");
    await d.putItem({ org }, { id: "principle:f.p", kind: "principle", line: "찾기 원칙", body: {} });
    await d.putItem({ org }, { id: "note-f", kind: "note", line: "찾기 메모" });
    await rule("f.old", "찾기 줄", { attrs: { 상태: "안 씀" } });
    const one = await d.findItems(me(), { q: "찾기 줄" }), two = await d.findItems(me(), { q: "찾기 줄", after: one.next! });
    expect([one.items.length, two.items.length, two.next]).toEqual([50, 2, null]);
    expect(new Set([...one.items, ...two.items].map((i) => i.id)).size).toBe(52);
    expect((await d.findItems(me(), { q: "100% word" })).items).toEqual([{ id: "rule:f.07", sort: "guide", line: "찾을 100% Word", tags: [] }]);
    expect((await d.findItems(me(), { q: "찾기", sort: "principle" })).items.map((i) => i.id)).toEqual(["principle:f.p"]);
    expect((await d.findItems(me(), { q: "찾기 메모" })).items).toEqual([]);
  });

  it("태그로 찾기: 같은 말과 아래 낱말도 맞고, 여럿이면 모두 맞고, 세어 보인 수가 나오는 수와 같다", async () => {
    const word = async (id: string, line: string, order: number, values: Record<string, unknown>) => d.putItem({ org }, { id, kind: "row", line, body: { doc: "g-vocab", order, values } });
    await d.putItem({ org }, { id: "g-vocab", kind: "doc", line: "분류 표", body: { row: { 종류: "분류 표" } } });
    await word("g-w1", "성능", 1, { 축: "관심", 뜻: "느린 곳", "같은 말": "느림" });
    await word("g-w2", "렌더링", 2, { 축: "관심" });
    await word("g-w3", "옛 판과 새 판(배포 사이, 출시된 앱)", 3, { 축: "관심" });
    await word("g-w4", "캘린더", 4, { 축: "영역" });
    await d.putLinks({ org }, "g-w2", [{ name: "위", to: "g-w1", rev: null }]);
    await rule("g.a", "태그 가", { attrs: { "적용 조건": "느림, 서버 앱(설명, 쉼표)" } });
    await d.putItem({ org }, { id: "principle:g.b", kind: "principle", line: "태그 나", body: { attrs: { "적용 조건": "렌더링, 옛 판과 새 판(배포 사이, 출시된 앱)" } } });
    await d.putItem({ org }, { id: "g-book", kind: "memory-book", line: "책" });
    await d.putItem({ org }, { id: "g-mem", kind: "memory", line: "태그 다", scope: "g-book", body: { values: { "적용 조건": "렌더링" } } });
    await d.putItem({ org }, { id: "g-gone", kind: "memory", line: "태그 라", scope: "g-book", body: { values: { "적용 조건": "렌더링", 상태: "대체됨" } } });
    const ids = async (f: Parameters<typeof d.findItems>[1]) => (await d.findItems(me(), f)).items.map((i) => i.id);
    expect((await d.findItems(me(), { q: "태그" })).items).toEqual([
      { id: "g-mem", sort: "memory", line: "태그 다", tags: ["렌더링"] },
      { id: "principle:g.b", sort: "principle", line: "태그 나", tags: ["렌더링", "옛 판과 새 판(배포 사이, 출시된 앱)"] },
      { id: "rule:g.a", sort: "guide", line: "태그 가", tags: ["성능", "서버 앱"] },
    ]);
    expect(await ids({ tags: ["느림"] })).toEqual(["g-mem", "principle:g.b", "rule:g.a"]);
    expect(await ids({ tags: ["성능"], sort: "memory" })).toEqual(["g-mem"]);
    expect(await ids({ tags: ["성능", "서버 앱"] })).toEqual(["rule:g.a"]);
    expect(await ids({ tags: ["없는 태그"] })).toEqual([]);
    expect(await ids({ untagged: true, q: "태그" })).toEqual([]);
    expect(await ids({ untagged: true, q: "찾을 100%" })).toEqual(["rule:f.07"]);
    const all = await d.itemTags(me());
    expect(all.tags).toEqual([
      { name: "성능", axis: "concern", parent: null, means: "느린 곳", count: 3 },
      { name: "렌더링", axis: "concern", parent: "성능", means: null, count: 2 },
      { name: "옛 판과 새 판(배포 사이, 출시된 앱)", axis: "concern", parent: null, means: null, count: 1 },
      { name: "캘린더", axis: "area", parent: null, means: null, count: 0 },
      { name: "서버 앱", axis: null, parent: null, means: null, count: 1 },
    ]);
    expect(all.none).toBeGreaterThan(50);
    expect(await d.itemTags(me(), "principle")).toMatchObject({ none: 1, tags: [{ name: "성능", count: 1 }, { count: 1 }, { count: 1 }, { count: 0 }] });
  });

  it("저절로 담는 태그: 태그가 새로 붙은 글만 새 버전에 들어오고, 뺀 글은 다시 들어오지 않는다", async () => {
    const tag = (id: string, when: string, line = id, more: Record<string, unknown> = {}) => rule(id, line, { attrs: { "적용 조건": when, ...more } });
    await tag("k.old", "성능");
    await tag("k.hand", "");
    const made = await d.makePack(me(), { line: "저절로", items: ["rule:k.hand"], tags: ["느림", "서버 앱"] });
    if (!made.ok) throw new Error(made.reason);
    const id = made.id, now = async () => { const p = (await d.pack(me(), id))!; return [p.version, ...p.items.map((i) => i.id.slice(7))]; };
    // 새 글, 같은 말의 아래 낱말, 전부터 있던 글에 붙은 태그
    await tag("k.new", "렌더링");
    expect(await now()).toEqual([2, "hand", "new"]);
    await tag("k.none", "캘린더");
    await tag("k.none", "캘린더, 서버 앱");
    expect(await now()).toEqual([3, "hand", "new", "none"]);
    // 전부터 태그가 있던 글은 고쳐도 들어오지 않는다
    await tag("k.old", "성능", "고침");
    expect(await now()).toEqual([3, "hand", "new", "none"]);
    // 든 글이 태그를 잃어도 남고, 손으로 뺀 글은 고쳐도 다시 들어오지 않는다
    await tag("k.none", "캘린더");
    expect(await now()).toEqual([4, "hand", "new", "none"]);
    expect(await d.editPack(me(), id, { base: 4, items: ["rule:k.hand", "rule:k.none"] })).toMatchObject({ ok: true, version: 5 });
    await tag("k.new", "렌더링", "또 고침");
    expect(await now()).toEqual([5, "hand", "none"]);
    // 안 쓰는 글은 들어오지 않고, 다시 쓰면 들어온다
    await tag("k.gone", "성능", "k.gone", { 상태: "안 씀" });
    expect(await now()).toEqual([5, "hand", "none"]);
    await tag("k.gone", "성능");
    expect(await now()).toEqual([6, "gone", "hand", "none"]);
    // 켠 에이전트의 답에도 건 태그가 온다. tags 없이 제목만 고치면 남는다
    expect(await d.editPack(me(), id, { base: 6, line: "저절로" })).toMatchObject({ ok: true });
    expect((await move({ do: "on", packs: [id] })).packs.find((p) => p.id === id)?.tags).toEqual(["느림", "서버 앱"]);
    await move({ do: "off", packs: [id] });
    // 태그를 떼면 더 들어오지 않고 든 글은 그대로다. 버전도 오르지 않는다
    expect(await d.editPack(me(), id, { base: 6, tags: [], tagsBase: 0 })).toEqual({ ok: true, id, version: 6 });
    expect((await d.pack(me(), id))?.versions.map((v) => v.tagged)).toEqual([true, false, false, true, true, false]);
    // 그새 다른 이가 태그를 고쳤으면 버전이 같아도 막고 그대로 둔다
    expect(await d.editPack(me(), id, { base: 6, line: "덮기", tags: ["성능"], tagsBase: 0 })).toMatchObject({ ok: false, code: "pack_changed", stale: true });
    expect(await d.pack(me(), id)).toMatchObject({ line: "저절로", tags: [], tagsRev: 1 });
    await tag("k.late", "성능");
    expect(await now()).toEqual([6, "gone", "hand", "none"]);
  });

  it("이름 고치기: 읽은 이름을 주면 그새 바뀐 이름을 덮지 않고, 주지 않으면 전처럼 고친다", async () => {
    await rule("l.a", "1");
    const id = await make("처음", "rule:l.a"), line = async () => (await d.pack(me(), id))?.line;
    expect(await d.editPack(me(), id, { base: 1, line: "먼저", lineBase: "처음" })).toEqual({ ok: true, id, version: 1 });
    expect(await d.editPack(me(), id, { base: 1, line: "나중", lineBase: "처음", tags: ["성능"], tagsBase: 0 })).toEqual({ ok: false, blocked: true, code: "pack_changed", reason: "그새 묶음이 바뀌었어요", stale: true });
    expect(await d.pack(me(), id)).toMatchObject({ line: "먼저", tags: [], tagsRev: 0 });
    expect(await d.editPack(me(), id, { base: 1, tags: ["성능"], tagsBase: 0 })).toMatchObject({ ok: true });
    expect(await line()).toBe("먼저");
    expect(await d.editPack(me(), id, { base: 1, line: "옛 화면" })).toMatchObject({ ok: true });
    expect(await line()).toBe("옛 화면");
  });

  it("저절로 담는 태그: 대화 기억은 담지 않고, 원천 요청 길로 쓴 글도 담는다", async () => {
    await rule("m.a", "1");
    const made = await d.makePack(me(), { line: "길", items: ["rule:m.a"], tags: ["캘린더"] });
    if (!made.ok) throw new Error(made.reason);
    const book = `number:${OWNER}.peer.${OTHER}`;
    await d.putItem({ org }, { id: book, kind: "memory-book", line: "대화 책", scope: book });
    await d.putItem({ org }, { id: `${book}:f-1`, kind: "memory", line: "대화 기억", scope: book, body: { values: { "적용 조건": "캘린더" } } });
    expect((await d.pack(me(), made.id))?.version).toBe(1);
    await d.putItem({ org }, { id: "m-book", kind: "memory-book", line: "책" });
    await d.putItem({ org }, { id: "m-mem", kind: "memory", line: "기억", scope: "m-book", body: { values: { "적용 조건": "캘린더" } } });
    expect(await d.pack(me(), made.id)).toMatchObject({ version: 2, tags: ["캘린더"], full: false, items: [{ id: "m-mem" }, { id: "rule:m.a" }] });
  });

  it("저절로 담는 태그: 수가 차면 찬 데까지만 담고 찼다고 알린다", async () => {
    await inOrg(`insert into items(org_id, id, kind, line, body) select $1, 'rule:n.' || lpad(n::text, 3, '0'), 'rule', 'n', '{}' from generate_series(1, 499) n`, [org]);
    await inOrg(`insert into item_changes(org_id, item_id, after) select $1, id, jsonb_build_object('id', id, 'kind', kind, 'line', line, 'body', body, 'scope', null, 'rev', 1) from items where org_id = $1 and starts_with(id, 'rule:n.')`, [org]);
    const made = await d.makePack(me(), { line: "가득", items: Array.from({ length: 499 }, (_, i) => `rule:n.${String(i + 1).padStart(3, "0")}`), tags: ["찰 태그"] });
    if (!made.ok) throw new Error(made.reason);
    const state = async () => { const p = (await d.pack(me(), made.id))!; return [p.version, p.items.length, p.full]; };
    expect(await state()).toEqual([1, 499, false]);
    for (const id of ["n.x1", "n.x2"]) await rule(id, id, { attrs: { "적용 조건": "찰 태그" } });
    expect(await state()).toEqual([2, 500, true]);
  });

  it("기본 묶음에는 저절로 담는 태그를 걸지 못하고, 태그를 건 묶음은 기본 묶음이 되지 못한다", async () => {
    await rule("q.a", "1");
    const id = await make("기본 태그", "rule:q.a"), no = { ok: false, blocked: true, code: "first_no_tags", reason: `기본 묶음에는 저절로 담는 태그를 걸지 않아요: ${id}` };
    const first = async (packs: string[]) => d.setFirst(me(), { base: (await d.agentsPacks(me())).first.rev, packs });
    const had = (await d.agentsPacks(me())).first.packs;
    expect(await d.editPack(me(), id, { base: 1, tags: ["성능"], tagsBase: 0 })).toMatchObject({ ok: true });
    expect(await first([id])).toEqual(no);
    await d.editPack(me(), id, { base: 1, tags: [], tagsBase: 1 });
    expect(await first([id])).toMatchObject({ ok: true });
    expect(await d.editPack(me(), id, { base: 1, tags: ["성능"], tagsBase: 2 })).toEqual(no);
    expect(await first(had)).toMatchObject({ ok: true });
  });

  it("다른 조직에는 보이지 않고, 앱 역할은 버전과 고름을 고치지 못한다", async () => {
    const id = (await d.packs(me())).packs[0]!.id;
    await d.createOrg(`org-other-${engine.name}`);
    expect((await d.packs({ org: `org-other-${engine.name}` })).packs).toEqual([]);
    expect((await d.findItems({ org: `org-other-${engine.name}` }, {})).items).toEqual([]);
    expect(await d.packVersion({ org: `org-other-${engine.name}` }, id, 1)).toBeNull();
    for (const q of ["update pack_versions set version = 9", "delete from pack_version_items", "delete from pack_moves", "delete from pack_firsts"]) await expect(inOrg(q)).rejects.toThrow(/permission denied/);
  });

  it("HTTP: 만들기 201, 모양이 틀리면 400, 막히면 409, 없으면 403", async () => {
    const call = async (method: string, path: string, body?: unknown) => {
      const r = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, body: (await r.json()) as Record<string, unknown> };
    };
    await rule("h.a", "1");
    const made = await call("POST", "/v1/packs", { line: "문", items: ["rule:h.a"] });
    expect(made.status).toBe(201);
    const id = made.body.id as string;
    expect((await call("GET", `/v1/packs/${id}`)).body).toMatchObject({ id, line: "문", version: 1, items: [{ id: "rule:h.a", line: "1" }] });
    expect((await call("GET", `/v1/packs/${id}/1`)).body).toMatchObject({ version: 1, from: null });
    expect((await call("GET", `/v1/packs/${id}/2`)).status).toBe(403);
    expect((await call("PUT", `/v1/packs/${id}`, { line: "x" })).status).toBe(400);
    expect((await call("PUT", `/v1/packs/${id}`, { base: 1, tags: ["성능"] })).status).toBe(400);
    expect((await call("PUT", `/v1/packs/${id}`, { base: 1, tags: ["성능"], tagsBase: 0 })).status).toBe(200);
    expect((await call("PUT", `/v1/packs/${id}`, { base: 1, line: "문", lineBase: 1 })).status).toBe(400);
    expect((await call("PUT", `/v1/packs/${id}`, { base: 1, line: "새 문", lineBase: "다른 문" })).status).toBe(409);
    expect((await call("PUT", `/v1/packs/${id}`, { base: 1, line: "문", lineBase: "문" })).status).toBe(200);
    expect((await call("POST", `/v1/agents/${A}/packs`, { do: "update", seen: {} })).status).toBe(400);
    expect((await call("POST", `/v1/agents/${A}/packs`, { do: "on", packs: [id] })).status).toBe(400);
    expect((await call("POST", `/v1/agents/${A}/packs`, { do: "on", base: 0, packs: [id] })).status).toBe(409);
    expect((await call("GET", `/v1/agents/${A}/packs`)).body).toMatchObject({ agent: A, can: { change: false } });
    expect((await call("GET", "/v1/agents/packs")).body.agents).toMatchObject([{ agent: A }, { agent: B }]);
    const spare = (await call("POST", "/v1/packs", { line: "치울 문", items: ["rule:h.a"] })).body.id as string;
    expect(await call("DELETE", `/v1/packs/${spare}`)).toEqual({ status: 200, body: { ok: true, id: spare } });
    expect((await call("DELETE", `/v1/packs/${spare}`)).status).toBe(409);
    expect((await call("GET", "/v1/packs/items?q=nothing-here")).body).toEqual({ items: [], next: null });
    expect((await call("GET", "/v1/packs/items?sort=x")).status).toBe(400);
    expect((await call("GET", "/v1/packs/items?tag=" + encodeURIComponent("서버 앱") + "&tag=" + encodeURIComponent("성능"))).body).toMatchObject({ items: [{ id: "rule:g.a" }], next: null });
    expect((await call("GET", "/v1/packs/items?untagged=1&tag=x")).status).toBe(400);
    expect((await call("GET", "/v1/packs/tags?sort=memory")).body).toMatchObject({ tags: [{ name: "성능", count: 1 }, { name: "렌더링" }, {}, {}] });
    expect((await call("GET", "/v1/packs/tags?sort=x")).status).toBe(400);
    expect((await call("PUT", "/v1/agents/packs", { base: 0 })).status).toBe(400);
    expect((await call("PUT", "/v1/agents/packs", { base: 0, packs: [] })).status).toBe(409);
  });

  it("HTTP: ?org=는 이은 Emer 조직 id로도 고르고, 다른 조직이면 막는다", async () => {
    await engineOwner.tx(async (s) => { await s.query("select set_config('neuron.org', $1, true)", [org]); await s.query("update orgs set emer_org = 'emer-1' where id = $1", [org]); });
    const get = (q: string) => fetch(`${base}/v1/packs${q}`, { headers: { authorization: `Bearer ${key}` } });
    const r = await get("?org=emer-1");
    expect([r.status, ((await r.json()) as { org: unknown }).org]).toEqual([200, { id: org, linked: "emer-1" }]);
    expect((await get("?org=org-elsewhere")).status).toBe(401);
    // 빈 값은 비운 것과 같다
    expect((await get("?org=")).status).toBe(200);
    expect(await (await fetch(`${base}/v1/packs/waiting?org=emer-1`, { headers: { authorization: `Bearer ${key}` } })).json()).toEqual({ org: { id: org, linked: "emer-1" }, waiting: false, code: null, why: null });
  });

  it("HTTP: 확인표가 든 조직인데 neuron에 잇지 않았을 때만 401에 no_neuron_org를 싣는다", async () => {
    const s = httpServer(d, async () => ({ ok: true, who: { number: "00000000000000dd", kind: "person", scope: "read", orgs: [{ id: "emer-new", role: "member", members_rev: 1 }] } }));
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    try {
      const get = async (q: string) => { const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/v1/packs?org=${q}`, { headers: { authorization: "Bearer a.b.c" } }); return [r.status, ((await r.json()) as { code?: string }).code]; };
      expect(await get("emer-new")).toEqual([401, "no_neuron_org"]);
      // 들지 않은 조직은 이어졌든(emer-1) 아니든 같은 답이다
      expect(await get("emer-1")).toEqual([401, undefined]);
      expect(await get("emer-nowhere")).toEqual([401, undefined]);
    } finally { s.close(); }
  });

  it("HTTP: 다른 출처의 화면이 표를 실어 부를 수 있고, 로그인 쿠키로 쓰는 머리는 열지 않는다", async () => {
    const pre = await fetch(`${base}/v1/packs`, { method: "OPTIONS", headers: { origin: "https://app.example", "access-control-request-method": "PUT" } });
    expect([pre.status, pre.headers.get("access-control-allow-origin"), pre.headers.get("access-control-allow-methods"), pre.headers.get("access-control-allow-headers"), pre.headers.get("access-control-allow-credentials")])
      .toEqual([204, "*", "GET, POST, PUT, DELETE", "authorization, content-type", null]);
    // 지우기는 묶음의 길에만 열린다
    expect((await fetch(`${base}/v1/members/x`, { method: "OPTIONS" })).headers.get("access-control-allow-methods")).toBe("GET, POST, PUT");
    const no = await fetch(`${base}/v1/packs`);
    expect([no.status, no.headers.get("access-control-allow-origin")]).toEqual([401, "*"]);
  });

  it("표와 알림은 에이전트마다 따로 묻지 않고, 한 번에 묻는 자리가 없거나 던지면 모름으로 선다", async () => {
    await rule("m.a", "1");
    const id = await make("여러 에이전트", "rule:m.a");
    await move({ do: "take", take: "check" });
    await move({ do: "on", packs: [id] });
    await rule("m.a", "2");
    let asked = 0;
    const one = async () => { asked++; return { ok: true as const, owned: true }; };
    for (const x of [door(app, { ownsAgent: one }), door(app, { ownsAgent: one, ownsAgents: async () => { throw new Error("끊김"); } })]) {
      expect((await x.agentsPacks(me())).agents.find((a) => a.agent === A)?.can).toMatchObject({ change: false, code: "owner_unknown" });
      expect(await x.packsWaiting(me())).toMatchObject({ waiting: null, code: "owner_unknown" });
      expect(asked).toBe(0);
      // 하나를 읽으면 그때 묻는다
      expect((await x.agentPacks(me(), A)).can.change).toBe(true);
      asked = 0;
    }
  });

  it("기본 묶음: 고른 적 없는 에이전트만 따라가고, 처음 고른 뒤에는 기본 묶음이 바뀌어도 그대로다", async () => {
    const C = "00000000000000d1", fresh = "00000000000000d2", x = door(app, owns(async () => ({ ok: true, owned: true })));
    const on = async (agent: string) => (await x.agentPacks(me(), agent)).packs.map((p) => [p.id, p.used]);
    const set = async (packs: string[]) => { const r = await d.setFirst(me(), { base: (await d.agentsPacks(me())).first.rev, packs }); if (!r.ok) throw new Error(r.reason); return r.first; };
    await rule("d.a", "1");
    await rule("d.b", "1");
    const a = await make("기본 가", "rule:d.a"), b = await make("기본 나", "rule:d.b"), had = (await d.agentPacks(me(), A)).packs.map((p) => p.id);
    const old = (await x.agentPacks(me(), C)).rev;
    expect((await set([a])).packs).toEqual([a]);
    // 이미 고른 에이전트는 그대로, 고른 적 없으면 켜지고 새 버전을 따라간다
    expect((await d.agentPacks(me(), A)).packs.map((p) => p.id)).toEqual(had);
    await rule("d.a", "2");
    expect(await on(C)).toEqual([[a, 2]]);
    // 기본 묶음이 바뀌기 전에 읽은 화면의 고름은 막는다
    expect(await x.moveAgent(me(), C, { do: "take", base: old, take: "check" })).toMatchObject({ ok: false, code: "agent_changed", stale: true });
    expect([(await x.agentPacks(me(), C)).follows, (await x.agentPacks(me(), A)).follows]).toEqual([true, false]);
    // 처음 고르면 그때의 기본 묶음을 쥔 채 갈라진다. 되돌릴 앞 버전도 남는다
    expect(await x.moveAgent(me(), C, { do: "back", seen: { [a]: 2 } })).toMatchObject({ ok: true });
    await set([b]);
    expect([await on(C), await on(fresh)]).toEqual([[[a, 1]], [[b, 1]]]);
    expect(await x.moveAgent(me(), fresh, { do: "off", base: (await x.agentPacks(me(), fresh)).rev, packs: [b] })).toMatchObject({ ok: true });
    expect([await on(fresh), (await x.agentPacks(me(), fresh)).follows]).toEqual([[], false]);
    // 기본 묶음은 받는 에이전트가 없어도 치우지 못한다
    expect((await d.packs(me())).packs.find((p) => p.id === b)).toMatchObject({ first: true, agents: 0 });
    expect(await d.removePack(me(), b)).toMatchObject({ ok: false, code: "pack_in_use" });
    const { rev } = (await d.agentsPacks(me())).first;
    // 차례만 다른 같은 목록은 바꿈이 아니다(열어 둔 화면의 고름을 헛되이 막지 않는다)
    expect((await set([a, b])).rev).toBe((await set([b, a])).rev);
    await set([]);
    expect(await d.setFirst(me(), { base: rev, packs: [a] })).toMatchObject({ ok: false, code: "first_changed", stale: true });
    expect(await d.removePack(me(), b)).toEqual({ ok: true, id: b });
  });

  it("기본 묶음에 든 묶음은 만든 이나 관리자도 고치지 못하고, 빼면 다시 고친다", async () => {
    await rule("d.c", "1");
    const w = { org, who: "writer" }, made = await d.makePack(w, { line: "만든 이", items: ["rule:d.c"] });
    if (!made.ok) throw new Error(made.reason);
    const set = async (packs: string[]) => d.setFirst(me(), { base: (await d.agentsPacks(me())).first.rev, packs });
    const canEdit = async (c: Parameters<typeof d.packs>[0]) => (await d.packs(c)).packs.find((p) => p.id === made.id)!.canEdit;
    expect(await set([made.id])).toMatchObject({ ok: true });
    expect([await canEdit(w), await canEdit(me())]).toEqual([false, true]);
    expect(await d.editPack(w, made.id, { base: 1, line: "몰래" })).toMatchObject({ ok: false, code: "not_org_owner" });
    expect(await d.editPack(me(), made.id, { base: 1, line: "주인이" })).toMatchObject({ ok: true });
    await set([]);
    expect(await d.editPack(w, made.id, { base: 1, line: "만든 이" })).toMatchObject({ ok: true });
  });

  it("기본 묶음은 조직 주인인 사람만 바꾸고, 없는 묶음은 담지 않는다", async () => {
    const base = (await d.agentsPacks(me())).first.rev;
    for (const c of [{ org }, { org, who: "writer" }, { ...me(), kind: "agent" as const }]) {
      expect(await d.setFirst(c, { base, packs: [] })).toMatchObject({ ok: false, code: "not_org_owner" });
      expect((await d.agentsPacks(c)).first.can).toMatchObject({ change: false, code: "not_org_owner" });
    }
    expect((await d.agentsPacks(me())).first.can).toEqual({ change: true, code: null, why: null });
    expect(await d.setFirst(me(), { base, packs: ["pack-none"] })).toMatchObject({ ok: false, code: "no_pack" });
  });
});
