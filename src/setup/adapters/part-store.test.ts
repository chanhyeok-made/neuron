/** 이 키가 받은 문서마다 위 문서와 부분 종류(seenDocs): 대상의 .dna는 읽지 않고 받은 문서만 읽는다 */
import { describe, expect, it } from "vitest";
import type { DocSource } from "../ports";
import { PART_SCHEMAS } from "../domain/source-schema";
import { partStore, type PartWrites, seenDocs, seenUnder } from "./part-store";

describe("seenDocs", () => {
  it("받은 문서마다 칸만 읽어 위 문서와 종류·이름을 내고, 못 읽은 문서는 있는 것만", async () => {
    const read: string[] = [];
    const src: DocSource = {
      // 자리 전체 권한(캘린더 c)은 받은 문서가 아니라 읽지 않는다
      whoami: async () => ({ ok: true, key: { grants: [{ ref: "c", name: "캘린더", can: ["read"] }, { ref: "r", name: "규칙 · mb", can: ["read"], doc: true }, { ref: "m", can: ["read"], doc: true }, { ref: "x", can: ["read"], doc: true }] } }),
      read: async (id, opts) => {
        read.push(`${id}${opts?.rows === false ? " 칸만" : ""}`);
        if (id === "r") return { ok: true, body: "", revision: 1, parent: "HM", row: { 종류: "규칙", 이름: "mb" } };
        if (id === "m") return { ok: true, body: "", revision: 1, title: "메모리 · mb", parent: "HM", row: { 종류: "메모리", 이름: "mb" } };
        return { ok: false, error: "HTTP 403", cause: "auth" };
      },
    };
    expect(await seenDocs(src)).toEqual({ ok: true, docs: [
      { id: "r", access: "read", title: "규칙 · mb", parent: "HM", part: "rules", topic: "mb" },
      { id: "m", access: "read", title: "메모리 · mb", parent: "HM", part: "memory", topic: "mb" },
      { id: "x", access: "read" },
    ] });
    expect(read).toEqual(["r 칸만", "m 칸만", "x 칸만"]);
  });
  it("키 권한을 원천이 주지 않으면 짐작하지 않고 실패한다", async () => {
    expect(await seenDocs({ read: async () => ({ ok: false, error: "x" }) })).toMatchObject({ ok: false });
    // 답은 왔는데 어댑터가 모르는 값이 있으면 그 까닭 그대로 실패한다
    expect(await seenDocs({ read: async () => ({ ok: false, error: "x" }), whoami: async () => ({ ok: false, error: "모르는 권한 값" }) })).toEqual({ ok: false, error: "모르는 권한 값" });
  });
});

describe("seenUnder", () => {
  it("위 문서마다 행을 읽어 종류·이름·쓸 수 있나를 내고, 못 읽은 위 문서는 빠진다", async () => {
    const read: string[] = [];
    const src: DocSource = {
      read: async (id, opts) => {
        read.push(`${id}${opts?.rows ? " 행" : ""}`);
        if (id === "HM") return { ok: true, body: "", revision: 1, rows: [
          { id: "r", title: "규칙 · mb", body: "", revision: 1, values: { 종류: "규칙", 이름: "mb" } },
          { id: "m", title: "", body: "", revision: 1, values: { 종류: "메모리", 이름: "" } },
        ] };
        return { ok: false, error: "HTTP 404", cause: "missing" };
      },
    };
    expect(await seenUnder(src, ["HM", "HX", "HM"], async (id) => id === "m")).toEqual({ ok: true, byKey: false, docs: [
      { id: "r", access: "read", title: "규칙 · mb", parent: "HM", part: "rules", topic: "mb" },
      { id: "m", access: "write", title: "m", parent: "HM", part: "memory" },
    ] });
    expect(read).toEqual(["HM 행", "HX 행"]);
  });
});

describe("partStore 행 종류", () => {
  it("부분을 세우면 .dna는 문서(doc)를 행으로, 규칙 부분은 의도(intent)를 행으로 하는 데이터베이스가 되도록 칸 더하기에 행 종류를 싣는다", async () => {
    const saved: string[] = [];
    const write: PartWrites = {
      addRow: async () => ({ ok: true, id: "R" }),
      setValues: async () => ({ ok: true }),
      saveFields: async (ref, _f, _t, rows) => { saved.push(`${ref} ${rows}`); return { ok: true }; },
      addOptions: async () => ({ ok: true }),
    } as PartWrites;
    const read: DocSource = { read: async () => ({ ok: true, body: "", revision: 1, fields: [] }) };
    expect(await partStore({ home: "HM" }, write, read).provision(PART_SCHEMAS.rules, "x", "x")).toMatchObject({ ok: true, ref: "R" });
    expect([...new Set(saved)]).toEqual(["HM doc", "R intent"]);
  });
});
