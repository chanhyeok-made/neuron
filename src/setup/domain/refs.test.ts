/** 지시 글이 가리키는 경로·명령이 저장소에 있나 */
import { describe, expect, it } from "vitest";
import { existsIn, missingRefs, refsIn } from "./refs";

const files = new Set(["apps/web/lib/layers.test.ts", ".dna/agent.mjs", "package.json"]);
const dirs = new Set(["apps", "apps/web", "apps/web/lib", ".dna"]);
const has = { file: (p: string) => files.has(p), dir: (p: string) => dirs.has(p), script: (n: string) => n === "check:quick" };

describe("지시 글의 가리킴", () => {
  it("백틱 안의 경로·npm run·node 파일만 고르고, 글롭·자리표시·주소는 뺀다", () => {
    const t = "`apps/web/lib/layers.test.ts`가 막아요. `npm run check:quick`, `node .dna/agent.mjs show <id>`, `apps/web/app/**/*.tsx`, `https://docs.example/docs/a`, `rule:neuron.one-click`, 그냥 apps/x.ts";
    expect(refsIn(t)).toEqual([
      { kind: "path", ref: "apps/web/lib/layers.test.ts" },
      { kind: "script", ref: "check:quick" },
      { kind: "file", ref: ".dna/agent.mjs" },
    ]);
  });
  it("없는 것만 남기고, 첫 마디가 이 저장소에 없는 경로(다른 저장소·기기)는 보지 않는다", () => {
    const refs = refsIn("`apps/web/lib/calc/edit-split.ts` `apps/web/lib/` `~/Library/Caches/x` `scripts/layers.test.ts` `npm run check` `npm run check:quick` `node .dna/gone.mjs` `node_modules/next/dist/docs/`");
    expect(missingRefs(refs, has)).toEqual([
      { kind: "path", ref: "apps/web/lib/calc/edit-split.ts" },
      { kind: "script", ref: "check" },
      { kind: "file", ref: ".dna/gone.mjs" },
    ]);
  });
  it("있나는 파일 목록의 글자 그대로 본다: 대소문자만 다른 첫 마디(Packages ↔ packages)는 이 저장소 경로가 아니다", () => {
    const has = existsIn(["packages/core/src/a.ts", "apps/ios/Packages/LocalLLM/Package.swift", "package.json"], ["check"]);
    expect(missingRefs(refsIn("`Packages/LocalLLM` `apps/ios/Packages/LocalLLM` `packages/core/src` `packages/core/src/gone.ts` `npm run check`"), has)).toEqual([
      { kind: "path", ref: "packages/core/src/gone.ts" },
    ]);
  });
});
