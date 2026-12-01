/**
 * 원천 종류 고르기(틀): 깐 구현 없이, 시험이 지은 표만으로 돈다. 표에 기본 종류가 없으면 kind를 비운 선언은 짐작하지 않고 멈추고,
 * 표에 없는 종류도 멈춘다. 고르는 함수는 어느 종류도 이름으로 부르지 않는다(우리 층의 조립 지점 src/our/sources.ts가 표를 준다)
 * @intent rule:dna.abstract-first@1 principle:data.fail-loudly@1 principle:code.one-engine@1
 */
import { describe, expect, it } from "vitest";
import type { InstalledSourceKind, KeyProbe, SourceKind, SourceWire } from "../../contracts/source";
import { resolveSource } from "../../setup/domain/source-config";
import { setupSourceLookups, type InstalledSource } from "../../setup/adapters/sources";
import { sourceLookups } from "./kinds";

/** 시험이 지은 종류 하나(바깥 없음): 선언을 그대로 풀고, 키는 있는 종류(키 이름 "<이름>-key") */
const fakeKind = (label: string): InstalledSourceKind => ({
  kind: {
    label,
    resolve: (d) => ({ ok: true, source: { ...d, origin: String(d.origin ?? "/a") } }),
    originEnvOf: () => `${label.toUpperCase()}_ORIGIN`,
    trustProblems: () => [],
    box: (home) => ({ ref: home.proposals, keyRef: home.proposals, part: true }),
    key: { name: (p) => `${p}-${label}-key` },
  } satisfies SourceKind,
  wire: { label } as unknown as SourceWire,
  probe: { label } as unknown as KeyProbe,
});
const A = fakeKind("a");
const B = fakeKind("b");

describe("기본 종류가 없는 표", () => {
  const L = sourceLookups({ kinds: { a: A, b: B } });
  it("적은 종류는 그 종류의 선언 쪽·원천 길·키 묻는 길을 고른다", () => {
    expect(L.kindName("b")).toBe("b");
    expect(L.sourceKindOf("a")).toBe(A.kind);
    expect(L.sourceWireOf("b")).toBe(B.wire);
    expect(L.keyProbeOf("a")).toBe(A.probe);
    expect(L.keyNameOf("b", "p")).toBe("p-b-key");
    expect(L.setupKeyEnvOfKind("a")).toBeNull();
    expect(L.workToolOfKind("a")).toBeNull();
    expect(L.sourceOriginOf({ kind: "a", origin: "/x" }, { A_ORIGIN: "/y" })).toBe("/y");
    expect(L.sourceOriginOf({ kind: "a", origin: "/x" }, {})).toBe("/x");
  });
  it("kind를 비우면 짐작하지 않고 멈춘다(선언 읽기도 같은 까닭으로 막는다)", () => {
    expect(() => L.kindName(undefined)).toThrow(/기본 원천 종류가 없어요.*있는 것: a, b/);
    expect(() => L.sourceWireOf(undefined)).toThrow(/기본 원천 종류가 없어요/);
    expect(L.SOURCE_KINDS).toEqual({ kinds: { a: A.kind, b: B.kind } });
    expect(resolveSource({ origin: "/x" }, L.SOURCE_KINDS)).toEqual({ ok: false, problems: [expect.stringMatching(/intent.source.kind가 비었는데 이 판에는 기본 원천 종류가 없어요/)] });
    expect(resolveSource({ kind: "a", origin: "/x" }, L.SOURCE_KINDS)).toEqual({ ok: true, source: { kind: "a", origin: "/x" } });
  });
  it("표에 없는 종류는 멈춘다", () => {
    expect(() => L.sourceKindOf("c")).toThrow(/원천 종류 c의 선언 쪽이 이 판에 없어요\(있는 것: a, b\)/);
    expect(() => L.keyProbeOf("c")).toThrow(/원천 종류 c의 키 묻는 길이 이 판에 없어요/);
  });
  it("제안함 자리가 빈 집은 멈춘다", () => {
    expect(L.proposalBoxOf("a", { proposals: "p" })).toEqual({ ref: "p", keyRef: "p", part: true });
    expect(() => L.proposalBoxOf("a", { proposals: " " })).toThrow(/제안함 자리\(home.proposals\)가 없어요/);
  });
});

describe("설정 키의 옛 이름", () => {
  // @until 2026-12-31 formerSetupEnv를 걷을 때 이 시험도 걷는다
  const withFormer: InstalledSourceKind = { ...A, kind: { ...A.kind, key: { name: (p) => p, setupEnv: "NEW_KEY", formerSetupEnv: "OLD_KEY" } } };
  const L = sourceLookups({ kinds: { a: withFormer, b: B } });
  it("지금 이름이 비었을 때만 옛 이름의 값을 지금 이름으로 옮기고, 준 환경은 그대로 둔다", () => {
    const env = { OLD_KEY: "old" };
    expect(L.withFormerSetupKey("a", env)).toEqual({ OLD_KEY: "old", NEW_KEY: "old" });
    expect(env).toEqual({ OLD_KEY: "old" });
    expect(L.withFormerSetupKey("a", { OLD_KEY: "old", NEW_KEY: "new" })).toEqual({ OLD_KEY: "old", NEW_KEY: "new" });
    const none = { X: "1" };
    expect(L.withFormerSetupKey("a", none)).toBe(none);
    const other = { OLD_KEY: "old" };
    expect(L.withFormerSetupKey("b", other)).toBe(other);
  });
});

describe("기본 종류가 있는 표", () => {
  it("kind를 비우면 표가 고른 기본 종류", () => {
    const L = sourceLookups({ default: "b", kinds: { a: A, b: B } });
    expect(L.kindName(undefined)).toBe("b");
    expect(L.sourceWireOf(undefined)).toBe(B.wire);
    expect(L.SOURCE_KINDS.default).toBe("b");
  });
});

describe("세우기 쪽 고르기", () => {
  const made: string[] = [];
  const setupOf = (name: string, withBodies: boolean): InstalledSource => ({
    ...fakeKind(name),
    adapter: () => { made.push(`adapter ${name}`); return {} as never; },
    admin: () => { made.push(`admin ${name}`); return {} as never; },
    store: () => { made.push(`store ${name}`); return {} as never; },
    proposals: () => { made.push(`proposals ${name}`); return {} as never; },
    ...(withBodies ? { keyBodies: {} as never } : {}),
  });
  const L = setupSourceLookups({ trusted: [], kinds: { a: setupOf("a", true), b: setupOf("b", false) } });
  it("종류마다 그 종류의 구현을 부르고, 없는 구현·없는 종류·비운 종류는 멈춘다", () => {
    L.sourceAdapterOf({ kind: "a", origin: "/x" } as never, { origin: "/x", key: "" });
    L.sourceAdminOf("b", { origin: "/x", key: "" });
    L.sourceStoreOf("a", { origin: "/x", key: "" }, "h", {} as never);
    L.proposalsOf("b", { origin: "/x", key: "" }, { ref: "p", keyRef: "p", part: true }, {} as never);
    expect(made).toEqual(["adapter a", "admin b", "store a", "proposals b"]);
    expect(L.keyBodiesOf("a")).toEqual({});
    expect(() => L.keyBodiesOf("b")).toThrow(/원천 종류 b의 키 요청 몸이 이 판에 없어요\(있는 것: a\)/);
    expect(() => L.sourceAdminOf("c", { origin: "/x", key: "" })).toThrow(/원천 종류 c의 세우기 어댑터가 이 판에 없어요/);
    expect(() => L.sourceAdminOf(undefined, { origin: "/x", key: "" })).toThrow(/기본 원천 종류가 없어요/);
  });
});
