/** --help는 물은 명령의 쓰는 법만 보인다 */
import { describe, expect, it } from "vitest";
import { NEURON_CLI } from "./cli-name";
import { usageOf } from "./cli-usage";

describe("usageOf", () => {
  const all = "명령: init | prepare [--hook | --json] | products set <제품> | products add <제품 | 번호> | shelfless";
  it("명령을 주면 그 명령의 조각만 주고, 괄호 안의 | 로는 나누지 않는다", () => {
    expect(usageOf("prepare", all)).toBe(`쓰는 법: ${NEURON_CLI} prepare [--hook | --json]`);
    expect(usageOf("products", all).split("\n").map((l) => l.trim())).toEqual([`쓰는 법: ${NEURON_CLI} products set <제품>`, `${NEURON_CLI} products add <제품 | 번호>`]);
  });
  it("아래 명령마다 깃발이 다른 learn은 제 깃발과 글자 상한을 알린다", () => {
    expect(usageOf("learn", all)).toContain("--tags <낱말,…> --basis <근거> [--guess] (무엇과 열 때는 200자까지");
  });
  it("명령이 없거나 모르는 명령이면 전체 글", () => {
    expect(usageOf(undefined, all)).toBe(all);
    expect(usageOf("nope", all)).toBe(all);
  });
});
