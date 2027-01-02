/**
 * Grok(xAI 공식 Grok CLI)의 지시 글과 훅 표. Grok은 .gitignore에 걸린 지시 파일을 읽지 않아서(AGENTS.override.md·CLAUDE.local.md가 실리지 않는다),
 * 지시 글은 자리 폴더의 GROK_RULES_FILE에 세우고(커밋하지 않는다) install-hooks가 .grok/rules/dna.md 링크로 건다(domain/harness/grok).
 * 훅은 Grok 사용자 훅 자리의 기기 디스패처가 자리 입구의 `hooks grok <때>`로 부르고, 입구가 이 표(GROK_HOOKS_FILE, Claude 모양)를 돌린다.
 * 허락(권한)은 세우지 않는다: Grok 권한은 손(자리)이 일터의 .grok/config.toml로 정하고 neuron은 그 파일을 쓰지 않는다
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:meta.one-source@3
 */
import { blockParts, FRAME, sectionPieces, type AgentAdapter, ignoreSessionFiles, INSTRUCTIONS_BLOCK, loadedFrom, renderSections, setBlock, settingsHooks } from "../../frame";
import { GROK_EVENTS, GROK_HOOKS, GROK_HOOKS_FILE, GROK_RULES_FILE, GROK_START_FILE } from "../domain/harness/grok";

const EVENTS: ReadonlySet<string> = new Set(GROK_EVENTS);

/** grok 훅 표(순수): 공통 훅 목록에서 Grok이 줄 수 있는 사실만 바라는 것을, Grok이 부르는 때만 */
export function grokHooksOf(hooks: Parameters<typeof settingsHooks>[1]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(settingsHooks({}, hooks, GROK_HOOKS)).filter(([event]) => EVENTS.has(event)));
}

export const grok: AgentAdapter = {
  id: "grok",
  serves: ["grok"],
  permissions: false,
  hookShape: GROK_HOOKS,
  instructions: [GROK_RULES_FILE],
  // Grok이 세션마다 싣는 것: 커밋한 지시 파일(AGENTS.md 등)과 .grok/rules 링크가 가리키는 지시 글·시작 글(시작 훅이 넣는 글)
  channels: (read, _list, hookText) => [...loadedFrom(GROK_RULES_FILE, read), ...hookText],
  edits: (setup, project) => [
    ignoreSessionFiles("grok", [GROK_RULES_FILE, GROK_START_FILE, GROK_HOOKS_FILE]),
    { path: GROK_RULES_FILE, by: "grok", what: "Grok 지시 글(세울 때 원천에서, .grok/rules/dna.md 링크가 가리킨다)", at: "session" as const, serves: "context" as const, parts: blockParts(INSTRUCTIONS_BLOCK, sectionPieces(setup.sections), [{ text: `# ${project.name}`, from: FRAME }]), next: () => setBlock(null, INSTRUCTIONS_BLOCK, renderSections(setup.sections), `# ${project.name}`) },
    ...(setup.hooks.length ? [{
      path: GROK_HOOKS_FILE, by: "grok", what: "Grok 훅 표(기기 디스패처가 부르는 자리 훅, 세울 때)", at: "session" as const, serves: "guard" as const,
      next: () => JSON.stringify({ hooks: grokHooksOf(setup.hooks) }, null, 2) + "\n",
    }] : []),
  ],
};
