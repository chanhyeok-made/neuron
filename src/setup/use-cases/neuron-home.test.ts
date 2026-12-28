/**
 * neuron 집 세우기(`dna home new`) 시험: 같은 시나리오(__fixtures__/neuron-home-contract)를 메모리 원천으로 돌리고(제안함 모습은 파일 원천 종류), 멈출 때를 본다.
 * 원천 구현은 자기 구현 시험에서 같은 시나리오를 부른다
 * @intent rule:neuron.one-click@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { ORG } from "../../contracts/org";
import { memoryAdmin, memorySource } from "../adapters/memory-source";
import { neuronHomeParts } from "../domain/neuron-home";
import { newNeuronHome } from "./neuron-home";
import { neuronHomeContract, TOPICS, type Rig } from "./__fixtures__/neuron-home-contract";

function memory(): Rig {
  const admin = memoryAdmin({ can: true });
  let src: ReturnType<typeof memorySource> | undefined;
  return {
    admin,
    shapeAt: (space) => (src = memorySource(admin.homes.get(space)!.top.map((t) => t.id))),
    fieldsOf: (id) => src!.store.get(id)!.fields.map((f) => ({ name: f.name, unique: f.unique, noDecrease: f.noDecrease })),
    kind: "file",
  };
}

neuronHomeContract([["메모리", memory]]);

describe("dna 집 세우기: 멈출 때", () => {
  it("키가 이미 만든 공간이 있으면 그 공간에 세우고 새로 만들지 않는다", async () => {
    const admin = memoryAdmin({ made: { id: "sp-given", name: "회사" }, can: false });
    const r = await newNeuronHome(admin, (s) => memorySource(admin.homes.get(s)!.top.map((t) => t.id)), "회사", TOPICS);
    expect(r).toMatchObject({ ok: true, made: false, home: { space: "sp-given" } });
    expect([...admin.homes.keys()]).toEqual(["sp-given"]);
  });
  it("공간을 만들 수 없는 키, 빈 이름, 주제가 없으면 아무것도 만들지 않고 멈춘다", async () => {
    const admin = memoryAdmin({ can: false });
    expect(await newNeuronHome(admin, () => memorySource(), "회사", TOPICS)).toMatchObject({ ok: false, error: expect.stringContaining("공간을 만들 수 없어요") });
    expect(await newNeuronHome(memoryAdmin(), () => memorySource(), " ", TOPICS)).toMatchObject({ ok: false });
    expect(await newNeuronHome(memoryAdmin(), () => memorySource(), "회사", [])).toMatchObject({ ok: false });
    expect(admin.homes.size).toBe(0);
  });
  it("칸을 두지 못하면 짐작하지 않고 멈추며, 그때까지 만든 문서를 알린다", async () => {
    const admin = memoryAdmin();
    const r = await newNeuronHome(admin, () => ({ addFields: async () => ({ ok: false, error: "막힘" }) }), "회사", TOPICS);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/메타 규칙\(.+\)에 칸을 두지 못했어요: 막힘 \(공간 .+에 만든 것: 메타 규칙 /);
  });
  it("칸을 둘 때 부분마다 행 종류를 싣는다: 메타 규칙·전역 원칙은 의도, 제품 표는 제품(새 neuron 데이터베이스가 일반 행으로 서지 않게)", async () => {
    const admin = memoryAdmin();
    const rows: string[] = [];
    const r = await newNeuronHome(admin, () => ({ addFields: async (_ref, _f, kind) => { rows.push(String(kind)); return { ok: true, added: [] }; } }), "회사", TOPICS);
    expect(r.ok).toBe(true);
    const bySlot = neuronHomeParts("x", TOPICS).map((p, i) => `${p.slot} ${rows[i]}`);
    expect(bySlot).toEqual(expect.arrayContaining(["meta intent", "principles intent", "products product", "proposals row"]));
  });
  it("부분 목록은 조직 값 home의 문서 칸과 같다(주제마다 전역 원칙 하나)", () => {
    const slots = neuronHomeParts("x", TOPICS).map((p) => p.slot);
    const docSlots = Object.keys(ORG.home).filter((k) => !["space", "calendar"].includes(k));
    expect([...new Set(slots)].sort()).toEqual(docSlots.sort());
    expect(slots.filter((s) => s === "principles")).toHaveLength(TOPICS.length);
  });
});
