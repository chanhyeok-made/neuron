/** @intent rule:neuron.source-copy@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { FoundPart } from "../../contracts/source";
import type { NeuronConfig } from "./config";
import { claimsFromConfig, projectFromParts, SESSION_WAIVE_MARK, withDeclaredWaivers, withProjectParts } from "./project-pack";

/** acme 프로젝트 DB 모양(2026-11-09 .dna 아래 열한 개, 사본 이름은 지금 선언의 topic) */
const ACME: FoundPart[] = [
  { part: "spec", ref: "e1f3", topic: "series", name: "스펙 · acme" },
  { part: "rules", ref: "2602", topic: "rules", name: "규칙 · acme" },
  { part: "spec", ref: "9dad", topic: "sharing", name: "스펙 · 공유 · 공간" },
  { part: "feedback", ref: "022c", topic: "feedback", name: "제보 · acme" },
  { part: "context", ref: "086d", topic: "context", name: "맥락 · acme" },
  { part: "guide", ref: "ff2a", topic: "agent", name: "안내 · acme" },
  { part: "spec", ref: "7949", topic: "items", name: "스펙 · 항목과 관계" },
  { part: "principles", ref: "0927", topic: "product", name: "제품 원칙 · acme" },
  { part: "spec", ref: "354d", topic: "screens", name: "스펙 · 화면과 문구" },
  { part: "permissions", ref: "bf1a", topic: "permissions", name: "허락 · acme" },
  { part: "memory", ref: "f775", topic: "memory", name: "메모리 · acme" },
];
const SOURCE = { origin: "https://x", docPath: "/d/{id}", rowsPath: "/r/{id}", header: "k", keyEnv: "K" };

describe("프로젝트 DB의 부분 목록에서 프로젝트 층 모으기", () => {
  it("의도 부분은 층을 붙인 문서로(사본 이름은 이름 칸 그대로), 제보·메모리·허락은 그 자리로 간다", () => {
    const p = projectFromParts(ACME);
    expect(p.problems).toEqual([]);
    expect(p.docs.map((d) => [d.topic, d.layer])).toEqual([["series", "spec"], ["rules", "rule"], ["sharing", "spec"], ["context", "context"], ["agent", "guide"], ["items", "spec"], ["product", "product-principle"], ["screens", "spec"]]);
    expect([p.feedback, p.memory, p.permissions]).toEqual([{ inbox: "022c" }, "f775", { doc: "bf1a" }]);
  });

  it("하나여야 하는 부분이 여럿이면 고르지 않고 알린다", () => {
    const p = projectFromParts([{ part: "memory", ref: "a", topic: "m1", name: "x" }, { part: "memory", ref: "b", topic: "m2", name: "y" }]);
    expect(p.memory).toBeUndefined();
    expect(p.problems).toEqual(["memory 부분이 프로젝트 DB에 여럿이에요(a, b): 하나로 합쳐요"]);
  });

  it("빈 목록은 아무것도 만들지 않는다", () => {
    expect(projectFromParts([])).toEqual({ docs: [], waived: [], problems: [] });
  });
});

describe("모은 프로젝트를 선언에 얹기", () => {
  const declared = {
    project: { name: "acme" },
    intent: { source: SOURCE, dir: ".dna/intent", code: { roots: ["src"] }, docs: [{ topic: "principles-data", doc: "9b43" }, { topic: "series", doc: "e1f3", layer: "spec" }, { topic: "rules", doc: "2602" }], owns: ["series", "rules"] },
    feedback: { inbox: "022c" },
  } as unknown as NeuronConfig;

  it("프로젝트 DB의 부분이 선언의 같은 문서를 바꾸고, 부분이 아닌 문서(다른 공간의 원칙)는 남는다", () => {
    const { config, stale } = withProjectParts(declared, projectFromParts(ACME));
    expect(config.intent!.docs[0]).toEqual({ topic: "principles-data", doc: "9b43" });
    expect(config.intent!.docs.map((d) => d.doc)).toEqual(["9b43", "e1f3", "2602", "9dad", "086d", "ff2a", "7949", "0927", "354d"]);
    expect(config.intent!.owns).toEqual(["series", "rules", "sharing", "context", "agent", "items", "product", "screens"]);
    expect(config.session?.memory).toEqual({ doc: "f775" });
    expect(config.permissions).toEqual({ doc: "bf1a" });
    expect(stale).toEqual(["intent.docs의 원천 부분 문서", "feedback.inbox"]);
  });

  it("선언이 같은 이름·같은 층에 옛 문서를 걸었으면 프로젝트 DB의 부분 하나만 남고 가려진 문서를 돌려준다", () => {
    const old = { ...declared, intent: { ...declared.intent!, docs: [{ topic: "principles-data", doc: "9b43" }, { topic: "context", doc: "옛맥락", layer: "context" }], owns: ["context"] } } as NeuronConfig;
    const { config, replaced } = withProjectParts(old, projectFromParts([{ part: "context", ref: "새맥락", topic: "context", name: "맥락 · acme" }]));
    expect(config.intent!.docs).toEqual([{ topic: "principles-data", doc: "9b43" }, { topic: "context", doc: "새맥락", layer: "context" }]);
    expect(replaced).toEqual([{ topic: "context", from: "옛맥락", to: "새맥락" }]);
  });

  it("이름이 같아도 층이 다르면 고르지 않는다(겹침 검사가 막는다)", () => {
    const other = { ...declared, intent: { ...declared.intent!, docs: [{ topic: "context", doc: "옛스펙", layer: "spec" }], owns: [] } } as NeuronConfig;
    const { config, replaced } = withProjectParts(other, projectFromParts([{ part: "context", ref: "새맥락", topic: "context", name: "맥락 · acme" }]));
    expect(config.intent!.docs.map((d) => d.doc)).toEqual(["옛스펙", "새맥락"]);
    expect(replaced).toEqual([]);
  });

  it("선언에 부분을 다시 적지 않으면 지울 것도 없다", () => {
    const bare = { ...declared, intent: { ...declared.intent!, docs: [{ topic: "principles-data", doc: "9b43" }], owns: [] }, feedback: undefined } as NeuronConfig;
    expect(withProjectParts(bare, projectFromParts(ACME)).stale).toEqual([]);
  });
});

describe("옛 .dna를 프로젝트 DB로 옮기기: 선언이 건 대로 종류·사본 이름을 적는다", () => {
  const old = {
    project: { name: "acme" },
    intent: { source: SOURCE, dir: ".dna/intent", code: { roots: ["src"] }, docs: [{ topic: "series", doc: "e1f3", layer: "spec" }, { topic: "rules", doc: "2602" }, { topic: "product", doc: "0927", layer: "product-principle" }], agentRules: ["rules"] },
    feedback: { inbox: "022c" },
    session: { memory: { doc: "f775" } },
    permissions: { doc: "bf1a" },
  } as unknown as NeuronConfig;

  it("선언의 topic이 사본 이름이 되고(사본 파일이 바뀌지 않는다), 옛 역할 목록의 층도 읽는다", () => {
    const { claims, unknown } = claimsFromConfig(old, ["e1f3", "2602", "0927", "022c", "f775", "bf1a"]);
    expect(claims).toEqual([
      { ref: "e1f3", part: "spec", topic: "series" },
      { ref: "2602", part: "rules", topic: "rules" },
      { ref: "0927", part: "principles", topic: "product" },
      { ref: "022c", part: "feedback", topic: "feedback" },
      { ref: "f775", part: "memory", topic: "memory" },
      { ref: "bf1a", part: "permissions", topic: "permissions" },
    ]);
    expect(unknown).toEqual([]);
  });

  it("선언이 모르는 자리는 짐작하지 않는다", () => {
    expect(claimsFromConfig(old, ["zzz"])).toEqual({ claims: [], unknown: ["zzz"] });
  });
});

describe("금고 부분", () => {
  it("행마다 금고 이름(사본 이름)이 되어 선언의 vault.names를 채운다", () => {
    const pack = projectFromParts([
      { part: "vault", ref: "v1", topic: "ops", name: "금고 · ops" },
      { part: "vault", ref: "v2", topic: "deploy", name: "금고 · deploy" },
    ]);
    expect(pack.vault).toEqual({ names: ["ops", "deploy"] });
    const c = { project: { name: "p" }, intent: { source: SOURCE, home: "h", docs: [], dir: "intents", code: { roots: [], test: "x" } } } as unknown as NeuronConfig;
    expect(withProjectParts(c, pack).config.vault).toEqual({ names: ["ops", "deploy"] });
  });
});

describe("작업 기록 부분", () => {
  it("프로젝트 DB의 작업 기록 부분이 선언의 worklog.docs를 채워 도구 역할이 나온다", () => {
    const pack = projectFromParts([{ part: "worklog", ref: "w1", topic: "worklog", name: "작업 기록" }]);
    expect(pack.worklog).toEqual({ docs: { name: "작업 기록", id: "w1" } });
    const c = { project: { name: "p" }, bare: true, intent: { source: SOURCE, home: "h", docs: [], dir: "intents", code: { roots: [], test: "x" } } } as unknown as NeuronConfig;
    expect(withProjectParts(c, pack).config.worklog?.docs?.id).toBe("w1");
  });

  it("뺀 까닭이 적힌 작업 기록 행은 걸지 않아 도구를 바라지 않고(작업 문서 신호만), 선언이 같은 부분을 걸어도 원천이 이긴다", () => {
    const pack = projectFromParts([{ part: "worklog", ref: "w1", topic: "worklog", name: "작업 기록", waived: "가둔 자리 (허락: e3644830e1f9efd4d5f3#21)" }]);
    expect([pack.worklog, pack.waived, pack.problems]).toEqual([undefined, ["worklog"], []]);
    const c = { project: { name: "p" }, intent: { source: SOURCE, home: "h", docs: [], dir: "intents", code: { roots: [], test: "x" } }, worklog: { docs: { name: "w", id: "w1" } } } as unknown as NeuronConfig;
    const { config, stale } = withProjectParts(c, pack);
    expect(config.worklog).toBeUndefined();
    expect(stale).toContain("worklog(프로젝트 DB에서 뺐어요)");
  });

  it("뺄 수 없는 부분에 적힌 뺀 까닭은 따르지 않고 알린다", () => {
    const pack = projectFromParts([{ part: "memory", ref: "m1", topic: "memory", name: "메모리", waived: "x" }]);
    expect(pack.memory).toBe("m1");
    expect(pack.waived).toEqual([]);
    expect(pack.problems.join("\n")).toContain("뺄 수 없어요");
  });
});

describe("선언(세션 설정 waive)이 뺀 부분", () => {
  const work: FoundPart = { part: "worklog", ref: "w1", topic: "worklog", name: "작업 기록" };
  const waive = [{ part: "worklog", why: "가둔 자리", approval: "e3644830e1f9efd4d5f3#21" }];
  it("행에 까닭·허락·어디서 뺐는지를 얹어 같은 판정(projectFromParts)을 탄다", () => {
    const { parts, problems } = withDeclaredWaivers([work], waive);
    expect(problems).toEqual([]);
    expect(parts[0]!.waived).toBe(`가둔 자리 (허락: e3644830e1f9efd4d5f3#21, ${SESSION_WAIVE_MARK})`);
    expect([projectFromParts(parts).worklog, projectFromParts(parts).waived]).toEqual([undefined, ["worklog"]]);
  });
  it("프로젝트 DB 칸에 이미 적힌 까닭이 이긴다(정본은 원천)", () => {
    expect(withDeclaredWaivers([{ ...work, waived: "원천 까닭" }], waive).parts[0]!.waived).toBe("원천 까닭");
  });
  it("뺄 수 없는 부분은 따르지 않고 알린다", () => {
    const m: FoundPart = { part: "memory", ref: "m1", topic: "memory", name: "메모리" };
    const r = withDeclaredWaivers([m], [{ ...waive[0]!, part: "memory" }]);
    expect(r.parts).toEqual([m]);
    expect(r.problems.join("\n")).toContain("뺄 수 없어요");
  });
  it("waive가 없으면 그대로다", () => {
    expect(withDeclaredWaivers([work], [])).toEqual({ parts: [work], problems: [] });
  });
});
