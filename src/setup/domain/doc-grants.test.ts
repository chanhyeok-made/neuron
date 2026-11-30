/** @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 */
import { describe, expect, it } from "vitest";
import { changedGrants, declaredWants, grantsChangeRow, grantsOf, grantsText, withGrants } from "./doc-grants";

const A = "bcaae1db-8261-494f-8c9a-d3bcc3fc3a37";
const B = "f5fcd79a-bac5-4656-87e4-97ab3c0f147c";

describe("받는 문서(목록 칸 → 키 몸)", () => {
  it("줄·쉼표·빈칸으로 가른 <문서 id>:<동작>을 읽고, 글로 되돌리면 같다", () => {
    const g = grantsOf(`${A}:read\n${B}:tail`);
    expect(g).toEqual({ ok: true, grants: [{ id: A, access: "read" }, { id: B, access: "tail" }] });
    expect(grantsOf(`${A}:read, ${B}:tail`)).toEqual(g);
    expect(grantsOf(grantsText(g.ok ? g.grants : []))).toEqual(g);
    expect(grantsOf("  \n")).toEqual({ ok: true, grants: [] });
  });
  it("모르는 동작·모양·겹친 문서는 짐작하지 않고 실패한다", () => {
    expect(grantsOf(`${A}:own`)).toMatchObject({ ok: false, error: expect.stringContaining("own") });
    expect(grantsOf(A)).toMatchObject({ ok: false });
    expect(grantsOf(`${A}:read ${A}:write`)).toMatchObject({ ok: false, error: expect.stringContaining("두 번") });
  });
  it("칸 바꾸기: 그 프로젝트 자리는 제 칸을 넓히지 못하고, 틀린 줄이면 아무것도 바꾸지 않으며, 같으면 same", () => {
    const t = { id: "S", name: "helper", home: "H", grants: [{ id: A, access: "read" as const }] };
    expect(changedGrants("S", t, [`${B}:tail`])).toMatchObject({ ok: false, error: expect.stringContaining("스스로") });
    expect(changedGrants("D", t, [`${B}:bad`])).toMatchObject({ ok: false, error: expect.stringContaining("아무것도") });
    expect(changedGrants("D", t, [`${A}:read`])).toEqual({ ok: true, grants: [{ id: A, access: "read" }], same: true });
    expect(changedGrants("D", t, [`${A}:read`, `${B}:tail`])).toMatchObject({ ok: true, same: false });
    expect(changedGrants("D", t, [])).toEqual({ ok: true, grants: [], same: false });
    expect(changedGrants("D", { ...t, grantsError: "x" }, [`${A}:read`])).toMatchObject({ ok: false });
  });
  it("바람에 dna 말(Can)로 더한다. 바람에 이미 있는 문서를 다시 주면 실패한다", () => {
    const wants = [{ ref: "L", name: "읽는 프로젝트", can: ["read"] as const, doc: true as const }, { ref: "F", name: "제보함", can: ["add"] as const, doc: true as const }, { ref: "S", name: "집", can: ["read", "write"] as const }];
    expect(withGrants(wants, [{ id: B, access: "tail" }, { id: A, access: "write" }, { id: "S", access: "read" }])).toEqual({ ok: true, wants: [...wants, { ref: B, name: "받는 문서", can: ["tail"], doc: true }, { ref: A, name: "받는 문서", can: ["read", "add", "write"], doc: true }, { ref: "S", name: "받는 문서", can: ["read"], doc: true }] });
    expect(withGrants(wants, [{ id: "F", access: "write" }])).toMatchObject({ ok: false, error: expect.stringContaining("F") });
  });

  it("자리 줄: 키 모양 밖의 자리 권한은 자리·왜·허락과 함께 읽고, 글로 되돌리면 같다", () => {
    const text = `${A}:items; 자리=캘린더; 왜=사람이 남김; 허락=751d164e83e37c0be961#22\n${B}:read-docs; 자리=공간; 왜=읽기만; 허락=751d164e83e37c0be961#22`;
    const g = grantsOf(text);
    expect(g).toEqual({ ok: true, grants: [
      { id: A, access: "items", at: "calendar", why: "사람이 남김", approval: "751d164e83e37c0be961#22" },
      { id: B, access: "read-docs", at: "space", why: "읽기만", approval: "751d164e83e37c0be961#22" },
    ] });
    expect(grantsText(g.ok ? g.grants : [])).toBe(text);
    expect(grantsOf(`${A}:write; 왜=선 문서`)).toEqual({ ok: true, grants: [{ id: A, access: "write", why: "선 문서" }] });
  });
  it("자리 줄은 왜·허락이 없거나 자리·동작·칸·허락 모양을 모르면 실패한다", () => {
    expect(grantsOf(`${A}:read; 자리=공간; 허락=751d164e83e37c0be961#22`)).toMatchObject({ ok: false, error: expect.stringContaining("왜=") });
    expect(grantsOf(`${A}:read; 자리=공간; 왜=x`)).toMatchObject({ ok: false, error: expect.stringContaining("허락=") });
    expect(grantsOf(`${A}:read; 자리=폴더; 왜=x; 허락=751d164e83e37c0be961#22`)).toMatchObject({ ok: false, error: expect.stringContaining("폴더") });
    expect(grantsOf(`${A}:append; 자리=공간; 왜=x; 허락=751d164e83e37c0be961#22`)).toMatchObject({ ok: false, error: expect.stringContaining("append") });
    expect(grantsOf(`${A}:items; 왜=x`)).toMatchObject({ ok: false, error: expect.stringContaining("items") });
    expect(grantsOf(`${A}:read; 자리=공간; 왜=x; 허락=751d#22`)).toMatchObject({ ok: false, error: expect.stringContaining("751d#22") });
    expect(grantsOf(`${A}:read; 누가=x`)).toMatchObject({ ok: false, error: expect.stringContaining("누가") });
  });
  it("자리 줄은 그 자리의 바람(공간이면 space, 일부 쓰기면 part)이 되고, 모양 검사가 더 바랄 것은 자리 줄만이다", () => {
    const at = (access: string, where: "calendar" | "space") => ({ id: A, access, at: where, why: "x", approval: "751d164e83e37c0be961#22" }) as never;
    expect(declaredWants([at("items", "calendar")])).toEqual([{ ref: A, name: "선언한 권한", can: ["read", "write"], part: "items" }]);
    expect(declaredWants([at("docs", "space")])).toEqual([{ ref: A, name: "선언한 권한", can: ["read", "write"], space: true, part: "docs" }]);
    expect(declaredWants([at("read-docs", "space")])).toEqual([{ ref: A, name: "선언한 권한", can: ["read"], space: true, part: "docs" }]);
    expect(declaredWants([at("read", "space")])).toEqual([{ ref: A, name: "선언한 권한", can: ["read"], space: true }]);
    expect(declaredWants([at("write", "space")])).toEqual([{ ref: A, name: "선언한 권한", can: ["read", "write"], space: true }]);
    expect(declaredWants([{ id: B, access: "write" }])).toEqual([]);
    expect(withGrants([{ ref: A, name: "집", can: ["read"] }], [at("read", "space")])).toMatchObject({ ok: false });
    expect(withGrants([{ ref: A, name: "읽는 문서", can: ["read"], doc: true }], [at("read", "space")])).toMatchObject({ ok: true });
  });
  it("키 몫 줄(공간 만들기·만든 공간): 머리 말로 읽고 글로 되돌리면 같고, 바람은 scope, 모양 검사는 견주지 않는다", () => {
    const text = `공간 만들기:write; 왜=새 번호 공간; 허락=751d164e83e37c0be961#22\n만든 공간:read-docs; 왜=만든 공간 보기; 허락=751d164e83e37c0be961#22`;
    const g = grantsOf(text);
    expect(g).toEqual({ ok: true, grants: [
      { id: "공간 만들기", access: "write", at: "new", why: "새 번호 공간", approval: "751d164e83e37c0be961#22" },
      { id: "만든 공간", access: "read-docs", at: "made", why: "만든 공간 보기", approval: "751d164e83e37c0be961#22" },
    ] });
    if (!g.ok) throw new Error(g.error);
    expect(grantsText(g.grants)).toBe(text);
    expect(withGrants([], g.grants)).toEqual({ ok: true, wants: [
      { ref: "공간 만들기", name: "선언한 권한", can: ["read", "write"], scope: "new" },
      { ref: "만든 공간", name: "선언한 권한", can: ["read"], scope: "made", part: "docs" },
    ] });
    expect(declaredWants(g.grants)).toEqual([]);
  });
  it("키 몫 줄은 왜·허락이 없거나, 자리=를 적거나, 만든 공간에 글 읽기 밖의 동작을 주면 실패한다", () => {
    expect(grantsOf("공간 만들기:write")).toMatchObject({ ok: false, error: expect.stringContaining("왜=") });
    expect(grantsOf("공간 만들기:write; 왜=x")).toMatchObject({ ok: false, error: expect.stringContaining("허락=") });
    expect(grantsOf("공간 만들기:write; 자리=공간; 왜=x; 허락=751d164e83e37c0be961#22")).toMatchObject({ ok: false, error: expect.stringContaining("자리=") });
    expect(grantsOf("만든 공간:read; 왜=x; 허락=751d164e83e37c0be961#22")).toMatchObject({ ok: false, error: expect.stringContaining("read-docs") });
    expect(grantsOf("공간 만들기:write; 왜=x; 허락=751d164e83e37c0be961#22\n공간 만들기:docs; 왜=y; 허락=751d164e83e37c0be961#22")).toMatchObject({ ok: false, error: expect.stringContaining("두 번") });
  });
  it("칸 바꿈의 바뀐 기록 행: 까닭이 있어야 하고, 판은 그 칸의 앞 기록 + 1, 처음이면 더하기 그 뒤는 고치기", () => {
    const p = { id: "S", name: "helper" };
    const before = [{ id: A, access: "read" as const }];
    const after = [{ id: A, access: "write" as const }];
    expect(grantsChangeRow(p, "L", before, after, [], { why: " " })).toMatchObject({ ok: false, error: expect.stringContaining("--why") });
    expect(grantsChangeRow(p, "L", before, after, [], { why: "x", approval: "nope" })).toMatchObject({ ok: false, error: expect.stringContaining("nope") });
    const first = grantsChangeRow(p, "L", before, after, [], { why: "넓힘", approval: "751d164e83e37c0be961#22", by: "dna" });
    expect(first).toMatchObject({ ok: true, row: { title: "더하기 목록:S/받는 문서 판 1", values: { 의도: "목록:S/받는 문서", 바뀜: "더하기", 판: 1, 원천: "L", 까닭: "넓힘", 허락: "751d164e83e37c0be961#22", 누가: "dna" } } });
    if (first.ok) {
      expect(first.row.body).toContain(`${A}:read`);
      expect(first.row.body).toContain(`${A}:write`);
      expect(first.row.body).toContain("전화 대화 751d164e83e37c0be961 차례 22");
    }
    const prior = [{ intent: "목록:S/받는 문서", op: "add" as const, rev: 1, print: "p", doc: "L", why: "x" }, { intent: "목록:T/받는 문서", op: "add" as const, rev: 4, print: "p", doc: "L", why: "x" }];
    expect(grantsChangeRow(p, "L", after, [], prior, { why: "비움" })).toMatchObject({ ok: true, row: { title: "고치기 목록:S/받는 문서 판 1→2", values: { 판: 2, 바뀜: "고치기" } } });
  });
});
