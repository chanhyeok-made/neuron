/** 항목 ↔ 저장 문서: 들인 항목을 저장 문서로 지어 되돌리면 같은 항목·관계 줄이다(서버가 엔진을 항목 위에서 돌릴 바탕, 설계 95cb1896 11-2) @intent principle:data.no-loss@2 principle:data.fixed-ids@1 */
import { describe, expect, it } from "vitest";
import type { DocField } from "../../contracts/source";
import { storeAnswer } from "../../source/adapters/store-wire";
import { type DbDoc, docHead, docOfNeuron, intentItemsOf, type ItemOut, type LinkOut, rowsToNeuron } from "../domain/neuron-rows";
import { type ItemsPort, type ItemsView, itemOfStoreDoc, neuronDocStore, storeDocOfItem } from "./neuron-store";

const field = (name: string, type: DocField["type"] = "text"): DocField => ({ name, type, required: false, unique: false, noDecrease: false });
const viewOf = (items: readonly ItemOut[], links: readonly LinkOut[]): ItemsView => ({
  byId: (id) => items.find((i) => i.id === id),
  byStoreId: (id) => items.find((i) => ((i.body as { row?: { id?: string } }).row?.id ?? i.id) === id),
  linksFrom: (id) => links.filter((l) => l.from === id),
  rowsOf: (doc) => items.filter((i) => (i.body as { doc?: string }).doc === doc),
});
const flat = (m: Map<string, { name: string; to: string; rev: null }[]>) => [...m].flatMap(([from, ls]) => ls.map((l): LinkOut => ({ from, ...l })));

describe("항목 → 저장 문서 → 항목", () => {
  it("의도: 저장 문서 id는 원천 행 id, 관계는 가리킨 원천 행 id 목록이고, 되돌리면 같은 의도 id·몸·관계 줄이다", () => {
    const intents: DbDoc = {
      id: "d6", title: "원칙", revision: 2, body: "머리말", parent: null, fields: [field("id"), field("종류", "select"), field("판", "number"), field("한 줄"), field("기대는 규칙", "relation")],
      rows: [
        { id: "u2", title: "둘째", body: "글", revision: 5, values: { id: "rule:b.two", 종류: "규칙", 판: 2, "기대는 규칙": [{ id: "u1", title: "첫째", values: { id: "rule:b.one" } }] } },
        { id: "u1", title: "첫째", body: "", revision: 1, values: { id: "rule:b.one", 종류: "규칙", 판: 1, "한 줄": "하나" } },
      ],
    };
    const head = docHead(intents, "intent");
    const { items, links } = intentItemsOf(intents, new Map());
    const view = viewOf([head, ...items], flat(links));
    const two = storeDocOfItem(items[0]!, view)!;
    expect(two).toEqual({ id: "u2", parent: "d6", title: "둘째", body: "글", revision: 5, created: "", order: "000000000000", values: { id: "rule:b.two", 종류: "규칙", 판: 2, "기대는 규칙": ["u1"] } });
    const back = itemOfStoreDoc(two, head, items[0], view);
    expect(back.item).toEqual(items[0]);
    expect(back.links).toEqual([{ name: "기대는 규칙", to: "rule:b.one" }]);
  });
  it("행 종류: 관계 값은 id 목록, 제품의 기대는 것은 이름 글로 지어 되돌리면 같은 관계 줄이다", () => {
    const products: DbDoc = {
      id: "p0", title: "제품", revision: 1, body: "", fields: [field("이름"), field("기대는 제품")],
      rows: [
        { id: "pa", title: "dna", body: "", revision: 1, values: { 이름: "dna", "기대는 제품": "b-cal" } },
        { id: "pb", title: "b-cal", body: "", revision: 2, values: { 이름: "b-cal" } },
      ],
    };
    const head = docHead(products, "product");
    const { items, links } = rowsToNeuron(products, "product");
    const view = viewOf([head, ...items], flat(links));
    const a = storeDocOfItem(items[0]!, view)!;
    expect(a.values).toEqual({ 이름: "dna", "기대는 제품": "b-cal" });
    const back = itemOfStoreDoc(a, head, items[0], view);
    expect(back.item).toEqual(items[0]);
    expect(back.links).toEqual([{ name: "기대는 제품", to: "pb" }]);
  });
  it("문서 머리: 판·글·칸·위 문서·행 값·차례가 그대로 돌아오고, 이 길이 모르는 몸 칸은 둔다", () => {
    const head: ItemOut = { ...docHead({ id: "h1", title: "규칙", revision: 3, body: "글", parent: "h0", row: { 종류: "규칙" }, fields: [field("id")] }, "intent", 4) };
    head.body = { ...head.body, mark: "x" };
    const view = viewOf([head], []);
    const d = storeDocOfItem(head, view)!;
    expect(d).toMatchObject({ id: "h1", parent: "h0", title: "규칙", body: "글", revision: 3, order: "000000000004", values: { 종류: "규칙" }, fields: [{ name: "id", type: "text" }] });
    expect(itemOfStoreDoc(d, undefined, head, view).item).toEqual(head);
    // 행 값을 모두 비우면 옛 값이 남지 않는다
    expect(itemOfStoreDoc({ ...d, values: {} }, undefined, head, view).item.body).not.toHaveProperty("row");
  });
  it("메모리: 책이 범위, 새 행은 위 책의 행 종류로 메모리 항목이 되고 만든 때는 만든 때 칸에도 든다", () => {
    const book: ItemOut = { id: "m0", kind: "memory-book", line: "메모리", body: { intro: "소개", revision: 1, fields: [field("상태", "select"), { ...field("만든 때", "created_time") }], rowKind: "memory" }, scope: "m0" };
    const view = viewOf([book], []);
    const made = itemOfStoreDoc({ id: "x".repeat(16), parent: "m0", title: "사실", body: "", revision: 1, created: "2026-12-17T00:00:00Z", order: "000000000003", values: { 상태: "쓰는 중" } }, book, undefined, view);
    expect(made.item).toEqual({ id: "x".repeat(16), kind: "memory", line: "사실", scope: "m0", body: { expires: null, values: { 상태: "쓰는 중", "만든 때": "2026-12-17T00:00:00Z" }, order: 3, body: "", revision: 1, created: "2026-12-17T00:00:00Z" } });
    expect(storeDocOfItem(made.item, view)).toMatchObject({ parent: "m0", order: "000000000003", created: "2026-12-17T00:00:00Z" });
  });
  it("모르는 것은 짐작하지 않는다: 의도 관계가 neuron에 없는 행을 가리키거나 의도 id를 바꾸면 멈춘다", () => {
    const head: ItemOut = { id: "d6", kind: "doc", line: "원칙", body: { revision: 1, body: "", fields: [field("id"), field("기대는 규칙", "relation")], rowKind: "intent" } };
    const view = viewOf([head], []);
    const doc = { id: "u9".padEnd(16, "0"), parent: "d6", title: "x", body: "", revision: 1, created: "", order: "", values: { id: "rule:b.x", 종류: "규칙", 판: 1, "기대는 규칙": ["nope"] } };
    expect(() => itemOfStoreDoc(doc, head, undefined, view)).toThrow("의도를 neuron에서 몰라요");
    const was: ItemOut = { id: "rule:b.y", kind: "rule", line: "x", body: { version: 1, text: "", row: { doc: "d6", id: doc.id, revision: 1, order: 0, values: {} } } };
    expect(() => itemOfStoreDoc({ ...doc, values: { id: "rule:b.x", 종류: "규칙", 판: 1 } }, head, was, view)).toThrow("의도 id는 고정");
    // 새 의도 id는 종류로 시작한다. 있던 옛 앞머리(spec) 의도는 그대로 고친다
    const old = { ...doc, values: { id: "spec:b.z", 종류: "규칙", 판: 2 } };
    expect(() => itemOfStoreDoc(old, head, undefined, view)).toThrow("종류 rule로 시작해야");
    expect(itemOfStoreDoc(old, head, { ...was, id: "spec:b.z" }, view).item).toMatchObject({ id: "spec:b.z", kind: "rule", body: { version: 2 } });
  });
});

describe("엔진(storeAnswer)을 항목 위에서", () => {
  const memPort = (items: ItemOut[], links: LinkOut[]): ItemsPort & { items: ItemOut[]; lines: LinkOut[] } => {
    const sid = (i: ItemOut) => ((i.body as { row?: { id?: string } }).row?.id ?? i.id);
    const parentOf = (i: ItemOut) => { const b = i.body as { parent?: string | null; doc?: string; row?: { doc?: string } }; return i.kind === "memory" ? i.scope : b.row?.doc ?? b.doc ?? b.parent; };
    const p = {
      items, lines: links,
      item: async (id: string) => p.items.find((i) => i.id === id),
      byStoreId: async (id: string) => p.items.find((i) => sid(i) === id),
      itemsOf: async (ids: readonly string[]) => p.items.filter((i) => ids.includes(i.id)),
      byStoreIds: async (ids: readonly string[]) => p.items.filter((i) => ids.includes(sid(i))),
      under: async (parent: string) => p.items.filter((i) => parentOf(i) === parent),
      docs: async () => p.items,
      links: async (from: readonly string[]) => p.lines.filter((l) => from.includes(l.from)),
      put: async (item: ItemOut, ls: readonly { name: string; to: string }[] | null) => {
        p.items = [...p.items.filter((i) => i.id !== item.id), item];
        if (ls) p.lines = [...p.lines.filter((l) => l.from !== item.id), ...ls.map((l) => ({ from: item.id, ...l, rev: null }))];
      },
      writable: async () => true,
      tx: <T,>(work: () => Promise<T>) => work(),
    };
    return p;
  };
  const intents: DbDoc = {
    id: "d6aaaaaaaaaaaaaa", title: "원칙", revision: 2, body: "머리말", parent: null, fields: [field("id"), { ...field("종류", "select"), options: ["규칙"] }, field("판", "number"), field("한 줄"), field("기대는 규칙", "relation")],
    rows: [
      { id: "u2aaaaaaaaaaaaaa", title: "둘째", body: "글", revision: 5, values: { id: "rule:b.two", 종류: "규칙", 판: 2, "기대는 규칙": [{ id: "u1aaaaaaaaaaaaaa", title: "첫째", values: { id: "rule:b.one", 종류: "규칙", 판: 1, "한 줄": "하나" } }] } },
      { id: "u1aaaaaaaaaaaaaa", title: "첫째", body: "", revision: 1, values: { id: "rule:b.one", 종류: "규칙", 판: 1, "한 줄": "하나" } },
    ],
  };
  const seed = () => { const { items, links } = intentItemsOf(intents, new Map()); return memPort([docHead(intents, "intent"), ...items], flat(links)); };

  it("읽기: 엔진이 항목 위에서 읽은 데이터베이스는 neuron 되읽기(docOfNeuron)와 같은 행·관계 값이다", async () => {
    const p = seed();
    const ans = await storeAnswer(neuronDocStore(p, "org"), { op: "read", ref: intents.id, rows: true });
    expect(ans.error).toBeUndefined();
    const read = ans.json as { rows: unknown[] };
    expect(read.rows).toEqual(docOfNeuron(intents.id, p.items, p.lines)!.rows);
  });
  it("읽기: 관계가 같은 데이터베이스의 행을 가리키면 그 행을 저장에서 다시 읽지 않는다(요청 하나에 저장 읽기 수가 행 수에 따라 늘지 않는다)", async () => {
    const p = seed();
    let byStoreId = 0, under = 0;
    const counted: ItemsPort = { ...p, byStoreId: (id) => { byStoreId++; return p.byStoreId(id); }, under: (id) => { under++; return p.under(id); } };
    const ans = await storeAnswer(neuronDocStore(counted, "org"), { op: "read", ref: intents.id, rows: true });
    expect(ans.error).toBeUndefined();
    // 데이터베이스 읽기(load) 한 번과 행 목록(kids) 한 번(행들의 위 머리는 모아 읽기로 간다): 둘째의 "기대는 규칙"이 가리킨 첫째와 그 위 데이터베이스는 이미 읽은 것이다
    expect([byStoreId, under]).toEqual([1, 1]);
  });
  it("읽기: 관계가 다른 데이터베이스의 행들을 가리켜도 저장 읽기 수가 관계 수에 따라 늘지 않는다(모아서 한 번에 읽는다)", async () => {
    const targets = [1, 2, 3, 4, 5].map((n) => ({ id: `v${n}aaaaaaaaaaaaaa`, title: `남${n}`, body: "", revision: 1, values: { id: `rule:o.r${n}`, 종류: "규칙", 판: 1, "한 줄": `남 ${n}` } }));
    const other: DbDoc = {
      id: "d7aaaaaaaaaaaaaa", title: "다른 원칙", revision: 1, body: "", parent: null, fields: [field("id"), { ...field("종류", "select"), options: ["규칙"] }, field("판", "number"), field("한 줄")], rows: targets,
    };
    const pointing: DbDoc = {
      ...intents,
      rows: [1, 2, 3, 4].map((n) => ({ id: `w${n}aaaaaaaaaaaaaa`, title: `여기${n}`, body: "", revision: 1, values: { id: `rule:b.w${n}`, 종류: "규칙", 판: 1, "기대는 규칙": targets.slice(n - 1, n + 1).map((r) => ({ id: r.id, title: r.title, values: r.values })) } })),
    };
    const a = intentItemsOf(other, new Map()), b = intentItemsOf(pointing, new Map());
    const p = memPort([docHead(other, "intent"), ...a.items, docHead(pointing, "intent"), ...b.items], flat(new Map([...a.links, ...b.links])));
    const calls = { one: 0, many: 0 };
    const counted: ItemsPort = { ...p, item: (id) => { calls.one++; return p.item(id); }, byStoreId: (id) => { calls.one++; return p.byStoreId(id); }, itemsOf: (ids) => { calls.many++; return p.itemsOf(ids); }, byStoreIds: (ids) => { calls.many++; return p.byStoreIds(ids); } };
    const ans = await storeAnswer(neuronDocStore(counted, "org"), { op: "read", ref: pointing.id, rows: true });
    expect(ans.error).toBeUndefined();
    const rows = (ans.json as { rows: { values: Record<string, { id: string; title: string }[]> }[] }).rows;
    expect(rows.map((r) => (r.values["기대는 규칙"] ?? []).map((x) => x.title))).toEqual([["남1", "남2"], ["남2", "남3"], ["남3", "남4"], ["남4", "남5"]]);
    expect(rows).toEqual(docOfNeuron(pointing.id, p.items, p.lines)!.rows);
    // 하나씩 읽기는 데이터베이스 하나(byStoreId)뿐, 모아 읽기는 관계 수와 상관없이 다섯 번: 행들의 관계 줄이 가리킨 항목·행들의 위 머리(kids), 가리킨 행들과 그 위 머리(preload), 그 위 데이터베이스 문서(preload)
    expect(calls).toEqual({ one: 1, many: 5 });
  });
  it("읽기: 만든 때를 칸 값에만 둔 메모리 행(들인 행·remember)은 엔진이 읽어도 생성시각 칸이 그 값이다(빈 글로 덮지 않는다)", async () => {
    const book: ItemOut = { id: "m0aaaaaaaaaaaaaa", kind: "memory-book", line: "메모리", body: { intro: "", revision: 1, fields: [field("상태"), field("생성시각", "created_time")], rowKind: "memory" }, scope: "m0aaaaaaaaaaaaaa" };
    const fact: ItemOut = { id: "m1aaaaaaaaaaaaaa", kind: "memory", line: "들인 사실", scope: book.id, body: { values: { 상태: "쓰는 중", 생성시각: "2026-11-13T06:42:56.903Z" }, order: 1, revision: 1, expires: null } };
    const ans = await storeAnswer(neuronDocStore(memPort([book, fact], []), "org"), { op: "read", ref: fact.id, rows: false });
    expect(ans.error).toBeUndefined();
    expect((ans.json as { row: Record<string, unknown> }).row.생성시각).toBe("2026-11-13T06:42:56.903Z");
  });
  it("쓰기: 새 의도 행은 의도 id 항목이 되고 차례는 맨 뒤, 관계는 가리킨 의도 id 줄, 글 고치기는 읽은 판이 다르면 막는다", async () => {
    const p = seed();
    const store = neuronDocStore(p, "org");
    const added = await storeAnswer(store, { op: "add", ref: intents.id, row: { title: "셋째", body: "새 글", values: { id: "rule:b.three", 종류: "규칙", 판: 1, "기대는 규칙": ["u2aaaaaaaaaaaaaa"] } } });
    expect(added.error).toBeUndefined();
    const id = (added.json as { id: string }).id;
    const three = p.items.find((i) => i.id === "rule:b.three")!;
    expect(three.body).toMatchObject({ version: 1, text: "새 글", row: { id, doc: intents.id, order: 2, revision: 1 } });
    expect(p.lines.filter((l) => l.from === "rule:b.three")).toEqual([{ from: "rule:b.three", name: "기대는 규칙", to: "rule:b.two", rev: null }]);
    expect((await storeAnswer(store, { op: "setText", row: id, body: "고친 글", revision: 9 })).error).toContain("다시 읽고");
    expect((await storeAnswer(store, { op: "append", row: id, text: "덧" })).error).toBeUndefined();
    expect(p.items.find((i) => i.id === "rule:b.three")!.body).toMatchObject({ text: "새 글\n\n덧", row: { revision: 2 } });
    expect(docOfNeuron(intents.id, p.items, p.lines)!.rows!.map((r) => r.title)).toEqual(["둘째", "첫째", "셋째"]);
  });
  it("새 데이터베이스: 칸을 처음 더할 때 받은 행 종류로 서서 집(doc) 아래 부분은 칸 있는 문서 머리, 의도 부분의 행은 의도 항목이 된다(없으면 일반 행)", async () => {
    const p = memPort([], []);
    const store = neuronDocStore(p, "org");
    const id = async (a: Promise<{ json?: unknown; error?: string }>) => { const r = await a; expect(r.error).toBeUndefined(); return (r.json as { id: string }).id; };
    const home = await id(storeAnswer(store, { op: "addDoc", parent: null, title: ".dna", body: "" }));
    expect((await storeAnswer(store, { op: "addFields", ref: home, fields: [{ name: "부분", type: "text" }], rows: "doc" })).error).toBeUndefined();
    const rules = await id(storeAnswer(store, { op: "addDoc", parent: home, title: "규칙", body: "" }));
    expect(p.items.find((i) => i.id === rules)!.kind).toBe("doc");
    expect((await storeAnswer(store, { op: "addFields", ref: rules, fields: [{ name: "id", type: "text" }, { name: "종류", type: "select", options: ["규칙"] }, { name: "판", type: "number" }], rows: "intent" })).error).toBeUndefined();
    // 한 번 선 행 종류는 뒤 칸 더하기가 바꾸지 않는다
    expect((await storeAnswer(store, { op: "addFields", ref: rules, fields: [{ name: "한 줄", type: "text" }], rows: "row" })).error).toBeUndefined();
    await id(storeAnswer(store, { op: "add", ref: rules, row: { title: "하나", body: "", values: { id: "rule:c.one", 종류: "규칙", 판: 1 } } }));
    expect(p.items.find((i) => i.id === "rule:c.one")?.kind).toBe("rule");
    const log = await id(storeAnswer(store, { op: "addDoc", parent: home, title: "작업 기록", body: "" }));
    expect((await storeAnswer(store, { op: "addFields", ref: log, fields: [{ name: "상태", type: "text" }] })).error).toBeUndefined();
    expect((p.items.find((i) => i.id === log)!.body as { rowKind?: string }).rowKind).toBe("row");
  });
  it("새 데이터베이스: 모르는 행 종류는 짐작하지 않고 실패한다", async () => {
    const p = memPort([], []);
    const store = neuronDocStore(p, "org");
    const home = ((await storeAnswer(store, { op: "addDoc", parent: null, title: ".dna", body: "" })).json as { id: string }).id;
    expect((await storeAnswer(store, { op: "addFields", ref: home, fields: [{ name: "부분", type: "text" }], rows: "rule" })).error).toContain("행 종류 rule");
  });
});
