/**
 * 원천 포트(Source) 계약 시험의 본문: 같은 시나리오를 어댑터마다 돌린다. 틀 시험(source.test.ts)이 틀의 어댑터로, 원천 구현의 구현 시험이 그 구현으로 부른다.
 * 새 원천 종류는 자기 시험에서 이 함수를 불러 같은 계약을 지킨다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { describe, expect, it } from "vitest";
import { isSourceRef, type Source } from "../../../contracts/source";

/** 어댑터 하나: 원천 포트와 처음부터 있는 자리(home) */
export type Make = () => { source: Source; home: string } | Promise<{ source: Source; home: string }>;

/** 같은 계약: 어댑터 만드는 함수 하나를 받아 시나리오를 돈다. kind는 원천 종류(SOURCE_KINDS)의 어댑터인가(메모리 안 어댑터는 시험의 흉내라 종류가 아니다: 지은 id 모양을 보지 않는다) */
export function sourceContract(name: string, make: Make, kind: boolean) {
  describe(`원천 포트 계약: ${name}`, () => {
    /** 칸 둘(글·선택)이 있는 데이터베이스 하나 */
    const database = async (s: Source, home: string) => {
      const db = await s.addDoc(home, "규칙", "규칙 모음");
      if (!db.ok) throw new Error(db.error);
      const f = await s.addFields(db.id, [{ name: "id", type: "text", required: true }, { name: "상태", type: "select", options: ["씀", "안 씀"] }]);
      expect(f.ok).toBe(true);
      return db.id;
    };

    it("addDoc·addFields 뒤 읽으면 문서의 글과 칸이 있다", async () => {
      const { source, home } = await make();
      const db = await database(source, home);
      const d = await source.read(db, { fresh: true });
      expect(d.ok && d.body).toBe("규칙 모음");
      expect(d.ok && d.fields?.map((f) => [f.name, f.type, f.required])).toEqual([["id", "text", true], ["상태", "select", false]]);
      expect(d.ok && d.fields?.find((f) => f.name === "상태")?.options).toEqual(["씀", "안 씀"]);
      // 있는 칸에 선택지를 더하면 칸은 하나로 남는다
      expect((await source.addFields(db, [{ name: "상태", type: "select", options: ["씀", "옛"] }])).ok).toBe(true);
      const again = await source.read(db, { fresh: true });
      expect(again.ok && again.fields?.find((f) => f.name === "상태")?.options).toEqual(["씀", "안 씀", "옛"]);
    });

    it("add(쓰기와 넣기만) 뒤 rows·read가 행을 칸 이름으로 준다", async () => {
      const { source, home } = await make();
      const db = await database(source, home);
      const a = await source.add(db, { title: "하나", body: "첫 글", values: { id: "r.one", 상태: "씀" } });
      const b = await source.add(db, { title: "둘", values: { id: "r.two" } }, { appendOnly: true });
      expect(a.ok && b.ok && a.id !== b.id).toBe(true);
      const rows = await source.rows(db);
      expect(rows.ok && rows.rows.map((r) => [r.title, r.values["id"]])).toEqual([["하나", "r.one"], ["둘", "r.two"]]);
      const d = await source.read(db, { fresh: true });
      expect(d.ok && d.rows?.[0]).toMatchObject({ title: "하나", body: "첫 글", values: { id: "r.one", 상태: "씀" } });
      const row = await source.read(a.ok ? a.id : "", { fresh: true });
      expect(row.ok && [row.title, row.body, row.row?.["id"]]).toEqual(["하나", "첫 글", "r.one"]);
    });

    it("set은 준 칸만 바꾸고 다른 칸은 둔다", async () => {
      const { source, home } = await make();
      const db = await database(source, home);
      const a = await source.add(db, { title: "하나", values: { id: "r.one", 상태: "씀" } });
      if (!a.ok) throw new Error(a.error);
      expect((await source.set(a.id, { 상태: "안 씀" })).ok).toBe(true);
      const row = await source.read(a.id, { fresh: true });
      expect(row.ok && row.row).toMatchObject({ id: "r.one", 상태: "안 씀" });
    });

    it("setText는 읽은 판일 때만 바꾸고, 지난 판이면 실패한다", async () => {
      const { source, home } = await make();
      const db = await database(source, home);
      const a = await source.add(db, { title: "하나", body: "옛 글", values: { id: "r.one" } });
      if (!a.ok) throw new Error(a.error);
      const before = await source.read(a.id, { fresh: true });
      if (!before.ok) throw new Error(before.error);
      expect((await source.setText(a.id, { title: "새 하나", body: "새 글", revision: before.revision })).ok).toBe(true);
      const after = await source.read(a.id, { fresh: true });
      expect(after.ok && [after.title, after.body, after.revision > before.revision]).toEqual(["새 하나", "새 글", true]);
      const stale = await source.setText(a.id, { body: "늦은 글", revision: before.revision });
      expect(stale.ok).toBe(false);
      expect(!stale.ok && typeof stale.error).toBe("string");
      const kept = await source.read(a.id, { fresh: true });
      expect(kept.ok && kept.body).toBe("새 글");
    });

    it("append는 글 끝에 더한다", async () => {
      const { source, home } = await make();
      const db = await database(source, home);
      const a = await source.add(db, { title: "하나", body: "첫 글", values: { id: "r.one" } });
      if (!a.ok) throw new Error(a.error);
      expect((await source.append(a.id, "더한 글")).ok).toBe(true);
      const row = await source.read(a.id, { fresh: true });
      expect(row.ok && row.body.startsWith("첫 글") && row.body.endsWith("더한 글")).toBe(true);
    });

    // 선언에 옮겨 적는 원천 자리 id는 isSourceRef 한 곳이 거른다(contracts/source): 원천 종류가 지은 id가 그것을 지나지 못하면(예: SQL 정수 키) 여기서 막힌다.
    // 행의 짧은 이름은 id 앞 8자라(세션 메모리 bundle·--replaces) 앞 8자도 겹치지 않아야 한다
    if (kind) it("지은 id는 원천 자리 id 모양(isSourceRef)이고 앞 8자가 겹치지 않는다", async () => {
      const { source, home } = await make();
      const db = await database(source, home);
      const ids: string[] = [db];
      for (let i = 0; i < 20; i++) {
        const r = await source.add(db, { title: `행 ${i}`, values: { id: `r.${i}` } });
        if (!r.ok) throw new Error(r.error);
        ids.push(r.id);
      }
      const doc = await source.addDoc(home, "그냥 문서", "");
      if (!doc.ok) throw new Error(doc.error);
      ids.push(doc.id);
      expect(ids.filter((id) => !isSourceRef(id))).toEqual([]);
      expect(new Set(ids.map((id) => id.slice(0, 8))).size).toBe(ids.length);
    });

    it("없는 자리는 읽기·쓰기 모두 { ok: false, error }로 실패한다(던지지 않는다)", async () => {
      const { source } = await make();
      for (const r of [await source.read("nope"), await source.rows("nope"), await source.set("nope", { id: "x" }), await source.append("nope", "x"), await source.add("nope", { title: "x" }), await source.addDoc("nope", "x", "")]) {
        expect(r.ok).toBe(false);
        expect(!r.ok && typeof r.error).toBe("string");
      }
    });
  });
}
