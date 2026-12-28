/** 옛 모양 세기: 제품 코드의 cli 속 경로 가져오기와 transpilePackages @intent rule:neuron.checks-guard@1 */
import { describe, expect, it } from "vitest";
import { PRODUCT } from "../../contracts/neuron-package";
import { ORG } from "../../contracts/org";
import { LEGACY_PACKAGE as D, legacyIn, legacyShapes, newHomeOf } from "./legacy";

/** 조직 값의 꾸러미 범위와 제품 이름: 따로 내는 꾸러미는 `<범위>/<제품>-<꾸러미>` */
const S = `${ORG.registry!.scope}/${PRODUCT}`;

// 시험 글의 옛 가져오기는 이름을 끼워 만든다: 이 저장소의 check가 시험 글을 옛 모양으로 세지 않게

describe("옛 속 경로의 새 꾸러미", () => {
  it("꾸러미 표에서 나온다: intent·contracts는 core, feedback·tools는 tools, cli 몫은 없음", () => {
    expect(newHomeOf("intent")).toBe(`${S}-core`);
    expect(newHomeOf("contracts/tool")).toBe(`${S}-core`);
    expect(newHomeOf("feedback")).toBe(`${S}-tools`);
    expect(newHomeOf("feedback/http")).toBe(`${S}-tools`);
    expect(newHomeOf("tools/asc")).toBe(`${S}-tools`);
    expect(newHomeOf("setup/domain/config")).toBeNull();
  });
});

describe("파일 하나의 옛 모양", () => {
  it("from·import()·require의 속 경로를 한 번씩 센다", () => {
    const text = [
      `import { sendFeedback } from "${D}/feedback";`,
      `import type { X } from '${D}/feedback';`,
      `const m = await import("${D}/intent");`,
      `const t = require("${D}/tools/asc");`,
    ].join("\n");
    const found = legacyIn("apps/web/lib/a.ts", text);
    expect(found.map((x) => x.say.split(":")[0])).toEqual([`apps/web/lib/a.ts가 ${D}/feedback를 가져와요`, `apps/web/lib/a.ts가 ${D}/intent를 가져와요`, `apps/web/lib/a.ts가 ${D}/tools/asc를 가져와요`]);
    expect(found[0]!.say).toContain(`${S}-tools/feedback`);
    expect(found[1]!.say).toContain(`${S}-core/intent`);
  });
  it("선언 파일의 dna 꾸러미 이름, 꾸러미 이름만 쓴 글, 새 꾸러미, 코드가 아닌 파일, 만든 폴더는 세지 않는다", () => {
    expect(legacyIn("neuron.config.ts", `import { defineConfig } from "${D}";`)).toEqual([]);
    expect(legacyIn("apps/x/neuron.config.mjs", `import x from "${D}/intent";`)).toEqual([]);
    expect(legacyIn("a.ts", `import { defineConfig } from "${D}";`)).toEqual([]);
    expect(legacyIn("a.ts", `import { x } from "${S}-core/intent";`)).toEqual([]);
    expect(legacyIn("a.ts", `// 칸은 dna 명세(${D}/feedback) 그대로`)).toEqual([]);
    expect(legacyIn("README.md", `from "${D}/intent"`)).toEqual([]);
    expect(legacyIn(".dna/agent.mjs", `from "${D}/intent"`)).toEqual([]);
    expect(legacyIn("node_modules/x/a.js", `require("${D}/intent")`)).toEqual([]);
  });
  it("본 꾸러미가 지금 내보내는 틀의 문(frame·frame/eval)은 세지 않고, 그 밖의 속 경로는 그대로 센다", () => {
    const text = [
      `import type { EvalSuite } from "${D}/frame/eval";`,
      `import { defineSource } from "${D}/frame";`,
      `import { x } from "${D}/frame/other";`,
      `import { y } from "${D}/evals/frame";`,
    ].join("\n");
    expect(legacyIn("src/evals/phone.test.ts", text).map((x) => x.say.split(":")[0])).toEqual([`src/evals/phone.test.ts가 ${D}/frame/other를 가져와요`, `src/evals/phone.test.ts가 ${D}/evals/frame를 가져와요`]);
  });
  it("Next 설정의 transpilePackages에 dna 꾸러미가 있으면 센다", () => {
    const next = `const c = {\n  transpilePackages: ["@acme/core", "${D}"],\n};`;
    expect(legacyIn("apps/web/next.config.ts", next)).toEqual([expect.objectContaining({ kind: "transpile" })]);
    expect(legacyIn("apps/web/next.config.ts", `transpilePackages: ["${S}-tools"]`)).toEqual([]);
  });
});

describe("자리 전체", () => {
  it("자리 전체에서 코드 파일만 읽는다", () => {
    const read: string[] = [];
    legacyShapes(["a.ts", "b.md", "node_modules/c.js"], (p) => { read.push(p); return ""; });
    expect(read).toEqual(["a.ts"]);
  });
});
