/**
 * 3층 맥락 조합: 그린 글과 같은 판단으로 묶음을 모으고(agentLoads), 묶음에서 세고, 하네스가 읽는 글과 대조한다
 * @intent rule:neuron.context-size@1
 */
import { describe, expect, it } from "vitest";
import { agentLoads } from "../../intent/format";
import { CONTEXT_LAYER, compareContext, listedIds, loadsReport, mergeBundles, type ContextBundle } from "./context-bundle";
import { contextItems, contextsOf } from "./context-load";

const DOC = [
  "## 원칙",
  "",
  "- **사실만 저장한다.** 설명. `principle:data.facts-only` · 판 1",
  "  - 한 줄: 계산할 것은 저장하지 않는다",
  "- **조건 원칙.** 설명. `principle:code.server-judges` · 판 1",
  "  - 적용 조건: 서버",
  "- **안 쓰는 원칙.** 설명. `principle:code.old` · 판 1",
  "  - 상태: 안 씀",
  "- **전문 원칙.** 설명. `principle:code.full` · 판 1",
].join("\n");

describe("맥락 묶음", () => {
  it("그린 글과 같은 판단으로 의도마다 어떻게 실었나를 낸다(색인·전문·조건 밖, 안 씀은 없다)", () => {
    const r = agentLoads(DOC, { index: "line", when: new Set(["클라이언트 앱"]) });
    expect(r.loads).toEqual([{ id: "principle:data.facts-only", how: "index" }, { id: "principle:code.server-judges", how: "skipped" }, { id: "principle:code.full", how: "full" }]);
    for (const x of r.loads) expect(r.text).toContain(x.id);
    expect(r.text).not.toContain("principle:code.old");
  });

  it("맥락 칸은 늘은 전문, 경로·부를 때는 색인으로 묶는다", () => {
    const body = ["### 늘 맥락", "`context:a` · 판 1", "글", "", "### 부를 때 맥락", "`context:b` · 판 1", "글", "- 실리는 때: 부를 때"].join("\n");
    expect(contextItems(contextsOf(body).contexts, "ctx")).toEqual({ always: [{ id: "context:a", from: "ctx", how: "full" }], onCall: [{ id: "context:b", from: "ctx", how: "index" }] });
  });

  const bundle: ContextBundle = { always: [{ id: "rule:a", from: "r", how: "full" }], onCall: [{ id: "principle:b", from: "p", how: "index" }, { id: "rule:a", from: "r", how: "index" }], byPath: [] };
  it("세션마다 실리는 의도는 묶음에서 겹침 없이 세고, 상한을 넘으면 빚 자리(key)와 값을 단다", () => {
    expect(listedIds(bundle)).toEqual(["rule:a", "principle:b"]);
    expect(compareContext({ maxListed: 1 }, bundle, [])).toEqual([expect.objectContaining({ key: "context:always-rules", value: 2 })]);
    // 고치는 길은 실제로 수를 줄이는 것만: 경로·부를 때로 옮겨도 색인 한 줄이 남는다. 꼭 넘기면 선언에 까닭
    expect(compareContext({ maxListed: 1 }, bundle, [])[0]!.say).toMatch(/옮겨도 색인 한 줄이 남아.*intent retire.*context\.maxListed와 context\.why/);
    expect(compareContext({ maxListed: 5 }, bundle, [])).toEqual([]);
  });

  it("하네스가 읽는 글에 묶음의 의도가 빠지면 그 하네스만 알린다(같나)", () => {
    const f = CONTEXT_LAYER.compare({ maxListed: 5 }, bundle, [{ agent: "claude", text: "`rule:a` `principle:b`" }, { agent: "agents-md", text: "`rule:a`" }]);
    expect(f).toEqual([expect.objectContaining({ key: "context:missing:agents-md", say: expect.stringContaining("principle:b") })]);
  });
});

describe("loadsReport(dna prepare --loads)", () => {
  it("실린 모양마다 id를 가르고, 지시 글 길이와 상한·적용 조건을 함께 적는다", () => {
    const b = { always: [{ id: "rule:a", from: "r", how: "full" as const }, { id: "rule:g", from: "r", how: "guarded" as const }], onCall: [{ id: "principle:i", from: "p", how: "index" as const }, { id: "rule:s", from: "r", how: "skipped" as const }], byPath: [{ name: "p", id: "rule:p", paths: ["src/**"], body: "# p", doc: "d", rev: 1, what: "w" }] };
    const r = loadsReport(b, { chars: 1200, budget: 24000, when: ["meadow"] });
    expect(r.json).toEqual({ when: ["meadow"], full: ["rule:a"], guarded: ["rule:g"], index: ["principle:i"], skipped: ["rule:s"], byPath: ["rule:p"], chars: 1200, budget: 24000 });
    expect(r.text).toContain("적용 조건 meadow");
    expect(r.text).toContain("- 조건이 맞지 않아 id만 1개: rule:s");
    expect(r.text).toContain("지시 글 1200자(상한 24000자)");
    expect(loadsReport({ always: [], onCall: [], byPath: [] }, { chars: 0, budget: 1 }).text).toContain("적용 조건 없음");
  });
  it("켠 묶음은 버전과 실은 모양을 적고, 없으면 json에 칸이 없다", () => {
    const packs = [{ id: "a", line: "운영", version: 4, how: "full" as const, items: 3, same: 1 }];
    const r = loadsReport(mergeBundles([{ always: [], onCall: [], byPath: [], packs }]), { chars: 0, budget: 1 });
    expect(r.json.packs).toEqual(packs);
    expect(r.text).toContain("- 묶음 운영 버전 4 전문 3개(이미 실린 1개는 뺌)");
    expect("packs" in loadsReport({ always: [], onCall: [], byPath: [] }, { chars: 0, budget: 1 }).json).toBe(false);
  });
  it("받은 선반은 선반·깊이·까닭마다 한 줄로 무엇을 왜 실었나를 적고, 선반이 없으면 json에 칸이 없다", () => {
    const o = { shelf: "운영 배움", depth: "line" as const, why: "운영 배움" };
    const b = { always: [{ id: "rule:own", from: "r", how: "full" as const }], onCall: [{ id: "rule:ops.a", from: "s", how: "index" as const, shelf: o }, { id: "rule:ops.b", from: "s", how: "index" as const, shelf: o }], byPath: [], memory: [{ ...o, count: 3 }, { shelf: "운영 배움", depth: "index" as const, count: 2 }] };
    const r = loadsReport(b, { chars: 10, budget: 20 });
    expect(r.json.shelves).toEqual([{ shelf: "운영 배움", depth: "line", why: "운영 배움", ids: ["rule:ops.a", "rule:ops.b"], memory: 3 }, { shelf: "운영 배움", depth: "index", ids: [], memory: 2 }]);
    expect(r.text).toContain("- 선반 운영 배움 한 줄 2개·메모리 3줄: rule:ops.a, rule:ops.b (왜: 운영 배움)");
    expect(r.text).toContain("- 선반 운영 배움 id만 0개·메모리 2줄 (왜: 까닭 없음)");
    expect("shelves" in loadsReport({ always: [], onCall: [], byPath: [] }, { chars: 0, budget: 1 }).json).toBe(false);
  });
});
