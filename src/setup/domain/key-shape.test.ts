// @intent rule:neuron.one-click@1 principle:code.same-check@1
import { describe, expect, it } from "vitest";
import type { KeyView } from "./source-schema";
import { keyCheckSay, keyShapeGaps, keySpaceOf, keyWants, repoKeyOrder, repoKeyWants, setupKeyOrder, standingKeyOrder, inheritedWork } from "./key-shape";

const dna = { proposals: "dna-cal", proposalsPart: false, inbox: "dna-inbox", projects: "dna-projects" };
/** 만든 키 권한(repoKeyOrder)대로 받은 키의 모습: 원천 어댑터가 권한을 이렇게 옮긴다(그 어댑터의 키 시험) */
const minted = (work: string, space: string): KeyView => ({
  name: "x 원천 키", home: { id: space, name: "x" },
  grants: [{ ref: work, name: work, can: ["read", "write"] }, { ref: dna.proposals, name: "DNA", can: ["add"] }, { ref: space, name: "x", can: ["read", "write"] }, { ref: dna.inbox, can: ["add"], doc: true }, { ref: dna.projects, can: ["read"], doc: true }],
});
const gaps = (e: Parameters<typeof keyWants>[0], k: KeyView) => keyShapeGaps(keyWants(e), k);

describe("저장소 키 모양", () => {
  it("이 모양대로 만든 키는 check가 보는 모양과 맞는다(만들 때와 볼 때가 한 모양)", () => {
    expect(gaps({ space: "x", work: "work-space", places: dna }, minted("work-space", "x"))).toEqual({ missing: [], extra: [] });
  });

  it("바라는 권한은 dna 부분 이름으로: 제품 공간·작업 캘린더 쓰기, 제안함 넣기, 제보함 넣기, 프로젝트 목록 읽기(owner는 제안함 쓰기가 넘치지 않을 뿐)", () => {
    expect(keyWants({ space: "x", work: "w", places: dna })).toEqual([
      { ref: "x", name: "제품 공간", can: ["write"] },
      { ref: "w", name: "작업 캘린더", can: ["write"], wide: true },
      { ref: "dna-cal", name: "제안함", can: ["add"] },
      { ref: "dna-inbox", name: "제보함", can: ["add"], may: ["write"], doc: true },
      { ref: "dna-projects", name: "프로젝트 목록", can: ["read"], doc: true },
    ]);
    expect(keyWants({ space: "dna", places: dna, owner: true })).toEqual([{ ref: "dna", name: "제품 공간", can: ["write"] }, { ref: "dna-cal", name: "제안함", can: [], may: ["write"] }]);
  });

  it("넣기 자리가 정본에만 있는 집(addsOffKey): 제안함·제보함 넣기를 바라지 않아, 그 넣기가 없는 키도 빠진 것이 없다", () => {
    const off = { ...dna, addsOffKey: true as const };
    expect(repoKeyWants(undefined, off).map((w) => w.name)).toEqual(["프로젝트 목록"]);
    const k: KeyView = { name: "x", home: { id: "x", name: "x" }, grants: [{ ref: "x", can: ["read", "write"] }, { ref: dna.projects, can: ["read"], doc: true }] };
    expect(gaps({ space: "x", places: off }, k)).toEqual({ missing: [], extra: [] });
  });

  it("다른 저장소의 키: 제품 공간 쓰기와 dna 몫이 빠지고 남의 공간 쓰기가 넘친다", () => {
    const other: KeyView = { name: "acme-dna 쓰기", home: { id: "dna", name: "DNA" }, grants: [{ ref: "dna-cal", name: "DNA", can: ["read", "write"] }, { ref: "dna", name: "DNA 공간", can: ["read", "write"] }] };
    const g = gaps({ space: "shoebox", places: dna }, other);
    expect(g.missing).toEqual(["제품 공간(shoebox) 쓰기", "제안함(DNA) 넣기", "제보함(dna-inbox) 넣기", "프로젝트 목록(dna-projects) 읽기"]);
    expect(g.extra).toEqual(["DNA 쓰기", "DNA 공간 쓰기"]);
  });

  it("프로젝트 목록 읽기가 없는 키는 빠진 것이다(세션이 프로젝트 id로 서지 못한다)", () => {
    const k = minted("work", "x");
    expect(repoKeyWants("work", dna)).toContainEqual({ ref: "dna-projects", name: "프로젝트 목록", can: ["read"], doc: true });
    expect(gaps({ space: "x", work: "work", places: dna }, { ...k, grants: k.grants.filter((g) => g.ref !== "dna-projects") }).missing).toEqual(["프로젝트 목록(dna-projects) 읽기"]);
  });

  it("남의 자리 쓰기는 넘치는 것(일부만 쓰는 것도), 읽기는 넘쳐도 알리지 않는다", () => {
    const k = minted("work", "x");
    const g = gaps({ space: "x", work: "work", places: dna }, { ...k, grants: [...k.grants, { ref: "vaultly", name: "vaultly", can: ["read", "write"] }, { ref: "half", name: "반", can: ["write"], part: true }, { ref: "main", name: "main", can: ["read"] }] });
    expect(g).toEqual({ missing: [], extra: ["vaultly 쓰기", "반 쓰기"] });
  });

  it("넘치는 읽기: 넣기만 바란 제안함을 읽거나 닫힌 자리(dna 공간)를 읽는 옛 키를 알린다. 다른 자리 읽기·쓰기를 바란 자리 읽기·문서 권한은 알리지 않는다", () => {
    const k = minted("work", "x");
    const shut = [{ ref: "dna-space", name: "dna 공간" }];
    const old: KeyView = { ...k, grants: [...k.grants.map((g) => (g.ref === dna.proposals ? { ...g, can: ["read", "add"] as const } : g)), { ref: "dna-space", name: "DNA", can: ["read"] }, { ref: "main", can: ["read"] }, { ref: "dna-space", can: ["read"], doc: true }] } as KeyView;
    expect(keyShapeGaps(keyWants({ space: "x", work: "work", places: dna }), old, shut)).toEqual({ missing: [], extra: [], overread: { shut: ["dna 공간(DNA) 읽기"], wanted: ["제안함(DNA) 읽기"] } });
    expect(keyShapeGaps(keyWants({ space: "x", work: "work", places: dna }), k, shut)).toEqual({ missing: [], extra: [] });
  });

  it("넘치는 읽기 글: dna 공간 읽기는 지금 다시 받으라 하고, 제안함 읽기만이면 다음에 받을 때 좁아진다고 갈라 말한다", () => {
    const now = keyCheckSay("키", "x", { missing: [], extra: [], overread: { shut: ["dna 공간(DNA) 읽기"], wanted: [] } });
    expect(now).toMatchObject({ ok: true, lines: [expect.stringContaining("달라요"), expect.stringContaining("이 자리는 지금"), expect.any(String)] });
    const later = keyCheckSay("키", "x", { missing: [], extra: [], overread: { shut: [], wanted: ["제안함(DNA) 읽기"] } });
    expect(later.lines[1]).toContain("다음에 키를 받을 때 좁아져요");
    expect(later.lines.join("\n")).not.toContain("이 자리는 지금");
  });

  it("일부만 쓰는 쓰기(part)는 바라는 쓰기를 채우지 않는다", () => {
    const k = minted("work", "x");
    const g = gaps({ space: "x", work: "work", places: dna }, { ...k, grants: k.grants.map((x) => (x.ref === "x" ? { ...x, part: true as const } : x)) });
    expect(g).toEqual({ missing: ["제품 공간(x) 쓰기"], missingAt: ["제품 공간"], extra: [] });
  });

  it("dna 자신(owner)은 제안함 쓰기가 맞고 제보함 넣기를 바라지 않는다. 제품 공간 항목이 읽기면 빠진 것이다", () => {
    // 공간의 항목이 읽기(문서만 쓰기)면 원천 어댑터가 일부만 쓰기(part)로 옮긴다
    const self: KeyView = { home: { id: "dna", name: "DNA" }, grants: [{ ref: "dna-cal", name: "DNA", can: ["read", "write"] }, { ref: "dna", name: "DNA", can: ["read", "write"], part: true }] };
    expect(gaps({ space: "dna", places: dna, owner: true }, self)).toEqual({ missing: ["제품 공간(DNA) 쓰기"], missingAt: ["제품 공간"], extra: [] });
  });

  it("키의 공간은 원천 어댑터가 고른 home(고르지 못했으면 없음)", () => {
    expect(keySpaceOf(minted("w", "x"))).toBe("x");
    expect(keySpaceOf({ grants: [{ ref: "a", can: ["write"] }, { ref: "b", can: ["write"] }] })).toBeUndefined();
  });

  it("모든 자리 쓰기는 작업 캘린더 쓰기를 덮고(제품 공간은 덮지 않는다), 넘치는 것으로 알린다", () => {
    const k = minted("work", "x");
    const all = { ref: "*", name: "모든 캘린더", can: ["read", "write"] as const };
    expect(gaps({ space: "x", work: "work", places: dna }, { ...k, grants: [all, ...k.grants.filter((x) => x.ref !== "work")] })).toEqual({ missing: [], extra: ["모든 캘린더 쓰기"] });
    expect(gaps({ space: "x", work: "work", places: dna }, { ...k, grants: [all, ...k.grants.filter((x) => x.ref !== "x")] }).missing).toEqual(["제품 공간(x) 쓰기"]);
  });
});

describe("키 주문(원천 종류를 모른다)", () => {
  it("프로젝트 키는 새 집 쓰기와 같은 바람(repoKeyWants), 작업 캘린더는 할 일 줄을 쓸 때만", () => {
    expect(repoKeyOrder("x 원천 키", "x", 365, "work", dna)).toEqual({ name: "x 원천 키", homeName: "x", days: 365, home: ["write"], wants: repoKeyWants("work", dna) });
    expect(repoKeyWants(undefined, dna).map((w) => w.ref)).toEqual(["dna-cal", "dna-inbox", "dna-projects"]);
  });
  it("설정 키는 만들 키를 품고, 프로젝트 목록에 행을 더할 읽기·쓰기를 더 갖는다", () => {
    expect(setupKeyOrder("work", dna)).toEqual({ child: { home: ["write"], wants: repoKeyWants("work", dna) }, also: [{ ref: "dna-projects", name: "프로젝트 목록", can: ["read", "write"], doc: true }] });
  });
  it("선 프로젝트 키는 선 공간 하나에 쓰고, 남의 규칙 읽기를 문서 하나씩 더한다", () => {
    const o = standingKeyOrder("x", "work-space", dna, [{ id: "m-rules" }]);
    expect(o).toEqual({ home: "x", homeCan: ["write"], wants: [...repoKeyWants("work-space", dna), { ref: "m-rules", name: "읽는 프로젝트", can: ["read"], doc: true }] });
  });
});

describe("이어받을 작업 캘린더(inheritedWork)", () => {
  const now = minted("work-space", "x");
  it("선언이 말하면 그것, 할 일 줄을 쓰지 않으면 없음", () => {
    expect(inheritedWork("decl", true, now, dna)).toEqual({ ok: true, work: "decl" });
    expect(inheritedWork(undefined, false, now, dna)).toEqual({ ok: true, work: undefined });
  });
  it("선언 없는 자리는 지금 키가 쓰는 캘린더 하나를 이어받는다(DNA 캘린더는 빼고): 갈아도 작업 캘린더를 잃지 않는다", () => {
    expect(inheritedWork(undefined, true, now, dna)).toEqual({ ok: true, work: "work-space" });
  });
  it("쓰는 캘린더가 없거나 둘이면 짐작하지 않고 실패한다", () => {
    const none: KeyView = { ...now, grants: now.grants.filter((g) => g.ref !== "work-space") };
    const two: KeyView = { ...now, grants: [...now.grants, { ref: "other", name: "other", can: ["read", "write"] }] };
    // 문서 하나에 걸린 쓰기·일부만 쓰기는 캘린더가 아니다
    const docs: KeyView = { ...now, grants: [...now.grants, { ref: "d", can: ["write"], doc: true }, { ref: "p", can: ["write"], part: true }] };
    expect(inheritedWork(undefined, true, docs, dna)).toEqual({ ok: true, work: "work-space" });
    expect(inheritedWork(undefined, true, none, dna)).toMatchObject({ ok: false });
    expect(inheritedWork(undefined, true, two, dna)).toMatchObject({ ok: false, error: expect.stringContaining("2개") });
    expect(inheritedWork(undefined, true, undefined, dna)).toMatchObject({ ok: false });
  });
});

describe("키 모양 보기(project-key check, 선언 없는 자리도)", () => {
  it("빠진 것이 없으면 맞다고, 있으면 다르다고 하고 종료를 가른다. 개인 문서 쓰기는 모양에 없다고 늘 밝힌다", () => {
    const ok = keyCheckSay("원천 키 K", "sp", { missing: [], extra: [] });
    expect(ok.ok).toBe(true);
    expect(ok.lines[0]).toContain("맞아요");
    expect(ok.lines.join("\n")).toContain("spaceId");
    const bad = keyCheckSay("원천 키 K", "sp", { missing: ["제안함(DNA) 넣기"], extra: ["모든 캘린더 쓰기"] });
    expect(bad.ok).toBe(false);
    expect(bad.lines.join("\n")).toMatch(/빠진 것: 제안함\(DNA\) 넣기[\s\S]*넘치는 것\(알리기만\): 모든 캘린더 쓰기/);
    // 넘치는 것만이면 막지 않는다(check와 같다)
    expect(keyCheckSay("K", "sp", { missing: [], extra: ["x"] }).ok).toBe(true);
  });
});
