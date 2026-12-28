/**
 * 판정 한 곳(2단계)의 작은 판정들: 글롭 맞추기, 관계 순환, 표시 앞섬, 늘 실리는 의도 수
 * @intent rule:neuron.checks-guard@1 rule:neuron.context-size@1 rule:neuron.seven-layers@1
 */
import { describe, expect, it } from "vitest";
import { parseIntents } from "../../intent/format";
import { cycleFindings, findings } from "../../intent/trace";
import { globHits, globRegex } from "./glob";

describe("글롭", () => {
  const files = ["apps/web/db/001.sql", "apps/web/lib/data/edit-split.ts", "README.md", "src/a/b/c.test.ts"];
  it("**는 폴더를 건너고 *는 한 마디 안에서만", () => {
    expect(globHits("apps/web/db/**", files)).toBe(true);
    expect(globHits("**/*.test.ts", files)).toBe(true);
    expect(globHits("apps/web/lib/data/split*", files)).toBe(false);
    expect(globHits("apps/web/lib/data/*split*", files)).toBe(true);
    expect(globRegex("src/*.ts").test("src/a/b.ts")).toBe(false);
    expect(globHits("{README,LICENSE}.md", files)).toBe(true);
  });
  it("폴더 이름만 적으면 그 아래 파일도 맞는다", () => {
    expect(globHits("src/a", files)).toBe(true);
    expect(globHits("src/z/", files)).toBe(false);
  });
});

describe("관계 순환", () => {
  const { intents } = parseIntents([
    "## 맥락",
    "### 가", "`context:a` · 판 1", "- 속한 맥락: `context:b`", "- 함께 보는 맥락: `context:c`",
    "### 나", "`context:b` · 판 1", "- 속한 맥락: `context:a`",
    "### 다", "`context:c` · 판 1", "- 함께 보는 맥락: `context:a`",
  ].join("\n"));
  it("방향 있는 관계가 돌면 한 번 알리고, 함께 보는 맥락(서로 가리키는 게 뜻)은 순환으로 보지 않는다", () => {
    const f = cycleFindings(intents);
    expect(f).toHaveLength(1);
    expect(f[0]!.message).toContain("context:a → context:b → context:a");
  });
});

describe("표시 앞섬", () => {
  const { intents } = parseIntents(["## 규칙", "### 규칙", "`rule:x` · 판 2"].join("\n"));
  it("코드 표시가 원천보다 높은 판이면 오류, 낮으면 다시 볼 것", () => {
    const at = (rev: number) => findings(intents, [{ intent: "rule:x", rev, owner: "a.ts", file: "a.ts", line: 1, test: false }]).filter((f) => f.intent === "rule:x" && f.code !== "no-test");
    expect(at(3).map((f) => [f.level, f.code])).toEqual([["error", "ahead"]]);
    expect(at(1).map((f) => [f.level, f.code])).toEqual([["warn", "stale"]]);
    expect(at(2)).toEqual([]);
  });
});
