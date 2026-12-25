/** 계약 선언과 제품 표 기계 사본: 문지기가 읽는 두 JSON, 미리 허락한 손 @intent concept:product@2 principle:code.decisive-checks@1 principle:data.fixed-ids@1 */
import { describe, expect, it } from "vitest";
import { DNA_APP } from "../../contracts/dna-app";
import { DECLARATION_FILE, DECLARATION_FILES } from "../../contracts/declaration";
import { MADE_FILE } from "../../contracts/made-files";
import { CONTRACTS_FILE, type ContractsJson, contractsDeclProblems, pushersDeclProblems, renderJson, SELF_PUSHER } from "../../contracts/product-contracts";
import { PRODUCTS_JSON, productsJsonOf, productsOfRows } from "../../directory";
import { compose } from "../compose";
import { planEdits } from "../domain/edit";
import type { DnaConfig } from "../domain/config";
import { contractsModule } from "./contracts";

const TABLE = "16895883-1546-40a1-8f84-ffbab39fef1a";
const rows = [
  { id: "r-phone", title: "전화망", values: { 주인: "a1", "속한 프로젝트": "post-box", "옛 이름": "우편함" } },
  { id: "r-orchard", title: "Orchard", values: { 주인: "a1", "속한 프로젝트": "post-box", "기대는 제품": "전화망" } },
  { id: "r-grav", title: "goalbook", values: { 주인: "g1", "속한 프로젝트": "goalbook", "기대는 제품": "전화망" } },
];
const table = () => { const j = productsJsonOf(TABLE, 3, productsOfRows(rows)); if (!j.ok) throw new Error(j.problems.join()); return j.json; };
const c = (contracts: Record<string, string[]>, name = "post-box"): DnaConfig => ({ project: { name }, contracts });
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
  const cc = (contracts: Record<string, unknown>) => ({ project: { name: "post-box" }, contracts }) as unknown as DnaConfig;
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
    compose(c as unknown as DnaConfig, { docs: {}, docErrors: {}, files: {}, remote: {}, secrets: {}, ...(facts(files) as object), ...more } as never);
  const contractsOf = (r: ReturnType<typeof composed>, current: string | null = null) => {
    const ch = planEdits(r.edits, (p) => (p === CONTRACTS_FILE ? current : null)).find((x) => x.path === CONTRACTS_FILE);
    return JSON.parse(ch!.text) as ContractsJson;
  };
  const madeOf = (r: ReturnType<typeof composed>) => JSON.parse(planEdits(r.edits, () => null).find((x) => x.path === MADE_FILE)!.text) as { paths: string[] };

  it("새 판 받기를 켠 저장소면 dna가 그 손의 줄을 싣고, 길은 만든 파일 목록과 같다", () => {
    const r = composed({ ...base, ci: { provider: "github" } });
    const j = contractsOf(r);
    expect(j.pushers).toHaveLength(1);
    expect(j.pushers![0]).toMatchObject({ actor: DNA_APP!.actor, name: SELF_PUSHER });
    expect(j.pushers![0]!.paths).toEqual(madeOf(r).paths);
    expect(j.pushers![0]!.paths).toEqual(expect.arrayContaining(["package.json", "package-lock.json", CONTRACTS_FILE, MADE_FILE, ".github/workflows/dna-update.yml"]));
    expect(j.contracts).toEqual([{ product: "r-phone", name: "전화망", paths: [], owns: ["src/**"] }]);
  });
  it("선언을 옮기는 판이어도 만든 파일 목록은 옮기기 전후가 같고 선언 파일은 들지 않는다(apply 뒤 check가 같은 목록을 본다)", () => {
    const session = { memory: { doc: "afafe092-818e-4691-bf1e-193358879b72" } };
    // 옮기는 판: 원천이 한 번에 읽는 길(rowsPath)이 없는 옛 선언이면 intent가 선언에 더한다
    const source = { origin: "https://docs.example", docPath: "/api/v1/agent/docs/{id}", header: "x-source-key", keyEnv: "DOCS_KEY" };
    // 선언 파일이 있는 자리(옮기기는 있는 선언만 고친다)
    const here = { files: { [DECLARATION_FILE]: "export default defineDna({});\n" } };
    const before = composed({ ...base, ci: { provider: "github" }, intent: { source, docs: [] }, session }, here);
    const after = composed({ ...base, ci: { provider: "github" }, intent: { source: { ...source, rowsPath: "/api/v1/agent/docs/{id}/rows?body=true" }, docs: [] }, session }, here);
    // 옮기기 전에는 선언을 고치는 고치기가 나온다(이 판이 옮기는 것)
    expect(before.edits.some((e) => e.path === DECLARATION_FILE)).toBe(true);
    expect(after.edits.some((e) => e.path === DECLARATION_FILE)).toBe(false);
    expect(madeOf(before).paths).toEqual(madeOf(after).paths);
    expect(madeOf(before).paths.some((p) => (DECLARATION_FILES as readonly string[]).includes(p))).toBe(false);
    expect(contractsOf(before).pushers![0]!.paths).toEqual(contractsOf(after).pushers![0]!.paths);
  });
  it("새 판 받기를 끄거나 계약이 없으면 그 손의 줄은 없다", () => {
    expect(contractsOf(composed({ ...base, ci: { provider: "github", update: false } })).pushers).toBeUndefined();
    expect(contractsOf(composed(base)).pushers).toBeUndefined();
    expect(composed({ project: { name: "post-box" }, ci: { provider: "github" } }).edits.some((e) => e.path === CONTRACTS_FILE)).toBe(false);
  });
  it("선언한 손은 그 뒤에 싣는다", () => {
    const j = contractsOf(composed({ ...base, ci: { provider: "github" }, pushers: { "release-bot": { actor: 42, paths: ["CHANGELOG.md", "!src/**"] } } }));
    expect(j.pushers!.map((p) => p.name)).toEqual([SELF_PUSHER, "release-bot"]);
    expect(j.pushers![1]).toEqual({ actor: 42, name: "release-bot", paths: ["CHANGELOG.md", "!src/**"] });
  });
  it("선언의 dna-update 줄(paths만)은 그 손의 길을 만든 파일 목록 안에서 좁힌다", () => {
    const r = composed({ ...base, ci: { provider: "github" }, pushers: { [SELF_PUSHER]: { paths: ["package.json", "package-lock.json"] } } });
    expect(r.needs.filter((n) => n.by === "contracts")).toEqual([]);
    const j = contractsOf(r);
    expect(j.pushers).toHaveLength(1);
    expect(j.pushers![0]).toMatchObject({ actor: DNA_APP!.actor, name: SELF_PUSHER });
    expect([...j.pushers![0]!.paths].sort()).toEqual(["package-lock.json", "package.json"]);
    // 만든 파일 목록(.dna/made.json)은 좁히지 않는다
    expect(madeOf(r).paths).toEqual(expect.arrayContaining([MADE_FILE, ".github/workflows/dna-update.yml"]));
    // 글롭과 빼기도 목록 안에서만 맞춘다
    const g = contractsOf(composed({ ...base, ci: { provider: "github" }, pushers: { [SELF_PUSHER]: { paths: [".github/**", "!.github/workflows/dna-update.yml"] } } }));
    expect(g.pushers![0]!.paths.length).toBeGreaterThan(0);
    expect(g.pushers![0]!.paths.every((p) => p.startsWith(".github/") && p !== ".github/workflows/dna-update.yml")).toBe(true);
  });
  it("자리 폴더가 둘인 동안 만든 파일 목록과 그 손의 줄은 자리 폴더 길마다 새 폴더 쌍둥이도 싣는다: 폴더를 옮기는 판의 PR이 base의 줄 안에 들게(이름 neuron 3층 3b-1)", () => {
    const r = composed({ ...base, ci: { provider: "github" } });
    const made = madeOf(r).paths;
    expect(made).toEqual(expect.arrayContaining([".dna/contracts.json", ".neuron/contracts.json", ".dna/made.json", ".neuron/made.json", ".dna/baseline.json", ".neuron/baseline.json"]));
    // 자리 폴더 밖의 길은 쌍둥이가 없다
    expect(made.filter((p) => p.endsWith("dna-update.yml"))).toEqual([".github/workflows/dna-update.yml"]);
    expect(contractsOf(r).pushers![0]!.paths).toEqual(made);
    // 옛 폴더로 좁힌 줄은 새 폴더 쌍둥이도 남기고, 옛 폴더 길로 뺀 파일은 새 폴더에서도 뺀다
    const old = contractsOf(composed({ ...base, ci: { provider: "github" }, pushers: { [SELF_PUSHER]: { paths: [".dna/**", "!.dna/contracts.json"] } } })).pushers![0]!.paths;
    expect(old).toEqual(expect.arrayContaining([".dna/made.json", ".neuron/made.json", ".dna/baseline.json", ".neuron/baseline.json"]));
    expect(old.filter((p) => p.endsWith("contracts.json") || !p.startsWith("."))).toEqual([]);
  });
  it("dna-update 줄에 목록 밖의 길이나 남는 길이 없는 좁히기는 막고, 지금 줄을 넓게 짓지 않는다", () => {
    const now = renderJson({ format: 1, project: "post-box", source: TABLE, contracts: [{ product: "r-phone", name: "전화망", paths: [], owns: ["src/**"] }], pushers: [{ actor: DNA_APP!.actor, name: SELF_PUSHER, paths: ["package.json"] }] });
    const out = composed({ ...base, ci: { provider: "github" }, pushers: { [SELF_PUSHER]: { paths: ["package.json", "src/**"] } } }, { files: { [CONTRACTS_FILE]: now } });
    expect(out.needs.some((n) => n.blocks && n.say.includes("`src/**`") && n.say.includes("made.json"))).toBe(true);
    expect(planEdits(out.edits, (p) => (p === CONTRACTS_FILE ? now : null)).find((x) => x.path === CONTRACTS_FILE)).toBeUndefined();
    const empty = composed({ ...base, ci: { provider: "github" }, pushers: { [SELF_PUSHER]: { paths: ["package.json", "!package.json"] } } });
    expect(empty.needs.some((n) => n.blocks && n.say.includes("남는 파일이 없어요"))).toBe(true);
  });
  it("원천 글을 다 읽지 못하면(목록이 틀릴 때) 지금 선언 글의 그 손의 줄을 그대로 둔다", () => {
    const now = renderJson({ format: 1, project: "post-box", source: TABLE, contracts: [{ product: "r-phone", name: "전화망", paths: [], owns: ["src/**"] }], pushers: [{ actor: DNA_APP!.actor, name: SELF_PUSHER, paths: ["kept"] }] });
    const r = composed({ ...base, ci: { provider: "github" } }, { docErrors: { d1: "network" }, files: { [CONTRACTS_FILE]: now } });
    expect(r.edits.some((e) => e.path === MADE_FILE)).toBe(false);
    expect(planEdits(r.edits, (p) => (p === CONTRACTS_FILE ? now : null)).find((x) => x.path === CONTRACTS_FILE)).toBeUndefined();
  });
  it("선언 모양: actor는 양의 정수, paths는 글롭, 같은 actor 두 줄과 dna가 싣는 손을 다시 적은 줄을 막는다", () => {
    expect(pushersDeclProblems(undefined, null)).toEqual([]);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["a/**", "!a/b"] } }, null)).toEqual([]);
    expect(pushersDeclProblems({ bot: { actor: "7", paths: ["a"] } }, null)).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: [] } }, null)).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["!a"] } }, null)).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["../a"] } }, null)).toHaveLength(1);
    expect(pushersDeclProblems({ bot: { actor: 7, paths: ["a"], extra: 1 } }, null)).toHaveLength(1);
    expect(pushersDeclProblems({ a: { actor: 7, paths: ["a"] }, b: { actor: 7, paths: ["b"] } }, null)).toHaveLength(1);
    expect(pushersDeclProblems({ [SELF_PUSHER]: { actor: 9, paths: ["a"] } }, DNA_APP!.actor)).toHaveLength(1);
    expect(pushersDeclProblems({ x: { actor: DNA_APP!.actor, paths: ["a"] } }, DNA_APP!.actor)).toHaveLength(1);
    expect(pushersDeclProblems({ [SELF_PUSHER]: { actor: 9, paths: ["a"] } }, null)).toEqual([]);
    // 새 판 받기를 켰으면 그 손의 줄은 actor 없이 paths만(좁히기)
    expect(pushersDeclProblems({ [SELF_PUSHER]: { paths: ["package.json"] } }, DNA_APP!.actor)).toEqual([]);
    expect(pushersDeclProblems({ [SELF_PUSHER]: { paths: [] } }, DNA_APP!.actor)).toHaveLength(1);
    expect(pushersDeclProblems({ [SELF_PUSHER]: { paths: ["!a"] } }, DNA_APP!.actor)).toHaveLength(1);
    expect(pushersDeclProblems({ [SELF_PUSHER]: { paths: ["a"] } }, null)).toHaveLength(1);
  });
  it("손만 적고 계약이 없으면 막는다", () => {
    expect(contractsModule.problems!({ project: { name: "x" }, pushers: { bot: { actor: 7, paths: ["a"] } } } as DnaConfig, [])).toHaveLength(1);
  });
});
