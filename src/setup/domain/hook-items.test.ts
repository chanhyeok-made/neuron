/** 훅을 항목으로(걸음 6a): 판정 8개의 when 식이 모듈 표와 모든 사실 조합에서 같고, 경계 확인과 승인·pin 빼기가 맞다 @intent principle:code.side-by-side@1 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { DnaConfig } from "./config";
import { checkHookItem, compareJudgeTables, drawHookItems, HOOK_SHADOW_FILE, type HookItem, hookShadowEdits, JUDGE_ITEMS, judgeTableOfItems, shadowTableOf } from "./hook-items";
import type { Hook } from "./setup";
import { judgeNeeds } from "./judges";

const SHA = "a".repeat(64), OTHER = "b".repeat(64);

describe("판정 8개: 항목 표와 모듈 표", () => {
  it("선언·만든 설정의 모든 조합(2^9)에서 켜진 판정과 때가 같다", () => {
    let both = 0;
    for (let bits = 0; bits < 1 << 9; bits++) {
      const on = (i: number) => !!(bits & (1 << i));
      const c = {
        ...(on(0) ? { session: { memory: { doc: "m" } } } : {}),
        ...(on(1) ? { feedback: { inbox: "i" } } : {}),
        ...(on(2) ? { worklog: {} } : {}),
        ...(on(3) ? { intent: { ...(on(4) ? { home: "h" } : {}) } } : {}),
        ...(on(5) ? { guards: false } : {}),
      } as unknown as DnaConfig;
      const m = { pathRules: on(6) ? 2 : 0, workTool: on(7), phone: on(8) };
      const modules = judgeNeeds({ config: c, made: m });
      expect(compareJudgeTables(modules, judgeTableOfItems(JUDGE_ITEMS, c, m))).toEqual({ onlyModules: [], onlyItems: [] });
      if (modules.length) both++;
    }
    // 빈 견줌을 같음으로 세지 않는다: 켜진 판정이 있는 조합이 대부분이어야 한다
    expect(both).toBeGreaterThan(400);
  });
  it("항목 하나가 빠지면 모듈만 쪽에 그 판정의 때가 나온다", () => {
    const c = { intent: {} } as unknown as DnaConfig, m = { pathRules: 0, workTool: false, phone: false };
    const less = JUDGE_ITEMS.filter((i) => i.id !== "hook:judge.turn-end.stop");
    expect(compareJudgeTables(judgeNeeds({ config: c, made: m }), judgeTableOfItems(less, c, m))).toEqual({ onlyModules: ["turn-end stop"], onlyItems: [] });
  });
});

describe("종류 hook 경계 확인", () => {
  const postTool = { moment: "after-tool", match: "mcp__.*__done", call: { command: "tool-hook.sh", args: ["post-tool"] }, pin: { "tool-hook.sh": SHA, "tool-hook.mjs": SHA }, timeoutSec: 15, onFail: "open", async: true, mayBlock: false };
  it("도구 묶음의 비동기 after-tool 모양은 받는다", () => {
    expect(checkHookItem("hook:tool.post-tool", postTool).ok).toBe(true);
  });
  it("틀린 칸은 까닭과 함께 거절한다", () => {
    const bad = (patch: Record<string, unknown>) => { const r = checkHookItem("x", { ...postTool, ...patch }); return r.ok ? [] : r.errors; };
    expect(bad({ onFail: undefined })).toEqual(["onFail: block 또는 open(기본값 없음)"]);
    expect(bad({ mayBlock: undefined })).toEqual(["mayBlock: 참/거짓(꼭)"]);
    expect(bad({ call: { command: "/Users/x/.claude/tool/tool-hook.sh" }, pin: { "tool-hook.sh": SHA } })).toEqual(["call.command: 묶음 안 상대 경로", "pin: call.command 파일이 pin에 있어야 해요"]);
    expect(bad({ call: { command: "../tool-hook.sh" }, pin: { "../tool-hook.sh": SHA } })).toEqual(["call.command: 묶음 안 상대 경로", "pin.../tool-hook.sh: 상대 경로 → 16진 64자"]);
    expect(bad({ pin: undefined })).toEqual(["pin: call.command면 꼭(경로 → sha256)"]);
    expect(bad({ mayBlock: true })).toEqual(["async 훅은 막음을 낼 수 없어요(mayBlock false)"]);
    expect(bad({ timeoutSec: 90 })).toEqual(["timeoutSec: 1~60 정수"]);
    expect(bad({ when: { all: ["worklog", "weather"] } })).toEqual(["when.all[1]: 모르는 사실 이름 weather(WHEN_FACTS에 없어요)"]);
    expect(bad({ call: { builtin: "x", command: "a.sh" } })).toEqual(["call: builtin 또는 command 하나"]);
  });
});

describe("그리기: 승인·pin", () => {
  const c = {} as DnaConfig, m = { pathRules: 0, workTool: false, phone: false };
  const tool = (id: string, onFail: "block" | "open"): HookItem => ({ id, moment: "stop", call: { command: "h.sh" }, pin: { "h.sh": SHA }, onFail, mayBlock: true });
  it("승인 없는 것과 pin이 다른 것은 빼고, block이면 멈출 까닭으로 낸다", () => {
    const items = [tool("a", "block"), tool("b", "open"), tool("c", "block"), tool("d", "open")];
    const r = drawHookItems(items, c, m, [{ item: "c", pin: { "h.sh": OTHER } }, { item: "d", pin: { "h.sh": SHA } }]);
    expect(r.drawn.map((i) => i.id)).toEqual(["d"]);
    expect(r.excluded).toEqual([
      { item: "a", why: "not_approved", stop: true },
      { item: "b", why: "not_approved", stop: false },
      { item: "c", why: "pin_mismatch", stop: true },
    ]);
  });
  it("꾸러미 안 판정(builtin)은 승인 없이 그리고, when이 거짓이면 그리지도 빼지도 않는다", () => {
    const r = drawHookItems([{ id: "j", moment: "stop", call: { builtin: "turn-end" }, onFail: "open", mayBlock: true, when: "intent" }, { ...tool("t", "block"), when: "phone" }], { intent: {} } as unknown as DnaConfig, m, []);
    expect(r).toEqual({ drawn: [expect.objectContaining({ id: "j" })], excluded: [] });
  });
});

describe("그림자 표(걸음 6b)", () => {
  // @intent principle:code.side-by-side@1 principle:code.tests-earn-place@1
  it("막음을 내는 판정의 때만 mayBlock이다: 끝 훅 넷(메모리 접기·작업 기록·작업 문서·사람 말)과 남의 자리·경로 규칙 끝·턴 끝", () => {
    const blocks = JUDGE_ITEMS.filter((i) => i.mayBlock).map((i) => i.id).sort();
    expect(blocks).toEqual(["hook:judge.doc-signals.stop", "hook:judge.memory.stop", "hook:judge.one-project.before-edit", "hook:judge.one-project.stop", "hook:judge.path-rules.stop", "hook:judge.said.stop", "hook:judge.turn-end.stop", "hook:judge.worklog.stop"]);
  });
  it("켜진 판정의 그 때 훅마다 훅 이름으로 그린 항목을 잇고(없으면 null), 꺼진 판정·판정의 때가 아닌 훅·판정 없는 훅은 싣지 않는다", () => {
    const hooks: Hook[] = [
      { by: "agent", judge: "said", event: "stop", run: ".neuron/agent.mjs said" },
      { by: "agent", judge: "turn-end", event: "stop", run: ".neuron/agent.mjs guard" },
      { by: "agent", judge: "path-rules", event: "stop", run: ".neuron/agent.mjs paths" },
      { by: "session", judge: "memory", event: "after-edit", run: ".neuron/session/session.mjs mirror", async: true },
      { by: "agent", event: "stop", run: ".neuron/agent.mjs stop", async: true },
    ];
    const drawn = JUDGE_ITEMS.filter((i) => i.judge === "said" || i.judge === "memory");
    const needs = [{ judge: "said" as const, moments: ["stop" as const] }, { judge: "turn-end" as const, moments: ["stop" as const] }, { judge: "memory" as const, moments: ["session-start" as const, "stop" as const] }];
    expect(shadowTableOf(hooks, drawn, needs)).toEqual({ rev: 1, hooks: {
      "agent.said": [{ judge: "said", moment: "stop", item: "hook:judge.said.stop", mayBlock: true }],
      "agent.guard": [{ judge: "turn-end", moment: "stop", item: null, mayBlock: false }],
    } });
  });
  it("하네스 입구(intent)가 있는 자리만 세션 파일로 만든다", () => {
    const m = { pathRules: 0, workTool: false, phone: false };
    expect(hookShadowEdits({} as DnaConfig, [], m)).toEqual([]);
    const edits = hookShadowEdits({ intent: {} } as unknown as DnaConfig, [{ by: "agent", judge: "turn-end", event: "stop", run: ".neuron/agent.mjs guard" }, { by: "agent", judge: "path-rules", event: "stop", run: ".neuron/agent.mjs paths" }], m);
    const file = edits.find((e) => e.path === HOOK_SHADOW_FILE)!;
    expect(file).toMatchObject({ at: "session", serves: "guard" });
    // 경로 규칙 0인 자리: 경로 규칙 훅은 옛 표에 있어도 판정이 꺼져 싣지 않는다(다름으로 세지 않는다)
    expect(JSON.parse(file.next(null)).hooks).toEqual({ "agent.guard": [{ judge: "turn-end", moment: "stop", item: "hook:judge.turn-end.stop", mayBlock: true }] });
    expect(edits.some((e) => e.path === ".gitignore")).toBe(true);
  });
});
