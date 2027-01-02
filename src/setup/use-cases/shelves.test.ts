/**
 * 받는 선반을 선언에 얹기·새 선반: 받는 줄이 없으면 선언 그대로(지시 글이 바이트까지 같다), 선반 자리는 세우지 않고, 못 읽은 선반은 알리고 빼고 세운다
 * @intent principle:data.fail-loudly@1 principle:meta.layers@4
 */
import { describe, expect, it } from "vitest";
import type { Bundle, ProjectRecord, ProjectStore } from "../../contracts/project";
import type { FoundPart, SourceStore } from "../../contracts/source";
import type { NeuronConfig } from "../domain/config";
import { MEMORY_FIELDS, MEMORY_STATES } from "../../contracts/memory";
import { changeReceives, newShelf, shelfIntent, shelfMemoryView, shelfRemember, shelfShown, withShelves } from "./shelves";
import { VOCAB_FIELDS } from "../../contracts/vocab";
import { vocabOf } from "../domain/vocab";

const S = "bcaae1db-8261-494f-8c9a-d3bcc3fc3a37";
const shelf: ProjectRecord = { id: S, name: "운영 배움", home: "H-S", kind: "shelf" };
const me: ProjectRecord = { id: "P", name: "helper", home: "H-P" };
const list = (ps: ProjectRecord[], bundles?: Bundle[]): ProjectStore => ({ byHome: async () => ({ ok: true, project: null }), all: async () => ({ ok: true, projects: ps, ...(bundles ? { bundles } : {}) }) }) as unknown as ProjectStore;
const parts: FoundPart[] = [{ part: "rules", ref: "R", topic: "rules" }, { part: "context", ref: "C", topic: "context" }, { part: "memory", ref: "M", topic: "memory" }, { part: "changelog", ref: "L", topic: "changelog" }] as FoundPart[];
const storeOf = (ok: boolean) => () => ({ parts: async () => (ok ? { ok: true, parts, loose: [] } : { ok: false, error: "404" }) }) as unknown as SourceStore;
const config = { project: { name: "helper", id: "P" }, intent: { source: { kind: "x", origin: "o" }, home: "H-P", docs: [{ topic: "own", doc: "O" }], owns: ["own", "meta"], changelog: "OL", dir: "intents" } } as unknown as NeuronConfig;

describe("withShelves", () => {
  it("받는 줄이 없거나 이 세션 번호의 줄이 아니면 선언 그대로(같은 객체)", async () => {
    expect((await withShelves(list([me, shelf]), storeOf(true), config, undefined)).config).toBe(config);
    const mine = { ...me, receives: [{ shelf: S, depth: "line" as const, number: "0123456789abcdef" }] };
    expect((await withShelves(list([mine, shelf]), storeOf(true), config, "0000000000000000")).config).toBe(config);
  });
  it("빼기 줄은 선반이 없어도 이 세션 번호의 것만 얹고(번호는 떼고), 다른 번호의 것만 있으면 선언 그대로", async () => {
    const excludes = [{ id: "rule:org.a", why: "x" }, { id: "rule:org.b", number: "0123456789abcdef", why: "y" }];
    const r = await withShelves(list([{ ...me, excludes }]), storeOf(true), config, undefined);
    expect(r.config.intent!.excludes).toEqual([{ id: "rule:org.a", why: "x" }]);
    expect(r.config.intent!.shelves).toBeUndefined();
    expect((await withShelves(list([{ ...me, excludes: [excludes[1]!] }]), storeOf(true), config, "0000000000000000")).config).toBe(config);
  });
  it("줄의 선반마다 규칙·맥락과 메모리를 얹는다(사본 이름은 선반 id 앞 8자로 겹치지 않게)", async () => {
    const lines = [{ shelf: S, depth: "line" as const, why: "운영" }];
    const r = await withShelves(list([{ ...me, receives: lines }, shelf]), storeOf(true), config, undefined);
    expect(r.problems).toEqual([]);
    expect(r.config.intent!.shelves).toEqual([{ id: S, name: "운영 배움", docs: [{ topic: "shelf-bcaae1db-rules", doc: "R", layer: "rule" }, { topic: "shelf-bcaae1db-context", doc: "C", layer: "context" }], memory: "M", changelog: "L", lines }]);
    expect(r.config.intent!.docs).toEqual(config.intent!.docs);
  });
  it("세션 프로젝트가 선반이면 세우지 않고, 못 읽은 선반·선반 아닌 줄은 알리고 빼고 세운다", async () => {
    expect((await withShelves(list([{ ...shelf, id: "P" }]), storeOf(true), config, undefined)).fatal).toContain("선반은 세션을 열지 않아요");
    const r = await withShelves(list([{ ...me, receives: [{ shelf: S, depth: "line" }] }, shelf]), storeOf(false), config, undefined);
    expect(r.config).toBe(config);
    expect(r.problems).toEqual([expect.stringContaining("project-key")]);
    const bad = await withShelves(list([{ ...me, receivesError: "틀림" }, shelf]), storeOf(true), config, undefined);
    expect(bad.problems).toEqual([expect.stringContaining("틀림")]);
  });
});

describe("withShelves 묶음", () => {
  const B = "2c6bb829-0b7e-4c1a-9a51-6f2f1a0c9d11";
  const bundle: Bundle = { id: B, name: "가벼운 자리", receives: [{ shelf: S, depth: "index" }], excludes: [{ id: "rule:org.a", why: "x" }] };
  it("두 자리가 같은 묶음을 받으면 같은 선반·빼기를 얹고, 묶음을 받지 않는 자리는 목록에 묶음이 있어도 선언 그대로", async () => {
    const you: ProjectRecord = { id: "Q", name: "other", home: "H-Q", bundles: [{ bundle: B }] };
    const mine = { ...me, bundles: [{ bundle: B }] };
    const a = await withShelves(list([mine, you, shelf], [bundle]), storeOf(true), config, undefined);
    const b = await withShelves(list([mine, you, shelf], [bundle]), storeOf(true), { ...config, project: { name: "other", id: "Q" } } as NeuronConfig, undefined);
    expect(a.problems).toEqual([]);
    expect(a.config.intent!.excludes).toEqual([{ id: "rule:org.a", why: "x" }]);
    expect(a.config.intent!.shelves!.map((x) => x.lines)).toEqual([[{ shelf: S, depth: "index" }]]);
    expect(b.config.intent!.shelves).toEqual(a.config.intent!.shelves);
    expect(b.config.intent!.excludes).toEqual(a.config.intent!.excludes);
    expect((await withShelves(list([me, you, shelf], [bundle]), storeOf(true), config, undefined)).config).toBe(config);
  });
  it("--bundle: 없는 묶음은 줄을 먼저 판정해 맞을 때만 행을 더하고 그 id로 칸을 쓴다(틀린 줄이면 행을 남기지 않는다)", async () => {
    const added: string[] = [], set: [string, string][] = [];
    const store = { ...list([me, shelf]), addBundle: async (name: string) => { added.push(name); return { ok: true, id: B }; }, setReceives: async (id: string, rs: unknown[], xs: { id: string }[]) => { set.push([id, xs.map((x) => x.id).join()]); return { ok: true }; } } as unknown as ProjectStore;
    expect(await changeReceives({ projects: store }, "D", "가벼운", [`${S}:index; 번호=0123456789abcdef`], { bundle: true })).toMatchObject({ ok: false, error: expect.stringContaining("번호") });
    expect(added).toEqual([]);
    expect(await changeReceives({ projects: store }, "D", "helper", ["빼기:rule:org.a; 왜=x"], { bundle: true })).toMatchObject({ ok: false, error: expect.stringContaining("프로젝트 이름") });
    expect(await changeReceives({ projects: store }, "D", "가벼운", ["빼기:rule:org.a; 왜=x"], { bundle: true })).toMatchObject({ ok: true, created: true, same: false, project: { id: B, name: "가벼운" } });
    expect(added).toEqual(["가벼운"]);
    expect(set).toEqual([[B, "rule:org.a"]]);
  });
  it("없는 묶음을 받으면 알리고 선반·빼기 없이 세운다", async () => {
    const r = await withShelves(list([{ ...me, bundles: [{ bundle: B }] }, shelf]), storeOf(true), config, undefined);
    expect(r.config).toBe(config);
    expect(r.problems).toEqual([expect.stringContaining("묶음으로 없어요")]);
  });
});

describe("선반 세우기와 선반 의도", () => {
  it("다 만든 뒤에 종류가 선반인 행을 더하고, 같은 이름의 선반이 있으면 만들지 않으며, 같은 이름의 프로젝트면 멈춘다", async () => {
    const added: unknown[] = [];
    const made: string[] = [];
    const ports = (ps: ProjectRecord[]) => ({
      projects: { all: async () => ({ ok: true as const, projects: ps }), add: async (p: unknown) => { added.push(p); return { ok: true as const, id: "NEW" }; } },
      top: async () => ({ ok: true as const, id: "H-NEW" }),
      sourceAt: () => ({ provision: async (s: { part: string }) => { made.push(s.part); return { ok: true, ref: s.part }; } }) as unknown as SourceStore,
    });
    expect(await newShelf(ports([me]), "운영 배움", { name: "주인" })).toEqual({ ok: true, created: true, shelf: { id: "NEW", name: "운영 배움", home: "H-NEW" }, added: ["rules", "context", "memory", "changelog", "vocab"] });
    expect(made).toEqual(["rules", "context", "memory", "changelog", "vocab"]);
    expect(added).toEqual([{ name: "운영 배움", home: "H-NEW", kind: "shelf" }]);
    expect(await newShelf(ports([shelf]), "운영 배움", { name: "주인" })).toMatchObject({ ok: true, created: false, added: [] });
    expect(await newShelf(ports([{ ...me, name: "운영 배움" }]), "운영 배움", { name: "주인" })).toMatchObject({ ok: false });
  });
  it("선반 의도는 이 프로젝트의 문서·주인 자리를 빼고 선반의 부분과 바뀐 기록만 쓴다", () => {
    const r = shelfIntent(config.intent!, shelf, parts);
    expect(r.ok && { docs: r.intent.docs, owns: r.intent.owns, changelog: r.intent.changelog, home: r.intent.home }).toEqual({ docs: [{ topic: "rules", doc: "R", layer: "rule" }, { topic: "context", doc: "C", layer: "context" }], owns: ["rules", "context"], changelog: "L", home: "H-S" });
    expect(shelfIntent(config.intent!, shelf, parts.filter((p) => p.part !== "changelog"))).toMatchObject({ ok: false, error: expect.stringContaining("바뀐 기록") });
  });
});

describe("선반 메모리의 열 때(shelf remember --open, shelf show)", () => {
  it("열 때를 주면 칸을 두고 행에 적는다", async () => {
    const calls: unknown[] = [];
    const store = { addFields: async (_: string, f: unknown) => { calls.push(f); return { ok: true as const, added: [] }; }, add: async (_: string, row: unknown) => { calls.push(row); return { ok: true as const, id: "r1" }; } } as unknown as SourceStore;
    expect(await shelfRemember(store, "M", "배움 한 줄", "ios", "2026-12-19", " 끊길 때 ")).toEqual({ ok: true, id: "r1" });
    expect(calls).toEqual([
      [{ name: MEMORY_FIELDS.when, type: "text" }, { name: MEMORY_FIELDS.opens, type: "text" }],
      { title: "배움 한 줄", values: { [MEMORY_FIELDS.date]: "2026-12-19", [MEMORY_FIELDS.state]: MEMORY_STATES.live, [MEMORY_FIELDS.when]: "ios", [MEMORY_FIELDS.opens]: "끊길 때" } },
    ]);
  });
  const rows = [
    { id: "aa11bbbbcccc", title: "SwiftUI 반복 애니메이션은 메인 스레드를 써요", values: { [MEMORY_FIELDS.date]: "2026-12-19", [MEMORY_FIELDS.state]: MEMORY_STATES.live, [MEMORY_FIELDS.opens]: "타이핑이 끊길 때", [MEMORY_FIELDS.when]: "ios, mac", [MEMORY_FIELDS.basis]: "앱 PR 2565" } },
    { id: "aa22bbbbcccc", title: "옛 줄", values: { [MEMORY_FIELDS.date]: "2026-11-01", [MEMORY_FIELDS.state]: MEMORY_STATES.replaced } },
  ];
  it("앞자리를 주면 그 행의 전문을, 안 주면 쓰는 중인 행마다 ref 줄을 보인다", () => {
    expect(shelfMemoryView(rows, "show", "aa11")).toEqual({ ok: true, text: "무엇: SwiftUI 반복 애니메이션은 메인 스레드를 써요\n열 때: 타이핑이 끊길 때\n적용 조건: ios, mac\n근거: 앱 PR 2565\n날짜: 2026-12-19 · 상태: 쓰는 중 · 행 aa11bbbbcccc" });
    expect(shelfMemoryView(rows, "show")).toEqual({ ok: true, text: "열 때가 맞으면 `show <줄 끝 id>`로 전문을 읽어요:\n- 열 때: 타이핑이 끊길 때 → SwiftUI 반복 애니메이션은 메인 스레드를 써요 `aa11bbbb`" });
  });
  it("--when을 주면 그 태그 가운데 하나라도 맞는 행만 보인다(표가 있으면 위 낱말까지, 표에 없는 태그는 실패)", () => {
    expect(shelfMemoryView(rows, "show", undefined, { tags: "서버, mac" })).toEqual({ ok: true, text: "열 때가 맞으면 `show <줄 끝 id>`로 전문을 읽어요:\n- 열 때: 타이핑이 끊길 때 → SwiftUI 반복 애니메이션은 메인 스레드를 써요 `aa11bbbb`" });
    expect(shelfMemoryView(rows, "show", undefined, { tags: "서버" })).toEqual({ ok: true, text: "서버에 맞는 배움이 없어요" });
    const { vocab } = vocabOf([{ id: "w1", title: "화면", values: { [VOCAB_FIELDS.axis]: "영역" } }, { id: "w2", title: "ios", values: { [VOCAB_FIELDS.axis]: "영역", [VOCAB_FIELDS.parent]: ["w1"] } }]);
    expect(shelfMemoryView(rows, "show", undefined, { tags: "화면", vocab })).toMatchObject({ ok: true, text: expect.stringContaining("`aa11bbbb`") });
    expect(shelfMemoryView(rows, "show", undefined, { tags: "없는말", vocab })).toMatchObject({ ok: false, error: expect.stringMatching(/"없는말"\. .*learn words/) });
    expect(shelfMemoryView(rows, "show", "aa11", { tags: "ios" })).toMatchObject({ ok: false });
  });
  it("선반 이름 없이 행 id만 주면 하나뿐인 선반의 행으로 읽고, 선반이 여럿이면 선반을 넣으라고 알린다", () => {
    expect(shelfShown([me, shelf], "aa11bbbb", undefined)).toEqual({ ok: true, shelf, row: "aa11bbbb" });
    expect(shelfShown([me, shelf], "운영 배움", "aa11")).toEqual({ ok: true, shelf, row: "aa11" });
    expect(shelfShown([me, shelf], S, undefined)).toEqual({ ok: true, shelf });
    expect(shelfShown([shelf, { ...shelf, id: "S2", name: "둘째" }], "aa11bbbb", undefined)).toMatchObject({ ok: false, error: expect.stringContaining("shelf show <선반> aa11bbbb") });
    expect(shelfShown([me, shelf], "없는 선반", undefined)).toMatchObject({ ok: false, slip: "unknown-name" });
  });
  it("앞자리가 여럿에 맞거나 없으면 실패한다", () => {
    expect(shelfMemoryView(rows, "show", "aa")).toEqual({ ok: false, error: "aa로 시작하는 행이 2개예요: 더 길게 줘요", slip: "unknown-row" });
    expect(shelfMemoryView(rows, "show", "zz")).toEqual({ ok: false, error: "선반 메모리에 zz로 시작하는 행이 없어요", slip: "unknown-row" });
  });
});
