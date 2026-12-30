#!/usr/bin/env tsx
/**
 * 문: neuron init | ci <일> --outcome <job.status> [--woke N] [--merged] | session init | feedback init | products init | spec init | context init | plan | apply | prepare [--hook] [--loads [--json]] | requires [<하네스>|--tools] [--json] | project [--json] | places resolve --input <JSON 파일> --json | owner <이름> [--json] | repos [--json] | copies | products set <제품> <칸> <값> | products add <제품> <주인 번호> | products rename <제품> <새 이름> | worklog tasks <on|off> | worklog waive --why <까닭> --approval <대화>#<차례> | worklog waive --off | worklog new <부탁> [--why <까닭>] | worklog note <id> <글> [--link <결과>]… [--done] | worklog find [<말>] | worklog show <id> | selftest [<하네스>…] [--json] [--no-launch] | tests [--runner vitest|node|go|swift|xcodebuild [--scheme <이름>] [--destination <글>]] [--over <ms>] [--seeds 1,2|none] [--no-recheck] [--mutation <보고서>] [--all] [--json] | check | publish <꺼낸 폴더> --to <대상 git 주소> --as "<이름> <메일>" --source <원본 커밋 sha> [--source-name <원본> [--own <길,…>]] [--branch <가지>] [--title <제목>] | fields | graph [--json] | env | secrets [--repo owner/name] [--force] | update [--out <폴더>] | leak <규칙 id> --cause <missing|unfound|misread|ignored> [--at <샌 때 UTC ISO 시각>] [--ref <고장·실수를 본 곳>] [--fixed <반영한 곳> [--fixed-at <반영한 때>]] | review [--session id] | metrics [질문] [--days N] [--rule id] | mcp | propose <제목> --link <스레드·PR> [--notes <글>] [--repo owner/name] | feedback <제목> --kind <bug|wish|question|other> [--link <주소>] [--notes <글>] [--from <보낸 곳>] [--to neuron] | feedback list [--all] | feedback show <행 id> | feedback set <행 id> <new|looking|fixed|dropped> [--link <고친 PR|change:<바뀐 기록 행 id>>] [--notes <까닭>] [--rule <샌 규칙 id> --cause <까닭>] | recheck [<의도 id> [<바뀐 의도 id>]] | intent check | intent show <id> | intent impact <id> | intent lint <문서 id> | intent add <주제> <id> --title <제목> [--text <글>] [--attr 이름=값] [--rel 관계=id,id] --why <까닭> [--link <근거>] [--approval <대화>#<차례>] | intent edit <id> [--title] [--text] [--attr] [--rel] --why … | intent retire <id> [--moved-to <id>] --why … | intent record <id> --why … | intent log [<id>|init|seed --why …] | learn [add|find|missed|drop|words|word add] | said [<대화>#<차례> --not-rule --why <까닭> | --handed <대화> | --intent <id> | --proposal <id>] [--conv <대화>] [--all] | source rows <문서 id>… | tool <도구> <명령>   [--root <저장소 루트>] [--config <선언 파일, 기본 neuron.config.ts>]
 * 인자를 읽고 → 조립 지점에서 포트를 받아 → 쓰임새를 부르고 → 글로 알리기만 한다
 */
import { placesPortsFor, placesFailure, executionPlaces, executionState, executionBinding, writeExecution, readExecution, installExecution } from "./app";
import { resolvePlaces } from "./setup/use-cases/places";
import { sameUnstamped, stampText } from "./setup/domain/stamp";
import { PART_LABELS, approvalAskFor, checkSupplierFiles, neuronAccessFor, neuronPrimaryFor, sourceBlocked, useSourceBlocked, useSourcePrimary, neuronDocsFor, neuronItemsFor, neuronRenderFor, neuronSeatDocsFor, neuronStoreFor, sha256Hex } from "./app";
import { SUPPLIER_RUNNER } from "./setup/domain/hook-suppliers";
import { assembly, harnessIds, harnessTable, inboxTakesReports } from "./assembly";
import { DOOR_SLOT, ORG, ORG_SHOWN } from "./contracts/org";
import { copiesRootOr, ORG_FILE } from "./contracts/org-shape";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { outsideText, initTrailsAt, sweepSourceSnapshots, useSourceSnapshots, gzip64, nodeBootIo, projectStoreFor, sourceKeyOf, sourceStoreFor, dirsFor, deviceKeyInto, deviceKeyFileOf, sourceKeyNameOf, declarationOf, declaredTrust, HOME_SOURCE, setupKeyEnvOf, sourceLabelOf, sourceOriginOf, devicePlacesOf, keySpaceFor, sessionConfigNowFor, spacedPlaceOf, harnessNamed, harnessNames, harnessRequirements, selftestPlaceFor, testRunnerFor, mutationSourceAt, machineGauge, evalModelFor, feedbackInboxFor, sourceAdminFor, keySinkFor, setupKeyBody, projectKeyBody, rulesPortsFor, keyNameSay, NO_FALLBACK, noKeySay, proxiedHint, unreadFixSay, sourceDocsFor, declaredDocsFor, declaredStoreFor, metricsFor, metricsQueryFor, portsFor, proposalsFor, repoOf, sourceWritesFor, approvalsFor, routinePhoneFor, saidPhoneFor, shelfUpstreamFor, saidStoreAt, toolRun, tools, updatePortsFor, floorPortsAt, repoFilesFor, sourceFor } from "./app";
import { AUDIT_DEFAULTS, renderAudit } from "./testaudit/domain/audit";
import { checkFloorArgs, FLOOR_FILE, floorAt, floorOfText } from "./floor/door";
import { publishAt, publishSay } from "./publish/door";
import { auditTests } from "./testaudit/use-cases/audit";
import { EVAL_DEFAULTS, type EvalSuite, renderReport as renderEval, suiteProblems } from "./evals/domain/eval";
import { runEval } from "./evals/use-cases/run";
import { renderRepos, reposFloor } from "./setup/use-cases/repos";
import { changeGrants, changeReads, readerKeyDocsOf, readerState, readRules, renderRead } from "./setup/use-cases/rules";
import { declaredWants, grantsText } from "./setup/domain/doc-grants";
import { ownSharedParts, projectAsked } from "./setup/domain/shared-rules";
import { missingSay, partBindings } from "./setup/domain/parts";
import { withDeclaredWaivers } from "./setup/domain/project-pack";
import { AGENT_ID_ENV, blockedOf, type EventDraft, eventProblems, type EventSource, LEAK_CAUSES, relayOf, SHAPE, TRACE_ENV } from "./metrics/domain/event";
import { type LeakAsk, leakOf, renderReview, reviewOf, ruleIdsIn, sinceLastReview, WORK_DIR, workFileFor, type WorkLine, workLinesOf } from "./metrics/domain/work";
import { DEFAULT_DAYS, QUESTIONS, renderAnswer } from "./metrics/domain/questions";
import { handleMcp } from "./metrics/mcp";
import { ask, offRunTrace, record, recordLine, runTraceOf } from "./metrics/use-cases";
import { ciRanOf, commandOf, composedOf, preparedOf, renderComparedOf, sourceReadOf, sourceReads, tallyRead } from "./metrics/domain/observe";
import { openProposals, propose, proposalsReadGate, renderProposal, renderProposals } from "./setup/use-cases/propose";
import { type Heard, heardOf, heardNotes, openSaid, settleSaid, type SettleRequest } from "./setup/use-cases/said";
import { runRoutine } from "./setup/use-cases/routine";
import { SAID_DIR, SAID_FILE_VERSIONS, SAID_SINCE_FILE, saidRefOf } from "./contracts/said";
import { saidSettledOf } from "./metrics/domain/observe";
import { changeIntent, initLog, intentLog, type IntentRelation, seedLog } from "./setup/use-cases/intent-change";
import type { FeedbackKind } from "./contracts/feedback";
import { NEURON_PRODUCT_TABLE, OWNER_HINT } from "./contracts/products";
import { ownerAnswer, PRODUCTS_JSON } from "./directory";
import { CANDIDATES_INDEX, parseCandidates, parseShelf, renderCandidates, renderShelf, renderUpstream, SHELF_DIR, SHELF_INDEX, SKILL_FILE, skillHead, upstreamVerdict } from "./contracts/skills";
import { shelfUpstream } from "./setup/use-cases/skills-upstream";
import { editProduct } from "./setup/use-cases/products";
import { setWorklogTasks, setWorklogWaived } from "./setup/use-cases/worklog-tasks";
import { findWork, noteWork, startWork, workDone } from "./setup/use-cases/work-docs";
import { BARE_COMMANDS, NEURON_CLI, CLI_FLAGS, runsBare, unknownOptions, type CliFlagName, type CliOptionName } from "./contracts/cli";
import { DECLARED_COMMANDS, declaredJsonOf, NO_DECLARATION, parseDeclared } from "./setup/domain/declared";
import { runSelftest } from "./selftest/use-cases/run";
import { DOOR_PICKED_SLOT } from "./contracts/door";
import { cloudBoot } from "./setup/use-cases/cloud-boot";
import { BOOT_COMMAND } from "./setup/domain/cloud-boot";
import { renderVerdicts, verdictFindings } from "./selftest/domain/judge";
import { findingLine, gather } from "./contracts/layer";
import { checksOf } from "./setup/use-cases/selftest";
import { type InboxRow, openReports, renderReport, renderReports, fixedPlace, reportLeak, reportRowOf, sameOpenReports, sendFeedback, setFeedbackState, settleReport } from "./feedback/use-cases";
import { FEEDBACK_STATES, type FeedbackState } from "./contracts/feedback";
import { NEURON_FEEDBACK_INBOX } from "./contracts/org";
import { stateHomeOf, deviceHomeOf } from "./setup/domain/script";
import { sinkNameOf } from "./setup/domain/key-sink";
import { SNAPSHOT_BOUND_SAY, SNAPSHOT_DIR, servedSay, snapshotPolicyOf, staleSay, type StaleUse } from "./setup/domain/source-snapshot";
import { NEURON_PROJECT_LIST } from "./contracts/org";
import { runHomeNew } from "./home-new";
import { BOOT_ENV, LEAK_COMMAND, REVIEW_COMMAND } from "./setup/domain/agent-cli";
import { HOOK_RESERVE_MS, hookOuterOf, sessionIdOf } from "./setup/domain/hook-io";
import { confirmRechecks, RECHECK_FILE, type Recheck, readRechecks, recheckSay, renderRechecks } from "./setup/domain/recheck";
import { toolHelp } from "./contracts/tool";
import { FEEDBACK_HELP, FEEDBACK_LEFT_HELP } from "./contracts/feedback";
import { type NeuronConfig, withSessionWhen, worklogTasks } from "./setup/domain/config";
import { inheritedWork, keyCheckSay, keySpaceOf, REKEY_WAY, SHELF_KEY_WAY } from "./setup/domain/key-shape";
import { productSpaceOf } from "./setup/domain/facts";
import { changedLines, renderChanges } from "./setup/domain/edit";
import { loadsReport } from "./setup/domain/context-bundle";
import { DEFAULT_CONTEXT_BUDGET } from "./setup/domain/context";
import type { Need } from "./setup/domain/module";
import { checkIntents, intentGraph, intentImpact, intentShow, INTENT_PROBLEM_RULE, intentRuleOf, lintDoc, revsOf } from "./setup/use-cases/intent";
import { adoptLoose, BARE_INTENT, bareDeclaration, trackedCodeRoots, changeNames, skillNamesProblem, fillParts, ownedBy, withProjectId, withSourceProject } from "./setup/use-cases/project";
import { learnAdd, learnDrop, learnFind, learnMissed, openLearnShelf, vocabAt, wordAdd, WORD_WAY } from "./setup/use-cases/learn";
import { conditionChecked, unknownTagsSay, vocabText } from "./setup/domain/vocab";
import { MEMORY_SHOW, raiseMemory, tagMemory } from "./setup/use-cases/own-memory";
import { askReceives, bundleList, grantReceives } from "./setup/use-cases/receive-ask";
import { changeReceives, newShelf, shelfAsked, shelfIntent, shelfMemoryView, shelfRemember, withShelves } from "./setup/use-cases/shelves";
import { bundlesText, excludesText, receivesText } from "./setup/domain/receives";
import { RECEIVE_DEPTHS } from "./contracts/project";
import { DOC_ACCESS, PLACE_ACCESS, PROJECT_LIST_FIELDS, type DocGrant, type ProjectNamesField, type ProjectRecord } from "./contracts/project";
import { newProject, newProjectSay } from "./setup/use-cases/new-project";
import type { NewProjectJson } from "./contracts/project";
import { initUndoneSay, undoable } from "./setup/use-cases/init-undo";
import { INIT_TRAIL_DIR, initOnSource } from "./setup/use-cases/init-source";
import { CONFIG_FILES, configFileOf, declarationProblemsOf, enablePart, fieldTargetsOf, fixFields, newConfigFile, codeRootsOf, ignoreModules, neuronPlacesOf, repoKeyGaps, makeHome, mintRepoKey, nameOf, repoKeyName, REPO_KEY_DAYS, NEURON_SHARED_DOCS, SETUP_KEY_NAME, setupKeyWork, PIN_TOUCHES, initsWithSetupKey, pinNeuron, withFeedback, withProducts, withSession, withDocPart, type DocPart, writeInitConfig } from "./setup/use-cases/init";
import { runDerive } from "./setup/use-cases/derive";
import { excludeSessionFiles } from "./setup/use-cases/exclude";
import { removeOldCopies } from "./setup/use-cases/old-copies";
import { untrackSessionFiles } from "./setup/use-cases/untrack";
import { neuronPath, renderDiff } from "./setup/use-cases/render-diff";
import { approveHooks } from "./setup/use-cases/hook-approve";
import { drawSay, type DrawTrace, neuronTraced, neuronWithin } from "./setup/use-cases/draw-switch";
import { NOTICE_MS, noticeHookApprovals } from "./setup/use-cases/hook-notice";
import { TOOL_HOOK_KINDS } from "./setup/domain/hook-items";
import type { DocSourceConfig } from "./setup/domain/source-config";
import { orgPrint, renderDiffServer } from "./setup/use-cases/render-on";
import { renderSync } from "./setup/use-cases/render-sync";
import { findLost, lostSay, relinkAsks, relinkParts } from "./setup/use-cases/relink";
import { untilReport } from "./setup/use-cases/verify";
import { applyProject, captured, checkProject, planProject, prepareProject, sessionFileTexts, instructionFilesMade, warmPrepare } from "./setup/use-cases/terraform";
import { AGENT_FILE, INSTALL_HOOKS_JSON_FLAG, INSTALL_HOOKS_MODE, placedAgentScript } from "./setup/domain/agent-cli";
import { configKeyOf, keyValueOf, placeClashes, SESSION_CONFIG_ENV, sessionConfigOf } from "./contracts/session-config";
import { START_PROOF_ENV, startProofFor } from "./contracts/start-proof";
import { PROJECT_ENV } from "./setup/domain/agent-cli";
import { runtimeOf } from "./setup/domain/hook-io";
import { HARNESS_ENV, harnessOf } from "./contracts/harness";
import { aboveOf, SESSION_DIR_ENV } from "./setup/domain/session-files";
import { putSecrets, secretsIncomplete, secretsLine } from "./setup/use-cases/secrets";
import { cloudEnvText, deviceEnvText } from "./setup/domain/places";
import { requirementsText, toolsWanted } from "./setup/domain/requirement";
import { environmentOf } from "./setup/use-cases/env";
import { UPDATE_PRS_STOPPED, updateNeuron } from "./setup/use-cases/update";
import { hasOwnKey } from "./contracts/own";
import { PRODUCT } from "./contracts/neuron-package";

// 문(틀의 입구 runCli, src/frame.ts. 우리 꾸러미는 bin/neuron.mjs가 부른다)을 거치지 않은 실행은 멈춘다: 조직 값(NEURON_ORG·.dna/org.json)은 문만 읽어서, 여기를 바로 부르면 꾸러미 조직으로 조용히 돈다
// (2026-11-19 NEURON_ORG를 주고 src/cli.ts를 바로 불러 조직 원천에 시험 프로젝트를 세움, 대화 76bf7680a066959c2b71)
// @intent principle:meta.check-over-memory@2 principle:data.fail-loudly@1
if (!(globalThis as Record<symbol, unknown>)[Symbol.for(DOOR_SLOT)]) {
  console.error(`${PRODUCT} 명령은 문으로 불러요: \`node bin/neuron.mjs <명령>\`(이식한 저장소는 \`${NEURON_CLI}\`). src/cli.ts를 바로 부르면 조직 값(${ORG_SHOWN}·${ORG_FILE})을 읽지 않고 꾸러미 조직으로 돌아요.`);
  process.exit(2);
}
// 클라우드 세션의 네트워크 시크릿은 세션 프록시(HTTPS_PROXY)를 거친 요청에만 붙는데 node의 fetch는 그 변수를 보지 않는다.
// 보게 해서 한 번 다시 돈다(NODE_USE_ENV_PROXY, Node 22.21·24.5부터). tsx 같은 불러오기 깃발(execArgv)은 그대로 넘긴다(세션 훅의 PROXY_RESPAWN과 같은 일)
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { env: { ...process.env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" }, stdio: "inherit" });
  process.exit(r.status ?? 1);
}
const argv = process.argv.slice(2);
const opt = (name: CliOptionName) => { const i = argv.indexOf(`--${name}`); return i < 0 ? undefined : argv[i + 1]; };
/** 여러 번 줄 수 있는 --이름의 값 모두(차례대로) */
const opts = (name: CliOptionName) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] !== undefined ? [argv[i + 1]!] : []));
/** 값 없는 --이름이 있나: 표(contracts/cli)에 적은 깃발만 읽는다 */
const has = (name: CliFlagName) => argv.includes(`--${name}`);
/**
 * 시간 재기(CI·NEURON_TIMING): 단계마다 걸린 때와 바깥 요청(곳마다 횟수·합·최장)을 한 줄로 알린다. 원천 키는 CI에만 있어 로컬에서는 같은 일을 재지 못한다(2026-11-03 check 14초).
 * 주소의 id·글은 싣지 않고 곳(호스트와 길의 앞 마디)만 적는다
 */
const timing = !!(process.env.GITHUB_ACTIONS || process.env.NEURON_TIMING);
const phases: { name: string; ms: number }[] = [];
const calls = new Map<string, { n: number; sum: number; max: number }>();
if (timing) {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const where = `${u.host}${u.pathname.split("/").filter((x) => x && !/^[0-9a-f-]{20,}$/i.test(x)).slice(0, 4).map((x) => `/${x}`).join("")}`;
    const t0 = performance.now();
    try { return await real(input, init); } finally {
      const ms = performance.now() - t0;
      const c = calls.get(where) ?? { n: 0, sum: 0, max: 0 };
      calls.set(where, { n: c.n + 1, sum: c.sum + ms, max: Math.max(c.max, ms) });
    }
  }) as typeof fetch;
}
async function timed<T>(name: string, job: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try { return await job(); } finally { phases.push({ name, ms: performance.now() - t0 }); }
}
const sec = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
function timingLines(): string[] {
  if (!timing) return [];
  const steps = [`시작(꾸러미·선언 읽기) ${sec(performance.now() - phases.reduce((n, p) => n + p.ms, 0))}`, ...phases.map((p) => `${p.name} ${sec(p.ms)}`)];
  const net = [...calls.entries()].sort((a, b) => b[1].sum - a[1].sum).map(([w, c]) => `${w} ${c.n}번(합 ${sec(c.sum)}, 최장 ${sec(c.max)})`);
  return [`시간: 모두 ${sec(performance.now())} = ${steps.join(" + ")}`, ...(net.length ? [`요청: ${net.join(" · ")}`] : [])];
}

const words = argv.filter((a, i) => !a.startsWith("--") && !(argv[i - 1]?.startsWith("--") && !CLI_FLAGS.has(argv[i - 1]!)));
/** 부른 명령(init 등이 뒤에서 apply로 바뀌기 전): 재기의 뿌리 span 이름 */
const asked = words[0];
// prepare --hook(시작 훅)은 실패해도 세션을 막지 않는다: 아래 prepare 갈래만 그 약속을 지키면, 그 앞에서 멈춘 길(원천 키 없음·세션 설정 오류·선언 오류 등)이 1로 끝나
// 하네스가 기다리는 시작 훅 하나가 실패로 세어져 시작 증거가 .fail이 됐다(2026-11-17 키를 세션에 주지 않는 저장소 없는 pi 자리, 전화 대화 b2984334afe7b122ce54).
// 그래서 끝 코드는 여기 한 곳에서 0으로 두고, 멈춘 까닭(stderr의 마지막 줄)은 조용히 버리지 않고 시작 글로 싣는다
// @intent principle:code.contain-failure@1 principle:data.fail-loudly@1
if (words[0] === "prepare" && has("hook")) {
  const said: string[] = [];
  const errorOf = console.error.bind(console);
  console.error = (...a: unknown[]) => { said.push(a.map(String).join(" ")); errorOf(...a); };
  process.on("uncaughtException", (e) => { console.error(`${PRODUCT} 시작 훅이 멈췄어요: ${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
  process.on("exit", (code) => {
    if (code === 0) return;
    process.exitCode = 0;
    const why = said.map((l) => l.trim()).filter(Boolean).at(-1) ?? `끝 코드 ${code}`;
    const read = sessionConfigOf(process.env[SESSION_CONFIG_ENV]);
    const harness = harnessOf(process.env[HARNESS_ENV], read.kind === "ok" ? read.config.harness : undefined, harnessIds());
    const text = `${PRODUCT} 시작 훅(prepare)이 지시 글을 다시 세우지 못하고 멈췄어요(세션은 막지 않아요, 지시 글은 지난번 세운 그대로예요): ${why}`;
    try { writeSync(1, runtimeOf(harness, harnessTable()).outputOf("session-start", { kind: "context", text }) ?? ""); } catch {}
  });
}
// 모르는 --이름은 버리지 않고 멈춘다(contracts/cli.ts): 버리면 엉뚱한 곳에 써도 잘됐다고 답한다
// 쓰는 법만 묻는 것(--help, -h)은 어느 명령이든 아무것도 바꾸지 않고 답한다(2026-11-06 한 소비 저장소: update --help가 실제 올리기를 돌렸다)
const USAGE = "명령: init | until | boot <하네스> <때> [async] | ci <check|update|merge|wake|publish> --outcome <job.status> [--woke N] [--merged] | session init | feedback init | products init | spec init | context init | plan | apply | prepare [--hook] | memory <start|context|end|mcp> [--book <책 id>] (책 id는 --book이나 NEURON_MEMORY_BOOK) | requires [<하네스>|--tools] [--json] | project [--json] | places resolve --input <JSON 파일> --json | owner <이름> [--json] | repos [--json] | copies | products set <제품> <칸> <값> | products add <제품> <주인 번호> | products rename <제품> <새 이름> | worklog tasks <on|off> | worklog waive --why <까닭> --approval <대화>#<차례> | worklog waive --off | worklog new <부탁> [--why <까닭>] | worklog note <id> <글> [--link <결과>]… [--done] | worklog find [<말>] | worklog show <id> | selftest [<하네스>…] [--json] [--no-launch] | tests [--runner vitest|node|go|swift|xcodebuild [--scheme <이름>] [--destination <글>]] [--over <ms>] [--seeds 1,2|none] [--no-recheck] [--mutation <보고서>] [--all] [--json] | check | fields | graph [--json] | env | secrets [--repo owner/name] [--force] | update [--out 폴더] | leak <규칙 id> --cause <까닭> [--at <샌 때>] [--ref <본 곳>] [--fixed <반영한 곳> [--fixed-at <반영한 때>]] | review | routine <이름> | retro | skills [upstream] | metrics [질문] [--days N] [--rule id] | mcp | propose <제목> --link <스레드·PR> [--notes 글] [--repo owner/name] | propose list | propose show <id> | propose close <id> --notes 글 | feedback(제보 내는 법) | feedback <제목> --kind <종류> [--link 주소] [--notes 글] [--to neuron](제보를 받는 열린 일 도구가 없는 조직만) | recheck [의도 id [바뀐 의도 id]] | intent check | intent show <id> | intent impact <id> | intent lint <문서 id> | intent add <주제> <id> --title 제목 --why 까닭 | intent edit|retire|record <id> --why 까닭 [--approval 대화#차례] [--said 대화#차례 [--said-via 전달대화#차례]] | intent log [<id>|init|seed] | said [<대화>#<차례> --not-rule --why 까닭 | --handed <대화> | --intent <id> | --proposal <id>] [--conv <대화>] [--all] | source rows <문서 id>… | tool <도구> <명령>   (--root 루트 --config 선언 파일)";
if (argv.includes("--help") || argv.includes("-h")) { console.log(USAGE); process.exit(0); }
const unknown = unknownOptions(words[0], argv);
if (unknown.length && words[0] === "places") { writeSync(1, `${JSON.stringify(placesFailure([{ code: "invalid-input", reason: unknown.join("; ") }]))}\n`); process.exit(1); }
if (unknown.length) { for (const l of unknown) console.error(l); process.exit(1); }
/** 도구에 넘길 --이름 값(문의 것 root·config는 빼고) */
const toolArgs = Object.fromEntries(argv.flatMap((a, i) => (a.startsWith("--") && !["--root", "--config", "--declared"].includes(a) ? [[a.slice(2), argv[i + 1] ?? ""]] : [])));
const root = resolve(opt("root") ?? ".");
// 보호된 준비 입력만 소비한다. 일반 세션의 자동 이름 보정·기기 목록·키 사본을 읽기 전에 끝낸다.
if (words[0] === "places") {
  try {
    if (words.length !== 2 || words[1] !== "resolve" || !opt("input") || !has("json")) throw new Error("places resolve --input <보호한 JSON> --json으로 불러요");
    const ss = sessionConfigOf(process.env[SESSION_CONFIG_ENV]);
    if (ss.kind === "bad" || (ss.kind === "ok" && ss.config.hookExecution)) throw new Error("실행 캡처 밖의 신뢰 준비에서만 불러요");
    const input: unknown = JSON.parse(readFileSync(resolve(opt("input")!), "utf8"));
    const dataPath = opt("declared");
    const declaredPath = opt("config") ?? configFileOf((f) => existsSync(join(root, f)));
    let raw: unknown;
    if (dataPath) {
      const r = parseDeclared(readFileSync(resolve(dataPath), "utf8"));
      if (!r.ok) throw new Error(r.error);
      const problems = declaredTrust(r.config);
      if (problems.length) throw new Error(problems.join("; "));
      raw = r.config;
    } else if (declaredPath) raw = (await import(pathToFileURL(resolve(root, declaredPath)).href)).default;
    const config = raw == null ? undefined : declarationOf(raw as NeuronConfig);
    const placesPorts = placesPortsFor(config, process.env);
    const result = "ok" in placesPorts ? placesPorts : await resolvePlaces(input, root, config ? spacedPlaceOf(config) : undefined, placesPorts);
    writeSync(1, `${JSON.stringify(result)}\n`);
    process.exit(result.ok ? 0 : 1);
  } catch (e) {
    writeSync(1, `${JSON.stringify(placesFailure([{ code: "invalid-input", reason: e instanceof Error ? e.message : String(e) }]))}\n`);
    process.exit(1);
  }
}
// 불변 묶음 설치는 준비한 입력만 소비한다. 현재 worktree 선언을 불러오기 전에 끝낸다.
const executionSession = sessionConfigOf(process.env[SESSION_CONFIG_ENV]);
let capturedExecution: ReturnType<typeof readExecution> | undefined;
if (executionSession.kind === "ok" && executionSession.config.hookExecution?.version === 2) {
  try {
    const c = executionSession.config, versions = harnessTable()[c.harness!]?.hookExecution?.versions ?? [];
    const fresh = words[0] === "prepare" && !has("hook");
    if (!fresh) capturedExecution = readExecution(c, root, versions);
    executionState(c, root, process.argv[1]!, versions, fresh);
  } catch (e) { console.error((e as Error).message); process.exit(1); }
}
if (words[0] === "install-hooks" && executionSession.kind === "ok" && executionSession.config.hookExecution) {
  try {
    const r = installExecution(executionSession.config, root, harnessTable()[executionSession.config.harness!]?.hookExecution?.versions ?? []);
    if (r.stderr) process.stderr.write(r.stderr);
    if (has("json")) console.log(JSON.stringify(r.result));
    else if (!r.result.ok) console.error(r.result.why);
    process.exit(r.status);
  } catch (e) {
    const why = (e as Error).message;
    if (has("json")) console.log(JSON.stringify({ ok: false, why }));
    else console.error(why);
    process.exit(1);
  }
}
// 이 실행에서 원천을 읽은 양(재기 source.read): 원천 포트의 읽기마다 더한다
const reads = sourceReads("http");
const ports = portsFor(root, process.env, (r) => tallyRead(reads, r));
// neuron 자리가 제 코드로 도는가(실행기가 자리의 소스를 고른 PR 일터, 또는 bin/neuron.mjs를 바로 부름). 그러면 세울 때 만드는 파일(세션 입구·지시 글·훅)은 자리에 짓지 않는다:
// 소스로 지은 입구는 세션 시작에 commit unknown을 내 monitor deploy/dna-copies-stale를 울린다(plan·apply #503, prepare 2026-11-21 대화 954825ce2c0e625807ed)
const realPath = (p: string) => { try { return realpathSync(p); } catch { return resolve(p); } };
const ownCode = realPath(fileURLToPath(new URL("..", import.meta.url))) === realPath(root);
// 선언 파일: 준 것, 아니면 이 자리에 있는 것(선언 이름 차례 DECLARATION_FILES: .ts → .mts), 없으면 init이 쓸 이름(package.json이 ESM이 아니면 .mts)
const configPath = resolve(root, opt("config") ?? configFileOf((f) => existsSync(join(root, f))) ?? newConfigFile(ports.files.read("package.json")));
const configName = basename(configPath);
/** 홈 아래 파일 하나(이 기기의 원천 키 파일): 없으면 null */
const readDevice = (rel: string): string | null => { try { return readFileSync(join(deviceHomeOf(process.env, homedir(), existsSync), rel), "utf8"); } catch { return null; } };
// 원천 사본(기기 한 곳, 제보 92a07516): 세션을 띄우는 길은 원천을 띄울 때마다 묻지 않고 사본으로 답하고, 원천이 잠깐 막히면 지난 사본으로 연다.
// 정책은 setup/domain/source-snapshot. 잘 안 바뀌는 문서(프로젝트 목록·프로젝트 DB 자리)는 아는 대로 더한다
const stableDocs = new Set<string>([NEURON_PROJECT_LIST]);
const staleReads: StaleUse[] = [];
/** 원천에 묻지 않고 사본으로 답한 문서(문서마다 가장 오래된 사본): 시작 글에 사본의 나이를 늘 싣는다 */
const servedReads = new Map<string, number>();
/** 그 가운데 원천의 표로 바뀌지 않았음을 확인하고 쓴 문서 */
const checkedReads = new Set<string>();
useSourceSnapshots({
  dir: join(stateHomeOf(process.env, homedir(), existsSync), SNAPSHOT_DIR),
  // 훅으로 불렸으면 부른 쪽이 끊기 전(남길 몫을 뺀 때)까지만 원천을 기다리고 사본으로 끝까지 돈다(전화 대화 3437c6bb31eabe2fbe7c).
  // 하네스가 직접 돌린 훅은 기한 대신 예산(HOOK_BUDGET_ENV)을 받는다: 뜬 때 + 예산이 기한이다(실행기는 받은 예산을 제가 뜬 때의 기한으로 바꿔 넘긴다)
  policy: snapshotPolicyOf(words[0], stableDocs, has("fresh"), ((d) => (d === null ? null : d - HOOK_RESERVE_MS))(hookOuterOf(process.env, performance.timeOrigin))),
  onStale: (s) => staleReads.push(s),
  onServed: (s) => { servedReads.set(s.id, Math.min(s.at, servedReads.get(s.id) ?? s.at)); if (s.checked) checkedReads.add(s.id); },
});
// 쓰지 않는 사본 자리는 prepare가 끝날 때 몇 개씩 걷는다(멈춰 끝나도: 실패가 이어지는 자리에도 쌓인다)
if (words[0] === "prepare") process.on("exit", () => void sweepSourceSnapshots());
// 사본으로 답한 것은 알린다(prepare는 지시 글 알림에 싣는다). stdout은 명령의 답(JSON 등)이라 stderr로
process.on("exit", () => { if (words[0] !== "prepare" && staleReads.length) console.error(staleSay(staleReads, Date.now())); });
// boot: 클라우드 씨앗이 첫 훅에서 부르는 세우기 차례(선언·원천을 읽기 전에, 선언 없는 자리에서도). 자리마다 prepare → install-hooks 뒤 진짜 디스패처에 훅을 넘긴다.
// 자리의 prepare는 지금 돌고 있는 입구(process.argv[1]: 조직의 명령 입구)로 부른다: 틀은 어느 조직의 입구인지 모른다
if (words[0] === BOOT_COMMAND) process.exit(cloudBoot(words.slice(1), nodeBootIo(process.env, deviceHomeOf(process.env, homedir(), existsSync), process.argv[1]!)));
// memory start | context | end | mcp: 기억 책과 그 짝 맥락 책 한 조각(setup/adapters/memory-book). 선언·저장소 없이 돈다: 책 id는 띄운 쪽이 NEURON_MEMORY_BOOK이나 --book으로(프로젝트 세션은 훅 선언이 원천 메모리 문서 id를), 표는 전화기 env의 확인표 길(neuronAccessFor)로 받는다.
// start는 시작 훅(기억 색인과 최근 맥락, 못 읽어도 세션을 막지 않는다), context는 최근 맥락만(기억을 따로 싣는 프로젝트 세션의 시작 훅),
// end는 끝 훅(새 대화 기록을 맥락 한 줄로 맥락 책에만 쓴다, concept:context), mcp는 stdio MCP(memory_remember·memory_read)
if (words[0] === "memory" && ["start", "context", "end", "mcp"].includes(words[1] ?? "")) {
  const { MEMORY_BOOK_ENV, contextBook, contextText, handleMemoryMcp, memoryBook, startText } = await import("./setup/adapters/memory-book");
  const book = opt("book") ?? process.env[MEMORY_BOOK_ENV];
  const access = book ? neuronAccessFor(process.env, "write") : { error: `${MEMORY_BOOK_ENV}(책 id)나 --book이 없어요: 띄우는 쪽이 넘겨요` };
  const harness = harnessOf(process.env[HARNESS_ENV], undefined, harnessIds());
  if (words[1] === "start" || words[1] === "context") {
    const ctx = "error" in access ? null : await contextBook(access.url, access.bearer, book!).recent();
    const text = "error" in access ? `기억 책을 싣지 못했어요(세션은 이어 가요): ${access.error}`
      : words[1] === "context" ? contextText(ctx!) : startText(book!, await memoryBook(access.url, access.bearer, book!).read(), ctx!);
    if (text) process.stdout.write(runtimeOf(harness, harnessTable()).outputOf("session-start", { kind: "context", text }) ?? "");
    process.exit(0);
  }
  if (words[1] === "end") {
    // 끝 훅: 늘 0으로 끝내고 보고 한 줄은 stderr로(맥락을 못 적어도 세션은 막지 않는다). 커서는 판정이 난 끝에만 옮긴다(못 읽거나 못 쓴 기록은 다음 끝에 다시 본다)
    const { contextEnd, contextEndLine, settled } = await import("./setup/use-cases/context-end");
    const { EXTRACT_MODEL, EXTRACT_MODEL_ENV } = await import("./setup/domain/context-extract");
    const say = (t: string) => { console.error(t); process.exit(0); };
    if ("error" in access) say(`맥락을 적지 못했어요: ${access.error}`);
    let input: { transcript_path?: unknown; session_id?: unknown } = {};
    try { input = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { say("맥락을 적지 못했어요: 훅 입력이 JSON이 아니에요"); }
    const turnText = harnessTable()[harness]?.turnText;
    if (!turnText) say(`맥락을 적지 못했어요: 하네스 ${harness}는 대화 기록을 글로 옮기는 길(turnText)이 없어요`);
    if (typeof input.transcript_path !== "string") say("맥락을 적지 못했어요: 훅 입력에 대화 기록 파일(transcript_path)이 없어요");
    let raw = "";
    try { raw = readFileSync(input.transcript_path as string, "utf8"); } catch (e) { say(`맥락을 적지 못했어요: 대화 기록을 읽지 못했어요(${e instanceof Error ? e.message : String(e)})`); }
    // 다 쓴 줄만(쓰는 중인 끝줄은 다음 끝에)
    const lines = raw.split("\n");
    lines.pop();
    const cursorDir = join(tmpdir(), "neuron-memory-end"), cursor = join(cursorDir, sha256Hex(`${book}\u0000${String(input.session_id ?? input.transcript_path)}`));
    const from = existsSync(cursor) ? Number(readFileSync(cursor, "utf8")) || 0 : 0;
    const model = evalModelFor(process.env[EXTRACT_MODEL_ENV] || EXTRACT_MODEL, process.env, `${PRODUCT}-memory`);
    if (model.kind !== "ok") say(`맥락을 적지 못했어요: ${model.reason}`);
    const m = (model as Extract<typeof model, { kind: "ok" }>).model;
    const r = await contextEnd(turnText!(lines, from), contextBook((access as { url: string }).url, (access as { bearer: Parameters<typeof contextBook>[1] }).bearer, book!), { turn: async (req) => { const t = await m.turn(req); return { text: t.text, usage: t.usage }; } });
    if (settled(r)) { mkdirSync(cursorDir, { recursive: true }); writeFileSync(cursor, String(lines.length)); }
    say(contextEndLine(r));
  }
  if ("error" in access) { console.error(access.error); process.exit(1); }
  const port = memoryBook(access.url, access.bearer, book!);
  const version = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
  const rl = createInterface({ input: process.stdin });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let msg: object;
    try { msg = JSON.parse(line); } catch { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON이 아니에요" } })}\n`); continue; }
    const out = await handleMemoryMcp(msg, book!, port, version);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  }
  process.exit(0);
}
/**
 * init·project new·home new·* init도 이 아래에서 돈다: 자리 짓기(sourceAdminFor)도 정본 neuron 길이라, 확인표를 받은 자리는 원천 키 없이 세운다(키 걷기 3-3)
 * 원천 정본 neuron(걸음 8 쓰기 넘김, 대화 e2d87d4b7d9755ca36b7): 이 조직에 neuron이 있고 이 자리가 쓰기 확인표를 받았으면 원천 포트의 읽기·쓰기·프로젝트 DB 부분 쓰기와 키 사실(남은 날·쓸 수 있나·공간)이 neuron 원천 길로 가고 선언의 원천을 짓지 않는다(키 자신 whoami·keyName만 원천 키로).
 * 확인표가 없는 문(CI·손)은 NEURON_KEY(읽기 구성원 열쇠)로 같은 길을 간다. 둘 다 없으면 선언의 원천으로 돌아가지 않고 원천 길을 막는다(useSourceBlocked): 원천을 부르는 명령은 그 까닭으로 멈춘다(대화 e2d87d4b7d9755ca36b7 차례 152)
 */
const primary = neuronPrimaryFor(process.env, `dna ${asked ?? ""}`.trim());
/** 이 명령의 원천 포트가 neuron 길인가 */
const primaryOn = !!primary && !("error" in primary);
if (primary && !("error" in primary)) useSourcePrimary(primary.primary);
// 이 조직의 원천 정본은 neuron인데 이 문엔 그 길이 없다: 선언의 원천은 넘김 뒤 쓴 것을 모르니 읽지도 쓰지도 않는다(rule:org.source-in-neuron)
// 막는 것은 이 조직의 원천 종류(집 원천과 같은 종류)뿐: 새 조직을 세울 때 준 다른 종류의 원천(home new --source 파일 원천 등)은 그 조직의 것이다
else if (primary && ORG.neuron) useSourceBlocked(`원천 정본은 neuron인데 이 문엔 neuron에 닿을 길이 없어요: ${primary.error}. ${NO_FALLBACK}`, (s) => (s.kind ?? null) === (HOME_SOURCE.kind ?? null));
// init은 원천에 집·부분·목록 행을 짓는다: 그 길이 막혔으면 저장소에 아무것도 쓰기 전에 그 까닭으로 멈춘다(짓지 않고 0으로 끝나지 않는다)
if (words[0] === "init" && sourceBlocked(HOME_SOURCE)) { console.error(sourceBlocked(HOME_SOURCE)); process.exit(1); }
// init: 선언이 없으면 neuron이 아는 기본값으로 쓰고 이어서 apply한다(아무것도 모르는 새 저장소에서 명령 하나로)
/** 돌고 있는 neuron 판 */
const ownVersion = () => (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
const initing = words[0] === "init";
/** init이 원천에 이미 만든 것(멈춰도 되돌리지 않는다: 알리기만) */
const initMade: string[] = [];
if (initing) {
  // 선언이 없는 저장소의 init에 온 세션 설정(이 세션을 띄운 다른 프로젝트 것)은 원천에 무엇이든 만들기 전에 이 실행에서 걷는다.
  // 설정 키 길만 걷던 때는 다른 원천 길(파일 원천 등)에서 원천에 행을 만든 뒤 apply가 그 프로젝트를 목록에서 못 찾아 멈췄다(조정 대화 6480ba3499862d705631 차례 1의 17)
  if (!existsSync(configPath) && process.env[SESSION_CONFIG_ENV]) {
    console.error(`세션 설정(${SESSION_CONFIG_ENV})은 이 세션을 띄운 다른 프로젝트 것이라 이 init에서는 쓰지 않아요`);
    delete process.env[SESSION_CONFIG_ENV];
  }
  const name = nameOf(ports.files.read("package.json"), repoOf(root, process.env), basename(root));
  // 멈추면 저장소를 init 전으로(use-cases/init-undo): 이 실행이 저장소에 쓰는 것은 모두 이 길로, 꾸러미 받기(npm install)가 고치는 파일은 먼저 적는다.
  // 끝 코드가 0이 아니면(멈춤·던짐·끊음) 되돌리고, 원천에 이미 만든 것(remote)은 남았다고 알린다
  // 통째로 걷는 폴더는 init 전에 없던 node_modules(꾸러미 받기가 만든 것)만
  const undo = undoable(ports.files, { keep: PIN_TOUCHES, dirs: dirsFor(root), whole: ["node_modules"] });
  ports.files = undo.files;
  process.on("exit", (code) => { if (code !== 0) writeSync(2, `${initUndoneSay(undo.undo(), initMade)}\n`); });
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => process.exit(130));
  // 선언이 neuron 꾸러미를 가져오니 저장소에 이 판을 먼저 건다(원천에 만들기 전에: 실패해도 남는 것이 없게, 저장소 밖에서 npx github:…#vX init으로 불렀어도)
  const own = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  const pin = await pinNeuron(updatePortsFor(root), name, own.version);
  if (!pin.ok) { console.error(pin.error); process.exit(1); }
  if (pin.pinned) console.log(`package.json에 ${PRODUCT}을 걸었어요: ${pin.pinned}`);
  if (ignoreModules(ports.files).wrote) console.log(".gitignore에 node_modules/를 두었어요");
  // 원천 키가 있으면 집 원천에 작업 기록 묶음과 프로젝트 규칙 데이터베이스를 만들어 선언에 잇는다(없으면 전역 규칙만)
  // 설정 키(집 원천 종류가 정한 환경 변수)가 있으면 프로젝트 몫의 키와 공간을 먼저 만든다: 새 키는 이 실행의 원천 키가 되고, 이 기기의 키 파일에 둔다(값은 화면에 내지 않는다).
  // 세션이 준 원천 키·세션 설정(다른 프로젝트 것)은 이 실행에서 걷는다(initsWithSetupKey, 제보 17ce844a)
  // neuron이 키를 만들지 않는 원천(setupKeyEnv null: 키가 없는 파일 원천, 사람이 준 키 하나를 쓰는 SQL 원천)은 키를 만들지 않고 그 원천에 바로 세운다
  const setupKeyEnv = setupKeyEnvOf(HOME_SOURCE);
  const label = sourceLabelOf(HOME_SOURCE);
  // 원천에 세우는 차례는 use-cases/init-source: 만든 것마다 이 기기의 자취에 적어, 멈춘 뒤 다시 돌리면 이어 받는다(키·공간·홈·목록 행은 하나씩).
  // 다 세우고 끝 코드 0으로 끝나면 자취를 걷는다(apply가 뒤에서 멈추면 저장소의 선언도 되돌아가니 자취는 남아야 한다)
  const trails = initTrailsAt(join(deviceHomeOf(process.env, homedir(), existsSync), INIT_TRAIL_DIR));
  // 정본 neuron이면 원천 키를 만들지 않는다: 집·부분·목록 행을 이 자리의 확인표로 neuron에 짓는다(키 걷기 3-3)
  const withSetup = !primaryOn && setupKeyEnv !== null && initsWithSetupKey(existsSync(configPath), process.env, setupKeyEnv);
  const repo = repoOf(root, process.env);
  const onSource = await initOnSource({
    name, label, ...(repo ? { repo } : {}), trails,
    setup: withSetup ? sourceAdminFor(HOME_SOURCE, process.env, setupKeyEnv)! : null,
    sink: keySinkFor(process.env),
    keyFile: {
      write(secret) {
        const file = join(deviceHomeOf(process.env, homedir(), existsSync), deviceKeyFileOf(HOME_SOURCE, name)!);
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        writeFileSync(file, secret, { mode: 0o600 });
        console.log(`키 파일 ${file}: 금고 \`${sourceKeyNameOf(HOME_SOURCE, name)}\`에도 넣어요`);
        return file;
      },
      read: (file) => { try { return readFileSync(file, "utf8").trim() || null; } catch { return null; } },
    },
    useKey(secret) { if (HOME_SOURCE.keyEnv) process.env[HOME_SOURCE.keyEnv] = secret; delete process.env[SESSION_CONFIG_ENV]; },
    admin: () => (existsSync(configPath) ? null : sourceAdminFor(HOME_SOURCE, process.env)),
    sourceAt: (home) => sourceStoreFor(HOME_SOURCE, home, process.env)!,
    // 설정 키로 세우거나, neuron이 키를 만들지 않는 원천이거나, 정본 neuron이면 프로젝트 목록에도 행을 더한다(그 행 id가 프로젝트 id: 세션 설정 projectId)
    ...(withSetup || setupKeyEnv === null || primaryOn ? { addProject: (row: { name: string; home: string; repo?: string }) => projectStoreFor(HOME_SOURCE, process.env, withSetup ? setupKeyEnv : null)!.add!(row) } : {}),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    made: (line) => initMade.push(line),
  });
  // 키를 만들거나 이어 받지 못했으면 그 까닭 그대로(틀을 만들다 멈춘 것은 아래에서 원천 이름과 함께 알린다)
  if (!onSource.ok && onSource.stage === "key") { console.error(onSource.error); process.exit(1); }
  process.on("exit", (code) => { if (code === 0) trails.clear(name); });
  const made = onSource.ok ? (onSource.made ? { ok: true as const, made: onSource.made } : null) : onSource;
  if (made && !made.ok) { console.error(`${label}에 틀을 만들지 못했어요: ${made.error}${HOME_SOURCE.keyEnv ? `\n${HOME_SOURCE.keyEnv} 없이 돌리면 전역 규칙만으로 세워요` : ""}`); process.exit(1); }
  if (made?.ok) console.log(`${label}에 만들었어요: ${made.made.calendar ? `${made.made.calendar.name} 캘린더의 할 일 "${name} 저장소", ` : ""}문서 "${made.made.worklog.name}", 프로젝트 규칙 "${name} 의도"`);
  const r = writeInitConfig(ports.files, { name, source: HOME_SOURCE, codeRoots: codeRootsOf((d) => existsSync(join(root, d))), ...(made?.ok ? { made: made.made } : {}) });
  console.log(r.wrote ? `${r.file}를 썼어요. 이어서 세울게요.` : `${r.file}가 이미 있어요: 그대로 두고 세울게요.`);
  words.splice(0, 1, "apply");
}
/** 원천 키를 고르다 세션 설정이 말한 키 자리가 비었으면 멈춘다(다른 키로 돌지 않는다, rule:neuron.key-no-fallback) */
function keyOrStop(bad: string | undefined): void {
  if (!bad) return;
  console.error(bad);
  process.exit(1);
}
// requires: 세션 생성기와의 경계. 하네스에 필요한 것(판·로그인)만 보고 선언·원천을 읽지 않는다(선언 없는 자리에서도 묻는다)
if (words[0] === "requires" && !has("tools")) {
  const read = sessionConfigOf(process.env[SESSION_CONFIG_ENV]);
  // 세션 설정의 harness는 모양만 본 이름이라 이 조립에 있는지 여기서 본다(모르는 이름은 짐작하지 않고 멈춘다)
  const asked = words[1] ?? (read.kind === "ok" ? read.config.harness : undefined);
  const named = asked ? harnessNamed(asked) : undefined;
  if (!named) { console.error(asked ? `이 조립에 없는 하네스예요: ${asked}(있는 것: ${harnessNames().join("|")})` : `하네스를 줘요: ${NEURON_CLI} requires <${harnessNames().join("|")}> [--json](세션 설정에 harness가 있으면 생략)`); process.exit(1); }
  const seen = harnessRequirements(named, process.env);
  const ok = seen.every((x) => x.ok);
  // startProof: 이 판이 이 하네스에서 시작 훅 증거를 내나(contracts/start-proof). 띄운 쪽이 판 번호로 짐작하지 않고 읽는다
  const startProof = startProofFor(named, harnessTable());
  // hookObservation: 이 판이 이 하네스에서 받는 호출 관측 판(HarnessRuntime.hookObservation, 없으면 빈 목록 = 미지원). 세션 생성기는 여기 든 판일 때만 세션 설정에 hookObservation을 준다
  const hookObservation = harnessTable()[named]?.hookObservation?.versions ?? [];
  // said: 이 판이 받는 사람 말 파일 판(contracts/said, 하네스와 상관없음). 세션 생성기는 여기 든 판일 때만 세션 설정에 said를 준다
  const said = [...SAID_FILE_VERSIONS];
  if (has("json")) console.log(JSON.stringify({ harness: named, ok, requires: seen, startProof, hookObservation, said }));
  else {
    for (const x of seen) console.log(`${x.ok ? "🟢" : "🔴"} ${x.title}: ${x.seen}`);
    console.log(`${startProof ? "🟢" : "⚪"} 시작 훅 증거(${START_PROOF_ENV}): ${startProof ? "내요" : "이 하네스에서는 아직 내지 않아요"}`);
    console.log(`${hookObservation.length ? "🟢" : "⚪"} 호출 관측(hookObservation): ${hookObservation.length ? "판 " + hookObservation.join("·") : "이 하네스에서는 아직 받지 않아요"}`);
    console.log(`🟢 사람 말 파일(said): 판 ${said.join("·")}`);
  }
  process.exit(ok ? 0 : 1);
}
// tests: 시험 정리. 저장소의 시험 도구만 돌리고 선언·원천을 읽지 않는다(선언 없는 저장소에서도 같은 모양으로 잰다).
// 판정(느린 시험·홀로 못 서는 시험·덮는데 못 잡는 시험)은 testaudit/domain, 진행은 stderr, 답은 stdout
if (words[0] === "tests") {
  const num = (v: string | undefined, name: string): number | undefined => {
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) { console.error(`--${name}는 0 이상의 정수예요: ${v}`); process.exit(1); }
    return n;
  };
  const overMs = num(opt("over"), "over") ?? AUDIT_DEFAULTS.overMs;
  const seedsArg = opt("seeds");
  const seeds = seedsArg === undefined ? AUDIT_DEFAULTS.seeds : seedsArg === "none" ? [] : seedsArg.split(",").map((x) => num(x.trim(), "seeds")!);
  const picked = testRunnerFor(root, opt("runner"), { ...(opt("scheme") ? { scheme: opt("scheme") } : {}), ...(opt("destination") ? { destination: opt("destination") } : {}) });
  if (picked.kind === "none") { console.error(picked.reason); process.exit(1); }
  const mutationPath = opt("mutation");
  try {
    const report = await auditTests(picked.runner, { overMs, seeds, ...(mutationPath ? { mutation: mutationSourceAt(resolve(mutationPath)) } : {}), machine: machineGauge(), recheckSlow: !has("no-recheck"), say: (l) => console.error(l) });
    const text = has("json") ? JSON.stringify(report) : renderAudit(report, { top: AUDIT_DEFAULTS.top, all: has("all") });
    writeSync(1, `${text}\n`);
    process.exit(0);
  } catch (e) {
    console.error(`시험 정리를 끝내지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
// eval: 지시 글 재기. 묶음 파일(시나리오·가짜 도구·채점)을 읽어 재는 글의 전·뒤 판을 진짜 모델로 돌리고, 시나리오마다 통과율·95% 구간과 쓴 토큰·돈을 나란히 낸다.
// 선언·원천을 읽지 않는다. 판정·보고서는 evals/domain, 진행은 stderr, 답은 stdout. 돈이 드는 명령이라 CI가 부르지 않는다(끼우는 법 docs/eval.md)
if (words[0] === "eval") {
  const fail: (why: string) => never = (why) => { console.error(why); process.exit(1); };
  const file = words[1] ?? fail(`묶음 파일을 줘요: ${NEURON_CLI} eval <묶음 파일> --before <글> --after <글> [--runs N] [--model <공급자>:<모델 id>]`);
  const num = (v: string | undefined, name: string): number | undefined => {
    if (v === undefined) return undefined;
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : fail(`--${name}는 1 이상의 정수예요: ${v}`);
  };
  const mod = await import(pathToFileURL(resolve(file)).href).catch((e: unknown) => fail(`묶음 파일을 읽지 못했어요(${file}): ${e instanceof Error ? e.message : String(e)}`));
  const suite: unknown = (mod as { default?: unknown }).default;
  const problems = suiteProblems(suite);
  if (problems.length) fail(`묶음 파일의 모양이 달라요(${file}):\n${problems.map((p) => `- ${p}`).join("\n")}`);
  const s = suite as EvalSuite;
  // 재는 글: 파일, 또는 git:<ref>:<경로>(커밋한 옛 판)
  const textOf = async (arg: string): Promise<string> => {
    if (arg.startsWith("git:")) {
      const { execFileSync } = await import("node:child_process");
      try { return execFileSync("git", ["show", arg.slice(4)], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return fail(`${arg}를 git에서 읽지 못했어요: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`); }
    }
    return existsSync(resolve(arg)) ? readFileSync(resolve(arg), "utf8") : fail(`재는 글 파일이 없어요: ${arg}`);
  };
  const given = [["전", opt("before")], ["뒤", opt("after")]] as const;
  const variants = await Promise.all(given.filter(([, a]) => a !== undefined).map(async ([side, a]) => ({ label: `${side} ${a}`, text: await textOf(a!) })));
  if (!variants.length) fail("재는 글을 줘요: --before <글 파일>·--after <글 파일>(하나만 주면 그 판 하나만 재요)");
  const spec = opt("model") ?? s.model ?? fail("모델을 줘요: --model <공급자>:<모델 id>(또는 묶음의 model)");
  // 쓴 양 화면에 보일 이름: 어느 프로젝트의 재기인지(package.json 이름 → git origin 이름 → 폴더 이름)
  const pkgFile = join(root, "package.json");
  const picked = evalModelFor(spec, process.env, `${PRODUCT}-eval-${nameOf(existsSync(pkgFile) ? readFileSync(pkgFile, "utf8") : null, repoOf(root, process.env), basename(root))}`);
  if (picked.kind === "none") fail(picked.reason);
  const model = picked.model;
  const runs = num(opt("runs"), "runs") ?? s.runs ?? EVAL_DEFAULTS.runs;
  const concurrency = num(opt("concurrency"), "concurrency");
  const only = opt("only")?.split(",").map((x) => x.trim()).filter(Boolean);
  const maxText = opt("max-usd");
  const maxUsd = maxText === undefined ? s.maxUsd ?? EVAL_DEFAULTS.maxUsd : Number(maxText);
  if (!(Number.isFinite(maxUsd) && maxUsd > 0)) fail(`--max-usd는 0보다 큰 수예요: ${maxText}`);
  // 끝 훅(learn)이 보고했나 물을 수 있게, 돈을 쓰기 직전에 이 세션의 작업 단위 기록에 적는다(도중에 멈춰도 남는다). 세션을 모르면 남의 기록에 적지 않는다
  const begin = () => {
    if (sessionIdOf(process.env, harnessTable())) appendFileSync(workFile(), `${JSON.stringify({ t: "eval", at: new Date().toISOString(), about: s.about, model: spec } satisfies WorkLine)}\n`);
  };
  try {
    const report = await runEval(model, s, variants, { runs, maxUsd, begin, ...(concurrency ? { concurrency } : {}), ...(only ? { only } : {}), say: (l) => console.error(l) });
    const out = opt("out");
    if (out) { writeFileSync(resolve(out), `${JSON.stringify(report, null, 2)}\n`); console.error(`부름마다의 글(transcript)까지 ${out}에 남겼어요`); }
    writeSync(1, `${has("json") ? JSON.stringify(report) : renderEval(report)}\n`);
    // 채점한 번이 하나도 없으면 잰 것이 없다: 0/0을 초록으로 내지 않는다
    process.exit(report.total.rates.every((r) => r.graded > 0) ? 0 : 1);
  } catch (e) {
    fail(`지시 글 재기를 끝내지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
  }
}
// feedback set은 제 제보함만 고친다: neuron 제보함 키는 넣기만이라 --to neuron을 받으면 남의 행을 못 찾아 404로 끝났다(2026-11-15 review, 전화 대화 29f827bbbe881c6bd5e6 차례 11). 선언 없이도 같은 답이라 선언을 읽기 전에 막는다
if (words[0] === "feedback" && words[1] === "set" && argv.includes("--to")) {
  console.error(`feedback set은 이 서비스의 제보함만 고쳐요(--to를 받지 않아요). ${PRODUCT} 제보함에 낸 제보는 ${PRODUCT}이 닫아요: 전화로 ${PRODUCT}에 행 id와 고친 PR을 알려요`);
  process.exit(1);
}
// owner: 주인 찾기(어느 폴더에서든). 꾸러미에 실린 주인 지도의 기계 사본(intents/products.json)만 읽어서, 선언·원천·키·전화망을 보지 않고 먼저 답한다.
// 답은 주인 지도의 문(directory/door.ts ownerAnswer) 하나가 만든다: 따로 선 명령 neuron-owner와 같은 함수다.
// 전화망이 죽었을 때 자리(listen)가 고칠 주인을 찾는 길이라, 원천을 읽는 아래 세우기보다 앞에 둔다(2026-11-12 전화 대화 eb633939).
// 답은 writeSync로 다 쓰고 끝낸다(macOS의 파이프는 비동기라 console.log 뒤 exit는 긴 답을 자를 수 있다)
if (words[0] === "owner") {
  const file = join(copiesRootOr(fileURLToPath(new URL("..", import.meta.url))), PRODUCTS_JSON);
  const a = ownerAnswer([...words.slice(1), ...(has("json") ? ["--json"] : [])], existsSync(file) ? readFileSync(file, "utf8") : null, OWNER_HINT);
  for (const l of a.err) writeSync(2, `${l}\n`);
  if (a.out) writeSync(1, `${a.out}\n`);
  process.exit(a.code);
}
// project new: 새 에이전트의 프로젝트를 대화 없이 세운다(어느 폴더에서든, 파일을 쓰지 않는다). 설정 키(원천 종류의 key.setupEnv)로 목록을 읽고 행을 더하고, 새 키는 받는 곳(조립의 키 받는 곳 환경 변수)에만 둔다(성공이면 stdout엔 답 한 줄만).
// 같은 번호로 다시 부르면 만들지 않고 그 행을 돌려준다(use-cases/new-project). 답은 contracts/project NewProjectJson, 쓰는 법은 README "새 에이전트의 프로젝트"
if (words[0] === "project" && words[1] === "new") {
  const json = has("json");
  const done = (r: NewProjectJson): never => {
    writeSync(r.ok ? 1 : 2, `${json ? JSON.stringify(r) : r.ok ? newProjectSay(r) : r.error}\n`);
    process.exit(r.ok ? 0 : 1);
  };
  const name = words[2];
  const number = opt("number");
  // 주제 묶음(선택): 새 자리가 이름 하나로 받을 것을 고른다
  const group = opt("group");
  // 정본 neuron이면 원천 키를 만들지 않는다: 이 자리의 확인표로 목록을 읽고, 집·부분·행을 neuron에 짓는다(키 걷기 3-3)
  if (primaryOn) {
    if (!name || !number) done({ ok: false, error: `쓰는 법: ${NEURON_CLI} project new <이름> --number <번호(16자리)> [--group <묶음 이름>] [--json]` });
    const admin = sourceAdminFor(HOME_SOURCE, process.env)!;
    const store = projectStoreFor(HOME_SOURCE, process.env, null);
    if (!store?.all || !store.add) done({ ok: false, error: `${sourceLabelOf(HOME_SOURCE)}의 프로젝트 목록을 열지 못했어요: 조직 값의 projects를 봐요` });
    done(await newProject({
      projects: { all: store!.all!.bind(store), add: store!.add!.bind(store), ...(store!.setReceives ? { setReceives: store!.setReceives.bind(store) } : {}) },
      home: () => makeHome(admin, name!),
      sourceAt: (home) => sourceStoreFor(HOME_SOURCE, home, process.env)!,
    }, name!, number!, group));
  }
  // init처럼 정본 neuron 길이 막혔으면 그 까닭으로 멈춘다: 옛 설정 키 길로 떨어져 "설정 키가 없어요"로 가리지 않는다(조정 전화 대화 9d9bbb3b7706350156b3)
  const blocked = sourceBlocked(HOME_SOURCE);
  if (blocked) done({ ok: false, error: blocked });
  const setupKeyEnv = setupKeyEnvOf(HOME_SOURCE) ?? "";
  if (!setupKeyEnv || !HOME_SOURCE.keyEnv) done({ ok: false, error: `${sourceLabelOf(HOME_SOURCE)}는 ${PRODUCT}이 키를 만들지 않는 원천이에요: 새 프로젝트는 그 저장소에서 ${NEURON_CLI} init으로 세워요(설정 키가 없어요)` });
  const repoKeyEnv = HOME_SOURCE.keyEnv!;
  if (!name || !number) done({ ok: false, error: `쓰는 법: ${NEURON_CLI} project new <이름> --number <번호(16자리)> [--group <묶음 이름>] [--json] (${setupKeyEnv}가 든 자리에서)` });
  const setupSource = { ...HOME_SOURCE, keyEnv: setupKeyEnv };
  const setup = sourceAdminFor(HOME_SOURCE, process.env, setupKeyEnv);
  const store = projectStoreFor(setupSource, process.env, setupKeyEnv);
  if (!setup || !process.env[setupKeyEnv] || !store?.all || !store.add) done({ ok: false, error: `${setupKeyEnv}(설정 키)가 없어요: 새 프로젝트는 설정 키가 든 자리(${PRODUCT} 줄의 환경)에서 세워요` });
  done(await newProject({
    projects: { all: store!.all!.bind(store), add: store!.add!.bind(store), ...(store!.setReceives ? { setReceives: store!.setReceives.bind(store) } : {}) },
    keys: {
      mint: () => mintRepoKey(setup!, name!),
      // 받는 곳에만 넘긴다(키 파일로 돌아가지 않는다): 이름은 판정이 `dna-source-<이름>`으로 그대로 됨을 본 뒤에만 쓰인다
      hold: ((sink) => (sink ? (secret: string) => sink.put(sinkNameOf(name!)!, secret) : { missing: `없는 환경 변수 ${assembly().keySink.env}` }))(keySinkFor(process.env)),
    },
    // .dna와 부분은 init처럼 방금 만든 프로젝트 키로 만든다(설정 키는 새 공간을 읽지 못한다)
    home: (space, key) => makeHome(sourceAdminFor(HOME_SOURCE, { ...process.env, [repoKeyEnv]: key })!, name!, { space: space! }),
    sourceAt: (home, key) => sourceStoreFor(HOME_SOURCE, home, { ...process.env, [repoKeyEnv]: key })!,
  }, name!, number!, group));
}
// home new: 빈 곳에 neuron 집을 세운다(home-new.ts, 조직 값 없이도 도는 문). 조직 값이 있으면 그 집 원천과 전역 원칙 주제로
if (words[0] === "home" && words[1] === "new") await runHomeNew({ name: words[2], json: has("json"), source: opt("source") }, { home: HOME_SOURCE, topics: ORG.home.principles.map((p) => p.topic) });
// skills: 스킬 선반 목록(어느 폴더에서든). 꾸러미의 skills/만 읽는다(contracts/skills.ts). 받으려면 선언 skills에 이름을 적는다
if (words[0] === "skills") {
  const shelfRoot = new URL(`../${SHELF_DIR}/`, import.meta.url);
  const shelf = parseShelf(existsSync(new URL("shelf.json", shelfRoot)) ? readFileSync(new URL("shelf.json", shelfRoot), "utf8") : null);
  if (!shelf.ok) { writeSync(2, `${shelf.error}\n`); process.exit(1); }
  if (words[1] === "upstream") {
    // 바깥 스킬마다 원본이 고정 커밋 뒤로 바뀌었나(선반 돌보기 루틴이 부른다). 못 본 것·모르는 것(잘린 비교)이 있으면 분명히 실패한다
    const rs = await shelfUpstream(shelf.index, shelfUpstreamFor(process.env));
    writeSync(1, `${renderUpstream(rs)}\n`);
    process.exit(rs.every((r) => ["changed", "same"].includes(upstreamVerdict(r))) ? 0 : 1);
  }
  const cands = parseCandidates(existsSync(new URL("candidates.json", shelfRoot)) ? readFileSync(new URL("candidates.json", shelfRoot), "utf8") : null);
  const heads = Object.fromEntries(Object.keys(shelf.index.skills).map((n) => { const f = new URL(`${n}/${SKILL_FILE}`, shelfRoot); return [n, skillHead(existsSync(f) ? readFileSync(f, "utf8") : "")]; }));
  writeSync(1, `${renderShelf(shelf.index, heads)}\n\n${cands.ok ? renderCandidates(cands.index) : cands.error}\n(받으려면 선언의 skills에 이름을 적어요. 선반에 더하거나 고칠 것, 후보를 쓰고 싶으면 ${PRODUCT}에 부탁해요. 원본이 바뀐 것은 \`${NEURON_CLI} skills upstream\`, 후보 정본은 ${CANDIDATES_INDEX})\n`);
  process.exit(0);
}
// publish <꺼낸 폴더> --to <대상 git 주소> --as "<이름> <메일>" --source <sha> [--source-name <원본> [--own <길,…>]] [--branch] [--title]: 꺼낸 공개 트리를 대상 저장소에 넣는다. 선언·원천·키를 보지 않아서 선언이 있나 보는 문 앞에 둔다(꺼내기와 그 앞 검사는 부른 저장소 몫, src/publish)
if (words[0] === "publish") {
  const r = publishAt({ dir: words[1], to: opt("to"), as: opt("as"), branch: opt("branch"), source: opt("source"), title: opt("title"), sourceName: opt("source-name"), own: opt("own") }, process.cwd());
  const say = publishSay(r, opt("to") ?? "");
  for (const l of say.lines) (r.ok ? console.log : console.error)(l);
  process.exit(say.code);
}
/** 세션 설정이 준 프로젝트 id(원천의 프로젝트 목록 자리): 있으면 선언 없는 자리에서도 그 프로젝트로 세운다(설계 문서 119070d6 판 7) */
const rawSession = sessionConfigOf(process.env[SESSION_CONFIG_ENV]);
const givenId = rawSession.kind === "ok" ? rawSession.config.projectId : undefined;
const stopEarly = (lines: readonly string[]): never => { for (const l of lines) console.error(l); process.exit(1); };
// 데이터로 받은 선언(--declared <파일>): 선언 파일을 실행하지 않는다(가두기 밖의 준비, domain/declared). 선언을 고치는 init과는 같이 쓰지 않는다
const declaredFile = capturedExecution ? join(capturedExecution.directory, "declared.json") : opt("declared");
if (declaredFile && !DECLARED_COMMANDS.includes(words[0] ?? "") && !(capturedExecution && words[0] === "said")) stopEarly([`--declared는 ${DECLARED_COMMANDS.join("·")}에서만 받아요(${words.slice(0, 2).join(" ")}는 선언 파일을 읽거나 선언 값을 명령으로 돌려요)`]);
const declaredData = declaredFile ? (() => { let t: string; try { t = readFileSync(resolve(declaredFile), "utf8"); } catch (e) { return stopEarly([`--declared ${declaredFile}를 읽지 못했어요(${(e as NodeJS.ErrnoException).code ?? (e as Error).message})`]); } const r = parseDeclared(t); return r.ok ? (r.config as NeuronConfig | null) : stopEarly([`--declared ${declaredFile}: ${r.error}`]); })() : undefined;
// --declared null: 선언 없는 자리(projectId로 세운 자리)로 돈다. 선언 파일이 있어도 실행하지 않는다
const distrusted = declaredData ? declaredTrust(declaredData) : [];
if (distrusted.length) stopEarly([`--declared ${declaredFile}:`, ...distrusted]);
const bare = declaredData !== undefined ? declaredData === null : !existsSync(configPath);
// declared --json: 선언 파일을 풀어 JSON 한 줄로 낸다(가둔 채 돌린다: 열쇠도 원천도 필요 없다). 선언 파일이 없는 자리는 null
if (words[0] === "declared" && bare) { console.log(NO_DECLARATION); process.exit(0); }
// until: 지울 날(@until)이 지난 표시를 막는다. 저장소의 파일만 읽어 선언·프로젝트·열쇠 없이 돈다: 선언을 걷은 저장소는 check가 돌지 않아 지난 날을 아무도 보지 않았다(전화 대화 541f668c652b1c260997 차례 93)
if (words[0] === "until") {
  const r = untilReport(ports.files), seen = gather([r.findings.map((f) => ({ by: "until", layer: "project", ...f }))]);
  for (const f of seen.findings) (f.level === "error" ? console.error : console.log)(findingLine(f));
  console.log(r.summary);
  process.exit(seen.blocks ? 1 : 0);
}
// requires --tools: 선언이 바라는 도구 역할(세션 생성기가 prepare 뒤에 불러 꽂는다). 선언이 없으면 빈 목록(제보 10e998dc)
if (words[0] === "requires" && has("tools") && bare && !givenId) {
  console.log(has("json") ? JSON.stringify({ tools: [] }) : "바라는 도구 역할이 없어요(선언이 없는 자리)");
  process.exit(0);
}
if (bare &&!(givenId && runsBare(words))) {
  // 이미 이어진 프로젝트면(givenId) init을 권하지 않는다: 그 저장소에는 선언을 심지 않는다
  console.error(givenId ? `이 자리는 선언(${configPath}) 없이 세션 설정의 프로젝트 ${givenId}로 세워요. 저장소에 심을 것은 없어요. 여기서 도는 명령: ${BARE_COMMANDS.join("·")}(<부분> init은 빼고)` : `${configPath}가 없어요. 처음이면 \`${NEURON_CLI} init\`으로 선언을 쓰고 바로 세워요.`);
  process.exit(1);
}
// session init: 이미 neuron을 쓰는 저장소에 세션 잇기를 켠다. 원천 키로 .dna(intent.home) 아래 프로젝트 메모리를 만들고 선언에 더한 뒤 이어서 apply한다
if (words[0] === "session" && words[1] === "init") {
  const before: NeuronConfig = declarationOf((await import(`${pathToFileURL(configPath).href}?session-init`)).default);
  keyOrStop(deviceKeyInto(process.env, readDevice, before.project.name, before.intent?.source));
  if (before.session) { console.log("세션 잇기가 이미 켜져 있어요(선언의 session)"); process.exit(0); }
  const home = before.intent?.home;
  if (!home) { console.error("intent.home(원천의 .dna 자리)이 없어요: 메모리를 둘 곳을 몰라요. 선언에 intent.home을 먼저 둬요"); process.exit(1); }
  const source = sourceStoreFor(before.intent!.source, home, process.env);
  if (!source) { console.error(noKeySay(before.intent!.source, before.project.name)); process.exit(1); }
  const text = readFileSync(configPath, "utf8");
  if (withSession(text, "x") === null) { console.error(`${configName}의 끝(defineConfig의 닫는 줄 "});")을 찾지 못했어요: session을 손으로 더해요`); process.exit(1); }
  const memory = await enablePart(source, "memory", before.project.name);
  if (!memory.ok) { console.error(`프로젝트 메모리를 만들지 못했어요: ${memory.error}`); process.exit(1); }
  writeFileSync(configPath, withSession(text, memory.ref)!);
  console.log(`프로젝트 메모리를 만들고(${memory.ref}) ${configName}에 세션 잇기를 더했어요. 이어서 세울게요.`);
  words.splice(0, 2, "apply");
}
// feedback init: 이미 neuron을 쓰는 저장소에 제보함을 켠다. 원천 키로 .dna(intent.home) 아래 제보 데이터베이스를 만들고 칸을 두고 선언에 더한 뒤 이어서 apply한다
if (words[0] === "feedback" && words[1] === "init" && words.length === 2) {
  if (!inboxTakesReports()) { console.error(noNewReports()); process.exit(1); }
  const before: NeuronConfig = declarationOf((await import(`${pathToFileURL(configPath).href}?feedback-init`)).default);
  keyOrStop(deviceKeyInto(process.env, readDevice, before.project.name, before.intent?.source));
  if (before.feedback) { console.log("제보함이 이미 있어요(선언의 feedback)"); process.exit(0); }
  const home = before.intent?.home;
  if (!home) { console.error("intent.home(원천의 .dna 자리)이 없어요: 제보함을 둘 곳을 몰라요. 선언에 intent.home을 먼저 둬요"); process.exit(1); }
  const source = sourceStoreFor(before.intent!.source, home, process.env);
  if (!source) { console.error(noKeySay(before.intent!.source, before.project.name)); process.exit(1); }
  const text = readFileSync(configPath, "utf8");
  if (withFeedback(text, "x") === null) { console.error(`${configName}의 끝(defineConfig의 닫는 줄 "});")을 찾지 못했어요: feedback을 손으로 더해요`); process.exit(1); }
  const box = await enablePart(source, "feedback", before.project.name);
  if (!box.ok) { console.error(`제보함을 만들지 못했어요: ${box.error}`); process.exit(1); }
  writeFileSync(configPath, withFeedback(text, box.ref)!);
  console.log(`제보함을 만들고(${box.ref}) ${configName}에 더했어요. 이어서 세울게요.`);
  words.splice(0, 2, "apply");
}
// products init: 제품 표(주인 지도)를 켠다. 원천 키로 .dna(intent.home) 아래 표 데이터베이스를 만들고 칸을 두고 선언에 더한 뒤 이어서 apply한다(표를 꾸러미 사본으로 싣는 곳은 neuron 저장소 하나)
if (words[0] === "products" && words[1] === "init" && words.length === 2) {
  const before: NeuronConfig = declarationOf((await import(`${pathToFileURL(configPath).href}?products-init`)).default);
  keyOrStop(deviceKeyInto(process.env, readDevice, before.project.name, before.intent?.source));
  if (before.products) { console.log("제품 표가 이미 있어요(선언의 products)"); process.exit(0); }
  const home = before.intent?.home;
  if (!home) { console.error("intent.home(원천의 .dna 자리)이 없어요: 제품 표를 둘 곳을 몰라요. 선언에 intent.home을 먼저 둬요"); process.exit(1); }
  const source = sourceStoreFor(before.intent!.source, home, process.env);
  if (!source) { console.error(noKeySay(before.intent!.source, before.project.name)); process.exit(1); }
  const text = readFileSync(configPath, "utf8");
  if (withProducts(text, "x") === null) { console.error(`${configName}의 끝(defineConfig의 닫는 줄 "});")을 찾지 못했어요: products를 손으로 더해요`); process.exit(1); }
  const made = await enablePart(source, "products", before.project.name);
  if (!made.ok) { console.error(`제품 표를 만들지 못했어요: ${made.error}`); process.exit(1); }
  writeFileSync(configPath, withProducts(text, made.ref)!);
  console.log(`제품 표를 만들고(${made.ref}) ${configName}에 더했어요. 이어서 세울게요.`);
  words.splice(0, 2, "apply");
}
// spec init·context init: 이미 neuron을 쓰는 저장소에 의도 부분 하나를 켠다. 원천 포트로 .dna(intent.home) 아래 그 부분 데이터베이스를 만들고 intent.docs에 그 layer로 건 뒤 이어서 apply한다
if ((words[0] === "spec" || words[0] === "context") && words[1] === "init" && words.length === 2) {
  const part = words[0] as DocPart;
  const label = part === "spec" ? "스펙" : "맥락";
  const before: NeuronConfig = declarationOf((await import(`${pathToFileURL(configPath).href}?part-init`)).default);
  keyOrStop(deviceKeyInto(process.env, readDevice, before.project.name, before.intent?.source));
  if (before.intent?.docs.some((d) => d.layer === part)) { console.log(`${label}이 이미 있어요(선언의 intent.docs에 layer "${part}")`); process.exit(0); }
  const home = before.intent?.home;
  if (!home) { console.error(`intent.home(원천의 .dna 자리)이 없어요: ${label}을 둘 곳을 몰라요. 선언에 intent.home을 먼저 둬요`); process.exit(1); }
  const source = sourceStoreFor(before.intent!.source, home, process.env);
  if (!source) { console.error(noKeySay(before.intent!.source, before.project.name)); process.exit(1); }
  const text = readFileSync(configPath, "utf8");
  if (withDocPart(text, part, "x") === null) { console.error(`${configName}에서 intent.docs 목록("docs: [")을 찾지 못했어요: ${label}을 손으로 더해요`); process.exit(1); }
  const made = await enablePart(source, part, before.project.name);
  if (!made.ok) { console.error(`${label}을 만들지 못했어요: ${made.error}`); process.exit(1); }
  writeFileSync(configPath, withDocPart(text, part, made.ref)!);
  console.log(`${label}을 만들고(${made.ref}) ${configName}의 intent.docs에 더했어요. 이어서 세울게요.`);
  words.splice(0, 2, "apply");
}
const rawDeclared: NeuronConfig | undefined = declaredData !== undefined ? (declaredData ?? undefined) : bare ? undefined : (await import(pathToFileURL(configPath).href)).default;
// 선언 파일을 읽었으면 쓸 만한지 먼저 본다(둘이 있거나 비었으면 뒤에서 엉뚱하게 죽기 전에 멈춘다, 한 소비 저장소 PR #60 2026-11-16)
if (declaredData === undefined && !bare) {
  const bad = declarationProblemsOf(opt("config") ? [] : CONFIG_FILES.filter((f) => existsSync(join(root, f))), rawDeclared, configName);
  if (bad.length) stopEarly(bad);
}
// declared --json: 선언 파일을 풀어 JSON 한 줄로 낸다(가둔 채 돌린다: 열쇠가 필요 없다). 옮길 수 없는 값이 있으면 버리지 않고 멈춘다
if (words[0] === "declared") {
  const j = declaredJsonOf(rawDeclared);
  if (!j.ok) stopEarly([`선언을 JSON으로 옮길 수 없어요(${configName}):`, ...j.problems]);
  console.log(j.ok ? j.text : "");
  process.exit(0);
}
// 원천 선언을 그 종류의 설정으로 푼다(경계에서 한 번, source-config): 모르는 종류·틀린 칸은 짐작하지 않고 여기서 멈춘다
const fileDeclared: NeuronConfig | undefined = (() => { try { return rawDeclared && declarationOf(rawDeclared); } catch (e) { return stopEarly([`${configName}: ${(e as Error).message}`]); } })();
if (fileDeclared?.intent?.home) stableDocs.add(fileDeclared.intent.home);
/** 선언 파일이 없는 저장소의 검사 바닥(뿌리의 floor.json, 없으면 없음). 읽는 길은 자리 안으로 묶인 포트다 */
const repoFloor = ((): ReturnType<typeof floorOfText> | undefined => {
  if (fileDeclared) return undefined;
  try { const t = ports.files.read(FLOOR_FILE); return t === null ? undefined : floorOfText(t); } catch (e) { return { problems: [(e as Error).message] }; }
})();
// floor [--all] [--again] [--ci [--changed]] [--only|--except <검사 id,…>] [--report <파일>] [--plan]: 검사 바닥 한 문(--plan은 돌리지 않고 고를 검사를 JSON으로). 선언 파일이 바뀌면 모든 검사를 고른다(검사의 뜻이 바뀌었을 수 있다). 선언의 floor 칸만 읽고 원천·키·전화망을 보지 않는다(CI·턴 끝·사람이 같은 문을 부른다). 막거나 선언이 틀리면 1로 끝난다(src/floor)
if (words[0] === "floor") {
  try {
    // 낱말의 뜻·돌리고 결과를 쓰는 일은 제 문(neuron-floor)과 하나(floor/door)
    // --only·--except는 여러 번 줄 수 있다(값이 빠진 낱말은 빈 글로 받아 checkFloorArgs가 까닭을 낸다)
    const many = (k: "only" | "except") => (argv.includes(`--${k}`) ? { [k]: argv.flatMap((w, i) => (w === `--${k}` ? [argv[i + 1] ?? ""] : [])) } : {});
    const a = { ci: has("ci"), all: has("all"), changed: has("changed"), again: has("again"), plan: has("plan"), ...(argv.includes("--report") ? { report: opt("report") ?? "" } : {}), ...many("only"), ...many("except") };
    const bad = checkFloorArgs(a);
    if (bad) { console.error(bad); process.exit(1); }
    const ports = floorPortsAt(root, process.env);
    const always = existsSync(configPath) ? [relative(realpathSync(ports.root), realpathSync(configPath))] : repoFloor ? [FLOOR_FILE] : [];
    if (repoFloor && !repoFloor.decl) { console.error(repoFloor.problems.join("\n")); process.exit(1); }
    process.exit(await floorAt(fileDeclared ? fileDeclared.floor : repoFloor?.decl, ports, a, { always, cwd: process.cwd(), io: { out: (t) => writeSync(1, `${t}\n`), err: (l) => console.error(l) } }));
  } catch (e) {
    console.error(`검사 바닥을 돌리지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
type Env = Readonly<Record<string, string | undefined>>;
const stopGiven = (lines: readonly string[]): never => { for (const l of lines) console.error(l); process.exit(1); };
/**
 * 세션 설정이 준 프로젝트(목록 행)를 읽을 키: 설정이 말한 키 자리(keys.source), 말하지 않았으면 저장소 키 환경 변수, 비었으면 원천을 읽는 다른 길과 같은 sourceKeyOf
 * (클라우드 세션은 키 없이 보내고 환경의 네트워크 시크릿이 붙인다, 저장소 없는 클라우드 자리). 그 키를 둔 환경을 돌려준다.
 * 키 자리가 비었거나 못 쓰는 값이면 짐작하지 않고 멈춘다(rule:neuron.key-no-fallback): 어느 프로젝트를 세울지 모르니. 키 없이 도는 원천(keyEnv 없음)은 키를 고르지 않는다
 */
function givenKeyEnv(id: string): Env {
  const source = fileDeclared?.intent?.source ?? HOME_SOURCE;
  const k = configKeyOf(rawSession, SESSION_CONFIG_ENV, process.env);
  if (k.kind === "bad") stopGiven([k.reason]);
  if (!source.keyEnv) return process.env;
  const keyEnv = source.keyEnv;
  const v = k.kind === "key" ? undefined : keyValueOf(process.env[keyEnv], keyEnv);
  if (v?.kind === "bad") stopGiven([v.reason]);
  const key = k.kind === "key" ? k.key : v?.kind === "key" ? v.key : sourceKeyOf(source, process.env);
  // 정본이 neuron이면(확인표를 받은 자리) 프로젝트 목록도 neuron 길로 읽으니 원천 키를 요구하지 않는다(키 걷기 4: 자리가 DNA_SOURCE_KEY를 걷자 0.632.0 준비가 모두 멈췄다, 대화 74705c063d9f7ee5c51c)
  if (key === undefined && primaryOn) return process.env;
  // 정본이 neuron인데 이 문엔 그 길이 없으면 원천 키로 선언의 원천 목록을 읽지 않는다(useSourceBlocked)
  const blocked = sourceBlocked();
  if (blocked) stopGiven([`세션 설정이 프로젝트 ${id}를 줬는데 프로젝트 목록을 읽지 못해요: ${blocked}`]);
  if (key === undefined) stopGiven([`세션 설정이 프로젝트 ${id}를 줬는데 원천 키(keys.source)가 없어 프로젝트 목록을 읽지 못해요. ${NO_FALLBACK}`]);
  return key ? { ...process.env, [keyEnv]: key } : process.env;
}
/** 세션 설정이 준 프로젝트(목록 행): givenKeyEnv가 정한 키로 읽는다. 키는 읽을 권한일 뿐이고 어느 프로젝트인지는 id가 말한다. 못 읽으면 짐작하지 않고 멈춘다 */
async function givenProject(id: string, env: Env): Promise<ProjectRecord> {
  const source = fileDeclared?.intent?.source ?? HOME_SOURCE;
  const r = await projectStoreFor(source, env)!.get(id);
  if (!r.ok && source.keyEnv && !env[source.keyEnv]) stopGiven([`세션 설정의 프로젝트를 읽지 못했어요: ${r.error}${proxiedHint(source, env)}`]);
  if (!r.ok) stopGiven([`세션 설정의 프로젝트를 읽지 못했어요: ${r.error}`]);
  return (r as { project: ProjectRecord }).project;
}
/**
 * 세울 때 원천 문서에 기대지 않는 받기(키 자신·바깥 글)는 아래 원천 읽기(세션 설정의 프로젝트 행·프로젝트 DB·선반)와 함께 돌린다: 그 뒤에 따로 줄을 서면 띄우기마다 한 차례가 더 붙는다.
 * 경계: 이 실행이 원천 키를 정한 뒤, 그 키를 둔 환경(env)으로만 띄운다. 정하기 전의 실행 환경에는 세션이 고르지 않은 키(저장소 키·네트워크 시크릿)가 있을 수 있어,
 * 그 키로 키 자신을 묻고 그 답을 그 키의 사본에 두게 된다(2026-11-26 판정, 전화 대화 6830421d728ad01276b7). 정한 키가 비었거나 못 쓰는 값이면 정하는 쪽이 띄우기 전에 멈춘다(rule:neuron.key-no-fallback)
 * @intent rule:neuron.key-no-fallback@1
 */
const warm = (c: NeuronConfig | undefined, env: Env) => { if (c && words[0] === "prepare") warmPrepare(c, env === process.env ? ports : portsFor(root, env, (r) => tallyRead(reads, r))); };
const givenEnv = givenId && !capturedExecution ? givenKeyEnv(givenId) : undefined;
if (givenEnv) warm(fileDeclared, givenEnv);
const given = givenId && !capturedExecution ? await givenProject(givenId, givenEnv!) : undefined;
if (given) stableDocs.add(given.home);
// 틀린 floor.json은 세우기를 막지 않고 그 몫만 뺀다(돌리면 floor 문이 막는다)
if (repoFloor?.problems.length) console.error(`${FLOOR_FILE}이 틀려 검사 바닥 없이 세워요: ${repoFloor.problems.join("; ")}`);
const bareFloor = repoFloor?.problems.length ? undefined : repoFloor?.decl;
const owned = fileDeclared ? (given ? ownedBy(fileDeclared, given) : { config: fileDeclared, problems: [] }) : { config: bareDeclaration(given!, HOME_SOURCE, undefined, bareFloor, await trackedCodeRoots(updatePortsFor(root).shell)), problems: [] };
for (const p of owned.problems) console.error(`프로젝트 목록: ${p}`);
let declared: NeuronConfig = owned.config;
// 세션 설정: 프로젝트 id를 줬으면 그 id를 가리키는 자리로 고르고, 키만 줬으면 받지 않는다(훅과 같은 판단). 이 자리와 이 기기의 다른 자리 이름을 본다
const sourceOrigin = sourceOriginOf(declared.intent?.source ?? HOME_SOURCE, process.env);
const sessionRead = sessionConfigNowFor(process.env, executionSession.kind === "ok" && executionSession.config.hookExecution?.version === 2 ? capturedExecution?.places ?? executionPlaces(executionSession.config, { root, ...spacedPlaceOf(declared) }) : [spacedPlaceOf(declared), ...devicePlacesOf(readDevice)]);
// 이 기기의 원천 키 파일(사람 기기에서 연 세션): 환경 변수가 없을 때만 읽어 이 실행의 환경에 둔다(아래 원천 길은 모두 환경 변수를 본다)
keyOrStop(deviceKeyInto(process.env, readDevice, declared.project.name, declared.intent?.source, sessionRead));
// 키를 정했다(위 deviceKeyInto가 실행 환경에 두었다): 원천 문서로 정한 선언으로 띄운다. 파일 선언이 없던 자리(목록 행만)도 미리 받고, 이미 띄운 것은 같은 길이 나눈다(바깥 글은 주소마다 한 번, 키는 기기 사본의 잠금)
warm(declared, process.env);
// 프로젝트 id: 선언에 없으면 목록에서 이 .dna를 가리키는 행으로 잇는다(기기 자리 목록·훅이 id로 고른다). 못 읽으면 선언 그대로 두고 알린다
if (!capturedExecution && !declared.project.id && declared.intent?.home) {
  const r = await withProjectId(projectStoreFor(declared.intent.source, process.env), declared);
  for (const p of r.problems) console.error(`프로젝트 목록: ${p}`);
  declared = r.config;
}
// 처음 세울 때 프로젝트 id를 알린다: 세션 생성기(자리)가 세션 설정 projectId로 줄 값이고, 키 없는 원천(파일·SQL)은 keys.source가 없어 이 값으로만 프로젝트를 고른다(대화 90304c0d7ae949375c5f 차례 1의 2)
if (initing && declared.project.id) console.log(`프로젝트 id: ${declared.project.id}(세션 생성기가 세션 설정 ${SESSION_CONFIG_ENV}의 projectId로 줘요)`);
// 프로젝트는 원천의 프로젝트 DB(.dna, 프로젝트 id)가 정본이다: 그 부분이 선언의 같은 칸을 이긴다(설계 문서 119070d6). apply가 옛 .dna를 옮기기 전에는 선언 그대로다
// 세션 설정이 이 프로젝트에서 뺀 부분(waive): 세션 설정이 고른 프로젝트가 이 프로젝트일 때만 얹는다(다른 프로젝트를 세우는 실행에 새지 않게)
const sessionWaive = sessionRead.kind === "ok" && sessionRead.config.projectId && sessionRead.config.projectId === declared.project.id ? sessionRead.config.waive ?? [] : [];
const fromSource = !capturedExecution && declared.intent?.home
  ? await withSourceProject(sourceStoreFor(declared.intent.source, declared.intent.home, process.env), declared, sessionWaive)
  : { config: declared, problems: [], missing: [] };
for (const p of fromSource.problems) console.error(`프로젝트 DB: ${p}`);
// 세션의 적용 조건(세션 설정 when)을 선언의 when에 얹는다: 같은 저장소의 세션마다 실리는 의도가 다를 수 있다. 걸린 조건은 지시 글의 "싣지 않은 것" 줄에도 적힌다
const sessionWhen = sessionRead.kind === "ok" ? sessionRead.config.when : undefined;
const whenConfig: NeuronConfig = withSessionWhen(fromSource.config, sessionWhen);
// 받는 선반(목록 칸 "받는 선반"): 이 세션의 번호(자리 env)로 줄을 고르고 선반의 부분을 얹는다. 받는 줄이 없으면 그대로다. 세션의 프로젝트가 선반이면 세우지 않는다
const shelved = !capturedExecution && whenConfig.intent && whenConfig.project.id
  ? await withShelves(projectStoreFor(whenConfig.intent.source, process.env), (home) => sourceStoreFor(whenConfig.intent!.source, home, process.env), whenConfig, process.env[assembly().phone.env.number])
  : { config: whenConfig, problems: [] as string[] };
if (shelved.fatal) stopEarly([shelved.fatal]);
for (const p of shelved.problems) console.error(`받는 선반: ${p}`);
const config: NeuronConfig = shelved.config;
if (sessionWhen?.length && words[0] === "prepare") console.error(`적용 조건: ${config.intent?.when?.join("·")}(선언 ${fromSource.config.intent?.when?.join("·") || "없음"} + 세션 ${sessionWhen.join("·")})${fromSource.config.intent?.when?.length ? "" : ". 선언에 적용 조건이 없어 세션 조건만으로 걸러요: 조건이 붙은 원칙은 그 조건이 세션에 없으면 id만 실려요"}`);

/** 남의 프로젝트 규칙 읽기의 포트(이 자리의 원천 키로). 프로젝트 id·키가 없으면 멈춘다 */
function rulesFor() {
  if (!config.project.id) fail(["이 자리의 프로젝트 id를 몰라요: 프로젝트 목록 행에 잇거나 세션 설정의 projectId로 열어요"]);
  const source = config.intent?.source ?? HOME_SOURCE;
  const p = rulesPortsFor(source, process.env, NEURON_SHARED_DOCS);
  if (!p) fail([noKeySay(source, config.project.name)]);
  return p!;
}
/** 칸과 키의 어긋남 글(check·rules가 같은 글). 빠진 것은 막지 않는다: 키는 대상마다 따로라 저장소를 아직 못 받은 대상이 빠진 채 쓰는 것이 맞는 상태다(domain readerKeyDocs) */
function readerSay(missing: readonly string[], extra: readonly string[]): string[] {
  return [
    ...(missing.length ? [`읽는 키가 아직 못 읽는 것: ${missing.join(", ")}. 그 저장소의 --read 줄을 더해 키를 다시 받으면 읽혀요`] : []),
    ...(extra.length ? [`읽는 키가 칸보다 넓어요: ${extra.join(", ")}. 키를 칸대로 다시 받거나 그 문서를 키에서 빼요`] : []),
  ];
}
/** check의 한 단계: 프로젝트 id와 키가 있을 때만 본다. 목록이나 키를 못 읽으면 알리기만 한다(원천 검사가 따로 막는다) */
async function readerLines(): Promise<string[]> {
  const source = config.intent?.source ?? HOME_SOURCE;
  const p = config.project.id ? rulesPortsFor(source, process.env, NEURON_SHARED_DOCS) : null;
  if (!p) return [];
  const s = await readerState(p, config.project.id!);
  // 못 읽으면: 칸에 읽는 프로젝트가 있는 자리만 알린다(그 자리는 rules가 돌지 않는다). 칸이 빈 자리(대부분)는 넓은 쪽을 못 잰 것이라 조용히 둔다
  if (!s.ok) return given?.reads?.length ? [`읽는 프로젝트를 보지 못했어요: ${s.error}`] : [];
  return readerSay(s.missing, s.extra);
}
const needs = (ns: readonly Need[]) => (ns.length ? `\n할 것:\n${ns.map((n) => `- [${n.who === "human" ? "사람" : "에이전트"}]${n.blocks ? " ⛔" : ""} ${n.say} (${n.by})`).join("\n")}` : "");
const fail = (lines: readonly string[]) => { for (const l of lines) console.error(l); process.exit(1); };
/** 원천을 읽지 못하면(키 없음·막힘) 그 명령은 아무것도 하지 않고 실패한다: 결과를 비운 채 이어 가지 않는다(2026-11-09, unreadable) */
const unreadOrStop = (unread: readonly string[] | undefined) => { if (unread?.length) fail([`원천을 읽지 못해 멈췄어요: ${unread.join("; ")}`, unreadFixSay(config.intent?.source)]); };

/**
 * 재기: 선언과 키가 있으면 보낼 곳·쌓을 곳과 도장. 도장에 넘겨받은 추적(TRACE_ENV)과 에이전트 id(AGENT_ID_ENV, 없으면 세션 설정의 agentId)를 더한다
 */
const metrics = (() => {
  const m = metricsFor(config, root, process.env, ownVersion());
  if (!m) return null;
  const r = relayOf(process.env[TRACE_ENV], process.env[AGENT_ID_ENV] ?? (sessionRead.kind === "ok" ? sessionRead.config.agentId : undefined), SHAPE);
  return { ...m, stamp: { ...m.stamp, ...(r.agentId ? { agentId: r.agentId } : {}), ...(r.trace && r.parent ? { relay: { trace: r.trace, parent: r.parent } } : {}) } };
})();
/**
 * 이 실행의 추적: 명령 하나가 뿌리 span이고, 끝날 때(exit) 원천 읽은 양과 명령 결과를 쌓는다(네트워크를 기다리지 않는다, 다음 보내기가 함께 보낸다).
 * 아래 프로세스(derive·npm 등)는 이 실행을 위로 잇게 TRACE_ENV를 받는다
 */
const runTrace = metrics ? runTraceOf(metrics.queue, metrics.stamp, () => performance.now()) : offRunTrace;
/**
 * 쌓인 것이 차올랐거나(250KB 이상) 가장 오래된 것이 10분 넘게 묵었으면 쌓기만 하던 명령도 먼저 보낸다: 같은 임시 폴더에서 보내는 훅이 없는 프로세스(TMPDIR이 빈 자리 데몬)는 아무도 보내지 않아 쌓인 것이 버려진다
 * (2026-11-10~13 /private/tmp 27,822줄, 대화 79baa2b8be9618cd6a89 차례 10). 크기로만 보면 보낼 수 있는데도 차오름 신호가 울린다(대화 157c71e6fc4b8bacd186 차례 1). 오래 막히면 5초만 기다리고 명령을 잇는다
 */
if (metrics?.due()) await Promise.race([metrics.sink.send([]).catch(() => undefined), new Promise((ok) => setTimeout(ok, 5000).unref())]);
if (runTrace.link) process.env[TRACE_ENV] = runTrace.link;
process.on("exit", (code) => {
  for (const d of sourceReadOf(reads)) runTrace.event(d);
  runTrace.close(commandOf(initing ? "init" : asked, code, initing ? undefined : words[1]));
});
/** 재기: 켜져 있으면 보내고 한 줄 알린다. 실패해도 명령의 결과는 바꾸지 않는다 */
const revs = () => revsOf(config.intent, ports.files);
async function measure(drafts: readonly EventDraft[]): Promise<string[]> {
  const m = metrics;
  if (!m || !drafts.length) return [];
  const r = await record(m.sink, m.stamp, drafts);
  return [...r.problems.map((p) => `재기: ${p}`), recordLine(r)].filter(Boolean);
}
/** 사람 말 판정 하나(contracts/said): 정하고 재기 이벤트를 보낸다. 못 정하면 까닭을 알리고 false */
const saidPorts = () => ({ phone: saidPhoneFor(process.env), store: { ...saidStoreAt(join(stateHomeOf(process.env, homedir(), existsSync), SAID_DIR), SAID_SINCE_FILE), ...(capturedExecution?.version === 2 ? { since: () => null } : {}) }, now: () => Date.now() });
async function settleSaidNow(req: SettleRequest): Promise<boolean> {
  const r = await settleSaid(saidPorts(), { ...req, via: saidViaOpt });
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  if (r.settled) for (const l of await measure([saidSettledOf(r.settled)])) console.log(l);
  return r.ok;
}
/** --said <대화>#<차례>: 원천을 바꾸기 전에 모양부터 본다(틀린 모양이면 아무것도 바꾸지 않고 멈춘다) */
const saidOpt = (() => { const v = opt("said"); if (v !== undefined && !saidRefOf(v)) { console.error(`--said는 <대화 id 20자리>#<차례>예요(받은 것 ${v})`); process.exit(1); } return v; })();
/** 전달 글의 서버 인용을 명시적으로 읽는다. 접근 실패 뒤 다른 권한으로 돌아가지 않는다. */
const saidViaOpt = (() => {
  const v = opt("said-via");
  if (argv.includes("--said-via") && (!saidRefOf(v) || (!saidOpt && !(words[0] === "said" && words[1] && saidRefOf(words[1]))))) {
    console.error("--said-via <전달 대화>#<차례>는 --said 또는 said <원문 대화>#<차례>와 함께 써요");
    process.exit(1);
  }
  return v;
})();
const saidViaFlag = saidViaOpt ? ` --said-via ${saidViaOpt}` : "";
/** --said의 사람 글 원문: 원천을 바꾸기 전에 읽어 주인이 쓴 글인지 보고(아니면 아무것도 바꾸지 않고 멈춘다), 바뀐 기록·제안 본문에 베낀다 */
async function heardNow(): Promise<Heard | undefined> {
  if (!saidOpt) return undefined;
  const h = await heardOf(saidPhoneFor(process.env), saidOpt, saidViaOpt);
  if (!h.ok) fail([...h.lines, "아무것도 바꾸지 않았어요"]);
  return (h as Extract<typeof h, { ok: true }>).heard;
}
/**
 * 작업 단위 기록(기기의 임시 폴더, 세션마다 파일 하나): 훅(규칙 글이 실린 때)과 \`neuron leak\`이 한 줄씩 더하고 \`dna review\`가 읽는다.
 * 세션은 --session, 아니면 이 세션의 id, 그것도 없으면 가장 최근에 쓴 기록
 */
function workFile(): string {
  const dir = join(tmpdir(), WORK_DIR);
  mkdirSync(dir, { recursive: true });
  const session = opt("session") ?? sessionIdOf(process.env, harnessTable());
  return join(dir, workFileFor(session, session ? [] : readdirSync(dir).map((name) => ({ name, at: statSync(join(dir, name)).mtimeMs }))));
}
const addWork = (line: WorkLine) => appendFileSync(workFile(), `${JSON.stringify(line)}\n`);
/** 샌 것 적기(명령과 MCP가 같이 쓴다): 작업 단위 기록에 늘 남기고, 재기가 켜져 있으면 보낸다 */
async function leak(x: LeakAsk): Promise<{ ok: boolean; text: string }> {
  const { rule } = x;
  const r0 = leakOf({ ...x, rev: revs().get(rule) }, new Date().toISOString(), SHAPE);
  if ("error" in r0) return { ok: false, text: r0.error };
  const draft = { ...r0.draft, source: "agent" } as EventDraft;
  const bad = eventProblems(draft);
  if (bad.length) return { ok: false, text: bad.map((p) => `${rule}: ${p}`).join("\n") };
  addWork(r0.line);
  const m = metrics;
  if (!m) return { ok: true, text: `적었어요(작업 단위 기록). 일을 끝낼 때 \`${REVIEW_COMMAND}\`가 돌아봐요` };
  const r = await record(m.sink, m.stamp, [draft]);
  return { ok: true, text: ["적었어요(작업 단위 기록)", ...r.problems.map((p) => `재기: ${p}`), recordLine(r)].filter(Boolean).join("\n") };
}
/** 묻기(명령과 MCP가 같이 쓴다) */
async function askNow(question: string, days: number, rule?: string): Promise<{ ok: boolean; text: string }> {
  const q = metricsQueryFor(process.env);
  if (typeof q === "string") return { ok: false, text: q };
  const r = await ask(q, question, { days, ...(rule ? { rule } : {}) });
  return r.ok ? { ok: true, text: renderAnswer(r.question, { days, rule }, r.answer) } : { ok: false, text: r.error };
}
const blocked = (lines: readonly { level: string; rule?: string }[], source: EventSource) => { const rv = revs(); return blockedOf(lines, source, (rule) => rv.get(rule)); };

/** 새 제보를 열린 일 도구가 받는 조직: 옛 함에 넣지 않고 내는 법을 알린다 */
function noNewReports(): string { return `${PRODUCT}은 새 제보를 받지 않아요(아무것도 내지 않았어요). ${assembly().openWork.feedback}`; }
/** 제보함이 없을 때(옛 제보를 보고 닫는 명령): 저장소 자리는 선언에 켜고, 선언 없는 자리는 원천의 프로젝트(.dna)에 제보 부분을 더한다 */
const NO_INBOX = config.bare ? "이 프로젝트(.dna)에 제보함 부분이 없어요: 원천의 .dna에 제보 데이터베이스를 더해요" : "선언에 feedback.inbox가 없어요: `" + NEURON_CLI + " feedback init`으로 제보함을 켜요";
/** neuron이 내는 행의 짝을 찾으려고 제보함을 읽는다(알릴 것이 있을 때만). 못 읽으면 알리고 짝 없이 낸다 */
async function inboxRows(inbox: string, n: number): Promise<InboxRow[]> {
  const src = n && config.intent ? sourceDocsFor(config.intent.source, process.env) : null;
  if (!src) return [];
  const r = await src.read(inbox);
  if (!r.ok) console.log(`제보함을 읽지 못해 같은 행이 있는지 보지 못했어요: ${r.error}`);
  return r.ok ? [...(r.rows ?? [])] : [];
}
/** 닫을 행과, 같은 제목·보낸 곳으로 열려 있는 짝(전에 두 번 낸 행) */
const withTwins = (rows: readonly InboxRow[], id: string, from: string): string[] => {
  const title = rows.find((r) => r.id === id)?.title;
  return [...new Set([id, ...(title ? sameOpenReports(rows, title, from) : [])])];
};

/**
 * 다시 볼 것을 제보함에 알린다(빚과 같은 흐름): 새 것은 행 하나(종류 기타), 닫힌 것은 그 행을 고침으로. 제보함이 없으면 파일에만 남는다
 */
async function reportRechecks(d: { added: readonly (Recheck & { key: string })[]; closed: readonly (Recheck & { key: string })[] }) {
  const inbox = config.feedback?.inbox;
  if (!inboxTakesReports() && d.added.length) { console.log(`다시 볼 것 ${d.added.length}개를 ${RECHECK_FILE}에 적었어요`); d = { ...d, added: [] }; }
  if (!inbox || !config.intent) { if (d.added.length) console.log(`다시 볼 것 ${d.added.length}개를 ${RECHECK_FILE}에 적었어요`); return; }
  const port = feedbackInboxFor(config.intent.source, process.env);
  const from = repoOf(root, process.env) ?? config.project.name;
  const rows = await inboxRows(inbox, d.added.length + d.closed.length);
  const ids: Record<string, string> = {};
  for (const a of d.added) {
    const title = `다시 볼 것: ${a.from} ← ${a.to} 판 ${a.rev}`;
    const same = sameOpenReports(rows, title, from)[0];
    if (same) { ids[a.key] = same; continue; }
    const sent = await sendFeedback(port, inbox, { title, kind: "other", from, by: "dna", body: `${recheckSay(a)}\n\n가리키는 의도를 원천에서 다시 읽고, 고칠 것이 있으면 고쳐 판을 올려요(그러면 apply가 닫아요). 고칠 것이 없으면 \`${NEURON_CLI} recheck ${a.from} ${a.to}\`로 닫아요.` });
    if (sent.ok) ids[a.key] = sent.id; else console.log(`다시 볼 것을 제보함에 알리지 못했어요(${a.key}): ${sent.problems.join(", ")}`);
  }
  if (Object.keys(ids).length) {
    const open = readRechecks(ports.files.read(RECHECK_FILE));
    for (const [k, id] of Object.entries(ids)) if (open[k]) open[k] = { ...open[k]!, report: id };
    ports.files.write(RECHECK_FILE, renderRechecks(open));
    console.log(`다시 볼 것 ${Object.keys(ids).length}개를 제보함에 올렸어요`);
  }
  for (const c of d.closed) if (c.report) for (const id of withTwins(rows, c.report, from)) { const r = await setFeedbackState(port, id, "fixed"); if (!r.ok) console.log(`닫은 다시 볼 것의 제보(${id})를 닫지 못했어요: ${r.error}`); }
}

const [cmd, sub, arg] = words;
/** 원천 목록에서 찾은 부분(프로젝트 = 이 목록). 키가 없거나 못 읽으면 없다: 원천 읽기 실패는 원천 문서를 읽는 검사가 알린다 */
async function foundParts() {
  if (!config.intent?.home) return undefined;
  const r = await sourceStoreFor(config.intent.source, config.intent.home, process.env)?.parts();
  // 세션 설정의 waive도 같은 행에 얹어 부분 검사가 뺐다고 알린다(프로젝트를 세울 때와 같은 판정)
  return r?.ok ? { parts: withDeclaredWaivers(r.parts, sessionWaive).parts, loose: r.loose } : undefined;
}
// fields: 이 저장소가 고치는 neuron 데이터베이스(원천·제보함·메모리)에 부분 스키마의 빠진 칸·선택지를 더한다. check가 빠진 곳을 알리고 apply가 이 명령을 돌린다
if (cmd === "fields" && words.length === 1) {
  if (!config.intent) fail(["선언에 intent(원천)가 없어요: 칸을 둘 데이터베이스가 없어요"]);
  const source = sourceStoreFor(config.intent!.source, config.intent!.home ?? "", process.env);
  if (!source) fail([noKeySay(config.intent!.source, config.project.name)]);
  const r = await fixFields(source!, fieldTargetsOf(config));
  console.log(r.added.length ? `빠진 칸·선택지를 더했어요: ${r.added.join(", ")}` : `칸과 선택지가 모두 명세대로예요(${r.had.length}곳)`);
  if (r.failed.length) fail(r.failed.map((x) => `${x.id}에 칸을 두지 못했어요: ${x.error}`));
  process.exit(0);
}
// prepare: 세션 자리를 열 때 커밋하지 않는 지시 글을 원천에서 세운다(세션 설정의 프로젝트가 이 자리일 때만). 자리를 세우는 쪽(설정 스크립트·hoist·시작 훅)이 부른다.
// --hook: 시작 훅으로 불렸다. 하네스가 지시 파일을 이미 읽은 뒤라 이번에 처음 세운 지시 글은 시작 글로도 싣고, 실패해도 세션을 막지 않는다
/**
 * 그리기 길(use-cases/draw-switch): 문서는 neuron에서만 읽는다(기기 사본 층을 지나고, 읽기마다 상한·까닭을 t에 남긴다).
 * neuron 길(확인표)은 세션 안의 시작 훅에만 있다(자리 지기의 답, 대화 14022255431fa9c1a42e 차례 2): 없으면 까닭(no-access)을 남기고 원천 포트로 그린다(정본 neuron인 조직은 그 포트가 막혀 멈춘다)
 */
function drawOf(): { t: DrawTrace; neuron?: Exclude<ReturnType<typeof neuronSeatDocsFor>, { error: string }> } {
  if (!config.intent) return { t: { via: "now", fellBack: 0 } };
  const t: DrawTrace = { via: "neuron", fellBack: 0 };
  const n = neuronSeatDocsFor(process.env, (d) => neuronTraced(d, t));
  // 확인표 없는 prepare(사람 손·CI)는 neuron 문서 길(자리 번호)이 없다: 조직에 neuron이 있으면 원천 길이 막혀(useSourceBlocked) 선언의 원천으로 그리지 않고 그 까닭으로 멈춘다. neuron 없는 조직만 선언의 원천으로 그린다
  return "error" in n ? { t: { via: "now", fallback: "no-access", detail: n.error, fellBack: 0 } } : { t, neuron: n };
}
/** 세션 설정의 프로젝트가 이 자리면 지시 글을 세운다(prepare와 run이 같이 쓴다). 멈춰도 까닭을 돌려준다 */
async function prepareHere(files: typeof ports.files = ports.files, trace = true, hide?: (paths: readonly string[]) => Promise<void>) {
  const { t: draw, neuron } = drawOf();
  const read = sessionRead;
  // 이 훅을 부른 하네스(하네스 계약): 늦게 세운 지시 글을 어느 파일에서 골라 어떤 모양으로 낼지 정한다
  const harness = harnessOf(process.env[HARNESS_ENV], read.kind === "ok" ? read.config.harness : undefined, harnessIds());
  // boot(저장소 위에서 뜬 세션)가 불렀으면 하네스가 이 자리 지시 파일을 읽지 않았다
  const unread = process.env[BOOT_ENV] === "1";
  // 세션 폴더가 이 자리 위면(저장소 여럿을 붙인 세션, 기기 디스패처가 넘긴다) 같은 칸은 세션 폴더에 한 번 둔다
  const sessionDir = process.env[SESSION_DIR_ENV];
  // 실제 경로로 견준다(macOS /tmp → /private/tmp처럼 한쪽만 링크를 풀면 위 폴더를 못 알아본다)
  const real = (p: string) => { try { return realpathSync(p); } catch { return resolve(p); } };
  const above = sessionDir ? aboveOf(relative(real(root), real(sessionDir))) : undefined;
  const hookSuppliers = read.kind === "ok" ? read.config.hookSuppliers : undefined;
  const supplierProblem = hookSuppliers ? (!harness || !harnessTable()[harness]?.hookSuppliers?.versions.includes(hookSuppliers.version) ? "이 하네스는 hookSuppliers의 선언한 판을 지원하지 않아요" : checkSupplierFiles(hookSuppliers)) : null;
  const execution = capturedExecution?.version === 2 ? { ...capturedExecution, version: 2 as const, stateDirectory: capturedExecution.stateDirectory!, places: capturedExecution.places! } : read.kind === "ok" && read.config.hookExecution ? executionBinding(read.config, root, process.argv[1]!, harness ? harnessTable()[harness]?.hookExecution?.versions ?? [] : [], { root, ...spacedPlaceOf(config) }) : undefined;
  if (execution && has("hook")) readExecution(read.kind === "ok" ? read.config : {}, root, harness ? harnessTable()[harness]?.hookExecution?.versions ?? [] : []);
  // 넘긴 자리는 도구 훅 항목도 neuron에서 받아 그림자 표에 싣는다(걸음 6c): 상한 안에 못 받으면 그 까닭만 표에 남기고 세션은 연다
  const tool = neuron ? await neuronWithin(neuronItemsFor(process.env, undefined, TOOL_HOOK_KINDS)) : undefined;
  const toolHookItems = tool ? (tool.items ?? { missed: tool.detail ?? "모름" }) : undefined;
  // 걸음 6d: 사람 승인이 없는 실행 훅 항목이 있으면 사람에게 한 번 허락을 부탁한다(세션 시작 훅에서만, 상한 안에, 못 해도 세션은 연다)
  if (tool?.items && has("hook")) {
    const ask = approvalAskFor(process.env), store = neuronStoreFor(process.env);
    if (!("missing" in ask) && !("error" in store)) {
      const n = await neuronWithin(() => noticeHookApprovals(tool.items!, ask, store, NEURON_CLI), NOTICE_MS);
      const say = n.detail ?? (n.items && "error" in n.items ? n.items.error : null);
      if (say) console.error(`훅 항목 처음 켜기 허락을 부탁하지 못했어요(다음 세션이 다시 해요): ${say}`);
    }
  }
  // 자리가 세운 세션(쓰기 가둠·불변 실행 묶음)은 지시 글을 가두기 밖의 준비가 세우고 install-hooks --json이 봉인한다: 시작 훅은 지시 글을 다시 쓰지 않는다(전화 대화 0c15825ed44c7c5593cc 차례 1)
  // 자리가 일터를 그대로 이어 받으라고 한 세션(keepInstructions)은 가두기 밖의 준비도 지시 글을 그대로 둔다(전화 대화 0c15825ed44c7c5593cc 차례 6)
  const sealedInstructions = read.kind === "ok" && (read.config.keepInstructions === true || (has("hook") && !!(read.config.confinement || read.config.hookExecution)));
  // 자리가 일터에 아무것도 쓰지 말라고 한 세션(keepPlace): 판정은 다 하고 일터 아래 쓰기만 뺀다(전화 대화 7005a23f83fbdd1f6637 차례 1)
  const keepPlace = read.kind === "ok" && read.config.keepPlace === true;
  const session = { hookExecution: execution, contextOnly: !!execution && has("hook"), sealedInstructions: sealedInstructions || keepPlace, confined: read.kind === "ok" && !!read.config.confinement, keepPlace, ...(hide && !keepPlace ? { hide } : {}), hookSuppliers, ...(toolHookItems ? { toolHookItems } : {}), ...(supplierProblem ? { bad: supplierProblem } : {}), unread, ...(above ? { above } : {}), ...(read.kind === "ok" ? (read.config.name ? { project: read.config.name } : {}) : read.kind === "bad" ? { bad: `세션 설정(${SESSION_CONFIG_ENV})을 읽지 못했어요: ${read.reason}` } : { project: process.env[PROJECT_ENV]?.trim() || undefined }), harness };
  let r: Awaited<ReturnType<typeof prepareProject>>;
  try {
    r = await prepareProject(config, { ...ports, files, ...(neuron ? { docs: (src: DocSourceConfig) => neuronPath(ports.docs(src), neuron) } : {}) }, session, tools());
    if (execution && r.partial) throw new Error("불변 실행 묶음은 부분 준비를 허용하지 않아요");
    if (execution && !has("hook") && !r.problems.length && !r.partial && !r.skipped && r.executionFiles && trace && read.kind === "ok") {
      const capturedDeclaration = declaredJsonOf(execution.version === 2 ? config : rawDeclared ?? null);
      if (!capturedDeclaration.ok) throw new Error(capturedDeclaration.problems.join("; "));
      writeExecution(execution, read.config, r.executionFiles, capturedDeclaration.text);
    }
  } catch (e) {
    r = { problems: [`세우다 멈췄어요: ${(e as Error).message}`], changes: [] };
  }
  // 원천이 잠깐 막혀 기기의 사본으로 세웠으면 덜 된 세우기로 센다(재기 setup.prepared stale·network)
  const stale = staleReads.length && !r.problems.length && !r.skipped;
  const served = { reads: [...servedReads.values()], checked: checkedReads.size, now: Date.now(), hook: has("hook") };
  if (trace) runTrace.event(stale ? preparedOf({ ...r, partial: [...(r.partial ?? []), ...staleReads.map((u) => u.id)] }, r.cause ?? "network", served, draw) : preparedOf(r, r.cause, served, draw));
  if (trace && r.context) runTrace.event(composedOf(r.context.bundle, r.context.chars));
  return { r, harness, unread, draw };
}
// neuron 자리가 제 코드로 돈 prepare는 자리에 쓰지 않는다: 지을 글은 자리 밖 임시 폴더에 미리 보기로 두고, 세우지 않았다고 실패한다(시작 훅이면 그 까닭이 시작 글에 실린다).
// 자리는 받은 꾸러미로 짓는 실행기(`neuron prepare`)가 세운다(2026-11-21 PR 일터에서 소스 prepare로 견준 지시 글의 입구가 commit unknown을 냈다, 대화 954825ce2c0e625807ed)
if (cmd === "prepare" && ownCode) {
  const cap = captured(ports.files);
  const { r } = await prepareHere(cap.files, false);
  const dir = mkdtempSync(join(tmpdir(), "neuron-prepare-preview-"));
  const shown: string[] = [];
  for (const [path, text] of cap.written) {
    if (text === null || isAbsolute(path) || path.split("/").includes("..")) continue;
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
    shown.push(path);
  }
  if (r.problems.length) console.log(`소스로 짓다 막혔어요: ${r.problems.join("; ")}`);
  if (shown.length) console.log(`소스로 지을 글을 ${dir}에 두었어요(쓰지 않았어요). 지금 글과 견주려면 \`diff ${dir}/<파일> <파일>\`:\n${shown.sort().map((x) => `  ${x}`).join("\n")}`);
  fail([`${PRODUCT} 자리의 코드(소스)로 돌아서 세울 때 만드는 파일(세션 입구·지시 글·훅)을 자리에 짓지 않았어요: 소스로 지은 입구는 commit을 몰라 세션 시작이 unknown을 내요. 자리는 받은 꾸러미로 짓는 \`${NEURON_CLI} prepare\`가 세워요`]);
}
if (cmd === "prepare") {
  const hook = has("hook");
  let hidden: Awaited<ReturnType<typeof excludeSessionFiles>> | undefined;
  // 선언 없는 자리가 저장소 안이면 세운 파일을 그 저장소의 exclude에 적는다(저장소에 아무것도 심지 않는다). 못 적어도 세운 자리는 그대로 쓴다. 일터에 쓰지 말라는 세션(keepPlace)은 건드리지 않는다
  const { r, harness, unread, draw } = await prepareHere(undefined, undefined, async (paths) => { hidden = await excludeSessionFiles(updatePortsFor(root).shell, outsideText, paths); });
  const placeKept = sessionRead.kind === "ok" && sessionRead.config.keepPlace === true;
  const oldCopies = r.exclude ? await removeOldCopies(updatePortsFor(root).shell, ports.files, BARE_INTENT.dir, placeKept) : [];
  const failed = r.problems.length ? `지시 글을 세우지 못했어요(\`${NEURON_CLI} prepare\`로 다시 세워요): ${r.problems.join("; ")}` : "";
  const say = [
    r.skipped ? `세우지 않았어요: ${r.skipped}${r.changes.length ? `. 남은 세션 파일을 걷었어요(${r.changes.map((c) => c.path).join(", ")})` : ""}` : "",
    failed,
    staleReads.length ? staleSay(staleReads, Date.now()) : "",
    // 사본의 나이: 이 자리를 세웠을 때만(세션 프로젝트가 아닌 자리의 군말은 싣지 않는다)
    r.skipped ? "" : servedSay([...servedReads].map(([id, at]) => ({ id, at })), Date.now()),
    // 넘긴 자리가 지금 원천으로 돌아갔거나 칸 값을 모르면(조정 답, 대화 63f5be317c5ed412f6fe 차례 90): 조용히 지금 길로 그리지 않는다
    r.skipped ? "" : drawSay(draw),
    hidden?.ok === false ? `세운 파일을 git에서 가리지 못했어요(커밋에 넣지 않게 봐요): ${hidden.error}` : "",
    oldCopies.length ? (placeKept ? `옛 자리의 의도 사본이 남아 있어요(${oldCopies.join(", ")}). ${BARE_INTENT.dir}에 같은 사본이 있으니 커밋에 넣지 말고 지워요` : `옛 자리의 의도 사본을 걷었어요(${oldCopies.join(", ")})`) : "",
    r.partial ? `원천을 잠깐 못 읽어(네트워크) 지난번 세운 지시 글로 열렸어요. 원천의 지금 판이 아닐 수 있어요: ${r.partial.join("; ")}` : "",
    // 봉인된 지시 글: 세션을 띄운 뒤 원천이 바뀌었다. 세션 안에서는 쓰지 않고 다음 준비가 받는다
    r.held?.length ? `원천이 바뀌었지만 ${sessionRead.kind === "ok" && sessionRead.config.keepPlace ? "일터 파일" : "지시 글"}(${r.held.join("·")})은 이 세션에서 다시 쓰지 않아요(자리가 세운 세션이거나 일터를 그대로 이어 받는 세션). 다음 세션에서 받아요` : "",
    // 빠진 필수 부분: 저장소 없는 자리는 check를 돌지 않아 여기가 그 자리 세션이 아는 유일한 곳이다(전화 대화 de10ef847f9621bea87d)
    !r.skipped && fromSource.missing.length ? missingSay(fromSource.missing) : "",
  ].filter(Boolean);
  if (!hook) {
    if (!r.skipped && !r.problems.length) console.log(r.changes.length ? `세웠어요:\n${renderChanges(r.changes)}` : "세울 것이 없어요(지시 글이 원천과 같아요)");
    // 멈춘 까닭은 stderr의 마지막 줄로 낸다: 부르는 쪽(자리 등)은 실패면 stderr를 보는데, 알림(적용 조건 등)만 stderr에 있으면 그것이 까닭처럼 보였다
    // (전화 대화 de7767ad0938190dc174 차례 1, 2026-11-15)
    for (const line of say) if (line !== failed) console.log(line);
    // --loads: 이 세션(적용 조건 when)에 무엇이 어떻게 실렸나. --json이면 기계가 읽는 모양
    if (has("loads") && r.context) {
      const rep = loadsReport(r.context.bundle, { chars: r.context.chars, budget: config.context?.budget ?? DEFAULT_CONTEXT_BUDGET, ...(config.intent?.when ? { when: config.intent.when } : {}) });
      console.log(has("json") ? JSON.stringify(rep.json, null, 2) : rep.text);
    }
    if (failed) console.error(failed);
    process.exit(r.problems.length ? 1 : 0);
  }
  // 시작 훅에선 세션 프로젝트가 아닌 자리의 알림은 싣지 않는다(저장소 여럿이 붙은 세션마다 늘 실리는 군말이 된다).
  // 이번에 처음 세운 지시 파일은 이 훅을 부른 하네스가 읽는 것만 싣고(어느 파일인지는 어댑터가 안다), 그 하네스의 모양으로 낸다(번역은 하네스 계약)
  const fresh = r.late ?? [];
  const text = [...say.filter((line) => !r.skipped || !line.startsWith("세우지 않았어요")), ...fresh.map((c) => `이 세션은 ${unread ? `저장소 위에서 떠서 지시 글(${c.path})을 읽지 못했어요. 지금 글을` : `지시 글(${c.path})이 세워지기 전에 열려서`} 여기 실어요:\n\n${c.text}`)].join("\n\n");
  if (text) process.stdout.write(runtimeOf(harness, harnessTable()).outputOf("session-start", { kind: "context", text }) ?? "");
  process.exit(0);
}
// install-hooks: 훅 놓기(자리 목록·기기 디스패처·하네스마다 훅 올리기)를 꾸러미 코드로 한다. prepare가 세울 입구 글과 같은 글을 일터 밖 임시 파일에 써서 돌린다:
// 가두기 밖의 준비가 세션이 고칠 수 있는 일터의 .dna/agent.mjs를 실행하지 않는다(전화 대화 6b030d757eaf28ccc22b 차례 12). 지시 글은 prepare가 먼저 세운다
// --json: 사람이 읽는 줄은 stderr로, stdout 끝에 JSON 한 줄(domain/agent-cli InstallHooksJson: 세션이 쓰면 안 되는 파일 sealed)을 낸다(전화 대화 29cde162fc2ac679f979 차례 3)
if (cmd === "install-hooks") {
  const json = has("json");
  const stop = (why: string) => { if (json) console.log(JSON.stringify({ ok: false, why })); fail([why]); };
  if (sessionRead.kind === "bad") stop(`세션 설정을 읽지 못했어요: ${sessionRead.reason}`);
  const harness = harnessOf(process.env[HARNESS_ENV], sessionRead.kind === "ok" ? sessionRead.config.harness : undefined, harnessIds());
  const hookSuppliers = sessionRead.kind === "ok" ? sessionRead.config.hookSuppliers : undefined;
  const paths = hookSuppliers ? [SUPPLIER_RUNNER, AGENT_FILE, ...(harness ? harnessTable()[harness]?.hookSuppliers?.preparedFiles ?? [] : [])] : [AGENT_FILE];
  const expected = await sessionFileTexts(config, ports, paths, harness, tools(), hookSuppliers);
  if (hookSuppliers) {
    if (!harness || !harnessTable()[harness]?.hookSuppliers?.versions.includes(hookSuppliers.version)) stop("이 하네스는 hookSuppliers의 선언한 판을 지원하지 않아요");
    const why = checkSupplierFiles(hookSuppliers); if (why) stop(why);
    // 준비 뒤 입력/원천/파일이 바뀌었으면 아직 승인한 그래프가 아니다. 다시 준비하게 한다.
    for (const path of paths) {
      const current = ports.files.read(path);
      if (expected[path] == null || current === null || !sameUnstamped(stampText(expected[path]!, null), current)) stop(`공급자 결선이 준비한 글과 달라요: ${path}. 같은 입력으로 prepare를 먼저 해요`);
    }
  }
  const text = expected[AGENT_FILE] ?? null;
  if (text === null) stop(`이 선언은 입구(${AGENT_FILE})를 세우지 않아요: 놓을 훅이 없어요`);
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "neuron-install-hooks-"));
  const file = join(dir, "agent.mjs");
  writeFileSync(file, placedAgentScript(text!, root), { mode: 0o700 });
  const r = spawnSync(process.execPath, [file, INSTALL_HOOKS_MODE, ...(json ? [INSTALL_HOOKS_JSON_FLAG] : [])], { cwd: root, stdio: "inherit", env: process.env });
  rmSync(dir, { recursive: true, force: true });
  if (r.error) stop(`훅 놓기를 띄우지 못했어요(${r.error.message})`);
  process.exit(r.status ?? 1);
}
if (cmd === "apply" && config.intent?.home) {
  // 옛 .dna를 프로젝트 DB로: 선언이 건 자리에 종류·사본 이름을 적는다(설계 문서 119070d6). 키가 없으면 건너뛴다(원천을 읽는 검사가 알린다)
  const source = sourceStoreFor(config.intent.source, config.intent.home, process.env);
  const a = source ? await adoptLoose(source, config) : undefined;
  if (a && !a.ok) console.log(`프로젝트 DB를 읽지 못해 옮기지 않았어요(다음 apply가 다시 해요): ${a.error}`);
  else if (a) {
    if (a.claimed.length) console.log(`.dna를 프로젝트 DB로 옮겼어요: ${a.claimed.join(", ")}`);
    for (const f of a.failed) console.log(`프로젝트 DB의 ${f.ref}에 종류·이름을 적지 못했어요(다음 apply가 다시 해요): ${f.error}`);
  }
}
if (cmd === "render" && words[1] === "sync") {
  // 걸음 2 자리마다: 이 자리 원천 키로 읽은 원천을 neuron에 들인다(모양은 선언에서). 다른 권한으로 돌아가지 않는다(rule:neuron.key-no-fallback). 들인 뒤 render diff로 견준다
  if (!config.intent) fail([`선언에 intent가 없어 들일 원천이 없어요`]);
  const store = neuronStoreFor(process.env, opt("key-env"));
  if ("error" in store) fail([store.error]);
  const source = sourceDocsFor(config.intent!.source, process.env);
  if (!source) fail([noKeySay(config.intent!.source, config.project.name)]);
  const r = await renderSync(config, source!, store as Exclude<typeof store, { error: string }>, (p) => ports.bundled?.read(p) ?? null, primaryOn ? source! : undefined, (h) => sourceStoreFor(config.intent!.source, h, process.env));
  if (has("json")) console.log(JSON.stringify(r));
  else if (!r.ok) fail([`못 읽은 원천이 있어 들이지 않았어요: ${r.unread.map((u) => `${u.doc}(${u.error})`).join(", ")}`, NO_FALLBACK]);
  else console.log(`원천 ${r.parts}개를 들였어요: 쓴 항목 ${r.written}, 같은 항목 ${r.same}, 관계 줄 더함 ${r.linksAdded}·뺌 ${r.linksRemoved}, 메모리 더함 ${r.memory.added}·바뀜 ${r.memory.changed}·같음 ${r.memory.same}, 훅 항목 씀 ${r.hooks.written}·같음 ${r.hooks.same}${r.parents ? `, 잃은 위 문서 되찾음 ${r.parents}` : ""}. 견주려면 \`${NEURON_CLI} render diff\``);
  if (!r.ok) process.exitCode = 1;
} else if (cmd === "render" && words[1] === "diff") {
  // 걸음 2 새 그리기 나란히: 못 읽은 문서가 있으면 견주지 않고 그 목록으로 멈춘다(빈 견줌을 같음으로 세지 않는다).
  // --server면 neuron 길을 자리에서 그리지 않고 neuron 서버 그리기(POST /v1/renders)로 받아 견준다(걸음 2 ②). 판·조직 값이 다르면 서버가 그리지 않는다(skipped)
  const server = has("server");
  const neuron = server ? neuronRenderFor(process.env, opt("key-env")) : neuronDocsFor(process.env, opt("key-env"));
  if ("error" in neuron) fail([neuron.error as string]);
  const r = server
    ? await renderDiffServer(config, ports, orgPrint(ORG, sha256Hex), neuron as (req: unknown) => Promise<unknown>, tools())
    : await renderDiff(config, ports, neuron as Exclude<ReturnType<typeof neuronDocsFor>, { error: string }>, tools(), undefined, neuronItemsFor(process.env, opt("key-env")));
  if (has("json")) console.log(JSON.stringify(r));
  else if (!r.ok && "skipped" in r) fail([`서버가 그리지 않았어요: ${r.skipped === "version" ? "꾸러미 판" : "조직 값 지문"}이 달라요(서버 ${r.mine} · 이 자리 ${r.yours})`]);
  else if (!r.ok) fail([`못 읽은 문서가 있어 견주지 않았어요. 지금 원천: ${r.unreadNow.join(", ") || "없음"} · neuron: ${r.unreadNeuron.join(", ") || "없음"}`]);
  else {
    console.log(`그린 파일 ${r.files}개 중 같음 ${r.same}, 다름 ${r.differ.length}, 지금만 ${r.onlyNow.length}, neuron만 ${r.onlyNeuron.length}${"id" in r && typeof r.id === "string" ? ` (서버 판 id ${r.id.slice(0, 12)})` : ""}`);
    console.log(`판정 ${r.judges}개 중 훅이 같음 ${r.judges - r.judgeDiffer.length}, 다름 ${r.judgeDiffer.length}`);
    for (const j of r.judgeDiffer) console.log(`- 판정 ${j.judge}: 지금만 ${j.onlyNow.join(" | ") || "없음"} · neuron만 ${j.onlyNeuron.join(" | ") || "없음"}`);
    if ("toolHooks" in r && r.toolHooks) {
      const t = r.toolHooks;
      console.log(t.items ? `도구 묶음 훅과 neuron 훅 항목(${t.items}개): 같음 ${t.same}, 묶음만 ${t.onlyPack.join(" | ") || "없음"} · 항목만 ${t.onlyItems.join(" | ") || "없음"}` : "도구 묶음 훅: neuron에 그 묶음의 훅 항목이 아직 없어요(지금 길만)");
      for (const x of t.excluded) console.log(`- 그리지 않은 항목 ${x.item}: ${x.why === "not_approved" ? "사람이 켠 승인 없음" : "지금 pin의 승인 없음"}${x.stop ? "(onFail=block이라 세션을 멈출 까닭)" : ""}`);
      for (const x of t.invalid) console.log(`- 받지 않은 항목 ${x}`);
    }
    if (r.hookItems) console.log(`훅 항목 표와 모듈 표: ${r.hookItems.onlyModules.length + r.hookItems.onlyItems.length ? `모듈만 ${r.hookItems.onlyModules.join(" | ") || "없음"} · 항목만 ${r.hookItems.onlyItems.join(" | ") || "없음"}` : "같음"}`);
    for (const d of r.differ) console.log(`- ${d.path}: 지금만 ${d.onlyNow}줄, neuron만 ${d.onlyNeuron}줄${d.first ? `\n    지금:   ${d.first.now ?? "(끝)"}\n    neuron: ${d.first.neuron ?? "(끝)"}` : ""}`);
    for (const f of r.onlyNow) console.log(`- ${f}: 지금 길에만`);
    for (const f of r.onlyNeuron) console.log(`- ${f}: neuron 길에만`);
  }
  if (!r.ok || r.differ.length || r.onlyNow.length || r.onlyNeuron.length || r.judgeDiffer.length || (r.hookItems && r.hookItems.onlyModules.length + r.hookItems.onlyItems.length) || ("toolHooks" in r && r.toolHooks && r.toolHooks.onlyPack.length + r.toolHooks.onlyItems.length + r.toolHooks.excluded.length + r.toolHooks.invalid.length)) process.exitCode = 1;
} else if (cmd === "render" && words[1] === "approve") {
  // 걸음 6c: 사람이 누른 허락(--approval <대화>#<차례>)으로 훅 항목의 처음 켜기 승인을 neuron에 쓴다. 판 올림 승인은 주인 에이전트 몫이라 이 길은 사람 승인만 쓴다
  const ids = words.slice(2), approval = opt("approval");
  if (!approval) fail([`허락이 없어요: 조직 주인(사람)에게 ask_approval로 처음 켜기를 부탁하고(부탁 글에 항목 id) 받은 허락 글을 \`${NEURON_CLI} render approve <항목 id…> --approval <대화 id>#<차례>\`로 줘요`]);
  const store = neuronStoreFor(process.env, opt("key-env"));
  if ("error" in store) fail([store.error]);
  const r = await approveHooks(store as Exclude<typeof store, { error: string }>, approvalsFor(process.env), ids, approval!);
  if (!r.ok) fail(r.problems);
  else console.log(`훅 항목 ${ids.length}개의 처음 켜기 승인을 썼어요: ${r.wrote.join(", ")}. 견주려면 \`${NEURON_CLI} render diff\``);
} else if (cmd === "render" && words[1] === "compare") {
  // 걸음 2 나란히: 들이고(sync) 견준(diff) 수를 재기 render.compared로 남긴다. 시작 훅이 뒤에서 띄우던 것은 걷었다: 정본이 neuron이 된 뒤(0.641.0)로는
  // neuron을 neuron과 견줘 늘 같았고, 시작마다 조직 항목 목록을 세 번 더 받아 바깥 전송의 큰 몫이었다(2026-12-26, 전화 대화 0f024e86a9ba5cb03b59). 훅 항목 들이기는 배포 일(frame-sync)이 한다
  // 길이 없거나 못 읽으면 견주지 않고 그 수만 남긴다(다른 권한으로 돌아가지 않는다, rule:neuron.key-no-fallback)
  if (!config.intent) fail([`선언에 intent가 없어 들일 원천이 없어요`]);
  const store = neuronStoreFor(process.env, opt("key-env")), neuron = neuronDocsFor(process.env, opt("key-env"));
  if ("error" in store) fail([store.error]);
  if ("error" in neuron) fail([neuron.error]);
  const source = sourceDocsFor(config.intent!.source, process.env);
  if (!source) fail([noKeySay(config.intent!.source, config.project.name)]);
  const s = await renderSync(config, source!, store as Exclude<typeof store, { error: string }>, (p) => ports.bundled?.read(p) ?? null, primaryOn ? source! : undefined, (h) => sourceStoreFor(config.intent!.source, h, process.env));
  const d = s.ok ? await renderDiff(config, ports, neuron as Exclude<typeof neuron, { error: string }>, tools()) : null;
  const e = renderComparedOf(s, d);
  runTrace.event(e);
  console.log(has("json") ? JSON.stringify(e) : `견줬어요(${e.outcome}): 그린 파일 ${e.files ?? 0}개 중 같음 ${e.same ?? 0}, 다름 ${e.differ ?? 0}, 지금만 ${e.onlyNow ?? 0}, neuron만 ${e.onlyNeuron ?? 0}, 훅이 다른 판정 ${e.judgeDiffer ?? 0}/${e.judged ?? 0}, 못 읽은 문서 ${e.missed ?? 0}. 자세히는 \`${NEURON_CLI} render diff\``);
  if (e.outcome !== "success") process.exitCode = 1;
} else if (cmd === "plan" || cmd === "apply") {
  // neuron 자리가 제 코드로 돌면(실행기가 자리의 소스를 고른 PR 일터) 커밋하는 파일만 짓는다. 세울 때 만드는 파일(세션 입구·지시 글·훅)은 받은 꾸러미로 짓는 prepare 몫이다(#502):
  // 소스로 지은 입구는 세션 시작에 commit unknown을 내 monitor deploy/dna-copies-stale를 울린다(인프라 주인 답, 전화 대화 9d20dcd1c54b4bf7e913 차례 13)
  const scope = ownCode ? "commit" : "all";
  const r = cmd === "plan" ? await planProject(config, ports, tools(), scope) : await applyProject(config, ports, tools(), undefined, scope);
  if (r.problems.length) fail(r.problems.map((p) => `선언 오류: ${p}`));
  unreadOrStop(r.unread);
  console.log(`${cmd === "apply" && r.changes.length ? "바꿨어요:\n" : ""}${renderChanges(r.changes)}${needs(r.needs)}`);
  if (ownCode) console.log(`${PRODUCT} 자리의 코드로 돌아서 세울 때 만드는 파일(세션 입구·지시 글·훅)은 ${cmd === "plan" ? "보지" : "짓지"} 않았어요: 받은 꾸러미로 짓는 \`${NEURON_CLI} prepare\`가 세워요`);
  // 예전에 커밋했던 세션 파일은 git에서 뺀다(파일은 그대로): .gitignore만으로는 빠지지 않는다
  if (cmd === "apply" && r.untrack?.length) {
    const u = await untrackSessionFiles(updatePortsFor(root).shell, r.untrack);
    if (!u.ok) console.log(`커밋한 세션 파일을 git에서 빼지 못했어요(다음 apply가 다시 해요): ${u.error}`);
    else if (u.files.length) console.log(`커밋하던 세션 파일 ${u.files.length}개를 git에서 뺐어요(파일은 그대로, 세울 때 원천에서 만들어요): ${u.files.slice(0, 5).join(", ")}${u.files.length > 5 ? " …" : ""}`);
  }
  const rechecks = "rechecks" in r ? (r as Awaited<ReturnType<typeof applyProject>>).rechecks : undefined;
  if (rechecks) await reportRechecks(rechecks);
  // 고치는 명령이 있는 빈 곳(예: 문서인 메모리를 데이터베이스로): apply가 파일을 쓴 뒤 돌린다. 새 판 받기만으로 기존 저장소도 고쳐진다
  const runs = cmd === "apply" ? [...new Set(r.needs.flatMap((n) => (n.run ? [n.run] : [])))] : [];
  if (runs.length) {
    const d = await runDerive(updatePortsFor(root).shell, runs);
    console.log(d.ok ? `빈 곳을 고치는 명령을 돌렸어요: ${d.ran.join(", ")}` : `빈 곳을 고치는 명령 \`${d.failed}\`이 실패했어요(다음 apply가 다시 돌려요):\n${d.out.trim()}`);
  }
  // derive: 바꾼 사본에서 저장소가 만드는 파일을 다시 만든다(새 판 받기도 이 apply를 거친다)
  if (cmd === "apply" && r.changes.length && config.derive?.length) {
    const d = await runDerive(updatePortsFor(root).shell, config.derive);
    if (!d.ok) fail([`apply 뒤 명령 \`${d.failed}\`이 실패했어요(선언 derive):`, d.out.trim()]);
    console.log(`apply 뒤 돌렸어요: ${d.ran.join(", ")}`);
  }
  // init은 GitHub 저장소가 이어져 있으면 CI가 읽을 비밀까지 넣는다(값은 환경 변수에서, 없는 것은 알리기만)
  const repo = repoOf(root, process.env);
  if (initing && repo && r.secrets?.length) {
    const s = await putSecrets(updatePortsFor(root).shell, repo, r.secrets, process.env);
    console.log(s.ok ? secretsLine(repo, s) : `저장소 비밀: ${s.error}`);
  } else if (initing && r.secrets?.length) console.log(`GitHub 저장소를 이은 뒤(git remote add origin …) \`${NEURON_CLI} secrets\`로 CI 비밀(${r.secrets.join(", ")})을 넣어요`);
  // init을 부른 세션은 지시 글과 훅이 생기기 전에 열렸다: 이번 세션엔 실리지 않으니 지금 받게 한다(2026-11-05 한 소비 저장소의 첫 세션이 "내 PR은 내가 합쳐요"를 못 봄)
  // 지시 글 이름은 이 선언의 하네스가 읽는 것 가운데 실제로 생긴 것을 말한다(조정 2026-11-21: 만들지 않은 AGENTS.md를 읽으라 했다)
  if (initing) {
    const made = instructionFilesMade(config, (f) => existsSync(join(root, f))).join("·") || "지시 글";
    // 하네스 세션 안에서 돌렸는지는 가르지 않는다: 세션 변수를 두지 않는 하네스(codex·pi)가 있어 판정이 딱 갈리지 않는다. 두 경우를 한 줄로 말한다(조정 대화 6480ba3499862d705631 차례 20의 68: 터미널에서 돌린 사람에게 "이 세션"이 맞지 않았다)
    console.log(`하네스 세션 안에서 init을 돌렸으면 그 세션엔 방금 만든 지시 글(${made})과 훅이 실리지 않았어요: 그 하네스가 읽는 것(${made} 가운데)을 읽고 \`node ${AGENT_FILE} boot\`로 시작 글을 받아요. 터미널에서 돌렸으면 할 일이 없어요: 이 저장소에서 여는 다음 세션부터 저절로 실려요.`);
  }
} else if (cmd === "ci") {
  // ci <일> --outcome <job.status> [--woke N] [--merged]: CI 일의 끝을 재고, 이 기계에 쌓인 재기(같은 일의 명령들)를 함께 보낸다(CI 기계는 일이 끝나면 사라진다)
  const woke = opt("woke");
  const d = ciRanOf(sub, opt("outcome"), { ...(woke !== undefined ? { woke: Number(woke) } : {}), merged: has("merged") });
  if (typeof d === "string") fail([d]);
  if (!metrics) { console.log("재기가 꺼져 있어요(선언의 metrics): 적지 않았어요"); process.exit(0); }
  for (const l of await measure([d as EventDraft])) console.log(l);
  process.exit(0);
} else if (cmd === "requires") {
  // 선언이 바라는 도구 역할만(--tools): 하네스 판·로그인은 위의 requires <하네스>가 본다
  // headers: 그 도구를 꽂을 때 요청에 붙일 머리글(비밀 아님, 정본은 선언·원천): 세션 생성기가 MCP 설정에 옮긴다
  // 세션 설정이 꽂은 도구 목록(tools)을 줬으면 꼭 있어야 하는데 빠진 것을 분명히 실패한다(없으면 판정하지 않는다)
  const wanted = toolsWanted(environmentOf(config, gzip64, assembly().harnesses.scripts).requirements, rawSession.kind === "ok" ? rawSession.config.tools : undefined);
  const missing = wanted.missing ?? [];
  if (has("json")) console.log(JSON.stringify(wanted));
  else console.log([wanted.tools.length ? wanted.tools.map((t) => `도구 역할 ${t.role}${t.optional ? "(선택)" : ""}${t.headers ? ` (머리글 ${Object.entries(t.headers).map(([k, v]) => `${k}: ${v}`).join(", ")})` : ""}`).join("\n") : "바라는 도구 역할이 없어요", ...(missing.length ? [`꽂히지 않은 도구: ${missing.join(", ")} (세션 설정 tools에 없어요: 에이전트 선언에서 꽂아요)`] : [])].join("\n"));
  if (missing.length) process.exitCode = 1;
} else if (cmd === "env") {
  // 기능마다 장소에 바라는 것(requires)과, 그것을 클라우드 환경(Claude·Codex)의 칸으로 옮긴 것: 선언에서 계산한 것을 그대로 보여 준다
  const e = environmentOf(config, gzip64, assembly().harnesses.scripts);
  console.log(`${requirementsText(e.requirements)}\n\n${cloudEnvText(e.cloud)}\n\n${deviceEnvText(e.requirements)}\n\n${SNAPSHOT_BOUND_SAY}(사본 자리: ${join(stateHomeOf(process.env, homedir(), existsSync), "source")})`);
} else if (cmd === "secrets") {
  // CI가 읽는 비밀을 선언에서 읽어 환경 변수 값으로 넣는다(App 열쇠는 기본 가지에 묶은 환경에). --force면 있는 것도 바꾼다
  const r = await planProject(config, ports, tools());
  if (r.problems.length) fail(r.problems.map((p) => `선언 오류: ${p}`));
  unreadOrStop(r.unread);
  const repo = opt("repo") ?? repoOf(root, process.env);
  if (!repo) fail(["GitHub 저장소를 모르겠어요: git origin을 잇거나 --repo owner/name을 줘요"]);
  const s = await putSecrets(updatePortsFor(root).shell, repo!, r.secrets ?? [], process.env, has("force"));
  if (!s.ok) fail([s.error]);
  if (s.ok) console.log(secretsLine(repo!, s));
  process.exit(s.ok && !secretsIncomplete(s) ? 0 : 1);
} else if (cmd === "check") {
  const r = await timed("검사(원천 읽기 포함)", async () => checkProject(config, ports, tools(), undefined, await foundParts()));
  // 남의 프로젝트 규칙 읽기: 목록의 "읽는 프로젝트" 칸과 이 키가 받은 문서가 맞나(칸을 바꾸고 키를 아직 다시 받지 않은 사이도 갈린다). 알리기만 한다(readerSay)
  for (const l of await readerLines()) console.log(l);
  for (const p of r.problems) console.error(`선언 오류: ${p}`);
  unreadOrStop(r.unread);
  // 막는 파일마다 다른 줄을 함께 낸다: 다른 자리(CI)에서만 다를 때 로그만으로 뿌리를 가린다
  if (r.errors.length) console.error(`선언·원천과 달라요(\`${NEURON_CLI} apply\`):\n${r.errors.map((c) => [renderChanges([c]), ...changedLines(c).map((l) => `    ${l}`)].join("\n")).join("\n")}`);
  if (r.warnings.length) console.log(`새 판·원천이 바꿀 것(막지 않아요. 맞추려면 apply):\n${renderChanges(r.warnings)}`);
  // 지적 목록 한 덩이(무게·층 차례): 검사 문(gate)을 지난 것 그대로
  for (const f of gather([r.findings]).findings) (f.level === "error" ? console.error : console.log)(findingLine(f));
  console.log(`${r.ok ? "맞아요" : "어긋났어요"}${r.reports.map((x) => ` · ${x.summary}`).join("")}`);
  // 만든 파일이 선언·원천과 다르면 손으로 고친 것이다(원천에서 고치기)
  const drift = r.errors.length ? [{ level: "error", rule: "rule:neuron.fix-generator" }] : [];
  for (const l of await timed("재기 보내기", () => measure(blocked([...drift, ...r.findings], "dna-check")))) console.log(l);
  for (const l of timingLines()) console.log(l);
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "graph") {
  // 판정 한 곳의 스냅샷: check와 같은 판정(어긋난 파일·검사마다 줄·할 것)과 의도 그래프를 JSON 하나로. 구조 그림·시각화 도구가 이것만 읽는다
  const r = await checkProject(config, ports, tools(), undefined, await foundParts());
  // 원천을 못 읽은 스냅샷은 의도가 빈 그림이다: 빈 JSON을 내고 0으로 끝내지 않는다
  unreadOrStop(r.unread);
  const snapshot = {
    dna: ownVersion(), project: config.project.name, ok: r.ok, problems: r.problems,
    drift: r.errors.map((x) => ({ path: x.path, by: x.by })), updates: r.warnings.map((x) => ({ path: x.path, by: x.by })),
    needs: r.needs.map((n) => ({ by: n.by, who: n.who, say: n.say })),
    checks: r.reports.map((x) => ({ by: x.by, layer: x.layer, ok: x.ok, summary: x.summary, lines: x.findings })),
    intents: r.graph,
  };
  // 다 쓴 뒤에 끝낸다: 파이프로 읽으면 process.exit가 64KB 넘는 글을 자른다(2026-11-09 의도 글이 실린 graph --json이 잘린 일)
  process.stdout.write(`${JSON.stringify(snapshot, null, has("json") ? 0 : 2)}\n`, () => process.exit(0));
} else if (cmd === "update") {
  // 새 판 받기: 깔고 새 neuron으로 apply·check. --out은 예약 워크플로의 부름이다: 아무것도 바꾸지 않고, PR을 열지 말라는 답(changed=false)을 그 폴더에 쓴다
  const out = opt("out");
  const r = out ? UPDATE_PRS_STOPPED : await updateNeuron(updatePortsFor(root));
  if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, "title"), r.title); writeFileSync(join(out, "body.md"), r.body); writeFileSync(join(out, "changed"), String(r.changed)); }
  (r.ok ? console.log : console.error)([r.title, r.log].filter(Boolean).join("\n\n"));
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "worklog" && sub === "tasks" && (arg === "on" || arg === "off")) {
  // 할 일 줄 켜고 끄기: 이 프로젝트 DB(원천)의 작업 기록 행에 적는다(선언의 worklog.tasks보다 원천이 이긴다). 그 자리의 원천 키로
  if (!config.intent?.home) fail(["이 자리에 프로젝트 DB(intent.home)가 없어요"]);
  const source = sourceStoreFor(config.intent!.source, config.intent!.home!, process.env);
  if (!source) fail([noKeySay(config.intent!.source, config.project.name)]);
  const r = await setWorklogTasks(source!, arg === "on");
  if (!r.ok) fail([r.error]);
  console.log((r as { say: string }).say);
} else if (cmd === "worklog" && (sub === "new" || sub === "note" || sub === "find" || sub === "show")) {
  // 작업 문서(작업 기록 묶음 worklog.docs 아래 부탁 하나에 문서 하나): 원천 포트로 쓰고 읽는다. 작업 기록 도구가 없는 원천(파일·SQL)의 길이고, 다른 원천에서도 같다. 그 자리의 원천 키로
  const bundle = config.worklog?.docs?.id;
  if (!config.intent?.source || !bundle) fail(["이 자리에 작업 기록 묶음(worklog.docs)이 없어요: 원천을 쓰는 자리에서 init으로 세우면 생겨요"]);
  const at = sourceFor(config.intent!.source, process.env);
  if (!at) fail([noKeySay(config.intent!.source, config.project.name)]);
  const src = at!.source, text = words.slice(3).join(" ");
  if (sub === "new") {
    if (!arg) fail([`쓰는 법: ${NEURON_CLI} worklog new "<부탁>" [--why "<까닭>"]`]);
    const r = await startWork(src, bundle!, [arg, text].filter(Boolean).join(" "), opt("why"), new Date());
    if (!r.ok) fail([r.error]);
    console.log((r as { say: string }).say);
  } else if (sub === "note") {
    if (!arg) fail([`쓰는 법: ${NEURON_CLI} worklog note <id> "<글>" [--link <결과 주소>]… [--done]`]);
    const r = await noteWork(src, bundle!, arg!, text, opts("link"), new Date(), has("done"));
    if (!r.ok) fail([r.error]);
    console.log((r as { say: string }).say);
  } else {
    const r = await findWork(src, bundle!, sub === "find" ? [arg, text].filter(Boolean).join(" ") : undefined);
    if (!r.ok) fail([r.error]);
    const docs = (r as { docs: readonly { id: string; title: string; body: string }[] }).docs;
    if (sub === "show") {
      const hit = docs.filter((d) => arg && (d.id === arg || d.id.startsWith(arg)));
      if (hit.length !== 1) fail([hit.length ? `id ${arg}에 맞는 작업 문서가 여럿이에요` : `쓰는 법: ${NEURON_CLI} worklog show <id> (작업 기록 묶음 아래 문서 id, \`worklog find\`로 봐요)`]);
      console.log(`# ${hit[0]!.title} (${hit[0]!.id})\n\n${hit[0]!.body}`);
    } else console.log(docs.length ? docs.map((d) => `${d.id}  ${workDone(d.body) ? "끝냄" : "하는 중"}  ${d.title}`).join("\n") : "맞는 작업 문서가 없어요");
  }
} else if (cmd === "worklog" && sub === "waive") {
  // 작업 기록 부분 빼기(이 프로젝트 하나, 까닭·허락 글과 함께 프로젝트 DB의 작업 기록 행에 적는다) | --off 되살리기. 그 자리의 원천 키로
  if (!config.intent?.home) fail(["이 자리에 프로젝트 DB(intent.home)가 없어요"]);
  const off = has("off"), why = opt("why"), approval = opt("approval");
  if (!off && (!why?.trim() || !approval)) fail([`쓰는 법: ${NEURON_CLI} worklog waive --why "<까닭>" --approval <대화 id 20자리>#<차례> | ${NEURON_CLI} worklog waive --off (작업 기록은 필수 부분이라 까닭과 허락 글 없이는 빼지 않아요)`]);
  const source = sourceStoreFor(config.intent!.source, config.intent!.home!, process.env);
  if (!source) fail([noKeySay(config.intent!.source, config.project.name)]);
  const r = await setWorklogWaived(source!, off ? null : { why: why!, approval: approval! }, approvalsFor(process.env));
  if (!r.ok) fail([r.error]);
  console.log((r as { say: string }).say);
} else if (cmd === "products" && (sub === "set" || sub === "add" || sub === "rename")) {
  // 제품 표 고치기(어느 자리에서든, 그 자리의 원천 키로): products set <제품> <칸> <값> | products add <제품> <주인 번호> | products rename <제품> <새 이름> | products rename <제품> <새 이름>(지금 이름은 옛 이름 칸에 남는다). 고친 뒤 표가 틀리면(주인 없음·둘 등) 쓰지 않는다
  const rest = words.slice(2);
  if (sub === "set" ? rest.length < 3 : rest.length !== 2) fail([`쓰는 법: ${NEURON_CLI} products set <제품> <칸> <값> | ${NEURON_CLI} products add <제품> <주인 번호> | ${NEURON_CLI} products rename <제품> <새 이름>`]);
  if (!config.intent) fail(["이 자리에 원천(intent.source)이 없어요: 원천 키를 쓰는 자리에서 불러요"]);
  const source = sourceStoreFor(config.intent!.source, config.intent!.home ?? "", process.env);
  if (!source) fail([noKeySay(config.intent!.source, config.project.name)]);
  const edit = sub === "set" ? { kind: "set" as const, product: rest[0]!, field: rest[1]!, value: rest.slice(2).join(" ") } : sub === "rename" ? { kind: "rename" as const, product: rest[0]!, to: rest[1]! } : { kind: "add" as const, product: rest[0]!, owner: rest[1]! };
  const r = await editProduct(source!, config.products?.table ?? NEURON_PRODUCT_TABLE, edit, sub === "rename" ? sourceFor(config.intent!.source, process.env)?.source : undefined);
  if (!r.ok) fail([r.error]);
  console.log((r as { say: string }).say);
} else if (cmd === "copies") {
  // 꾸러미에 싣는 원천 사본만 다시 만든다(그 문서의 주인 자리). 원천이 틀려 사본을 못 만들면 옛 사본을 새것처럼 두지 않고 실패한다. 사본과 상관없는 막힘(열쇠 모양 등)은 check가 본다
  const r = await applyProject(config, ports, tools(), undefined, "package");
  if (r.problems.length) fail(r.problems.map((p) => `선언 오류: ${p}`));
  unreadOrStop(r.unread);
  const blocked = r.needs.filter((n) => n.packaged);
  if (blocked.length) fail([`사본을 다 만들지 못했어요:${needs(blocked)}`]);
  console.log(r.changes.length ? `사본을 만들었어요:\n${renderChanges(r.changes)}` : "사본이 원천과 같아요(이 프로젝트가 주인인 문서만 봐요)");
} else if (cmd === "repos") {
  // 저장소마다 검사 바닥이 있나(읽기만): 프로젝트 목록의 저장소 칸을 따라 그 저장소 기본 가지의 선언을 gh로 읽는다(부른 쪽의 gh 로그인이 볼 수 있는 저장소만, 못 보면 못 읽음으로)
  const store = projectStoreFor(config.intent?.source ?? HOME_SOURCE, process.env);
  if (!store) fail([noKeySay(config.intent?.source ?? HOME_SOURCE, config.project.name)]);
  const r = await reposFloor(store!, repoFilesFor(root));
  if (!r.ok) fail([r.error, NO_FALLBACK]);
  const v = r as Extract<typeof r, { ok: true }>;
  console.log(has("json") ? JSON.stringify({ repos: v.repos, noRepo: v.noRepo }) : renderRepos(v));
  process.exit(0);
} else if (cmd === "rules") {
  // 남의 프로젝트 규칙 읽기(읽기만): rules <프로젝트>는 그 프로젝트의 규칙 쪽 부분을 지시 글 모양으로, rules만이면 이 프로젝트의 "읽는 프로젝트"와 키의 어긋남
  if (has("shared")) {
    // 이 프로젝트가 남에게 내놓는 규칙 쪽 부분(선언에서, 원천을 읽지 않는다): 읽는 쪽 키 몸(project-key --read)에 그대로 넣을 줄
    if (!config.project.id) fail(["이 자리의 프로젝트 id를 몰라요: 프로젝트 목록 행에 잇거나 세션 설정의 projectId로 열어요"]);
    const out = ownSharedParts({ id: config.project.id!, name: config.project.name }, partBindings(config));
    if (has("json")) console.log(JSON.stringify(out));
    else console.log(out.parts.length ? `${out.project.name}가 내놓는 규칙 쪽 부분:\n${out.read.map((l) => `--read ${l}`).join("\n")}` : `${out.project.name}의 선언에 규칙 쪽 부분이 없어요`);
    process.exit(0);
  }
  if (sub === "grant" || sub === "revoke") {
    // "읽는 프로젝트" 칸 고치기(목록 주인 neuron이): rules grant|revoke <읽는 프로젝트> <대상>…. 읽는 쪽 자리에서는 domain이 막고, 목록 쓰기가 없는 키는 원천이 막는다
    const store = projectStoreFor(config.intent?.source ?? HOME_SOURCE, process.env);
    if (!store) fail([noKeySay(config.intent?.source ?? HOME_SOURCE, config.project.name)]);
    const [reader, ...targets] = words.slice(2);
    if (!reader) fail([`쓰는 법: ${NEURON_CLI} rules ${sub} <읽는 프로젝트> <대상 프로젝트>…`]);
    const r = await changeReads({ projects: store! }, config.project.id, reader!, targets, sub);
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    const ok = r as Extract<typeof r, { ok: true }>;
    console.log(ok.changed.length ? `${ok.reader.name}의 "읽는 프로젝트"를 바꿨어요(${sub === "grant" ? "더함" : "뺌"}: ${ok.changed.map((x) => x.name).join(", ")})` : `${ok.reader.name}의 "읽는 프로젝트"는 이미 그대로예요`);
    console.log(`지금 칸: ${ok.names.join(", ") || "(비었음)"}`);
    if (ok.changed.length) console.log(`키는 그대로예요: ${ok.reader.name} 자리에서 \`${NEURON_CLI} project-key --read …\`로 다시 받아야 칸대로 읽혀요(대상 저장소에서 \`${NEURON_CLI} rules --shared --root <폴더>\`로 --read 줄을 뽑아요)`);
    process.exit(0);
  }
  const p = rulesFor();
  if (!sub) {
    const s = await readerState(p, config.project.id!);
    if (!s.ok) fail([s.error]);
    const st = s as Extract<typeof s, { ok: true }>;
    const names = (st.self.reads ?? []).map((id) => st.all.find((x) => x.id === id)?.name ?? id);
    if (has("json")) console.log(JSON.stringify({ project: st.self.name, reads: names, readIds: st.self.reads ?? [], missing: st.missing, extra: st.extra }));
    else {
      console.log(names.length ? `${st.self.name}가 읽는 프로젝트: ${names.join(", ")}` : `${st.self.name}의 "읽는 프로젝트" 칸이 비었어요(프로젝트 목록)`);
      for (const l of readerSay(st.missing, st.extra)) console.log(l);
    }
    process.exit(0);
  }
  const r = await readRules(p, config.project.id!, words.slice(1).join(" "));
  if (!r.ok) fail([r.error, NO_FALLBACK]);
  const ok = r as Extract<typeof r, { ok: true }>;
  if (has("json")) process.stdout.write(`${JSON.stringify({ project: ok.project.name, parts: ok.parts })}\n`, () => process.exit(0));
  else process.stdout.write(renderRead(ok.project, ok.parts), () => process.exit(0));
} else if (cmd === "setup-key") {
  // 설정 키의 몸(키를 읽지 않는다): init이 설정 키로 하는 일에서 나온 권한을 원천의 새 키 몸으로. 받는 쪽은 그대로 키 요청(publicKey를 더해)이나 키 만들기에 올린다
  const work = setupKeyWork(opt("work"), config.worklog?.calendar?.id);
  if (!work.ok) fail([work.error]);
  console.log(JSON.stringify(setupKeyBody((work as { work: string | undefined }).work, opt("name") ?? SETUP_KEY_NAME, neuronPlacesOf(config.intent?.source.kind), config.intent?.source.kind), null, 2));
} else if (cmd === "project-key" && sub === "check") {
  // 이 자리 원천 키가 프로젝트 키 모양과 맞나(선언 없는 자리에서도): check의 키 모양 검사(intent keyNeeds)와 같은 판단(repoKeyGaps·productSpaceOf)을 키 자신(GET agent/key)에 돌린다.
  // 빠진 것이 있으면 종료 1. 키를 바꾸지 않는다(다시 받기는 project-key 몸과 사람 허락 카드)
  if (!config.intent) fail(["이 자리에 원천(intent.source)이 없어요: 원천 키를 쓰는 자리에서 불러요"]);
  const i = config.intent!;
  if (!i.source.keyEnv) fail([`이 자리 원천(${sourceLabelOf(i.source)})은 키 없이 돌아요: 맞대 볼 키가 없어요`]);
  const keyEnv = i.source.keyEnv!;
  // 키 자신을 재는 명령이라 선언의 원천 그대로(정본 neuron 길이 아니다, 같은 키)
  const docsNow = declaredDocsFor(i.source, process.env);
  if (!docsNow) fail([noKeySay(i.source, config.project.name)]);
  const who = await docsNow!.whoami?.();
  if (!who) fail([`원천 키 ${i.source.keyEnv} 자신의 권한(GET agent/key)을 읽지 못했어요. ${NO_FALLBACK}`]);
  if (who && !who.ok) fail([`원천 키 ${i.source.keyEnv} 자신의 권한을 읽지 못했어요: ${who.error}`]);
  const k = (who as Extract<typeof who, { ok: true }>).key;
  const keySpace = keySpaceOf(k!);
  // 제품 공간은 키 몸(project-key)과 같은 판단: 선언, 없으면 .dna가 놓인 공간, 그것도 모르면 키가 가리키는 공간(domain productSpaceOf)
  const homeSpace = !i.space && i.home ? await docsNow!.space?.(i.home) : undefined;
  const space = productSpaceOf(i, { keySpaces: keySpace ? { [keyEnv]: keySpace } : {}, placed: homeSpace ? { [i.home!]: homeSpace } : {} });
  if (!space) fail([`원천 키 ${i.source.keyEnv}${k!.name ? `(${k!.name})` : ""}가 가리키는 제품 공간을 몰라요(선언도, .dna가 놓인 공간도, 키가 만든 공간이나 쓰는 공간 하나도 없어요): 이 프로젝트 키가 맞는지 ${PRODUCT}에 알려요`]);
  const w = inheritedWork(config.worklog?.calendar?.id, worklogTasks(config), k!, neuronPlacesOf(config.intent?.source.kind));
  // 선언한 권한(이 자리 목록 행의 "받는 문서" 자리 줄, domain doc-grants): 모양 밖이지만 까닭·허락과 함께 남긴 것. 행을 못 읽으면 선언 없이 재고 그 까닭을 한 줄로 알린다
  const row = config.project.id ? await projectStoreFor(i.source, process.env)?.get(config.project.id) : undefined;
  const declared = row?.ok && !row.project.grantsError ? declaredWants(row.project.grants ?? []) : [];
  const unread = row && !row.ok ? `선언한 권한을 읽지 못해 선언 없이 쟀어요(목록 행: ${row.error})` : row?.ok && row.project.grantsError ? `선언한 권한 칸이 틀려 선언 없이 쟀어요(${row.project.grantsError})` : undefined;
  const gaps = repoKeyGaps(space!, w.ok ? w.work : undefined, config.intent?.source.kind, k!, declared);
  const missing = w.ok ? gaps.missing : [`작업 캘린더 쓰기(${w.error})`, ...gaps.missing];
  const r = keyCheckSay(`원천 키 ${i.source.keyEnv}${k!.name ? `(${k!.name})` : ""}`, space!, { ...gaps, missing }, declared.length);
  if (has("json")) console.log(JSON.stringify({ ok: r.ok, space, missing, extra: gaps.extra, overread: gaps.overread ?? { shut: [], wanted: [] }, declared: declared.length, ...(unread ? { unread } : {}) }));
  else console.log([...r.lines, ...(unread ? [unread] : [])].join("\n"));
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "project-key") {
  // 이미 선 프로젝트 키의 몸(키를 만들지 않는다): 선 공간·작업 캘린더·neuron 몫 자리와 "읽는 프로젝트" 칸의 남의 규칙 읽기. 받는 쪽은 그대로 키 요청(publicKey를 더해)에 올린다.
  // 남의 부분 id는 이 자리가 볼 수 없어 그 프로젝트 주인이 준 것을 --read <프로젝트>:<부분>=<id>로 받는다(칸과 판정은 domain readerKeyDocs)
  // 선 공간은 .dna가 놓인 공간이 정본이다: 선언(intent.space)이 없는 자리(projectId로 선 자리)는 이 자리 키로 .dna의 공간을 읽는다(2026-11-13 전화 대화 067377f8 차례 15)
  const home = config.intent?.home;
  const homeSpace = !config.intent?.space && home ? await sourceDocsFor(config.intent!.source, process.env)?.space?.(home) : undefined;
  const space = productSpaceOf(config.intent, { placed: homeSpace ? { [home!]: homeSpace } : {} });
  if (!space) fail([home ? `.dna(${home})의 공간을 읽지 못했어요: 이 자리 키로 그 문서를 볼 수 있어야 해요. ${NO_FALLBACK}` : "선언에 원천 자리(intent.home)와 제품 공간(intent.space)이 없어요: 선 공간을 몰라 몸을 낼 수 없어요"]);
  const given = opts("read").map((x) => {
    const m = /^([^:]+):([^=]+)=(.+)$/.exec(x.trim());
    return m ? { project: m[1]!.trim(), part: m[2]!.trim(), ref: m[3]!.trim() } : fail([`--read는 <프로젝트>:<부분>=<id>예요(받은 것 ${x})`])!;
  });
  if (!config.project.id) fail(["이 자리의 프로젝트 id를 몰라요: 프로젝트 목록 행에 잇거나 세션 설정의 projectId로 열어요"]);
  const store = projectStoreFor(config.intent?.source ?? HOME_SOURCE, process.env);
  if (!store) fail([noKeySay(config.intent?.source ?? HOME_SOURCE, config.project.name)]);
  const r = await readerKeyDocsOf({ projects: store! }, config.project.id!, given);
  if (!r.ok) fail([r.error]);
  const { docs, later, grants, shelves } = r as Extract<typeof r, { ok: true }>;
  // 이번 키에 빠진 대상(칸에는 있음): 몸은 내고 빠진 것을 그대로 알린다(stdout은 몸 그대로 두려고 stderr)
  if (later.length) console.error(`이 키는 "읽는 프로젝트" 가운데 다음을 아직 읽지 못해요: ${later.join(", ")}. 그 저장소를 받으면 \`${NEURON_CLI} rules --shared --root <폴더>\`로 --read 줄을 더해 키를 다시 받아요`);
  // 작업 캘린더: 선언이 말하면 그것, 선언 없는 자리는 지금 키가 쓰는 캘린더 하나를 이어받는다(갈아도 잃지 않게, domain inheritedWork)
  const docsNow = declaredDocsFor(config.intent!.source, process.env);
  const who = config.worklog?.calendar?.id ? undefined : await docsNow?.whoami?.();
  if (who && !who.ok) fail([`원천 키 ${config.intent!.source.keyEnv} 자신의 권한을 읽지 못했어요: ${who.error}`]);
  const w = inheritedWork(config.worklog?.calendar?.id, worklogTasks(config), who?.ok ? who.key : undefined, neuronPlacesOf(config.intent?.source.kind));
  if (!w.ok) fail([w.error]);
  const work = (w as Extract<typeof w, { ok: true }>).work;
  const body = projectKeyBody(opt("name") ?? repoKeyName(config.project.name), space!, work, neuronPlacesOf(config.intent?.source.kind), docs, REPO_KEY_DAYS, grants, config.intent?.source.kind, shelves);
  if (!body.ok) fail([body.error]);
  console.log(JSON.stringify((body as Extract<typeof body, { ok: true }>).body, null, 2));
  // stdout은 몸 그대로 두고, 이 몸이 키가 아니라는 것을 stderr로 알린다(돌린 쪽이 카드를 기다리지 않게)
  console.error(`이 몸은 키가 아니에요: ${REKEY_WAY}`);
} else if (cmd === "source" && sub === "rows") {
  // source rows <문서 id>…: 이 저장소의 원천 키로 문서(데이터베이스면 칸과 행, 본문·관계 포함)를 JSON으로 낸다. neuron 나란히 보기(걸음 1b)가 지금 길의 원천 행을 받는 문.
  // 하나라도 못 읽으면 반쯤 낸 것을 주지 않고 멈춘다(빈 값을 없는 행으로 읽지 않게, principle:data.fail-loudly). 다른 권한으로 돌아가지 않는다(rule:neuron.key-no-fallback)
  const ids = words.slice(2);
  if (!ids.length || !config.intent) fail([`쓰는 법: ${NEURON_CLI} source rows <문서 id>… (선언의 intent.source 키로 읽어요)`]);
  const docs = sourceDocsFor(config.intent!.source, process.env);
  if (!docs) fail([noKeySay(config.intent!.source, config.project.name)]);
  const out = [];
  for (const id of ids) {
    const d = await docs!.read(id, { fresh: true });
    if (!d.ok) fail([`${id}를 읽지 못했어요: ${(d as { error?: string }).error ?? "읽지 못함"}`, NO_FALLBACK]);
    const doc = d as Extract<typeof d, { ok: true }>;
    // 원천이 준 모양 그대로(글 문서는 칸·행 없이, 위·아래 문서와 위 데이터베이스의 행 값까지): 걸음 2 새 그리기가 문서 머리로 들인다
    const { ok: _ok, ...rest } = doc;
    out.push({ id, ...rest, title: doc.title ?? "", ...(doc.fields ? { rows: doc.rows ?? [] } : {}) });
  }
  console.log(JSON.stringify({ docs: out }, null, 2));
} else if (cmd === "project-docs") {
  // "받는 문서" 칸(목록 행, domain doc-grants): project-docs <프로젝트>는 지금 칸, 뒤에 <문서 id>:<동작> 줄을 주면 칸을 통째로 바꾸고 --clear는 비운다(목록 주인 neuron이).
  // 그 프로젝트 자리에서는 domain이 막고(스스로 넓히지 않게), 목록 쓰기가 없는 키는 원천이 막는다. 키는 바꾸지 않는다: 그 자리가 project-key로 다시 받는다
  const store = projectStoreFor(config.intent?.source ?? HOME_SOURCE, process.env);
  if (!store) fail([noKeySay(config.intent?.source ?? HOME_SOURCE, config.project.name)]);
  const [who, ...lines] = words.slice(1);
  if (!who) fail([`쓰는 법: ${NEURON_CLI} project-docs <프로젝트> [<문서 id>:<동작>… | "<자리 id>:<동작>; 자리=캘린더|공간; 왜=<까닭>; 허락=<대화 id>#<차례>"… | "공간 만들기:<동작>; 왜=…; 허락=…" | "만든 공간:read-docs; 왜=…; 허락=…" | --clear] --why "<까닭>" (문서 동작: ${DOC_ACCESS.join(", ")}, 자리 동작: ${PLACE_ACCESS.join(", ")})`]);
  const show = (name: string, gs: readonly DocGrant[]) => console.log(gs.length ? `${name}의 "받는 문서":\n${gs.map((g) => `- ${grantsText([g])}`).join("\n")}` : `${name}의 "받는 문서" 칸이 비었어요`);
  if (!lines.length && !has("clear")) {
    const all = await store!.all!();
    if (!all.ok) fail([all.error]);
    const p = projectAsked((all as Extract<typeof all, { ok: true }>).projects, who!);
    if (!p) fail([`프로젝트 목록에 "${who}"가 없어요`]);
    if (p!.grantsError) fail([`${p!.name}의 "받는 문서" 칸이 틀려 있어요: ${p!.grantsError}`]);
    show(p!.name, p!.grants ?? []);
    process.exit(0);
  }
  // 칸을 바꾸면 neuron의 바뀐 기록(intent.changelog)에 행 하나: 무엇이(전·뒤)·왜(--why)·누가 허락했나(--approval). 기록할 곳·까닭이 없으면 바꾸지 않는다
  const why = opt("why");
  if (!why?.trim()) fail([`칸을 바꾸려면 까닭이 있어야 해요: --why "<까닭>" [--approval <대화 id>#<차례>] [--link <근거>] (바뀐 기록에 남아요)`]);
  const changelog = config.intent?.changelog;
  if (!changelog) fail([`이 자리에 바뀐 기록(intent.changelog)이 없어 칸 바꿈을 남길 곳이 없어요: 목록 주인(${PRODUCT}) 자리에서 불러요`]);
  const logDocs = sourceDocsFor(config.intent!.source, process.env), logWrites = sourceWritesFor(config.intent!.source, process.env);
  if (!logDocs || !logWrites) fail([noKeySay(config.intent!.source, config.project.name)]);
  const by = [config.project.name, process.env[assembly().phone.env.number]].filter(Boolean).join(" ");
  const log = {
    list: NEURON_PROJECT_LIST,
    rows: async () => { const d = await logDocs!.read(changelog!, { fresh: true }); return d.ok ? { ok: true as const, rows: (d.rows ?? []) as never } : { ok: false as const, error: (d as { error?: string }).error ?? "읽지 못함" }; },
    add: async (row: { title: string; body: string; values: Record<string, string | number> }) => { const w = await logWrites!.add(changelog!, row); return w.ok ? { ok: true as const } : w; },
    meta: { why: why!, ...(opt("link") ? { link: opt("link") } : {}), ...(opt("approval") ? { approval: opt("approval") } : {}), ...(by ? { by } : {}) },
    approvals: approvalsFor(process.env),
  };
  const r = await changeGrants({ projects: store! }, config.project.id, who!, lines, log);
  if (!r.ok) fail([r.error, NO_FALLBACK]);
  const ok = r as Extract<typeof r, { ok: true }>;
  console.log(ok.same ? `${ok.project.name}의 "받는 문서"는 이미 그대로예요` : `${ok.project.name}의 "받는 문서"를 바꿨어요${ok.logged ? `(바뀐 기록: ${ok.logged})` : ""}`);
  show(ok.project.name, ok.grants);
  if (!ok.same) console.log(`키는 그대로예요: ${ok.project.name} 자리에서 키를 다시 받아야 칸대로 열려요(${REKEY_WAY})`);
} else if (cmd === "receive") {
  // "받는 선반" 칸(목록 행, domain receives): receive <프로젝트>는 지금 칸, 뒤에 줄을 주면 칸을 통째로 바꾸고 --clear는 비운다(목록 주인 neuron이).
  // --bundle이면 프로젝트 대신 묶음 행(종류 묶음)의 칸이고, 없는 묶음이면 줄을 판정한 뒤 만든다.
  // 그 프로젝트 자리에서는 domain이 막는다(스스로 넓히지 않게). 키는 바꾸지 않는다: 받는 자리가 선반을 못 읽을 때만 project-key로 다시 받는다
  // 새 묶음은 목록에 행을 더한다: project new처럼 설정 키(setupKeyEnvOf)로만 열리고, 키가 없으면 addBundle이 없어 domain이 쓰기 키 없음으로 막는다
  const receiveSource = config.intent?.source ?? HOME_SOURCE;
  const store = projectStoreFor(receiveSource, process.env, has("bundle") ? setupKeyEnvOf(receiveSource) : undefined);
  if (!store?.all) fail([noKeySay(receiveSource, config.project.name)]);
  const [who, ...lines] = words.slice(1);
  const bundle = has("bundle");
  // 신청(받는 자리에서)·허락(목록 주인이)·묶음 목록(누구나): 판정과 쓰기는 use-cases/receive-ask
  if (has("ask")) {
    const port = proposalsFor(receiveSource, process.env);
    if (!port) fail([noKeySay(receiveSource, config.project.name)]);
    const r = await askReceives({ projects: store!, proposals: port! }, config.project.id, words.slice(1), { ...(opt("why") ? { why: opt("why")! } : {}), ...(opt("link") ? { link: opt("link")! } : {}) });
    if (!r.ok) fail([r.error, `쓰는 법: ${NEURON_CLI} receive --ask "<줄>"… --why "<까닭>" [--link <근거>] (고를 것: ${NEURON_CLI} receive --bundle, ${NEURON_CLI} shelf)`]);
    else console.log(`${r.project}의 신청을 냈어요: ${r.id}. 목록 주인(${PRODUCT})이 보고 허락하거나 까닭을 적어 닫아요. 허락되면 다음 prepare부터 실려요. ${SHELF_KEY_WAY}`);
    process.exit(0);
  }
  if (opt("grant")) {
    if (!config.intent) fail(["선언에 intent(원천)가 없어요"]);
    const gate = proposalsReadGate(config.intent!);
    if (gate) fail([gate]);
    const port = proposalsFor(receiveSource, process.env);
    if (!port) fail([noKeySay(receiveSource, config.project.name)]);
    const r = await grantReceives({ projects: store!, proposals: port! }, config.project.id, opt("grant")!);
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    else {
      console.log(`${r.project.name}의 "받는 선반"에 신청한 줄을 더했어요(까닭: ${r.why || "없음"}):\n${r.text}`);
      if (r.closeError) console.error(`신청은 닫지 못했어요(${r.closeError}): ${NEURON_CLI} propose close ${opt("grant")} --notes "허락함"`);
      console.log(`그 자리${r.project.number ? `(번호 ${r.project.number})` : ""}에 전화로 알려요: 다음 prepare부터 실려요. ${SHELF_KEY_WAY}`);
    }
    process.exit(0);
  }
  if (bundle && !who) {
    const all = await store!.all!();
    if (!all.ok) fail([all.error]);
    else console.log(bundleList(all.bundles ?? [], all.projects));
    process.exit(0);
  }
  if (!who) fail([`쓰는 법: ${NEURON_CLI} receive [--bundle] <프로젝트|묶음> ["<선반 행 id>:<깊이>[; 번호=<16자리>][; 태그=a, b][; 왜=<글>]"… ["빼기:<조직 규칙 id>[; 번호=<16자리>]; 왜=<글>"]… ["묶음:<묶음 행 id>[; 번호=<16자리>]"]… | --clear] (깊이: ${RECEIVE_DEPTHS.join(", ")}, 빼기는 까닭을 꼭 적고 메타 원칙은 못 빼요. 묶음 안에는 묶음 줄·번호를 두지 않아요)`]);
  const named = (all: readonly { id: string; name: string }[], id: string) => all.find((p) => p.id === id)?.name ?? "목록에 없음";
  const show = (name: string, rs: Parameters<typeof receivesText>[0], xs: Parameters<typeof excludesText>[0], us: Parameters<typeof bundlesText>[0], all: readonly { id: string; name: string }[], bs: readonly { id: string; name: string }[]) =>
    console.log(rs.length || xs.length || us.length ? `${name}의 "받는 선반":\n${[...rs.map((r) => `- ${receivesText([r])}  (${named(all, r.shelf)})`), ...xs.map((x) => `- ${excludesText([x])}`), ...us.map((u) => `- ${bundlesText([u])}  (${named(bs, u.bundle)})`)].join("\n")}` : `${name}의 "받는 선반" 칸이 비었어요`);
  if (!lines.length && !has("clear")) {
    const all = await store!.all!();
    if (!all.ok) fail([all.error]);
    const { projects: ps, bundles: bs = [] } = all as Extract<typeof all, { ok: true }>;
    if (bundle) {
      const b = bs.find((x) => x.id === who || x.name === who);
      if (!b) fail([`묶음 "${who}"가 없어요(묶음: ${bs.map((x) => x.name).join(", ") || "없음"})`]);
      if (b!.error) fail([`묶음 ${b!.name}의 칸이 틀려 있어요: ${b!.error}`]);
      show(`묶음 ${b!.name}`, b!.receives, b!.excludes, [], ps, bs);
      const users = ps.filter((p) => p.bundles?.some((u) => u.bundle === b!.id));
      console.log(`받는 자리: ${users.length ? users.map((p) => p.name).join(", ") : "없음"}`);
      process.exit(0);
    }
    const p = projectAsked(ps, who!);
    if (!p) fail([`프로젝트 목록에 "${who}"가 없어요`]);
    if (p!.receivesError) fail([`${p!.name}의 "받는 선반" 칸이 틀려 있어요: ${p!.receivesError}`]);
    show(p!.name, p!.receives ?? [], p!.excludes ?? [], p!.bundles ?? [], ps, bs);
    process.exit(0);
  }
  const r = await changeReceives({ projects: store! }, config.project.id, who!, lines, { bundle });
  if (!r.ok) fail([r.error, NO_FALLBACK]);
  const ok = r as Extract<typeof r, { ok: true }>;
  const label = bundle ? `묶음 ${ok.project.name}` : ok.project.name;
  console.log(ok.created ? `${label}을 목록에 새로 만들었어요(\`${ok.project.id}\`)` : ok.same ? `${label}의 "받는 선반"은 이미 그대로예요` : `${label}의 "받는 선반"을 바꿨어요`);
  show(label, ok.receives, ok.excludes, ok.bundles, ok.all, ok.allBundles);
  if (!ok.same) console.log(`${SHELF_KEY_WAY}. 지시 글은 ${bundle ? "이 묶음을 받는 자리" : ok.project.name}의 다음 prepare부터 바뀌어요(목록 사본은 10분, 바로 보려면 --fresh)`);
} else if (cmd === "shelf") {
  // 선반(목록에서 종류가 선반인 행, use-cases/shelves): shelf는 선반과 받는 쪽, shelf new <이름>은 이 자리 공간에 선반을 세우고, shelf remember <선반> "<줄>" [--when "a, b"] [--open "<열 때>"]는 선반 메모리에 한 줄, shelf show <선반> [<행 id 앞자리>]는 선반 메모리 보기.
  // 선반의 규칙·맥락은 intent add|edit|retire … --shelf <선반>으로 고친다(같은 바꾸기 길, 바뀐 기록은 선반 것)
  const i = config.intent;
  const src = i?.source ?? HOME_SOURCE;
  const store = projectStoreFor(src, process.env, null);
  if (!store?.all) fail([noKeySay(src, config.project.name)]);
  if (!sub) {
    const all = await store!.all!();
    if (!all.ok) fail([all.error]);
    const ps = (all as Extract<typeof all, { ok: true }>).projects;
    const shelves = ps.filter((p) => p.kind === "shelf");
    if (!shelves.length) { console.log(`선반이 없어요: \`${NEURON_CLI} shelf new <이름>\`로 세워요`); process.exit(0); }
    for (const sh of shelves) {
      const by = ps.flatMap((p) => (p.receives ?? []).filter((r) => r.shelf === sh.id).map((r) => `${p.name} ${r.depth}${r.number ? ` 번호 ${r.number}` : ""}${r.tags?.length ? ` 태그 ${r.tags.join(", ")}` : ""}`));
      console.log(`- ${sh.name} \`${sh.id}\` (.dna ${sh.home}): ${by.length ? by.join(" · ") : "받는 프로젝트 없음"}`);
    }
    process.exit(0);
  }
  if (sub === "new") {
    if (!arg) fail([`쓰는 법: ${NEURON_CLI} shelf new <이름>`]);
    const home = i?.home;
    const space = i?.space ?? (home ? await sourceDocsFor(i!.source, process.env)?.space?.(home) : undefined);
    if (!space) fail(["이 자리의 공간을 몰라 선반을 둘 곳이 없어요(선언에 intent.home·intent.space가 없거나 .dna의 공간을 읽지 못함)"]);
    const admin = sourceAdminFor(src, process.env);
    if (!admin || !store!.add) fail([`${noKeySay(src, config.project.name)}(목록에 행을 더하는 키가 있어야 해요)`]);
    const r = await newShelf({ projects: { all: store!.all!.bind(store), add: store!.add!.bind(store) }, top: (title, body) => admin!.addTop(space!, title, body), sourceAt: (h) => sourceStoreFor(src, h, process.env)! }, arg!, { name: config.project.name, ...(config.project.id ? { id: config.project.id } : {}) });
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    const ok = r as Extract<typeof r, { ok: true }>;
    console.log(`${ok.created ? "선반을 세웠어요" : "같은 이름의 선반이 이미 있어요(만들지 않았어요)"}: ${ok.shelf.name} \`${ok.shelf.id}\` (.dna ${ok.shelf.home})${ok.added.length ? `, 부분 ${ok.added.join(", ")}` : ""}`);
    console.log(`받게 하려면 \`${NEURON_CLI} receive <프로젝트> "${ok.shelf.id}:line; 왜=<까닭>"\`, 규칙은 \`${NEURON_CLI} intent add rules <id> --shelf "${ok.shelf.name}" …\`, 메모리는 \`${NEURON_CLI} shelf remember "${ok.shelf.name}" "<줄>"\``);
    process.exit(0);
  }
  if (sub === "remember" || sub === "show") {
    const line = words[3];
    if (!arg || (sub === "remember" && !line)) fail([sub === "show" ? `쓰는 법: ${NEURON_CLI} shelf show <선반> [<행 id 앞자리> | --when "<태그>, …"]` : `쓰는 법: ${NEURON_CLI} shelf remember <선반> "<한 줄>" [--when "<적용 조건>, …"] [--open "<열 때: 증상과 짓는 일>"]`]);
    const all = await store!.all!({ fresh: true });
    if (!all.ok) fail([all.error]);
    const sh = shelfAsked((all as Extract<typeof all, { ok: true }>).projects, arg!);
    if (!sh.ok) fail([sh.error]);
    const shelf = (sh as Extract<typeof sh, { ok: true }>).shelf;
    const at = sourceStoreFor(src, shelf.home, process.env);
    const parts = at ? await at.parts() : { ok: false as const, error: "원천 키가 없어요" };
    if (!parts.ok) fail([`선반 ${shelf.name}을 읽지 못했어요: ${(parts as { error: string }).error}`, NO_FALLBACK]);
    const memory = (parts as Extract<typeof parts, { ok: true }>).parts.filter((x) => x.part === "memory");
    if (memory.length !== 1) fail([`선반 ${shelf.name}에 메모리 부분이 ${memory.length}개예요(하나여야 해요)`]);
    // 분류 표가 있는 선반이면 적용 조건도 배움의 태그와 같은 표로 판정한다
    const table = (parts as Extract<typeof parts, { ok: true }>).parts.find((x) => x.part === "vocab");
    const tagTable = table && opt("when") ? await vocabAt(at!, table.ref, shelf.name) : undefined;
    if (tagTable && !tagTable.ok) fail([tagTable.error, NO_FALLBACK]);
    if (sub === "show") {
      const rows = await at!.rows(memory[0]!.ref);
      if (!rows.ok) fail([`선반 ${shelf.name}의 메모리를 읽지 못했어요: ${(rows as { error: string }).error}`, NO_FALLBACK]);
      const v = shelfMemoryView((rows as Extract<typeof rows, { ok: true }>).rows, `${NEURON_CLI} shelf show "${shelf.name}"`, line, opt("when") !== undefined ? { tags: opt("when")!, ...(tagTable?.ok ? { vocab: tagTable.vocab } : {}) } : undefined);
      if (!v.ok) fail([(v as { error: string }).error]);
      console.log((v as Extract<typeof v, { ok: true }>).text);
      process.exit(0);
    }
    const r = await shelfRemember(at!, memory[0]!.ref, line!, opt("when"), new Date().toISOString().slice(0, 10), opt("open"), tagTable?.ok ? tagTable.vocab : undefined);
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    console.log(`선반 ${shelf.name} 메모리에 더했어요: ${line}${opt("when") ? ` (적용 조건 ${opt("when")})` : ""}${opt("open") ? ` (열 때 ${opt("open")})` : ""}`);
    process.exit(0);
  }
  fail([`쓰는 법: ${NEURON_CLI} shelf [new <이름> | remember <선반> "<줄>" [--when …] [--open …] | show <선반> [<행 id 앞자리> | --when "<태그>, …"]]`]);
} else if (cmd === "learn") {
  // 배움(선반 메모리 행 하나가 배움 하나, use-cases/learn): add는 분류 표로 태그를 판정해 덧붙이고, find는 태그(위 낱말 펼침)로 찾고, missed는 놓침 한 줄을 덧붙이고,
  // tag·up·find --mine은 이 프로젝트 자기 메모리(use-cases/own-memory), drop은 틀린 배움을 안 씀(대체됨)으로 걷고 까닭 한 줄을 남기고(쓰기 키, 막히면 선반 주인을 알린다), words는 분류 표 보기, word add는 표에 낱말 더하기(표 주인). 선반은 --shelf, 안 주면 목록의 하나뿐인 선반
  const usage = `쓰는 법: ${NEURON_CLI} learn [add "<무엇>" --open "<열 때>" --tags <낱말,…> --basis <근거> [--guess] | find <낱말,…> | missed <행 id 앞자리> --why <까닭> [--note <글>] | drop <행 id 앞자리> --why <까닭> [--by <고친 행 id 앞자리>] | find --mine <낱말,…> | tag <메모리 행 id> <낱말,…> | up <메모리 행 id> --open "<열 때>" [--tags <낱말,…>] [--basis <근거>] [--by <선반 배움 id>] (메모리를 선반으로: 모든 프로젝트가 읽어도 되는 것만) | words | word add <낱말> --axis <영역|관심> [--parent <위>] [--means <뜻>] [--same <같은 말,…>]] [--shelf <선반>]`;
  if (!sub || !["add", "find", "missed", "drop", "words", "word", "tag", "up"].includes(sub) || (sub === "word" && arg !== "add")) fail([usage]);
  const src = config.intent?.source ?? HOME_SOURCE;
  const store = projectStoreFor(src, process.env, null);
  if (!store?.all) fail([noKeySay(src, config.project.name)]);
  const o = await openLearnShelf({ projects: store!, sourceAt: (home) => sourceStoreFor(src, home, process.env) }, opt("shelf"));
  if (!o.ok) fail([o.error, NO_FALLBACK]);
  const { shelf, at, refs } = o as Extract<typeof o, { ok: true }>;
  const today = new Date().toISOString().slice(0, 10);
  const read = `${NEURON_CLI} shelf show "${shelf.name}"`;
  const vocabRows = async () => {
    const v = await vocabAt(at, refs.vocab, shelf.name);
    if (!v.ok) fail([v.error, NO_FALLBACK]);
    return (v as Extract<typeof v, { ok: true }>).vocab;
  };
  // 이 프로젝트 자기 메모리(find --mine·tag·up): 자리는 선언의 session.memory 하나
  const own = () => {
    const memory = config.session?.memory?.doc, mine = config.intent?.home ? sourceStoreFor(src, config.intent.home, process.env) : null;
    if (!memory || !mine) fail(["이 자리에 프로젝트 메모리가 없어요(선언의 session.memory·intent.home)"]);
    return { memory: memory!, own: mine! };
  };
  if (sub === "tag") {
    if (!arg || !words[3]) fail([usage]);
    const r = await tagMemory({ ...own(), shelf: at, ...(refs.vocab ? { vocab: refs.vocab } : {}), shelfName: shelf.name }, arg!, words.slice(3).join(","));
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    else console.log(`메모리 ${r.id.slice(0, 8)}에 태그를 달았어요(${r.tags.join(", ")}): ${r.title}`);
    process.exit(0);
  }
  if (sub === "up") {
    if (!arg) fail([usage]);
    const text = sourceFor(src, process.env)?.source;
    if (!text) fail([noKeySay(src, config.project.name)]);
    const r = await raiseMemory({ ...own(), text: text!, shelf: at, at: refs, shelfName: shelf.name }, arg!, { ...(opt("open") ? { opens: opt("open")! } : {}), ...(opt("tags") ? { tags: opt("tags")! } : {}), ...(opt("basis") ? { basis: opt("basis")! } : {}), ...(opt("by") ? { by: opt("by")! } : {}) }, today);
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    else console.log(`${r.added ? `선반 ${shelf.name}에 배움 \`${r.learn.slice(0, 8)}\`로 올렸어요` : `선반 ${shelf.name}의 배움 \`${r.learn.slice(0, 8)}\`에 이었어요`}. 메모리 ${r.id.slice(0, 8)}은 이제 그 배움을 가리켜요(원문은 행 본문에 있어요): ${r.title}`);
    process.exit(0);
  }
  if (sub === "find" && has("mine")) {
    if (!arg) fail([usage]);
    const m = own();
    const rows = await m.own.rows(m.memory);
    if (!rows.ok) fail([`메모리를 읽지 못했어요: ${rows.error}`, NO_FALLBACK]);
    const r = learnFind((rows as Extract<typeof rows, { ok: true }>).rows, await vocabRows(), arg!, MEMORY_SHOW);
    if (!r.ok) fail([r.error]);
    else console.log(r.text);
    process.exit(0);
  }
  if (sub === "add") {
    if (!arg) fail([usage]);
    const r = await learnAdd(at!, refs, shelf.name, { what: arg!, ...(opt("open") ? { opens: opt("open")! } : {}), ...(opt("tags") ? { tags: opt("tags")! } : {}), ...(opt("basis") ? { basis: opt("basis")! } : {}), guess: has("guess") }, today);
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    const ok = r as Extract<typeof r, { ok: true }>;
    console.log(`선반 ${shelf.name}에 배움을 더했어요 \`${ok.id.slice(0, 8)}\` (태그 ${ok.tags.join(", ")}): ${arg}`);
    process.exit(0);
  }
  if (sub === "words") { console.log(vocabText(await vocabRows())); process.exit(0); }
  if (sub === "word") {
    const name = words[3];
    if (!name) fail([usage]);
    const r = await wordAdd(at!, refs, () => enablePart(at!, "vocab", shelf.name), { name: name!, ...(opt("axis") ? { axis: opt("axis")! } : {}), ...(opt("parent") ? { parent: opt("parent")! } : {}), ...(opt("means") ? { means: opt("means")! } : {}), ...(opt("same") ? { same: opt("same")! } : {}) });
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    console.log(`선반 ${shelf.name}의 분류 표에 낱말을 더했어요: ${name}${(r as Extract<typeof r, { ok: true }>).made ? "(분류 표를 새로 만들었어요)" : ""}`);
    process.exit(0);
  }
  const rows = await at!.rows(refs.memory);
  if (!rows.ok) fail([`선반 ${shelf.name}의 메모리를 읽지 못했어요: ${(rows as { error: string }).error}`, NO_FALLBACK]);
  const memRows = (rows as Extract<typeof rows, { ok: true }>).rows;
  if (sub === "find") {
    if (!arg) fail([usage]);
    const r = learnFind(memRows, await vocabRows(), arg!, read);
    if (!r.ok) fail([(r as { error: string }).error]);
    console.log((r as Extract<typeof r, { ok: true }>).text);
    process.exit(0);
  }
  if (!arg) fail([usage]);
  const direct = sourceFor(src, process.env);
  if (!direct) fail([noKeySay(src, config.project.name)]);
  if (sub === "drop") {
    const r = await learnDrop({ rows: memRows, set: (row, values) => at!.set(row, values), append: (row, text) => direct!.source.append(row, text) }, arg!, { ...(opt("why") ? { why: opt("why")! } : {}), ...(opt("by") ? { by: opt("by")! } : {}), owner: `(\`${NEURON_CLI} owner "${shelf.name}"\`)` }, today);
    if (!r.ok) fail([r.error, NO_FALLBACK]);
    console.log(`선반 ${shelf.name}에서 배움 ${(r as Extract<typeof r, { ok: true }>).id.slice(0, 8)}을 걷었어요(대체됨, 행은 남아요): ${(r as Extract<typeof r, { ok: true }>).line}`);
    process.exit(0);
  }
  const r = await learnMissed({ rows: memRows, append: (row, text) => direct!.source.append(row, text) }, arg!, opt("why"), opt("note"), today);
  if (!r.ok) fail([r.error, NO_FALLBACK]);
  console.log(`배움 ${(r as Extract<typeof r, { ok: true }>).id.slice(0, 8)}에 덧붙였어요: ${(r as Extract<typeof r, { ok: true }>).line}`);
  process.exit(0);
} else if (cmd === "intent" && config.intent && ["add", "edit", "retire", "record", "log"].includes(sub ?? "")) {
  // 원천 의도 바꾸기와 바뀐 기록: 더하기·고치기·지우기·뒤에 적기 모두 까닭과 함께 기록 행 하나를 남긴다(전역 문서는 사람 허락 글까지)
  // --shelf <선반>: 선반의 규칙·맥락과 선반의 바뀐 기록에 같은 길로(use-cases/shelves shelfIntent)
  let i = config.intent;
  if (opt("shelf")) {
    const store = projectStoreFor(i.source, process.env);
    const all = store?.all ? await store.all({ fresh: true }) : { ok: false as const, error: noKeySay(i.source, config.project.name) };
    if (!all.ok) fail([(all as { error: string }).error]);
    const sh = shelfAsked((all as Extract<typeof all, { ok: true }>).projects, opt("shelf")!);
    if (!sh.ok) fail([sh.error]);
    const shelf = (sh as Extract<typeof sh, { ok: true }>).shelf;
    const parts = await sourceStoreFor(i.source, shelf.home, process.env)?.parts();
    if (!parts?.ok) fail([`선반 ${shelf.name}을 읽지 못했어요${parts && !parts.ok ? `: ${parts.error}` : ""}`, NO_FALLBACK]);
    const si = shelfIntent(i, shelf, (parts as Extract<NonNullable<typeof parts>, { ok: true }>).parts);
    if (!si.ok) fail([si.error]);
    i = (si as Extract<typeof si, { ok: true }>).intent;
  }
  const docs = sourceDocsFor(i.source, process.env);
  if (!docs) fail([noKeySay(i.source, config.project.name)]);
  const writes = sourceWritesFor(i.source, process.env);
  const by = [config.project.name, process.env[assembly().phone.env.number]].filter(Boolean).join(" ");
  const heard = sub === "log" ? undefined : await heardNow();
  const meta = { why: opt("why"), link: opt("link"), approval: opt("approval"), by, ...(heard ? { heard } : {}) };
  const pairs = (name: "attr" | "rel") => opts(name).map((x) => { const k = x.indexOf("="); return k < 1 ? fail([`--${name}은 <이름>=<값>이에요(받은 것 ${x})`])! : [x.slice(0, k).trim(), x.slice(k + 1).trim()] as const; });
  const attrs = Object.fromEntries(pairs("attr"));
  if (attrs["적용 조건"]?.trim()) {
    // 규칙의 적용 조건도 배움의 태그와 같은 분류 표의 낱말이다. 표를 읽지 못하는 자리는 막지 않고 판정 못 했다고 알린다(원천을 고치는 일과 표를 읽는 일은 다른 권한)
    const store = projectStoreFor(i.source, process.env, null);
    const o = store ? await openLearnShelf({ projects: store, sourceAt: (home) => sourceStoreFor(i.source, home, process.env) }) : { ok: false as const, error: noKeySay(i.source, config.project.name) };
    const v = o.ok ? await vocabAt(o.at, o.refs.vocab, o.shelf.name) : o;
    if (!v.ok) console.error(`적용 조건을 분류 표로 판정하지 못했어요(그대로 적어요): ${v.error}`);
    else {
      const c = conditionChecked(v.vocab, attrs["적용 조건"], new Set([...(config.intent.when ?? []), ...Object.keys(config.intent.whenPaths ?? {})]));
      if (!c.ok) fail([`적용 조건: ${unknownTagsSay(c.unknown)}. ${WORD_WAY}`]);
      else attrs["적용 조건"] = c.text;
    }
  }
  const relPairs = pairs("rel");
  const links = relPairs.length ? relPairs.flatMap(([relation, to]) => to.split(",").map((t) => t.trim()).filter(Boolean).map((t) => ({ relation: relation as IntentRelation, to: t }))) : undefined;
  const patch = { ...(opt("title") !== undefined ? { title: opt("title") } : {}), ...(opt("text") !== undefined ? { text: opt("text") } : {}), ...(Object.keys(attrs).length ? { attrs } : {}), ...(links ? { links } : {}) };
  const word = words[3];
  let r: { ok: boolean; lines: string[] };
  if (sub === "log") r = arg === "init" ? await initLog(i, docs!, writes, i.home ? sourceStoreFor(i.source, i.home, process.env) : null, config.project.name) : arg === "seed" ? await seedLog(i, docs!, writes, meta) : await intentLog(i, docs!, arg);
  else {
    const p = { docs: docs!, writes, approvals: approvalsFor(process.env) };
    const id = sub === "add" ? word : arg;
    if (!id || (sub === "add" && !arg)) fail([`쓰는 법: ${NEURON_CLI} intent ${sub === "add" ? "add <주제> <id> --title \"<제목>\" [--text \"<글>\"]" : `${sub} <id>`} --why "<까닭>" [--link <근거>] [--approval <대화 id>#<차례>]${sub === "edit" || sub === "add" ? " [--attr 이름=값]… [--rel 관계=id,id]…" : sub === "retire" ? " [--moved-to <이은 의도 id>]" : ""}`]);
    const req = sub === "add" ? { op: "add" as const, topic: arg!, id: id!, ...patch } : sub === "edit" ? { op: "edit" as const, id: id!, ...patch } : sub === "retire" ? { op: "retire" as const, id: id!, ...(opt("moved-to") ? { movedTo: opt("moved-to") } : {}) } : { op: "record" as const, id: id! };
    r = await changeIntent(i, p, req, meta);
  }
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  if (!r.ok) console.error(proxiedHint(i.source, process.env));
  // 이 바꿈을 낳은 사람 글: 원천을 바꾼 뒤에 판정 글을 남긴다(못 남기면 원천은 이미 바뀌었으니 판정만 다시)
  if (r.ok && saidOpt && sub !== "log" && !(await settleSaidNow({ ref: saidOpt, settle: "intent", to: sub === "add" ? word! : arg! }))) {
    console.error(`원천은 바뀌었어요. 판정만 다시 남겨요: ${NEURON_CLI} said ${saidOpt}${saidViaFlag} --intent ${sub === "add" ? word : arg}`);
    process.exit(1);
  }
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "intent" && sub === "show" && arg && config.intent) {
  // 색인으로 실린 원칙의 전문(context.split): 사본에서 읽는다
  const t = intentShow(config.intent, ports.files, arg);
  if (!t) fail([`의도 ${arg}가 사본(${config.intent.dir})에 없어요`]);
  console.log(t);
} else if (cmd === "intent" && sub === "impact" && arg && config.intent) {
  const t = intentImpact(config.intent, ports.files, arg);
  if (!t) fail([`의도 ${arg}가 사본(${config.intent.dir})에 없어요`]);
  console.log(t);
} else if (cmd === "intent" && sub === "check" && config.intent) {
  const r = checkIntents(config.intent, ports.files);
  for (const p of r.problems) console.error(`오류 ${p}`);
  for (const f of r.findings) (f.level === "error" ? console.error : console.log)(`${f.level === "error" ? "오류" : "다시 볼 것"} ${f.intent}: ${f.message}`);
  console.log(`의도 ${r.count}개`);
  const lines = [...r.problems.map(() => ({ level: "error", rule: INTENT_PROBLEM_RULE })), ...r.findings.map((f) => ({ level: f.level, rule: intentRuleOf(f.code) }))];
  for (const l of await measure(blocked(lines, "intent-check"))) console.log(l);
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "intent" && sub === "lint" && arg && config.intent) {
  // 원천 문서를 고친 바로 뒤에: 모양·겹친 id·판 올림을 사본과 견줘 본다
  const r = await lintDoc(config.intent, ports, arg);
  if (r.error) fail([r.error]);
  for (const f of r.findings) (f.level === "error" ? console.error : console.log)(`${f.level === "error" ? "오류" : "다시 볼 것"}${f.id ? ` ${f.id}` : ""}: ${f.message}`);
  console.log(`${r.ok ? "맞아요" : "고칠 곳이 있어요"} · 의도 ${r.count}개`);
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "selftest") {
  // 스스로 시험: 켜진 모듈이 선언한 칸을 이 기기의 하네스마다 본다. 하네스를 띄우는 칸은 한 턴씩 토큰이 들어 --no-launch로 끈다
  // 하네스를 이름으로 주면 그것만 본다(깔렸지만 쓰지 않는 하네스를 빼고). 모르는 이름은 짐작하지 않고 멈춘다
  const asked = words.slice(1);
  // 어느 문으로 도는지 맨 앞 한 줄(stderr: --json 답은 그대로). 문 고르기(src/door-cli.ts)를 거치지 않은 입구는 그렇다고 알린다
  console.error(((globalThis as Record<symbol, unknown>)[Symbol.for(DOOR_PICKED_SLOT)] as string | undefined) ?? `${PRODUCT} 문: 이 입구가 틀의 문(runCli)을 바로 불렀어요(층 표로 고르지 않음)`);
  const unknown = asked.filter((a) => !harnessNamed(a));
  if (unknown.length) fail([`이 조립에 없는 하네스예요: ${unknown.join(", ")}(있는 것: ${harnessNames().join("|")})`]);
  const only = asked.map((a) => harnessNamed(a)!);
  const verdicts = await runSelftest(checksOf(config), selftestPlaceFor(root, ownVersion(), join(tmpdir(), WORK_DIR), process.env, only), { launch: !has("no-launch") });
  console.log(has("json") ? JSON.stringify(verdicts, null, 2) : renderVerdicts(verdicts));
  process.exit(gather([verdictFindings(verdicts)]).blocks ? 1 : 0);
} else if (cmd === "project" && (sub === "skills" || sub === "when")) {
  // 이름 목록 칸(목록 행의 "스킬"·"적용 조건"): project <skills|when> <프로젝트>는 지금 칸, 뒤에 이름을 주면 칸을 통째로 바꾸고 --clear는 비운다(목록 주인 neuron이). 선언 없는 자리는 이 칸을 선언 대신 읽는다
  const field: ProjectNamesField = sub, name = PROJECT_LIST_FIELDS[field];
  const src = config.intent?.source ?? HOME_SOURCE;
  const store = projectStoreFor(src, process.env);
  if (!store?.all) fail([noKeySay(src, config.project.name)]);
  const names = words.slice(3);
  if (!arg) fail([`쓰는 법: ${NEURON_CLI} project ${field} <프로젝트> [<${field === "skills" ? "스킬" : "적용 조건"} 이름>… | --clear]`]);
  const shown = (p: ProjectRecord) => p[field]?.join(field === "when" ? " · " : ", ") || "비었어요";
  if (!names.length && !has("clear")) {
    const all = await store!.all!();
    if (!all.ok) fail([all.error]);
    const p = projectAsked((all as Extract<typeof all, { ok: true }>).projects, arg!);
    if (!p) fail([`프로젝트 목록에 "${arg}"가 없어요`]);
    console.log(`${p!.name}의 "${name}": ${shown(p!)}`);
    process.exit(0);
  }
  let problem: ((names: readonly string[]) => string | null) | undefined;
  if (field === "skills") {
    const shelfFile = new URL(`../${SHELF_INDEX}`, import.meta.url);
    const shelf = parseShelf(existsSync(shelfFile) ? readFileSync(shelfFile, "utf8") : null);
    if (!shelf.ok) fail([shelf.error]);
    problem = skillNamesProblem((shelf as Extract<typeof shelf, { ok: true }>).index);
  }
  const r = await changeNames(store!, field, arg!, names, problem);
  if (!r.ok) fail([r.error, NO_FALLBACK]);
  const ok = r as Extract<typeof r, { ok: true }>;
  console.log(`${ok.project.name}의 "${name}" 칸${ok.same ? "은 이미 그대로예요" : "을 바꿨어요"}: ${shown(ok.project)}${ok.same ? "" : ". 그 자리의 다음 prepare부터 실려요(목록 사본은 10분, 바로 보려면 --fresh)"}`);
} else if (cmd === "project" && sub === "fill") {
  // 빠진 필수 부분 채우기: 이 자리 프로젝트 DB(.dna)에 요구인데 없는 부분만 만든다(선언이 건 것·뺀 것은 두고). 그 자리의 원천 키로, 여러 번 돌려도 같다
  if (!declared.intent?.home) fail(["이 자리에 프로젝트 DB(intent.home)가 없어요"]);
  const source = sourceStoreFor(declared.intent!.source, declared.intent!.home!, process.env);
  if (!source) fail([noKeySay(declared.intent!.source, declared.project.name)]);
  // 끊긴 옛 부분이 있으면 만들지 않는다: 빈 부분이 생기면 옛 문서를 다시 잇지 못한다
  if (primaryOn) {
    const heads = neuronStoreFor(process.env);
    if ("error" in heads) fail([heads.error]);
    const lost = await findLost(heads as Exclude<typeof heads, { error: string }>, declared.intent!.home!, declared.project.name, PART_LABELS);
    if (lost.length) fail([lostSay(lost)]);
  }
  const r = await fillParts(source!, declared, sessionWaive);
  if (!r.ok) fail([r.error]);
  console.log((r as { say: string }).say);
} else if (cmd === "project" && sub === "relink") {
  // 위 문서를 잃은 옛 부분을 이 자리 프로젝트 DB에 다시 잇는다. 줄이 없으면 후보만 보인다. 쓰기는 이 자리 번호로만(남의 자리는 서버가 막는다)
  const home = declared.intent?.home;
  if (!home) fail(["이 자리에 프로젝트 DB(intent.home)가 없어요"]);
  const got = neuronStoreFor(process.env);
  if ("error" in got) fail([got.error]);
  const store = got as Exclude<typeof got, { error: string }>;
  const asks = relinkAsks(words.slice(2), PART_LABELS);
  if ("error" in asks) fail([asks.error]);
  if (!words[2]) {
    const lost = await findLost(store, home!, declared.project.name, PART_LABELS);
    console.log(lost.length ? lostSay(lost) : "끊긴 부분이 없어요");
  } else {
    const r = await relinkParts(store, home!, asks as Exclude<typeof asks, { error: string }>, PART_LABELS);
    if (!r.ok) fail(["잇지 않았어요(쓴 것 없음)", ...r.errors]);
    else console.log(r.linked.length ? `부분 ${r.linked.length}개를 다시 이었어요: ${r.linked.join(", ")}. 의도 사본은 \`${NEURON_CLI} prepare --fresh\`로 바로 받고, 지시 글에는 다음 세션부터 실려요` : "이미 모두 이어져 있어요");
  }
} else if (cmd === "project") {
  // 프로젝트 읽기(바깥·사람): 이 자리가 읽는 프로젝트(원천 공간)와 이 자리 선언이 같은지.
  // 원천 정본이 neuron이면(primaryOn) neuron이 이 자리 번호로 프로젝트 DB(intent.home)를 읽는지 묻는다: 원천 키 자신을 원천에 묻지 않는다(키를 묻는 옛 원천 길이 401로 막던 것, 제보 92be33bb)
  // @intent rule:org.source-in-neuron@1 rule:neuron.key-no-fallback@1
  // neuron 길이 없으면 원천 키가 가리키는 공간을 원천에 묻는다. 키는 세션 설정의 keys.source가 먼저, 없으면 이 자리 키(환경 변수·기기 키 파일)
  const keyName = sessionRead.kind === "ok" ? sessionRead.config.keys?.source : undefined;
  const keyEnv = config.intent?.source.keyEnv;
  let space: { id: string; name?: string };
  if (primaryOn) {
    const home = config.intent?.home;
    if (!home) fail(["이 자리 선언에 프로젝트 DB(intent.home)가 없어 neuron에 프로젝트를 물을 수 없어요"]);
    // neuron은 책(프로젝트 DB)이 곧 공간이라 home의 공간 답은 home 자신이다: 읽을 수 있나의 증거로만 쓰고, 프로젝트(공간) id는 선언의 intent.space가 먼저(shelf new와 같은 순서)
    const read = await primary!.primary.source.space?.(home!);
    if (!read) fail([`neuron이 프로젝트 DB ${home}를 이 자리 번호로 읽지 못했어요(번호에 그 책을 읽을 권한이 없거나 책이 없어요)`]);
    space = { id: config.intent?.space ?? read! };
  } else {
    // 정본이 neuron인데 이 문에 neuron 길이 없으면 원천 키로 선언의 원천에 묻지 않는다(rule:neuron.key-no-fallback)
    const blockedWhy = sourceBlocked(config.intent?.source);
    if (blockedWhy) fail([blockedWhy]);
    const key = (keyName && process.env[keyName]) || (keyEnv && process.env[keyEnv]) || undefined;
    if (!key) fail([keyName ? `세션 설정이 원천 키를 ${keyName}에 둔다고 했는데 비었어요` : config.intent ? noKeySay(config.intent.source, config.project.name) : "이 자리 선언에 원천(intent)이 없어요"]);
    const got = await keySpaceFor(sourceOrigin, key!, config.intent?.source.kind);
    if (got.kind === "bad") fail([`원천 키${keyName ? `(${keyName})` : ""}가 가리키는 프로젝트를 몰라요: ${got.reason}`]);
    space = (got as { space: { id: string; name?: string } }).space;
  }
  // 선언 없는 자리(projectId로 선 자리)는 intent.space를 적을 선언이 없다: 그 자리의 공간은 프로젝트 DB(.dna)에서 읽은 공간이다(project-key와 같은 순서). 없다고 막으면 고칠 길이 없는 exit 1이 난다(대화 16cac9ff149e48c89325 차례 33)
  const declaredHere = spacedPlaceOf(config);
  const here = bare && !declaredHere.space ? { ...declaredHere, space: space.id } : declaredHere;
  const places = executionSession.kind === "ok" && executionSession.config.hookExecution?.version === 2 ? capturedExecution?.places ?? executionPlaces(executionSession.config, { root, ...here }) : [{ root, ...here }, ...devicePlacesOf(readDevice).filter((p) => p.root !== root)];
  const named = sessionRead.kind === "ok" ? sessionRead.config.name : undefined;
  const out = {
    // 프로젝트 = 원천 공간: id가 정본, name은 원천에서 보이는 이름. 선언 이름(project.name)은 이 기기·저장소가 그 공간을 부르는 이름
    project: { id: config.project.id ?? null, space, name: named ?? null },
    key: { from: primaryOn ? "neuron" : keyName ?? keyEnv ?? null },
    place: { root, name: config.project.name, names: config.project.names ?? [], space: here.space ?? null, matches: here.space === space.id },
    places: places.filter((p) => p.space === space.id).map((p) => ({ root: p.root, name: p.project })),
    problems: [
      ...(sessionRead.kind === "bad" ? [sessionRead.reason] : []),
      ...(!here.space ? [`이 자리 선언에 intent.space가 없어 프로젝트(공간)를 가리키지 않아요: space: ${JSON.stringify(space.id)}를 적어요`] : here.space !== space.id ? [`이 자리 선언은 공간 ${here.space}를 가리키는데 키는 공간 ${space.id}의 키예요`] : []),
      ...placeClashes(places),
    ],
  };
  if (has("json")) console.log(JSON.stringify(out, null, 2));
  else console.log([`프로젝트: 원천 공간 ${space.name ? `${space.name}(${space.id})` : space.id}${out.project.name ? `, 이름 ${out.project.name}` : ""}`, `이 자리: ${config.project.name}${out.place.names.length ? `(별칭 ${out.place.names.join(", ")})` : ""} ${out.place.matches ? "🟢 같은 프로젝트" : "🔴 다른 공간"}`, ...out.places.map((p) => `  자리 ${p.root} (${p.name})`), ...out.problems.map((p) => `⛔ ${p}`)].join("\n"));
  process.exit(out.problems.length ? 1 : 0);
} else if (cmd === "leak") {
  // 사람이 고쳐 준 자리에서: 어느 규칙이 왜 샜나만 적는다(대화 내용은 싣지 않는다)
  if (!sub) fail([`규칙 id를 줘요: ${NEURON_CLI} leak <규칙 id> --cause <${LEAK_CAUSES.join("|")}>(규칙이 없었으면 unknown --cause missing)`]);
  const r = await leak({ rule: sub!, cause: opt("cause") ?? "", at: opt("at"), ref: opt("ref"), fixed: opt("fixed"), fixedAt: opt("fixed-at") });
  (r.ok ? console.log : console.error)(r.text);
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "routine" || cmd === "retro") {
  // 루틴: 이 번호에 걸린 전화 깨움 dna-<이름>을 읽고, 그 대화의 깨움·결과로 볼 범위와 돈 횟수를 낸다(깬 세션이 처음 부른다). retro는 routine retro의 옛 이름(방법 문서·깨움 글이 부른다)
  const r = await runRoutine({ phone: routinePhoneFor(process.env), now: () => Date.now() }, cmd === "retro" ? "retro" : sub);
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "review") {
  // 작업 단위 돌아보기: 지난 돌아보기 뒤로 실린 규칙 글과 샌 규칙, 고칠 곳. 끝에 돌아본 때를 적어 다음 일과 가른다
  const file = workFile();
  const lines = sinceLastReview(existsSync(file) ? workLinesOf(readFileSync(file, "utf8")) : []);
  const idsOf = (f: string) => { try { return ruleIdsIn(readFileSync(isAbsolute(f) ? f : resolve(root, f), "utf8")); } catch { return []; } };
  const r = reviewOf(lines, idsOf);
  const shown = { ...r, loaded: r.loaded.map((x) => ({ ...x, file: isAbsolute(x.file) && x.file.startsWith(root) ? relative(root, x.file) : x.file })) };
  console.log(renderReview(shown, LEAK_COMMAND));
  addWork({ t: "reviewed", at: new Date().toISOString() });
} else if (cmd === "metrics") {
  // 질문 없이 부르면 질문 목록
  if (!sub) { console.log(QUESTIONS.map((q) => `${q.id}  ${q.title}${q.needsRule ? " (--rule 필요)" : ""}`).join("\n")); process.exit(0); }
  const r = await askNow(sub!, Number(opt("days") ?? DEFAULT_DAYS), opt("rule"));
  (r.ok ? console.log : console.error)(r.text);
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "mcp") {
  // stdio MCP: 한 줄에 JSON-RPC 하나. stdout은 답만, 알림은 stderr
  const version = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
  const rl = createInterface({ input: process.stdin });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let msg: object;
    try { msg = JSON.parse(line); } catch { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON이 아니에요" } })}\n`); continue; }
    const out = await handleMcp(msg, { ask: askNow, leak }, version);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  }
} else if (cmd === "propose" && (sub === "list" || sub === "show" || sub === "close")) {
  // neuron 제안함 읽기·닫기(neuron 주인 저장소): 이식한 저장소가 propose로 낸 것
  if (!config.intent) fail(["선언에 intent(원천)가 없어요"]);
  const gate = proposalsReadGate(config.intent!);
  if (gate) fail([gate]);
  const port = proposalsFor(config.intent!.source, process.env);
  if (!port?.open || !port.close) fail([noKeySay(config.intent!.source, config.project.name)]);
  if (sub === "list") {
    const r = (await openProposals(port))!;
    if (!r.ok) fail([`제안함을 읽지 못했어요: ${r.error}${proxiedHint(config.intent!.source, process.env)}`]);
    console.log(r.ok && r.items.length ? renderProposals(r.items).join("\n") : "제안함에 남은 제안이 없어요");
  } else if (sub === "show") {
    if (!arg || !port!.read) fail(["쓰는 법: " + NEURON_CLI + " propose show <할 일 id>"]);
    const r = await port!.read!(arg!);
    if (!r.ok) fail([`제안 ${arg}을 읽지 못했어요: ${r.error}${proxiedHint(config.intent!.source, process.env)}`]);
    else console.log(renderProposal(arg!, r).join("\n"));
  } else {
    if (!arg || !opt("notes")) fail(["쓰는 법: " + NEURON_CLI + " propose close <할 일 id> --notes \"<한 일·PR>\""]);
    const r = await port!.close!(arg!, opt("notes")!);
    if (!r.ok) fail([`제안 ${arg}을 닫지 못했어요: ${r.error}${proxiedHint(config.intent!.source, process.env)}`]);
    console.log(`제안 ${arg}을 끝냈어요`);
  }
  process.exit(0);
} else if (cmd === "propose") {
  // 전역 문서(메타 규칙·전역 원칙)는 고치지 않고 neuron 제안함에 낸다
  if (!config.intent) fail(["선언에 intent(원천)가 없어요: 제안은 원천 키로 내요"]);
  const heard = await heardNow();
  const notes = heard ? heardNotes(opt("notes"), heard) : opt("notes");
  const r = await propose(proposalsFor(config.intent!.source, process.env), { title: sub, notes, link: opt("link"), repo: opt("repo") ?? repoOf(root, process.env) }, config.intent!, config.bare);
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  if (!r.ok && !r.held) console.error(proxiedHint(config.intent!.source, process.env));
  if (r.ok && saidOpt && r.id && !(await settleSaidNow({ ref: saidOpt, settle: "proposal", to: r.id }))) {
    console.error(`제안은 냈어요. 판정만 다시 남겨요: ${NEURON_CLI} said ${saidOpt}${saidViaFlag} --proposal ${r.id}`);
    process.exit(1);
  }
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "said") {
  // 사람 말 판정(contracts/said): 인자 없으면 이 대화(전화기의 대화 환경 변수, --conv)의 판정 없는 사람 글 후보(--all이면 사람 글 모두), <대화>#<차례>면 하나를 정한다
    if (!sub) {
    const convEnv = assembly().phone.env.conv;
    const conv = opt("conv") ?? process.env[convEnv];
    if (!conv) fail([`어느 대화인지 몰라요: 자리가 띄운 세션(${convEnv})에서 부르거나 --conv <대화 id>를 줘요`]);
    const r = await openSaid(saidPorts(), conv!, has("all"));
    for (const l of r.lines) (r.ok ? console.log : console.error)(l);
    process.exit(r.ok ? 0 : 1);
  }
  const picked = [has("not-rule") && "not-rule", opt("handed") !== undefined && "handed", opt("intent") !== undefined && "intent", opt("proposal") !== undefined && "proposal"].filter(Boolean) as SettleRequest["settle"][];
  if (picked.length !== 1) fail([`쓰는 법: ${NEURON_CLI} said <대화>#<차례> --not-rule --why "<까닭>" | --handed <넘긴 대화> | --intent <의도 id> | --proposal <제안 id> (하나만)`]);
  const settle = picked[0]!;
  const to = settle === "handed" ? opt("handed") : settle === "intent" ? opt("intent") : settle === "proposal" ? opt("proposal") : undefined;
  process.exit((await settleSaidNow({ ref: sub!, settle, ...(to ? { to } : {}), ...(opt("why") ? { why: opt("why") } : {}) })) ? 0 : 1);
} else if (cmd === "feedback" && sub === "list" && !opt("kind")) {
  // 처리할 제보(상태 새로·보는 중, --all이면 모두): 언제 볼지는 부르는 쪽(사람·예약 세션)이 정한다
  const inbox = config.feedback?.inbox;
  if (!inbox || !config.intent) fail([NO_INBOX]);
  const src = sourceDocsFor(config.intent!.source, process.env);
  if (!src) fail([noKeySay(config.intent!.source, config.project.name)]);
  const r = await src!.read(inbox!);
  if (!r.ok) fail([`제보함 ${inbox}을 읽지 못했어요: ${r.error}${proxiedHint(config.intent!.source, process.env)}`]);
  console.log(renderReports(openReports(r.ok ? r.rows ?? [] : [], has("all"))));
  // neuron 자신의 제보함이면 neuron 제안함(propose로 들어온 것)도 같이 본다: 제보 확인에서 제안이 빠지지 않게(2026-11-06 한 소비 저장소 다섯)
  if (inbox === NEURON_FEEDBACK_INBOX) {
    const p = await openProposals(proposalsFor(config.intent!.source, process.env));
    if (p && !p.ok) console.error(`${PRODUCT} 제안함을 읽지 못했어요: ${p.error}`);
    else if (p?.ok) for (const l of renderProposals(p.items)) console.log(l);
  }
  process.exit(0);
} else if (cmd === "feedback" && sub === "show" && !opt("kind")) {
  // 제보 하나 자세히(목록은 한 줄씩이라 본문은 여기서): feedback show <행 id>
  const inbox = config.feedback?.inbox;
  if (!inbox || !config.intent) fail([NO_INBOX]);
  if (!arg) fail(["쓰는 법: " + NEURON_CLI + " feedback show <행 id>"]);
  const src = sourceDocsFor(config.intent!.source, process.env);
  if (!src) fail([noKeySay(config.intent!.source, config.project.name)]);
  const r = await src!.read(inbox!);
  if (!r.ok) fail([`제보함 ${inbox}을 읽지 못했어요: ${r.error}${proxiedHint(config.intent!.source, process.env)}`]);
  const one = renderReport(openReports(r.ok ? r.rows ?? [] : [], true), arg!);
  if (!one.ok) fail([one.error]);
  console.log(one.ok ? one.text : "");
  process.exit(0);
} else if (cmd === "feedback" && sub === "set" && !opt("kind")) {
  // 처리 적기: feedback set <행 id> <new|looking|fixed|dropped> [--link <고친 PR|change:<바뀐 기록 행 id>>] [--notes <까닭>] [--rule <샌 규칙> --cause <까닭> [--fixed-at <때>]]: 고친 곳·까닭은 본문 끝에(링크 칸은 제보자 것).
  // 버그를 고침으로 닫으면 샌 줄(rule.leaked, ref feedback:<행 id>)도 남긴다. 새 제보를 받지 않는 함이면 규칙을 줄 때만(feedback/use-cases reportLeak): 행을 읽어 종류·들어온 때를 보고, 샌 줄이 틀리면 상태를 바꾸기 전에 멈춘다
  const state = words[3] as FeedbackState;
  if (!arg || !hasOwnKey(FEEDBACK_STATES, state)) fail([`쓰는 법: ${NEURON_CLI} feedback set <행 id> <${Object.keys(FEEDBACK_STATES).join("|")}> [--link <고친 PR|change:<바뀐 기록 행 id>>] [--notes <까닭>] [--rule <샌 규칙 id> --cause <까닭> [--fixed-at <고친 때>]]`]);
  if (!config.intent) fail(["선언에 intent(원천)가 없어요"]);
  const inbox = config.feedback?.inbox, src = sourceDocsFor(config.intent!.source, process.env);
  if (!inbox) fail([NO_INBOX]);
  if (!src) fail([noKeySay(config.intent!.source, config.project.name)]);
  const rows = await src!.read(inbox!);
  if (!rows.ok) fail([`제보함 ${inbox}을 읽지 못해 제보의 종류를 볼 수 없어요(상태는 바꾸지 않았어요): ${rows.error}${proxiedHint(config.intent!.source, process.env)}`]);
  const row = reportRowOf(rows.ok ? rows.rows ?? [] : [], arg!);
  if (!row) fail([`제보함에 행 ${arg}이 하나로 없어요`]);
  // 바뀐 기록을 고친 곳으로 대면 그 행이 이 자리의 바뀐 기록에 실제로 있어야 한다(없는 id로 닫히지 않게)
  const place = opt("link") === undefined ? null : fixedPlace(opt("link")!);
  if (place && !place.ok) fail([`${place.error}(상태는 바꾸지 않았어요)`]);
  if (place?.ok && place.change) {
    const log = config.intent!.changelog;
    if (!log) fail(["이 자리에 바뀐 기록(intent.changelog)이 없어 change:를 확인할 수 없어요(상태는 바꾸지 않았어요)"]);
    const changes = await src!.read(log!, { fresh: true });
    if (!changes.ok) fail([`바뀐 기록 ${log}을 읽지 못해 고친 곳을 확인할 수 없어요(상태는 바꾸지 않았어요): ${changes.error}${proxiedHint(config.intent!.source, process.env)}`]);
    if (!(changes.ok ? changes.rows ?? [] : []).some((x) => x.id === place.change)) fail([`바뀐 기록에 행 ${place.change}가 없어요(상태는 바꾸지 않았어요): ${NEURON_CLI} intent log로 봐요`]);
  }
  const planned = reportLeak(row!, state, { rule: opt("rule"), cause: opt("cause"), link: opt("link"), fixedAt: opt("fixed-at") }, { open: inboxTakesReports() });
  if (!planned.ok) fail([planned.error]);
  const leakAsk = planned.ok ? planned.leak : null;
  if (leakAsk) { const pre = leakOf(leakAsk, new Date().toISOString(), SHAPE); if ("error" in pre) fail([`${pre.error}(상태는 바꾸지 않았어요)`]); }
  const r = await settleReport(feedbackInboxFor(config.intent!.source, process.env), row!.id, state, { link: opt("link"), notes: opt("notes"), on: new Date().toISOString().slice(0, 10) });
  if (!r.ok) fail([`${r.error}${proxiedHint(config.intent!.source, process.env)}`]);
  console.log(`제보 ${row!.id}을 ${FEEDBACK_STATES[state]}으로 적었어요`);
  if (leakAsk) { const l = await leak(leakAsk); (l.ok ? console.log : console.error)(`샌 줄(${leakAsk.rule}, ref ${leakAsk.ref}): ${l.text}`); process.exit(l.ok ? 0 : 1); }
  process.exit(0);
} else if (cmd === "feedback" && !sub) {
  console.log((inboxTakesReports() ? FEEDBACK_HELP : [assembly().openWork.feedback!, ...FEEDBACK_LEFT_HELP]).join("\n"));
  process.exit(0);
} else if (cmd === "feedback" && !inboxTakesReports()) {
  // 아무도 보지 않는 옛 함에 조용히 넣지 않는다(principle:data.fail-loudly)
  fail([noNewReports()]);
} else if (cmd === "feedback") {
  // 이 서비스의 제보 데이터베이스(feedback.inbox)에 행 하나, --to neuron면 neuron 제보함에(키는 넣기만): 보낸 곳은 이 저장소(저장소 없는 자리는 프로젝트 이름)
  if (!config.intent) fail(["선언에 intent(원천)가 없어요: 제보는 원천 키로 내요"]);
  const to = opt("to");
  const toSelf = to === PRODUCT;
  if (to !== undefined && !toSelf) fail([`--to는 ${PRODUCT}만 받아요(${PRODUCT} 자체의 문제를 ${PRODUCT} 제보함에): 이 서비스의 제보는 --to 없이 내요`]);
  const r = await sendFeedback(feedbackInboxFor(config.intent!.source, process.env), toSelf ? NEURON_FEEDBACK_INBOX : config.feedback?.inbox, { title: sub, kind: opt("kind") as FeedbackKind | undefined, body: opt("notes"), link: opt("link"), from: opt("from") ?? repoOf(root, process.env) ?? config.project.name });
  if (!r.ok) fail([...r.problems, await keyNameSay(config.intent!.source, process.env, r.problems.join(" ")), proxiedHint(config.intent!.source, process.env)].filter(Boolean));
  else console.log(`제보를 냈어요(행 ${r.id})`);
  process.exit(0);
} else if (cmd === "recheck") {
  // 다시 볼 것: 인자 없으면 열린 것을 보이고, <from> [<to>]면 확인한 것으로 닫는다(알린 제보 행도 고침으로)
  const open = readRechecks(ports.files.read(RECHECK_FILE));
  if (!sub) { const all = Object.values(open); console.log(all.length ? all.map(recheckSay).join("\n") : "다시 볼 것이 없어요"); process.exit(0); }
  const { next, closed } = confirmRechecks(open, sub, arg);
  if (!closed.length) fail([`${sub}${arg ? ` → ${arg}` : ""}에 열린 다시 볼 것이 없어요(\`${NEURON_CLI} recheck\`로 봐요)`]);
  ports.files.write(RECHECK_FILE, renderRechecks(next));
  await reportRechecks({ added: [], closed });
  console.log(`확인했어요: ${closed.map((c) => c.key).join(", ")}`);
  process.exit(0);
} else if (cmd === "tool") {
  // 도구는 세우기와 상관없이 돈다: 선언에서 그 도구의 설정만 읽는다
  const spec = tools().find((t) => t.id === sub);
  if (!spec) fail([`모르는 도구 ${sub ?? ""}(있는 것: ${tools().map((t) => t.id).join(", ")})`]);
  if (!arg) { console.log(toolHelp(spec!).join("\n")); process.exit(0); }
  if (!config.tools || !(spec!.id in config.tools)) fail([`선언의 tools.${spec!.id}에 설정이 없어요`]);
  const bad = spec!.settingsProblems?.(config.tools![spec!.id]) ?? [];
  if (bad.length) fail(bad.map((p) => `tools.${spec!.id}: ${p}`));
  const run = toolRun(spec!.id, config.tools![spec!.id], process.env);
  if (typeof run === "string") fail([run]);
  const r = await (run as Exclude<typeof run, string>)(arg, toolArgs).catch((e: Error) => ({ ok: false, lines: [e.message] }));
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  if (!r.ok) console.error(proxiedHint(config.intent!.source, process.env));
  process.exit(r.ok ? 0 : 1);
} else {
  fail([USAGE]);
}
