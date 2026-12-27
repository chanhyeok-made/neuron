import { describe, expect, it } from "vitest";
import type { ItemOut } from "../domain/neuron-rows";
import { lostParts, relinkAsks, relinkParts, relinkPlan, type PartLabels } from "./relink";

const labels = { rules: "규칙", spec: "스펙", memory: "메모리" } as unknown as PartLabels;
const head = (id: string, line: string, body: object, kind = "doc", scope?: string) => ({ id, kind, line, body: { revision: 1, parent: null, ...body }, ...(scope ? { scope } : {}) }) as unknown as ItemOut;
const HOME = head("home", ".dna", { rowKind: "doc" });
const RULES = head("r1", "규칙 · demo", { rowKind: "intent", body: "글", children: ["a"] });
const BOOK = head("m1", "메모리 · demo", { rowKind: "memory", row: { 이름: "memory", 종류: "메모리" }, order: 4 }, "memory-book", "m1");
const fake = (heads: ItemOut[]) => {
  const at = new Map(heads.map((h) => [h.id, h]));
  let puts = 0;
  return { at, puts: () => puts, items: async () => [...at.values()], putItem: async (i: ItemOut) => { puts++; at.set(i.id, i); } };
};

describe("끊긴 부분 되잇기", () => {
  it("위 문서와 빠진 행 값·차례만 더하고 나머지 몸과 범위는 그대로 두며, 다시 부르면 쓰지 않는다", async () => {
    const s = fake([HOME, RULES, BOOK]);
    const asks = [{ part: "rules" as const, ref: "r1" }, { part: "memory" as const, ref: "m1" }];
    expect(await relinkParts(s, "home", asks, labels)).toEqual({ ok: true, linked: ["규칙 · demo(r1)", "메모리 · demo(m1)"] });
    expect(s.at.get("r1")).toEqual({ id: "r1", kind: "doc", line: "규칙 · demo", body: { revision: 1, parent: "home", rowKind: "intent", body: "글", children: ["a"], row: { 이름: "rules", 종류: "규칙" }, order: 0 } });
    expect(s.at.get("m1")).toEqual({ id: "m1", kind: "memory-book", line: "메모리 · demo", scope: "m1", body: { revision: 1, parent: "home", rowKind: "memory", row: { 이름: "memory", 종류: "메모리" }, order: 4 } });
    expect(await relinkParts(s, "home", asks, labels)).toEqual({ ok: true, linked: [] });
    expect(s.puts()).toBe(2);
  });

  it("하나라도 맞지 않으면 아무것도 쓰지 않고 까닭을 모두 준다", async () => {
    const s = fake([HOME, RULES, BOOK, head("s0", "스펙 · demo", { parent: "home", row: { 이름: "spec", 종류: "스펙" } }), head("s1", "스펙 · demo", {}), head("x1", "규칙 · other", { parent: "else" })]);
    expect(await relinkParts(s, "home", [{ part: "memory", ref: "m1" }, { part: "spec", ref: "s1" }, { part: "rules", ref: "x1" }], labels)).toEqual({ ok: false, errors: ["스펙 부분이 이미 있어요(s0)", "x1는 다른 문서(else) 아래에 있어요"] });
    expect(s.puts()).toBe(0);
    expect(relinkPlan([HOME, BOOK], "home", [{ part: "rules", ref: "m1" }], labels)).toEqual({ errors: ["m1는 메모리 부분이라 규칙로 잇지 않아요"] });
    expect(relinkPlan([RULES], "r1", [], labels)).toEqual({ errors: ["r1는 프로젝트 DB(.dna) 머리가 아니에요"] });
  });

  it("후보는 이 프로젝트 제목 그대로인 끊긴 머리만이고, 그 부분이 이미 있으면 옛 사본이라 뺀다", () => {
    const spec = head("s0", "스펙 · demo", { parent: "home", row: { 이름: "spec", 종류: "스펙" } });
    expect(lostParts([HOME, RULES, BOOK, spec, head("s1", "스펙 · demo", {}), head("r9", "규칙 · demo2", {})], "home", "demo", labels)).toEqual([{ part: "rules", ref: "r1" }, { part: "memory", ref: "m1" }]);
  });

  it("<부분>=<id> 줄만 받는다", () => {
    expect(relinkAsks(["rules=r1", "memory=m1"], labels)).toEqual([{ part: "rules", ref: "r1" }, { part: "memory", ref: "m1" }]);
    expect(relinkAsks(["r1"], labels)).toEqual({ error: "<부분>=<문서 id> 모양이 아니에요: r1" });
    expect(relinkAsks(["rules=a", "rules=b"], labels)).toEqual({ error: "부분이나 문서를 두 번 적었어요: rules=b" });
  });
});
