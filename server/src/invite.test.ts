import { describe, expect, it } from "vitest";
import { invitable, inviteState } from "./invite";

describe("초대(순수)", () => {
  it("내 조직 역할보다 낮은 역할만 줄 수 있다", () => {
    expect(invitable("owner", false)).toEqual(["admin", "edit", "read"]);
    expect(invitable("admin", false)).toEqual(["edit", "read"]);
    expect(invitable("edit", false)).toEqual([]);
    expect(invitable("read", false)).toEqual([]);
    expect(invitable(null, false)).toEqual([]);
    expect(invitable(null, true)).toEqual(["admin", "edit", "read"]);
  });
  it("상태는 받음 > 거둠 > 끝남 > 열림 차례로 사실에서 낸다", () => {
    const now = new Date("2026-12-12T00:00:00Z"), later = "2026-12-13T00:00:00Z", before = "2026-12-11T00:00:00Z";
    expect(inviteState({ expires_at: later, used_at: null, revoked_at: null }, now)).toBe("open");
    expect(inviteState({ expires_at: before, used_at: null, revoked_at: null }, now)).toBe("expired");
    expect(inviteState({ expires_at: later, used_at: null, revoked_at: before }, now)).toBe("revoked");
    expect(inviteState({ expires_at: before, used_at: before, revoked_at: null }, now)).toBe("used");
    expect(inviteState({ expires_at: now.toISOString(), used_at: null, revoked_at: null }, now)).toBe("expired");
  });
});
