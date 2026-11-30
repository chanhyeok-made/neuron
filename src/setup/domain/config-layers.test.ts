/** @intent rule:dna.seven-layers@2 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { EXAMPLE_CONFIG as config } from "../../__fixtures__/example-config";
import { CONFIG_LAYERS, joinConfig, splitConfig } from "./config-layers";
import type { DnaConfig } from "./config";

describe("선언의 칸을 프로젝트와 자리로 가르기", () => {
  it("칸을 고루 채운 보기 선언을 갈라도 모르는 칸이 없고, 다시 합치면 그대로다", () => {
    const { project, place, unknown } = splitConfig(config);
    expect(unknown).toEqual([]);
    expect(joinConfig(project, place)).toEqual(config);
  });

  it("의도 쪽(원천·메모리·제보·작업 기록)은 프로젝트, 구현 쪽(사본 폴더·코드·CI)은 자리로 간다", () => {
    const { project, place } = splitConfig(config);
    expect(Object.keys(project).sort()).toEqual(["feedback", "intent", "metrics", "products", "project", "routines", "session", "worklog"]);
    expect(Object.keys(place).sort()).toEqual(["ci", "context", "contracts", "floor", "intent"]);
    expect(Object.keys(project.intent as object).sort()).toEqual(["changelog", "docs", "home", "owns", "source", "space"]);
    expect(Object.keys(place.intent as object).sort()).toEqual(["code", "dir"]);
  });

  it("표에 없는 칸은 조용히 버리지 않고 알린다", () => {
    const c = { project: { name: "x" }, extra: 1, intent: { dir: "i", surprise: true } } as unknown as DnaConfig;
    expect(splitConfig(c).unknown.sort()).toEqual(["extra", "intent.surprise"]);
  });

  it("층이 하나뿐인 intent는 그 층에만 생긴다", () => {
    const c = { project: { name: "x" }, intent: { dir: "i", code: { roots: ["src"], test: "t" } } } as unknown as DnaConfig;
    const { project, place } = splitConfig(c);
    expect(project.intent).toBeUndefined();
    expect(place.intent).toEqual({ dir: "i", code: { roots: ["src"], test: "t" } });
  });

  it("칸 표의 값은 두 층 가운데 하나다", () => {
    const all = [...Object.entries(CONFIG_LAYERS).filter(([k]) => k !== "intent").map(([, v]) => v), ...Object.values(CONFIG_LAYERS.intent)];
    for (const l of all) expect(["project", "place"]).toContain(l);
  });
});
