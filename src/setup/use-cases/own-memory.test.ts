/** @intent principle:meta.one-source@3 principle:data.no-loss@2 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { MEMORY_FIELDS, REMEMBER_MAX } from "../../contracts/memory";
import { VOCAB_FIELDS } from "../../contracts/vocab";
import type { Source, SourceStore } from "../../contracts/source";
import { pointerTitle, raiseMemory, tagMemory } from "./own-memory";

type Row = { id: string; title: string; values: Record<string, unknown>; body?: string };
const live = (id: string, title: string, more: Record<string, unknown> = {}): Row => ({ id, title, values: { [MEMORY_FIELDS.state]: "쓰는 중", ...more } });
const table: Row[] = [{ id: "a", title: "apple", values: { [VOCAB_FIELDS.axis]: "영역", [VOCAB_FIELDS.same]: "애플" } }];

/** 문서마다 행을 들고 쓰기를 그대로 적용하는 가짜 원천 */
function world(mine: Row[], shelf: Row[] = [], opts: { fields?: string[]; failText?: boolean } = {}) {
  const docs: Record<string, Row[]> = { M: mine, S: shelf, V: table };
  const fields: Record<string, string[]> = { M: opts.fields ?? [MEMORY_FIELDS.when], S: [MEMORY_FIELDS.when, MEMORY_FIELDS.opens, MEMORY_FIELDS.check, MEMORY_FIELDS.basis, MEMORY_FIELDS.checkedOn] };
  const row = (id: string) => Object.values(docs).flat().find((r) => r.id === id)!;
  const store = {
    rows: async (d: string) => ({ ok: true, rows: docs[d]! }),
    fields: async (d: string) => ({ ok: true, fields: fields[d]!.map((name) => ({ name, type: "text" })) }),
    addFields: async (d: string, f: { name: string }[]) => { fields[d]!.push(...f.map((x) => x.name)); return { ok: true }; },
    add: async (d: string, r: Omit<Row, "id">) => { const id = `learn-row-${docs[d]!.length + 1}`; docs[d]!.push({ id, ...r }); return { ok: true, id }; },
    set: async (id: string, values: Record<string, unknown>) => { Object.assign(row(id).values, values); return { ok: true }; },
  } as unknown as SourceStore;
  const text = {
    read: async (id: string) => ({ ok: true, revision: 3, body: row(id).body ?? "", title: row(id).title }),
    setText: async (id: string, x: { title?: string; body?: string; revision: number }) => { if (opts.failText) return { ok: false, error: "HTTP 409" }; Object.assign(row(id), { title: x.title, body: x.body }); return { ok: true }; },
  } as unknown as Pick<Source, "read" | "setText">;
  return { docs, fields, raise: { own: store, memory: "M", text, shelf: store, at: { memory: "S", vocab: "V" }, shelfName: "배움" }, tag: { own: store, memory: "M", shelf: store, vocab: "V", shelfName: "배움" } };
}

describe("learn tag", () => {
  it("같은 말을 표의 이름으로 적고, 없는 칸은 더한다", async () => {
    const w = world([live("m1", "사실")], [], { fields: [] });
    expect(await tagMemory(w.tag, "m1", "애플")).toMatchObject({ ok: true, tags: ["apple"] });
    expect(w.docs.M![0]!.values[MEMORY_FIELDS.when]).toBe("apple");
    expect(w.fields.M).toEqual([MEMORY_FIELDS.when]);
  });
  it("표에 없는 태그는 적지 않는다", async () => {
    const w = world([live("m1", "사실")]);
    const r = await tagMemory(w.tag, "m1", "appla");
    expect(r.ok ? "" : r.error).toContain("가까운 낱말: apple");
    expect(w.docs.M![0]!.values[MEMORY_FIELDS.when]).toBeUndefined();
  });
});

describe("learn up", () => {
  const fact = () => live("m1", "시뮬레이터는 한 번에 하나만 띄운다", { [MEMORY_FIELDS.when]: "apple", [MEMORY_FIELDS.basis]: "PR 7", [MEMORY_FIELDS.check]: "확인함" });
  it("선반에 하나 더하고 원래 행은 쓰는 중인 채 그것을 가리킨다(태그·근거는 행의 것, 원문은 본문에)", async () => {
    const w = world([fact()]);
    const r = await raiseMemory(w.raise, "m1", { opens: "시뮬레이터가 멈출 때" }, "2026-12-31");
    expect(r).toMatchObject({ ok: true, learn: "learn-row-1", added: true });
    expect(w.docs.S).toHaveLength(1);
    expect(w.docs.S![0]).toMatchObject({ title: "시뮬레이터는 한 번에 하나만 띄운다", values: { [MEMORY_FIELDS.when]: "apple", [MEMORY_FIELDS.basis]: "PR 7" } });
    expect(w.docs.M![0]!.title).toContain('shelf show "배움" learn-ro');
    expect(w.docs.M![0]!.values[MEMORY_FIELDS.state]).toBe("쓰는 중");
    expect(w.docs.M![0]!.body).toContain("원문: 시뮬레이터는 한 번에 하나만 띄운다");
    // 이미 올린 행은 다시 올리지 않는다
    expect((await raiseMemory(w.raise, "m1", { opens: "x" }, "2026-12-31")).ok).toBe(false);
    expect(w.docs.S).toHaveLength(1);
  });
  it("같은 사실이 선반에 있으면 더하지 않고 알리고, --by로는 가리킴만 바꾼다", async () => {
    const w = world([fact()], [live("shelf-old-1", "시뮬레이터는 한 번에 하나만 띄운다", { [MEMORY_FIELDS.opens]: "느릴 때" })]);
    const dup = await raiseMemory(w.raise, "m1", { opens: "x" }, "2026-12-31");
    expect(dup.ok ? "" : dup.error).toContain("--by shelf-ol");
    expect(await raiseMemory(w.raise, "m1", { by: "shelf-old" }, "2026-12-31")).toMatchObject({ ok: true, added: false });
    expect(w.docs.S).toHaveLength(1);
    expect(w.docs.M![0]!.title).toContain("열 때: 느릴 때");
  });
  it("이미 올린 줄은 --by로만 새 배움에 다시 잇고, 가리킴 줄을 원문으로 적지 않는다", async () => {
    const w = world([fact()], [live("shelf-old-1", "시뮬레이터는 한 번에 하나만 띄운다", { [MEMORY_FIELDS.opens]: "느릴 때" }), live("shelf-new-1", "시뮬레이터는 자리마다 하나만 띄운다", { [MEMORY_FIELDS.opens]: "느릴 때" })]);
    await raiseMemory(w.raise, "m1", { by: "shelf-old" }, "2026-12-31");
    const again = await raiseMemory(w.raise, "m1", { opens: "x" }, "2026-12-31");
    expect(again.ok ? "" : again.error).toContain("이미 올렸어요");
    expect(await raiseMemory(w.raise, "m1", { by: "shelf-new" }, "2026-12-31")).toMatchObject({ ok: true, added: false });
    expect(w.docs.M![0]!.title).toContain("shelf-ne");
  });
  it("선반엔 더했는데 원래 행을 못 바꾸면 두 번 더하지 않을 명령을 준다", async () => {
    const w = world([fact()], [], { failText: true });
    const r = await raiseMemory(w.raise, "m1", { opens: "x" }, "2026-12-31");
    expect(r.ok ? "" : r.error).toContain("learn up m1 --by learn-ro");
  });
  it("가리킴 줄은 메모리 한 줄 상한을 넘지 않는다", () => {
    expect(pointerTitle("자리 배움", "0123456789", "가".repeat(300)).length).toBe(REMEMBER_MAX);
  });
});
