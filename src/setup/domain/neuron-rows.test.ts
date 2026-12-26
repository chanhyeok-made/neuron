/** 원천 문서 → neuron 항목·관계 줄 → 원천 문서: 되읽은 문서가 원천이 준 모양과 같다(걸음 2 새 그리기의 입력) @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { DocField } from "../../contracts/source";
import { neuronSource } from "../adapters/neuron-source";
import { type DbDoc, DOC_ITEM_KINDS, docHead, docOfNeuron, intentItemsOf, type ItemOut, type LinkOut, memoryHead, rowsToNeuron, type RowsDoc } from "./neuron-rows";

const field = (name: string, type: DocField["type"] = "text"): DocField => ({ name, type, required: false, unique: false, noDecrease: false });
const projects: DbDoc = {
  id: "d4", title: "프로젝트", revision: 7, body: "목록 머리말", fields: [field(".dna"), field("읽는 프로젝트", "relation")],
  rows: [
    { id: "a2", title: "b-app", body: "", revision: 3, values: { ".dna": "h2", "읽는 프로젝트": [{ id: "a1", title: "dna", values: { ".dna": "h1" } }] } },
    { id: "a1", title: "dna", body: "몸", revision: 1, values: { ".dna": "h1" } },
  ],
};
const asNeuron = (doc: RowsDoc) => {
  const { items, links } = rowsToNeuron(doc, "project");
  return { items: [docHead(doc, "project"), ...items], links: items.flatMap((i) => links.get(i.id)!.map((l): LinkOut => ({ from: i.id, ...l }))) };
};

describe("docOfNeuron", () => {
  it("데이터베이스: 판·글·칸·행 차례·관계 값(가리킨 행의 제목·값)까지 원천이 준 모양 그대로", () => {
    const { items, links } = asNeuron(projects);
    expect(docOfNeuron("d4", items, links)).toEqual({ revision: 7, body: "목록 머리말", title: "프로젝트", fields: projects.fields, rows: projects.rows });
  });
  it("가리킨 행이 neuron에 없으면 짐작해 채우지 않고 못 읽은 행으로 둔다", () => {
    const { items, links } = asNeuron(projects);
    const rows = docOfNeuron("d4", items.filter((i) => i.id !== "a1"), links)!.rows!;
    expect(rows[0]!.values["읽는 프로젝트"]).toEqual([{ id: "a1", title: "", values: {}, unread: { error: "neuron에 없는 항목이에요" } }]);
  });
  it("글 문서(칸·행 없음)는 머리 항목 하나로 판·글·제목 그대로 되읽는다", () => {
    const text: RowsDoc = { id: "d5", title: "작업 기록", revision: 4, body: "글" };
    expect(docOfNeuron("d5", [docHead(text, "row")], [])).toEqual({ revision: 4, body: "글", title: "작업 기록" });
  });
  it("걷은(state retired) 행은 지우지 않고 retired를 달아 되읽는다", () => {
    const { items, links } = asNeuron(projects);
    const gone = items.map((i) => (i.id === "a1" ? { ...i, body: { ...i.body, state: "retired" } } : i));
    expect(docOfNeuron("d4", gone, links)!.rows!.map((r) => [r.id, r.retired])).toEqual([["a2", undefined], ["a1", true]]);
  });
  it("머리 항목이 없는 문서는 모른다", () => {
    expect(docOfNeuron("d9", asNeuron(projects).items, [])).toBeUndefined();
  });
});

// 의도 데이터베이스: 의도 id가 항목 id, 원천 행 id·판·차례는 몸의 row. 관계 칸은 가리킨 의도 id로 줄을 두고 되읽을 때 원천 행 id·값으로
const intents: DbDoc = {
  id: "d6", title: "원칙", revision: 2, body: "머리말", parent: null, fields: [field("id"), field("종류", "select"), field("판", "number"), field("한 줄"), field("기대는 규칙", "relation")],
  rows: [
    { id: "u2", title: "둘째.", body: "글 둘\n줄", revision: 5, values: { id: "rule:b-app.two", 종류: "규칙", 판: 2, 생성시각: "2026-01-02", "기대는 규칙": [{ id: "u1", title: "첫째", values: { id: "rule:b-app.one", 종류: "규칙", 판: 1, "한 줄": "하나" } }, { id: "u0", title: "영째", values: { id: "rule:b-app.zero", 종류: "규칙", 판: 1 } }] } },
    { id: "u1", title: "첫째", body: "글 하나", revision: 1, values: { id: "rule:b-app.one", 종류: "규칙", 판: 1, "한 줄": "하나" } },
    { id: "u0", title: "영째", body: "", revision: 1, values: { id: "rule:b-app.zero", 종류: "규칙", 판: 1 } },
  ],
};
describe("neuron 고유 모양 되읽기", () => {
  const linksOf = (m: Map<string, { name: string; to: string; rev: null }[]>) => [...m].flatMap(([from, ls]) => ls.map((l): LinkOut => ({ from, ...l })));
  it("의도: 원천 행 id·차례·제목·글·값·관계 값(가리킨 차례까지) 원천이 준 모양 그대로, 사본에서 온 몸의 다른 칸은 둔다", () => {
    const old: ItemOut = { id: "rule:b-app.two", kind: "rule", line: "둘째", body: { version: 2, text: "글 둘 줄", source: { copy: "x", line: 3 } } };
    const { items, links } = intentItemsOf(intents, new Map([[old.id, old]]));
    expect(items[0]!.body).toMatchObject({ source: { copy: "x", line: 3 }, text: "글 둘\n줄", row: { id: "u2", order: 0, values: { 생성시각: "2026-01-02" } } });
    expect(docOfNeuron("d6", [docHead(intents, "intent"), ...items], linksOf(links))).toEqual({ revision: 2, body: "머리말", title: "원칙", parent: null, fields: intents.fields, rows: intents.rows });
  });
  it("의도 종류·판·가리킨 행의 의도 id를 모르면 짐작하지 않고 멈춘다", () => {
    const bad = (values: Record<string, unknown>) => () => intentItemsOf({ ...intents, rows: [{ id: "u9", title: "x", body: "", revision: 1, values: values as never }] }, new Map());
    expect(bad({ id: "rule:b-app.x", 종류: "모름", 판: 1 })).toThrow("종류를 몰라요");
    expect(bad({ id: "rule:b-app.x", 종류: "규칙" })).toThrow("판이 없어요");
    expect(bad({ id: "rule:b-app.x", 종류: "규칙", 판: 1, "기대는 규칙": [{ id: "u1", title: "첫째", values: {} }] })).toThrow("의도 id를 몰라요");
  });
  it("메모리: 책이 머리(글은 intro), 같은 범위의 메모리 항목이 행이고 묶는 관계는 원천 행 값으로", () => {
    const mem: DbDoc = { id: "m0", title: "메모리", revision: 9, body: "소개", parent: "h0", row: { 종류: "메모리" }, fields: [field("상태", "select"), field("묶는 것", "relation")],
      rows: [{ id: "m2", title: "묶음", body: "", revision: 2, values: { 상태: "쓰는 중", "묶는 것": [{ id: "m1", title: "사실", values: { 상태: "쓰는 중" } }] } }, { id: "m1", title: "사실", body: "", revision: 1, values: { 상태: "쓰는 중" } }] };
    const book: ItemOut = { id: "m0", kind: "memory-book", line: "", body: { intro: "소개" }, scope: "m0" };
    const item = (id: string, order: number, values: Record<string, unknown>, revision: number): ItemOut => ({ id, kind: "memory", line: mem.rows.find((r) => r.id === id)!.title, body: { values, order, expires: null, body: "", revision }, scope: "m0" });
    const items = [memoryHead(mem, book, 0), item("m2", 0, { 상태: "쓰는 중", "묶는 것": ["m1"] }, 2), item("m1", 1, { 상태: "쓰는 중" }, 1)];
    expect(docOfNeuron("m0", items, [])).toEqual({ revision: 9, body: "소개", title: "메모리", parent: "h0", row: { 종류: "메모리" }, fields: mem.fields, rows: mem.rows });
    expect(() => memoryHead({ ...mem, body: "다른 소개" }, book)).toThrow("소개 글이 원천 글과 달라요");
  });
  it(".dna: 아래 문서 머리(문서·메모리 책)가 행이고, 그 칸 값은 머리의 row, 차례는 머리의 order", () => {
    const home: DbDoc = { id: "h0", title: ".dna", revision: 1, body: "", parent: null, fields: [field("종류", "select")],
      rows: [{ id: "a9", title: "규칙", body: "규칙 글", revision: 4, values: { 종류: "규칙" } }, { id: "m0", title: "메모리", body: "소개", revision: 9, values: { 종류: "메모리" } }] };
    const rule = docHead({ id: "a9", title: "규칙", revision: 4, body: "규칙 글", parent: "h0", row: { 종류: "규칙" } }, "row", 0);
    const mem = memoryHead({ id: "m0", title: "메모리", revision: 9, body: "소개", parent: "h0", row: { 종류: "메모리" } }, undefined, 1);
    expect(docOfNeuron("h0", [mem, docHead(home, "doc"), rule], [])).toEqual({ revision: 1, body: "", title: ".dna", parent: null, fields: home.fields, rows: home.rows });
  });
});

describe("neuronSource", () => {
  const served = asNeuron(projects);
  const asked: string[] = [];
  const get = (fail = false) => async (path: string) => {
    asked.push(path);
    if (fail) throw new Error("닿지 못함");
    if (path.startsWith("/v1/docs?")) return { items: served.items, links: served.links };
    throw new Error(`모르는 길 ${path}`);
  };
  // 문서 길을 모르는 옛 서버
  const old = async (path: string) => {
    if (path.startsWith("/v1/docs?")) throw new Error(`neuron GET ${path} 404: {"error":"없는 길이에요"}`);
    if (path === "/v1/links") return { links: served.links };
    // 되읽기는 문서 종류만 묻는다(파일 항목까지 모두 받지 않는다)
    expect(path).toBe(`/v1/items?${DOC_ITEM_KINDS.map((k) => `kind=${k}`).join("&")}`);
    return { items: served.items };
  };
  it("읽기는 되읽은 문서, 모르는 문서는 까닭 없는 실패(빈 문서로 두지 않음), 닿지 못하면 network", async () => {
    const s = neuronSource(get());
    expect(await s.read("d4")).toMatchObject({ ok: true, revision: 7, rows: projects.rows });
    expect(await s.read("d9")).toEqual({ ok: false, error: "neuron에 d9 문서가 없어요(들이지 않은 문서)" });
    expect(await neuronSource(get(true)).read("d4")).toEqual({ ok: false, error: "닿지 못함", cause: "network" });
  });
  it("함께 온 읽기는 요청 하나로 묶고(머리만 볼 것은 head로), 같은 문서는 다시 묻지 않으며, 머리만 읽으면 행이 비어 온다", async () => {
    asked.length = 0;
    const s = neuronSource(get());
    const [a, h] = await Promise.all([s.read("d4"), s.read("d4", { rows: false }), s.read("d9"), s.read("d4")]);
    expect(asked).toEqual(["/v1/docs?ref=d4&ref=d9&head=d4"]);
    expect(a).toMatchObject({ ok: true, rows: projects.rows });
    expect(h).toMatchObject({ ok: true, revision: 7, fields: projects.fields, rows: [] });
    await s.read("d4");
    expect(asked).toHaveLength(1);
    await s.read("d4", { fresh: true });
    expect(asked[1]).toBe("/v1/docs?ref=d4");
  });
  it("닿지 못한 읽기는 두지 않아 다음 읽기가 다시 묻는다", async () => {
    let down = true;
    const s = neuronSource((path) => get(down)(path));
    expect((await s.read("d4")).ok).toBe(false);
    down = false;
    expect((await s.read("d4")).ok).toBe(true);
  });
  it("문서 길을 모르는 옛 서버(404)에서는 모두 받던 길로 읽는다", async () => {
    expect(await neuronSource(old).read("d4")).toMatchObject({ ok: true, revision: 7, rows: projects.rows });
  });
  it("쓰기는 분명히 실패한다(나란히 도는 동안 정본은 지금 원천)", async () => {
    expect((await neuronSource(get()).add("d4", { title: "x" })).ok).toBe(false);
  });
});
