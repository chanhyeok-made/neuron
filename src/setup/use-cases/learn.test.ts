/** @intent principle:code.same-check@1 principle:data.fail-loudly@1 principle:data.no-loss@2 */
import { describe, expect, it } from "vitest";
import { MEMORY_FIELDS } from "../../contracts/memory";
import { VOCAB_FIELDS } from "../../contracts/vocab";
import type { SourceStore } from "../../contracts/source";
import { vocabOf } from "../domain/vocab";
import { learnAdd, learnDrop, learnFind, learnMissed, wordAdd } from "./learn";

type Row = { id: string; title: string; values: Record<string, unknown> };
const word = (id: string, title: string, axis: string, parent?: string, same?: string): Row => ({ id, title, values: { [VOCAB_FIELDS.axis]: axis, ...(parent ? { [VOCAB_FIELDS.parent]: [parent] } : {}), ...(same ? { [VOCAB_FIELDS.same]: same } : {}) } });
const table = [word("a", "apple", "영역"), word("b", "ios", "영역", "a"), word("c", "성능", "관심", undefined, "느림"), word("d", "렌더링", "관심", "c")];

/** 가짜 원천: 문서마다 행과 칸, 부른 쓰기를 적는다 */
function fake(docs: Record<string, { rows: Row[]; fields: string[] }>) {
  const added: { doc: string; title: string; values: Record<string, unknown> }[] = [];
  const fieldsAdded: string[][] = [];
  const store = {
    rows: async (d: string) => (docs[d] ? { ok: true, rows: docs[d]!.rows } : { ok: false, error: "없음" }),
    fields: async (d: string) => ({ ok: true, fields: docs[d]!.fields.map((name) => ({ name, type: "text" })) }),
    addFields: async (_d: string, f: { name: string }[]) => { fieldsAdded.push(f.map((x) => x.name)); return { ok: true }; },
    add: async (doc: string, r: { title: string; values: Record<string, unknown> }) => { added.push({ doc, ...r }); return { ok: true, id: `new${added.length}` }; },
  } as unknown as SourceStore;
  return { store, added, fieldsAdded };
}

describe("learn add", () => {
  const at = { memory: "M", vocab: "V" };
  const x = { what: "반복 애니메이션은 렌더 서버로", opens: "끊길 때", tags: "IOS, 느림", basis: "PR 1" };
  it("태그를 표의 이름으로 바로잡아 적고, 없는 칸(열 때)만 더한다", async () => {
    const f = fake({ M: { rows: [], fields: [MEMORY_FIELDS.when] }, V: { rows: table, fields: [] } });
    const r = await learnAdd(f.store, at, "org", x, "2026-12-20");
    expect(r).toEqual({ ok: true, id: "new1", tags: ["ios", "성능"] });
    expect(f.fieldsAdded).toEqual([[MEMORY_FIELDS.opens]]);
    expect(f.added[0]!.values).toMatchObject({ [MEMORY_FIELDS.when]: "ios, 성능", [MEMORY_FIELDS.opens]: "끊길 때", [MEMORY_FIELDS.basis]: "PR 1", [MEMORY_FIELDS.checkedOn]: "2026-12-20" });
  });
  it("칸이 다 있으면 칸을 더하지 않는다(덧붙이기만 하는 키)", async () => {
    const f = fake({ M: { rows: [], fields: [MEMORY_FIELDS.when, MEMORY_FIELDS.opens] }, V: { rows: table, fields: [] } });
    expect((await learnAdd(f.store, at, "org", x, "2026-12-20")).ok).toBe(true);
    expect(f.fieldsAdded).toEqual([]);
  });
  it("표에 없는 태그·빠진 열 때는 적지 않고 실패한다", async () => {
    const f = fake({ M: { rows: [], fields: [] }, V: { rows: table, fields: [] } });
    const bad = await learnAdd(f.store, at, "org", { ...x, tags: "렌더" }, "2026-12-20");
    expect(bad).toMatchObject({ ok: false, error: expect.stringContaining("\"렌더\"(가까운 낱말: 렌더링)"), slip: "unknown-tag" });
    const noOpen = await learnAdd(f.store, at, "org", { ...x, opens: "" }, "2026-12-20");
    expect(noOpen).toMatchObject({ ok: false, error: expect.stringContaining("--open"), slip: "missing" });
    expect(f.added).toEqual([]);
  });
});

describe("learn find", () => {
  it("위 낱말로 찾으면 아래 낱말을 단 배움도 나온다", () => {
    const rows = [{ id: "m1", title: "렌더 서버", values: { [MEMORY_FIELDS.when]: "렌더링", [MEMORY_FIELDS.state]: "쓰는 중", [MEMORY_FIELDS.date]: "2026-12-19" } }, { id: "m2", title: "git 일", values: { [MEMORY_FIELDS.when]: "apple", [MEMORY_FIELDS.state]: "쓰는 중", [MEMORY_FIELDS.date]: "2026-12-19" } }];
    const r = learnFind(rows, vocabOf(table).vocab, "느림", "show");
    expect(r.ok && r.count).toBe(1);
    expect(r.ok && r.text).toContain("렌더 서버");
  });
});

describe("learn missed", () => {
  it("앞자리가 하나에 맞으면 본문 끝에 놓침 한 줄을 덧붙이고, 모르는 까닭은 받지 않는다", async () => {
    const appended: string[] = [];
    const p = { rows: [{ id: "abc1", title: "t", values: {} }, { id: "abd2", title: "u", values: {} }], append: async (row: string, text: string) => { appended.push(`${row}|${text}`); return { ok: true as const }; } };
    expect(await learnMissed(p, "abc", "태그 안맞음", "ios로 찾음", "2026-12-20")).toEqual({ ok: true, id: "abc1", line: "- 놓침 2026-12-20 태그 안 맞음: ios로 찾음" });
    expect(appended).toEqual(["abc1|- 놓침 2026-12-20 태그 안 맞음: ios로 찾음"]);
    expect((await learnMissed(p, "ab", "적지 않음", undefined, "2026-12-20")).ok).toBe(false);
    expect((await learnMissed(p, "abc", "몰라서", undefined, "2026-12-20")).ok).toBe(false);
  });
});

describe("learn drop", () => {
  const live = (id: string) => ({ id, title: id, values: { [MEMORY_FIELDS.state]: "쓰는 중" } });
  it("행을 지우지 않고 대체됨으로 두고 까닭 한 줄(고친 배움)을 덧붙이며, 이미 걷은 행·모르는 앞자리·까닭 없음은 받지 않는다", async () => {
    const calls: string[] = [];
    const p = { rows: [live("abc1"), live("abd2"), { id: "old3", title: "old", values: { [MEMORY_FIELDS.state]: "대체됨" } }], set: async (r: string, v: Record<string, unknown>) => { calls.push(`set ${r} ${JSON.stringify(v)}`); return { ok: true as const }; }, append: async (r: string, t: string) => { calls.push(`append ${r} ${t}`); return { ok: true as const }; } };
    expect(await learnDrop(p, "abc", { why: "리뷰로 틀림", by: "abd", owner: "neuron" }, "2026-12-24")).toEqual({ ok: true, id: "abc1", line: "- 걷음 2026-12-24 리뷰로 틀림 (고친 배움 abd2)" });
    expect(calls).toEqual(['set abc1 {"상태":"대체됨"}', "append abc1 - 걷음 2026-12-24 리뷰로 틀림 (고친 배움 abd2)"]);
    for (const [pre, x] of [["ab", { why: "w" }], ["old", { why: "w" }], ["abc", {}], ["abc", { why: "w", by: "old" }], ["abc", { why: "w", by: "abc" }]] as const) expect((await learnDrop(p, pre, { ...x, owner: "neuron" }, "2026-12-24")).ok).toBe(false);
    expect(calls.length).toBe(2);
  });
  it("쓰기 키가 없어 상태를 못 고치면 덧붙이지 않고 선반 주인을 알린다", async () => {
    const appended: string[] = [];
    const r = await learnDrop({ rows: [live("abc1")], set: async () => ({ ok: false as const, error: "forbidden" }), append: async (_r: string, t: string) => { appended.push(t); return { ok: true as const }; } }, "abc", { why: "w", owner: "neuron" }, "2026-12-24");
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("선반 주인 neuron");
    expect(appended).toEqual([]);
  });
});

describe("learn word add", () => {
  it("위 낱말은 id로 잇고, 위의 위·다른 축·겹친 같은 말은 받지 않으며, 표가 없으면 먼저 만든다", async () => {
    const f = fake({ V: { rows: table, fields: [] }, N: { rows: [], fields: [] } });
    const none = async () => ({ ok: false as const, error: "부르면 안 됨" });
    expect(await wordAdd(f.store, { vocab: "V" }, none, { name: "mac", axis: "영역", parent: "apple" })).toEqual({ ok: true, id: "new1", made: false });
    expect(f.added[0]!.values[VOCAB_FIELDS.parent]).toEqual(["a"]);
    expect((await wordAdd(f.store, { vocab: "V" }, none, { name: "아이폰", axis: "영역", parent: "ios" })).ok).toBe(false);
    expect((await wordAdd(f.store, { vocab: "V" }, none, { name: "x", axis: "관심", parent: "apple" })).ok).toBe(false);
    expect((await wordAdd(f.store, { vocab: "V" }, none, { name: "속도", axis: "관심", same: "느림" })).ok).toBe(false);
    expect(await wordAdd(f.store, {}, async () => ({ ok: true as const, ref: "N" }), { name: "apple", axis: "영역" })).toEqual({ ok: true, id: "new2", made: true });
  });
});
