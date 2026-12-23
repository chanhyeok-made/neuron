/** 닿는 시험 알리기: @guards 읽기, 닿는 시험 고르기, 알릴 명령 */
import { describe, expect, it } from "vitest";
import { guardHintOf, guardRunOf, guardsOf, guardTestsFor, siblingTestsOf } from "./guard";

describe("닿는 시험 알리기", () => {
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
  it("알리는 글엔 고친 파일·닿는 시험·올리기 전에 돌릴 명령", () => {
    expect(guardHintOf("src/a.ts", ["src/a.test.ts", "t/b.test.ts"], "node x floor")).toBe("`src/a.ts`에 닿는 시험이 있어요: `src/a.test.ts`, `t/b.test.ts`. 턴 끝에 돌리지 않으니 올리기 전에 `node x floor`로 돌려요(같은 시험 묶음은 맥락 창에 한 번 알려요)");
  });
});
