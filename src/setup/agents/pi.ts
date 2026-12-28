/**
 * pi(@earendil-works/pi-coding-agent)의 저장소 훅 표: pi에는 셸 훅 설정이 없어서, neuron 확장(domain/harness/pi)이 이벤트마다 기기 디스패처를 부르고
 * 디스패처가 이 자리 입구의 `hooks pi <때>`로 이 표(.dna/pi-hooks.json, Claude 모양)를 돌린다. 세울 때 만들고 커밋하지 않는다.
 * 지시 글은 따로 세우지 않는다: pi는 AGENTS.override.md를 읽으니 agents-md 어댑터가 세운 것을 그대로 싣는다(같은 글을 두 번 두지 않는다).
 * 허락(권한)은 세우지 않는다: pi는 도구마다 묻지 않는다
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:meta.one-source@3
 */
import { type AgentAdapter, ignoreSessionFiles, loadedFrom, settingsHooks } from "../../frame";
import { AGENTS_OVERRIDE } from "../domain/harness/codex";
import { PI_EVENTS, PI_HOOKS, PI_HOOKS_FILE } from "../domain/harness/pi";
import { PRODUCT } from "../../frame";

const EVENTS: ReadonlySet<string> = new Set(PI_EVENTS);

/** pi 훅 표(순수): 공통 훅 목록에서 pi가 줄 수 있는 사실만 바라는 것을, pi 확장이 부르는 때만 */
export function piHooksOf(hooks: Parameters<typeof settingsHooks>[1]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(settingsHooks({}, hooks, PI_HOOKS)).filter(([event]) => EVENTS.has(event)));
}

export const pi: AgentAdapter = {
  id: "pi",
  serves: ["pi"],
  permissions: false,
  hookShape: PI_HOOKS,
  // 늘 읽는 지시 파일은 agents-md가 세운 AGENTS.override.md(그 어댑터가 pi도 섬기고, 세우는 것도 그쪽 한 곳이다)
  instructions: [],
  // pi가 세션마다 싣는 것: 폴더마다 AGENTS.override.md·AGENTS.md·CLAUDE.md 가운데 처음 것 하나(pi 1.5.2 resource-loader loadContextFileFromDir)와 시작 훅이 넣는 글(세션 시작 메시지)
  channels: (read, _list, hookText) => [...loadedFrom(read(AGENTS_OVERRIDE) !== null ? AGENTS_OVERRIDE : read("AGENTS.md") !== null ? "AGENTS.md" : "CLAUDE.md", read), ...hookText],
  edits: (setup) => [
    ignoreSessionFiles("pi", [PI_HOOKS_FILE]),
    ...(setup.hooks.length ? [{
      path: PI_HOOKS_FILE, by: "pi", what: `pi 훅 표(${PRODUCT} 확장이 부르는 자리 훅, 세울 때)`, at: "session" as const, serves: "guard" as const,
      next: () => JSON.stringify({ hooks: piHooksOf(setup.hooks) }, null, 2) + "\n",
    }] : []),
  ],
};
