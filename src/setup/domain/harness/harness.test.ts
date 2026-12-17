/** 하네스마다 한 파일: 입구의 하네스 표에 하네스마다 한 줄이 오르고, 입구 스크립트에 실리는 함수는 바깥 이름 없이 같은 글을 낸다 */
import { describe, expect, it } from "vitest";
import { assembly, harnessIds, harnessTable } from "../../../assembly";
import { embedFunctions, embedValues, harnessTableFunctions, harnessTableRuntime } from "../script";
import { CLAUDE_EVENTS, HOOK_IO_FUNCTIONS } from "../hook-io";
import { shq } from "../shell";
import { deviceCommand } from "../device-dispatch";

describe("하네스 표", () => {
  it("깐 하네스마다 입구 조각 하나가 제 줄을 더한다(빠진 하네스도, 두 번 오른 하네스도 없다)", () => {
    const HARNESSES = harnessIds();
    const runtime = assembly().harnesses.scripts.map((h) => h.runtime).join("\n");
    for (const h of HARNESSES) expect(runtime.split(`HARNESS_HOOKS[${JSON.stringify(h)}] =`).length - 1).toBe(1);
    expect(runtime.split("HARNESS_HOOKS[").length - 1).toBe(HARNESSES.length);
    // 하네스마다 제 기록(transcript·rollout)을 계약 TurnLog로 읽는 어댑터를 단다(턴 끝 재기가 하네스를 모르고 부른다)
    expect(runtime.match(/turnLog: \w+TurnLogOf/g)).toHaveLength(HARNESSES.length);
  });
  it("깐 하네스 표는 입구에 HARNESS_TABLE로 실려 조립의 표와 같은 값으로 돈다(번역은 이름 있는 함수만, 같이 싣는 함수와 겹쳐도 한 번만, 다른 함수가 같은 이름이면 멈춘다)", () => {
    const scripts = assembly().harnesses.scripts;
    const script = embedValues({ CLAUDE_EVENTS }) + "\n" + embedFunctions([...HOOK_IO_FUNCTIONS, ...harnessTableFunctions(scripts)]) + "\n" + harnessTableRuntime(scripts) + "\nreturn HARNESS_TABLE;";
    const loaded = new Function(script)() as Record<string, { factsOf: (...a: unknown[]) => { session?: string }; outputOf: (...a: unknown[]) => unknown }>;
    const strip = (t: object) => JSON.parse(JSON.stringify(t));
    expect(strip(loaded)).toEqual(strip(harnessTable()));
    for (const h of harnessIds()) {
      expect(loaded[h]!.factsOf("stop", { session_id: "s" }, {}).session, h).toBe("s");
      expect(loaded[h]!.outputOf("stop", { kind: "none" }), h).toBeNull();
    }
    const arrow = { ...scripts[0]!, harness: { ...scripts[0]!.harness, factsOf: (() => ({})) as never } };
    expect(() => harnessTableFunctions([arrow])).toThrow(/이름 있는 함수/);
    // 다른 하네스 구현이 같은 이름의 다른 함수를 내면 표가 이름으로 부를 때 하나가 가려진다: 조립에서 멈춘다(같은 함수를 같이 쓰는 것은 된다)
    const twin = { ...scripts[0]!, harness: { ...scripts[0]!.harness, id: "twin", factsOf: new Function(`return ${String(scripts[0]!.harness.factsOf).replace(/\{/, "{ /* 다른 몸 */")}`)() as never } };
    expect(() => harnessTableFunctions([scripts[0]!, twin])).toThrow(/이름이 다른 함수와 겹쳐요/);
    expect(() => embedFunctions([scripts[0]!.harness.factsOf as never, twin.harness.factsOf])).toThrow(/이름이 같아요/);
    expect(() => harnessTableFunctions([scripts[0]!, { ...scripts[0]!, harness: { ...scripts[0]!.harness, id: "same-fns" } }])).not.toThrow();
  });
  it("실려 도는 함수가 안에 둔 셸 감싸기는 공통 shq와 같은 글이다(작은따옴표가 든 자리)", () => {
    const root = "/w/it's here";
    expect(deviceCommand(`${root}/dispatch.mjs`, "codex", "Stop", false)).toBe(`node ${shq(`${root}/dispatch.mjs`)} codex Stop # dna-hoist-dispatch`);
  });
});

/** 대화 기록을 글로(맥락 끝 훅이 하네스 이름을 모르고 읽는 길) @intent concept:context@1 */
it("Claude 대화 기록을 사람·모델·도구 줄로 옮기고, 곁가지·메타 줄과 from 앞은 뺀다", () => {
  const claude = harnessTable()["claude-code"]!;
  const lines = [
    JSON.stringify({ type: "user", message: { content: "앞 차례" } }),
    JSON.stringify({ type: "user", message: { content: "안녕, 나는 미나야" } }),
    JSON.stringify({ type: "user", isMeta: true, message: { content: "메타" } }),
    JSON.stringify({ type: "assistant", isSidechain: true, message: { content: [{ type: "text", text: "곁가지" }] } }),
    JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "반가워요" }, { type: "tool_use", name: "read", input: { conv: "c" } }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: [{ type: "text", text: "x".repeat(1502) }] }] } }),
    "{쓰는 중",
  ];
  expect(claude.turnText!(lines, 1)).toBe(`[사람] 안녕, 나는 미나야\n[모델] 반가워요\n[도구 부름 read] {"conv":"c"}\n[도구 결과] ${"x".repeat(1500)}…(2자 줄임)`);
});
