import { supplierContribution } from "./domain/hook-suppliers";
/**
 * 선언 + 사실 → 바랄 파일 고치기와 할 일(순수). 켠 모듈이 저마다 조각을 내고(서로 모른다), 모은 가운데 설정을 출력마다 옮긴다:
 * 고른 에이전트 어댑터(지시·훅·권한), 켠 CI(check 단계). 무엇을 빼도 나머지는 그대로 돈다
 */
import { assembly } from "../assembly";
import { ciRequirements, githubCi, madeEdits, repoSecretsOf } from "./ci/github";
import type { AgentAdapter } from "./domain/agent";
import type { AgentId } from "./domain/config";
import type { DnaConfig } from "./domain/config";
import type { Channel } from "./domain/context";
import type { FileEdit } from "./domain/edit";
import type { Facts } from "./domain/facts";
import type { DnaModule, Need } from "./domain/module";
import type { HookShape } from "./domain/hook-settings";
import { mergeRequirements, type Requirement, requirementsAt } from "./domain/requirement";
import { type AgentSetup, mergeSetups } from "./domain/setup";
import { judgeMadeOf, MODULES } from "./modules";
import { placeMoves } from "./domain/place-move";
import { hookShadowEdits } from "./domain/hook-items";
import { worklogPackOf } from "./modules/worklog";

export type Composed = { setup: AgentSetup; edits: FileEdit[]; needs: Need[]; /** CI가 읽는 저장소 비밀 이름 */ secrets: string[] };

export function compose(c: DnaConfig, facts: Facts, modules: readonly DnaModule[] = MODULES, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): Composed {
  // 모듈은 하네스를 모른다: 고른 어댑터가 늘 읽는 지시 파일은 여기서 사실로 넘긴다
  const f: Facts = { ...facts, instructions: instructionFilesOf(c, agents, facts.harness) };
  const parts = [...modules.filter((m) => m.enabled(c)).map((m) => m.contribute(c, f)), supplierContribution(f.hookSuppliers)];
  const setup = mergeSetups(parts.map((p) => p.setup ?? {}));
  if (f.hookExecution) setup.executionRoot = f.hookExecution.directory;
  const picked = harnessesOf(c, agents, facts.harness);
  const agentEdits = picked.flatMap((id) => agents[id]!.edits(setup, c.project, picked.filter((a) => a !== id), f.listed ?? {}, f.files ?? {}, f.above));
  const agentNeeds = picked.flatMap((id) => agents[id]!.needs?.(setup, f.listed ?? {}) ?? []);
  // check(CI)가 읽는 비밀: 켠 모듈이 CI 장소에 바란 비밀
  const checkSecrets = [...new Set(requirementsAt(modules.filter((m) => m.enabled(c)).flatMap((m) => m.requires?.(c) ?? []), "ci").flatMap((r) => (r.kind === "secret" ? [r.env] : [])))];
  const ci = c.ci?.provider === "github" ? githubCi(c.ci, checkSecrets, (k) => !!f.secrets[k], f.workflows ?? [], f.packageJson !== false) : { edits: [], needs: [] };
  const secrets = c.ci?.provider === "github" ? repoSecretsOf(c.ci, checkSecrets) : [];
  // 훅 그림자 표(걸음 6b): 모든 모듈의 훅을 아는 곳이 여기 하나라 다 모은 뒤 짓는다(판정이 켜지는 만든 설정은 render-diff와 같은 값)
  const shadow = hookShadowEdits(c, setup.hooks, judgeMadeOf(c, setup), facts.toolHookItems ? { items: facts.toolHookItems, pack: worklogPackOf(c) } : undefined);
  const edits = [...parts.flatMap((p) => p.edits ?? []), ...agentEdits, ...shadow, ...ci.edits];
  // 새 판 받기를 켠 저장소의 만든 파일 목록: 모든 고치기를 아는 곳이 여기 하나라 다 모은 뒤 CI에 넘긴다.
  // 원천 글을 잠깐 못 읽었으면(네트워크, 옛 글로 견딘다) 그 글에서 나오는 고치기가 빠져 목록이 틀린다: 그때는 지난 목록(과 계약 선언의 새 판 받기 손)을 그대로 둔다(꾸러미 사본이 대신하는 spare는 빼고)
  const partial = Object.keys(f.docErrors).some((id) => !f.spare?.includes(id));
  const made = c.ci?.provider === "github" ? madeEdits(c.ci, edits, { intent: !!c.intent, packageJson: f.packageJson !== false, partial, files: f.files, pushers: c.pushers }) : { edits: [], needs: [] };
  // 자리 폴더 옮기기: 모든 고치기(만든 파일 목록까지)를 안 뒤에 옛 폴더 쌍둥이를 걷는다
  const all = [...edits, ...made.edits];
  return { setup, edits: [...all, ...placeMoves(all)], needs: [...parts.flatMap((p) => p.needs ?? []), ...agentNeeds, ...ci.needs, ...made.needs], secrets };
}

/**
 * 세울 하네스(한 곳): 프로젝트는 하네스를 고르지 않는다(구성도 문서 14df4ee6, 하네스는 5층 어댑터만 안다).
 * 작업 환경이 고른다: 세션 설정의 하네스가 있으면 그 하네스를 섬기는 어댑터만, 없으면(저장소 apply·check) 아는 어댑터 모두.
 * 옛 선언의 agents 칸은 읽지 않는다(agent 모듈이 지우라고 알린다)
 */
export const harnessesOf = (_c: DnaConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents, harness?: AgentAdapter["serves"][number]): AgentId[] =>
  (Object.keys(agents) as AgentId[]).filter((id) => !harness || agents[id]!.serves.includes(harness));

/** 고른 하네스 어댑터가 읽는 파일(지금 글을 사실로 모은다) */
export const agentFilesOf = (c: DnaConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => [...new Set(harnessesOf(c, agents).flatMap((id) => agents[id]?.wants?.files ?? []))];

/** 고른 하네스 어댑터가 세션을 열 때 늘 읽는 지시 파일 */
export const instructionFilesOf = (c: DnaConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents, harness?: AgentAdapter["serves"][number]): string[] => [...new Set(harnessesOf(c, agents, harness).flatMap((id) => agents[id]?.instructions ?? []))];

/** 이 하네스가 읽는 지시 파일(그 하네스를 섬기는 고른 어댑터의 것) */
export const instructionFilesFor = (c: DnaConfig, harness: AgentAdapter["serves"][number], agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => [...new Set(harnessesOf(c, agents).flatMap((id) => (agents[id]?.serves.includes(harness) ? agents[id]!.instructions : [])))];

/** 고른 하네스 어댑터마다 세션을 열 때 실리는 통로(재기·check가 센다) */
/** 훅을 다는 하네스마다 줄 수 있는 사실(4층 판정 대조의 보기): 어댑터가 넘긴 훅 모양에서 */
export const hookShapesOfAgents = (c: DnaConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): { harness: string; provides: HookShape["provides"] }[] =>
  harnessesOf(c, agents).flatMap((a) => { const s = agents[a]?.hookShape; return s ? [{ harness: a, provides: s.provides }] : []; });
/** 허락을 설치하지 못하는 하네스(5층 어댑터 계약의 "못 하는 것") */
export const harnessGaps = (c: DnaConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => harnessesOf(c, agents).filter((a) => agents[a] && !agents[a]!.permissions);
export const channelsOfAgents = (c: DnaConfig, read: (path: string) => string | null, list: (dir: string) => readonly string[], hookText: readonly Channel[], agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): { agent: string; channels: Channel[]; maxBytes?: number }[] =>
  harnessesOf(c, agents).flatMap((id) => { const a = agents[id]; return a ? [{ agent: id, channels: a.channels(read, list, hookText), ...(a.maxBytes ? { maxBytes: a.maxBytes } : {}) }] : []; });

/** 고른 하네스 어댑터가 맡는 폴더(그 아래 목록을 사실로 모은다) */
export const agentDirsOf = (c: DnaConfig, agents: Readonly<Record<string, AgentAdapter>> = assembly().harnesses.agents): string[] => [...new Set(harnessesOf(c, agents).flatMap((id) => agents[id]?.wants?.dirs ?? []))];

/** 이 선언이 장소마다 바라는 것: 켠 모듈과 켠 CI가 낸 것을 하나로(같은 비밀은 장소를 합친다). `dna env`·secrets·check가 이 목록 하나를 읽는다 */
export function requirementsOf(c: DnaConfig, modules: readonly DnaModule[] = MODULES): Requirement[] {
  return mergeRequirements([...modules.filter((m) => m.enabled(c)).flatMap((m) => m.requires?.(c) ?? []), ...(c.ci?.provider === "github" ? ciRequirements(c.ci) : [])]);
}
