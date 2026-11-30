/** 입구의 선언 별칭(bin/alias.mjs): 선언이 가져오는 틀 이름(contracts/dna-package)을 못 풀 때만 지금 도는 꾸러미로 푼다
 * @intent principle:meta.one-source@3
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error 입구는 타입 없는 .mjs다
import { aliasOf } from "../bin/alias.mjs";
import { DNA_PACKAGE, FORMER_PRODUCT, PRODUCT } from "./contracts/dna-package";
import { DECLARATION_IMPORT } from "./setup/domain/pin";

const own = (JSON.parse(readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8")) as { name: string }).name;
const missing = { code: "ERR_MODULE_NOT_FOUND" };

describe("선언 별칭", () => {
  it("틀 이름과 그 속 경로는 못 풀 때 지금 도는 꾸러미로 푼다", () => {
    expect(aliasOf(DNA_PACKAGE, missing)).toBe(own);
    expect(aliasOf(`${DNA_PACKAGE}/src/index.ts`, missing)).toBe(`${own}/src/index.ts`);
  });
  it("선언이 가져오는 지금 이름(범위가 어느 것이든)과 옛 제품 이름도 같은 꾸러미로 푼다", () => {
    expect(aliasOf(DECLARATION_IMPORT, missing)).toBe(own);
    expect(aliasOf(`@other/${PRODUCT}/frame`, missing)).toBe(`${own}/frame`);
    expect(aliasOf(PRODUCT, missing)).toBe(own);
    if (FORMER_PRODUCT) expect(aliasOf(`@other/${FORMER_PRODUCT}`, missing)).toBe(own);
    expect(aliasOf(`@other/${PRODUCT}-core`, missing)).toBeNull();
  });
  it("다른 이름·이름이 앞만 같은 것·다른 실패는 그대로 둔다", () => {
    expect(aliasOf("left-pad", missing)).toBeNull();
    expect(aliasOf(`${DNA_PACKAGE}-x`, missing)).toBeNull();
    expect(aliasOf(DNA_PACKAGE, { code: "ERR_UNKNOWN" })).toBeNull();
  });
});
