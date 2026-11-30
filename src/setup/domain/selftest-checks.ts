/**
 * 모듈이 단 훅마다 스스로 시험 칸 하나(순수): 그 훅 명령을 이 자리에서 하네스 모양 입력으로 돌려 탈 없이 끝나는지 본다.
 * 훅 목록과 칸이 같은 선언에서 나와(구현 하나), 훅을 더하면 칸도 저절로 는다. 입력은 막을 까닭이 없는 무던한 사실이라 초록은 "막지 않고 끝났다"
 * @intent principle:code.one-implementation@1 principle:code.declared-implemented@1
 */
import type { Moment } from "../../contracts/harness";
import type { Check, HookCallFacts } from "../../contracts/selftest";
import type { Hook } from "./setup";

/** 때마다 무던한 사실: 제 자리의 README를 고치고, 아무 일 없는 셸 명령을 돌리고, 지시 글이 실린 것 */
const CALM: Record<Moment, HookCallFacts> = {
  "session-start": { source: "startup" },
  "user-prompt": { prompt: "dna 스스로 시험" },
  "before-edit": { edits: ["README.md"] },
  "after-edit": { edits: ["README.md"] },
  "before-tool": { shell: "true" },
  "after-tool": { shell: "true" },
  stop: {},
  "instructions-loaded": { loaded: { file: "README.md", reason: "session_start" } },
};

export function hookChecks(hooks: readonly Hook[]): Check[] {
  return hooks.map((h) => {
    const mode = h.run.trim().split(/\s+/).pop() ?? h.run;
    return { id: `${h.by}.hook.${h.event}.${mode}`, title: `${h.event} 훅(${mode})이 이 자리에서 막지 않고 끝난다`, probe: "hook", perHarness: true, hook: { moment: h.event, run: h.run, facts: CALM[h.event] } };
  });
}
