/**
 * 시험 도구 고르기: 하나면 그것, 여럿이면 --runner로, 없거나 못 돌리면 까닭
 * @intent principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { pickRunner } from "./runners";

describe("pickRunner", () => {
  it("하나면 고르고, 여럿이면 짐작하지 않고 --runner를 부탁하며, --runner면 그것만 본다", () => {
    const both = [{ name: "go", kind: "found" }, { name: "swift", kind: "found" }] as const;
    expect([pickRunner("/r", [both[0]]), pickRunner("/r", both), pickRunner("/r", both, "swift")]).toEqual([
      { kind: "ok", name: "go" },
      { kind: "no", reason: expect.stringContaining("여럿이에요(go·swift): --runner") },
      { kind: "ok", name: "swift" },
    ]);
  });
  it("asked는 --runner로 이름을 댈 때만 고른다(꾸러미의 swift·xcodebuild)", () => {
    const pkg = [{ name: "swift", kind: "found" }, { name: "xcodebuild", kind: "asked" }] as const;
    expect([pickRunner("/r", pkg), pickRunner("/r", pkg, "xcodebuild"), pickRunner("/r", [pkg[1]]).kind]).toEqual([
      { kind: "ok", name: "swift" },
      { kind: "ok", name: "xcodebuild" },
      "no",
    ]);
  });
  it("모르는 이름, 없는 도구, 있지만 못 돌리는 도구는 까닭을 낸다", () => {
    const bad = [{ name: "node", kind: "bad", reason: "셸 문법" }] as const;
    expect([pickRunner("/r", [], "jest"), pickRunner("/r", [], "go"), pickRunner("/r", bad), pickRunner("/r", [])].map((p) => (p.kind === "no" ? p.reason : ""))).toEqual([
      expect.stringContaining("모르는 도구"),
      expect.stringContaining("/r에 go가 없어요"),
      "node: 셸 문법",
      expect.stringContaining("--root <폴더>"),
    ]);
  });
});
