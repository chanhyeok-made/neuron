/** 만든 판 표시: 계획이 채우고, 판만 다르면 지난 글을 두고, 옛 판을 가른다 @intent principle:data.facts-only@3 */
import { describe, expect, it } from "vitest";
import { planEdits } from "./edit";
import { NEURON_STAMP, olderThan, sameUnstamped, stampedVersion, stampText } from "./stamp";

const HEAD = `# dna가 만든다${NEURON_STAMP}. 고치지 말고\n`;
const edit = (body: string) => [{ path: "w.yml", by: "ci", what: "w", next: () => HEAD + body }];

describe("만든 판 표시", () => {
  it("돌고 있는 판으로 채우고, 판을 모르면 표시 없이 쓴다", () => {
    expect(stampText(HEAD, "0.192.0")).toBe("# dna가 만든다 (dna 0.192.0). 고치지 말고\n");
    expect(stampText(HEAD, null)).toBe("# dna가 만든다. 고치지 말고\n");
    expect(stampedVersion(stampText(HEAD, "0.192.0"))).toBe("0.192.0");
    expect(stampedVersion("표시 없음")).toBeNull();
  });
  it("판만 다르고 글이 같으면 지난 글을 그대로 둔다(판마다 파일이 바뀌지 않게), 글이 바뀌면 새 판으로 쓴다", () => {
    const old = stampText(HEAD, "0.190.0") + "a\n";
    expect(planEdits(edit("a\n"), () => old, "0.192.0")).toEqual([]);
    expect(planEdits(edit("b\n"), () => old, "0.192.0")[0]?.text).toBe(stampText(HEAD, "0.192.0") + "b\n");
    expect(sameUnstamped(old, stampText(HEAD, "0.192.0") + "a\n")).toBe(true);
  });
  it("판 견주기", () => {
    expect(olderThan("0.190.0", "0.192.0")).toBe(true);
    expect(olderThan("0.192.0", "0.192.0")).toBe(false);
    expect(olderThan("0.10.0", "0.9.9")).toBe(false);
    expect(olderThan("0.9.9", "1.0.0")).toBe(true);
  });
});
