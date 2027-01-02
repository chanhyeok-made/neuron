/**
 * 틀의 문(꾸러미의 "./frame" 길): 우리 층을 거치지 않고 틀을 쓰는 단 하나의 길. 다른 조립을 가진 쪽은 이 저장소의 코드를 고치지 않고 여기만 부른다.
 * 문이 내는 것은 약속이다: 끼울 자리의 계약과 구현이 꼭 써야 하는 받침뿐이고, 이름 하나하나가 계약 글 docs/frame-door.md의 목록에 뜻과 함께 있다(검사 src/frame-door.test.ts가 문과 글을 맞춘다).
 * 이 저장소의 구현 예·우리 층도 틀에는 이 문으로만 닿는다(core·tools 꾸러미에 드는 구현은 cli 꾸러미를 가져올 수 없어 그 꾸러미 몫의 문 src/contracts/frame.ts·src/source/frame.ts로). 아직 문 밖으로 닿는 길은 우리 층 표(src/our/frame.json reach)에 까닭·걷는 조건과 함께 있다(검사 src/framework-code.test.ts).
 * - runCli(entry): 명령의 입구. 문을 열고(openDoor) 명령(cli.ts)을 돌린다.
 * - openDoor(entry): 조직 값을 고르고(준 값 NEURON_ORG·.dna/org.json, 없으면 entry.org) 조립을 받아(조직 값 harnesses가 가리킨 하네스 모듈을 하네스 표 뒤에 붙여) 틀에 내려 준다. 명령이 아닌 스크립트(받는 번호 올리기 등)도 이것으로 연다.
 * - defineConfigWith(assembly): 선언 파일의 문을 짓는다(선언의 원천을 그 조립의 종류 표로 푼다).
 * 조립은 늦게 받는다(entry.assembly는 함수): 구현의 모듈은 읽히는 때 조직 값을 굳히니, 조직 값을 고르기 전에 읽으면 준 값이 소리 없이 버려진다(0.382.0~0.389.0에 그랬다).
 * 그래서 이 파일과 이 파일이 가져오는 것은 조직 값(contracts/org.ts)을 읽지 않는다: 읽으면 org.ts가 멈춘다(문이 고르기 전에 읽었어요). 문을 연 뒤의 조직 값·제품 표는 orgNow·productsNow로 늦게 읽는다.
 * 조정 전화 대화 db1ba94f22412fb1663d 차례 27·28(걸음 9), 대화 efd9925c32c1a7ef9414 차례 3(문은 이름이 적힌 약속)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:meta.layers@4 principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 principle:meta.one-source@3
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Assembly, installAssembly } from "./assembly";
import { type LoadedHarnessModule, withHarnessModules } from "./harness-module";
import type { Org, ProductsJson } from "./contracts/frame";
import { PRODUCTS_JSON, parseProductsJson } from "./directory";
import { COPIES_SLOT, DOOR_SLOT, ORG_DEFAULT_SLOT, ORG_FILE, ORG_SHOWN, ORG_SLOT, type OrgDraft } from "./contracts/org-shape";
import { DOOR_PICKED_SLOT } from "./contracts/door";
import { PLACE_MARKERS } from "./contracts/place";
import { setupSourceLookups } from "./setup/adapters/sources";
import { type NeuronConfig, type NeuronDeclaration, declarationOf } from "./setup/domain/config";
import { orgBoot, orgNote, orgSourceBad, PACKAGED_FROM } from "./setup/domain/org-given";
import { PRODUCT } from "./contracts/neuron-package";
import { BOTH_ENV, fillBothNames, RENAMED_ENV, renamedAmong, takeNewEnvNames } from "./contracts/env-names";

// ── 입구·조립: 무엇을 끼웠는지(src/assembly.ts)와 그것을 두는 것
export { installAssembly } from "./assembly";
export type { Assembly, InstalledHarnesses, InstalledPhone, OpenWork, PhoneLine } from "./assembly";

// ── 선언: 저장소가 적는 것과 의도 계산(다른 도구가 부른다)
/** DnaConfig·DNA_CLI: 문이 약속한 옛 이름(principle:meta.versioned). @until 2027-01-31 받는 쪽이 새 이름을 쓰면 걷는다 */
export type { AgentId, DocSourceConfig, NeuronConfig, NeuronConfig as DnaConfig } from "./setup/domain/config";
export * as intent from "./intent";

// ── 원천 자리: 원천 종류 계약(docs/source-adapter.md), 틀이 함께 내는 종류, 원천 구현의 받침
// core·tools 꾸러미 몫의 문(그 꾸러미에 드는 구현은 이쪽으로 닿는다): 조직 값·제품 표 모양(core), 원천 계약·HTTP 받침(tools)
export type * from "./contracts/frame";
export * from "./source/frame";
export type { DocSource, Proposals, SourceKeyInfo } from "./setup/ports";
export { type InstalledSource, type InstalledSources, type SetupSourceLookups, setupSourceLookups } from "./setup/adapters/sources";
export type { WorklogTool } from "./setup/domain/worklog-tool";
export { readCallObservation, type CallObservationRead } from "./setup/adapters/call-observation";
export { KEEP_PLACE_MARK, keepPlaceReadyOf } from "./contracts/session-config";
export { keepPlaceReadyAt } from "./setup/adapters/keep-place-ready";
export { PLACE_ENTRIES } from "./contracts/place";
export type { CallObservationEvent, CallObservationProblem } from "./contracts/call-observation";
export { CALL_OBSERVATION_ALLOWANCE_ENV, CALL_OBSERVATION_CALLER_FUNCTIONS, CALL_OBSERVATION_CONTEXT_ENV } from "./setup/domain/call-observation-caller";
export { FILE_SOURCE, SQL_SOURCE } from "./setup/adapters/builtin-sources";
export { type StoreKindParts, storeSourceKind } from "./setup/adapters/store-kind";
export { PART_LABELS, partStore, type PartStoreSettings, type PartWrites } from "./setup/adapters/part-store";
export { isRetired } from "./contracts/source";
export { sourceProposals } from "./setup/adapters/source-proposals";

// ── 전화 자리: 허락·판정 묻기, 일과 깨움, 키 받는 곳
export type { ApprovalAsk, Approvals, ConvMessage, RoutinePhone, SaidPhone } from "./setup/ports";
export type { RoutineMessage, WakeNow } from "./setup/domain/routine";
export type { KeySinkPlace } from "./setup/domain/key-sink";

// ── 재기 자리: 보내기·묻기 계약과 묻기 구현의 받침
export type { InstalledMetrics, MetricQuery, MetricWire } from "./metrics/ports";
export type { EventKind, RuleEvent } from "./metrics/domain/event";
export type { QuestionArgs, QuestionId } from "./metrics/domain/questions";
export { answerOf, type EventRow, type Filter, type PairAsk, type PairValue, type TrendAsk, type TrendReader } from "./metrics/domain/answers";

// ── 재기 자리(지시 글 재기, neuron eval): 묶음 파일이 내는 모양(시나리오·가짜 도구·채점, docs/eval.md). 노드 없는 몫의 문 src/evals/frame.ts(꾸러미 길 ./frame/eval)를 그대로 다시 낸다
export type * from "./evals/frame";

// ── 하네스 자리: 점검·입구 스크립트·지시 글 계약(docs/harness-adapter.md)과 하네스 구현의 받침
export { HARNESS_ENV, HARNESS_ID, type Harness, type HarnessRuntime, type HarnessTable, type ToolKind, type TurnLog } from "./contracts/harness";
/** 자리 폴더(새 것): 하네스·작업 기록 어댑터가 자리 파일을 둘 곳(contracts/place) */
export { PLACE_DIR } from "./contracts/place";
export { PRODUCT } from "./contracts/neuron-package";
export { readVersion, type HarnessProbe } from "./contracts/selftest";
export { embedFunctions, TAKE_NEW_ENV, type HarnessScript } from "./setup/domain/script";
export { HARNESS_MODULE_CONTRACT, type HarnessModule, type HarnessParts } from "./harness-module";
export { hoistFree } from "./setup/domain/hook-settings";
export type { AgentAdapter } from "./setup/domain/agent";
export { blockParts, FRAME, guideOf, joinPieces, type Origin, type Piece } from "./setup/domain/origins";
export { renderSections, sectionPieces, type AgentSetup, type PathRule, type Section } from "./setup/domain/setup";
export type { FileEdit } from "./setup/domain/edit";
export { dropBlock, editJson, handWritten, setBlock } from "./setup/domain/text";
export { MANAGED, settingsHooks, hookRoot, type HookEntry, type HookShape } from "./setup/domain/hook-settings";
export { skillPlacement } from "./setup/domain/skill-files";
export { loadedFrom } from "./setup/domain/context";
export { alwaysLoaded } from "./setup/domain/context-load";
export { ignoreSessionFiles, INSTRUCTIONS_BLOCK, retireInstructions, sharedSectionsOf } from "./setup/domain/session-files";
export { NEURON_CLI, NEURON_CLI as DNA_CLI } from "./contracts/cli";
export { CROSS_PLACE_MODES } from "./setup/domain/agent-cli";
export { blockOf, DISPATCH_TIMEOUT, type DispatchTable, HOOK_ENDS_ENV, HOOK_ENDS_KEY, HOOK_FILE, hookEndsOf, hookIdOf, mergeHookOutputs, pickHooks, splitManaged } from "./setup/domain/hook-dispatch";
export { CLAUDE_EVENTS, CLAUDE_HOOK_EVENTS, factsOfClaudeShape, hookDeadlineEnvOf, HOOK_RUN_FUNCTIONS, inputOfClaudeShape, outputOfClaudeShape, readClaudeShapeOutput } from "./setup/domain/hook-io";

/**
 * 명령의 입구가 주는 것: 조직 값의 기본값(값을 주지 않은 설치의 조직, 모양은 docs/new-org.md. null이면 기본 조직이 없다: 조직 값을 주기 전에는 home new만 연다)과 조립을 가져오는 함수,
 * 그리고 조직이 싣는 꾸러미 사본의 뿌리(copies: 전역 사본·주인 지도 기계 사본·스킬 선반을 둔 폴더, 없으면 이 꾸러미 폴더)
 */
export type CliEntry = { readonly org: unknown; readonly assembly: () => Promise<Assembly>; readonly copies?: URL };

/** 선언 파일의 문을 짓는다: 선언을 neuron이 쓰는 모양으로(원천은 그 조립의 종류 표로 푼다). 이름에 제품 이름을 넣지 않는다(이름을 바꿔도 선언이 그대로) */
export const defineConfigWith = (a: Pick<Assembly, "sources">) => {
  const kinds = setupSourceLookups(a.sources).SOURCE_KINDS;
  return (c: NeuronDeclaration): NeuronConfig => declarationOf(c, kinds);
};
/** 옛 이름: 옮기기 전 선언·조립이 부른다 */

const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};

/**
 * 문(runCli·openDoor)을 거치지 않고 꾸러미를 가져다 쓰는 곳(선언 파일이 가져오는 입구, 시험)이 구현을 읽기 전에 조직 값의 기본값을 둔다(비어 있을 때만).
 * 문을 거친 실행에서는 문이 이미 둔 값이 있어 아무것도 하지 않는다
 */
export function useOrgDefault(org: unknown): void {
  const slots = globalThis as Record<symbol, unknown>;
  if (slots[Symbol.for(ORG_DEFAULT_SLOT)] === undefined) slots[Symbol.for(ORG_DEFAULT_SLOT)] = org;
}

/**
 * 명령 줄 없이 입구 하나를 연다(서버 그리기처럼 꾸러미를 가져다 그리는 프로세스): 입구의 조직 값을 기본값 자리에, 조립과 사본 뿌리를 둔다.
 * 준 조직 값(NEURON_ORG·org.json)은 읽지 않는다: 이 프로세스는 입구의 조직 값으로만 그린다(자리와 다르면 부르는 쪽이 지문으로 가른다).
 * 입구의 조직 값이 바깥 하네스 모듈을 가리키면 열지 않고 멈춘다(여기는 저장소 뿌리가 없어 풀 곳이 없다)
 */
export async function openEntry(entry: CliEntry): Promise<void> {
  const pointers = (entry.org as { harnesses?: readonly string[] } | null)?.harnesses ?? [];
  if (pointers.length) throw new Error(`입구의 조직 값이 바깥 하네스 모듈을 가리켜요(${pointers.join(", ")}): 명령 줄 없이 여는 곳에서는 풀지 않아요`);
  const slots = globalThis as Record<symbol, unknown>;
  slots[Symbol.for(ORG_DEFAULT_SLOT)] = entry.org;
  installAssembly(await entry.assembly());
  if (entry.copies) slots[Symbol.for(COPIES_SLOT)] = fileURLToPath(entry.copies);
}

/** 문을 연 뒤 이 실행의 조직 값(준 값이 있으면 그것, 없으면 입구가 준 기본값). 열기 전에 부르면 멈춘다 */
export const orgNow = async (): Promise<Org> => (await import("./contracts/org")).ORG;

/** 문을 연 뒤 주인 지도의 기계 사본(intents/products.json)을 읽어 모양을 본다(읽는 계약은 directory/contract.ts). read는 경로 → 글(없으면 null) */
export async function productsNow(read: (path: string) => string | null): Promise<{ ok: true; json: ProductsJson } | { ok: false; error: string }> {
  return parseProductsJson(read(PRODUCTS_JSON));
}

/**
 * 문을 연다: 조직 값 고르기(모양만, 틀리면 사람이 읽을 글로 멈춤) → 조직 값을 자리에 둠 → 조립 가져오기·두기 → 집 원천 선언을 조립의 종류 표로 보기 → 문 표.
 * 루트는 이 실행의 인자 --root(없으면 지금 폴더). 돌려주는 값은 준 조직 값이 있었는지(알림 글은 부르는 쪽이 고른다)
 */
export async function openDoor(entry: CliEntry): Promise<{ note: string | null; unset: boolean; draft: OrgDraftGiven | null }> {
  const slots = globalThis as Record<symbol, unknown>;
  const at = process.argv.indexOf("--root");
  const root = resolve(at >= 0 && process.argv[at + 1] ? process.argv[at + 1]! : ".");
  const read = (path: string): string | null => {
    try {
      return readFileSync(path, "utf8");
    } catch (e) {
      if ((e as { code?: string })?.code === "ENOENT") return null;
      return stop(`${PRODUCT} 조직 값 파일 ${path}을 읽지 못했어요: ${(e as Error)?.message ?? e}`);
    }
  };
  // NEURON_ORG의 경로는 지금 폴더 기준, 자리의 org.json은 루트 기준
  // 실행기(자리 표시)가 있으면 이미 선 자리: 사본이 없으면 기본값의 조직으로 서 있다
  const boot = orgBoot(process.env, (p) => read(resolve(p)), () => read(resolve(root, ORG_FILE)), entry.org, () => PLACE_MARKERS.some((m) => existsSync(resolve(root, m))));
  if (boot.kind === "bad") return stop(boot.message);
  slots[Symbol.for(ORG_DEFAULT_SLOT)] = entry.org;
  if (boot.kind === "given") slots[Symbol.for(ORG_SLOT)] = boot.given;
  // 조직 값이 가리킨 바깥 하네스 모듈을 조립의 하네스 표 뒤에 붙인다(조직 값 harnesses, 계약 src/harness-module.ts). 없으면 조립 그대로
  const pointers = ((boot.kind === "given" ? boot.given.value : boot.kind === "draft" ? boot.draft.value : entry.org) as { harnesses?: readonly string[] } | null)?.harnesses ?? [];
  const loaded = await loadHarnessModules(pointers, root);
  if (!loaded.ok) return stop(loaded.error);
  const joined = withHarnessModules(await entry.assembly(), loaded.mods, await import("./frame"));
  if (!joined.ok) return stop(joined.error);
  const a = joined.assembly;
  installAssembly(a);
  takeNewEnvNames(process.env, renamedAmong(Object.values(a.metrics.wire.env))); // 재기 싱크의 이름은 조립을 깐 뒤에야 안다
  // 집 원천 선언(home.source)은 이 조립이 아는 원천 종류 표로 본다
  const kinds = setupSourceLookups(a.sources).SOURCE_KINDS;
  const bad = boot.kind === "given" ? orgSourceBad(boot.given.value, boot.given.from, kinds) : boot.kind === "unset" || boot.kind === "draft" ? null : orgSourceBad(entry.org, PACKAGED_FROM, kinds);
  if (bad) return stop(bad);
  if (entry.copies) slots[Symbol.for(COPIES_SLOT)] = fileURLToPath(entry.copies);
  // 조직 값을 골랐다는 표: 명령(cli.ts)은 이 표 없이는 돌지 않는다(문을 건너뛴 실행이 기본 조직으로 조용히 돌지 않게)
  slots[Symbol.for(DOOR_SLOT)] = true;
  return { note: boot.kind === "given" ? orgNote(boot.given) : null, unset: boot.kind === "unset", draft: boot.kind === "draft" ? boot.draft : null };
}

/**
 * 조직 값의 하네스 모듈 가리킴을 가져온다(경계): ./·../은 저장소 뿌리에서, 꾸러미 이름은 저장소 뿌리의 node_modules에서 푼다(require 조건으로 풀리는 꾸러미).
 * 모듈은 기본 내보내기(export default)를 낸다. 못 가져오면 가리킴마다 까닭(모양은 withHarnessModules가 본다)
 */
async function loadHarnessModules(pointers: readonly string[], root: string): Promise<{ ok: true; mods: LoadedHarnessModule[] } | { ok: false; error: string }> {
  const mods: LoadedHarnessModule[] = [], bad: string[] = [];
  for (const from of pointers) {
    try {
      const file = /^\.\.?\//.test(from) ? resolve(root, from) : createRequire(join(root, "package.json")).resolve(from);
      mods.push({ from, value: ((await import(pathToFileURL(file).href)) as { default?: unknown }).default });
    } catch (e) {
      bad.push(`${from}: 가져오지 못했어요(${(e as { code?: string })?.code ?? (e as Error)?.message ?? e}, 저장소 뿌리 ${root}에서 풀어요)`);
    }
  }
  return bad.length ? { ok: false, error: `조직 값 harnesses의 하네스 모듈을 가져오지 못했어요: ${bad.join("; ")}` } : { ok: true, mods };
}

/** 명령의 입구: 문을 열고 이 실행의 인자(process.argv)로 명령 하나를 돌린다 */
export async function runCli(entry: CliEntry): Promise<void> {
  fillBothNames(process.env, BOTH_ENV);
  takeNewEnvNames(process.env, RENAMED_ENV); // 다른 이름으로 온 환경 변수를 안쪽 이름으로, 조직 값(NEURON_ORG)을 읽기 전에
  const { note, unset, draft } = await openDoor(entry);
  // start: 처음 쓰는 사람의 한 명령(집·조직 값 파일·프로젝트). 자기 조직 값 파일을 쓰고 읽으니 문이 고른 조직 값과 상관없이 돈다(start.ts)
  if (process.argv[2] === "start") { const { runStart, startArgsOf } = await import("./start"); return runStart(startArgsOf(process.argv.slice(2))); }
  if (unset) return runUnset();
  if (draft) return runDraft(draft);
  // 기본값이 아닐 때 세우고 보는 명령은 어느 조직으로 도는지 한 줄 알린다(stderr: --json 답은 그대로)
  if (note && ["init", "plan", "apply", "check", "prepare", "update"].includes(process.argv[2] ?? "")) console.error(note);
  await import("./cli");
}

type OrgDraftGiven = { value: OrgDraft; from: string };

/**
 * 초안 조직 값(NEURON_ORG에 home 없이 neuron 조직만): 그 neuron 조직에 집을 세우는 home new만 연다. 조직 값 자리에 두지 않아 조직 값을 읽는 모듈(cli.ts)은 돌지 않고,
 * neuron 길은 초안의 neuron 칸으로 짓는다(neuron-access, 조직 값을 고른 명령과 같은 길). 집 원천은 표의 기본 종류에 정본 neuron이 덮인 것: 조직 값 파일의 home에 source를 두지 않는다
 * 부탁: 조정 대화 8fef9ce81b4713b6cd5b 차례 1(회사 neuron 조직 o-72d02a5170ae의 home new가 초안으로 막힘)
 * @intent principle:data.fail-loudly@1 rule:neuron.key-no-fallback@1
 */
async function runDraft(draft: OrgDraftGiven): Promise<void> {
  const args = process.argv.slice(2);
  const { NEURON_CLI } = await import("./contracts/cli-name");
  if (!(args[0] === "home" && args[1] === "new")) return stop(`${PRODUCT} 조직 값(${draft.from})은 집(home)이 없는 초안이라 home new만 돌아요: ${NEURON_CLI} home new <이름> --json의 답 home을 그 값의 home 칸에 넣고 다시 불러요`);
  const { homeNewArgsOf, runHomeNew, UNSET_TOPICS } = await import("./home-new");
  const a = homeNewArgsOf(args);
  if (a.source !== undefined) return stop(`초안 조직 값(${draft.from})의 home new는 그 neuron 조직(${draft.value.neuron.org})에 세워요: --source를 빼요`);
  const { neuronPrimaryOf } = await import("./neuron-access");
  const p = neuronPrimaryOf(draft.value.neuron, process.env, `${NEURON_CLI} home new`);
  if ("error" in p) return stop(`초안 조직 값(${draft.from})의 neuron 조직에 닿을 길이 없어요: ${p.error}`);
  const { useSourcePrimary } = await import("./source-access");
  useSourcePrimary(p.primary);
  const { sources } = await import("./assembly");
  const { sourceOf } = await import("./setup/domain/config");
  return runHomeNew(a, { home: sourceOf({}, sources().SOURCE_KINDS), topics: UNSET_TOPICS });
}

/**
 * 조직 값을 아직 안 줌(입구의 기본값이 null이고 NEURON_ORG·사본도 없음): 조직 값 없이 되는 일(home new: 집을 세워 조직 값의 home을 얻는다)만 열고,
 * 나머지 명령은 짐작한 조직으로 돌지 않고 조직 값을 달라고 멈춘다. home new는 조직 값을 읽지 않는 모듈(home-new.ts)로 돈다(cli.ts는 조직 값을 읽는다)
 * @intent principle:data.fail-loudly@1
 */
async function runUnset(): Promise<void> {
  const args = process.argv.slice(2);
  const { homeNewArgsOf, runHomeNew, UNSET_TOPICS } = await import("./home-new");
  if (args[0] === "home" && args[1] === "new") return runHomeNew(homeNewArgsOf(args), { home: null, topics: UNSET_TOPICS });
  // declared --json의 "선언 없는 자리 → null"은 조직 값과 상관없는 약속이다(세션 생성기가 가둔 채 부른다). 조직 값이 없어도 선언 파일이 없으면 null로 답한다
  if (args[0] === "declared" && !args.includes("--config") && !args.includes("--declared")) {
    const { DECLARATION_FILES } = await import("./contracts/declaration");
    const { NO_DECLARATION } = await import("./setup/domain/declared");
    const at = args.indexOf("--root"), root = resolve(at >= 0 ? (args[at + 1] ?? ".") : ".");
    if (!DECLARATION_FILES.some((f) => existsSync(join(root, f)))) { console.log(NO_DECLARATION); process.exit(0); }
  }
  const { NEURON_CLI } = await import("./contracts/cli-name");
  // 어느 문으로 돌았는지(문 고르기 src/door-cli.ts가 둔 한 줄)를 끝에 붙인다: 틀만 받은 트리는 여기서 처음 멈춘다
  const picked = (globalThis as Record<symbol, unknown>)[Symbol.for(DOOR_PICKED_SLOT)] as string | undefined;
  stop(`${PRODUCT} 조직 값을 아직 주지 않았어요: 조직 값 파일을 ${ORG_SHOWN}로 줘요(칸과 뜻은 ${PRODUCT} 꾸러미 docs/README.md의 조직 값 절).\n처음이면 ${NEURON_CLI} start <이름> 한 명령으로 집·조직 값 파일·프로젝트를 세워요(나눠 하려면 home new <이름> --source '<원천 선언 JSON>'의 답의 home을 조직 값 파일에 넣어요).${picked ? `\n${picked}` : ""}`);
}
