/** 맡는 길 판정: 빼기 "!", 차례 없음, 겹침·빈 곳은 쓰는 쪽이 본다 @intent principle:code.one-implementation@1 principle:data.one-meaning@1 */
import { describe, expect, it } from "vitest";
import { matchOwns, ownersOf } from "./owns";

describe("맡는 길 판정", () => {
  const seat = ["listen/**", "test/**", "!test/contract/**"];
  it("빼기 아닌 글롭 하나에 맞고 빼기에 안 맞으면 든다(차례 없음)", () => {
    expect(matchOwns(seat, "listen/a.mjs")).toBe(true);
    expect(matchOwns(seat, "test/seat.test.mjs")).toBe(true);
    expect(matchOwns(seat, "test/contract/x.test.mjs")).toBe(false);
    expect(matchOwns(["!test/contract/**", "test/**"], "test/contract/x.test.mjs")).toBe(false);
    expect(matchOwns(["src"], "src/a/b.ts")).toBe(true);
    expect(matchOwns([], "src/a.ts")).toBe(false);
  });
  it("맡은 제품들: 비면 어느 제품도 안 맡은 길, 둘이면 겹침", () => {
    const entries = [{ product: "p-phone", owns: ["src/**", "test/contract/**"] }, { product: "p-seat", owns: seat }, { product: "p-none", paths: ["x"] }];
    expect(ownersOf(entries, "test/contract/x.test.mjs")).toEqual(["p-phone"]);
    expect(ownersOf(entries, "listen/a.mjs")).toEqual(["p-seat"]);
    expect(ownersOf(entries, "package.json")).toEqual([]);
    expect(ownersOf([...entries, { product: "p-dup", owns: ["listen/**"] }], "listen/a.mjs")).toEqual(["p-seat", "p-dup"]);
  });
});
