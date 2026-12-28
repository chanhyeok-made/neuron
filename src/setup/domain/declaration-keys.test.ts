/** 선언 글의 칸 읽기: 돌리지 않고 글로만, 가를 수 없으면 모른다고 */
import { describe, expect, it } from "vitest";
import { declaredKeys } from "./declaration-keys";

describe("declaredKeys", () => {
  it("defineConfig 객체의 맨 위 칸과 floor.checks 칸(주석·글자 안의 floor·괄호는 세지 않는다)", () => {
    const text = `import { defineConfig } from "x";
// floor: { checks: { 주석: 1 } }
export default defineConfig({
  project: { name: "a", about: "글 안의 } 괄호와 floor: {" },
  /* floor: { } */
  intent: { code: { test: /\\.test\\.(ts|js)$/, roots: [\`\${"{"}src\`] } },
  floor: {
    checks: {
      "skip-needs-issue": { count: { files: ["**/*.ts"], pattern: "^\\\\s*it\\\\.skip\\\\(" }, why: "w", link: "l", instead: "i" },
      typecheck: { run: "tsc", paths: ["src/**"] },
    },
  },
});`;
    expect(declaredKeys(text, [])).toEqual({ kind: "keys", keys: ["project", "intent", "floor"] });
    expect(declaredKeys(text, ["floor", "checks"])).toEqual({ kind: "keys", keys: ["skip-needs-issue", "typecheck"] });
  });
  it("칸이 없으면 absent, export default 객체도 읽는다", () => {
    expect(declaredKeys(`export default { project: { name: "a" } };`, ["floor"])).toEqual({ kind: "absent" });
  });
  it("펼침·이름 값·부름은 짐작하지 않고 모른다", () => {
    expect(declaredKeys(`export default defineConfig({ ...base, project: { name: "a" } });`, ["floor"]).kind).toBe("unknown");
    expect(declaredKeys(`export default defineConfig({ ...base, floor: { checks: {} } });`, ["floor", "checks"])).toEqual({ kind: "keys", keys: [] });
    expect(declaredKeys(`const floor = {}; export default defineConfig({ floor, project: {} });`, ["floor", "checks"]).kind).toBe("unknown");
    expect(declaredKeys(`export default defineConfig(base);`, []).kind).toBe("unknown");
    expect(declaredKeys(`const a = 1;`, []).kind).toBe("unknown");
  });
});
