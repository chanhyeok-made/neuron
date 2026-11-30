/** 하네스 기록 읽기: Claude transcript와 Codex rollout을 같은 TurnLog로 옮기고, 재기는 그것만 보고 호출마다의 이벤트를 만든다 */
import { describe, expect, it } from "vitest";
import { eventProblems, SHAPE } from "../../../metrics/domain/event";
import { turnDraftsOf, turnOf } from "../../../metrics/domain/signal";
import { claudeToolKind, claudeTurnLogOf } from "./claude-code";
import { codexToolKind, codexTurnLogOf } from "./codex";

const T = (x: object) => JSON.stringify(x);
const at = (s: number) => new Date(Date.UTC(2026, 10, 9, 12, 0, s)).toISOString();

/** Claude: 응답 하나가 내용 조각마다 줄로 오고, 도구 결과는 user 줄의 tool_result */
const claude = [
  T({ type: "user", promptId: "p1", timestamp: at(0), message: { role: "user", content: "ㄱㄱ" } }),
  T({ type: "assistant", timestamp: at(2), version: "2.1.317", message: { id: "msg_1", model: "claude-x", usage: { input_tokens: 2, output_tokens: 10, cache_read_input_tokens: 500, cache_creation_input_tokens: 30 }, content: [{ type: "thinking" }] } }),
  T({ type: "assistant", timestamp: at(3), message: { id: "msg_1", model: "claude-x", stop_reason: "tool_use", usage: { input_tokens: 2, output_tokens: 10, cache_read_input_tokens: 500, cache_creation_input_tokens: 30 }, content: [{ type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "ls" } }] } }),
  T({ type: "user", timestamp: at(7), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", is_error: true, content: "x".repeat(40) }] } }),
  T({ type: "assistant", timestamp: at(9), message: { id: "msg_2", model: "claude-x", stop_reason: "end_turn", usage: { input_tokens: 3, output_tokens: 20, cache_read_input_tokens: 540 }, content: [{ type: "text" }] } }),
];

/** Codex(2026-11 Mac 기록의 칸 모양): 응답마다 token_usage_record, 도구는 custom_tool_call과 그 결과. input_tokens는 캐시 읽은 것을 품는다 */
const codex = [
  T({ type: "session_meta", timestamp: at(0), payload: { cli_version: "0.130.0" } }),
  T({ type: "event_msg", timestamp: at(0), payload: { type: "task_started", turn_id: "turn-a" } }),
  T({ type: "turn_context", timestamp: at(0), payload: { turn_id: "turn-a", model: "gpt-x" } }),
  T({ type: "event_msg", timestamp: at(0), payload: { type: "task_started", turn_id: "turn-b" } }),
  T({ type: "response_item", timestamp: at(1), payload: { type: "message", role: "user" } }),
  T({ type: "response_item", timestamp: at(3), payload: { type: "custom_tool_call", call_id: "call_1", name: "exec", input: "gh pr view", status: "completed" } }),
  T({ type: "token_usage_record", timestamp: at(3), payload: { response_id: "resp_1", usage: { input_tokens: 1000, cached_input_tokens: 800, cache_write_input_tokens: 0, output_tokens: 50 } } }),
  T({ type: "response_item", timestamp: at(8), payload: { type: "custom_tool_call_output", call_id: "call_1", output: [{ type: "text", text: "y".repeat(80) }] } }),
  T({ type: "event_msg", timestamp: at(8), payload: { type: "token_count", info: { last_token_usage: { input_tokens: 1 } } } }),
  T({ type: "token_usage_record", timestamp: at(10), payload: { response_id: "resp_1", usage: { input_tokens: 1200, cached_input_tokens: 1000, output_tokens: 30 } } }),
  "{반쯤 쓴 줄",
];

describe("Claude 기록 읽기", () => {
  it("응답마다 호출 하나(줄이 여럿이어도), 도구 결과의 실패·글자 수, 걸린 시간", () => {
    expect(claudeTurnLogOf(claude, "p1")).toEqual({
      version: "2.1.317", model: "claude-x",
      calls: [
        { id: "msg_1", model: "claude-x", input: 2, output: 10, cacheRead: 500, cacheWrite: 30, stop: "tool_use", ms: 2000 },
        { id: "msg_2", model: "claude-x", input: 3, output: 20, cacheRead: 540, cacheWrite: 0, stop: "end_turn", ms: 2000 },
      ],
      tools: [{ id: "toolu_1", name: "Bash", kind: "bash", call: 0, result: 40, error: true, ms: 4000 }],
    });
  });
  it("도구 이름은 종류로만", () => {
    expect(["Bash", "Edit", "Read", "Grep", "WebSearch", "mcp__notes__start_work", "Agent", "Mystery"].map(claudeToolKind)).toEqual(["bash", "edit", "read", "search", "web", "mcp", "agent", "other"]);
  });
});

describe("Codex 기록 읽기", () => {
  it("마지막 턴(task_started)부터, 응답 기록마다 호출 하나, 캐시 읽은 것은 입력에서 뺀다. token_count는 응답 기록이 있으면 세지 않는다", () => {
    expect(codexTurnLogOf(codex)).toEqual({
      version: "0.130.0", model: "gpt-x",
      calls: [
        { id: "resp_1-0", model: "gpt-x", input: 200, output: 50, cacheRead: 800, cacheWrite: 0, ms: 3000 },
        { id: "resp_1-1", model: "gpt-x", input: 200, output: 30, cacheRead: 1000, cacheWrite: 0, ms: 2000 },
      ],
      tools: [{ id: "call_1", name: "exec", kind: "bash", call: 0, result: 80, ms: 5000 }],
    });
  });
  it("턴 id를 주면 그 턴부터", () => expect(codexTurnLogOf(codex, "turn-a")?.calls).toHaveLength(2));
  it("옛 판(응답 기록 없이 token_count만)은 last_token_usage로 센다", () => {
    const old = [T({ type: "event_msg", payload: { type: "user_message" } }), T({ type: "event_msg", payload: { type: "token_count", info: { last_token_usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 2 } } } })];
    expect(codexTurnLogOf(old)?.calls).toEqual([{ id: "c0", input: 6, output: 2, cacheRead: 4, cacheWrite: 0 }]);
  });
  it("턴을 못 찾으면 null", () => expect(codexTurnLogOf([T({ type: "session_meta", payload: {} })])).toBeNull());
  it("도구 이름은 종류로만", () => {
    expect(["exec", "shell", "apply_patch", "read_file", "list_dir", "web_search", "mcp__docs__x", "docs.read_doc", "spawn_agent", "mystery"].map(codexToolKind)).toEqual(["bash", "bash", "edit", "read", "search", "web", "mcp", "mcp", "agent", "other"]);
  });
});

describe("호출마다의 이벤트(turnDraftsOf)", () => {
  it("모델 호출은 턴 아래 span, 도구 호출은 부른 모델 호출 아래. 모두 계약 가림을 지난다", () => {
    const d = turnDraftsOf(codexTurnLogOf(codex)!, "turn-b", SHAPE);
    expect(d).toEqual([
      { kind: "llm.called", source: "hook", trace: "turn-b", span: "resp_1-0", parent: "turn-b", model: "gpt-x", tokens: { input: 200, output: 50, cacheRead: 800, cacheWrite: 0 }, size: 1000, ms: 3000 },
      { kind: "llm.called", source: "hook", trace: "turn-b", span: "resp_1-1", parent: "turn-b", model: "gpt-x", tokens: { input: 200, output: 30, cacheRead: 1000, cacheWrite: 0 }, size: 1200, ms: 2000 },
      { kind: "tool.called", source: "hook", trace: "turn-b", span: "call_1", parent: "resp_1-0", tool: "bash", name: "exec", size: 20, ms: 5000 },
    ]);
    for (const e of d) expect(eventProblems(e as never)).toEqual([]);
  });
  it("모르는 멈춘 까닭은 other, id·이름 모양이 아니면 차례 id·이름 뺌(내용이 섞여 나가지 않게)", () => {
    const d = turnDraftsOf({ calls: [{ id: "a b", input: 1, output: 1, cacheRead: 0, cacheWrite: 0, stop: "weird" }], tools: [{ id: "x y", name: "rm -rf /", kind: "other", call: 0 }] }, "t", SHAPE);
    expect(d).toEqual([
      { kind: "llm.called", source: "hook", trace: "t", span: "c0", parent: "t", tokens: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, size: 1, stop: "other" },
      { kind: "tool.called", source: "hook", trace: "t", span: "t0", parent: "c0", tool: "other" },
    ]);
  });
  it("Claude 기록도 같은 요약을 낸다(하네스를 몰라도)", () => {
    const t = turnOf(claudeTurnLogOf(claude)!, SHAPE);
    expect(t).toMatchObject({ calls: 2, tools: { bash: 1 }, tokens: { input: 5, output: 30, cacheRead: 1040, cacheWrite: 30 }, context: { start: 532, end: 543, peak: 543 }, grew: { Bash: 11 } });
  });
});
