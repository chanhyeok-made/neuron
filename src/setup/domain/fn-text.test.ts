import { transform } from "esbuild";
import { readdirSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { codeOnly } from "./fn-text";

const SRC = join(import.meta.dirname, "..", "..");
/** 뜻만 남긴 글: 빈칸과 주석을 모두 버린다(그냥 출력은 객체 안 주석을 남긴다).
 * transformSync를 쓰지 않는다: 한 번마다 esbuild를 기다려 원본 389개에 0.7초(한꺼번에 부르면 0.15초)이고, 바쁜 러너에서 5초를 넘었다(2026-12-27) */
const printed = async (code: string) => (await transform(code, { loader: "js", target: "esnext", legalComments: "none", minifyWhitespace: true })).code;

describe("옮겨 실을 함수 글", () => {
  it("주석만 걷고 문자열·템플릿·정규식 안의 같은 글자는 둔다", () => {
    expect(codeOnly("function f(a        ) { // 하나\n  /* 둘 */\n  const u = \"http://x\", r = /\\/\\/[/*]/g; // 셋\n  return `// ${a /* 넷 */ / 2} /* 다섯 */`;\n}"))
      .toBe("function f(a ) {\n  const u = \"http://x\", r = /\\/\\/[/*]/g;\n  return `// ${a / 2} /* 다섯 */`;\n}");
  });
  it("꾸러미의 모든 원본에서 뜻을 바꾸지 않고 주석을 남기지 않는다", async () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(300);
    const changed = await Promise.all(files.map(async (f) => {
      const js = stripTypeScriptTypes(readFileSync(join(SRC, f), "utf8")), code = codeOnly(js);
      const [kept, all] = await Promise.all([printed(code), printed(js)]);
      return kept !== all || codeOnly(code) !== code ? [f] : [];
    }));
    expect(changed.flat()).toEqual([]);
  });
});
