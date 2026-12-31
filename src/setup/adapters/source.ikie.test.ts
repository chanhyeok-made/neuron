/**
 * 원천 포트(SourceStore) 계약(__fixtures__/store-contract)을 ikie 어댑터로 돌리고, ikie 어댑터만의 모양(프로젝트 DB 행·관계 칸·옛 .dna 옮기기)을 본다.
 * ikie는 바깥 없이 그 API 모양(문서·칸·하위 페이지)을 흉내 낸 가짜 포트 위에서 돌린다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { describe, expect, it } from "vitest";
import type { SourceField, SourceRow as IkieRow } from "../domain/facts";
import { PART_SCHEMAS } from "../domain/source-schema";
import type { DocSource } from "../ports";
import type { IkieApi, IkieFieldInput } from "./ikie-setup";
import { ikieSource } from "./ikie-source";
import { PART_LABELS, PLAIN_PARTS } from "./part-store";
import { sourceStoreContract } from "./__fixtures__/store-contract";

/** ikie API 흉내: 문서(제목·위 문서), 칸(이름으로 맞춤, 관계는 대상이 데이터베이스여야), 데이터베이스 아래 문서는 행 */
function fakeIkie() {
  type Doc = { title: string; body: string; parentId?: string; fields?: SourceField[]; values?: Record<string, unknown> };
  const docs = new Map<string, Doc>([["home", { title: ".dna", body: "" }]]);
  /** 관계 칸의 대상: "문서 id/칸 이름" → 가리키는 데이터베이스 id(null은 대상 없음) */
  const targets = new Map<string, string | null>();
  let n = 0;
  /** ikie처럼: 고유 칸(unique)의 값이 같은 데이터베이스의 다른 행과 겹치면 막는다 */
  const clash = (db: string, values: Readonly<Record<string, unknown>>, self?: string) => (docs.get(db)?.fields ?? []).some((f) => f.unique && values[f.name] !== undefined && [...docs].some(([id, x]) => id !== self && x.parentId === db && x.values?.[f.name] === values[f.name]));
  const write: IkieApi = {
    async calendars() { return { ok: true, calendars: [] }; },
    async createSpace() { return { ok: true, id: "space" }; },
    async createDoc(d) {
      if (d.parentId && d.values && clash(d.parentId, d.values)) return { ok: false, error: "field_invalid unique" };
      const id = `${(++n).toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`; docs.set(id, { title: d.title, body: d.body, ...(d.parentId ? { parentId: d.parentId } : {}), ...(d.values ? { values: { ...d.values } } : {}) }); return { ok: true, id }; },
    async saveFields(id, fields: readonly IkieFieldInput[]) {
      const d = docs.get(id);
      if (!d) return { ok: false, error: "not_found" };
      // ikie처럼: 행(아래 문서)이 있는데 그 값이 빈 필수 칸을 새로 두면 field_conflict
      if (fields.some((f) => f.required && [...docs.values()].some((x) => x.parentId === id && x.values?.[f.name] === undefined))) return { ok: false, error: "HTTP 422 field_conflict required" };
      for (const f of fields) {
        if (f.type === "relation" && f.target && !docs.get(f.target)?.fields) return { ok: false, error: "relation_target_not_database" };
        if (d.fields?.some((h) => h.name === f.name)) return { ok: false, error: "duplicate_name" };
        if (f.type === "relation") targets.set(`${id}/${f.name}`, f.target ?? null);
        (d.fields ??= []).push({ name: f.name, type: f.type, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease, ...(f.options ? { options: f.options.map((o) => o.name) } : {}) });
      }
      return { ok: true };
    },
    async addOptions(id, field, names) { const f = docs.get(id)?.fields?.find((x) => x.name === field); if (!f) return { ok: false, error: "not_found" }; Object.assign(f, { options: [...(f.options ?? []), ...names] }); return { ok: true }; },
    async setValues(id, values) { const d = docs.get(id); if (!d) return { ok: false, error: "not_found" }; if (d.parentId && clash(d.parentId, values, id)) return { ok: false, error: "field_invalid unique" }; d.values = { ...d.values, ...values }; return { ok: true }; },
  };
  const read: DocSource = {
    async read(id, opts) {
      const d = docs.get(id);
      if (!d) return { ok: false, error: "not_found" };
      const kids = [...docs].filter(([, c]) => c.parentId === id);
      const rows: IkieRow[] = kids.map(([rid, c]) => ({ id: rid, title: c.title, body: c.body, revision: 1, values: (c.values ?? {}) as IkieRow["values"] }));
      return { ok: true, revision: 1, title: d.title, body: d.body, ...(d.fields ? { fields: d.fields, ...(opts?.rows === false ? {} : { rows }) } : { children: kids.map(([k]) => k) }) };
    },
  };
  return { docs, targets, write, read };
}

sourceStoreContract([["ikie", () => { const f = fakeIkie(); return ikieSource({ home: "home" }, f.write, f.read); }, PLAIN_PARTS]]);

describe("ikie 어댑터만의 모양", () => {
  it("부분은 프로젝트 DB(.dna)의 행이면서 데이터베이스이고, 관계 칸은 관계 아닌 칸 뒤에 둔다", async () => {
    const f = fakeIkie();
    const s = ikieSource({ home: "home" }, f.write, f.read);
    const made = await s.provision(PART_SCHEMAS.rules, "demo", "rules");
    expect(made.ok).toBe(true);
    const doc = f.docs.get((made as { ref: string }).ref)!;
    expect([doc.title, doc.parentId, doc.values]).toEqual([`${PART_LABELS.rules} · demo`, "home", { 종류: PART_LABELS.rules, 이름: "rules" }]);
    expect(f.docs.get("home")!.fields?.map((x) => x.name)).toEqual(["종류", "이름", "할 일 줄", "뺀 까닭"]);
    expect(doc.fields?.some((x) => x.type === "relation")).toBe(true);
  });

  it("다른 부분을 가리키는 관계 칸은 그 부분의 자리를 가리키고, 그 부분이 없거나 여럿이면 분명히 실패한다", async () => {
    const f = fakeIkie();
    const s = ikieSource({ home: "home" }, f.write, f.read);
    const rules = await s.provision(PART_SCHEMAS.rules, "demo", "rules");
    if (!rules.ok) throw new Error(rules.error);
    // 규칙 부분은 스펙을 가리키는 칸(걸리는 개념)을 처음에 두지 않는다
    expect(f.targets.has(`${rules.ref}/걸리는 개념`)).toBe(false);
    const about = PART_SCHEMAS.rules.fields.filter((x) => x.name === "걸리는 개념");
    const none = await s.addFields(rules.ref, about);
    expect(none.ok ? "" : none.error).toContain("스펙 부분이 .dna 아래 없어요");
    const spec = await s.provision(PART_SCHEMAS.spec, "demo", "spec");
    if (!spec.ok) throw new Error(spec.error);
    expect(f.targets.get(`${spec.ref}/걸리는 개념`)).toBe(spec.ref);
    expect((await s.addFields(rules.ref, about)).ok).toBe(true);
    expect(f.targets.get(`${rules.ref}/걸리는 개념`)).toBe(spec.ref);
    expect(f.targets.get(`${rules.ref}/구체화하는 원칙`)).toBe(null);
    await s.provision(PART_SCHEMAS.spec, "again", "spec-again");
    const many = await s.addFields(rules.ref, PART_SCHEMAS.rules.fields.filter((x) => x.name === "기대는 규칙"));
    expect(many.ok ? "" : many.error).toContain("여럿이에요");
  });
});

describe("ikie 어댑터: 옛 .dna를 프로젝트 DB로 옮기기", () => {
  it("칸 없는 옛 .dna 아래 문서는 제목이 \"층 · 이름\"이어도 부분으로 짐작하지 않고 모두 loose다", async () => {
    const f = fakeIkie();
    f.docs.set("old", { title: `${PART_LABELS.rules} · demo`, body: "", parentId: "home", fields: [] });
    const got = await ikieSource({ home: "home" }, f.write, f.read).parts();
    expect(got.ok && [got.parts, got.loose]).toEqual([[], ["old"]]);
  });

  it("claim이 .dna에 칸을 두고 그 자리에 종류·사본 이름을 적으면, 그다음부터 부분으로 읽힌다", async () => {
    const f = fakeIkie();
    f.docs.set("old", { title: "아무 제목", body: "", parentId: "home", fields: [] });
    const s = ikieSource({ home: "home" }, f.write, f.read);
    expect((await s.claim("old", "spec", "series")).ok).toBe(true);
    f.docs.set("old2", { title: "또 다른", body: "", parentId: "home", fields: [] });
    expect((await s.claim("old2", "rules", "rules")).ok).toBe(true);
    expect((await s.claim("old2", "rules", "series")).ok).toBe(false);
    f.docs.delete("old2");
    const got = await s.parts();
    expect(got.ok && got.parts).toEqual([{ part: "spec", ref: "old", topic: "series", name: "아무 제목" }]);
  });

  it("종류나 사본 이름이 빈 행은 loose로 알린다", async () => {
    const f = fakeIkie();
    const s = ikieSource({ home: "home" }, f.write, f.read);
    await s.provision(PART_SCHEMAS.rules, "demo", "rules");
    f.docs.set("bare", { title: "그냥 문서", body: "", parentId: "home" });
    const got = await s.parts();
    expect(got.ok && got.loose).toEqual(["bare"]);
  });

  it("걷은 제보함 행이 남아 있어도 부분으로도 loose로도 알리지 않는다", async () => {
    const f = fakeIkie();
    const s = ikieSource({ home: "home" }, f.write, f.read);
    await s.provision(PART_SCHEMAS.rules, "demo", "rules");
    f.docs.set("inbox", { title: "제보 · demo", body: "", parentId: "home", fields: [], values: { 종류: "제보", 이름: "feedback" } });
    const got = await s.parts();
    expect(got.ok && [got.parts.map((p) => p.part), got.loose]).toEqual([["rules"], []]);
  });
});
