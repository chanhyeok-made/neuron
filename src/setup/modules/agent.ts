import { hookRoot } from "../domain/hook-settings";
import { SUPPLIER_RUNNER } from "../domain/hook-suppliers";
import { PRODUCT } from "../../contracts/neuron-package";
/**
 * 에이전트 입구(.dna/agent.mjs): 저장소에 실린, 의존성 없이 node만으로 도는 스크립트 하나. 에이전트와 훅이 같은 파일을 부른다(2026-11-04, 임시 길을 공식 입구로).
 * - 에이전트: show(색인으로 실린 의도의 전문) · leak(샌 규칙 적기) · review(작업 단위 돌아보기). neuron을 깔 수 없는 세션에서도 같다(neuron은 비공개 꾸러미)
 * - 훅(Claude): edit(파일을 고친 뒤, 코드 파일을 세션에서 처음 고치면 그 파일이 구현하는 의도의 전문을, 닿는 시험이 있으면 올리기 전에 돌릴 명령을 싣는다) · start(세션을 열 때 노출, 세션 환경에 읽기 토큰이 있으면 비공개 neuron을 받을 수 있게 neuron 저장소 주소에만 건다) · tool(셸 명령 뒤, 본문을 연 때) · stop(턴 끝, 호출·도구·토큰) · loaded(규칙 글이 나중에 실린 때)
 * 계산은 모두 순수 함수를 글로 옮겨 싣는다(`npx neuron intent show|leak|review`와 같은 구현 하나). 이름과 숫자만 남기고 코드·대화·명령 글은 남기지 않는다(checkEvent).
 * 재기(metrics)를 켜지 않았으면 기기 기록만 남기고 보내지 않는다. 보내지 못한 이벤트는 기기에 쌓아 두었다가 다음에 함께 보낸다
 * @intent rule:neuron.measure-events@1 rule:neuron.checks-guard@1 rule:neuron.nodes@1 principle:code.ports-adapters@1 principle:code.one-implementation@1 principle:data.fail-loudly@1
 */
import { assembly, inboxTakesReports, sources } from "../../assembly";
import { ignoreSessionFiles } from "../domain/session-files";
import { DEFAULT_CODE_EXTS } from "../../intent/config";
import { INTENT_GRAMMAR, INTENT_READERS } from "../../intent/format";
import { AGENT_ID_ENV, checkEvent, METRIC_SCHEMA, relayOf, SHAPE, TRACE_ENV } from "../../metrics/domain/event";
import { SIGNAL_FUNCTIONS } from "../../metrics/domain/signal";
import { capped, deliver, enqueue, sendDue, SPOOL, unsentLines } from "../../metrics/domain/spool";
import { COUNT_FIELDS, METRIC_SINK } from "../../metrics/domain/wire";
import { WORK_DIR, WORK_FUNCTIONS, WORK_NAMES } from "../../metrics/domain/work";
import { AGENT_ROOT_LINE, MODE_MOMENTS, AGENT_FILE, AGENT_MODES, BOOT_COMMAND, BOOT_ENV, CROSS_PLACE_MODES, PROJECT_ENV, REQUEST_COMMAND, SESSION_DIR, USE_COMMAND, DEVICE_KEY_COMMAND, HOIST_MODE, INSTALL_HOOKS_JSON_FLAG, INSTALL_HOOKS_MODE, HOOK_MODES, LEAK_COMMAND, OLD_AGENT_FILES, REVIEW_COMMAND, SHOW_COMMAND, } from "../domain/agent-cli";
import { type NeuronConfig, metricsOf } from "../domain/config";
import { GUARD_FUNCTIONS } from "../domain/guard";
import { FLOOR_COMMAND, floorDeclared } from "../domain/floor-door";
import { globHits, globMatches, globRegex } from "../domain/glob";
import { changedOfStatus, pathsOfRuleFile, unreadPathRules } from "../domain/glob";
import { shellCommandOf, shq } from "../domain/shell";
import { hoistFree, hoistSkipOf } from "../domain/hook-settings";
import { blockOf, blockedHooks, hookIdOf, hookWavesOf, inputPrintOf, judgedOf, mergeHookOutputs, pickHooks, windowStartText } from "../domain/hook-dispatch";
import { HOOK_SHADOW_FILE } from "../domain/hook-items";
import { HOOK_LOOP_FUNCTIONS, HOOK_LOOP_RUNTIME } from "../domain/hook-loop";
import { DEVICE_DISPATCH_FILE, DEVICE_DISPATCH_REV, deviceCommand, deviceDispatcherScript, deviceRevOf, deviceSettingsOf, PLACE_HOOKS_MARK, PLACE_HOOKS_MODE, PLACE_INLINE_MARK, placeTableLine } from "../domain/device-dispatch";
import { CLAUDE_EVENTS } from "../domain/hook-settings";
import type { Facts } from "../domain/facts";
import type { NeuronModule } from "../domain/module";
import type { Hook } from "../domain/setup";
import { hookChecks } from "../domain/selftest-checks";
import { SELFTEST_ENV } from "../../contracts/selftest";
import { RENAMED_ENV, renamedAmong } from "../../contracts/env-names";
import { stateHomeOf, deviceHomeOf, oldHomeNotice, deviceKeyFile, embedFunctions, takeNewEnvText, embedValues, harnessTableFunctions, harnessTableRuntime, HOOK_WAIT_RUNTIME, SESSION_CONFIG_NOW_RUNTIME, metricWireFunctions, metricWireRuntime, PROXY_RESPAWN, HOOK_RAW_GLOBAL, wireFunctions, wireRuntime } from "../domain/script";
import { builtCommitOf, LAUNCHER_FILE, runsFromSource } from "../domain/pin";
import { NEURON_STAMP } from "../domain/stamp";
import { ownOf } from "../../contracts/own";
import { ORG } from "../../contracts/org";
import type { Org } from "../../contracts/org-shape";
import { PLACE_DIRS, PLACE_ENTRIES, PLACE_MARKERS, placeFileOf } from "../../contracts/place";
import { VERDICT_FUNCTIONS } from "../../session/domain/verdicts";
import { HOOK_IO_FUNCTIONS } from "../domain/hook-io";
import { FEEDBACK_FIELDS, FEEDBACK_KINDS, FEEDBACK_STATES, reportProblems, reportRow } from "../../contracts/feedback";
import { NEURON_CLI } from "../../contracts/cli";
import { drawRuntime, neuronDrawConf } from "../domain/neuron-draw";
import { NEURON_READ_MS } from "../domain/session-start";
import { factsOfJson, FRESH_CONTEXT_STARTS, HARNESS_ENV, harnessOf, mergeResults, MOMENTS } from "../../contracts/harness";
import { DEVICE_FOREIGN_CAP, KEEP_PLACE_MARK, SESSION_CONFIG_ENV, SESSION_CONFIG_FUNCTIONS } from "../../contracts/session-config";
import { START_OPEN_ENV, START_OPEN_WAIT_MS, START_PROOF_ENV, START_PROOF_FUNCTIONS, START_PROOF_MARK } from "../../contracts/start-proof";
import { START_LEDGER_ENV, START_WASTE_FUNCTIONS } from "../../contracts/start-waste";
import { SAID_FUNCTIONS, SAID_VALUES } from "../../contracts/said";

/** 고칠 때 싣는 의도 전문의 상한(자): 파일 하나가 여러 의도를 구현해도 컨텍스트를 채우지 않게(넘는 것은 id만) */
export const TOUCH_MAX = 4000;

/** 시작 훅이 돌지 않은 세션: Claude는 세션을 연 폴더의 설정만 읽어서, 저장소 여럿을 위 폴더에 붙인 세션(클라우드 예약 작업·여러 저장소 프로젝트)엔 저장소 훅이 하나도 돌지 않는다(2026-11-04 맡기기 시험 1).
 * Codex 클라우드 작업은 모델 고리가 컨테이너 밖에서 돌고 명령만 컨테이너에서 돌려서, 컨테이너의 훅(믿기 허락까지 한 것)이 아예 불리지 않는다(2026-11-06 진단: ~/.codex/sessions가 생기지 않음).
 * 세션 안에서 막을 검사가 없다(훅이 돌지 않으니 훅으로 알릴 수도 없다): 그래서 까닭을 가리지 않는 한 줄로 싣고, 명령은 그 저장소의 시작 훅을 그대로 돌린다.
 * 자리가 띄운 세션은 장치가 있다: 시작 훅이 끝까지 돌면 증거를 남기고(contracts/start-proof), 증거가 없으면 띄운 쪽이 막는다. 그래도 이 줄은 둔다:
 * 같은 지시 글이 띄운 쪽이 없는 세션(클라우드 작업·위 폴더에서 손으로 연 세션)에도 실리고, 그 세션엔 이 줄 말고 길이 없다. 세션마다 글을 갈라 한 줄을 아끼면 정본이 둘이 된다(2026-11-13 조정 부탁 c09ce27c) */
/** 위 폴더에서 부를 때는 명령 그대로가 아니라 저장소 폴더를 앞에 붙인 꼴을 적는다: 글자 그대로 돌리면 MODULE_NOT_FOUND였다(조정 대화 6480ba3499862d705631 차례 20의 67) */
export const BOOT_SAY = `세션 시작 글(훅이 넣는 프로젝트 메모리·작업 기록 안내)이 보이지 않으면 시작 훅이 돌지 않은 세션이에요(저장소 위 폴더에서 열었거나, 하네스가 훅을 부르지 않는 곳, 예를 들어 Codex 클라우드 작업). 일하기 전에 저장소 폴더에서 \`${BOOT_COMMAND}\`, 위 폴더에서는 \`node <저장소 폴더>/${AGENT_FILE} boot\`로 시작 훅을 돌려 그 글을 받아요.`;




/** 만든 스크립트의 글(순수 층이라 글로만 든다: 바깥 이름은 따옴표·globalThis로 적어 층 검사가 이 모듈의 가져오기로 읽지 않게) */
function agentScript(c: NeuronConfig, f: Facts): string {
  const m = metricsOf(c);
  // 받은함에 넣고 읽는 요청도 같은 종류가 고른다(스크립트는 원천의 길·몸·답 모양을 모른다)
  const wireAt = c.intent?.source ? sources().sourceWireOf(c.intent.source.kind) : undefined;
  const conf = {
    hookSuppliers: f.hookSuppliers ?? null,
    // 훅 그림자 표(걸음 6b, domain/hook-items): 자리 분배기가 옛 표와 새 표의 판정을 견준다(hook.judged)
    hookShadow: HOOK_SHADOW_FILE,
    supplierRunner: SUPPLIER_RUNNER,
    harnessEnv: HARNESS_ENV,
    startProofEnv: START_PROOF_ENV,
    startOpenEnv: START_OPEN_ENV,
    startOpenWaitMs: START_OPEN_WAIT_MS,
    // 시작 글의 낭비(contracts/start-waste): 시작 훅에 기록 파일 자리를 주고, 메모리 원천을 받은 횟수는 이 문서 id로 센다
    startLedgerEnv: START_LEDGER_ENV,
    memoryDoc: c.session?.memory?.doc ?? null,
    // 하네스마다 입구 조각이 읽는 설정(조립의 하네스 표 assembly().harnesses.scripts의 HarnessScript.conf)
    ...Object.assign({}, ...assembly().harnesses.scripts.map((h) => h.conf)),
    files: f.instructions ?? [],
    intentDir: c.intent!.dir,
    schema: METRIC_SCHEMA,
    shape: SHAPE,
    // 이 입구를 지은 neuron 꾸러미의 커밋(CI가 올릴 때 package.json에 싣는다): 세션 시작이 commit으로 내고 monitor가 main과 견준다. 모르면 unknown
    commit: builtCommitOf(f.bundled?.["package.json"] ?? null),
    // 넘겨받는 추적·에이전트 id(세션 생성기가 넘긴다): 모든 이벤트에 에이전트 id, 세션 시작은 넘겨준 일 아래로 잇는다
    traceEnv: TRACE_ENV,
    agentIdEnv: AGENT_ID_ENV,
    workDir: WORK_DIR,
    selftestEnv: SELFTEST_ENV,
    project: c.project.name,
    // 이 자리 선언이 가리키는 원천 공간(프로젝트의 정체): 키만 준 세션 설정이 이 자리를 고르는 데 쓴다. 선언에 없으면 모른다(check가 적으라고 알린다)
    id: c.project.id ?? null,
    space: c.intent?.space ?? null,
    origin: c.intent?.source.origin ?? null,
    originEnv: c.intent?.source ? sources().sourceOriginEnv(c.intent.source) : null,
    // 선언의 원천(속은 원천 길만 안다): 원천 길(wire.send)이 보낼 자리와 함께 받는다
    source: c.intent?.source ?? null,
    sessionDir: SESSION_DIR,
    // 자리 표시(6층 계약, 새 자리 폴더 먼저): 고치려는 파일이 든 남의 neuron 자리를 알아본다
    placeMarkers: PLACE_MARKERS,
    // 자리 입구(새 자리 폴더 먼저): 남의 자리에 요청하는 명령에 그 자리의 입구를 적는다
    placeEntries: PLACE_ENTRIES,
    agentFile: AGENT_FILE,
    execution: f.hookExecution ?? null,
    executionCommandRoot: hookRoot(f.hookExecution?.directory),
    projectEnv: PROJECT_ENV,
    sessionConfigEnv: SESSION_CONFIG_ENV,
    useCmd: USE_COMMAND,
    requestCmd: REQUEST_COMMAND,
    // 받은함이 새 요청을 받나. 열린 일 도구가 제보를 받는 조직이면 받지 않고, 막는 글이 그 자리 주인에게 바로 맡기라고 알린다(남은 옛 행은 세션 열 때 계속 보인다)
    ownerCmd: inboxTakesReports() ? null : `${NEURON_CLI} owner`,
    // 받은함(이 자리 주인 프로젝트의 제보함): 남의 세션이 이 입구로 작업 요청을 넣는다. 넣는 키는 세션 프로젝트의 키다(이 자리의 키가 아니다)
    inbox: c.feedback?.inbox && c.intent?.source ? { id: c.feedback.inbox, origin: c.intent.source.origin, originEnv: sources().sourceOriginEnv(c.intent.source), keyEnv: c.intent.source.keyEnv } : null,
    // 받은함 읽기의 neuron 길(걸음 8): 받은함이 있고 조직에 neuron이 있을 때만(domain/neuron-draw, session.mjs의 메모리 읽기와 같은 길)
    draw: c.feedback?.inbox && c.intent?.source ? neuronDrawConf(ORG.neuron, assembly().phone.env) : null,
    spool: SPOOL,
    show: SHOW_COMMAND,
    leak: LEAK_COMMAND,
    review: REVIEW_COMMAND,
    boot: BOOT_COMMAND,
    bootEnv: BOOT_ENV,
    installHooks: INSTALL_HOOKS_MODE,
    installHooksJson: INSTALL_HOOKS_JSON_FLAG,
    hoist: HOIST_MODE,
    // 키 없이 도는 원천은 키 파일이 없다(null)
    keyFile: ((n) => (n === null ? null : deviceKeyFile(n)))(c.intent ? sources().keyNameOf(c.intent.source.kind, c.project.name) : null),
    // 다른 프로젝트(세션 프로젝트)의 기기 키 파일: 작업 요청이 그 프로젝트의 키로 넣는다
    keyFileOf: ((n) => (n === null ? null : deviceKeyFile(n)))(sources().keyNameOf(c.intent?.source.kind, "<project>")),
    keyCmd: DEVICE_KEY_COMMAND,
    // 보낼 곳(재기 싱크 하나, metrics/domain/wire METRIC_SINK): 키·주소는 환경 변수(이름은 깐 보내는 길의 env)가 먼저. 수 묶음 칸(COUNT_FIELDS)은 싱크의 길이 필요하면 편다
    // 저장소 소스가 지은 입구(개발하며 재거나 시험하는 실행)는 조직의 넣기 키를 싣지 않는다: 소스로 훅을 되풀이해 잰 24번이 운영 세션 시작으로 세어져 밀림 점검이 울렸다(2026-12-27, 전화 대화 a2c107e91c4ec2486388 차례 38). 보내려면 환경 변수로 키를 준다
    metrics: m ? { ...METRIC_SINK, ...(runsFromSource(f.bundled?.["package.json"] ?? null) ? { key: null } : {}), keyEnv: assembly().metrics.wire.env.key, hostEnv: assembly().metrics.wire.env.host, queryKeyEnv: assembly().metrics.wire.env.queryKey, batchMax: assembly().metrics.wire.batchMax, flat: COUNT_FIELDS } : null,
    guards: guardsConf(c),
    code: { roots: c.intent!.code?.roots ?? [], exts: c.intent!.code?.exts ?? DEFAULT_CODE_EXTS },
    touchMax: TOUCH_MAX,
    freshStarts: FRESH_CONTEXT_STARTS,
    // 기기 디스패처(domain/device-dispatch): hoist가 기기 neuron 자리에 둔다(더 높은 판만 덮어쓴다)
    device: { rev: DEVICE_DISPATCH_REV, file: DEVICE_DISPATCH_FILE, script: deviceDispatcherScript() },
  };
  // 하네스 칸이 틀의 칸에 덮이면(바깥 하네스 모듈의 id가 files 같은 틀의 칸 이름일 때) 그 하네스 조각이 남의 값을 읽는다: 조용히 짓지 않고 멈춘다
  const shadowed = assembly().harnesses.scripts.flatMap((h) => Object.entries(h.conf)).filter(([k, v]) => (conf as Record<string, unknown>)[k] !== v).map(([k]) => k);
  if (shadowed.length) throw new Error(`하네스 입구 설정 칸이 틀의 칸과 겹쳐요(${shadowed.join(", ")}): 하네스 id를 다른 이름으로 지어요`);
  return `#!/usr/bin/env node
// ${PRODUCT}이 만든다${NEURON_STAMP}. 고치지 말고 ${PRODUCT}을 고쳐요(자리를 세울 때 다시 만들어요)
// ${PLACE_HOOKS_MARK}: 기기 디스패처가 이 자리 훅을 \`${PLACE_HOOKS_MODE} <하네스> <때> [async]\`로 부른다
// ${PLACE_INLINE_MARK}: 기기 디스패처가 이 입구를 같은 프로세스에서 불러도 된다(argv·환경·cwd를 맞추고 훅 입력은 전역 ${HOOK_RAW_GLOBAL}으로 넘긴다)
// ${KEEP_PLACE_MARK}: 세션 설정에 keepPlace가 있으면 이 입구(install-hooks·하네스 훅)는 일터 아래에 아무것도 쓰지 않는다(contracts/session-config)
${placeTableLine(assembly().harnesses.scripts)}// ${START_PROOF_MARK}: 띄운 쪽이 ${START_PROOF_ENV}(절대 경로)를 주면 이 자리 시작 훅이 끝까지 돌았을 때만 그 파일에 증거를 쓴다(contracts/start-proof)
// 에이전트 입구: judge <지킴>(사실 → 결과) · show <id>(전문) · leak <규칙 id> --cause <까닭> [--at <샌 때>](샌 규칙) · review(돌아보기) · boot(저장소 밖에서 연 세션의 시작 훅) · hoist(설정 스크립트가 훅을 사용자 설정에 올림) · key(이 기기에 원천 키 파일을 둠). 훅: start · tool · stop · remind · loaded · edit · guard · paths.
// 의존성 없이 돈다(새 세션엔 node_modules가 없다). 이름과 숫자만 남기고 코드·대화·명령 글은 남기지 않는다. 훅은 실패해도 조용히 끝낸다
import { appendFileSync, chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const { argv, env, exit, execPath, stdout, stderr, getuid } = globalThis['process'];
${takeNewEnvText([...RENAMED_ENV, ...renamedAmong(Object.values(assembly().metrics.wire.env))])}
${C_PROXY(!!conf.metrics || !!conf.inbox || !!conf.origin)}
const http = globalThis['fetch'], Clock = globalThis['Date'], later = globalThis['setTimeout'], uuid = () => globalThis['crypto'].randomUUID();
const C = ${JSON.stringify(conf)};
${embedValues({ ...INTENT_GRAMMAR, ...WORK_NAMES, NEURON_READ_MS, FEEDBACK_FIELDS, FEEDBACK_KINDS, FEEDBACK_STATES, CLAUDE_EVENTS, MODE_MOMENTS, MOMENTS, ...SAID_VALUES })}
${embedFunctions([...SIGNAL_FUNCTIONS, ...SAID_FUNCTIONS, ownOf, checkEvent, relayOf, ...metricWireFunctions(assembly().metrics.wire), deliver, capped, unsentLines, enqueue, sendDue, ...INTENT_READERS, ...WORK_FUNCTIONS, ...GUARD_FUNCTIONS, ...VERDICT_FUNCTIONS, placeFileOf, ...SESSION_CONFIG_FUNCTIONS, ...wireFunctions(wireAt), ...(conf.draw ? sources().neuronRead.functions : []), ...START_PROOF_FUNCTIONS, ...START_WASTE_FUNCTIONS, ...HOOK_IO_FUNCTIONS, ...HOOK_LOOP_FUNCTIONS, harnessOf, mergeResults, factsOfJson, reportProblems, reportRow, shq, shellCommandOf, hoistFree, hoistSkipOf, ...assembly().harnesses.scripts.flatMap((h) => h.functions), ...harnessTableFunctions(assembly().harnesses.scripts), deviceCommand, deviceSettingsOf, stateHomeOf, deviceHomeOf, oldHomeNotice, deviceRevOf, pickHooks, hookWavesOf, blockOf, blockedHooks, mergeHookOutputs, windowStartText, hookIdOf, inputPrintOf, judgedOf, globRegex, globMatches, globHits, pathsOfRuleFile, changedOfStatus, unreadPathRules])}
${harnessTableRuntime(assembly().harnesses.scripts)}
${HOOK_WAIT_RUNTIME}
${wireRuntime(wireAt)}
${drawRuntime(conf.draw ? sources().neuronRead : null)}
${metricWireRuntime(assembly().metrics.wire)}
${SESSION_CONFIG_NOW_RUNTIME}
const read = (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } };
const mode = argv[2];
// install-hooks --json(InstallHooksJson): 사람이 읽는 줄은 stderr로, 실패도 stdout 끝에 JSON 한 줄로(fail이 아래 판정 사실 검사에서 먼저 불리니 여기서 정한다)
const hooksJson = (mode === C.installHooks || mode === C.hoist) && argv.includes(C.installHooksJson);
const HOOKS = ${JSON.stringify(HOOK_MODES)};
const hook = HOOKS.includes(mode) || mode === "remind" || mode === "dispatch" || mode === ${JSON.stringify(PLACE_HOOKS_MODE)}; // remind: 예전 판 설정이 부르는 돌아보기 알림 훅(없앰)
// 판정 명령(judge <지킴>): 표준 입력으로 사실(HookFacts JSON)을 받아 결과(HookResult JSON)를 낸다. 하네스 입력 모양을 모르는 어댑터가 부르는 입구다
const judging = mode === "judge";
let input = {};
// 훅과 판정 명령만 표준 입력을 읽는다: 에이전트가 부르는 명령은 입력을 기다리지 않는다
// 기기 디스패처가 같은 프로세스에서 부르면(${PLACE_INLINE_MARK}) 표준 입력은 이미 읽혀 있어 넘긴 글을 읽는다
if (hook || judging) try { const handed = globalThis[${JSON.stringify(HOOK_RAW_GLOBAL)}]; input = JSON.parse(typeof handed === "string" ? handed : readFileSync(0, "utf8")); } catch {}
// 사실(contracts/harness HookFacts): 훅은 하네스 입력을 그 하네스의 번역으로 읽고, 판정 명령은 받은 사실을 그대로 쓴다. 지킴은 사실만 읽는다
// 이 훅을 부른 하네스(자리 훅 문은 인자로 받은 이름, 그 밖은 계약 harnessOf)와 그 번역 하나(runtimeOf): 아래는 번역이 어느 모양인지 모른다
const harness = mode === ${JSON.stringify(PLACE_HOOKS_MODE)} && Object.hasOwn(HARNESS_TABLE, argv[3] ?? "") ? argv[3] : harnessOf(env[C.harnessEnv], (() => { const r = sessionConfigOf(env[C.sessionConfigEnv]); return r.kind === "ok" ? r.config.harness : undefined; })(), Object.keys(HARNESS_TABLE));
const H = runtimeOf(harness, HARNESS_TABLE);
const facts = judging ? factsOfJson(input) : H.factsOf(ownOf(MODE_MOMENTS, mode) ?? "stop", input, env);
if (judging && !facts) fail("사실(HookFacts JSON)을 표준 입력으로 줘요: moment(" + MOMENTS.join("|") + ")와 root는 꼭 있어야 해요");
const session = facts.session;
// 저장소 루트: 이 파일이 놓인 곳(.dna/의 위). 훅·에이전트가 하위 폴더에서 불러도 같다
${f.hookExecution ? `const root = ${JSON.stringify(f.hookExecution.place)};` : AGENT_ROOT_LINE}
const codeAt = (p) => join(C.execution?.directory ?? root, p);
const at = (p) => join(root, p);
const copyFiles = () => { try { return readdirSync(at(C.intentDir)).filter((n) => n.endsWith(".md")).map((n) => C.intentDir + "/" + n).sort((a, b) => a.localeCompare(b)); } catch { return []; } };
const copies = () => copyFiles().map((p) => read(at(p)) ?? "");
const origin = () => { try { return execFileSync("git", ["remote", "get-url", "origin"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; } };
// 저장소 이름은 사건을 찍을 때만 git에 묻고, 한 번 물은 값은 같은 자리의 자식 입구에 물린다(훅 한 번에 git이 입구마다 뜨던 것, 2026-12-20)
// 세션이 있으면 세션마다 자리별로 한 번만 묻는다: 기기 임시 폴더의 세션 파일에 적어 두고 다음 훅이 읽는다(훅마다 git remote가 뜨던 것, 설계 8c8464b4 걸음 5 결과)
const repoSeenPath = () => (session ? join(tmpdir(), C.sessionDir, "repo-" + sessionStateName(session)) : null);
const repoOf = () => {
  if (env.GITHUB_REPOSITORY) return env.GITHUB_REPOSITORY;
  const [place, seen] = (env.NEURON_REPO_SEEN ?? "").split("\\n");
  if (place === root && seen) return seen;
  const p = repoSeenPath();
  let known = {};
  try { const j = p ? JSON.parse(read(p) ?? "null") : null; if (j && typeof j === "object" && !Array.isArray(j)) known = j; } catch {}
  const r = typeof known[root] === "string" && known[root] ? known[root] : repoOfUrl(origin()) || "unknown";
  if (p && known[root] !== r) { try { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify({ ...known, [root]: r })); } catch {} }
  env.NEURON_REPO_SEEN = root + "\\n" + r;
  return r;
};
// 사건의 ${PRODUCT} 판: 이 파일을 만든 판(머리의 만든 판 표시와 같은 자리표, domain/stamp). 자리의 package.json에 건 판은 이 파일을 만든 판이 아니라(새 판 받기 PR 전의 가지·옛 의존성) 쓰지 않는다. 모르면 싣지 않는다
const BUILT = "${NEURON_STAMP}";
const dna = /\\d+\\.\\d+\\.\\d+[\\w.+-]*/.exec(BUILT)?.[0];
const fits = (pattern, v) => typeof v === "string" && new RegExp(pattern).test(v);
// 넘겨받은 추적(일감의 trace:span)과 에이전트 id: 환경 변수, 없으면 세션 설정의 agentId(모양만 본다)
const relay = relayOf(env[C.traceEnv], env[C.agentIdEnv] ?? (() => { const r = sessionConfigOf(env[C.sessionConfigEnv]); return r.kind === "ok" ? r.config.agentId : undefined; })(), C.shape);
const stamp = (d) => JSON.parse(JSON.stringify({ schema: C.schema, id: uuid(), at: new Clock().toISOString(), repo: repoOf(), ...(fits(C.shape.project, C.project) ? { project: C.project } : {}), ...(relay.agentId ? { agentId: relay.agentId } : {}), ...(session ? { session } : {}), source: hook ? "hook" : "agent", agent: harness, ...(dna ? { dna } : {}), ...d }));
// 작업 단위 기록(기기의 임시 폴더, 세션마다 파일 하나): 훅과 leak이 한 줄씩 더하고 review가 읽는다
const workDir = join(tmpdir(), C.workDir);
const workPath = () => { mkdirSync(workDir, { recursive: true }); return join(workDir, workFileFor(session, session ? [] : readdirSync(workDir).map((name) => ({ name, at: statSync(join(workDir, name)).mtimeMs })))); };
const work = (line) => appendFileSync(workPath(), JSON.stringify(line) + "\\n");
const say = (t) => (hooksJson ? stderr : stdout).write(t + "\\n");
function fail(t) { stderr.write(t + "\\n"); if (hooksJson) stdout.write(JSON.stringify({ ok: false, why: t }) + "\\n"); exit(1); } // 함수 선언: 위에서(판정 사실 검사) 먼저 불러도 된다
// 쌓는 곳(${PRODUCT} 명령과 같은 파일): 보내기(send)는 쌓인 것까지 보내고, 쌓기(queue)는 줄만 더한다(자주 도는 훅이 네트워크를 기다리지 않게)
const spoolDir = join(tmpdir(), C.spool.dir), spoolFile = join(spoolDir, C.spool.file);
const metricsKey = () => (!C.metrics || env[C.selftestEnv] ? null : env[C.metrics.keyEnv] || C.metrics.key || null);
const spoolIo = { read: () => read(spoolFile), size: () => { try { return statSync(spoolFile).size; } catch { return 0; } }, write: (text) => { mkdirSync(spoolDir, { recursive: true }); writeFileSync(spoolFile, text); }, append: (text) => { mkdirSync(spoolDir, { recursive: true }); appendFileSync(spoolFile, text); } };
// 쌓기만 해도 상한을 지킨다(넘친 수는 metrics.dropped 하나로 모은다): 같은 임시 폴더에서 보내는 훅이 오지 않으면 줄이 끝없이 는다
const queue = (events) => { if (metricsKey()) enqueue(events, spoolIo, (e) => checkEvent(e, C.shape).length === 0, C.spool, stamp); };
// 쌓기만 하는 훅도 먼저 보낼 때인가(${PRODUCT} 명령의 spoolDue와 같은 sendDue): 차올랐거나 가장 오래된 것이 sendAgeSec 넘게 묵었으면. 앞 8KB만 읽는다.
// 보내는 때가 턴 끝뿐이면 도구를 오래 쓰는 한 턴(50분)이 보내기가 되는데도 차오름 신호를 울린다(2026-12-12 01:28Z, 694개·3044초)
const spoolDueNow = () => {
  const size = spoolIo.size();
  if (!size || !metricsKey()) return false;
  let head = null;
  try { const fd = openSync(spoolFile, "r"); try { const b = Buffer.alloc(8192); head = b.subarray(0, readSync(fd, b, 0, b.length, 0)).toString("utf8"); } finally { closeSync(fd); } } catch {}
  if (!sendDue(head, size, Clock.now(), C.spool)) return false;
  // 못 보내는 동안(오프라인) 훅마다 보내기를 기다리지 않게, 묵어서 보내기는 sendAgeSec에 한 번만 해 본다(해 본 때는 표시 파일의 mtime)
  const tried = join(spoolDir, "due-tried");
  try { if (Clock.now() - statSync(tried).mtimeMs < C.spool.sendAgeSec * 1000) return false; } catch {}
  try { mkdirSync(spoolDir, { recursive: true }); writeFileSync(tried, ""); } catch {}
  return true;
};
async function send(events) {
  const key = metricsKey();
  if (!key) return;
  // 쌓인 것과 새것 가운데 허용한 칸·모양을 지난 것만 보낸다(틀린 것은 버린다: 칸에 글이 섞였을 수 있다). ${PRODUCT} 명령과 같은 차례(deliver)
  const io = {
    ...spoolIo,
    // 재기 싱크가 한 번에 받는 수씩 차례로 보낸다(${PRODUCT} 명령의 wireSink와 같은 깐 길 metricWire). 하나라도 못 보내면 실패로 모두 쌓는다(같은 uuid는 한 번만 센다)
    post: async (all) => {
      for (const body of metricWire.bodiesOf(all, C.metrics.batchMax, C.metrics.flat)) {
        const q = metricWire.requestOf(env[C.metrics.hostEnv] || C.metrics.host, key, body);
        const r = await http(q.url, { ...q.init, signal: AbortSignal.timeout(hookWait(5000)) });
        if (!r.ok) return { ok: false, error: "HTTP " + r.status };
      }
      return { ok: true };
    },
  };
  // 상한을 넘어 버린 수는 쌓인 것 끝에 이벤트로 남기고(metrics.dropped, review F6), 차올랐으면 차오름(metrics.backlog)을 함께 보낸다
  const r = await deliver(events, io, C.spool, (e) => checkEvent(e, C.shape).length === 0, stamp);
  return "error" in r ? { error: r.error, queued: r.queued, dropped: r.dropped } : null;
}
// ── 훅 ──
// 일부러 그대로 둔 앞 판 입구로 도나: 일터를 그대로 두라는 세션(keepPlace)이고, 이 입구의 판이 이 세션이 준비한 꾸러미의 판(NEURON_VERSION)과 다르다. 하나라도 모르면 싣지 않는다(뜻하지 않은 옛 입구를 가리지 않는다)
function keptEntry() {
  const c = sessionConfigOf(env[C.sessionConfigEnv]), ready = env.NEURON_VERSION?.trim();
  return c.kind === "ok" && c.config.keepPlace === true && !!dna && fits(C.shape.version, ready) && ready !== dna;
}
async function start(f) {
  const x = exposureOf(C.files.map((f) => read(at(f)) ?? ""), copies());
  const startOf = C.shape.starts.includes(f.source) ? f.source : "other";
  // 이 세션에 시작 글이 실렸다는 표시: 이미 바뀌어 있던 파일은 턴 끝 경로 규칙 검사에서 뺀다
  // 자리(root)를 함께 적는다: 저장소 둘이 붙은 스레드는 두 입구가 같은 세션 파일에 적어, 자리마다 제 기준을 골라 읽는다
  // 이 기기에 적힌 다른 ${PRODUCT} 자리(hoist가 적는다)의 바뀌어 있던 파일도 기준으로 둔다: 끝낼 때 셸로 남의 자리에 쓴 것까지 결과로 잡는다
  // 기준(git status)은 남의 자리에만 둔다. 제 프로젝트의 다른 자리는 끝 판정이 막지 않으니 뿌리만 적는다(own): 자리 수만큼 git을 띄우지 않는다
  // 맥락 창이 새로 열렸으면(압축·비우기) 고칠 때 실은 기록을 비운다: 실은 글이 창에서 빠졌으니 같은 파일도 다시 싣는다
  if (session && C.freshStarts.includes(f.source)) writeFileSync(touchedPath(), "");
  if (session) work({ t: "started", at: new Clock().toISOString(), root, dirty: gitChanged(), others: Object.fromEntries(foreignPlaces().map((p) => [p.root, gitChanged(p.root)])), own: devicePlaces().filter((p) => p.project === C.project).map((p) => p.root) });
  // 세션을 연 폴더를 상태에 적는다(처음 한 번): 뒤의 훅이 지금 폴더(cwd)가 아니라 연 폴더로 폴더 주입자를 읽는다
  if (session) { const st = loadState(), next = openedState(st, openedFolder(sessionConfigOf(env[C.sessionConfigEnv]), f.cwd), myPlaces()); if (next !== st) saveState(next); }
  // 세션 설정이 틀렸거나 세션 프로젝트를 고르지 못했으면 시작 글에 알린다(조용히 건너뛰지 않는다)
  const others = session ? otherPlaces() : null;
  const told = [sessionConfigNotice(sessionConfigNow(allPlaces), C.sessionConfigEnv), others?.kind === "unknown" && others.skipped ? "이 세션은 다른 자리를 보지 않아요(끝낼 때 남의 자리에 남긴 것을 잡지 않아요): " + others.why + "." : undefined, sessionContext(loadState(), pickProject(injected(openedCwdOf(f)))).notice, C.execution ? undefined : oldHomeNotice(env, homedir(), existsSync)].filter(Boolean).map((text) => ({ kind: "context", text }));
  const lost = await send([stamp({ kind: "session.started", rules: x.rules, index: x.index, chars: x.chars, start: startOf, commit: C.commit, ...(keptEntry() ? { entry: "kept" } : {}), ...(relay.trace ? { trace: relay.trace, parent: relay.parent } : {}), ...(fits(C.shape.model, input.model) ? { model: input.model } : {}) })]);
  // 재기를 못 보내면 조용히 쌓지 않고 세션 시작에 한 번 알린다(2026-11-06: 클라우드 네트워크 정책이 막아 임시 폴더에만 쌓였다가 컨테이너와 사라졌다)
  if (lost) told.push({ kind: "context", text: "재기: " + C.metrics.host + "로 보내지 못했어요(" + lost.error + "). 못 보낸 " + lost.queued + "개는 이 기기 임시 폴더에만 있어요" + (lost.dropped ? "(상한 " + C.spool.maxBytes / 1e6 + "MB를 넘어 오래된 " + lost.dropped + "개는 버렸어요)" : "") + ". 클라우드 세션이면 사람에게 한 번 말해요: 이 환경의 허용 도메인에 " + C.metrics.host.replace(/^https?:\\/\\//, "").replace(/\\/.*$/, "") + "를 더해요." });
  return mergeResults(told);
}
async function tool(f) {
  const ids = openedOf(f.shell);
  if (!ids.length) return;
  const revs = revsIn(copies());
  for (const rule of ids) work({ t: "opened", at: new Clock().toISOString(), rule });
  await send(ids.map((rule) => stamp({ kind: "rule.opened", rule, ...(revs[rule] ? { rev: revs[rule] } : {}) })));
}
// 이 훅이 든 턴(하네스가 준 턴 id가 있을 때): 턴 끝의 trace와 같아 재기 싱크에서 한 턴으로 묶인다
const turnTrace = () => { const t = [input.prompt_id, input.turn_id].find((x) => fits(C.shape.token, x)); return t ? { trace: t, parent: t } : {}; };
async function stop() {
  // 하네스 기록(Claude transcript, Codex rollout)을 그 하네스 어댑터(HARNESS_HOOKS의 turnLog)가 계약 TurnLog로 읽고, 재기는 그것만 본다
  const text = typeof input.transcript_path === "string" ? read(input.transcript_path) : null;
  const turnId = [input.prompt_id, input.turn_id].find((x) => fits(C.shape.token, x));
  const log = text === null ? null : HARNESS_HOOKS[harness].turnLog(text.split("\\n"), turnId);
  if (!log) return;
  const t = turnOf(log, C.shape);
  // 턴 하나가 trace 하나: 턴 끝($ai_trace) 아래 모델 호출($ai_generation)과 도구 호출($ai_span)
  const trace = turnId ?? uuid();
  await send([stamp({ kind: "turn.ended", trace, calls: t.calls, tools: t.tools, tokens: t.tokens, ...(Object.keys(t.context).length ? { context: t.context } : {}), ...(Object.keys(t.grew).length ? { grew: t.grew } : {}), ...(turnId ? { turn: turnId } : {}), ...(fits(C.shape.model, t.model) ? { model: t.model } : {}), ...(fits(C.shape.version, t.version) ? { agentVersion: t.version } : {}) }), ...turnDraftsOf(log, trace, C.shape).map((d) => stamp(d))]);
}
// 파일을 고친 뒤: 코드 파일을 이 세션에서 처음 고쳤으면 그 파일이 구현하는 의도의 전문을 싣고(touch), 그 파일에 닿는 시험이 있으면 올리기 전에 돌릴 명령을 한 번 싣는다(guardHint)
// 고친(고칠) 파일들: 도구 입력 모양은 하네스 번역(hook-io)이 사실로 읽었다
// 결과를 하네스 출력으로(고른 하네스의 번역). 지킴은 결과(HookResult)만 돌려준다
const answer = (moment, result) => { const o = H.outputOf(moment, result); if (o) say(o); };
function edit(f) {
  return mergeResults((f.edits ?? []).flatMap((file) => editOne(file) ?? []));
}
function editOne(f) {
  const r = relative(root, isAbsolute(f) ? f : join(root, f));
  if (!r || r.startsWith("..") || isAbsolute(r)) return;
  const rel = r.split(sep).join("/");
  return [touch(rel), guardHint(rel)].filter(Boolean);
}
// 고칠 때 싣기: 표시가 있으면 그 의도의 전문, 없으면 맥락 창에 한 번 표시를 달라는 한 줄. 같은 파일은 맥락 창에 한 번만(압축·비우기 뒤엔 다시, start가 비운다)
const touchedPath = () => workPath().replace(/\\.jsonl$/, ".touched");
function touch(rel) {
  if (!C.code.roots.some((d) => d === "." || rel.startsWith(d.replace(/\\/$/, "") + "/")) || !C.code.exts.some((x) => rel.endsWith(x))) return;
  const seen = new Set((read(touchedPath()) ?? "").split("\\n").filter(Boolean));
  if (seen.has(rel)) return;
  const intents = copyFiles().flatMap((p) => parseIntents(read(at(p)) ?? "").intents);
  let ctx = touchedIntentsOf(read(at(rel)) ?? "", intents, C.show, C.touchMax);
  const mark = ctx ? rel : "#unmarked";
  if (!ctx) {
    if (seen.has(mark)) { appendFileSync(touchedPath(), rel + "\\n"); return; }
    ctx = "\`" + rel + "\`에 \`@intent\` 표시가 없어요. 이 코드가 구현하는 원칙·스펙·규칙(지시 글의 색인)을 \`" + C.show + " <id>\`로 읽고 지키는지 본 뒤, 주석에 \`@intent <id>@<판>\`을 달아요. 지켜야 할 사실인데 맞는 행이 없으면 원천 스펙에 행을 더해요. (이 알림은 맥락 창에 한 번이에요)";
  }
  appendFileSync(touchedPath(), [rel, mark].join("\\n") + "\\n");
  return { kind: "context", text: ctx };
}
// 끝 판정(guard·paths·end·said, session.mjs fold)은 stop_hook_active(again)로 건너뛰지 않는다: 같은 까닭으로 다시 막는 고리는 판정마다 남긴 표시(돌린 목록 비우기·leaked·end-blocked·nudged·asked)가 막는다.
// 건너뛰면 남의 훅이 첫 끝을 막은 뒤 생긴 일을 아무도 보지 않는다(2026-11-17 그 훅의 주인과 합의)
// 고친 파일에 닿는 시험(같은 이름 시험·@guards 시험)과 올리기 전에 돌릴 명령을 맥락 창에 한 번(같은 시험 묶음은 다시 싣지 않는다, start가 비운다). 시험은 돌리지 않는다(domain/guard)
// @guards 시험 목록은 세션에 한 번 git grep으로 읽어 세션 기록 옆에 둔다(고칠 때마다 git을 띄우지 않는다)
const guardListPath = () => workPath().replace(/\\.jsonl$/, ".guards");
function guardTests() {
  const kept = read(guardListPath());
  if (kept !== null) { try { return JSON.parse(kept); } catch {} }
  let listed = "";
  try { listed = execFileSync("git", ["grep", "-l", "-e", "@guards", "--", "."], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch {}
  const tests = listed.split("\\n").filter((f) => /\\.(test|spec)\\.[cm]?[jt]sx?$/.test(f)).map((file) => ({ file, guards: guardsOf(read(at(file)) ?? "") }));
  try { writeFileSync(guardListPath(), JSON.stringify(tests)); } catch {}
  return tests;
}
function guardHint(rel) {
  if (!C.guards) return;
  const run = C.guards.floor ? null : guardRunOf(C.guards.run, read(at("package.json")));
  if (!C.guards.floor && !run) return;
  const targets = [...new Set([...siblingTestsOf([rel], (f) => read(at(f)) !== null), ...guardTestsFor([rel], guardTests())])].sort();
  if (!targets.length) return;
  const mark = "#guards:" + targets.join(" ");
  if ((read(touchedPath()) ?? "").split("\\n").includes(mark)) return;
  appendFileSync(touchedPath(), mark + "\\n");
  return { kind: "context", text: guardHintOf(rel, targets, C.guards.floor ?? shellCommandOf(run, targets)) };
}
// 예전 판의 훅 표가 턴 끝에 부르는 이름(턴 끝 시험은 걷었다): 아무것도 하지 않는다. @until 2027-01-31 guard 이름 걷기(새 판 받기가 훅 표를 다시 쓴 뒤)
function guard() {}
// 턴 끝: 이번 세션에 바뀐 파일(git, 셸로 고친 것까지)이 경로 규칙에 닿는데 그 규칙이 실리거나 열린 기록이 없으면 한 번 막고 열라고 알린다(규칙마다 세션에 한 번)
// 이 자리의 세션 시작 기준(바뀌어 있던 파일): 자리를 적은 줄이 먼저, 예전 판이 적은 자리 없는 줄은 그다음
function startedOf(lines) { const s = lines.filter((l) => l.t === "started" && Array.isArray(l.dirty)); return s.find((l) => l.root === root) ?? s.find((l) => !l.root); }
const workLines = () => (read(workPath()) ?? "").split("\\n").flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
function gitChanged(dir = root) { try { return changedOfStatus(execFileSync("git", ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); } catch { return []; } }
// 기한 안에서 여러 자리를 함께 본다(끝 훅): 차례로 동기로 돌면 자리가 많을 때(예: 61곳에 4초) 훅 한도를 넘어 끊긴다(2026-12-01 자리 실측: 10초 한도에 ETIMEDOUT).
// ms 안에 답하지 않은 자리는 null(모른다: 짐작하지 않고 그 자리는 넘어간다)
function gitChangedWithin(dirs, ms) {
  return Promise.all(dirs.map((dir) => ms <= 0 ? null : new Promise((done) => {
    let out = "", over = false;
    const finish = (v) => { if (over) return; over = true; clearTimeout(t); done(v); };
    // 기한에 끊고 바로 넘어간다: 자식의 자손이 출력을 쥐고 있어도 닫힘을 기다리지 않는다
    const t = later(() => { try { p.kill("SIGKILL"); } catch {} finish(null); }, ms);
    const p = spawn("git", ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all"], { cwd: dir, stdio: ["ignore", "pipe", "ignore"] });
    p.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    p.on("error", () => finish(null));
    p.on("close", (code) => finish(code === 0 ? changedOfStatus(out) : null));
  })));
}
function ruleFilesIn(dir) { try { return readdirSync(at(dir), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? ruleFilesIn(dir + "/" + e.name) : e.name.endsWith(".md") ? [dir + "/" + e.name] : []); } catch { return []; } }
async function paths(f) {
  if (!session) return;
  const rules = ruleFilesIn(".claude/rules").flatMap((f) => { const t = read(at(f)) ?? ""; const ps = pathsOfRuleFile(t); const id = ruleIdsIn(t)[0]; return ps.length && id ? [{ id, paths: ps }] : []; });
  if (!rules.length) return;
  const lines = (read(workPath()) ?? "").split("\\n").flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
  const before = startedOf(lines)?.dirty ?? [];
  const done = new Set(lines.flatMap((l) => l.t === "opened" || l.t === "leaked" ? [l.rule] : l.t === "loaded" ? ruleIdsIn(read(isAbsolute(l.file) ? l.file : at(l.file)) ?? "").slice(0, 1) : []));
  const miss = unreadPathRules(gitChanged(), before, rules, done);
  if (!miss.length) return;
  // 막음이 곧 샘이다(결정적): 경로 규칙에 닿았는데 실리지도 열리지도 않았다 → 못 찾음(unfound). 돌아보기가 막힌 뒤 열었는지를 가른다
  // 막은 그 순간이 샌 때다(of): 돌아보기가 그 뒤에 실리거나 연 것을 샌 뒤로 가른다
  const now = new Clock().toISOString();
  for (const m of miss) work({ t: "leaked", at: now, rule: m.id, cause: "unfound", of: now });
  const result = { kind: "block", reason: "이번 세션에 고친 파일이 경로 규칙에 닿는데 그 규칙을 읽은 기록이 없어요. 읽고 고친 것이 맞는지 본 뒤 끝내요(규칙마다 한 번만 알려요):\\n" + miss.map((m) => "- " + m.id + " (" + m.file + "): " + C.show.replace("<id>", m.id)).join("\\n") };
  const revs = revsIn(copies());
  await send(miss.map((m) => stamp({ kind: "rule.leaked", rule: m.id, cause: "unfound", ...(revs[m.id] ? { rev: revs[m.id] } : {}) })));
  return result;
}
// 규칙 글이 나중에 실린 때(Claude InstructionsLoaded): 파일 경로·까닭·시각만 적는다
// 규칙 글이 실린 그 순간 rule.loaded를 낸다(돌아보기를 기다리지 않는다: 일하는 세션은 돌아보기를 부르지 않는다)
async function loaded(f) {
  if (f.moment !== "instructions-loaded" || !f.loaded) return;
  const file = f.loaded.file;
  work({ t: "loaded", at: new Clock().toISOString(), file, reason: f.loaded.reason, ...(f.loaded.trigger ? { trigger: f.loaded.trigger } : {}) });
  const rules = [...new Set(ruleIdsIn(read(isAbsolute(file) ? file : at(file)) ?? ""))];
  if (!rules.length) return;
  const revs = revsIn(copies());
  await send(rules.map((rule) => stamp({ kind: "rule.loaded", rule, ...(revs[rule] ? { rev: revs[rule] } : {}) })));
}
// ── 에이전트 ──
function show() {
  const intents = copyFiles().flatMap((p) => parseIntents(read(at(p)) ?? "").intents);
  // --first: 사본의 첫 의도(스스로 시험이 이 자리에 있는 의도로 전문 내기를 본다: 어느 조직의 의도 id도 짐작하지 않는다)
  const id = argv[3] === "--first" ? (intents[0]?.id ?? "") : String(argv[3] ?? "").replace(/@\\d+$/, "");
  const text = id ? intentShowOf(intents, id, C.show) : null;
  if (!text) fail("사본(" + C.intentDir + ")에 없는 의도예요: " + (id || "id를 줘요") + "\\n" + C.show);
  say(text);
}
async function leak() {
  const flag = (name) => { const i = argv.indexOf("--" + name); return i > 0 ? argv[i + 1] : undefined; };
  const rule = String(argv[3] ?? "");
  const rev = revsIn(copies())[rule];
  const r = leakOf({ rule, cause: flag("cause"), at: flag("at"), ref: flag("ref"), fixed: flag("fixed"), fixedAt: flag("fixed-at"), rev }, new Clock().toISOString(), C.shape);
  if (r.error) fail(r.error + "\\n" + C.leak);
  work(r.line);
  await send([stamp(r.draft)]);
  say("샌 규칙을 적었어요: " + rule + (rev ? "@" + rev : "") + " (" + r.line.cause + "). 나중에 몰아서 돌아볼 때 읽어요" + (metricsKey() ? "" : " · 재기(metrics)를 켜지 않았거나 보낼 키가 없어 보내지는 않았어요"));
}
async function review() {
  const file = workPath();
  const r = reviewOf(sinceLastReview(workLinesOf(read(file) ?? "")), (f) => ruleIdsIn(read(isAbsolute(f) ? f : at(f)) ?? ""));
  say(renderReview({ ...r, loaded: r.loaded.map((x) => ({ ...x, file: x.file.startsWith(root + sep) ? relative(root, x.file) : x.file })) }, C.leak));
  await send(askedDrafts(r).map((d) => stamp(d))); // rule.loaded는 실릴 때 loaded 훅이 이미 냈다
  work({ t: "reviewed", at: new Clock().toISOString() });
}
// 저장소 밖(위 폴더)에서 연 세션: 그 하네스의 저장소 훅 파일(하네스 표의 repoHooks)에서 세션 시작 훅을 그대로 돌리고, 훅이 넣었을 글을 낸다
async function bootText(h) {
  let s = {};
  try { s = JSON.parse(read(codeAt(h.repoHooks)) ?? "{}"); } catch {}
  const bare = h.bare;
  const hooks = (s.hooks?.SessionStart ?? []).flatMap((g) => g.hooks ?? []).filter((h) => h.type === "command" && typeof h.command === "string" && !/agent\\.mjs"?\\s+boot\\b/.test(h.command));
  if (!hooks.length) return null;
  const stdin = JSON.stringify({ hook_event_name: "SessionStart", source: "startup", cwd: root, ...(session ? { session_id: session } : {}) });
  const told = [], outer = hookOuterOf(env, globalThis['performance'].timeOrigin);
  // 저장소 위에서 불렀을 때만 하네스가 이 자리 지시 파일을 하나도 읽지 않았다(그때만 다 싣는다). 저장소 안에서 부른 boot는 하네스가 지시 파일을 읽은 세션이다
  // (저장소 안에서 돌린 boot가 "저장소 위에서 떠서"라고 했다)
  const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
  const inside = (() => { const r = relative(real(root), real(globalThis['process'].cwd())); return r === "" || (!r.startsWith("..") && !isAbsolute(r)); })();
  // 하네스가 훅을 돌릴 때와 같은 물결로 돈다(hookWavesOf): 자리 파일을 바꿀 수 있는 훅이 혼자 끝난 뒤 나머지는 함께. 글은 훅을 받은 차례대로 싣는다
  for (const wave of hookWavesOf(hooks.map((h) => h.command))) await Promise.all(wave.map(async (i) => {
    const h = hooks[i], out = (told[i] = []);
    // 제 한도와 바깥 기한(boot를 훅으로 부른 쪽의 것) 가운데 먼저 오는 것까지(hookRunOf). 바깥 기한이 다 됐으면 돌리지 않고 그렇다고 싣는다
    const run = hookRunOf(Number(h.timeout) || 60, outer, Clock.now());
    if (!run) { out.push(JSON.parse(hookSkippedOutput("SessionStart", hookIdOf(h.command))).hookSpecificOutput.additionalContext); return; }
    const t0 = Clock.now();
    const r = await runHookProcess("sh", ["-c", bare(h.command)], { cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root, ...(inside ? {} : { [C.bootEnv]: "1" }), ...run.env } }, stdin, run.ms);
    // 멈춘 훅은 조용히 건너뛰지 않는다: 무엇이 안 됐는지(그 훅이 stderr에 낸 마지막 줄)를 싣는다(실행기가 꾸러미를 못 받아 지시 글을 다시 세우지 않았는데 boot는 아무 말이 없었다)
    if (r.status !== 0) {
      const late = r.status === null && Clock.now() - t0 >= run.ms;
      const why = late ? "기한(" + run.ms + "ms) 안에 끝나지 않았어요" : String(r.stderr ?? "").trim().split("\\n").filter(Boolean).pop() ?? "까닭을 내지 않았어요";
      const line = "세션 시작 훅(" + hookIdOf(h.command) + ")이 " + (r.status === null ? "" : "끝 코드 " + r.status + "로 ") + "멈춰 그 일을 하지 않았어요: " + why;
      stderr.write(line + "\\n");
      out.push(line);
    }
    const text = String(r.stdout ?? "").trim();
    if (!text) return;
    let ctx = text;
    try { const j = JSON.parse(text); ctx = typeof j === "object" && j ? j.hookSpecificOutput?.additionalContext ?? j.systemMessage ?? "" : text; } catch {}
    if (ctx) out.push(ctx);
  }));
  const out = told.flat();
  // 위 폴더에서 연 세션엔 다른 훅도 돌지 않는다: 메모리 옮기기 훅이 있으면 손으로 더하는 길을 알린다. 저장소 안에서 부른 boot의 세션은 그 훅이 도니 알리지 않는다(참일 때만)
  const mirror = !inside && (s.hooks?.PostToolUse ?? []).flatMap((g) => g.hooks ?? []).find((h) => /session\\.mjs"?\\s+mirror\\b/.test(String(h.command ?? "")));
  if (mirror) out.push("이 세션에선 이 저장소의 다른 훅(메모리 옮기기 등)도 돌지 않아요: 다음 세션이 알아야 할 사실은 자기 메모리에 쓰는 것과 함께 node .dna/session/session.mjs remember '<한 줄>'로 원천 메모리에 더해요.");
  return out.join("\\n\\n");
}
// 클라우드 환경의 설정 스크립트가 부른다: 이 저장소 훅을 사용자 설정(기본 ~/.claude/settings.json, --to <파일>)에 옮겨 적어 위 폴더에서 뜬 세션에서도 돌게 한다
// 이 기기의 ${PRODUCT} 자리 목록(기기 ${PRODUCT} 자리/places.json, hoist가 자리마다 더한다): 저장소 안에서 연 세션이 끝낼 때 다른 자리에 남긴 것을 본다. 이 자리와 없어진 폴더는 뺀다
const placesFile = () => C.execution?.version === 2 ? codeAt("places.json") : join(deviceHomeOf(env, homedir(), existsSync), "places.json");
const deviceFile = (rel) => join(deviceHomeOf(env, homedir(), existsSync), rel);
const stateFile = (rel) => join(stateHomeOf(env, homedir(), existsSync), rel);
function devicePlaces() { if (C.execution?.version === 2) return C.execution.places.filter((p) => p.root !== root); try { const j = JSON.parse(read(placesFile()) ?? "[]"); return Array.isArray(j) ? j.filter((p) => p && typeof p.root === "string" && typeof p.project === "string" && p.root !== root && ${JSON.stringify(PLACE_DIRS)}.some((d) => existsSync(join(p.root, d)))) : []; } catch { return []; } }
// 이 기기의 다른 자리 가운데 남의 것(프로젝트가 이 자리와 다르거나 주인을 모르는 것): 시작 기준과 끝 훑기는 여기만 본다.
// 끝 훅은 제 세션(세션 프로젝트 = 이 자리 프로젝트)일 때만 다른 자리를 보고, 그때 막는 것은 프로젝트가 다른 자리뿐이다(endVerdict).
// 그래서 제 프로젝트의 다른 자리(대화마다 생기는 일터 수백~수천 곳)에 git status를 돌려도 판정이 달라지지 않는다: 돌리지 않는다
// 어느 남의 자리를 훑을지는 자리가 준 사실(세션 설정의 쓰기 가둠·자리 목록)로 가른다(otherPlacesOf, 닫힌 경우): 모르면 훑지 않고 시작 글에 한 번 알린다
function otherPlaces() { const raw = devicePlaces().filter((p) => p.project !== C.project); return C.execution?.version === 2 ? { kind: "listed", places: raw } : otherPlacesOf(sessionConfigOf(env[C.sessionConfigEnv]), raw, ${DEVICE_FOREIGN_CAP}, (x) => { try { return realpathSync(x); } catch { return x; } }); }
function foreignPlaces() { const o = otherPlaces(); return o.kind === "unknown" ? [] : o.places; }
function registerPlace() {
  if (C.execution?.version === 2) return;
  // 자리가 쓰기를 가뒀으면 기기 자리 목록에 쓰지 않는다: 다른 세션이 훑을 곳은 그 자리의 가둠이 말한다
  { const r = sessionConfigOf(env[C.sessionConfigEnv]); if (r.kind === "ok" && r.config.confinement) return; }
  let had = [];
  try { const j = JSON.parse(read(placesFile()) ?? "[]"); if (Array.isArray(j)) had = j; } catch {}
  // 자리마다 선언이 가리키는 공간도 적는다: 키만 준 세션 설정이 이 기기의 다른 자리 이름을 공간으로 찾는다. 없어진 자리(치운 worktree)는 뺀다
  const next = [...had.filter((p) => p?.root !== root && typeof p?.root === "string" && existsSync(p.root)), { root, project: C.project, ...(C.id ? { id: C.id } : {}), ...(C.space ? { space: C.space } : {}) }];
  try { mkdirSync(dirname(placesFile()), { recursive: true }); writeFileSync(placesFile(), JSON.stringify(next, null, 2) + "\\n"); } catch (e) { say("이 기기의 자리 목록에 쓰지 못했어요(" + (e?.code ?? e) + "): " + placesFile()); }
  // 한 프로젝트(공간)는 한 이름: 이 기기에서 이름과 공간이 엇갈리면 알린다(키로 프로젝트를 고를 때 막혀요)
  for (const c of placeClashes(next)) say(c);
}
// 기기 디스패처를 기기 ${PRODUCT} 자리에 둔다: 더 높은 판은 두고(판이 섞인 자리들이 저마다 hoist해도 낮은 판이 덮지 않게), 같은 판이면 글이 다를 때만 덮어쓴다
// (같은 판은 같은 글이다: 판 줄을 둔 채 고친 디스패처가 다음 띄움에도 남지 않게). 둔 자리를 돌려준다
function installDevice() {
  if (C.execution) return codeAt("dispatch.mjs");
  const to = deviceFile(C.device.file), had = read(to), rev = deviceRevOf(had);
  if (rev > C.device.rev || (rev === C.device.rev && had === C.device.script)) return to;
  try { mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, C.device.script, { mode: 0o755 }); chmodSync(to, 0o755); }
  catch (e) { fail("기기 디스패처를 두지 못했어요(" + (e?.code ?? e) + "): " + to + ". 기기 ${PRODUCT} 자리는 NEURON_HOME으로 바꿀 수 있어요"); }
  say("기기 디스패처를 뒀어요(판 " + C.device.rev + "): " + to);
  return to;
}
async function installHooks() {
  registerPlace();
  const dispatcher = installDevice();
  // 세션이 쓰면 안 되는 파일(InstallHooksJson.sealed): 이번에 쓰지 않고 둔 것도 늘 넣는다. 하네스 몫은 올리기 구현이 돌려준다
  const sealed = [...(C.hookSuppliers ? [...C.hookSuppliers.suppliers.flatMap((s) => s.files.map((f) => ({ path: f.path, what: "공급자 " + s.id + " 실행/의존 파일" }))), ...[C.supplierRunner, C.agentFile].map((p) => ({ path: codeAt(p), what: "승인한 공급자 결선" }))] : []), { path: placesFile(), what: "이 기기의 ${PRODUCT} 자리 목록" }, { path: dispatcher, what: "기기 디스패처" }], hoisted = [];
  // 어느 하네스에 올릴지는 harnessesOf(순수) 한 곳이 정한다: 세션 설정이 정했으면 그것만 꼭, 아니면 이 기기에서 찾은 것(detectedHarnesses) 모두.
  // 아래는 고른 목록을 돌며 하네스마다 올리기 구현(HOISTERS)을 부르기만 한다(설정이 있는지 모른다)
  const choice = harnessesOf(sessionConfigOf(env[C.sessionConfigEnv]), detectedHarnesses());
  let done = 0;
  for (const h of choice.harnesses) {
    // 세션 설정의 harness는 모양만 본 이름이다: 이 조립에 없는 하네스면 짐작하지 않고 분명히 실패한다
    if (!Object.prototype.hasOwnProperty.call(HARNESS_HOOKS, h)) { if (choice.strict) fail("세션 설정의 하네스(" + h + ")는 이 조립에 없어요(있는 것: " + Object.keys(HARNESS_HOOKS).join("·") + ")"); continue; }
    const r = await HARNESS_HOOKS[h].hoist(dispatcher);
    if (r.ok) { done++; hoisted.push(h); sealed.push(...(r.sealed ?? [])); continue; }
    if (choice.strict) fail("세션 설정의 하네스(" + h + ")에 훅을 올리지 못했어요: " + r.why);
    say(r.why + ": 건너뛰어요");
  }
  if (!done) fail("훅을 옮겨 적지 못했어요(" + (choice.harnesses.join("·") || "찾은 하네스 없음") + "): " + root);
  if (hooksJson) stdout.write(JSON.stringify({ ok: true, harnesses: hoisted, sealed: [...new Map(sealed.map((s) => [s.path, s])).values()], ...(C.hookSuppliers ? { hookSuppliers: { version: C.hookSuppliers.version, ids: C.hookSuppliers.suppliers.map((s) => s.id) } } : {}) }) + "\\n");
  // 지시 글은 여기서 세우지 않는다: 세우는 쪽(자리·클라우드 첫 훅·설정 스크립트)이 dna.mjs prepare를 먼저 한 번 부른다
}
// 하네스마다 훅 올리기 구현 하나: { ok, sealed(세션이 쓰면 안 되는 그 하네스 파일) } 또는 { ok: false, why }. 저마다 제 어댑터가 만든 저장소 훅 파일만 읽는다(다른 하네스 설정에 기대지 않는다)
const repoHooksOf = (file) => { try { const j = JSON.parse(read(codeAt(file)) ?? "null"); return j?.hooks && Object.keys(j.hooks).length ? j : null; } catch { return null; } };
// 하네스 표: 하네스마다 한 줄(domain/harness/<하네스>.ts의 조각이 제 줄을 더한다). 공통 코드는 고른 하네스의 줄만 부르고 하네스 이름을 모른다
${HOOK_LOOP_RUNTIME}
const HARNESS_HOOKS = {};
${assembly().harnesses.scripts.map((h) => h.runtime).join("\n")}
const detectedHarnesses = () => Object.keys(HARNESS_HOOKS).filter((h) => HARNESS_HOOKS[h].found());
// 이 기기에 이 저장소의 원천 키 파일을 둔다(사람 기기에서 연 세션: Claude·Codex). 값은 표준 입력으로 받아 명령 글·세션에 남지 않게
// 세션의 프로젝트(rule:neuron.session-project): 판정은 순수 층(session/domain)이 하고, 여기는 어댑터만 둔다.
// 주입자: 사람·에이전트가 정한 것(use, 세션 상태에 확정), 환경 선언(PROJECT_ENV). 폴더는 아직 주입하지 않는다(켜는 선언이 없으면 예전 그대로).
// 세션 상태: 기기 임시 폴더에 세션마다 파일 하나(저장소 둘이 붙은 스레드는 두 입구가 같은 파일을 본다). 자리: 이 입구가 놓인 저장소 하나(자기 자리만 판정한다)
const statePath = () => (session ? join(tmpdir(), C.sessionDir, sessionStateName(session)) : null);
function loadState() { const p = statePath(); try { const j = p ? JSON.parse(read(p) ?? "null") : null; return j && Array.isArray(j.loaded) ? j : { loaded: [] }; } catch { return { loaded: [] }; } }
function saveState(st) { const p = statePath(); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(st)); }
// 폴더 주입자: 세션을 연 폴더(시작 훅이 상태에 처음 한 번 적은 것, 아직 없으면 세션 시작 훅 입력의 cwd)가 든 자리의 프로젝트
// 연 폴더 후보는 세션 시작 때의 cwd만: 지킴은 사실에서(openedCwdOf), 하네스 배관(디스패처·문)은 하네스 입력에서 읽는다
const injected = (opened) => injectedCandidates({ config: sessionConfigNow(allPlaces), project: env[C.projectEnv] }, loadState(), opened, myPlaces());
const openedCwdOf = (f) => (f.moment === "session-start" ? f.cwd : undefined);
const openedCwdOfInput = () => (input.hook_event_name === "SessionStart" && typeof input.cwd === "string" ? input.cwd : undefined);
const myPlaces = () => [{ root, project: C.project, ...(C.id ? { id: C.id } : {}), ...(C.space ? { space: C.space } : {}) }];
// 프로젝트 id로 프로젝트 이름을 고를 때 보는 자리: 이 자리와 이 기기의 다른 자리(hoist가 적은 것)
const allPlaces = () => [...myPlaces(), ...devicePlaces()];
// 고치려는 파일이 든 표시된 자리(위로 올라가며 처음 만난 자리 표시, contracts/place): 어댑터는 파일이 있나만 보고, 주인·판정은 순수 층(knownPlaces·placeVerdict)이 한다
// 자리 r의 입구(자리 폴더 이름이 판마다 다르다: 새 이름 먼저). 찾지 못하면 이 판이 입구를 두는 자리
const entryAt = (r) => placeFileOf(r, C.placeEntries, existsSync) ?? join(r, C.agentFile);
const markedAround = (file) => { const r = enclosingRoot(file, (d) => d === root || placeFileOf(d, C.placeMarkers, existsSync) !== null); return r && r !== root ? [r] : []; };
// 고치기 직전(PreToolUse: Claude Edit·Write, Codex apply_patch): 이 자리가 세션 프로젝트의 것이 아니면 막고 받은함 요청을 알린다. 프로젝트가 없거나 자리 밖이면 아무것도 하지 않는다
function place(f) {
  for (const file of f.edits ?? []) { const r = placeOne(f, file); if (r) return r; }
}
function placeOne(f, file) {
  const abs = isAbsolute(file) ? file : join(f.cwd ?? root, file);
  const ctx = sessionContext(loadState(), pickProject(injected(openedCwdOf(f))));
  const v = placeVerdict(ctx.state, abs, knownPlaces(myPlaces(), devicePlaces(), markedAround(abs)));
  // 요청하는 명령 모양은 입구가 덧붙인다(판정 층은 입구를 모른다). 주인을 모르는 자리는 판정 글이 할 일을 말한다
  const reason = v.kind === "foreign" ? v.reason + (!v.place.project ? "" : C.ownerCmd ? askOwner(v.place.project) : C.inbox || v.place.root !== root ? "\\n요청: node " + entryAt(v.place.root) + " request \\"<제목>\\" --what \\"<무엇>\\" --why \\"<왜>\\" --done \\"<끝난 기준>\\" --link <이 일의 주소>" : "\\n이 자리 주인은 받은함이 없어요: 사람에게 알려요") : "";
  const origin = v.kind === "foreign" ? projectOriginNote(ctx.state.project ?? "", ctx.from, { config: C.sessionConfigEnv, env: C.projectEnv }) : undefined;
  if (v.kind === "foreign") return { kind: "block", reason: origin ? reason + "\\n" + origin : reason };
  // 제 자리: 처음 고친 자리가 확정한 세션 상태를 적는다(판정이 바꾼 것만, 세션 id가 있을 때). 뒤의 다른 자리 입구가 같은 상태 파일을 읽어 막는다
  if (v.kind === "own" && session && JSON.stringify(v.state) !== JSON.stringify(loadState())) saveState(v.state);
}
// 세션의 프로젝트를 이 자리의 프로젝트로 정한다(첫 일이 확정하고, 확정 뒤 다른 프로젝트는 새 세션에서). 이름은 받지 않고 이 입구의 자리에서 읽어 오타가 끼지 않게 한다
async function use() {
  if (!session) fail("세션 id를 몰라요(하네스가 알려 주지 않았고 NEURON_SESSION도 없어요). 세션 안에서 불러요");
  const want = argv[3];
  if (want && want !== C.project) fail("이 입구는 " + C.project + "의 자리예요. " + want + "의 일이면 그 자리의 입구로 불러요: node <" + want + " 저장소>/" + C.useCmd.replace(/^node /, ""));
  const st = loadState();
  if (!want && st.project) { say("이 세션의 프로젝트: " + st.project + (st.fixed ? "(확정)" : "")); return; }
  const v = startWorkVerdict(st, C.project);
  if (v.kind === "block") fail(v.reason);
  saveState(v.state);
  say("이 세션의 프로젝트를 " + C.project + "로 정했어요. 남의 자리는 읽기만 하고, 바꿀 일은 그 프로젝트에 맡겨요");
  const titles = await received();
  if (titles.length) say(receivedSay(titles));
}
// 작업 요청(rule:neuron.session-project): 남의 세션이 이 자리 주인의 받은함에 일 자체를 넣는다(무엇·왜·끝난 기준·부모 일 링크). 주인 세션이 맥락으로 판단해 한다.
// 키는 세션 프로젝트의 키다: 환경의 원천 키, 없으면 이 기기의 그 프로젝트 키 파일. 막히면(403) 다른 키로 돌지 않고 세션 키에 이 받은함 넣기를 더하라고 알린다(rule:neuron.key-no-fallback)
// 받은함 주소: 원천과 같이 바꿔 받는 환경 변수(자리 창구)를 따른다. 사람에게 보이는 링크는 공개 주소(C.inbox.origin) 그대로
// 보내기(머리글·길)는 원천 길(wire.send)만 안다
const inboxAt = (key) => ({ where: (C.inbox.originEnv && env[C.inbox.originEnv]) || C.inbox.origin, ...(key ? { key } : {}), conf: C.source ?? {} });
const askOwner = (project) => "\\n맡기기: " + C.ownerCmd + " " + project + " 로 주인을 찾아 무엇·왜·끝난 기준을 바로 보내요";
async function request() {
  if (C.ownerCmd) fail("받은함은 새 작업 요청을 받지 않아요(넣지 않았어요)." + askOwner(C.project));
  if (!C.inbox) fail(C.project + "에는 받은함(feedback.inbox)이 없어요: 사람에게 알려요");
  const flag = (n) => { const i = argv.indexOf("--" + n); return i > 2 && typeof argv[i + 1] === "string" ? argv[i + 1] : undefined; };
  const title = argv[3] && !argv[3].startsWith("--") ? argv[3] : undefined;
  const st = sessionContext(loadState(), pickProject(injected()));
  if (!st.project) fail("이 세션의 프로젝트를 몰라요: 제 자리 입구에서 " + C.useCmd + "로 먼저 정해요");
  if (st.project === C.project) fail("이 세션은 " + C.project + "의 일을 해요: 요청하지 않고 그냥 해요");
  const parts = [["무엇", flag("what")], ["왜", flag("why")], ["끝난 기준", flag("done")]];
  const missing = parts.filter(([, v]) => !v || !String(v).trim()).map(([k]) => k);
  if (missing.length) fail("요청에 빠진 것: " + missing.join("·") + ". " + C.requestCmd);
  const r = { title, kind: "request", from: st.project, by: session ? "session " + session : "agent", link: flag("link"), body: parts.map(([k, v]) => k + ": " + v).join("\\n") };
  const bad = reportProblems(r);
  if (bad.length) fail(bad.join("\\n"));
  const row = reportRow(r);
  // 조직에 neuron이 있으면(C.draw) 정본인 neuron 받은함에만 넣는다: 그 길이 없으면 선언의 원천에 넣지 않고 멈춘다. 원천 키는 neuron 없는 조직에서만 본다
  if (C.draw && !drawWrite) fail("요청을 넣지 못했어요: " + NO_DRAW);
  const W = drawWrite ?? wire;
  let res;
  if (drawWrite) res = await drawWrite.send(drawWrite.addCall(C.inbox.id, row, true), hookWait(15000));
  else {
    const sk = sourceKeyFor(sessionConfigNow(allPlaces), st.project, C.inbox.keyEnv, env, () => (C.keyFileOf ? read(deviceFile(C.keyFileOf.replace("<project>", st.project))) : undefined));
    if (sk.kind === "bad") fail("요청을 넣지 못했어요: " + sk.reason);
    res = await wire.send(inboxAt(sk.kind === "key" ? sk.key : ""), wire.addCall(C.inbox.id, row, true), hookWait(15000));
  }
  if (res.unreached) fail("요청을 넣지 못했어요(" + res.error + ")");
  if (res.refused) fail("요청을 넣지 못했어요(" + res.error + "): " + st.project + "의 키에 " + C.project + " 받은함(" + C.inbox.id + ") 넣기가 없어요. 다른 키로 돌지 않고 사람에게 그 권한을 더해 달라고 알려요");
  if (res.error) fail("요청을 넣지 못했어요(" + res.error + " " + (res.text ?? "").slice(0, 200) + ")");
  const id = W.addedOf(res.json ?? {});
  say(C.project + " 받은함에 작업 요청을 넣었어요" + (id ? "(행 " + id + ")" : "") + ". 이 일의 작업 기록에 요청 링크를 남겨요: " + wire.docLink(C.inbox.origin, id ?? C.inbox.id));
}
// 끝낼 때(Claude Stop): 이 자리가 남의 자리인데 이 세션에 새로 바뀐 것이 남았으면 한 번 막는다(고치기 직전 훅을 지나지 않는 셸 고치기까지). 시작 기준이 없으면 짐작하지 않고 넘어간다
async function end(f) {
  if (!session) return;
  const ctx = sessionContext(loadState(), pickProject(injected(openedCwdOf(f))));
  if (!ctx.state.project) return;
  const lines = workLines();
  const base = lines.find((l) => l.t === "started" && l.root === root && Array.isArray(l.dirty));
  if (!base || lines.some((l) => l.t === "end-blocked" && l.root === root)) return;
  // 남의 세션이면 이 자리에 바뀐 것을, 제 세션이면 이 기기의 다른 자리(시작 때 기준을 둔 곳)에 바뀐 것을 본다: 어느 길(편집 도구·셸)로 썼든 결과로 잡는다
  const mine = ctx.state.project === C.project;
  // 훑는 곳은 남의 자리(foreignPlaces)뿐이다: 막는 판정(endVerdict)이 남의 자리에 남은 것만 막으니, 제 프로젝트의 다른 자리는 훑어도 결과가 같다.
  // 판정에는 시작 때 있던 자리 전부(others: 기준을 둔 남의 자리 + 뿌리만 적어 둔 제 프로젝트 자리)를 넘긴다: 바뀐 길이 어느 자리 것인지(안쪽 자리 우선)는 전과 같이 가른다
  const own = Array.isArray(base.own) ? base.own : [];
  const others = mine ? devicePlaces().filter((p) => Array.isArray(base.others?.[p.root]) || own.includes(p.root)) : [];
  const scanned = mine ? foreignPlaces().filter((p) => Array.isArray(base.others?.[p.root])) : [];
  const seen = mine ? await gitChangedWithin(scanned.map((p) => p.root), hookWait(10000)) : [];
  const changed = mine ? scanned.flatMap((p, i) => (seen[i] ?? []).filter((f) => !base.others[p.root].includes(f)).map((f) => join(p.root, f))) : gitChanged().filter((f) => !base.dirty.includes(f)).map((f) => join(root, f));
  if (mine && !changed.length) return;
  const v = endVerdict(ctx.state, changed, mine ? others : myPlaces());
  if (v.kind !== "block") return;
  work({ t: "end-blocked", at: new Clock().toISOString(), root });
  const entry = entryAt(mine ? others.find((p) => changed.some((f) => f.startsWith(p.root + "/")))?.root ?? root : root);
  const origin = projectOriginNote(ctx.state.project, ctx.from, { config: C.sessionConfigEnv, env: C.projectEnv });
  return { kind: "block", reason: v.reasons.join("\\n") + (origin ? "\\n" + origin : "") + (C.ownerCmd ? askOwner(mine ? "<프로젝트>" : C.project) : mine || C.inbox ? "\\n요청: node " + entry + " request \\"<제목>\\" --what \\"<무엇>\\" --why \\"<왜>\\" --done \\"<끝난 기준>\\" --link <이 일의 주소>" : "") };
}
// 끝낼 때(Stop): 세션을 띄운 자리가 사람 말 파일(세션 설정 said)을 주었으면, 그 파일에 든 대화마다 사람 글 가운데 판정이 없는 후보를 한 번 알린다(contracts/said).
// 전화망은 부르지 않는다: 대화의 글과 사람 번호는 그 주인인 자리가 준 사실이다. 칸이 없으면 돌리지 않고, 파일이 없거나 줄 모양이 틀리면 짐작하지 않고 던진다(hook.ran crashed로 남는다)
// 한 글은 한 번만 알린다. 알린 차례는 이 기기의 판정 파일과 said.nudged(\`대화#차례\`만, 본문 없음)에 남는다
function said(f) {
  const cfg = sessionConfigOf(env[C.sessionConfigEnv]);
  const d = cfg.kind === "ok" ? cfg.config.said : undefined;
  if (!d) return;
  const text = read(d.file);
  if (text === null) throw new Error("사람 말 파일(세션 설정 said.file)이 없어요: " + d.file);
  const lines = saidLinesOf(text);
  if (lines.kind === "bad") throw new Error("사람 말 파일(" + d.file + ")의 모양이 틀렸어요: " + lines.reason);
  // 판2는 현재 대화의 모든 미처리 후보를 첫 Stop부터 본다. 시도 시작 전 글도 포함하며 로컬 알림/판정만 시도별이다.
  // 판1/기존 기기가 사람 말을 보기 시작한 때: 없으면(켜는 날, 판정 폴더가 지워진 뒤) 지금으로 두고 이번 끝에는 알리지 않는다(옛 글이 한꺼번에 올라오지 않게)
  const sinceFile = stateFile(SAID_DIR + "/" + SAID_SINCE_FILE);
  const since = C.execution?.version === 2 ? undefined : read(sinceFile)?.trim();
  // 쓰지 못하면 삼키지 않고 던진다: 삼키면 이 기기의 끝 훅이 매번 "처음"이라 영영 조용한데 잘 도는 것과 구별되지 않는다. 던지면 hook.ran crashed(judge)로 남고 세션에도 알린다(조정 차례 22)
  if (C.execution?.version !== 2 && (!since || Number.isNaN(Date.parse(since)))) { mkdirSync(dirname(sinceFile), { recursive: true }); writeFileSync(sinceFile, new Clock().toISOString() + "\\n"); return; }
  const reasons = [];
  for (const conv of [...new Set(lines.messages.map((m) => m.conv))]) {
    const file = stateFile(SAID_DIR + "/" + conv + ".json");
    const local = saidLocalOf(read(file));
    const seqs = saidToNudge(saidOpen({ conv, owner: d.owner, messages: lines.messages.filter((m) => m.conv === conv), local, cue: true, since }), local);
    if (!seqs.length) continue;
    // 알린 표시가 다시 막지 않게 하는 고리 막기다. 표시를 못 쓰면 다시 부른 끝내기(again)에선 막지 않는다(표시 없이 막으면 끝없이 막는다)
    try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify({ settled: local.settled, nudged: [...new Set([...local.nudged, ...seqs])] })); } catch { if (f.again) continue; }
    queue(seqs.map((s) => stamp({ kind: "said.nudged", said: conv + "#" + s })));
    reasons.push(saidNudgeText(conv, seqs, ${JSON.stringify(NEURON_CLI)}));
  }
  if (reasons.length) return { kind: "block", reason: reasons.join("\\n") };
}
// 끝낼 때(Stop): 이 세션이 시작한 뒤 이 자리에 커밋했으면 한 번 "남길 배움?"을 묻는다(선반 배움). 배움이 있었나는 딱 갈리지 않아 막아 세우지 않고 세션에 한 번만 묻는다.
// 커밋은 이 갈래의 첫 부모 줄에서 시작 뒤 커밋 시각인 합치기 아닌 것만 센다(받은 main의 커밋은 합치기 너머라 세지 않는다). 시작 기준이 없거나 git을 못 읽으면 짐작하지 않고 넘어간다
// @intent principle:code.decisive-checks@1
async function learn() {
  if (!session) return;
  const reasons = [askReport(), askLearn()].filter(Boolean);
  if (reasons.length) return { kind: "block", reason: reasons.join("\\n") };
}
// 이 세션이 지시 글 재기를 돌렸으면(명령이 적은 eval 줄) 과정과 결과를 사람에게 보고했나 묻는다. 물은 뒤 새로 돌렸을 때만 다시 묻는다.
// 보냈는지는 여기서 알 수 없어(전화망을 부르지 않는다) 확인하지 않고 묻기만 한다
function askReport() {
  const lines = workLines();
  const ran = lines.slice(lines.map((l) => l.t).lastIndexOf("report-asked") + 1).filter((l) => l.t === "eval");
  if (!ran.length) return;
  work({ t: "report-asked", at: new Clock().toISOString() });
  return "이 세션에서 돈을 쓰는 재기를 " + ran.length + "번 돌렸어요(" + [...new Set(ran.map((l) => l.about + ", " + l.model))].join(" / ") + "). 물음 하나가 끝났으면 " + ${JSON.stringify(ORG.people.approver)} + "에게 보고 하나를 보내요: 무엇을 정하려 했나, 어떻게 돌렸나(모델·견준 것·번 수), 결과, 그래서 무엇을 하나, 쓴 돈. 이미 보냈으면 그대로 끝내고, 물음이 아직 안 끝났으면 보고가 남았다고 작업 기록에 적어요";
}
function askLearn() {
  const lines = workLines();
  const base = lines.find((l) => l.t === "started" && l.root === root && typeof l.at === "string");
  if (!base || lines.some((l) => l.t === "learn-asked" && l.root === root)) return;
  let made = "";
  try { made = execFileSync("git", ["log", "--first-parent", "--no-merges", "--since=" + base.at, "--format=%H", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: hookWait(5000) }).trim(); } catch { return; }
  if (!made) return;
  work({ t: "learn-asked", at: new Clock().toISOString(), root });
  return '이 세션에서 커밋했어요. 다른 에이전트도 다시 겪을 배움(증상과 원인, 다음에 열 때)이 있으면 끝내기 전에 한 줄 남겨요: ${NEURON_CLI} learn add "<무엇>" --open "<열 때: 증상 / 짓는 일>" --tags <낱말,…> --basis <PR·문서 주소>(낱말은 ${NEURON_CLI} learn words). 선반에 있던 배움을 못 보고 다시 겪었으면 ${NEURON_CLI} learn missed <행 id> --why "<까닭>"으로 남겨요. 없으면 그대로 끝내요(세션에 한 번 물어요)';
}
// 받은 작업 요청(이 자리 주인 받은함의 새 작업 요청): 세션 프로젝트가 이 자리일 때만 읽는다. 못 읽으면 조용히 비운다(시작을 막지 않는다)
async function received() {
  if (!C.inbox) return [];
  const where = { [FEEDBACK_FIELDS.kind]: FEEDBACK_KINDS.request, [FEEDBACK_FIELDS.state]: FEEDBACK_STATES.new };
  // 확인표가 있으면 정본인 neuron에서만 읽는다(지금 원천으로 돌아가 읽지 않는다). 못 읽으면 조용히 비운다: 받은함은 알림일 뿐이라 시작을 막지 않는다
  if (drawRead?.ready) {
    try {
      const n = await drawRead.send(drawRead.rowsCall(C.inbox.id, where), Math.min(NEURON_READ_MS, hookWait(8000)));
      return ((n.error ? null : drawRead.rowsOf(n.json)) ?? []).map((x) => x.title);
    } catch { return []; }
  }
  // 조직에 neuron이 있으면 선언의 원천으로 읽지 않는다(그 길이 없으면 받은 요청을 싣지 않는다)
  if (C.draw) return [];
  const sk = sourceKeyFor(sessionConfigNow(allPlaces), C.project, C.inbox.keyEnv, env, () => (C.keyFile ? read(deviceFile(C.keyFile)) : undefined));
  if (sk.kind === "bad") return [];
  const key = sk.kind === "key" ? sk.key : "";
  try {
    const r = await wire.send(inboxAt(key), wire.rowsCall(C.inbox.id, where), hookWait(8000));
    return r.error ? [] : (wire.rowsOf(r.json) ?? []).map((x) => x.title);
  } catch { return []; }
}
const receivedSay = (titles) => C.project + " 받은함에 새 작업 요청 " + titles.length + "개가 있어요(남의 세션이 맡긴 일): " + titles.slice(0, 5).map((t) => "「" + t + "」").join(", ") + (titles.length > 5 ? " 외" : "") + ". 보기: ${NEURON_CLI} feedback list";
// 세션 열 때(Claude SessionStart): 환경이 이 자리의 프로젝트를 주입했으면 받은 요청을 싣는다
// 문(scope project 훅 앞): 이 자리가 세션 프로젝트이거나 프로젝트가 정해지지 않았으면 뒤 명령을 같은 입력으로 돌리고 그 종료 코드로 끝난다
// 시작 훅 증거(contracts/start-proof): 띄운 쪽이 파일 자리를 주었고 이 자리의 기다리는 시작 훅이 모두 끝까지 돌았을 때만 쓴다.
// 하나라도 실패하면 쓰지 않는다(지난 증거도 건드리지 않는다: 시도마다 새 자리를 주는 것은 띄운 쪽 몫). 반쯤 쓴 파일이 보이지 않게 옆에 쓰고 옮긴다. 쓰다 실패해도 세션을 막지 않는다
// 끝까지 돌지 못했으면 증거 대신 옆 .fail에 못 돈 훅의 이름과 끝 코드만 쓴다(띄운 쪽이 그 시도의 까닭을 바로 보게, contracts/start-proof StartFail)
// 증거를 썼고 띄운 쪽이 답 자리(START_OPEN_ENV)를 주었으면 열쇠를 열었다는 답이 생길 때까지 상한까지 기다린다: 이 호출이 끝나야 하네스가 모델을 부르니 열쇠가 먼저 열린다.
// 답 자리를 주지 않은 띄운 쪽은 답을 쓰지 않으니 기다리지 않는다(contracts/start-proof START_OPEN_ENV)
async function proveStart(h, outs) {
  const p = startProofPath(env[C.startProofEnv]);
  if (!p || !startProofFor(h, HARNESS_TABLE)) return;
  let proved = false;
  try {
    const f = runtimeOf(h, HARNESS_TABLE).factsOf("session-start", input, env);
    const at = new Clock().toISOString();
    const [to, text] = startedToEnd(outs) ? [p, startProofOf({ at, place: root, harness: h, source: f.source, session: f.session, hooks: outs.length })] : [startFailPath(p), startFailOf({ at, harness: h, source: f.source, ends: outs })];
    mkdirSync(dirname(to), { recursive: true });
    const tmp = to + "." + uuid() + ".tmp";
    writeFileSync(tmp, text);
    renameSync(tmp, to);
    proved = to === p;
  } catch {}
  const open = startProofPath(env[C.startOpenEnv]);
  if (!proved || !open) return;
  const until = Clock.now() + C.startOpenWaitMs;
  while (!existsSync(open) && Clock.now() < until) await new Promise((r) => later(r, 50));
}
// 시작 훅 재기: 어느 시작 훅이 끝까지 돌지 못했나(훅 이름과 수만, 명령 글은 싣지 않는다). 증거를 켜기 전에 훅마다 실패율을 보고, 끝 코드로 실패를 밝힐 훅을 가른다
function measureStart(outs, ms) {
  try {
    const failed = outs.filter((o) => o.code !== 0);
    queue([stamp({ kind: "hook.ran", hook: "session-start", verdict: "none", judges: ["place-hooks"], calls: outs.length, failed: failed.length, ...(failed.length ? { hooks: [...new Set(failed.map((o) => o.hook ?? "other"))] } : {}), ms, ...turnTrace() })]);
  } catch {}
}
// 끝 훅 재기: 세션 끝 한 번에 이 자리의 끝 훅 몇이 막았고 어느 훅이 막았나, 이어 가는 끝(again)이었나(훅 이름만, 까닭 글은 싣지 않는다).
// 판정마다 제 줄(ran)도 있지만 남의 훅(원천의 훅 등)은 그 줄이 없어, 같은 까닭으로 되풀이해 막는지는 이 줄로 본다(2026-11-17)
async function measureStop(outs, ms) {
  try {
    const blocked = blockedHooks(outs);
    let again = false;
    try { again = runtimeOf(argv[3], HARNESS_TABLE).factsOf("stop", input, env).again === true; } catch {}
    await send([stamp({ kind: "hook.ran", hook: "stop", verdict: "none", judges: ["place-hooks"], calls: outs.length, ...(blocked.length ? { blocked } : {}), ...(again ? { again } : {}), ms, ...turnTrace() })]);
  } catch {}
}
// 훅 판정 재기(hook.judged, 걸음 6b 나란히): 이 때에 돈 훅들을 옛 표(돈 그대로)와 새 표(그림자 표의 항목)로 판정해 둘을 함께 쌓는다. 새 표는 판정만 하고 막지 않는다.
// 판정 훅이 없는 때·그림자 표가 없는 자리(입구 없는 자리, 이 판 앞에 세운 자리)는 쌓지 않는다. 입력은 지문만 싣는다(내용 없음). 재다 실패해도 세션을 막지 않는다
function measureJudged(hz, event, outs) {
  try {
    const t = read(codeAt(C.hookShadow));
    if (!t) return;
    const j = judgedOf(outs.map((o) => ({ hook: o.hook, blocked: blockOf(o) !== null })), JSON.parse(t));
    if (!j) return;
    const moment = j.moments.length === 1 ? j.moments[0] : event === hz.stopEvent ? "stop" : event === hz.startEvent ? "session-start" : "other";
    queue([stamp({ kind: "hook.judged", hook: C.shape.types.hook.of.includes(moment) ? moment : "other", print: inputPrintOf(JSON.stringify(input ?? null)), verdict: j.verdict, shadow: j.shadow, judges: j.judges, calls: outs.length, ...(j.blocked.length ? { blocked: j.blocked } : {}), ...(j.differ.length ? { differHooks: j.differ } : {}), ...(j.dropped.length ? { droppedBlocks: j.dropped } : {}), ...turnTrace() })]);
  } catch {}
}
// 시작 글의 낭비(contracts/start-waste): 시작 훅을 돌리기 전에 기록 파일을 열어 아래 훅에 자리를 주고(환경 변수), 다 돌린 뒤 합친 글과 기록으로 센다.
// 이 자리가 합친 글을 잰다(자리 여럿이 붙은 세션은 자리마다 하나). 쌓기만 한다(시작이 네트워크를 기다리지 않게): 다음 보내기(턴 끝)가 함께 보낸다. 재다 실패해도 세션을 막지 않는다
// 이어 연 창(resume·fork)에는 이 창에 이미 실은 시작 글 덩이를 다시 싣지 않는다(domain/hook-dispatch windowStartText). 지문은 세션의 작업 기록 옆에 자리마다 파일 하나로 둔다(새 창이면 새로 적는다).
// 세션 id가 없거나 읽고 쓰다 실패하면 그대로 싣는다(덜 싣는 쪽으로 틀리지 않는다)
function windowStart(o) {
  if (!o || !session) return o;
  try {
    const j = JSON.parse(o), add = j?.hookSpecificOutput?.additionalContext;
    if (typeof add !== "string") return o;
    const source = runtimeOf(argv[3], HARNESS_TABLE).factsOf("session-start", input, env).source;
    const file = workPath().replace(/\\.jsonl$/, ".start-seen-" + root.replace(/[^A-Za-z0-9]/g, "_").slice(-80)); // 자리마다: 자리 여럿이 붙은 세션은 자리마다 제 글을 낸다
    const fresh = !source || C.freshStarts.includes(source);
    const r = windowStartText(add, fresh ? [] : (read(file) ?? "").split("\\n").filter(Boolean), fresh);
    writeFileSync(file, r.seen.join("\\n") + "\\n");
    if (!r.text) return null;
    j.hookSpecificOutput.additionalContext = r.text;
    return JSON.stringify(j);
  } catch { return o; }
}
function openLedger() {
  try {
    const p = join(tmpdir(), C.sessionDir, "start-ledger-" + uuid() + ".jsonl");
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, "");
    env[C.startLedgerEnv] = p;
    return p;
  } catch { return null; }
}
function measureWaste(o, ledger) {
  try {
    let text = "";
    try { const j = JSON.parse(o ?? ""); text = typeof j?.hookSpecificOutput?.additionalContext === "string" ? j.hookSpecificOutput.additionalContext : ""; } catch {}
    const w = startWasteOf(text, read(ledger) ?? "", C.memoryDoc);
    queue([stamp({ kind: "session.start_waste", ...w, ...turnTrace() })]);
  } catch {}
  try { rmSync(ledger, { force: true }); } catch {}
  delete env[C.startLedgerEnv];
}
function owned() {
  const [bin, ...args] = argv.slice(3);
  if (!bin || !loadsHere(loadState(), pickProject(injected(openedCwdOfInput())), C.project)) return;
  const file = bin.includes("/") && !isAbsolute(bin) ? codeAt(bin) : bin;
  const r = spawnSync(file, args, { cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root }, input: JSON.stringify(input), stdio: ["pipe", "inherit", "inherit"] });
  exit(r.status ?? 1);
}
async function inbox(f) {
  if (pickProject(injected(openedCwdOf(f))).project !== C.project && loadState().project !== C.project) return;
  const titles = await received();
  if (titles.length) return { kind: "context", text: receivedSay(titles) };
}
function deviceKey() {
  if (!C.keyFile) fail("이 저장소엔 둘 원천 키가 없어요(원천(intent)이 없거나 키 없이 도는 원천이에요)");
  // 표준 입력도 한 줄 글이라 끝 줄바꿈 하나만 떼고, 값은 읽는 곳과 같은 keyValueOf로 판정한다(자르지 않는다: 못 쓰는 값을 파일에 두지 않는다)
  let raw = "";
  try { raw = readFileSync(0, "utf8").replace(/\\r?\\n$/, ""); } catch {}
  const v = keyValueOf(raw, "표준 입력");
  if (v.kind === "none") fail("키 한 줄을 표준 입력으로 줘요: " + C.keyCmd + " < <키 파일>");
  if (v.kind === "bad") fail(v.reason);
  const to = deviceFile(C.keyFile);
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  writeFileSync(to, v.key + "\\n", { mode: 0o600 });
  chmodSync(to, 0o600);
  say("이 기기에 이 저장소의 원천 키를 뒀어요(값은 보이지 않게): " + to);
}
// 멈춘 훅이 있어도 끝 코드는 0이다: boot는 하네스의 세션 시작 훅으로도 불려, 0이 아니면 하네스가 낸 글(다른 훅의 글·멈춘 까닭)을 싣지 않고 버린다. 멈춘 것은 글과 stderr로 알리고, 막는 판정은 check·selftest가 한다(docs/new-org.md 걸음 3)
async function boot() {
  const t = await bootText(HARNESS_HOOKS[harness]);
  if (t === null) fail("이 저장소에 세션 시작 훅이 없어요: " + root);
  say(t || "세션 시작 훅을 돌렸는데 넣을 글이 없어요");
}
// 훅 한 번(hook.ran): 지킴을 돌려 하네스 출력으로 쓰고, 때·판정 결과·걸린 시간·죽은 곳을 쌓는다(턴 끝은 바로 보내고, 다른 때는 다음 send가). 죽어도 하네스를 막지 않는다
async function ran(name, moment) {
  const r = await judged(name, moment, facts);
  if (r.out) say(r.out);
  // 턴 끝은 보내는 때: 판정마다 제 줄을 그 턴에 보낸다(쌓기만 하면 세션 마지막 턴 끝의 줄은 다음 훅이 없어 기기에 남는다). 자주 도는 다른 때는 쌓기만
  if (moment === "stop") await send(r.line); else queue(r.line);
}
// 지킴 하나를 돌려 하네스 출력 글(out)과 잰 줄(line)을 돌려준다: 혼자 도는 입구(ran)와 자리 입구 안에서 도는 판정(inlineHook)이 같이 쓴다(principle:code.one-implementation)
async function judged(name, moment, f) {
  const t0 = Clock.now();
  let result = { kind: "none" }, crashed, why = "", out = null;
  // 죽은 까닭의 첫 줄을 알림에 싣는다: 까닭 없이 "예외로 멈췄다"만 보이면 받은 세션이 무엇을 볼지 몰라 원인을 짐작으로 제보한다
  try { result = await judge(name, f); } catch (e) { crashed = "judge"; why = String(e?.message ?? e).split("\\n")[0].slice(0, 200); }
  // 판정이 죽으면 막지 않고(지킴의 버그가 일을 멈추지 않게) 지나간 것을 세션에 알린다: 조용히 통과하지 않는다
  // 끝(stop)에 싣는 글은 세션을 다시 잇는다: 같은 지킴이 같은 까닭(원천에 못 닿음 등)으로 끝마다 죽으면 알림이 끝없이 세션을 깨운다(원천 확인표가 막힌 동안 한 세션을 7번 깨웠다). 끝에서는 세션마다 지킴 하나에 한 번만 알리고, 표시를 못 쓰면 알리지 않는다(죽음은 hook.ran crashed로 남는다)
  const quiet = crashed && moment === "stop" && !firstCrashNote(name);
  const shown = crashed && !quiet ? { kind: "context", text: "${PRODUCT} 지킴(" + name + ")이 예외로 멈춰 이번 판정은 막지 않고 지나갔어요" + (why ? "(까닭: " + why + ")" : "") + ". 이 지킴이 볼 것을 직접 확인하고, 되풀이되면 ${PRODUCT}에 알려요(내는 법: ${NEURON_CLI} feedback)" } : result;
  try { out = H.outputOf(moment, shown) || null; } catch { crashed ??= "output"; }
  const verdict = result.kind === "block" ? "block" : result.kind === "context" ? "note" : "none";
  const line = [stamp({ kind: "hook.ran", hook: C.shape.types.hook.of.includes(moment) ? moment : "other", verdict, judges: [name], ms: Clock.now() - t0, ...(crashed ? { crashed } : {}), ...(moment === "stop" && f?.again === true ? { again: true } : {}), ...turnTrace() })];
  return { out, line };
}
// 자리 입구 안에서 도는 판정(훅 하나에 node 하나이던 것: 도구 한 번에 node 5~7개, 2026-12-23 자리 실측): 이 입구 파일을 부르는 이 자리 훅 가운데
// 판정 이름이 JUDGES에 있는 것만 맡는다. 다른 입구·다른 꼴·남의 훅은 맡지 않는다(null → 지금처럼 띄운다). 같은 판정(judged)·같은 사실 번역(H.factsOf)·같은 잰 줄이다.
// 한도가 지나면 끝 코드 없이(null) 끝낸다(띄운 자식을 끊은 것과 같은 끝): 판정은 이 프로세스가 끝날 때 함께 끝난다. 턴 끝의 잰 줄은 쌓아 두고 자리 입구가 한 번에 보낸다(inlineStopped)
let inlineStopped = false;
// 이 프로세스가 뜬 뒤에 세우기가 입구 파일을 바꿨으면 맡지 않는다(띄운 자식이 새 입구를 읽는다): 옛 판인 여기서 시작 줄이 돌면 session.started가 옛 커밋으로 나간다.
// 뜬 때는 프로세스 시각으로 본다: 안에서 파일을 재 두면, 글을 읽고 재기 전에 바뀐 파일을 제 것으로 안다(2026-12-27 CI)
const entryChanged = () => { try { return statSync(argv[1]).ctimeMs > globalThis['performance'].timeOrigin; } catch { return true; } };
function inlineHook(command, dir) {
  const own = inlineHookOf(command, dir, C.placeEntries, Object.keys(JUDGES));
  if (!own || resolve(own.file) !== resolve(argv[1] ?? "") || entryChanged()) return null;
  const moment = ownOf(MODE_MOMENTS, own.mode);
  return (ms) => new Promise((done) => {
    const timer = later(() => done({ code: null, out: "", err: "" }), ms);
    judged(own.mode, moment, H.factsOf(moment, input, env)).then((r) => {
      clearTimeout(timer);
      queue(r.line);
      if (moment === "stop") inlineStopped = true;
      done({ code: 0, out: r.out ?? "", err: "" });
    }, (e) => { clearTimeout(timer); done({ code: 1, out: "", err: String(e?.message ?? e) }); });
  });
}
function firstCrashNote(name) {
  if (!session) return false;
  const p = join(tmpdir(), C.sessionDir, "crash-noted-" + name + "-" + sessionStateName(session));
  try { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, "", { flag: "wx" }); return true; } catch { return false; }
}
// 지킴: 사실을 받아 결과를 돌려준다(없으면 아무것도 아님). 하네스 출력 모양은 모른다
const JUDGES = { start, tool, stop, edit, guard, paths, place, end, inbox, loaded, said, learn };
const judge = async (name, f) => (await ownOf(JUDGES, name)?.(f)) ?? { kind: "none" };
// 입구에서 죽음(판정 밖: 디스패처·자리 훅 돌리기·합치기·문): 하네스를 막지 않되 조용히 넘기지 않는다(principle:code.contain-failure).
// 죽은 곳(entry)을 재고, 기다리는 시작 훅이면 아직 증거를 쓰지 않았을 때 증거 대신 .fail을 남기고(띄운 쪽이 그 시도의 까닭을 본다) 세션에 한 줄 알린다.
// 2026-11-16 전수 점검: catch {}가 삼켜 재기·증거·알림 어디에도 남지 않았다
let proofTried = false, spoke = false;
// 시작의 두 줄 잇기: 두 줄을 함께 띄우는 하네스(splitsAsync, Claude)는 기다리는 시작 훅(먼저 혼자 도는 세우기가 입구·훅 표를 지금 판으로 바꾼다)과
// 따로 도는 시작 훅(session.started를 내는 start 등)을 같은 때에 띄운다. 따로 도는 줄이 바뀌기 전 입구로 돌아, 오래 쉰 일터를 다시 띄우면 시작 사건이 옛 판으로 나갔다.
// 그래서 기다리는 줄이 끝나면 표시를 남기고, 따로 도는 줄은 그 표시(같은 입력·같은 자리의 지문)를 상한까지 기다린 뒤 훅 표를 읽어 띄운다(띄우는 자식은 새 입구를 읽는다)
const startDoneFile = () => join(tmpdir(), "neuron-start-done-" + createHash("sha256").update(resolve(root) + "\\n" + JSON.stringify(input)).digest("hex").slice(0, 24));
const START_DONE_WAIT_MS = 90000; // 기다리는 시작 줄의 한도 안(세우기 60초 + 다른 시작 훅): 넘으면 기다리지 않고 띄운다(지난 모양)
function markStartDone() { try { writeFileSync(startDoneFile(), ""); } catch {} }
async function awaitStartDone() {
  const f = startDoneFile(), outer = hookOuterOf(env, globalThis['performance'].timeOrigin), until = Math.min(Clock.now() + START_DONE_WAIT_MS, outer === null ? Infinity : outer - 15000);
  while (!existsSync(f) && Clock.now() < until) await new Promise((r) => later(r, 100));
  try { rmSync(f, { force: true }); } catch {}
}
async function entryCrashed(e) {
  const hz = mode === ${JSON.stringify(PLACE_HOOKS_MODE)} ? HARNESS_HOOKS[argv[3]] : undefined;
  const starting = !!hz && argv[5] !== "async" && argv[4] === hz.startEvent;
  const moment = starting ? "session-start" : ownOf(MODE_MOMENTS, mode);
  try { queue([stamp({ kind: "hook.ran", hook: moment && C.shape.types.hook.of.includes(moment) ? moment : "other", verdict: "none", judges: [hz ? "place-hooks" : /^[a-z][a-z0-9.-]{0,60}$/.test(mode ?? "") ? mode : "other"], crashed: "entry", ...turnTrace() })]); } catch {}
  if (starting && hz.splitsAsync) markStartDone();
  if (starting && !proofTried) try { await proveStart(argv[3], [{ hook: "place-hooks", code: null }]); } catch {}
  if (starting && !spoke) try { const o = runtimeOf(argv[3], HARNESS_TABLE).outputOf("session-start", { kind: "context", text: "${PRODUCT} 자리 훅이 예외로 멈춰 이 자리(" + C.project + ")의 시작 글을 싣지 못했어요(" + String(e?.message ?? e).split("\\n")[0].slice(0, 200) + "). 세션은 막지 않았어요: 되풀이되면 ${PRODUCT}에 알려요(내는 법: ${NEURON_CLI} feedback)" }); if (o) say(o); } catch {}
}
if (hook) {
  try {
    if (mode === "remind") {} // 판을 받기 전 설정이 불러도 조용히 끝낸다
    else if (mode === "dispatch") await dispatch();
    // 기기 디스패처가 부르는 이 자리 훅: 하네스 표에서 그 하네스의 돌리기 하나만 부르고 결과를 합친다(하네스 이름을 모른다)
    else if (mode === ${JSON.stringify(PLACE_HOOKS_MODE)}) {
      const hz = HARNESS_HOOKS[argv[3]], event = argv[4] ?? "", bg = argv[5] === "async", t0 = Clock.now();
      const starting = !!hz && !bg && event === hz.startEvent;
      const ledger = starting ? openLedger() : null;
      // 저장소 이름은 띄우기 전에 한 번 물어 둔다: 사건을 찍는 자식 입구마다 git을 다시 띄우지 않고 물려받는다(멈춤 한 번에 git 15개)
      if (hz) repoOf();
      if (hz?.splitsAsync && bg && event === hz.startEvent) await awaitStartDone();
      const outs = (await hz?.run(event, bg, inlineHook)) ?? [];
      if (starting && hz.splitsAsync) markStartDone();
      // 증거는 훅 글보다 먼저 쓴다: 하네스가 글을 받아 모델을 움직이기 전에 증거가 있어야 띄운 쪽이 첫 움직임 전에 볼 수 있다
      if (hz && !bg && event === hz.startEvent && startProofFor(argv[3], HARNESS_TABLE)) { const ms = Clock.now() - t0; proofTried = true; await proveStart(argv[3], outs); measureStart(outs, ms); } // 잰 때는 훅만(.open 기다림은 빼고)
      const o = starting ? windowStart(mergeHookOutputs(event, outs)) : mergeHookOutputs(event, outs);
      if (hz && !bg) measureJudged(hz, event, outs); // 끝 재기(send)보다 먼저 쌓아 같은 보내기에 실린다
      if (hz && !bg && event === hz.stopEvent) await measureStop(outs, Clock.now() - t0);
      if (ledger) measureWaste(o, ledger);
      if (o) { spoke = true; say(o); }
      if (inlineStopped) await send([]); // 이 프로세스에서 돈 끝 판정의 잰 줄을 그 턴에 보낸다(ran과 같다)
    }
    else if (mode === "owned") owned();
    else await ran(mode, ownOf(MODE_MOMENTS, mode));
  } catch (e) { await entryCrashed(e); }
  // 턴 끝 말고도 묵은 것은 보낸다: 차오름 신호(metrics.backlog)가 "한동안 못 보냈다"일 때만 울리게
  try { if (spoolDueNow()) await send([]); } catch {}
  exit(0);
}
if (judging) {
  if (!Object.hasOwn(JUDGES, argv[3] ?? "")) fail("지킴: " + Object.keys(JUDGES).join(" | "));
  say(JSON.stringify(await judge(argv[3], facts)));
  exit(0);
}
if (mode === "show") show();
else if (mode === "leak") await leak();
else if (mode === "review") await review();
else if (mode === "boot") await boot();
else if (mode === C.installHooks || mode === C.hoist) await installHooks();
else if (mode === "key") deviceKey();
else if (mode === "use") await use();
else if (mode === "request") await request();
else fail("명령: " + [C.show, C.leak, C.review, C.boot, C.keyCmd].join(" | "));
exit(0);
`;
}

/** 닿는 시험 알리기 설정(끄면 null): 검사 바닥을 선언한 저장소는 그 한 문(같은 입력이면 다시 안 돎)을, 아니면 고른 시험을 붙인 시험 명령을 알린다 */
const guardsConf = (c: NeuronConfig) => (c.guards === false ? null : { run: c.guards?.run ?? null, floor: floorDeclared(c) ? FLOOR_COMMAND : null });

/** 세션 프록시 다시 돌기는 보낼 곳이 있을 때만 */
const C_PROXY = (on: boolean) => (on ? PROXY_RESPAWN : "");

/**
 * 스스로 시험이 show를 돌린 셸 명령으로 넣는 규칙 id: 읽은 규칙으로 세는지만 본다(사본에 없어도 된다).
 * 전문을 내는지는 사본의 첫 의도로 본다(show --first): 예전엔 이 id로 봐서, 메타가 빈 다른 조직의 자리에선 늘 빨갰다(조정 대화 6480ba3499862d705631 차례 1의 18)
 */
const OPENED_PROBE_RULE = "principle:meta.one-source";
/** 의도의 전문(intent/format intentShowOf)에 늘 드는 글: id 다음의 판 표시 */
const SHOW_MARK = "` · 판 ";

export const agentModule: NeuronModule = {
  id: "agent",
  // 의도를 켠 저장소면 선언 없이 켜진다(원클릭): 훅은 하네스 어댑터가 줄 수 있는 사실만큼, 보내기는 재기(metrics)를 켰을 때만
  enabled: (c: NeuronConfig) => !!c.intent,
  // 돌고 있는 neuron 꾸러미 자신의 package.json: 입구가 세션 시작에 지어진 커밋(builtCommitOf)을 낸다
  wants: () => ({ bundled: ["package.json"] }),
  checks: (c) => [
    { id: "agent.requires", title: "하네스에 필요한 것(판·로그인)", probe: "requires", perHarness: true },
    { id: "agent.hoist", title: "사용자 훅 자리에 디스패처", probe: "hoisted", perHarness: true },
    { id: "agent.instructions", title: "boot가 하네스의 지시 파일 모양으로 낸다", probe: "instructions", perHarness: true },
    { id: "agent.session-start", title: "새 세션에서 시작 훅이 돈다", probe: "worklog", perHarness: true, expect: "started" },
    { id: "agent.carried", title: "모델에 보내려던 글에 지시 글과 시작 글이 실린다(받는 곳으로, 로그인·토큰 없이)", probe: "carried", perHarness: true },
    ...hookChecks(agentHooks(c)),
    { id: "agent.opened", title: "show를 돌리면 읽은 규칙으로 센다", probe: "hook", perHarness: true, expect: "opened", hook: { moment: "after-tool", run: `${AGENT_FILE} tool`, facts: { shell: `node ${AGENT_FILE} show ${OPENED_PROBE_RULE}` } } },
    { id: "agent.show", title: "입구 show가 규칙 전문을 낸다(사본의 첫 의도)", probe: "command", command: `node ${AGENT_FILE} show --first`, expect: SHOW_MARK },
  ],
  // 저장소 둘이 붙은 스레드는 환경이 세션 프로젝트를 정해요(없으면 고치기 직전에 use로 정하라고 알려요)
  // 저장소 없는 자리(bare)는 세션 설정의 프로젝트 id가 자리를 정한다(클라우드 세우기가 그 id로 세션 폴더를 세운다). 저장소 자리는 연 폴더가 정하고, 여럿일 때만 이름을 준다
  requires: (c) => [c.bare && c.project.id
    ? { feature: "세션 프로젝트 주입", kind: "value", env: SESSION_CONFIG_ENV, say: `${JSON.stringify({ projectId: c.project.id })} (저장소 없는 자리: 세션 폴더를 이 프로젝트로 세워요)`, places: ["cloud"] }
    : { feature: "세션 프로젝트 주입", kind: "value", env: PROJECT_ENV, optional: true, say: "저장소가 둘 이상 붙은 스레드에서 이 세션이 일할 프로젝트 이름", places: ["cloud"] }],
  contribute(c, f) {
    const run = (mode: string) => `${AGENT_FILE} ${mode}`;
    return {
      // 옛 모양: 하네스는 고르지 않는다(모든 어댑터에 세운다). 남은 칸은 읽지 않으니 지우라고만 알린다
      needs: c.agents ? [{ by: "agent", who: "agent", say: "선언의 agents 칸은 이제 읽지 않아요(하네스는 늘 모두 세워요): 선언에서 지워요" }] : [],
      edits: [
        // 입구는 세울 때 만든다(커밋하지 않는다, 정적 0): 세션 생성기가 prepare로 세운 뒤 hoist가 이 입구를 부른다
        { path: AGENT_FILE, by: "agent", what: "에이전트 입구(show·leak·review)와 재기 훅", executable: true, at: "session" as const, serves: "guard" as const, next: () => agentScript(c, f) },
        ignoreSessionFiles("agent", [AGENT_FILE]),
        ...OLD_AGENT_FILES.map((path) => ({ path, by: "agent", what: `예전 입구(${AGENT_FILE}로 옮김)`, remove: true, next: () => "" })),
      ],
      setup: {
        sections: [{ id: "boot", title: "시작 글이 없을 때", body: `- ${BOOT_SAY}` }],
        // 묻지 않고 부른다: 읽기·기기 기록·이름과 숫자의 재기뿐이다
        allow: AGENT_MODES.map((x) => `node ${AGENT_FILE} ${x}`),
        // scope project 훅의 문: 세션 프로젝트를 아는 것은 이 입구라 문을 낸다(판정은 판정 층 loadsHere, 도식 8e)
        gate: run("owned"),
        // 훅은 때와 바라는 사실만 말하고 늘 다 낸다: 하네스 어댑터가 제가 줄 수 있는 사실의 훅만 단다
        hooks: agentHooks(c),
      },
    };
  },
};

/**
 * 이 모듈이 다는 훅(설정과 스스로 시험 칸이 같은 목록을 쓴다). 조직마다의 판정(docs/new-org.md "깔리는 훅"이 같은 판정을 사람 글로 싣는다):
 * - said(끝낼 때 판정 없는 사람 글)는 전화로 띄운 세션의 대화 글(자리가 세션 설정 said로 준 파일)을 읽는 훅이라 전화망이 없는 조직(org.phone 없음)에는 달지 않는다(돌아도 할 일이 없다)
 * - inbox(세션 열 때 받은 작업 요청)는 전화가 아니라 그 조직 원천의 제보함(선언의 feedback.inbox)을 읽는다: 파일 원천에서도 돌아 제보함을 둔 선언에만 단다
 * (조정 대화 6480ba3499862d705631 차례 17의 59)
 */
function agentHooks(c: NeuronConfig, org: Pick<Org, "phone"> = ORG): Hook[] {
  const run = (mode: string) => `${AGENT_FILE} ${mode}`;
  return [
    { by: "agent", event: "session-start" as const, run: run("start"), async: true, timeoutSec: 15 },
    { by: "agent", event: "after-tool" as const, run: run("tool"), async: true, timeoutSec: 15, needs: ["shell"] as const },
    { by: "agent", event: "stop" as const, run: run("stop"), async: true, timeoutSec: 15 },
    { by: "agent", event: "instructions-loaded" as const, run: run("loaded"), async: true, timeoutSec: 5, needs: ["loaded"] as const },
    // 고친 뒤: 고칠 때 의도와 닿는 시험 싣기. 실을 글을 돌려줘야 하니 기다린다
    // 고치기 직전: 세션 프로젝트가 정해졌고 이 자리가 남의 것이면 막는다(rule:neuron.session-project). 막아야 하니 기다린다
    { by: "agent", judge: "one-project" as const, event: "before-edit" as const, run: run("place"), timeoutSec: 5, needs: ["edits"] as const },
    { by: "agent", judge: "path-rules" as const, event: "after-edit" as const, run: run("edit"), timeoutSec: 5, needs: ["edits"] as const },
    // 안 읽고 고친 경로 규칙: 막아야 하니 기다린다(git 한 번이라 짧다)
    { by: "agent", judge: "path-rules" as const, event: "stop" as const, run: run("paths"), timeoutSec: 10 },
    // 끝낼 때 남의 자리에 바뀐 것이 남았나(rule:neuron.session-project): 막아야 하니 기다린다(git 한 번)
    { by: "agent", judge: "one-project" as const, event: "stop" as const, run: run("end"), timeoutSec: 10 },
    // 끝낼 때 사람 말 파일(세션 설정 said)의 판정 없는 사람 글 후보(contracts/said): 알려야 하니 기다린다(파일 하나 읽기)
    ...(org.phone ? [{ by: "agent", judge: "said" as const, event: "stop" as const, run: run("said"), timeoutSec: 15 }] : []),
    // 끝낼 때 남길 배움 묻기(커밋한 세션에 한 번): 물어야 하니 기다린다(git 한 번)
    ...(org.phone ? [{ by: "agent", judge: "learn" as const, event: "stop" as const, run: run("learn"), timeoutSec: 10 }] : []),
    // 세션 열 때 받은 작업 요청: 주입된 프로젝트가 이 자리일 때만 원천을 한 번 읽는다. 실을 글이라 기다린다
    ...(c.feedback?.inbox ? [{ by: "agent", judge: "inbox" as const, event: "session-start" as const, run: run("inbox"), timeoutSec: 10 }] : []),
  ];
}
