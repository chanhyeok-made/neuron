/**
 * 2층 원천의 부분: 요구·만들기·대조(순수)
 * @intent principle:code.declared-implemented@1
 */
import { describe, expect, it } from "vitest";
import type { NeuronConfig } from "./config";
import { PARTS_LAYER } from "./parts";
import type { FoundPart } from "./source-schema";

const base = { project: { name: "demo" }, intent: { home: "home", folder: "x", docs: [{ topic: "rules", doc: "r1" }], agentRules: ["rules"], code: { roots: ["src"] } } } as unknown as NeuronConfig;
const run = (c: NeuronConfig, at = {}, found?: FoundPart[], loose: string[] = []) => PARTS_LAYER.compare(PARTS_LAYER.requires(c), PARTS_LAYER.build(c), { at, ...(found ? { found: { parts: found, loose } } : {}) });

describe("원천의 부분 층", () => {
  it("코드가 있는데 스펙이 없으면 오류(2026-11-09 스펙 없는 저장소가 '맞아요'로 넘어간 일)", () => {
    const f = run(base);
    expect(f.find((x) => x.key === "parts:spec")?.level).toBe("error");
  });

  it("스펙을 걸었는데 행이 없으면 오류, 행이 있으면 지적 없음", () => {
    const c = { ...base, intent: { ...base.intent, docs: [...base.intent!.docs, { topic: "spec", doc: "s1", layer: "spec" }] } } as unknown as NeuronConfig;
    expect(run(c, { s1: { fields: [], rows: 0 } }).some((x) => x.key === "parts:spec-rows:s1")).toBe(true);
    expect(run(c, { s1: { fields: [], rows: 3 } }).some((x) => x.key?.startsWith("parts:spec"))).toBe(false);
  });

  it("원천을 못 읽은 자리는 모양을 말하지 않는다", () => {
    const c = { ...base, intent: { ...base.intent, docs: [{ topic: "spec", doc: "s1", layer: "spec" }] } } as unknown as NeuronConfig;
    expect(run(c, { s1: { error: "401" } }).some((x) => x.key?.startsWith("parts:spec-rows"))).toBe(false);
  });

  it("원천 자리(.dna)가 없는 선언은 요구하지 않는다", () => {
    expect(PARTS_LAYER.requires({ project: { name: "x" } } as NeuronConfig).needs).toEqual([]);
  });

  it("원천 목록에서 찾은 부분을 선언과 대조한다: 모르는 부분은 경고, 다른 층으로 건 자리는 오류, 다른 공간의 자리는 말하지 않는다", () => {
    const f = run(base, {}, [{ part: "rules", ref: "r1", topic: "rules", name: "demo" }, { part: "memory", ref: "m1", topic: "memory", name: "demo" }]);
    expect(f.filter((x) => x.key?.startsWith("parts:found") || x.key?.startsWith("parts:as")).map((x) => [x.key, x.level])).toEqual([["parts:found:m1", "warn"]]);
    expect(run(base, {}, [{ part: "context", ref: "r1", topic: "context", name: "demo" }]).find((x) => x.key === "parts:as:r1")?.level).toBe("error");
    expect(run(base, {}, []).some((x) => x.key?.startsWith("parts:found"))).toBe(false);
  });

  it("프로젝트 DB에서 종류·이름이 빈 자리는 경고하고, apply가 선언대로 적는다고 알린다", () => {
    const f = run(base, {}, [], ["x1"]).filter((x) => x.key?.startsWith("parts:loose"));
    expect(f.map((x) => [x.key, x.level])).toEqual([["parts:loose:x1", "warn"]]);
    expect(f[0]!.fix).toContain("node .neuron/neuron.mjs apply");
  });

  it("필수 부분(규칙·맥락·메모리·작업 기록·제보, 코드가 있으면 스펙)은 없으면 오류, 안내·제품 원칙·허락은 요구하지 않는다(구성도 14df4ee6 8절)", () => {
    expect(PARTS_LAYER.requires(base).needs.map((n) => [n.part, n.level])).toEqual([["rules", "error"], ["context", "error"], ["spec", "error"], ["memory", "error"], ["worklog", "error"], ["feedback", "error"]]);
    const noCode = { ...base, intent: { ...base.intent, code: undefined } } as unknown as NeuronConfig;
    expect(PARTS_LAYER.requires(noCode).needs.some((n) => n.part === "spec")).toBe(false);
  });

  it("뺀 까닭이 적힌 작업 기록은 오류 대신 뺐다고 까닭과 함께 보이게 알리고, 걸지 않은 것을 경고하지 않는다", () => {
    const f = run(base, {}, [{ part: "worklog", ref: "w1", topic: "worklog", name: "작업 기록", waived: "가둔 자리 (허락: e3644830e1f9efd4d5f3#21)" }]);
    expect(f.some((x) => x.key === "parts:worklog" || x.key === "parts:found:w1")).toBe(false);
    const note = f.find((x) => x.key === "parts:waived:worklog");
    expect(note?.level).toBe("note");
    expect(note?.say).toContain("e3644830e1f9efd4d5f3#21");
    // 뺄 수 없는 부분의 까닭은 요구를 채우지 않는다
    expect(run(base, {}, [{ part: "memory", ref: "m1", topic: "memory", name: "m", waived: "x" }]).some((x) => x.key === "parts:memory")).toBe(true);
  });

  it("제품 원칙(layer product-principle)과 허락(permissions.doc)도 부분으로 건다", () => {
    const c = { ...base, intent: { ...base.intent, docs: [...base.intent!.docs, { topic: "product", doc: "p1", layer: "product-principle" }] }, permissions: { doc: "a1" } } as unknown as NeuronConfig;
    expect(PARTS_LAYER.build(c)).toMatchObject({ principles: ["p1"], permissions: ["a1"] });
    // 작업 기록은 어댑터가 그리는 자리(선언의 worklog.docs)
    expect(PARTS_LAYER.build({ ...c, worklog: { docs: { name: "w", id: "w1" } } } as NeuronConfig).worklog).toEqual(["w1"]);
  });

  it("의도 부분 사이에 제목이나 글(공백 빼고)이 같은 행이 있으면 오류, 같은 부분 안·메모리·제보는 보지 않는다", () => {
    const c = { ...base, intent: { ...base.intent, docs: [...base.intent!.docs, { topic: "context", doc: "c1", layer: "context" }] }, feedback: { inbox: "f1" } } as unknown as NeuronConfig;
    const at = {
      r1: { fields: [], rows: 2, items: [{ id: "rule:a.docs", title: "문서를 먼저 읽는다", body: "Next.js 16. 헷갈리면 문서" }, { id: "rule:a.x", title: "같은 제목", body: "가" }] },
      c1: { fields: [], rows: 2, items: [{ id: "context:a.framework", title: "웹 프레임워크", body: "Next.js 16.  헷갈리면\n문서" }, { id: "context:a.y", title: "다른 제목", body: "나" }] },
      f1: { fields: [], rows: 1, items: [{ id: "", title: "같은 제목", body: "가" }] },
    };
    const f = run(c, at).filter((x) => x.key?.startsWith("parts:overlap"));
    expect(f.map((x) => x.key)).toEqual(["parts:overlap:context:a.framework+rule:a.docs"]);
    expect(f[0]!.level).toBe("error");
  });
});
