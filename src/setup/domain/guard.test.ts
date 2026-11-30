/** 턴 끝 검사: @guards 읽기, 닿는 시험 고르기, 돌릴 명령 */
import { describe, expect, it } from "vitest";
import { guardReasonOf, guardRunOf, guardsOf, guardTestsFor, siblingTestsOf } from "./guard";

describe("턴 끝 검사", () => {
  it("@guards 뒤 경로를 읽는다(dir: 머리·주석 닫기·글롭은 걷는다)", () => {
    expect(guardsOf("/**\n * @guards src\n */\n// 지키는 곳: @guards dir:apps/web/lib/ a/b.ts */\n// @guards apps/**/*.ts")).toEqual(["src", "apps/web/lib", "a/b.ts"]);
  });
  it("고친 파일이 그 경로이거나 그 폴더 아래면 고르고, 고친 시험 자신도 고른다", () => {
    const tests = [{ file: "t/a.test.ts", guards: ["src/a.ts"] }, { file: "t/dir.test.ts", guards: ["src"] }, { file: "t/no.test.ts", guards: ["srcx"] }, { file: "t/self.test.ts", guards: ["docs"] }];
    expect(guardTestsFor(["src/a.ts"], tests)).toEqual(["t/a.test.ts", "t/dir.test.ts"]);
    expect(guardTestsFor(["t/self.test.ts"], tests)).toEqual(["t/self.test.ts"]);
    expect(guardTestsFor(["srcx/b.ts"], tests)).toEqual(["t/no.test.ts"]);
  });
  it("고친 코드 옆 같은 이름 시험(있는 것만)과 고친 시험 자신을 고른다: 가져오기 그래프로 넓히지 않는다", () => {
    const have = new Set(["src/a.test.ts", "src/b.spec.tsx", "src/c.test.ts", "src/x.test.mjs"]);
    expect(siblingTestsOf(["src/a.ts", "src/b.tsx", "src/c.test.ts", "src/d.ts", "README.md", "src/x.mjs", "src/gone.test.ts"], (f) => have.has(f))).toEqual(["src/a.test.ts", "src/b.spec.tsx", "src/c.test.ts", "src/x.test.mjs"]);
  });
  it("선언이 먼저, 없으면 vitest를 쓰는 저장소만 vitest run", () => {
    expect(guardRunOf("npm test --", null)).toBe("npm test --");
    expect(guardRunOf(undefined, '{"devDependencies":{"vitest":"^5"}}')).toBe("npx vitest run --passWithNoTests");
    expect(guardRunOf(undefined, '{"devDependencies":{"jest":"^30"}}')).toBeNull();
    expect(guardRunOf(undefined, null)).toBeNull();
  });
  it("막는 글엔 명령과 출력 끝만", () => {
    const r = guardReasonOf("x", "a\n\nb\nc", 2);
    expect(r).toContain("`x`");
    expect(r.endsWith("b\nc")).toBe(true);
  });
});
