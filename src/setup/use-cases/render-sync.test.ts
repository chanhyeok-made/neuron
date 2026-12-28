/** 자리의 원천을 neuron에 들이기: 무엇을 어떤 모양으로는 선언에서, 못 읽으면 쓰지 않고, 메모리는 메모리 길 먼저, 다시 돌리면 쓰기 0 @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 rule:neuron.key-no-fallback@1 */
import { describe, expect, it } from "vitest";
import type { NeuronConfig } from "../domain/config";
import { type ItemOut, MEMORY_ITEM_KIND } from "../domain/neuron-rows";
import { MODULES } from "../modules";
import { snapshotOf } from "../../intent/format";
import { BUNDLED_DIR, bundledCovers, GLOBAL_DOCS, META_DOC, ORG_RULE_DOCS } from "../modules/intent";
import type { DocSource, NeuronStore } from "../ports";
import type { SourceStore } from "../domain/source-schema";
import { NEURON_PROJECT_LIST } from "../../contracts/org";
import { renderSync, syncParts } from "./render-sync";

const source = { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" };
const config = (over: Partial<NonNullable<NeuronConfig["intent"]>> = {}, rest: Partial<NeuronConfig> = {}): NeuronConfig => ({
  project: { name: "x" },
  intent: { source, dir: "intents", code: { roots: ["src"], test: "\\.test\\.ts$" }, docs: [{ topic: "rules", doc: "r1" }, { topic: "ctx", doc: "c1", layer: "context" }], home: "h1", changelog: "ch1", ...over },
  ...rest,
}) as NeuronConfig;

describe("syncParts", () => {
  it("선언 → 들일 문서와 모양: 주인 아닌 전역 문서(메타·조직 규칙)는 빼고, 맥락 층은 행, .dna는 doc", () => {
    const c = config({}, { session: { memory: { doc: "m1" } }, products: { table: "p1" }, permissions: { doc: "pm1" }, worklog: { docs: { id: "w1" } }, feedback: { inbox: "f1" } } as Partial<NeuronConfig>);
    expect(syncParts(c)).toEqual([
      { doc: "r1", kind: "intent" }, { doc: "c1", kind: "row" }, { doc: "h1", kind: "doc" }, { doc: "ch1", kind: "change" },
      { doc: "m1", kind: "memory" }, { doc: "p1", kind: "product" }, { doc: "pm1", kind: "permission" }, { doc: "w1", kind: "row" }, { doc: "f1", kind: "row" },
    ]);
  });
  it("주인인 전역 문서(owns)는 들인다", () => {
    expect(syncParts(config({ owns: [META_DOC.topic] })).map((p) => p.doc)).toEqual([META_DOC.doc, "r1", "c1", "h1", "ch1"]);
    expect(ORG_RULE_DOCS.every((r) => !syncParts(config()).some((p) => p.doc === r.doc))).toBe(true);
  });
  it("꾸러미가 사본을 싣지 않는 전역 문서는 주인이 아니어도 들인다(start로 세운 조직, 걸음 5e)", () => {
    expect(syncParts(config(), () => false).map((p) => p.doc)).toEqual([META_DOC.doc, ...ORG_RULE_DOCS.map((r) => r.doc), "r1", "c1", "h1", "ch1"]);
    // 사본의 문서 id가 다르면(다른 조직의 사본) 덮지 않는다
    const other = (p: string) => (p === `${BUNDLED_DIR}/${META_DOC.topic}.md` ? snapshotOf("other-doc", 9, "다른 조직") : copies(p));
    expect(syncParts(config(), bundledCovers(other)).map((p) => p.doc)).toEqual([META_DOC.doc, "r1", "c1", "h1", "ch1"]);
    expect(syncParts(config(), bundledCovers(copies)).map((p) => p.doc)).toEqual(["r1", "c1", "h1", "ch1"]);
  });
  it("받은 선반의 의도 문서와 메모리를 들인다: 규칙은 의도, 맥락은 행(2026-12-09)", () => {
    const shelves = [{ id: "s", name: "선반", docs: [{ topic: "sr", doc: "sr1", layer: "rule" as const }, { topic: "sc", doc: "sc1", layer: "context" as const }], memory: "sm1", changelog: "sch1", lines: [] }];
    expect(syncParts(config({ shelves })).slice(4)).toEqual([{ doc: "sr1", kind: "intent" }, { doc: "sc1", kind: "row" }, { doc: "sm1", kind: "memory" }, { doc: "sch1", kind: "change" }]);
  });
  it("그리기가 원천에서 읽는 문서(모듈의 wants, 꾸러미 사본으로 도는 전역 문서는 빼고)는 모두 들인다", () => {
    const shelves = [{ id: "s", name: "선반", docs: [{ topic: "sr", doc: "sr1", layer: "rule" as const }], memory: "sm1", lines: [] }];
    const c = config({ shelves, space: "sp" }, { session: { memory: { doc: "m1" } }, products: { table: "p1" }, permissions: { doc: "pm1" }, worklog: { docs: { name: "w", id: "w1" } }, feedback: { inbox: "f1" } } as Partial<NeuronConfig>);
    const wants = MODULES.filter((m) => m.enabled(c) && m.wants).flatMap((m) => m.wants!(c).docs ?? []);
    const drawn = new Set(wants.flatMap((d) => d.ids.filter((id) => !d.spare?.includes(id))));
    expect(drawn.size).toBeGreaterThan(9);
    const synced = new Set(syncParts(c).map((p) => p.doc));
    expect([...drawn].filter((id) => !synced.has(id))).toEqual([]);
  });
  it("조직 규칙의 주인 자리만 dna 집의 프로젝트 목록을 행으로 들인다(제보 6b5ecd35)", () => {
    expect(syncParts(config()).some((p) => p.doc === NEURON_PROJECT_LIST)).toBe(false);
    if (!ORG_RULE_DOCS.length) return;
    expect(syncParts(config({ owns: [ORG_RULE_DOCS[0]!.topic] }))).toContainEqual({ doc: NEURON_PROJECT_LIST, kind: "row" });
  });
  it("같은 문서가 두 모양으로 선언되면 고르지 않고 멈춘다", () => {
    expect(() => syncParts(config({ changelog: "h1" }))).toThrow("h1가 doc와 change 두 모양");
  });
});

const store = () => {
  const items = new Map<string, ItemOut>();
  const lines = new Map<string, { name: string; to: string; rev: number | null }[]>();
  const log: string[] = [];
  const s: NeuronStore = {
    items: async (kinds) => { log.push("items"); return [...items.values()].filter((i) => kinds.includes(i.kind)); },
    links: async () => [...lines].flatMap(([from, ls]) => ls.map((l) => ({ from, ...l }))),
    putItem: async (it) => { log.push(`item ${it.id}`); items.set(it.id, it); },
    putLinks: async (id, links) => { log.push(`links ${id}`); lines.set(id, [...links]); return { added: links.length, removed: 0 }; },
    putMemory: async (m) => {
      log.push(`memory ${m.doc}`);
      for (const r of m.rows) items.set(r.id, { id: r.id, kind: MEMORY_ITEM_KIND, line: r.title, body: {}, scope: m.doc });
      return { added: m.rows.length, changed: 0, same: 0 };
    },
  };
  return { s, items, log };
};
const docs: Record<string, object> = {
  r1: { title: "규칙", revision: 1, body: "글" },
  h1: { title: ".dna", revision: 2, body: "" },
  m1: { title: "메모리", revision: 3, body: "소개", fields: [], rows: [{ id: "mr1", title: "사실", body: "", revision: 1, values: {} }] },
};
const read: DocSource = { read: async (id) => (docs[id] ? { ok: true, ...docs[id] } : { ok: false, error: "404" }) } as DocSource;
/** 꾸러미가 모든 전역 문서의 사본을 싣는다(우리 조직 꼴) */
const copies = (p: string) => { const g = GLOBAL_DOCS.find((x) => p === `${BUNDLED_DIR}/${x.topic}.md`); return g ? snapshotOf(g.doc, 1, "사본") : null; };
const small = config({ docs: [{ topic: "rules", doc: "r1" }], changelog: undefined }, { session: { memory: { doc: "m1" } } } as Partial<NeuronConfig>);

describe("renderSync", () => {
  it("하나라도 못 읽으면 아무것도 쓰지 않고 못 읽은 목록을 준다", async () => {
    const { s, log } = store();
    expect(await renderSync(config(), read, s, copies)).toEqual({ ok: false, unread: [{ doc: "c1", error: "404" }, { doc: "ch1", error: "404" }] });
    expect(log).toEqual([]);
  });
  it("메모리 책은 메모리 길로 먼저 들이고, 문서 머리를 쓴다", async () => {
    const { s, log, items } = store();
    expect(await renderSync(small, read, s, copies)).toMatchObject({ ok: true, parts: 3, written: 3, same: 0, memory: { added: 1 }, hooks: { written: 14, same: 0 } });
    expect(log.filter((l) => !l.startsWith("item hook:"))).toEqual(["memory m1", "items", "item r1", "item h1", "item m1"]);
    expect([...items.keys()].filter((k) => !k.startsWith("hook:")).sort()).toEqual(["h1", "m1", "mr1", "r1"]);
    // 판정 8개의 때마다 훅 항목 하나(걸음 6a)
    expect(items.get("hook:judge.path-rules.stop")).toMatchObject({ kind: "hook", body: { moment: "stop", call: { builtin: "path-rules" }, onFail: "open", mayBlock: true, when: { all: ["intent", "path-rules"] } } });
  });
  it("다시 돌리면 같은 항목은 쓰지 않는다", async () => {
    const { s, log } = store();
    await renderSync(small, read, s, copies);
    log.length = 0;
    expect(await renderSync(small, read, s, copies)).toMatchObject({ ok: true, written: 0, same: 3, hooks: { written: 0, same: 14 } });
    expect(log.filter((l) => l.startsWith("item "))).toEqual([]);
  });
  it("관계 줄은 neuron에 있는 것과 다를 때만 보낸다(줄 없는 행·같은 줄은 PUT 0, 2026-12-13 시간에 수만 번 보내던 것)", async () => {
    const rel = (to: string[]) => ({ 이어짐: to.map((id) => ({ id })) });
    const w = (to: string[]) => ({ title: "작업", revision: 1, body: "", fields: [{ name: "이어짐", type: "relation" }], rows: [
      { id: "wa", title: "가", body: "", revision: 1, values: rel(to) },
      { id: "wb", title: "나", body: "", revision: 1, values: {} },
    ] });
    const c = config({ docs: [], changelog: undefined }, { worklog: { docs: { id: "w1" } } } as Partial<NeuronConfig>);
    const at = (w1: object): DocSource => ({ read: async (id: string) => (id === "w1" ? { ok: true, ...w1 } : docs[id] ? { ok: true, ...docs[id] } : { ok: false, error: "404" }) }) as DocSource;
    const { s, log } = store();
    await renderSync(c, at(w(["wb"])), s, copies);
    expect(log.filter((l) => l.startsWith("links "))).toEqual(["links wa"]);
    log.length = 0;
    await renderSync(c, at(w(["wb"])), s, copies);
    expect(log.filter((l) => l.startsWith("links "))).toEqual([]);
    await renderSync(c, at(w([])), s, copies);
    expect(log.filter((l) => l.startsWith("links "))).toEqual(["links wa"]);
  });
  it("쓰기 정본이 neuron이면(declared를 주면) neuron에 아직 없는 문서만 선언의 원천에서 읽어 들이고, 이미 있는 문서는 읽지도 덮지도 않는다(걸음 8 뒤)", async () => {
    const { s, items } = store();
    await renderSync(small, read, s, copies);
    const asked: string[] = [];
    const neuron: DocSource = { read: async (id: string) => (asked.push(`neuron ${id}`), { ok: false, error: "없어요" }) } as DocSource;
    const declared: DocSource = { read: async (id: string) => (asked.push(`declared ${id}`), id === "p1" ? { ok: true, title: "목록", revision: 1, body: "", fields: [], rows: [{ id: "pr1", title: "dna", body: "", revision: 1, values: {} }] } : { ok: true, title: "옛 글", revision: 9, body: "덮으면 안 돼요" }) } as DocSource;
    const c = config({ docs: [{ topic: "rules", doc: "r1" }], changelog: undefined }, { session: { memory: { doc: "m1" } }, worklog: { docs: { id: "p1" } } } as Partial<NeuronConfig>);
    expect(await renderSync(c, neuron, s, copies, declared)).toMatchObject({ ok: true, parts: 1 });
    // 위 문서가 없는 머리(r1·h1·m1)는 위를 잃었나 보려고 읽기만 한다(선언의 원천도 위가 없어 쓰지 않는다)
    expect(asked).toEqual(["declared r1", "declared h1", "declared m1", "declared p1"]);
    expect(items.get("r1")?.line).toBe("규칙");
    expect(items.has("pr1")).toBe(true);
  });
  it("쓰기 정본이 neuron이면 위 문서를 잃은 머리만 선언의 원천에서 parent를 되찾고, 몸은 neuron 그대로 둔다", async () => {
    const { s, items } = store();
    const c = config({ docs: [{ topic: "rules", doc: "r1" }], changelog: undefined });
    items.set("h1", { id: "h1", kind: "doc", line: ".dna", body: { revision: 1, body: "", parent: null } });
    items.set("r1", { id: "r1", kind: "doc", line: "neuron 제목", body: { revision: 7, body: "neuron 글", parent: null } });
    const asked: string[] = [];
    const declared: DocSource = { read: async (id: string) => (asked.push(id), { ok: true, title: "옛", revision: 1, body: "옛 글", parent: id === "h1" ? null : "h1", ...(id === "r1" ? { row: { 이름: "rules" } } : {}) }) } as DocSource;
    expect(await renderSync(c, read, s, copies, declared)).toMatchObject({ ok: true, parents: 1 });
    expect(asked).toEqual(["h1", "r1"]);
    expect(items.get("h1")?.body).toEqual({ revision: 1, body: "", parent: null });
    expect(items.get("r1")).toEqual({ id: "r1", kind: "doc", line: "neuron 제목", body: { revision: 7, body: "neuron 글", parent: "h1", row: { 이름: "rules" } } });
  });
  it("읽은 쪽이 위 문서를 모른다고(null) 답해도 neuron에 있던 위·행 값·차례는 지우지 않는다(0.641.0 시작 훅 들이기가 .dna 아래 위를 지움, 2026-12-21 review)", async () => {
    const { s, items, log } = store();
    const c = config({ docs: [{ topic: "rules", doc: "r1" }], changelog: undefined });
    items.set("r1", { id: "r1", kind: "doc", line: "규칙", body: { revision: 1, body: "글", parent: "h1", row: { 이름: "rules" }, order: 0 } });
    const neuronLike: DocSource = { read: async (id: string) => ({ ok: true, title: id === "r1" ? "규칙" : ".dna", revision: id === "r1" ? 1 : 2, body: id === "r1" ? "글" : "", parent: null }) } as DocSource;
    expect(await renderSync(c, neuronLike, s, copies)).toMatchObject({ ok: true });
    expect(items.get("r1")?.body).toEqual({ revision: 1, body: "글", parent: "h1", row: { 이름: "rules" }, order: 0 });
    expect(log).not.toContain("item r1");
  });
  it("프로젝트 목록을 들이는 자리는 목록의 선반 행이 가리키는 선반 .dna와 그 부분도 neuron에 없으면 들인다(선반 자리 배움, 2026-12-20)", async () => {
    if (!ORG_RULE_DOCS.length) return;
    const { s, items, log } = store();
    const c = config({ docs: [], changelog: undefined, owns: [ORG_RULE_DOCS[0]!.topic] });
    // 선반(sh1)과 그 부분만 빼고 모두 neuron에 있다: 목록은 neuron에서 읽는다
    for (const id of [ORG_RULE_DOCS[0]!.doc, "h1", NEURON_PROJECT_LIST]) items.set(id, { id, kind: "doc", line: id, body: {} });
    const list = { ok: true, title: "목록", revision: 1, body: "", fields: [], rows: [
      { id: "sr", title: "자리 배움", body: "", revision: 1, values: { ".dna": " sh1 ", "종류": "선반" } },
      { id: "pr", title: "dna", body: "", revision: 1, values: { ".dna": "h1" } },
    ] };
    const asked: string[] = [];
    const neuron: DocSource = { read: async (id: string) => (asked.push(`neuron ${id}`), id === NEURON_PROJECT_LIST ? list : { ok: false, error: "없어요" }) } as DocSource;
    const declaredDocs: Record<string, object> = {
      sh1: { title: ".dna", revision: 1, body: "" },
      sm: { title: "메모리", revision: 1, body: "", fields: [], rows: [] },
      sc: { title: "맥락", revision: 1, body: "글" },
    };
    const declared: DocSource = { read: async (id: string) => (asked.push(`declared ${id}`), declaredDocs[id] ? { ok: true, ...declaredDocs[id] } : { ok: false, error: "부르면 안 돼요" }) } as DocSource;
    const shelfAt = (home: string) => ({ parts: async () => ({ ok: true, parts: home === "sh1" ? [{ part: "memory", ref: "sm", topic: "memory", name: "메모리" }, { part: "context", ref: "sc", topic: "context", name: "맥락" }] : [], loose: [] }) }) as unknown as SourceStore;
    expect(await renderSync(c, neuron, s, copies, declared, shelfAt)).toMatchObject({ ok: true, parts: 3 });
    expect(asked.sort()).toEqual([`neuron ${NEURON_PROJECT_LIST}`, "declared sc", "declared sh1", "declared sm"].sort());
    expect(log).toContain("memory sm");
    expect(items.get("sh1")?.kind).toBe("doc");
    expect(items.get("sc")?.kind).toBe("row");
  });
});
