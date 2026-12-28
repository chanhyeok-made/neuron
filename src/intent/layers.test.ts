/**
 * 층 검사(layers.ts): 관계는 아래에서 위로만
 * @intent rule:neuron.seven-layers@1 rule:neuron.upper-no-names@1
 */
import { describe, expect, it } from "vitest";
import type { Intent } from "./format";
import { declaredLayer, type Layer, layerFindings, legacyRoleMoves } from "./layers";

const at = (file: string, id: string, links: [string, string][] = [], text = "", title = id): Intent & { file: string } => ({ id, kind: id.split(":")[0] as Intent["kind"], title, rev: 1, text, line: 1, file, links: links.map(([relation, to]) => ({ relation: relation as Intent["links"][number]["relation"], to, rev: null })) });
const LAYER: Record<string, Layer> = { "m.md": "meta", "p.md": "principle", "s.md": "spec", "g.md": "guide", "r.md": "rule", "c.md": "context" };
const layerOf = (f: string) => LAYER[f];

describe("관계 방향", () => {
  it("조직 규칙은 전역 원칙을 구체화하고 프로젝트 규칙은 조직 규칙을 따르지만 그 반대는 막는다", () => {
    const xs = [at("p.md", "principle:a"), at("org.md", "rule:org.a", [["구체화하는 원칙", "principle:a"], ["기대는 규칙", "rule:project.a"]]), at("r.md", "rule:project.a", [["기대는 규칙", "rule:org.a"]])];
    expect(layerFindings(xs, (file) => file === "org.md" ? "org-rule" : layerOf(file)).filter((f) => f.code === "layer-down").map((f) => f.intent)).toEqual(["rule:org.a"]);
  });
  it("아래 층이 위 층을 가리키는 것과 같은 층은 된다", () => {
    const xs = [at("p.md", "principle:a"), at("s.md", "rule:s", [["구체화하는 원칙", "principle:a"]]), at("s.md", "concept:k"), at("g.md", "rule:g", [["걸리는 개념", "concept:k"], ["구체화하는 원칙", "principle:a"]]), at("r.md", "rule:r", [["구체화하는 원칙", "principle:a"]])];
    expect(layerFindings(xs, layerOf)).toEqual([]);
  });
  it("위 층이 아래 층을 가리키면 오류", () => {
    const xs = [at("s.md", "concept:k"), at("r.md", "rule:r"), at("s.md", "rule:s", [["걸리는 개념", "concept:k"]]), at("g.md", "concept:g"), at("s.md", "command:c", [["지키는 규칙", "rule:r"]])];
    const fs = layerFindings(xs, layerOf);
    expect(fs.map((f) => [f.intent, f.code, f.level])).toEqual([["command:c", "layer-down", "error"]]);
    expect(fs[0]!.message).toContain("아래 층(저장소 규칙)");
  });
  it("기대는 규칙: 안내·저장소 규칙이 스펙에 기대는 것은 되고, 스펙이 안내에 기대면 오류", () => {
    const xs = [at("s.md", "rule:spec"), at("g.md", "rule:guide", [["기대는 규칙", "rule:spec"]]), at("r.md", "rule:repo", [["기대는 규칙", "rule:spec"], ["기대는 규칙", "rule:guide"]]), at("s.md", "rule:bad", [["기대는 규칙", "rule:guide"]])];
    expect(layerFindings(xs, layerOf).map((f) => f.intent)).toEqual(["rule:bad"]);
  });
  it("글 속 이름(백틱 id)이 아래 층을 부르면 다시 볼 것, 위 층·맥락·관계로 이미 건 것은 조용하다", () => {
    const xs = [at("p.md", "principle:a", [], "제품 스펙 `rule:s`를 보세요"), at("s.md", "rule:s", [], "`principle:a`와 `context:c`를 따라요"), at("c.md", "context:c"), at("r.md", "rule:r", [], "`rule:s@1`에 기대요")];
    const fs = layerFindings(xs, layerOf);
    expect(fs.map((f) => [f.intent, f.code, f.level])).toEqual([["principle:a", "layer-down-mention", "warn"]]);
  });
  it("맥락을 가리키는 것은 맥락뿐", () => {
    const xs = [at("c.md", "context:a"), at("c.md", "context:b", [["함께 보는 맥락", "context:a"]]), at("s.md", "concept:k", [["설명하는 맥락", "context:a"]])];
    expect(layerFindings(xs, layerOf).map((f) => f.intent)).toEqual(["concept:k"]);
  });
  it("층을 모르는 문서(선언 없음)와 다른 저장소의 의도는 보지 않는다", () => {
    const xs = [at("x.md", "rule:x", [["구체화하는 원칙", "principle:a"]]), at("s.md", "command:c", [["지키는 규칙", "rule:x"], ["지키는 규칙", "rule:elsewhere"]])];
    expect(layerFindings(xs, layerOf)).toEqual([]);
  });
});


describe("선언이 정한 층", () => {
  const i = { docs: [{ topic: "rules" }, { topic: "ctx", layer: "context" }, { topic: "product", layer: "product-principle" }, { topic: "core" }, { topic: "own" }], agentRules: ["rules"], contexts: ["ctx"], principles: ["product", "core", "own"] };
  it("docs의 layer가 정본이고, 적지 않은 문서만 옛 역할 목록에서 읽는다", () => {
    expect(["rules", "ctx", "product", "core", "nope"].map((t) => declaredLayer(i, t))).toEqual(["rule", "context", "product-principle", "principle", undefined]);
    expect(declaredLayer({ docs: [{ topic: "rules", layer: "rule" }] }, "rules")).toBe("rule");
  });
  it("옛 목록은 문서마다 옮기는 법 한 줄: 이미 layer가 있거나 전역 원칙이면 빼기만", () => {
    expect(legacyRoleMoves(i, (t) => t === "core")).toEqual([
      'intent.agentRules의 "rules": 목록에서 빼고 docs에 layer: "rule"로 적어요',
      'intent.contexts의 "ctx": 목록에서 빼요(layer context로 이미 정했어요)',
      'intent.principles의 "product": 목록에서 빼요(layer product-principle로 이미 정했어요)',
      'intent.principles의 "core": 목록에서 빼요(전역 원칙은 neuron이 알아요)',
      'intent.principles의 "own": 목록에서 빼고, 그 제품만의 원칙이면 docs에 layer: "product-principle"로 적어요(전역 원칙은 neuron이 정해요)',
    ]);
    expect(legacyRoleMoves({ docs: [{ topic: "rules", layer: "rule" }] }, () => false)).toEqual([]);
  });
});
