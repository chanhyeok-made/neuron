/** 켠 묶음을 선언에 얹기: 없으면 선언 그대로, 쓰는 버전(마지막 버전이 아니라)의 글을 받고, 한 묶음의 실패는 그 묶음에 가둔다 */
import { describe, expect, it } from "vitest";
import { jsonDocs } from "../adapters/json-docs";
import { compose } from "../compose";
import type { NeuronConfig } from "../domain/config";
import { type AgentSetup, renderSections } from "../domain/setup";
import { withPacks } from "./agent-packs";

const N = "0123456789abcdef";
const config = { project: { name: "helper", id: "P" }, intent: { source: { kind: "file", origin: "o" }, home: "H", docs: [], owns: [], changelog: "L", dir: "intents" }, agents: ["claude"] } as unknown as NeuronConfig;
const listed = (packs: unknown[]) => ({ agent: N, rev: 1, take: "check", waiting: 0, packs });
const on = (id: string, used: number, latest = used) => ({ id, line: `묶음 ${id}`, used, latest, waiting: latest > used });
const version = { items: [
  { id: "rule:x", kind: "rule", sort: "guide", line: "규칙", body: { text: "규칙 글", version: 2 } },
  { id: "m1", kind: "memory", sort: "memory", line: "기억", body: { body: "기억 글" } },
  { id: "m2", kind: "memory", sort: "memory", line: "한 줄", body: {} },
] };
/** 길 → 답(Error면 던진다). 부른 길을 적는다 */
const door = (at: Record<string, unknown>) => {
  const calls: string[] = [];
  return { calls, docs: jsonDocs(async (path) => { calls.push(path); const v = at[path]; if (v instanceof Error) throw v; if (v === undefined) throw new Error(`neuron GET ${path} 404: 없음`); return v; }) };
};

describe("withPacks", () => {
  it("neuron이 없는 조직·번호가 없는 세션·켠 묶음이 없는 에이전트는 받은 선언 그대로(같은 객체)", async () => {
    expect(await withPacks(null, config, N)).toEqual({ config, problems: [] });
    const d = door({ [`/v1/agents/${N}/packs`]: listed([]) });
    expect((await withPacks(d.docs, config, undefined)).config).toBe(config);
    expect(d.calls).toEqual([]);
    expect((await withPacks(d.docs, config, N)).config).toBe(config);
  });
  it("마지막 버전이 아니라 쓰는 버전의 글을 받는다", async () => {
    const d = door({ [`/v1/agents/${N}/packs`]: listed([on("a", 2, 5)]), "/v1/packs/a/2": version });
    const r = await withPacks(d.docs, config, N);
    expect(d.calls).toEqual([`/v1/agents/${N}/packs`, "/v1/packs/a/2"]);
    expect(r.problems).toEqual([]);
    expect(r.config.intent!.packs).toEqual([{ id: "a", line: "묶음 a", read: "always", version: 2, items: [
      { id: "rule:x", sort: "guide", line: "규칙", text: "규칙 글" }, { id: "m1", sort: "memory", line: "기억", text: "기억 글" }, { id: "m2", sort: "memory", line: "한 줄", text: "" },
    ] }]);
  });
  it("읽는 법을 서버의 답대로 얹고, 모르는 값은 그 묶음에만 가두고 알린다", async () => {
    const d = door({ [`/v1/agents/${N}/packs`]: listed([{ ...on("a", 2), read: "find" }, { ...on("b", 1), read: "sometimes" }, on("c", 1)]), "/v1/packs/a/2": version, "/v1/packs/b/1": version, "/v1/packs/c/1": version });
    const r = await withPacks(d.docs, config, N);
    expect(r.config.intent!.packs!.map((p) => [p.id, p.read, p.items.length])).toEqual([["a", "find", 3], ["b", "unknown", 3], ["c", "always", 3]]);
    expect(r.problems).toEqual([expect.stringContaining("묶음 b의 읽는 법")]);
  });
  it("한 묶음을 못 읽거나 모양이 다르면 그 묶음만 못 읽음으로 얹고 알린다", async () => {
    const d = door({ [`/v1/agents/${N}/packs`]: listed([on("a", 1), on("b", 1), on("c", 1)]), "/v1/packs/a/1": version, "/v1/packs/b/1": { items: [{ id: 1 }] } });
    const r = await withPacks(d.docs, config, N);
    expect(r.config.intent!.packs!.map((p) => [p.id, !!p.missed])).toEqual([["a", false], ["b", true], ["c", true]]);
    expect(r.problems).toHaveLength(2);
  });
  it("목록을 못 읽거나 길이 막혔으면 선언 그대로 세우고 알린다", async () => {
    const bad = await withPacks(door({ [`/v1/agents/${N}/packs`]: { packs: [{ id: "a" }] } }).docs, config, N);
    expect(bad).toMatchObject({ config, problems: [expect.stringContaining("계약과 달라요")] });
    expect(await withPacks({ error: "열쇠 없음" }, config, N)).toEqual({ config, problems: ["열쇠 없음"] });
  });
});

describe("jsonDocs", () => {
  it("닿지 못한 것만 network라 사본으로 답할 수 있고, 권한이 막힌 것은 아니다", async () => {
    const at = (e: Error) => jsonDocs(async () => { throw e; }).read("/x");
    expect(await at(new Error("neuron GET /x 503: 잠깐"))).toMatchObject({ ok: false, cause: "network" });
    expect(await at(new TypeError("fetch failed"))).toMatchObject({ cause: "network" });
    expect("cause" in (await at(new Error("neuron GET /x 403: 막힘")))).toBe(false);
  });
});

describe("지시 글에 싣기(compose)", () => {
  const facts = { docs: {}, docErrors: {}, files: {}, listed: {}, bundled: {}, bundledListed: {}, remote: {}, secrets: {}, tools: [], spaces: {} } as never;
  const mod = { id: "m", enabled: () => true, wants: () => ({}), contribute: () => ({ setup: { sections: [{ id: "own", title: "규칙", body: "저장소 규칙" }], context: { always: [{ id: "rule:x", from: "r", how: "full" }], onCall: [], byPath: [] } } }) } as never;
  const agents = { claude: { edits: (s: AgentSetup) => [{ path: "RULES.md", next: () => renderSections(s.sections) }] } } as never;
  const text = (c: NeuronConfig) => compose(c, facts, [mod], agents).edits.find((e) => e.path === "RULES.md")!.next(null);
  it("묶음 절은 저장소 규칙 뒤에 오고 이미 전문으로 실린 의도는 겹치지 않으며, 묶음이 없으면 절도 없다", () => {
    const packs = [{ id: "a", line: "운영", read: "always" as const, version: 2, items: [{ id: "rule:x", sort: "guide" as const, line: "규칙", text: "겹친 글" }, { id: "rule:y", sort: "guide" as const, line: "새 규칙", text: "새 글" }] }];
    const t = text({ ...config, intent: { ...config.intent!, packs } });
    expect(t.indexOf("새 글")).toBeGreaterThan(t.indexOf("저장소 규칙"));
    expect(t).not.toContain("겹친 글");
    expect(text(config)).not.toContain("## 묶음");
  });
});
