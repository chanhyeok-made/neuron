/**
 * 주인 지도를 읽는 계약: 기계 사본을 들어오는 경계에서 한 번 본다
 * @intent concept:product@2 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:meta.versioned@2
 */
import { describe, expect, it } from "vitest";
import { parseProductsJson } from "./contract";

const row = { id: "r1", name: "전화망", owner: "0000000000000b05", relies: [], projects: ["dna"] };
const text = (products: unknown[], format = 1) => JSON.stringify({ format, source: "s", revision: 1, products });

describe("parseProductsJson", () => {
  it("형식 1의 사본을 그대로 읽고, 모르는 칸은 건너뛴다(칸 더하기는 판을 올리지 않는다)", () => {
    const r = parseProductsJson(text([{ ...row, does: "글 주고받기", later: 1 }]));
    expect(r.ok && r.json.products[0]).toMatchObject({ ...row, does: "글 주고받기" });
  });
  it("없거나 깨졌거나 모르는 형식이면 짐작하지 않고 실패한다", () => {
    expect(parseProductsJson(null).ok).toBe(false);
    expect(parseProductsJson("{").ok).toBe(false);
    expect(parseProductsJson(text([row], 2))).toEqual({ ok: false, error: "intents/products.json의 형식 2을 이 판이 몰라요(아는 것: 1)" });
  });
  it("줄 모양이 틀리면 몇째 줄인지 말하고 실패한다", () => {
    for (const bad of [{ ...row, owner: 1 }, { ...row, relies: "r2" }, { ...row, does: null }, { name: "x" }]) {
      const r = parseProductsJson(text([row, bad]));
      expect(r.ok, JSON.stringify(bad)).toBe(false);
      expect(!r.ok && r.error).toContain("products[1]");
    }
  });
});
