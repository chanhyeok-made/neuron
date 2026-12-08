/** 원천 문서 → neuron 항목·관계 줄 → 원천 문서: 되읽은 문서가 원천이 준 모양과 같다(걸음 2 새 그리기의 입력) @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { DocField } from "../../contracts/source";
import { neuronSource } from "../adapters/neuron-source";
import { docHead, docOfNeuron, type LinkOut, rowsToNeuron, type RowsDoc, type DbDoc } from "./neuron-rows";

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
  it("머리 항목이 없는 문서는 모른다", () => {
    expect(docOfNeuron("d9", asNeuron(projects).items, [])).toBeUndefined();
  });
});

describe("neuronSource", () => {
  const served = asNeuron(projects);
  const get = (fail = false) => async (path: string) => {
    if (fail) throw new Error("닿지 못함");
    return path === "/v1/items" ? { items: served.items } : { links: served.links };
  };
  it("읽기는 되읽은 문서, 모르는 문서는 까닭 없는 실패(빈 문서로 두지 않음), 닿지 못하면 network", async () => {
    const s = neuronSource(get());
    expect(await s.read("d4")).toMatchObject({ ok: true, revision: 7, rows: projects.rows });
    expect(await s.read("d9")).toEqual({ ok: false, error: "neuron에 d9 문서가 없어요(들이지 않은 문서)" });
    expect(await neuronSource(get(true)).read("d4")).toEqual({ ok: false, error: "닿지 못함", cause: "network" });
  });
  it("쓰기는 분명히 실패한다(나란히 도는 동안 정본은 지금 원천)", async () => {
    expect((await neuronSource(get()).add("d4", { title: "x" })).ok).toBe(false);
  });
});
