/** 계약 선언과 제품 표 기계 사본: 문지기가 읽는 두 JSON, 미리 허락한 손 @intent concept:product@2 principle:code.decisive-checks@1 principle:data.fixed-ids@1 */
import { describe, expect, it } from "vitest";
import { CONTRACTS_FILE, type ContractsJson, contractsDeclProblems, pushersDeclProblems, renderJson } from "../../contracts/product-contracts";
import { PRODUCTS_JSON, productsJsonOf, productsOfRows } from "../../directory";
import { compose } from "../compose";
import { planEdits } from "../domain/edit";
import type { NeuronConfig } from "../domain/config";
import { contractsModule } from "./contracts";

const TABLE = "16895883-1546-40a1-8f84-ffbab39fef1a";
const rows = [
  { id: "r-phone", title: "전화망", values: { 주인: "a1", "속한 프로젝트": "post-box", "옛 이름": "우편함" } },
  { id: "r-orchard", title: "Orchard", values: { 주인: "a1", "속한 프로젝트": "post-box", "기대는 제품": "전화망" } },
  { id: "r-grav", title: "goalbook", values: { 주인: "g1", "속한 프로젝트": "goalbook", "기대는 제품": "전화망" } },
];
const table = () => { const j = productsJsonOf(TABLE, 3, productsOfRows(rows)); if (!j.ok) throw new Error(j.problems.join()); return j.json; };
const c = (contracts: Record<string, string[]>, name = "post-box"): NeuronConfig => ({ project: { name }, contracts });
const facts = (files: string[], bundled: string | null = renderJson(table())) => ({ bundled: { [PRODUCTS_JSON]: bundled }, listed: { ".": files } }) as never;

describe("계약 선언 모듈", () => {
  it("이름을 행 id로 바꿔 .dna/contracts.json을 만들고 지시 글에 경로를 싣는다", () => {
    const out = contractsModule.contribute(c({ 전화망: ["src/protocol/**", "src/api"] }), facts(["src/protocol/a.ts", "src/api/b.ts"]));
    expect(out.needs ?? []).toEqual([]);
    const e = out.edits![0]!;
    expect(e.path).toBe(CONTRACTS_FILE);
    expect(JSON.parse(e.next(null))).toEqual({ format: 1, project: "post-box", source: TABLE, contracts: [{ product: "r-phone", name: "전화망", paths: ["src/protocol/**", "src/api"] }] });
    expect(out.setup!.sections![0]!.body).toContain("- 전화망: `src/protocol/**`, `src/api`");
  });
  it("표에 없는 이름, 이 프로젝트에 속하지 않는 제품, 맞는 파일이 없는 글롭을 막는다", () => {
    const blocked = (decl: Record<string, string[]>) => contractsModule.contribute(c(decl), facts(["src/protocol/a.ts"])).needs!.filter((n) => n.blocks).map((n) => n.say);
    expect(blocked({ 없는제품: ["src/**"] })[0]).toContain("제품 표에 없어요");
    expect(blocked({ goalbook: ["src/**"] })[0]).toContain("속하지 않아요");
    expect(blocked({ 전화망: ["lib/**"] })[0]).toContain("맞는 파일이 없어요");
  });
  it("옛 이름으로 적은 선언은 그 행으로 찾는다(이름을 바꿔도 선언을 쓴 저장소가 깨지지 않는다)", () => {
    const out = contractsModule.contribute(c({ 우편함: ["src/protocol/**"] }), facts(["src/protocol/a.ts"]));
    expect(out.needs ?? []).toEqual([]);
    expect(JSON.parse(out.edits![0]!.next(null)).contracts).toEqual([{ product: "r-phone", name: "우편함", paths: ["src/protocol/**"] }]);
  });
  it("자기가 만든 contracts.json만 맞는 글롭은 맞은 것으로 치지 않는다", () => {
    expect(contractsModule.contribute(c({ 전화망: [".dna/**"] }), facts([CONTRACTS_FILE])).needs!.some((n) => n.blocks)).toBe(true);
  });
  it("꾸러미에 기계 사본이 없으면 막는다", () => {
    expect(contractsModule.contribute(c({ 전화망: ["src/**"] }), facts(["src/a.ts"], null)).needs![0]!.blocks).toBe(true);
  });
  it("선언 모양: 빈 목록, 저장소 밖 경로를 알린다", () => {
    expect(contractsDeclProblems({ 전화망: ["src/**"] })).toEqual([]);
    expect(contractsDeclProblems({ 전화망: [] })).toHaveLength(1);
    expect(contractsDeclProblems({ 전화망: ["/etc/x", "../y"] })).toHaveLength(2);
    expect(contractsDeclProblems(["x"])).toHaveLength(1);
  });
});

describe("맡는 길(owns)", () => {
  const files = ["src/protocol/a.ts", "src/core/b.ts", "listen/seat.mjs", "test/contract/x.test.mjs", "test/seat.test.mjs", "package.json"];
  const cc = (contracts: Record<string, unknown>) => ({ project: { name: "post-box" }, contracts }) as unknown as NeuronConfig;
  const json = (contracts: Record<string, unknown>) => {
    const out = contractsModule.contribute(cc(contracts), facts(files));
    const e = out.edits?.find((x) => x.path === CONTRACTS_FILE);
    return { out, j: e ? JSON.parse(e.next(null)!) : null };
  };
  it("owns가 없는 선언은 지금과 같다(옛 모양 그대로)", () => {
    const { j } = json({ 전화망: ["src/protocol/**"] });
    expect(j.contracts).toEqual([{ product: "r-phone", name: "전화망", paths: ["src/protocol/**"] }]);
  });
  it("owns만 있는 제품도 paths는 빈 목록으로 싣고(지금 문지기가 깨지지 않게), 빼기 '!'로 가른다", () => {
    const { out, j } = json({ 전화망: { paths: ["src/protocol/**"], owns: ["src/**", "test/contract/**"] }, Orchard: { owns: ["listen/**", "test/**", "!test/contract/**"] } });
    expect(out.needs ?? []).toEqual([]);
    expect(j.contracts).toEqual([
      { product: "r-phone", name: "전화망", paths: ["src/protocol/**"], owns: ["src/**", "test/contract/**"] },
      { product: "r-orchard", name: "Orchard", paths: [], owns: ["listen/**", "test/**", "!test/contract/**"] },
    ]);
    // 늘 싣는 글엔 길 목록 없이 제품 이름과 정본 파일만(길이 늘어도 글이 늘지 않게)
    const body = out.setup!.sections![0]!.body;
    expect(body).toContain("맡는 길이 있는 제품: 전화망, Orchard. 어느 길이 누구 것인지는 `.neuron/contracts.json`의 owns에 있어요");
    expect(body).not.toContain("listen/**");
  });
  it("한 파일이 두 제품의 맡는 길에 들면 막는다", () => {
    const { out, j } = json({ 전화망: { owns: ["src/**", "test/contract/**"] }, Orchard: { owns: ["listen/**", "test/**"] } });
    expect(j).toBeNull();
    expect(out.needs!.some((n) => n.blocks && n.say.includes("test/contract/x.test.mjs") && n.say.includes("두 제품"))).toBe(true);
  });
  it("맞는 파일이 없는 맡는 길은 막는다(빼기는 보지 않는다)", () => {
    const { out } = json({ Orchard: { owns: ["mac/**", "!listen/x/**"] } });
    expect(out.needs!.some((n) => n.say.includes("맡는 길 `mac/**`에 맞는 파일이 없어요"))).toBe(true);
    expect(out.needs!.some((n) => n.say.includes("listen/x"))).toBe(false);
  });
  it("선언 모양: { paths, owns }를 받고, 빼기만 있거나 모르는 칸이면 막는다", () => {
    expect(contractsDeclProblems({ Orchard: { owns: ["listen/**", "!listen/x/**"] } })).toEqual([]);
    expect(contractsDeclProblems({ Orchard: { owns: ["!listen/**"] } })).toHaveLength(1);
    expect(contractsDeclProblems({ Orchard: { owns: [] } })).toHaveLength(1);
    expect(contractsDeclProblems({ Orchard: { own: ["x"] } })).toHaveLength(1);
    expect(contractsDeclProblems({ Orchard: { owns: ["/abs"] } })).toHaveLength(1);
    expect(contractsDeclProblems({ 전화망: { paths: ["!x"] } })).toHaveLength(1);
  });
});

describe("미리 허락한 손(pushers)", () => {
  const files = ["src/protocol/a.ts", "package.json", "CHANGELOG.md"];
  const base = { project: { name: "post-box" }, contracts: { 전화망: { owns: ["src/**"] } } };
  const composed = (c: Record<string, unknown>, more: Record<string, unknown> = {}) =>
    compose(c as unknown as NeuronConfig, { docs: {}, docErrors: {}, files: {}, remote: {}, secrets: {}, ...(facts(files) as object), ...more } as never);
  const contractsOf = (r: ReturnType<typeof composed>, current: string | null = null) => {
    const ch = planEdits(r.edits, (p) => (p === CONTRACTS_FILE ? current : null)).find((x) => x.path === CONTRACTS_FILE);
    return JSON.parse(ch!.text) as ContractsJson;
  };

  it("선언한 손만 싣고, 걷은 새 판 받기 손의 옛 줄은 버린다", () => {
    const hand = { "release-bot": { actor: 42, paths: ["CHANGELOG.md", "!src/**"] } };
    const j = contractsOf(composed({ ...base, ci: { provider: "github" }, pushers: { "dna-update": { paths: ["package.json"] }, ...hand } }));
    expect(j.pushers).toEqual([{ actor: 42, name: "release-bot", paths: ["CHANGELOG.md", "!src/**"] }]);
    expect(j.contracts).toEqual([{ product: "r-phone", name: "전화망", paths: [], owns: ["src/**"] }]);
    expect(contractsOf(composed({ ...base, ci: { provider: "github" } })).pushers).toBeUndefined();
  });
  it("선언 모양: actor는 양의 정수, paths는 글롭, 같은 actor 두 줄을 막는다", () => {
    expect(pushersDeclProblems(undefined)).toEqual([]);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["a/**", "!a/b"] } })).toEqual([]);
    expect(pushersDeclProblems({ bot: { actor: "7", paths: ["a"] } })).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: [] } })).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["!a"] } })).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["../a"] } })).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["a"], extra: 1 } })).toHaveLength(1);
    expect(pushersDeclProblems({ a: { actor: 7, paths: ["a"] }, b: { actor: 7, paths: ["b"] } })).toHaveLength(1);
    // actor 없는 줄은 막되, 걷은 새 판 받기 손의 옛 줄만 지나간다(그 줄이 남은 저장소의 check가 깨지지 않게)
    expect(pushersDeclProblems({ bot: { paths: ["a"] } })).toHaveLength(1);
    expect(pushersDeclProblems({ "dna-update": { paths: ["package.json"] } })).toEqual([]);
  });
  it("손만 적고 계약이 없으면 막는다", () => {
    expect(contractsModule.problems!({ project: { name: "x" }, pushers: { bot: { actor: 7, paths: ["a"] } } } as NeuronConfig, [])).toHaveLength(1);
  });
});
