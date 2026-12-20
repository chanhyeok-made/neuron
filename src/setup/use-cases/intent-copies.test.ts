/** 받는 저장소의 의도 검사는 dna가 만든 사본의 표시를 세지 않는다(대화 1fa5dcb251ba0d54a165 차례 10) @intent principle:meta.fix-at-source@5 */
import { describe, expect, it } from "vitest";
import type { IntentConfig } from "../../intent/config";
import { COPY_LIST, copyListOf, dnaCopies } from "../domain/copy";
import type { Files } from "../ports";
import { checkIntents } from "./intent";

const filesOf = (m: Record<string, string>): Files => ({
  read: (p) => m[p] ?? null,
  write: () => {},
  remove: () => {},
  list: (d) => Object.keys(m).filter((p) => d === "." || p.startsWith(`${d}/`)),
});
const c = { docs: [], dir: ".dna/intents", code: { roots: ["apps"], test: "\\.test\\.ts$" } } as unknown as NonNullable<import("../domain/config").DnaConfig["intent"]> & IntentConfig;
/** 이 시험 파일 자신이 표시로 읽히지 않게 조각으로 잇는다 */
const AT = ["@", "intent"].join("");
const list = copyListOf([{ path: "apps/web/vendor/dna/contracts/fields.ts", text: "", from: "" }]);

describe("사본의 표시", () => {
  it("목록 파일에 적힌 사본(과 목록 파일)만 고른다: 같은 폴더의 손으로 둔 파일은 고르지 않는다", () => {
    const paths = [`apps/web/vendor/dna/${COPY_LIST}`, "apps/web/vendor/dna/contracts/fields.ts", "apps/web/vendor/dna/mine.ts"];
    expect([...dnaCopies(paths, () => list)].sort()).toEqual(["apps/web/vendor/dna/contracts/fields.ts", `apps/web/vendor/dna/${COPY_LIST}`]);
    expect(dnaCopies(["apps/x.ts"], () => null).size).toBe(0);
  });

  it("사본에 실린 dna의 @intent는 없는 의도로 막지 않고, 이 저장소 코드의 같은 표시는 막는다", () => {
    const files = filesOf({
      [`apps/web/vendor/dna/${COPY_LIST}`]: list,
      "apps/web/vendor/dna/contracts/fields.ts": `/** ${AT} rule:dna.source-copy@1 */\nexport const x = 1;\n`,
      "apps/web/own.ts": `/** ${AT} rule:mine.nope@1 */\nexport const y = 1;\n`,
    });
    const r = checkIntents(c, files);
    const unknown = r.findings.filter((f) => f.code === "unknown");
    expect(unknown.map((f) => f.intent)).toEqual(["rule:mine.nope"]);
  });

  it("받는 선반의 규칙은 이 저장소에 구현·시험을 바라지 않고, 이 저장소의 규칙은 바란다", () => {
    const rule = (id: string) => [`### ${id}`, `\`${id}\` · 판 1`, ""].join("\n");
    const files = filesOf({
      ".dna/intents/shelf-0a1b2c3d-rules.md": `## 규칙\n\n${rule("rule:shelf.kept")}`,
      ".dna/intents/mine.md": `## 규칙\n\n${rule("rule:mine.lonely")}`,
    });
    const shelves = [{ id: "0a1b2c3d-0000-4000-8000-000000000000", name: "배움", docs: [{ topic: "shelf-0a1b2c3d-rules", doc: "R", layer: "rule" as const }], lines: [] }];
    const lonely = (cfg: typeof c) => checkIntents(cfg, files).findings.filter((f) => f.code === "no-impl").map((f) => f.intent).sort();
    expect(lonely({ ...c, shelves })).toEqual(["rule:mine.lonely"]);
    expect(lonely(c)).toEqual(["rule:mine.lonely", "rule:shelf.kept"]);
  });
  it("쓰기 정본이 아닌 원천을 읽었으면(behind) 없는 의도·앞선 판을 막지 않고, 판 없는 표시는 그대로 막는다", () => {
    const rule = (id: string) => [`### ${id}`, `\`${id}\` · 판 1`, ""].join("\n");
    const files = filesOf({
      ".dna/intents/mine.md": `## 규칙\n\n${rule("rule:mine.old")}`,
      "apps/a.ts": `/** ${AT} rule:mine.new@2 */\nexport const a = 1;\n`,
      "apps/b.ts": `/** ${AT} rule:mine.old@2 */\nexport const b = 1;\n`,
      "apps/c.ts": `/** ${AT} rule:mine.old */\nexport const c = 1;\n`,
    });
    const codes = (behind?: string) => checkIntents(c, files, [], behind).findings.filter((f) => f.level === "error").map((f) => `${f.code}:${f.intent}`).sort();
    expect(codes()).toEqual(["ahead:rule:mine.old", "no-rev:rule:mine.old", "unknown:rule:mine.new"]);
    expect(codes("CI엔 neuron 길이 없음")).toEqual(["no-rev:rule:mine.old"]);
    expect(checkIntents(c, files, [], "CI엔 neuron 길이 없음").behind).toBe("CI엔 neuron 길이 없음");
  });
});
