/**
 * 원천 포트(SourceStore) 계약 시험의 본문: 같은 시나리오를 어댑터마다 돌린다. 틀 시험(source.test.ts)이 틀의 어댑터로, 원천 구현의 구현 시험이 그 구현으로 부른다.
 * 새 원천은 자기 시험에서 이 함수를 불러 같은 계약을 지킨다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { describe, expect, it } from "vitest";
import { PART_IDS, PART_SCHEMAS, shapeProblems } from "../../domain/source-schema";
import type { SourceStore } from "../../domain/source-schema";

/** 어댑터 하나: 이름, 원천 포트를 짓는 함수, 데이터베이스가 아닌 그냥 문서로 그리는 부분 */
export type StoreAdapter = [string, () => SourceStore | Promise<SourceStore>, ReadonlySet<string>];

export function sourceStoreContract(adapters: StoreAdapter[]): void {
  describe.each(adapters)("원천 포트 계약: %s", (_name, make, plain) => {
    it("부분마다 스키마대로 만들면 읽은 칸이 스키마와 맞고(그냥 문서로 그리는 부분은 칸이 없다), 모두 부분으로 읽힌다", async () => {
      const s = await make();
      for (const part of PART_IDS) {
        const made = await s.provision(PART_SCHEMAS[part], "demo", part);
        expect(made.ok).toBe(true);
        const ref = (made as { ref: string }).ref;
        if (plain.has(part)) expect(await s.fields(ref)).toMatchObject({ ok: false });
        else {
          const got = await s.fields(ref);
          expect(got.ok && shapeProblems(PART_SCHEMAS[part], got.fields)).toEqual([]);
        }
      }
      const found = await s.parts();
      expect(found.ok && found.parts.map((p) => p.part).sort()).toEqual([...PART_IDS].sort());
    });

    it("빠진 칸만 더하고, 다시 더해도 같다", async () => {
      const s = await make();
      const made = await s.provision({ part: "memory", rows: "memory", fields: [{ name: "날짜", type: "date" }] }, "demo", "memory");
      const ref = (made as { ref: string }).ref;
      const first = await s.addFields(ref, PART_SCHEMAS.memory.fields.filter((f) => f.type !== "relation"));
      expect(first.ok && first.added).not.toContain("날짜");
      const again = await s.addFields(ref, PART_SCHEMAS.memory.fields.filter((f) => f.type !== "relation"));
      expect(again.ok && again.added).toEqual([]);
    });

    it("있는 칸의 빠진 선택지만 더한다(있는 선택지는 그대로)", async () => {
      const s = await make();
      const kind = PART_SCHEMAS.permissions.fields.find((f) => f.name === "종류")!;
      const ref = ((await s.provision({ part: "permissions", rows: "row", fields: [{ ...kind, options: ["허락"] }] }, "demo", "permissions")) as { ref: string }).ref;
      expect(await s.addFields(ref, [kind])).toMatchObject({ ok: true, added: ["종류"] });
      const got = await s.fields(ref);
      expect(got.ok && shapeProblems({ part: "permissions", rows: "row", fields: [kind] }, got.fields)).toEqual([]);
      expect(await s.addFields(ref, [kind])).toMatchObject({ ok: true, added: [] });
    });

    it("행을 더하면 그 행을 읽는다", async () => {
      const s = await make();
      const ref = ((await s.provision(PART_SCHEMAS.permissions, "demo", "permissions")) as { ref: string }).ref;
      const added = await s.add(ref, { title: "버튼이 안 눌려요", body: "글", values: { 규칙: "Bash(ls:*)", 종류: "허락" } });
      expect(added.ok).toBe(true);
      const rows = await s.rows(ref);
      expect(rows.ok && rows.rows.map((r) => [r.title, r.body])).toEqual([["버튼이 안 눌려요", "글"]]);
    });

    it("프로젝트 DB에서 부분을 찾는다: 종류와 사본 이름은 칸 값이라 제목과 상관없다", async () => {
      const s = await make();
      const a = ((await s.provision(PART_SCHEMAS.rules, "demo", "rules")) as { ref: string }).ref;
      const b = ((await s.provision(PART_SCHEMAS.spec, "demo", "series")) as { ref: string }).ref;
      const got = await s.parts();
      if (!got.ok) throw new Error(got.error);
      expect([...got.parts].map(({ part, ref, topic }) => ({ part, ref, topic })).sort((x, y) => x.part.localeCompare(y.part))).toEqual([{ part: "rules", ref: a, topic: "rules" }, { part: "spec", ref: b, topic: "series" }]);
      expect(got.loose).toEqual([]);
    });

    it("사본 이름은 프로젝트 안에서 겹치지 않는다", async () => {
      const s = await make();
      expect((await s.provision(PART_SCHEMAS.spec, "demo", "spec")).ok).toBe(true);
      expect((await s.provision(PART_SCHEMAS.spec, "demo", "spec")).ok).toBe(false);
    });

    it("부분 행에 뺀 까닭을 적으면 parts가 waived로 돌려주고, 지우면 빠진다(행은 남는다)", async () => {
      const s = await make();
      const ref = ((await s.provision(PART_SCHEMAS.worklog, "demo", "worklog")) as { ref: string }).ref;
      expect((await s.setWaived(ref, "도구를 꽂지 않는 자리 (허락: aaaaaaaaaaaaaaaaaaaa#3)")).ok).toBe(true);
      const got = await s.parts();
      expect(got.ok && got.parts.map(({ part, waived }) => ({ part, waived }))).toEqual([{ part: "worklog", waived: "도구를 꽂지 않는 자리 (허락: aaaaaaaaaaaaaaaaaaaa#3)" }]);
      expect((await s.setWaived(ref, null)).ok).toBe(true);
      const back = await s.parts();
      expect(back.ok && back.parts.map((p) => [p.part, p.waived])).toEqual([["worklog", undefined]]);
    });

    it("없는 부분은 까닭과 함께 실패한다(조용히 비지 않는다)", async () => {
      const s = await make();
      const r = await s.rows("없음");
      expect(r.ok).toBe(false);
    });
  });
}
