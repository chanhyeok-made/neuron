/** @intent rule:neuron.intent-changes@1 */
import { describe, expect, it } from "vitest";
import { changeIntent, initLog, intentLog, NO_CHANGELOG, seedLog } from "./intent-change";
import { memorySource } from "../adapters/memory-source";
import { GLOBAL_APPROVERS, GLOBAL_DOCS } from "../modules/intent";
import { PART_SCHEMAS } from "../domain/source-schema";
import type { Approvals, DocSource, NoPhone, SourceWrites } from "../ports";
import type { SourceDoc, SourceRow } from "../domain/facts";
import type { NeuronConfig } from "../domain/config";

const GLOBAL = GLOBAL_DOCS[1]!.doc;
const c = {
  source: { origin: "https://docs.invalid", docPath: "/d/{id}", header: "x", keyEnv: "K" }, dir: ".dna/intents", code: { roots: ["src"], test: "\\.test\\.ts$" },
  docs: [{ topic: "dna", doc: "rules", layer: "rule" }, { topic: "principles-data", doc: GLOBAL }], owns: ["dna", "principles-data"], changelog: "log",
} as NonNullable<NeuronConfig["intent"]>;
const field = (name: string, type: "text" | "number" | "select" | "relation" = "text") => ({ name, type, required: false, unique: false, noDecrease: false });
const FIELDS = [field("id"), field("종류", "select"), field("판", "number"), field("한 줄"), field("상태", "select"), field("옮긴 곳"), field("구체화하는 원칙", "relation")];

function world() {
  const docs = {
    rules: { revision: 1, body: "", fields: FIELDS, rows: [{ id: "r1", title: "규칙 x", body: "글", revision: 3, values: { id: "rule:dna.x", 종류: "규칙", 판: 2 } }] },
    [GLOBAL]: { revision: 1, body: "", fields: FIELDS, rows: [{ id: "g1", title: "잃지 않는다", body: "다 쌓는다", revision: 1, values: { id: "principle:data.no-loss", 종류: "원칙", 판: 1 } }] },
    meta: { revision: 1, body: "", fields: FIELDS, rows: [] },
    log: { revision: 1, body: "", fields: [], rows: [] as SourceRow[] },
  } as Record<string, SourceDoc & { rows: SourceRow[] }> & Record<"rules" | "log", SourceDoc & { rows: SourceRow[] }>;
  const wrote: { op: string; id: string; v?: unknown }[] = [];
  let n = 0;
  const failLog = { on: false };
  const read: DocSource["read"] = async (id) => (docs[id] ? { ok: true, ...docs[id] } : { ok: false, cause: "missing", error: "없음" } as never);
  const writes: SourceWrites = {
    async add(db, row) {
      if (db === "log" && failLog.on) return { ok: false, error: "HTTP 500" };
      const id = `new${++n}`;
      docs[db]!.rows.push({ id, title: row.title, body: row.body ?? "", revision: 1, values: row.values as SourceRow["values"] });
      wrote.push({ op: "add", id: db, v: row });
      return { ok: true, id };
    },
    async set(id, values) { for (const d of Object.values(docs)) { const r = d.rows.find((x) => x.id === id); if (r) Object.assign(r, { values: { ...r.values, ...(values as object) } }); } wrote.push({ op: "values", id, v: values }); return { ok: true }; },
    async setText(id, t) { for (const d of Object.values(docs)) { const r = d.rows.find((x) => x.id === id); if (r) Object.assign(r, { ...(t.title ? { title: t.title } : {}), ...(t.body ? { body: t.body } : {}) }); } wrote.push({ op: "text", id, v: t }); return { ok: true }; },
    async addFields() { return { ok: true }; },
    async addDoc() { return { ok: true, id: "made" }; },
  };
  return { docs, wrote, failLog, p: { docs: { read } as DocSource, writes, approvals: { missing: "없는 것" } as Approvals | NoPhone } };
}

describe("의도 바꾸기", () => {
  it("처음 기록 뒤 고치기: 행을 먼저 고치고 전·뒤와 까닭이 든 기록을 남긴다. 기록과 원천이 맞는다", async () => {
    const w = world();
    expect((await seedLog(c, w.p.docs, w.p.writes, { why: "기록 시작" })).lines.join()).toMatch(/처음 기록 2개/);
    const r = await changeIntent(c, w.p, { op: "edit", id: "rule:dna.x", text: "새 글", attrs: { "한 줄": "짧게" } }, { why: "가람 2026-11-13 말", link: "https://a.b/1" });
    expect(r.ok).toBe(true);
    expect(w.wrote.map((x) => x.op)).toEqual(["add", "add", "text", "values", "add"]);
    expect(w.docs.rules.rows[0]!.values).toMatchObject({ 판: 3, "한 줄": "짧게" });
    const last = w.docs.log.rows.at(-1)!;
    expect(last.title).toBe("고치기 rule:dna.x 판 2→3");
    expect(last.body).toMatch(/## 전 \(판 2\)[\s\S]*## 뒤 \(판 3\)[\s\S]*새 글/);
    expect((await intentLog(c, w.p.docs)).lines.join("\n")).not.toMatch(/어긋난/);
  });
  it("전역 문서는 허락 글 없이 아무것도 쓰지 않는다. 그 의도의 허락 부탁에 허락한 글이면 쓴다", async () => {
    const w = world();
    await seedLog(c, w.p.docs, w.p.writes, { why: "시작" });
    const before = w.wrote.length;
    const no = await changeIntent(c, w.p, { op: "edit", id: "principle:data.no-loss", text: "더 쌓는다" }, { why: "w" });
    expect(no.ok).toBe(false);
    expect(w.wrote.length).toBe(before);
    const h = GLOBAL_APPROVERS[0]!;
    const asked = (from: string): Approvals => ({ read: async () => ({ ok: true, labels: { [h]: "가람", other: "다른 사람" }, messages: [{ seq: 3, from: "dna", kind: "ask", body: "[허락 부탁]\n무엇을: principle:data.no-loss 판 2", at: "t" }, { seq: 4, from, kind: "approval", body: "허락해요(허락 부탁 3)", at: "t2" }] }) });
    // 허락하는 사람(지금은 조직 값의 phone.owner)이 아닌 사람 번호의 approval로는 쓰지 않는다(설계 bade2e13 걸음 1)
    w.p.approvals = asked("other");
    const stranger = await changeIntent(c, w.p, { op: "edit", id: "principle:data.no-loss", text: "더 쌓는다" }, { why: "w", approval: "039eba465bc1e0b9b98b#4" });
    expect(stranger.ok).toBe(false);
    expect(stranger.lines.join()).toMatch(/다른 사람\(other\)이 썼어요/);
    expect(w.wrote.length).toBe(before);
    w.p.approvals = asked(h);
    const yes = await changeIntent(c, w.p, { op: "edit", id: "principle:data.no-loss", text: "더 쌓는다" }, { why: "w", approval: "039eba465bc1e0b9b98b#4" });
    expect(yes.ok).toBe(true);
    expect(w.docs.log.rows.at(-1)!.body).toMatch(/가람이 t2에 허락했어요/);
  });
  it("더하기는 주인인 원천에만, 관계는 가리킨 행 id로 쓴다", async () => {
    const w = world();
    await seedLog(c, w.p.docs, w.p.writes, { why: "시작" });
    expect((await changeIntent(c, w.p, { op: "add", topic: "spec", id: "rule:dna.z", title: "z" }, { why: "w" })).ok).toBe(false);
    const r = await changeIntent(c, w.p, { op: "add", topic: "dna", id: "rule:dna.y", title: "규칙 y", links: [{ relation: "구체화하는 원칙", to: "principle:data.no-loss" }] }, { why: "새 규칙" });
    expect(r.ok).toBe(true);
    expect(w.docs.rules.rows.at(-1)!.values).toMatchObject({ id: "rule:dna.y", 종류: "규칙", 판: 1, "구체화하는 원칙": ["g1"] });
  });
  it("쓴 뒤 바뀐 문서와 기록을 새로 읽어 기기 사본을 고친다(띄우는 길이 방금 쓴 것을 보게)", async () => {
    const w = world();
    await seedLog(c, w.p.docs, w.p.writes, { why: "시작" });
    const reads: { id: string; fresh?: boolean; after: number }[] = [];
    const inner = w.p.docs.read;
    const docs = { read: async (id: string, o?: { fresh?: boolean }) => { reads.push({ id, fresh: o?.fresh, after: w.wrote.length }); return inner(id, o); } } as DocSource;
    const before = w.wrote.length;
    expect((await changeIntent(c, { ...w.p, docs }, { op: "add", topic: "dna", id: "rule:dna.y", title: "규칙 y" }, { why: "새 규칙" })).ok).toBe(true);
    const afterWrite = reads.filter((r) => r.fresh && r.after > before + 1);
    expect(afterWrite.map((r) => r.id).sort()).toEqual(["log", "rules"]);
  });
  it("원천에 없는 속성 칸(적용 조건)은 쓰기 전에 명세대로 더하고 쓴다: dna fields는 고를 수 있는 칸을 더하지 않아 쓰는 길이 더한다", async () => {
    const w = world();
    await seedLog(c, w.p.docs, w.p.writes, { why: "시작" });
    const added: { db: string; names: string[] }[] = [];
    const inner = w.p.writes;
    const writes: SourceWrites = { ...inner, async addFields(db, fs) { added.push({ db, names: fs.map((f) => f.name) }); w.docs[db]!.fields = [...(w.docs[db]!.fields ?? []), ...fs.map((f) => field(f.name, f.type as "text"))]; return { ok: true }; } };
    const r = await changeIntent(c, { ...w.p, writes }, { op: "edit", id: "rule:dna.x", attrs: { "적용 조건": "orchard", "실리는 때": "부를 때" } }, { why: "역할 조건" });
    expect(r.ok).toBe(true);
    expect(added).toEqual([{ db: "rules", names: ["적용 조건", "실리는 때"] }]);
    expect(w.docs.rules.rows[0]!.values).toMatchObject({ 판: 3, "적용 조건": "orchard", "실리는 때": "부를 때" });
    expect(r.lines.join("\n")).toMatch(/쓰는 칸을 더했어요: 적용 조건·실리는 때/);
    // 칸을 못 더하면 행을 쓰지 않는다
    const w2 = world();
    await seedLog(c, w2.p.docs, w2.p.writes, { why: "시작" });
    const n = w2.wrote.length;
    const no = await changeIntent(c, { ...w2.p, writes: { ...w2.p.writes, async addFields() { return { ok: false, error: "HTTP 403" }; } } }, { op: "edit", id: "rule:dna.x", attrs: { "적용 조건": "orchard" } }, { why: "w" });
    expect(no.ok).toBe(false);
    expect(no.lines.join()).toMatch(/칸\(적용 조건\)을 더하지 못했어요.*HTTP 403/);
    expect(w2.wrote.length).toBe(n);
  });
  it("원천에 없는 관계 칸(구체화하는 원칙)도 쓰기 전에 명세대로 더하고 쓴다", async () => {
    const w = world();
    w.docs.rules.fields = FIELDS.filter((f) => f.name !== "구체화하는 원칙");
    await seedLog(c, w.p.docs, w.p.writes, { why: "시작" });
    const added: { db: string; names: string[] }[] = [];
    const writes: SourceWrites = { ...w.p.writes, async addFields(db, fs) { added.push({ db, names: fs.map((f) => f.name) }); w.docs[db]!.fields = [...(w.docs[db]!.fields ?? []), ...fs.map((f) => field(f.name, f.type as "relation"))]; return { ok: true }; } };
    const r = await changeIntent(c, { ...w.p, writes }, { op: "edit", id: "rule:dna.x", links: [{ relation: "구체화하는 원칙", to: "principle:data.no-loss" }] }, { why: "원칙 잇기" });
    expect(r.lines.join("\n")).toMatch(/쓰는 칸을 더했어요: 구체화하는 원칙/);
    expect(r.ok).toBe(true);
    expect(added).toEqual([{ db: "rules", names: ["구체화하는 원칙"] }]);
    expect(w.docs.rules.rows[0]!.values).toMatchObject({ 판: 3, "구체화하는 원칙": ["g1"] });
  });
  it("기록을 못 쓰면 남기려던 기록을 그대로 보여 주고 실패한다", async () => {
    const w = world();
    await seedLog(c, w.p.docs, w.p.writes, { why: "시작" });
    w.failLog.on = true;
    const r = await changeIntent(c, w.p, { op: "retire", id: "rule:dna.x" }, { why: "안 씀" });
    expect(r.ok).toBe(false);
    expect(r.lines.join("\n")).toMatch(/남기려던 기록[\s\S]*"지우기 rule:dna.x 판 2→3"/);
    w.failLog.on = false;
    expect((await intentLog(c, w.p.docs)).lines.join("\n")).toMatch(/기록 없이 바뀌었어요/);
  });
});

describe("바뀐 기록 만들기(intent log init)", () => {
  it("기록이 없으면 원천 포트로 .dna 아래 바뀐 기록 부분을 만든다: 프로젝트 DB 행이라 선언 없는 자리도 찾는다", async () => {
    const w = world();
    const source = memorySource();
    const r = await initLog({ ...c, changelog: undefined, home: "home" }, w.p.docs, w.p.writes, source, "review");
    expect(r.ok).toBe(true);
    const made = source.store.get(r.id!);
    expect(made).toMatchObject({ part: "changelog", topic: "changelog", name: "review" });
    expect(made!.fields.map((f) => f.name)).toEqual(expect.arrayContaining(PART_SCHEMAS.changelog.fields.map((f) => f.name)));
    // 선언에 적으라고 하지 않는다(정본은 프로젝트 DB 한 곳)
    expect(r.lines.join("\n")).not.toContain("선언");
  });
  it(".dna 자리나 원천 포트가 없으면 만들지 않고 실패한다", async () => {
    const w = world();
    expect((await initLog({ ...c, changelog: undefined, home: undefined }, w.p.docs, w.p.writes, memorySource(), "x")).ok).toBe(false);
    expect((await initLog({ ...c, changelog: undefined, home: "home" }, w.p.docs, w.p.writes, null, "x")).ok).toBe(false);
  });
  it("기록이 없을 때 의도 바꾸기의 안내는 선언 없는 자리에서도 되는 길(intent log init)만 말한다", async () => {
    const w = world();
    const r = await changeIntent({ ...c, changelog: undefined }, w.p, { op: "add", topic: "dna", id: "rule:dna.y", title: "y" }, { why: "시험" });
    expect(r).toEqual({ ok: false, lines: [NO_CHANGELOG] });
    expect(NO_CHANGELOG).toContain("intent log init");
    expect(NO_CHANGELOG).not.toContain("선언에 적어요");
  });
});

it("허락할 사람 본인이 화면에서 직접 바꾸면(direct) 전화 허락 없이 전역 문서를 쓰고, 기록에 누가 직접 바꿨는지 남는다", async () => {
  const w = world();
  await seedLog(c, w.p.docs, w.p.writes, { why: "시작" });
  const r = await changeIntent(c, w.p, { op: "edit", id: "principle:data.no-loss", text: "더 쌓는다" }, { why: "w", direct: { by: "가람", at: "2026-12-28T00:00:00Z" } });
  expect(r).toMatchObject({ ok: true });
  expect(w.docs.log.rows.at(-1)!.body).toContain("가람이 2026-12-28T00:00:00Z에 화면에서 직접 바꿨어요");
});
