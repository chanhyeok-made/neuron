import { supplierContribution } from "./domain/hook-suppliers";
/**
 * 선언 + 사실 → 바랄 파일 고치기와 할 일(순수). 켠 모듈이 저마다 조각을 내고(서로 모른다), 모은 가운데 설정을 출력마다 옮긴다:
 * 고른 에이전트 어댑터(지시·훅·권한), 켠 CI(check 단계). 무엇을 빼도 나머지는 그대로 돈다
 */
import { assembly } from "../assembly";
import { ciRequirements, githubCi, repoSecretsOf } from "./ci/github";
import type { AgentAdapter } from "./domain/agent";
import type { AgentId } from "./domain/config";
import type { NeuronConfig } from "./domain/config";
import type { Channel } from "./domain/context";
import type { FileEdit } from "./domain/edit";
import type { Facts } from "./domain/facts";
import type { NeuronModule, Need } from "./domain/module";
import type { HookShape } from "./domain/hook-settings";
import { mergeRequirements, type Requirement, requirementsAt } from "./domain/requirement";
import { type AgentSetup, mergeSetups } from "./domain/setup";
import { emptyBundle, mergeBundles } from "./domain/context-bundle";
import { packSection } from "./domain/pack-section";
import { judgeMadeOf, MODULES } from "./modules";
import { hookShadowEdits } from "./domain/hook-items";
import { worklogPackOf } from "./modules/worklog";

export type Composed = { setup: AgentSetup; edits: FileEdit[]; needs: Need[]; /** CI가 읽는 저장소 비밀 이름 */ secrets: string[] };

export function compose(c: NeuronConfig, facts: Facts, modules: readonly NeuronModule[] = MODULES, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): Composed {
  // 모듈은 하네스를 모른다: 고른 어댑터가 늘 읽는 지시 파일은 여기서 사실로 넘긴다
  const f: Facts = { ...facts, instructions: instructionFilesOf(c, agents, facts.harness) };
  const parts = [...modules.filter((m) => m.enabled(c)).map((m) => m.contribute(c, f)), supplierContribution(f.hookSuppliers)];
  const setup = mergeSetups(parts.map((p) => p.setup ?? {}));
  // 켠 묶음은 모든 모듈의 글 뒤 마지막 절이다: 앞 절이 전문으로 실은 의도를 알아야 겹치지 않고, 글 상한이 있는 하네스가 뒤를 자르면 묶음부터 잘린다(저장소 규칙이 먼저다)
  if (c.intent?.packs?.length) {
    const p = packSection({ packs: c.intent.packs, already: new Set((setup.context?.always ?? []).filter((i) => i.how === "full").map((i) => i.id)) });
    setup.sections = [...setup.sections, { id: "packs", title: "묶음", body: p.body, pieces: p.pieces, from: p.from }];
    setup.context = mergeBundles([setup.context, { ...emptyBundle(), packs: p.loads }]);
  }
  if (f.hookExecution) setup.executionRoot = f.hookExecution.directory;
  const picked = harnessesOf(c, agents, facts.harness);
  const agentEdits = picked.flatMap((id) => agents[id]!.edits(setup, c.project, picked.filter((a) => a !== id), f.listed ?? {}, f.files ?? {}, f.above));
  const agentNeeds = picked.flatMap((id) => agents[id]!.needs?.(setup, f.listed ?? {}) ?? []);
  // check(CI)가 읽는 비밀: 켠 모듈이 CI 장소에 바란 비밀
  const checkSecrets = [...new Set(requirementsAt(modules.filter((m) => m.enabled(c)).flatMap((m) => m.requires?.(c) ?? []), "ci").flatMap((r) => (r.kind === "secret" ? [r.env] : [])))];
  const ci = githubCi(c.ci, checkSecrets, (k) => !!f.secrets[k], f.plantedWorkflows ?? [], f.packageJson !== false);
  const secrets = repoSecretsOf(c.ci, checkSecrets);
  // 훅 그림자 표(걸음 6b): 모든 모듈의 훅을 아는 곳이 여기 하나라 다 모은 뒤 짓는다(판정이 켜지는 만든 설정은 render-diff와 같은 값)
  const shadow = hookShadowEdits(c, setup.hooks, judgeMadeOf(c, setup), facts.toolHookItems ? { items: facts.toolHookItems, pack: worklogPackOf(c) } : undefined);
  const edits = [...parts.flatMap((p) => p.edits ?? []), ...agentEdits, ...shadow, ...ci.edits];
  return { setup, edits, needs: [...parts.flatMap((p) => p.needs ?? []), ...agentNeeds, ...ci.needs], secrets };
}

/**
 * 세울 하네스(한 곳): 프로젝트는 하네스를 고르지 않는다(구성도 문서 14df4ee6, 하네스는 5층 어댑터만 안다).
 * 작업 환경이 고른다: 세션 설정의 하네스가 있으면 그 하네스를 섬기는 어댑터만, 없으면(저장소 apply·check) 아는 어댑터 모두.
 * 옛 선언의 agents 칸은 읽지 않는다(agent 모듈이 지우라고 알린다)
 */
export const harnessesOf = (_c: NeuronConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents, harness?: AgentAdapter["serves"][number]): AgentId[] =>
  (Object.keys(agents) as AgentId[]).filter((id) => !harness || agents[id]!.serves.includes(harness));

/** 고른 하네스 어댑터가 읽는 파일(지금 글을 사실로 모은다) */
export const agentFilesOf = (c: NeuronConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => [...new Set(harnessesOf(c, agents).flatMap((id) => agents[id]?.wants?.files ?? []))];

/** 고른 하네스 어댑터가 세션을 열 때 늘 읽는 지시 파일 */
export const instructionFilesOf = (c: NeuronConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents, harness?: AgentAdapter["serves"][number]): string[] => [...new Set(harnessesOf(c, agents, harness).flatMap((id) => agents[id]?.instructions ?? []))];

/** 이 하네스가 읽는 지시 파일(그 하네스를 섬기는 고른 어댑터의 것) */
export const instructionFilesFor = (c: NeuronConfig, harness: AgentAdapter["serves"][number], agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => [...new Set(harnessesOf(c, agents).flatMap((id) => (agents[id]?.serves.includes(harness) ? agents[id]!.instructions : [])))];

/** 고른 하네스 어댑터마다 세션을 열 때 실리는 통로(재기·check가 센다) */
/** 훅을 다는 하네스마다 줄 수 있는 사실(4층 판정 대조의 보기): 어댑터가 넘긴 훅 모양에서 */
export const hookShapesOfAgents = (c: NeuronConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): { harness: string; provides: HookShape["provides"] }[] =>
  harnessesOf(c, agents).flatMap((a) => { const s = agents[a]?.hookShape; return s ? [{ harness: a, provides: s.provides }] : []; });
/** 허락을 설치하지 못하는 하네스(5층 어댑터 계약의 "못 하는 것") */
export const harnessGaps = (c: NeuronConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => harnessesOf(c, agents).filter((a) => agents[a] && !agents[a]!.permissions);
export const channelsOfAgents = (c: NeuronConfig, read: (path: string) => string | null, list: (dir: string) => readonly string[], hookText: readonly Channel[], agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): { agent: string; channels: Channel[]; maxBytes?: number }[] =>
  harnessesOf(c, agents).flatMap((id) => { const a = agents[id]; return a ? [{ agent: id, channels: a.channels(read, list, hookText), ...(a.maxBytes ? { maxBytes: a.maxBytes } : {}) }] : []; });

/** 고른 하네스 어댑터가 맡는 폴더(그 아래 목록을 사실로 모은다) */
export const agentDirsOf = (c: NeuronConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => [...new Set(harnessesOf(c, agents).flatMap((id) => agents[id]?.wants?.dirs ?? []))];

/** 이 선언이 장소마다 바라는 것: 켠 모듈과 켠 CI가 낸 것을 하나로(같은 비밀은 장소를 합친다). `dna env`·secrets·check가 이 목록 하나를 읽는다 */
export function requirementsOf(c: NeuronConfig, modules: readonly NeuronModule[] = MODULES): Requirement[] {
  return mergeRequirements([...modules.filter((m) => m.enabled(c)).flatMap((m) => m.requires?.(c) ?? []), ...ciRequirements(c.ci)]);
}
