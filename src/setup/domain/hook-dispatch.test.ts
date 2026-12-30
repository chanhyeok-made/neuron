/**
 * 훅 이름(hookIdOf): 재기에 싣는 이름은 neuron이 세운 스크립트의 자리와 문뿐이고, 명령 글은 싣지 않는다
 * @intent rule:neuron.measure-events@1
 */
import { inlineHookOf } from "./hook-loop";
import { describe, expect, it } from "vitest";
import { checkEvent, SHAPE } from "../../metrics/domain/event";
import { blockedHooks, hookIdOf, hookWavesOf, inputPrintOf, judgedOf, mergeHookOutputs, windowStartText } from "./hook-dispatch";
import { settingsHooks } from "./hook-settings";
import type { Hook } from "./setup";
import { PLACE_DIRS } from "../../contracts/place";

describe("훅 이름", () => {
  // @intent rule:neuron.checks-guard@1 principle:code.tests-earn-place@1
  it("PreToolUse의 deny만 낸 훅도 합친 뒤 막고, 여러 디스패처를 지나도 까닭과 막은 훅을 잃지 않는다", () => {
    const outs = [{ code: 0, out: '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"넘김을 읽어요"}}', err: "", hook: "pack.docs-push" }];
    const expected = { decision: "block", reason: "넘김을 읽어요", hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "넘김을 읽어요" } };
    const merged = mergeHookOutputs("PreToolUse", outs);
    expect(JSON.parse(merged ?? "null")).toEqual(expected);
    expect(blockedHooks(outs)).toEqual(["pack.docs-push"]);
    expect(JSON.parse(mergeHookOutputs("PreToolUse", [{ code: 0, out: merged!, err: "" }])!)).toEqual(expected);
    expect(JSON.parse(mergeHookOutputs("PreToolUse", [{ code: 0, out: '{"hookSpecificOutput":{"permissionDecision":"deny"}}', err: "" }])!).hookSpecificOutput.permissionDecision).toBe("deny");
  });
  it("dna 스크립트의 묶음(없으면 파일)과 문, 문을 거친 명령은 마지막 스크립트, 아니면 other", () => {
    expect(hookIdOf('"$CLAUDE_PROJECT_DIR"/.dna/dna.mjs prepare --hook')).toBe("dna.prepare");
    expect(hookIdOf('"$CLAUDE_PROJECT_DIR"/.dna/agent.mjs owned .dna/pack/pack-hook.sh session-start')).toBe("pack.session-start");
    expect(hookIdOf('"$CLAUDE_PROJECT_DIR"/.dna/session/session.mjs start')).toBe("session.start");
    expect(hookIdOf('"$CLAUDE_PROJECT_DIR"/.dna/agent.mjs inbox')).toBe("agent.inbox");
    // 새 자리 폴더(이름 neuron 3층): 같은 훅은 폴더 이름과 상관없이 같은 이름이다. 함수에 적은 폴더 이름이 자리 폴더 값과 맞아야 한다
    expect(hookIdOf('"$CLAUDE_PROJECT_DIR"/.neuron/agent.mjs owned .neuron/pack/pack-hook.sh session-start')).toBe("pack.session-start");
    for (const d of PLACE_DIRS) expect(hookIdOf(`"$CLAUDE_PROJECT_DIR"/${d}/agent.mjs inbox`), d).toBe("agent.inbox");
    for (const c of ["echo 비밀 글", '"$CLAUDE_PROJECT_DIR"/hello.sh', "exit 1", ""]) expect(hookIdOf(c), c).toBe("other");
  });
  it("시작 훅 재기 줄(입구 measureStart의 모양)은 이벤트 모양을 지나고, 훅 이름이 아닌 글은 막힌다", () => {
    const line = { kind: "hook.ran", source: "hook", hook: "session-start", verdict: "none", judges: ["place-hooks"], calls: 4, failed: 1, hooks: ["pack.session-start"], ms: 12 };
    expect(checkEvent(line, SHAPE)).toEqual([]);
    expect(checkEvent({ ...line, hooks: ["echo 비밀"] }, SHAPE)).not.toEqual([]);
  });
  it("끝 훅 재기 줄(입구 measureStop의 모양)은 막은 훅 이름과 이어 가는 끝을 싣고, 막은 훅은 합치기가 막는 것과 같다", () => {
    const line = { kind: "hook.ran", source: "hook", hook: "stop", verdict: "none", judges: ["place-hooks"], calls: 3, blocked: ["agent.end", "pack.stop"], again: true, ms: 40 };
    expect(checkEvent(line, SHAPE)).toEqual([]);
    expect(checkEvent({ ...line, blocked: ["echo 비밀"] }, SHAPE)).not.toEqual([]);
    const outs = [
      { code: 0, out: '{"decision":"block","reason":"a"}', err: "", hook: "agent.end" },
      { code: 2, out: "", err: "b", hook: "pack.stop" },
      { code: 2, out: "", err: "", hook: "agent.said" }, // 까닭 없는 2는 합치기도 막지 않는다
      { code: 127, out: '{"decision":"block"}', err: "", hook: "agent.paths" }, // 띄우지 못한 훅은 막지 않는다
      { code: 0, out: '{"hookSpecificOutput":{"additionalContext":"c"}}', err: "", hook: "agent.guard" },
    ];
    expect(blockedHooks(outs)).toEqual(["agent.end", "pack.stop"]);
    expect(JSON.parse(mergeHookOutputs("Stop", outs) ?? "{}")).toMatchObject({ decision: "block", reason: "a\n\nb" });
    expect(blockedHooks(outs.slice(2))).toEqual([]);
    expect(JSON.parse(mergeHookOutputs("Stop", outs.slice(2)) ?? "{}").decision).toBeUndefined();
  });
});

describe("훅 물결(hookWavesOf)", () => {
  // 자리 파일을 바꿀 수 있는 훅(first)은 먼저 혼자, 나머지는 다 끝난 뒤 함께 돈다(전화 대화 56be89deb4e207daa3f5 차례 13: 차례로 돌아 원천 GET이 줄지어 쌓였다)
  it("세우기가 first 훅 명령에 단 표시를 입구가 읽어, first 훅은 차례대로 혼자, 나머지는 한 물결로 묶는다", () => {
    const shape = { provides: [], editTools: "Edit", shellTools: "Bash" };
    const hooks: Hook[] = [
      { by: "a", event: "session-start", run: ".dna/a.mjs" },
      { by: "dna", event: "session-start", run: ".dna/dna.mjs prepare --hook", first: true },
      { by: "b", event: "session-start", run: ".dna/b.mjs" },
      { by: "c", event: "session-start", run: ".dna/c.mjs", first: true },
      { by: "d", event: "session-start", run: ".dna/d.mjs" },
    ];
    const commands = settingsHooks({}, hooks, shape).SessionStart!.flatMap((m) => m.hooks.map((h) => h.command));
    expect(hookWavesOf(commands)).toEqual([[1], [3], [0, 2, 4]]);
  });
  it("first가 없으면 한 물결, 훅이 없으면 물결도 없고, 인자에 같은 글이 있어도 이름=1 꼴이 아니면 표시가 아니다", () => {
    expect(hookWavesOf(["x", "y"])).toEqual([[0, 1]]);
    expect(hookWavesOf([])).toEqual([]);
    expect(hookWavesOf(["echo NEURON_HOOK_FIRST=0 x", "echo XNEURON_HOOK_FIRST=1 x"])).toEqual([[0, 1]]);
  });
  it("옛 판이 세운 훅 표의 옛 이름도 알아본다: 먼저 도는 표시는 혼자 돌고, 이 자리 판정은 자식 없이 돈다", () => {
    expect(hookWavesOf(["x", "DNA_HOOK_FIRST=1 y", "z"])).toEqual([[1], [0, 2]]);
    const at = { file: "/r/.neuron/agent.mjs", mode: "guard" };
    for (const name of ["NEURON", "DNA"]) expect(inlineHookOf(`${name}_HOOK_BUDGET=60 "$CLAUDE_PROJECT_DIR"/.neuron/agent.mjs guard`, "/r", [".neuron/agent.mjs"], ["guard"])).toEqual(at);
  });
});

describe("windowStartText", () => {
  const start = "사본 10초 전\n\n작업 기록 안내\n\n## 프로젝트 메모리(m)\n\n머리말\n\n- 사실 하나";
  it("새 창은 모두 싣고, 이어 연 창은 이미 실은 덩이를 빼고 뺀 것을 한 줄로 밝힌다", () => {
    const first = windowStartText(start, [], true);
    expect(first.text).toBe(start);
    const again = windowStartText(start.replace("10초", "3분"), first.seen, false);
    expect(again.text).toBe("사본 3분 전\n\n이어 연 창이라 이 창에 이미 실은 시작 글 2덩이(메모리·안내 등)는 다시 싣지 않았어요: 위의 첫 시작 글을 그대로 봐요.");
  });
  it("머리 아래 글이 하나라도 바뀌면 머리째 다시 싣는다", () => {
    const first = windowStartText(start, [], true);
    expect(windowStartText(start.replace("사실 하나", "사실 둘"), first.seen, false).text).toContain("## 프로젝트 메모리(m)\n\n머리말\n\n- 사실 둘");
  });
  it("다시 새 창(압축·비우기)이면 지난 지문을 버리고 모두 싣는다", () => {
    const first = windowStartText(start, [], true);
    expect(windowStartText(start, first.seen, true).text).toBe(start);
  });
});

describe("훅 판정 나란히(걸음 6b): 옛 표와 새 표", () => {
  const table = { rev: 1, hooks: {
    "agent.end": [{ judge: "one-project", moment: "stop", item: "hook:judge.one-project.stop", mayBlock: true }],
    "agent.said": [{ judge: "said", moment: "stop", item: "hook:judge.said.stop", mayBlock: false }],
    "session.start": [{ judge: "memory", moment: "session-start", item: null, mayBlock: false }],
  } };
  // @intent principle:code.side-by-side@1 principle:code.tests-earn-place@1
  it("막지 못한다고 적은 항목의 막음은 새 표가 버리고, 항목 없는 판정 훅은 갈린 것으로, 표에 없는 훅은 두 표에서 같게 센다", () => {
    expect(judgedOf([{ hook: "agent.end", blocked: false }, { hook: "agent.said", blocked: true }, { hook: "pack.stop", blocked: false }], table))
      .toEqual({ judges: ["one-project", "said"], moments: ["stop"], verdict: "block", shadow: "none", blocked: ["agent.said"], differ: ["agent.said"], dropped: ["agent.said"] });
    expect(judgedOf([{ hook: "agent.end", blocked: true }, { hook: "pack.stop", blocked: true }], table))
      .toEqual({ judges: ["one-project"], moments: ["stop"], verdict: "block", shadow: "block", blocked: ["agent.end", "pack.stop"], differ: [], dropped: [] });
    expect(judgedOf([{ hook: "session.start", blocked: false }], table))
      .toEqual({ judges: ["memory"], moments: ["session-start"], verdict: "none", shadow: "none", blocked: [], differ: ["session.start"], dropped: [] });
  });
  it("판정 훅이 없는 때와 틀린 표는 견주지 않는다", () => {
    expect(judgedOf([{ hook: "pack.stop", blocked: true }], table)).toBeNull();
    for (const t of [null, "x", { hooks: null }, {}]) expect(judgedOf([{ hook: "agent.end", blocked: false }], t)).toBeNull();
  });
  it("재기 줄(입구 measureJudged의 모양)은 이벤트 모양을 지나고, 입력은 지문 8자만 싣는다", () => {
    expect(inputPrintOf("")).toBe("811c9dc5");
    expect(inputPrintOf('{"a":1}')).toMatch(/^[0-9a-f]{8}$/);
    expect(inputPrintOf('{"a":1}')).not.toBe(inputPrintOf('{"a":2}'));
    const line = { kind: "hook.judged", source: "hook", hook: "stop", print: inputPrintOf("x"), verdict: "block", shadow: "none", judges: ["said"], calls: 3, blocked: ["agent.said"], differHooks: ["agent.said"], droppedBlocks: ["agent.said"] };
    expect(checkEvent(line, SHAPE)).toEqual([]);
    expect(checkEvent({ ...line, print: "비밀 글" }, SHAPE)).not.toEqual([]);
    expect(checkEvent({ ...line, shadow: undefined }, SHAPE)).not.toEqual([]);
  });
});
