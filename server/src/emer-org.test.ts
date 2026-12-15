/** Emer 조직 사본의 순수 판단: 확인표 orgs 칸(없음·빈 목록·틀림), 조직 몸, 주인(대리 포함), 맞추기 계획 @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { copyPlan, emerOrgIn, orgsClaimIn, ownersOf } from "./emer-org";

const A = "aaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbb", C = "cccccccccccccccc";

describe("확인표 orgs 칸", () => {
  it("칸이 없으면 모름(undefined), 빈 목록은 든 조직이 없음, 모양이 틀리면 까닭", () => {
    expect(orgsClaimIn(undefined)).toBeUndefined();
    expect(orgsClaimIn([])).toEqual([]);
    expect(orgsClaimIn([{ id: "e1", role: "admin", members_rev: 3 }])).toEqual([{ id: "e1", role: "admin", members_rev: 3 }]);
    expect(typeof orgsClaimIn({})).toBe("string");
    expect(typeof orgsClaimIn([{ id: "e1", role: "boss", members_rev: 3 }])).toBe("string");
    expect(typeof orgsClaimIn([{ id: "e1", role: "owner", members_rev: -1 }])).toBe("string");
  });
});

describe("Emer 조직 몸과 주인", () => {
  const org = (members: unknown[]) => emerOrgIn({ id: "e1", name: "n", members_rev: 5, members });
  it("사람(human)은 person으로 읽고, 모르는 종류는 막는다", () => {
    expect(org([{ number: A, role: "owner", kind: "human" }])).toMatchObject({ members: [{ number: A, role: "owner", kind: "person" }] });
    expect(typeof org([{ number: A, role: "owner", kind: "person" }])).toBe("string");
  });
  it("주인은 번호가 닫히지 않은 owner와 대리 주인", () => {
    const plain = org([{ number: A, role: "owner", kind: "human" }, { number: B, role: "admin", kind: "human" }]);
    const acting = org([{ number: A, role: "owner", kind: "human", closed: true }, { number: B, role: "admin", kind: "human", acting: "owner" }]);
    if (typeof plain === "string" || typeof acting === "string") throw new Error("모양");
    expect(ownersOf(plain)).toEqual([A]);
    expect(ownersOf(acting)).toEqual([B]);
    const closed = org([{ number: A, role: "owner", kind: "human", closed: true }, { number: C, role: "owner", kind: "human" }]);
    if (typeof closed === "string") throw new Error(closed);
    expect(ownersOf(closed)).toEqual([C]);
    const unknown = org([{ number: A, role: "owner", kind: "human", closed: null }, { number: C, role: "owner", kind: "human", closed: true }]);
    if (typeof unknown === "string") throw new Error(unknown);
    expect(ownersOf(unknown)).toEqual([A]);
    expect(typeof org([{ number: A, role: "owner", kind: "human", closed: "yes" }])).toBe("string");
  });
});

describe("맞추기 계획", () => {
  it("새 번호는 더하고, 역할이 바뀌면 고치고, Emer에 없는 번호는 걷고, 번호 없는 구성원은 둔다", () => {
    const e = emerOrgIn({ id: "e1", name: "n", members_rev: 7, members: [
      { number: A, role: "owner", kind: "human" }, { number: B, role: "member", kind: "agent" },
    ] });
    if (typeof e === "string") throw new Error(e);
    const plan = copyPlan([
      { who: "owner", kind: "person", number: A, role: "owner" },
      { who: "bot", kind: "agent", number: C, role: "edit" },
      { who: "keyonly", kind: "agent", number: null, role: "edit" },
    ], e);
    expect(plan).toEqual({ add: [{ who: B, number: B, kind: "agent", role: "edit" }], change: [], drop: [{ who: "bot" }] });
    expect(copyPlan([{ who: "owner", kind: "person", number: A, role: "admin" }], e).change).toEqual([{ who: "owner", kind: "person", role: "owner" }]);
  });
});
