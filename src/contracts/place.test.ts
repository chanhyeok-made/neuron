/**
 * 자리 폴더 쌍둥이: 폴더만 바꾸고, 자리 표시(<폴더>/<제품>.mjs)만 그 폴더의 이름으로, 자리 폴더 밖은 없다
 * @guards src/contracts/place.ts
 */
import { describe, expect, it } from "vitest";
import { placeTwinsOf } from "./place";

describe("자리 폴더 쌍둥이", () => {
  it("옛 폴더와 새 폴더 길을 서로 잇고, 실행기 이름만 폴더 이름을 따른다", () => {
    expect(placeTwinsOf(".dna/dna.mjs")).toEqual([".neuron/neuron.mjs"]);
    expect(placeTwinsOf(".neuron/neuron.mjs")).toEqual([".dna/dna.mjs"]);
    expect(placeTwinsOf(".dna/session/session.mjs")).toEqual([".neuron/session/session.mjs"]);
    expect(placeTwinsOf(".neuron/contracts.json")).toEqual([".dna/contracts.json"]);
    expect(placeTwinsOf(".dna/x/dna.mjs")).toEqual([".neuron/x/dna.mjs"]);
    expect(placeTwinsOf(".github/workflows/dna.yml")).toEqual([]);
    expect(placeTwinsOf(".dnax/a")).toEqual([]);
  });
});
