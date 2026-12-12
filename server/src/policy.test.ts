/** 정책 판정의 쓰는 때 막음(시나리오가 닿지 않는 것만): 갈 곳 없는 "다음 단계로"와 같은 좁기로 겹친 줄 @intent principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { chooseLine, lineIn, type People, soloOf } from "./policy";

describe("정책 판정", () => {
  it("마지막 단계의 기한 '다음 단계로'는 받지 않는다", () => {
    expect(lineIn({ id: "x", steps: [{ approvers: { any: "person" }, deadline: { seconds: 5, then: "next" } }] })).toMatch(/마지막 단계/);
  });
  it("같은 좁기로 맞는 줄이 둘이면 고르지 않고 막는다", () => {
    const l = (id: string, match: object) => lineIn({ id, match, steps: [] }) as Exclude<ReturnType<typeof lineIn>, string>;
    const got = chooseLine([{ scope: "", lines: [l("a", { kinds: ["rule"] }), l("b", { actions: ["add"] })] }], { scope: "", action: "add", kind: "rule", tags: [], byScopeOwner: false });
    expect(got).toEqual({ ok: false, reason: "정책 줄이 겹쳐요(같은 좁기): a, b" });
  });
});

describe("혼자 정함(바닥 3의 예외)", () => {
  const people = (extra: People["members"] = [], roles: People["roles"] = []): People => ({
    members: [{ who: "own", kind: "person" }, ...extra], roles: [{ scope: "", who: "own", role: "owner" }, ...roles], scopeOwners: ["own"],
  });
  it("승인자가 제안한 주인뿐일 때만 참이고, 다른 승인자나 다른 주인이 생기면 꺼진다", () => {
    expect(soloOf({ role: "owner" }, people(), "own")).toBe(true);
    expect(soloOf({ role: "admin" }, people([{ who: "keeper", kind: "agent" }], [{ scope: "", who: "keeper", role: "admin" }]), "own")).toBe(false);
    expect(soloOf({ role: "owner" }, people([{ who: "two", kind: "person" }], [{ scope: "", who: "two", role: "owner" }]), "own")).toBe(false);
    expect(soloOf({ who: ["keeper"] }, people(), "own")).toBe(false);
    expect(soloOf({ role: "owner" }, people([{ who: "bot", kind: "agent" }]), "bot")).toBe(false);
  });
});
