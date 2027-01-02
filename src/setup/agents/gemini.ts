/**
 * Gemini(Google 공식 Gemini CLI)의 지시 글과 훅 표. 일터 뿌리 GEMINI.md는 저장소가 제 것으로 커밋할 수 있어 쓰지 않고,
 * 지시 글은 자리 폴더의 GEMINI_RULES_FILE에 세우고(커밋하지 않는다) install-hooks가 사용자 설정 context.fileName에 그 경로를 더한다(domain/harness/gemini).
 * 훅은 Gemini 사용자 설정의 기기 디스패처가 자리 입구의 `hooks gemini <Gemini 때>`로 부르고, 입구가 Claude 모양 때로 옮겨 이 표(GEMINI_HOOKS_FILE)를 돌린다.
 * 허락(권한)은 세우지 않는다: Gemini 권한·믿기는 손(자리)이 정하고 neuron은 쓰지 않는다
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:meta.one-source@3
 */
import { blockParts, FRAME, sectionPieces, type AgentAdapter, ignoreSessionFiles, INSTRUCTIONS_BLOCK, loadedFrom, renderSections, setBlock, settingsHooks } from "../../frame";
import { GEMINI_EVENT_OF, GEMINI_HOOKS, GEMINI_HOOKS_FILE, GEMINI_RULES_FILE } from "../domain/harness/gemini";

const EVENTS: ReadonlySet<string> = new Set(Object.values(GEMINI_EVENT_OF));

/** gemini 훅 표(순수): 공통 훅 목록에서 Gemini가 줄 수 있는 사실만 바라는 것을, Gemini가 부르는 때(Claude 모양 이름)만 */
export function geminiHooksOf(hooks: Parameters<typeof settingsHooks>[1]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(settingsHooks({}, hooks, GEMINI_HOOKS)).filter(([event]) => EVENTS.has(event)));
}

export const gemini: AgentAdapter = {
  id: "gemini",
  serves: ["gemini"],
  permissions: false,
  hookShape: GEMINI_HOOKS,
  instructions: [GEMINI_RULES_FILE],
  // Gemini가 세션마다 싣는 것: context.fileName이 가리키는 자리 지시 글(과 저장소의 GEMINI.md)과 시작 훅이 넣는 글
  channels: (read, _list, hookText) => [...loadedFrom(GEMINI_RULES_FILE, read), ...hookText],
  edits: (setup, project) => [
    ignoreSessionFiles("gemini", [GEMINI_RULES_FILE, GEMINI_HOOKS_FILE]),
    { path: GEMINI_RULES_FILE, by: "gemini", what: "Gemini 지시 글(세울 때 원천에서, 사용자 설정 context.fileName이 가리킨다)", at: "session" as const, serves: "context" as const, parts: blockParts(INSTRUCTIONS_BLOCK, sectionPieces(setup.sections), [{ text: `# ${project.name}`, from: FRAME }]), next: () => setBlock(null, INSTRUCTIONS_BLOCK, renderSections(setup.sections), `# ${project.name}`) },
    ...(setup.hooks.length ? [{
      path: GEMINI_HOOKS_FILE, by: "gemini", what: "Gemini 훅 표(기기 디스패처가 부르는 자리 훅, 세울 때)", at: "session" as const, serves: "guard" as const,
      next: () => JSON.stringify({ hooks: geminiHooksOf(setup.hooks) }, null, 2) + "\n",
    }] : []),
  ],
};
