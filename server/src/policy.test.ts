/** 정책 판정의 쓰는 때 막음(시나리오가 닿지 않는 것만): 갈 곳 없는 "다음 단계로"와 같은 좁기로 겹친 줄 @intent principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { chooseLine, lineIn } from "./policy";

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
