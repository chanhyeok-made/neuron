/** 나란히 쓰기: 정본에 쓴 뒤 같은 쓰기를 그림자에 보내고, 되읽어 견준 수를 센다. 정본의 답은 그림자와 상관없다 @intent principle:code.side-by-side@1 principle:data.fixed-ids@1 */
import { describe, expect, it, vi } from "vitest";
import { checkEvent, SHAPE } from "../../metrics/domain/event";
import { sourceMirroredOf } from "../../metrics/domain/observe";
import { mirrorFollow, mirrorSource, mirrorTally } from "./mirror-source";
import { type DocStore, storeAnswer, storeCallOfWrite, type StoreDoc } from "./store-wire";
import { storeSource } from "./store-source";

const memStore = (name: string, docs: StoreDoc[]): DocStore & { docs: Map<string, StoreDoc> } => {
  const m = new Map(docs.map((d) => [d.id, structuredClone(d)]));
  return {
    name, place: name, docs: m,
    load: (id) => structuredClone(m.get(id) ?? null),
    kids: (id) => [...m.values()].filter((d) => d.parent === id).map((d) => structuredClone(d)),
    all: () => [...m.values()].map((d) => structuredClone(d)),
    save: (d) => { m.set(d.id, structuredClone(d)); },
    tx: (work) => work(),
  };
};
const db = (): StoreDoc => ({ id: "db00000000000001", parent: "space0000000000001", title: "제보", body: "", revision: 1, created: "2026-12-17T00:00:00Z", order: "1", values: {}, fields: [{ name: "상태", type: "select", options: ["열림", "닫힘"] }] });
const sourceOver = (s: DocStore) => storeSource({ send: async (_at, call) => storeAnswer(s, call), at: { where: "mem", conf: {} }, waitMs: 0, name: s.name });

describe("나란히 쓰기", () => {
  it("새 행은 정본의 id 그대로 그림자에 들고, 고친 글·칸·덧붙임까지 두 쪽이 같으면 같음으로 센다", async () => {
    const a = memStore("정본", [db()]), b = memStore("그림자", [db()]);
    const tally = mirrorTally();
    const src = mirrorSource(sourceOver(a), async (call) => storeAnswer(b, call), tally);
    const added = await src.add("db00000000000001", { title: "막힘", body: "글", values: { 상태: "열림" } });
    if (!added.ok) throw new Error(added.error);
    expect(b.docs.get(added.id)?.title).toBe("막힘");
    expect((await src.setText(added.id, { body: "고친 글", revision: 1 })).ok).toBe(true);
    expect((await src.set(added.id, { 상태: "닫힘" })).ok).toBe(true);
    expect((await src.append(added.id, "덧붙임")).ok).toBe(true);
    expect(b.docs.get(added.id)).toMatchObject({ body: "고친 글\n\n덧붙임", values: { 상태: "닫힘" } });
    expect(tally).toEqual({ same: 4, differ: 0, missed: 0, off: [], marks: [] });
  });

  it("그림자가 이미 다르면 다름으로, 그림자에 자리가 없으면 못 씀으로 세고, 정본의 답은 그대로다", async () => {
    const a = memStore("정본", [db()]), b = memStore("그림자", [db()]);
    const tally = mirrorTally();
    const src = mirrorSource(sourceOver(a), async (call) => storeAnswer(b, call), tally);
    const added = await src.add("db00000000000001", { title: "행" });
    if (!added.ok) throw new Error(added.error);
    b.docs.get(added.id)!.title = "그림자만 고친 제목";
    expect((await src.append(added.id, "더")).ok).toBe(true);
    b.docs.delete("db00000000000001");
    expect((await src.add("db00000000000001", { title: "둘째" })).ok).toBe(true);
    expect(tally).toMatchObject({ same: 1, differ: 1, missed: 1 });
    expect(tally.off[0]).toBe(`append ${added.id}: 다름(제목)`);
    expect(tally.off[1]).toMatch(/^add [0-9a-f-]{36}: 그림자에 못 씀\(자리 db00000000000001이 없어요/);
    // 같은 줄이 까닭 글 없이 재기 칸 offs로 실린다(명령이 끝난 뒤에도 하나씩 읽힌다)
    expect(tally.marks).toEqual([`append:${added.id}:title`, expect.stringMatching(/^add:[0-9a-f-]{36}:missed\.failed$/)]);
    const [event] = sourceMirroredOf(tally);
    expect(event).toMatchObject({ outcome: "failure", offs: tally.marks });
    expect(checkEvent(event!, SHAPE)).toEqual([]);
  });

  it("새 행의 만든 때는 정본이 정한 것을 그림자가 그대로 받는다(그림자가 늦게 써도 생성시각 칸이 같다)", async () => {
    const withBorn = (): StoreDoc => ({ ...db(), fields: [...db().fields!, { name: "생성시각", type: "created_time" }] });
    const a = memStore("정본", [withBorn()]), b = memStore("그림자", [withBorn()]);
    const tally = mirrorTally();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-18T03:08:11.462Z"));
      const src = mirrorSource(sourceOver(a), async (call) => { vi.setSystemTime(new Date("2026-12-18T03:08:15.145Z")); return storeAnswer(b, call); }, tally);
      const added = await src.add("db00000000000001", { title: "들인 사실" });
      if (!added.ok) throw new Error(added.error);
      expect(b.docs.get(added.id)?.created).toBe("2026-12-18T03:08:11.462Z");
      expect(tally).toMatchObject({ same: 1, differ: 0, missed: 0 });
    } finally { vi.useRealTimers(); }
  });

  it("엔진은 만든 때를 id와 함께일 때만, ISO 모양일 때만 받는다", async () => {
    const b = memStore("그림자", [db()]);
    expect((await storeAnswer(b, { op: "add", ref: "db00000000000001", row: { title: "t" }, created: "2026-12-18T03:08:11.462Z" })).error).toMatch(/id와 함께만/);
    expect((await storeAnswer(b, { op: "add", ref: "db00000000000001", row: { title: "t" }, id: "row0000000000009", created: "어제" })).error).toMatch(/만든 때 모양/);
  });

  it("넣기만 받는 권한으로 더한 행은 정본을 되읽지 않고 그림자 쓰기가 됐나만 센다", async () => {
    const a = memStore("정본", [db()]), b = memStore("그림자", [db()]);
    const tally = mirrorTally();
    const inner = sourceOver(a);
    let reads = 0;
    const counted = Object.assign(Object.create(inner), { read: async (...x: Parameters<typeof inner.read>) => { reads++; return inner.read(...x); } }) as typeof inner;
    const src = mirrorSource(counted, async (call) => storeAnswer(b, call), tally);
    const added = await src.add("db00000000000001", { title: "남의 함에 넣음" }, { appendOnly: true });
    if (!added.ok) throw new Error(added.error);
    expect([reads, b.docs.get(added.id)?.title, tally.same]).toEqual([0, "남의 함에 넣음", 1]);
  });

  it("원천 길의 쓰기 요청(이름·인자)은 같은 쓰기의 그림자 요청이 된다: 판은 빼고, 새 행은 정본의 id를 싣고, id 없는 새 행·읽기는 짓지 않는다", () => {
    expect(storeCallOfWrite("addCall", ["db00000000000001", { title: "t", values: { 상태: "열림" } }, true], "row0000000000001")).toEqual({ op: "add", ref: "db00000000000001", row: { title: "t", body: "", values: { 상태: "열림" } }, id: "row0000000000001" });
    expect(storeCallOfWrite("addCall", ["db00000000000001", { title: "t" }])).toBeNull();
    expect(storeCallOfWrite("setTextCall", ["row0000000000001", { body: "b", revision: 3 }])).toEqual({ op: "setText", row: "row0000000000001", body: "b" });
    expect(storeCallOfWrite("setCall", ["row0000000000001", { 상태: "닫힘" }])).toEqual({ op: "set", row: "row0000000000001", values: { 상태: "닫힘" } });
    expect(storeCallOfWrite("appendCall", ["row0000000000001", "더"])).toEqual({ op: "append", row: "row0000000000001", text: "더" });
    expect(storeCallOfWrite("addFieldsCall", ["db00000000000001", [{ name: "날", type: "date" }]])).toEqual({ op: "addFields", ref: "db00000000000001", fields: [{ name: "날", type: "date" }] });
    expect(storeCallOfWrite("docCall", ["row0000000000001"])).toBeNull();
  });

  it("따라 쓰기(mirrorFollow)는 감싸개 없이 넘겨받은 쓰기도 같은 판정으로 센다", async () => {
    const a = memStore("정본", [db()]), b = memStore("그림자", [db()]);
    const tally = mirrorTally();
    const added = await sourceOver(a).add("db00000000000001", { title: "스크립트가 쓴 행" });
    if (!added.ok) throw new Error(added.error);
    await mirrorFollow(sourceOver(a), async (call) => storeAnswer(b, call), tally)(storeCallOfWrite("addCall", ["db00000000000001", { title: "다른 제목" }], added.id)!, added.id);
    expect(tally.marks).toEqual([`add:${added.id}:title`]);
  });

  it("엔진은 준 id가 이미 있거나 id 모양이 아니면 만들지 않는다", async () => {
    const b = memStore("그림자", [db()]);
    expect((await storeAnswer(b, { op: "add", ref: "db00000000000001", row: { title: "x" }, id: "db00000000000001" })).error).toContain("이미 있어요");
    expect((await storeAnswer(b, { op: "add", ref: "db00000000000001", row: { title: "x" }, id: "../밖" })).error).toContain("id 모양");
    expect(b.docs.size).toBe(1);
  });
});
