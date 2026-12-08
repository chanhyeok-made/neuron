/** 의도 나란히 보기: 의도 → neuron 항목·관계 줄 → 의도로 돌려도 판 검사가 같고, 관계 줄 하나를 잃으면 다르다 */
import { describe, expect, it } from "vitest";
import type { Intent } from "../../src/intent/format";
import { checkOf, fromNeuron, toNeuron } from "./intent-compare";

const I = (id: string, kind: Intent["kind"], rev: number, line: number, links: Intent["links"] = []): Intent & { file: string } =>
  ({ id, kind, title: `${id} 제목`, rev, text: `${id} 글`, line, links, file: `.dna/intents/t.md` });

const intents = [
  I("principle:t.a", "principle", 2, 3),
  I("rule:t.r", "rule", 1, 7, [{ relation: "구체화하는 원칙", to: "principle:t.a", rev: 1 }, { relation: "걸리는 개념", to: "concept:t.c", rev: null }]),
];

const roundTrip = (drop = 0) => {
  const { items, links } = toNeuron(intents, ".dna/intents");
  const lines = [...links].flatMap(([from, ls]) => ls.map((l) => ({ from, ...l }))).slice(drop);
  return { items, lines, back: fromNeuron(items, lines, new Set(["principle", "rule"]), ".dna/intents") };
};

describe("의도 나란히 보기", () => {
  it("관계 줄 수가 원천 관계 칸 수와 같고, 돌아온 의도가 같다", () => {
    const { items, lines, back } = roundTrip();
    expect([items.length, lines.length]).toEqual([2, 2]);
    expect(items[1]!.body).toEqual({ version: 1, text: "rule:t.r 글", source: { copy: "t", line: 7 } });
    expect(back).toEqual(intents);
  });

  it("판 검사가 같은 결과를 내고(어긋난 관계 판 하나), 관계 줄을 잃으면 다르다", () => {
    const want = checkOf(intents, [], new Set());
    expect(want.map((f) => [f.intent, f.code])).toContainEqual(["rule:t.r", "stale-link"]);
    expect(checkOf(roundTrip().back, [], new Set())).toEqual(want);
    expect(checkOf(roundTrip(1).back, [], new Set())).not.toEqual(want);
  });

  it("한 의도에 같은 관계 줄이 둘이면 짐작하지 않고 실패한다", () => {
    const dup = I("rule:t.d", "rule", 1, 1, [{ relation: "걸리는 개념", to: "concept:t.c", rev: null }, { relation: "걸리는 개념", to: "concept:t.c", rev: 1 }]);
    expect(() => toNeuron([dup], ".dna/intents")).toThrow("같은 관계 줄");
  });
});
