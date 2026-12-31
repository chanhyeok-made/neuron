/** 재기 읽기: 질문 검사, 표 그리기, 질문마다 답 짓기, MCP 한 줄 주고받기(구현 예의 읽기 모양은 그 구현 시험 ask.<구현>.test.ts) */
import { describe, expect, it } from "vitest";
import { answerOf, type EventRow, type Filter, type PairAsk, type PairValue, RECIPES, type TrendAsk, type TrendReader } from "./domain/answers";
import { askProblems, QUESTIONS, questionOf, renderAnswer } from "./domain/questions";
import { handleMcp, MCP_TOOLS } from "./mcp";
import type { MetricQuery } from "./ports";
import { ask } from "./use-cases";

describe("질문", () => {
  it("모르는 질문, 기간, 규칙 id 모양을 본다", () => {
    expect(askProblems("nope", { days: 30 })).toHaveLength(1);
    expect(askProblems("by-rule", { days: 0 })).toHaveLength(1);
    expect(askProblems("by-rev", { days: 30 })).toHaveLength(1);
    expect(askProblems("by-rev", { days: 30, rule: "x'); drop" })).toHaveLength(1);
    expect(askProblems("by-rev", { days: 30, rule: "rule:neuron.merge-own" })).toEqual([]);
  });
  it("답을 글 표로 그린다", () => {
    const t = renderAnswer(questionOf("by-rule")!, { days: 30 }, { columns: ["rule", "blocked", "leaked"], rows: [["principle:meta.one-channel", 3, 1]] });
    expect(t.split("\n")).toHaveLength(3);
    expect(renderAnswer(questionOf("by-rule")!, { days: 30 }, { columns: [], rows: [] })).toContain("아직 없어요");
  });
});

describe("묻기", () => {
  it("틀린 인자는 읽는 곳에 닿지 않는다", async () => {
    let called = false;
    const q: MetricQuery = { ask: async () => { called = true; return { ok: true, answer: { columns: [], rows: [] } }; } };
    expect((await ask(q, "by-rev", { days: 30 })).ok).toBe(false);
    expect(called).toBe(false);
  });
});

/** 가짜 읽는 곳: 사건·잴 것·거르기마다 정한 값을 준다 */
type Vals = Record<string, number | null>;
function fakeReader(values: (a: TrendAsk) => Vals, events: Record<string, EventRow[]> = {}, pairs: (a: PairAsk) => PairValue[] = () => [{ labels: ["a", "b"], value: 1 }]): TrendReader & { asks: TrendAsk[] } {
  const asks: TrendAsk[] = [];
  return {
    asks,
    async trend(a) { asks.push(a); return new Map(Object.entries(values(a))); },
    async pairs(a) { return pairs(a); },
    async events(e: string, _f?: readonly Filter[]) { return events[e] ?? []; },
  };
}
const has = (a: TrendAsk, key: string, value?: string) => (a.filters ?? []).some((f) => f.key === key && (value === undefined || ("value" in f && f.value === value)));

describe("질문마다 답 짓기", () => {
  it("모든 질문에 짓는 법이 있고, 답의 열 수가 선언과 같다", async () => {
    const r = fakeReader(() => ({ a: 1, "": 2 }), { "session.started": [{ uuid: "1", timestamp: "t", properties: { index: ["x@1"] } }], "source.mirrored": [{ uuid: "m", timestamp: "t", properties: { repo: "r", same: 1, offs: ["add:x:title"] } }], "said.nudged": [{ uuid: "2", timestamp: "t", properties: { said: "c#1", repo: "r" } }], "rule.leaked": [{ uuid: "3", timestamp: "t", properties: { rule: "rule:a.b", cause: "missing", ref: "c#1" } }], "render.compared": [{ uuid: "4", timestamp: "t", properties: { project: "p", outcome: "success" } }], "setup.prepared": [{ uuid: "5", timestamp: "t", properties: { project: "p", via: "neuron", fellBack: 0 } }], "hook.judged": [{ uuid: "6", timestamp: "t", properties: { project: "p", verdict: "none", shadow: "none" } }] });
    for (const q of QUESTIONS) {
      expect(RECIPES[q.id as keyof typeof RECIPES]).toBeTypeOf("function");
      const ans = await answerOf(r, q.id as keyof typeof RECIPES, { days: 7, rule: "rule:a.b" });
      expect(ans.columns).toEqual(q.columns);
      expect(ans.rows.length).toBeGreaterThan(0);
      for (const row of ans.rows) expect(row).toHaveLength(q.columns.length);
    }
  });
  it("턴의 입력 토큰은 입력·캐시 읽기·캐시 쓰기의 합을 토큰을 적은 턴 수로 나눈다(저장소·판 두 속성으로 묶는다)", async () => {
    const one = (value: number): PairValue[] => [{ labels: ["o/r", "0.301.0"], value }];
    const r = fakeReader(() => ({}), {}, (a) => {
      expect(a.by).toEqual(["repo", "dna"]);
      if (a.event === "session.started") return a.measure === "avg" ? one(1200) : [...one(3), { labels: ["o/r", ""], value: 2 }];
      if (a.measure === "sum") return one(a.property === "tokens_input" ? 100 : a.property === "tokens_cacheRead" ? 800 : 300);
      // 시작 없이 턴만 있는 짝도 줄이 된다. 이으면 같은 글이 되는 짝도 섞이지 않는다
      return (a.filters ?? []).some((f) => f.key === "tokens_input") ? one(4) : [...one(6), { labels: ["a / b", "c"], value: 7 }, { labels: ["a", "b / c"], value: 8 }];
    });
    expect((await answerOf(r, "context", { days: 7 })).rows).toEqual([
      ["a", "b / c", 0, null, 8, null],
      ["a / b", "c", 0, null, 7, null],
      ["o/r", null, 2, null, 0, null],
      ["o/r", "0.301.0", 3, 1200, 6, 300],
    ]);
  });
  it("500줄을 넘으면 앞 500줄만 주고 뺀 줄 수를 표 앞에 알린다. 딱 500줄이면 알리지 않는다", async () => {
    const answer = (size: number) => answerOf(fakeReader(() => Object.fromEntries(Array.from({ length: size }, (_, i) => [`c${i}`, 1]))), "commands", { days: 7 });
    const over = await answer(503);
    expect([over.rows.length, over.cut]).toEqual([500, 3]);
    expect(renderAnswer(questionOf("commands")!, { days: 7 }, over).split("\n")[1]).toContain("앞 500줄만 보여요. 뒤 3줄은 뺐어요");
    expect((await answer(500)).cut).toBeUndefined();
  });
  it("실패한 명령은 끝 코드가 있고 0이 아닌 것만 센다. 속성이 없는 나눔은 빈 칸(null)이다", async () => {
    const r = fakeReader((a): Vals => (a.measure === "total" ? (has(a, "exit") ? { prepare: 1 } : { prepare: 5, "": 2 }) : { prepare: a.measure === "max" ? 900.4 : 120.6, "": null }));
    const rows = (await answerOf(r, "commands", { days: 7 })).rows;
    expect(rows).toEqual([["prepare", 5, 1, 121, 900], [null, 2, 0, null, null]]);
    const failed = r.asks.find((a) => has(a, "exit"))!;
    expect(failed.filters).toEqual([{ key: "exit", operator: "is_set" }, { key: "exit", operator: "neq", value: "0" }]);
  });
  it("새 그리기 견줌은 자리(프로젝트, 없으면 저장소)마다 세고, 마지막 견줌의 다름은 한쪽에만 있는 파일까지 센다. 다름이 남은 자리가 먼저다", async () => {
    const ev = (uuid: string, timestamp: string, properties: Record<string, unknown>): EventRow => ({ uuid, timestamp, properties });
    const r = fakeReader(() => ({}), {
      "render.compared": [
        ev("2", "2026-12-09T02:00:00Z", { project: "a", repo: "unknown", outcome: "success", differ: 0, judgeDiffer: 0 }),
        ev("1", "2026-12-09T01:00:00Z", { project: "a", repo: "unknown", outcome: "failure", differ: 4, judgeDiffer: 1 }),
        ev("3", "2026-12-09T01:00:00Z", { repo: "o/b", outcome: "failure", differ: 1, onlyNow: 2, onlyNeuron: 1, judgeDiffer: 0 }),
        ev("4", "2026-12-09T03:00:00Z", { project: "c", outcome: "skipped", missed: 7 }),
      ],
    });
    expect((await answerOf(r, "renders", { days: 7 })).rows).toEqual([
      ["c", 1, 0, 0, 1, "skipped", null, null, "2026-12-09T03:00:00Z"],
      ["o/b", 1, 0, 1, 0, "failure", 4, 0, "2026-12-09T01:00:00Z"],
      ["a", 2, 1, 1, 0, "success", 0, 0, "2026-12-09T02:00:00Z"],
    ]);
  });
  it("나란히 쓰기는 자리마다 같음·다름·못 씀을 더하고(어긋남이 남은 자리가 먼저), 어긋난 쓰기 줄은 늦은 것부터 하나씩 편다", async () => {
    const ev = (uuid: string, timestamp: string, properties: Record<string, unknown>): EventRow => ({ uuid, timestamp, properties });
    const r = fakeReader(() => ({}), {
      "source.mirrored": [
        ev("1", "2026-12-18T01:00:00Z", { project: "a", outcome: "success", same: 3, differ: 0, missed: 0 }),
        ev("2", "2026-12-18T02:00:00Z", { repo: "o/b", outcome: "failure", same: 1, differ: 1, missed: 1, offs: ["setText:row00000000000001:body+row", "add:db00000000000001:missed.refused"] }),
        ev("3", "2026-12-18T03:00:00Z", { repo: "o/b", outcome: "failure", same: 0, differ: 0, missed: 1, offs: ["append:row00000000000002:missed.unreached", "틀린 줄"] }),
      ],
    });
    expect((await answerOf(r, "mirrored", { days: 7 })).rows).toEqual([
      ["o/b", 2, 1, 1, 2, "2026-12-18T03:00:00Z"],
      ["a", 1, 3, 0, 0, "2026-12-18T01:00:00Z"],
    ]);
    expect((await answerOf(r, "mirrored-off", { days: 7 })).rows).toEqual([
      ["2026-12-18T03:00:00Z", "o/b", "append", "row00000000000002", "missed.unreached"],
      ["2026-12-18T02:00:00Z", "o/b", "add", "db00000000000001", "missed.refused"],
      ["2026-12-18T02:00:00Z", "o/b", "setText", "row00000000000001", "body+row"],
    ]);
  });
  it("그리기 길은 via가 있는 세우기만 자리마다 세고, neuron에서 돌아간 것을 따로 센다. 마지막에 까닭이 있는 자리가 먼저다", async () => {
    const ev = (uuid: string, timestamp: string, properties: Record<string, unknown>): EventRow => ({ uuid, timestamp, properties });
    const r = fakeReader(() => ({}), {
      "setup.prepared": [
        ev("1", "2026-12-09T01:00:00Z", { project: "a", via: "neuron", fellBack: 0 }),
        ev("2", "2026-12-09T02:00:00Z", { project: "a", via: "neuron", fallback: "timeout", fellBack: 3 }),
        ev("3", "2026-12-09T03:00:00Z", { project: "a", via: "neuron", fellBack: 0 }),
        ev("4", "2026-12-09T01:00:00Z", { repo: "o/b", via: "now", fallback: "bad-switch", fellBack: 0 }),
        ev("5", "2026-12-09T01:00:00Z", { project: "c", via: "now", fellBack: 0 }),
        ev("6", "2026-12-09T01:00:00Z", { project: "d", outcome: "same" }),
      ],
      // 세션 잇기의 메모리 읽기(걸음 8의 2)는 "<자리> 메모리"로 따로 센다. 읽은 길이 없는 시작 낭비 줄은 세지 않는다
      "session.start_waste": [
        ev("7", "2026-12-09T04:00:00Z", { project: "a", via: "neuron", fallback: "unreachable", fellBack: 1 }),
        ev("8", "2026-12-09T05:00:00Z", { project: "a", bytes_total: 10 }),
      ],
    });
    expect((await answerOf(r, "draw", { days: 7 })).rows).toEqual([
      ["a 메모리", 1, 0, 1, 0, "neuron", "unreachable", "2026-12-09T04:00:00Z"],
      ["o/b", 1, 0, 0, 1, "now", "bad-switch", "2026-12-09T01:00:00Z"],
      ["a", 3, 2, 1, 0, "neuron", null, "2026-12-09T03:00:00Z"],
      ["c", 1, 0, 0, 1, "now", null, "2026-12-09T01:00:00Z"],
    ]);
  });
  it("훅 판정 나란히는 자리마다 갈린 때와 버린 막음을 세고, 마지막 갈린 훅을 보이며, 갈린 자리가 먼저다", async () => {
    const ev = (uuid: string, timestamp: string, properties: Record<string, unknown>): EventRow => ({ uuid, timestamp, properties });
    const r = fakeReader(() => ({}), {
      "hook.judged": [
        ev("1", "2026-12-11T01:00:00Z", { project: "a", verdict: "none", shadow: "none" }),
        ev("2", "2026-12-11T02:00:00Z", { project: "b", verdict: "block", shadow: "none", differHooks: ["agent.said"], droppedBlocks: ["agent.said"] }),
        ev("3", "2026-12-11T03:00:00Z", { project: "b", verdict: "block", shadow: "block" }),
        ev("4", "2026-12-11T01:30:00Z", { project: "b", verdict: "none", shadow: "none", differHooks: ["session.start"] }),
      ],
    });
    expect((await answerOf(r, "judged", { days: 7 })).rows).toEqual([
      ["b", 3, 2, 1, 2, 1, "agent.said", "2026-12-11T02:00:00Z"],
      ["a", 1, 0, 0, 0, 0, null, null],
    ]);
  });
  it("열린 사람 말은 알린 글(said·옛 saids) 가운데 정한 글이 없는 것이다", async () => {
    const r = fakeReader(() => ({}), {
      "said.nudged": [{ uuid: "1", timestamp: "2026-11-02T00:00:00Z", properties: { said: "a#1", repo: "o/b" } }, { uuid: "2", timestamp: "2026-11-01T00:00:00Z", properties: { saids: ["a#1", "a#2"], repo: "o/a" } }],
      "said.settled": [{ uuid: "3", timestamp: "2026-11-03T00:00:00Z", properties: { said: "a#2" } }],
    });
    expect((await answerOf(r, "said-open", { days: 7 })).rows).toEqual([["a#1", "o/a", "2026-11-01T00:00:00Z"]]);
  });
  it("뿌리마다 고장은 같은 규칙·같은 ref 하나로 세고, 걸린 때는 샌 때부터 처음 반영을 적은 때까지다", async () => {
    const leak = (uuid: string, timestamp: string, p: Record<string, string>): EventRow => ({ uuid, timestamp, properties: { cause: "misread", ...p } });
    const r = fakeReader(() => ({}), {
      "rule.leaked": [
        // 같은 고장을 처음 적고(샌 때와 함께), 반영한 뒤 같은 ref로 다시 적었다(뒤 줄의 샌 때가 늦어도 이른 것을 쓴다)
        leak("1", "2026-11-02T00:00:00Z", { rule: "rule:a.b", ref: "c#1", happened: "2026-11-01T00:00:00.000Z" }),
        leak("2", "2026-11-03T06:00:00Z", { rule: "rule:a.b", ref: "c#1", happened: "2026-11-01T12:00:00.000Z", fixed: "pr/1" }),
        // 반영을 두 번 적어도 처음 것
        leak("3", "2026-11-05T00:00:00Z", { rule: "rule:a.b", ref: "c#2", happened: "2026-11-04T00:00:00.000Z", fixed: "pr/2" }),
        leak("4", "2026-11-06T00:00:00Z", { rule: "rule:a.b", ref: "c#2", fixed: "pr/3" }),
        // 반영이 없는 고장, ref가 없는 줄(줄마다 하나, 열린 목록엔 닫을 길이 없어 넣지 않는다)
        leak("5", "2026-11-07T00:00:00Z", { rule: "rule:a.b", ref: "c#3" }),
        leak("6", "2026-11-08T00:00:00Z", { rule: "unknown" }),
        leak("7", "2026-11-09T00:00:00Z", { rule: "unknown" }),
      ],
    });
    expect((await answerOf(r, "roots", { days: 30 })).rows).toEqual([
      ["rule:a.b", 3, 2, 1, 39, 54, "2026-11-07T00:00:00Z"],
      ["unknown", 2, 0, 2, null, null, "2026-11-09T00:00:00Z"],
    ]);
    expect((await answerOf(r, "roots-open", { days: 30 })).rows).toEqual([["rule:a.b", "c#3", null, "2026-11-07T00:00:00Z"]]);
  });
  it("같은 ref라도 반영한 뒤에 다시 샌 줄은 새 고장이라 열린 목록에 남는다", async () => {
    const leak = (uuid: string, timestamp: string, p: Record<string, string>): EventRow => ({ uuid, timestamp, properties: { rule: "unknown", cause: "missing", ref: "monitor:deploy/x", ...p } });
    const r = fakeReader(() => ({}), {
      "rule.leaked": [
        leak("1", "2026-11-27T03:00:00Z", { happened: "2026-11-27T01:00:00.000Z" }),
        leak("2", "2026-11-27T05:00:00Z", { happened: "2026-11-27T01:00:00.000Z", fixed: "pr/1", fixed_at: "2026-11-27T04:00:00.000Z" }),
        // 고친 뒤 같은 점검이 다시 울렸고 아직 반영이 없다
        leak("3", "2026-12-05T11:00:00Z", { happened: "2026-12-05T10:00:00.000Z" }),
      ],
    });
    expect((await answerOf(r, "roots", { days: 30 })).rows).toEqual([["unknown", 2, 1, 1, 3, 3, "2026-12-05T10:00:00.000Z"]]);
    expect((await answerOf(r, "roots-open", { days: 30 })).rows).toEqual([["unknown", "monitor:deploy/x", "2026-12-05T10:00:00.000Z", "2026-12-05T11:00:00Z"]]);
  });
  it("반영한 때(fixed_at)를 적었으면 적은 때 대신 그것으로, 여럿이면 가장 이른 반영으로 잰다", async () => {
    const r = fakeReader(() => ({}), {
      "rule.leaked": [
        // 열하루 뒤에 몰아 적었지만 고친 PR은 샌 다음 날 합쳐졌다
        { uuid: "1", timestamp: "2026-11-27T00:00:00Z", properties: { rule: "rule:a.b", cause: "ignored", ref: "feedback:r1", happened: "2026-11-16T00:00:00.000Z", fixed: "pr/1", fixed_at: "2026-11-17T06:00:00.000Z" } },
        { uuid: "2", timestamp: "2026-11-20T00:00:00Z", properties: { rule: "rule:a.b", cause: "ignored", ref: "feedback:r1", fixed: "pr/0" } },
      ],
    });
    expect((await answerOf(r, "roots", { days: 30 })).rows).toEqual([["rule:a.b", 1, 1, 0, 30, 30, "2026-11-16T00:00:00.000Z"]]);
  });
});

describe("MCP", () => {
  const deps = { ask: async (q: string, d: number, r?: string) => ({ ok: true, text: `${q} ${d} ${r ?? ""}`.trim() }), leak: async (x: { rule: string; cause: string | undefined }) => ({ ok: !!x.cause, text: `${x.rule} ${x.cause}` }) };
  it("처음 인사와 도구 목록", async () => {
    expect(await handleMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, deps, "0.0.0")).toMatchObject({ result: { protocolVersion: "2025-03-26", serverInfo: { name: "neuron" } } });
    expect(await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }, deps, "0")).toMatchObject({ result: { tools: MCP_TOOLS } });
    expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, deps, "0")).toBeNull();
  });
  it("도구를 부르면 받은 함수의 답을 글로 돌려준다", async () => {
    expect(await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "metrics_ask", arguments: { question: "by-rule" } } }, deps, "0")).toMatchObject({ result: { content: [{ text: "by-rule 30" }], isError: false } });
    expect(await handleMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "record_leak", arguments: { rule: "unknown" } } }, deps, "0")).toMatchObject({ result: { isError: true } });
    expect(await handleMcp({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "x" } }, deps, "0")).toMatchObject({ error: { code: -32602 } });
  });
});
