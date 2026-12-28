/** 원천 선언: 종류는 깔린 표에서 고르고, 모르는 종류는 멈추고, defineConfig와 declarationOf는 같은 것을 낸다(종류마다의 칸은 그 구현 시험) */
import { describe, expect, it } from "vitest";
import { declarationOf } from "./config";
import { defineConfig } from "../../__fixtures__/example-assembly";
import { SOURCE_KINDS } from "../../__fixtures__/example-assembly";
import { resolveSource as resolveWith, sourceOf as sourceWith } from "./source-config";

const resolveSource = (d: unknown) => resolveWith(d, SOURCE_KINDS);
const sourceOf = (d: unknown) => sourceWith(d, SOURCE_KINDS);

describe("원천 선언", () => {
  it("해석기가 없는 종류와 틀린 칸은 짐작하지 않고 까닭을 적어 멈춘다", () => {
    expect(resolveSource({ kind: "mysql", keyEnv: "DB" })).toEqual({ ok: false, problems: [`원천 종류 mysql를 읽는 어댑터가 이 판에 없어요(있는 것: ${Object.keys(SOURCE_KINDS.kinds).join(", ")})`] });
    expect(resolveSource(null)).toMatchObject({ ok: false });
    expect(() => sourceOf({ kind: "mysql", keyEnv: "DB" })).toThrow(/intent\.source.*mysql/);
  });
  it("defineConfig와 declarationOf는 같은 것을 내고, 여러 번 풀어도 같다", () => {
    const d = defineConfig({ project: { name: "demo" }, intent: { source: { kind: "file", origin: "/srv/docs" }, dir: ".dna/intents", code: { roots: ["src"], test: "src/**/*.test.ts" }, docs: [] } });
    expect(d.intent!.source).toEqual(sourceOf({ kind: "file", origin: "/srv/docs" }));
    expect(declarationOf(d, SOURCE_KINDS)).toEqual(d);
    expect(declarationOf({ project: { name: "bare" } }, SOURCE_KINDS)).toEqual({ project: { name: "bare" } });
  });
});
