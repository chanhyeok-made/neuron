/**
 * 세션 잇기: 프로젝트 기능(조정 담당·공유 메모리·스레드 목록) 없이 따로 연 세션들이 같은 판을 보게 한다(2026-11-02, 프로젝트가 없는 계정).
 * 상태는 세션이 아니라 원천에 있다: 세션을 열 때 훅이 프로젝트 메모리와 지금 판(하는 일·최근 결과)을 원천에서 받아 넣고,
 * 다음 세션이 다시 물어야 할 사실은 그 자리에서 메모리에 한 줄 더한다. neuron은 원천이 무엇인지 모른다: 주소·길·키 이름만 선언에서 읽는다.
 * 훅 스크립트는 의존성 없이 돈다(새 세션엔 node_modules가 없다). 넣는 글은 상한(SESSION_MAX)까지라 check가 지시 글 크기에 그만큼 센다
 * @intent rule:neuron.source-copy@1 rule:neuron.context-size@1 principle:data.facts-only@3 principle:data.fail-loudly@1
 */
import { assembly, sources } from "../../assembly";
import { isSourceRef } from "../../contracts/source";
import { DECLARATION_FILES, DECLARATION_LABEL } from "../../contracts/declaration";
import { ignoreSessionFiles } from "../domain/session-files";
import { bundleBasis, bundleProblems, DREAM_FOLD_MAX, DREAM_MAX, DREAM_WHY, dreamQueue, dreamSize, foldDue, foldedIds, foldHints, isBundle, liveMemory, MEMORY_CHECKS, MEMORY_FIELDS, MEMORY_FOLD_AT, MEMORY_KINDS, MEMORY_MAX, MEMORY_SCHEMA, MEMORY_STATES, membersOf, memoryAddedAt, memoryDate, memoryFieldsOf, memoryFreshness, memoryIndex, memoryLine, memoryRowsOf, REMEMBER_MAX, rowTag, sameFact, similarFact } from "../../contracts/memory";
import { type NeuronConfig, MEMORY_MIRRORS, mirrorsMemory } from "../domain/config";
import type { ExecutionBinding, Facts } from "../domain/facts";
import type { NeuronModule, Need } from "../domain/module";
import type { Hook } from "../domain/setup";
import { hookChecks } from "../domain/selftest-checks";
import { stateHomeOf, deviceHomeOf, deviceKeyFile, embedFunctions, TAKE_NEW_ENV, embedValues, harnessTableFunctions, harnessTableRuntime, HOOK_WAIT_RUNTIME, keyProbeFunctions, keyProbeRuntime, SESSION_CONFIG_NOW_RUNTIME, PROXY_RESPAWN, wireFunctions, wireRuntime } from "../domain/script";
import { CLAUDE_EVENTS, HOOK_BUDGET_ENV, HOOK_DEADLINE_ENV, HOOK_IO_FUNCTIONS } from "../domain/hook-io";
import { HARNESS_ENV, harnessOf } from "../../contracts/harness";
import { notDatabase, shapeNeeds } from "../domain/source-shape";
import { PART_SCHEMAS } from "../domain/source-schema";
import { NEURON_NAMES, missingNeuron, staleNeuron } from "../domain/update";
import { LAUNCHER_FILE, SESSION_LAUNCHER_FILE } from "../domain/pin";
import { injectedCandidates, openedFolder, envCandidates, folderCandidates, sessionConfigCandidates, loadsHere, openedState, placeOf, pickProject, sessionContext, sessionStateName } from "../../session/domain/verdicts";
import { DEVICE_KEY_COMMAND, PROJECT_ENV, SESSION_DIR } from "../domain/agent-cli";
import { SESSION_CONFIG_ENV, SESSION_CONFIG_FUNCTIONS } from "../../contracts/session-config";
import { NEURON_CLI } from "../../contracts/cli";
import { ORG } from "../../contracts/org";
import { drawRuntime, neuronDrawConf, sourceSecretOf } from "../domain/neuron-draw";
import { type BoxHome, OPEN_PROPOSAL } from "../domain/source-config";
import { START_LEDGER_ENV } from "../../contracts/start-waste";
import { KEY_IDS_ENV, keyIdOf } from "../../contracts/key-ids";
import { callTrailSay, drawFallbackOf, drawFellSay, drawPlan, memoryCopyName, memoryCopyOf, MEMORY_WAIT_MS, NEURON_READ_MS, passingFailure } from "../domain/session-start";
import { agoOf, BLOCKED_LOG, blockedLine, SNAPSHOT_DIR, snapshotSeed } from "../domain/source-snapshot";
import { PLACE_DIR } from "../../contracts/place";
import { PRODUCT } from "../../contracts/neuron-package";

export { MEMORY_MAX, REMEMBER_MAX } from "../../contracts/memory";
export const SESSION_FILE = `${PLACE_DIR}/session/session.mjs`;
/** 지금 판의 상한(글자 수): 넘으면 자르고 원천에서 읽으라고 적는다 */
export const BRIEF_MAX = 2_000;
/** 메모리를 데이터베이스로 옮기는 명령(여러 번 돌려도 같다) */
export const MIGRATE_COMMAND = `node ${SESSION_FILE} migrate`;
export const SESSION_MAX = MEMORY_MAX + BRIEF_MAX + 200;
/** 이 선언에서 세션을 열 때 넣는 글의 상한: 켠 것(메모리·지금 판)만 센다(지금 판이 없는데 그 몫까지 세면 지시 글 크기가 부풀어 빚이 된다, 2026-11-03 한 소비 저장소) */
export const sessionMaxOf = (s: NonNullable<NeuronConfig["session"]>) => (s.memory ? MEMORY_MAX : 0) + (s.brief ? BRIEF_MAX : 0) + 200;
/** 이미 neuron을 쓰는 저장소에 세션 잇기를 켜는 명령 */
export const SESSION_INIT_COMMAND = `${NEURON_CLI} session init`;
export const REMEMBER_COMMAND = `node ${SESSION_FILE} remember "<한 줄>"`;
/** remember가 받는 옵션 모두: 명령 목록과 "모르는 옵션" 답이 같은 글을 쓴다 */
const REMEMBER_USAGE = 'remember [--replaces <행 id>] [--in <묶음 id>] [--checked "<근거>" | --guess] [--distinct] [--tags "<낱말,…>"] "<한 줄>"';
/** 사실 여럿을 묶음 한 줄로 접는 명령(사실은 그대로 쓰는 중) */
export const BUNDLE_COMMAND = `node ${SESSION_FILE} bundle "<요약 한 줄>" <사실 id>…`;

const PATH = /^\/\S*$/;

/**
 * 메모리 원천 검사: 데이터베이스여야 하고(원천 모양 하나), 칸이 명세와 맞고, 색인이 상한 안이어야 한다. 순수.
 * 2026-11-02 메모리만 문서로 만들어졌고 다음 날 원천을 데이터베이스로 옮길 때 빠졌는데 아무 검사도 몰랐다(2026-11-06 결정: 틀어지면 바로 알 수 있어야 한다)
 * @intent rule:neuron.checks-guard@1 rule:neuron.context-size@1
 */
export function memoryNeeds(doc: string, f: Facts): Need[] {
  const d = f.docs?.[doc];
  if (!d) return f.docErrors?.[doc] ? [{ by: "session", who: "agent", say: `메모리 원천(${doc})을 읽지 못했어요(${f.docErrors[doc]})` }] : [];
  const shape = notDatabase("메모리 원천", doc, d);
  if (shape) return [{ by: "session", who: "agent", say: `${shape}: \`${MIGRATE_COMMAND}\`로 옮겨요(글의 목록 줄이 행이 되고, 여러 번 돌려도 같아요. apply가 키가 있으면 스스로 돌려요)`, run: MIGRATE_COMMAND }];
  // 칸이 빠졌으면(새 판이 더한 칸) migrate가 더한다: 여러 번 돌려도 같고, 더하기만 한다
  const out: Need[] = shapeNeeds("session", `메모리 원천(${doc})`, PART_SCHEMAS.memory, d.fields!);
  const idx = memoryIndex(d.body, (d.rows ?? []).map((r) => ({ id: r.id, title: r.title, values: r.values })));
  // 넘침은 빚이다: 사실은 다 쌓여 있고 시작 글에 오래된 줄이 덜 실릴 뿐이라 막지 않고 알린다(꿈꾸기·묶기로 갚는다)
  if (idx.over) out.push({ by: "session", who: "agent", say: `메모리 빚: 색인이 상한 ${MEMORY_MAX}자를 넘었어요(${idx.size}자). 시작 글에 가장 오래된 줄 ${idx.hidden}개가 실리지 않아요(원천엔 그대로 있어요). 사실을 더한 세션이 끝낼 때 제 몫을 접고, 남은 빚은 꿈꾸기가 받아요. \`node ${SESSION_FILE} list\`로 다 보고, 같은 주제의 사실을 \`${BUNDLE_COMMAND}\`로 묶음 한 줄로 접거나(사실은 그대로), 낡은 줄을 \`node ${SESSION_FILE} remember --replaces <행 id> "<합친 한 줄>"\`로 바꿔요` });
  for (const p of bundleProblems((d.rows ?? []).map((r) => ({ id: r.id, title: r.title, values: r.values })))) out.push({ by: "session", who: "agent", say: `메모리 ${p.stale ? "다시 볼 것" : "묶음"}: ${p.say}` });
  return out;
}

export const sessionModule: NeuronModule = {
  id: "session",
  enabled: (c) => !!c.session,
  checks: (c) => [...(c.session?.memory ? [{ id: "session.start-memory", title: "시작 글에 프로젝트 메모리", probe: "boot" as const, perHarness: true, expect: `## 프로젝트 메모리(${c.session.memory.doc})` }] : []), ...hookChecks(sessionHooks(c))],
  problems(c) {
    const s = c.session!;
    const out: string[] = [];
    if (!c.intent) out.push("session은 intent.source(원천 주소·키)로 읽어요: intent가 없어요");
    if (!s.memory && !s.brief) out.push("session에 memory나 brief 중 하나는 있어야 해요");
    if (s.memory && !isSourceRef(s.memory.doc)) out.push("session.memory.doc은 원천 문서 id예요");
    if (s.brief && !PATH.test(s.brief.path)) out.push("session.brief.path는 /로 시작하는 길이에요");
    if (s.mirror !== undefined && !(MEMORY_MIRRORS as readonly unknown[]).includes(s.mirror)) out.push(`session.mirror는 ${MEMORY_MIRRORS.join("·")} 가운데 하나예요(받은 것 ${String(s.mirror)})`);
    return out;
  },
  // 메모리 원천의 모양·칸·행(색인 상한)을 본다. 원천을 읽는 곳은 의도와 같다(intent.source)
  // 검사에만 쓴다(checkOnly): 세션을 세울 때(prepare)는 읽지 않는다. 시작 글의 메모리는 session.mjs start가 쓰는 중인 행만 한 번 받는다
  // (2026-11-15 prepare와 start가 시작마다 메모리를 두 번 받았다. prepare 쪽은 본문까지 다 받아 쓰지도 않았다, 전화 대화 c6dcf89b4f9210df1c0c 차례 10)
  wants: (c) => ({ files: [...DECLARATION_FILES], secrets: ((k) => (k ? [k] : []))(c.intent ? sourceSecretOf(ORG.neuron, c.intent.source.keyEnv) : undefined), ...(c.intent && c.session?.memory ? { docs: [{ source: c.intent.source, ids: [c.session.memory.doc], checkOnly: [c.session.memory.doc] }] } : {}) }),
  contribute(c, f) {
    const s = c.session!;
    const keyEnv = c.intent!.source.keyEnv;
    // 키 없이 도는 원천(keyEnv 없음)은 둘 키가 없다
    const needs: Need[] = !keyEnv || f.secrets[keyEnv] ? [] : [{ by: "session", who: "human" as const, say: `세션이 도는 곳에 이 저장소의 원천 키를 둬요: 저장소마다 나눈 클라우드 환경의 네트워크 시크릿(원천 주소에 Authorization: Bearer <키>, 세션은 키를 못 봐요. ${PRODUCT}의 제보·제안 명령도 이 길로 가요)이나 환경 변수·로컬 셸의 ${keyEnv}. 없으면 세션을 열 때 메모리·지금 판을 받지 못해요` }];
    if (s.memory) needs.push(...memoryNeeds(s.memory.doc, f));
    // 받침에 맞는 조사: 지금 판(받침)이 끝이면 "을", 메모리로 끝나면 "를"
    const what = [s.memory && `${c.project.name}의 프로젝트 메모리(원천 문서 ${s.memory.doc})`, s.brief && "지금 판(하는 일·최근 결과)"].filter(Boolean).join("와 ");
    const body = [
      `세션끼리는 원천으로만 이어져요. 세션을 열면 훅이 ${what}${s.brief ? "을" : "를"} 넣어요.`,
      s.memory && `- 다음 세션이 다시 물어야 할 사실은 알게 된 그 자리에서 \`${REMEMBER_COMMAND}\`로 더해요(${REMEMBER_MAX}자까지, 같은 사실은 더하지 않고 바뀐 사실은 \`--replaces <행 id>\`, 확인한 사실은 \`--checked "<근거>"\`, 짐작은 \`--guess\`). \`[묶음]\` 줄은 \`node ${SESSION_FILE} show <행 id>\`로 펼쳐요. 규칙은 메모리에 두지 않고 원천 문서에 두고, 메모리엔 id·위치만 적어요.`,
      // 주인 아닌 번호의 막힌 쓰기는 지시 글에 적지 않는다: 원천이 막은 까닭(주인 번호)을 remember와 옮기기 훅이 그 자리에서 세션에 낸다. 지시 글 한 문장(약 240바이트)이 이식한 저장소의 AGENTS.override.md를 32KiB 너머로 밀었다(0.643.8)
      // 넘기는 자리는 작업 기록 절이 정한다(원천에 작업 문서 도구가 없으면 PR 본문): 여기서 "원천의 작업 기록"이라 못 박으면 그 절과 어긋난다
      c.worklog && "- 다른 세션에 넘길 일은 대화가 아니라 작업 기록('작업 기록' 절이 말하는 곳)에 남겨요(받는 세션이 그것만 봐요).",
    ].filter(Boolean).join("\n");
    return {
      needs,
      edits: [
        { path: SESSION_FILE, by: "session", what: "세션 잇기 훅(세션을 열 때·메모리 더하기)", executable: true, at: "session" as const, serves: "guard" as const, next: () => sessionScript(c, f.hookExecution?.place, f.hookExecution) },
        ignoreSessionFiles("session", [SESSION_FILE]),
      ],
      setup: { sections: [{ id: "session", title: "세션 잇기", body }], hooks: sessionHooks(c) },
    };
  },
};

// 세션 잇기 훅 스크립트의 글(순수 층이라 글로만 든다: 바깥 이름은 따옴표·globalThis로 적어 층 검사가 이 모듈의 가져오기로 읽지 않게).
// 색인·같은 사실·상한 판정은 contracts/memory.ts의 함수를 그대로 옮겨 쓴다(구현 하나). 원천에 쓰는 길은 제보 어댑터와 같은 원천 공개 API다


/**
 * 전역 문서 주인(neuron)이 세션마다 보는 neuron 제안함(순수): 제안함 모습(원천 종류의 줄이 가른다)과, 집의 부분이면 열린 제안을 고르는 칸 값.
 * 스크립트는 part만 보고 부분이면 행 찾기(wire.rowsCall·rowsOf), 아니면 그 종류 고유의 제안함 길(wire.proposalsCall·openOf)로 묻는다
 */
export function proposalsAsk(kind: string | undefined, home: BoxHome = ORG.home): { ref: string; part: boolean; open: Record<string, string> | null } {
  const box = sources().proposalBoxOf(kind, home);
  return { ref: box.ref, part: box.part, open: box.part ? OPEN_PROPOSAL : null };
}

export function sessionScript(c: NeuronConfig, place?: string, execution?: ExecutionBinding): string {
  const s = c.intent!.source;
  // 키의 이름을 묻는 길은 선언의 원천 종류가 고른다(모르는 종류는 멈춘다)
  const keyAsk = sources().keyProbeOf(s.kind);
  // 원천에 쓰는 요청과 답 읽기도 같은 종류가 고른다(스크립트는 원천의 길·몸·답 모양을 모른다)
  const wireAt = sources().sourceWireOf(s.kind);
  const { memory, brief } = c.session!;
  // 원천 머리 확인: 키 없이 도는 세션(클라우드)에서 원천 문서 하나를 머리 없이 불러 본다. 401·403이면 네트워크 시크릿에 원천 머리가 빠진 것(규칙 사본·제보·제안이 안 된다)
  const probe = c.intent!.docs?.[0]?.doc ?? null;
  const conf = { execution: execution ?? null, origin: s.origin, originEnv: sources().sourceOriginEnv(s), source: s, keyEnv: s.keyEnv ?? null, keyFile: ((n) => (n === null ? null : deviceKeyFile(n)))(sources().keyNameOf(s.kind, c.project.name)), keyCmd: DEVICE_KEY_COMMAND, project: c.project.name, id: c.project.id ?? null, space: c.intent!.space ?? null, projectEnv: PROJECT_ENV, sessionConfigEnv: SESSION_CONFIG_ENV, harnessEnv: HARNESS_ENV, sessionDir: SESSION_DIR, probe, inbox: c.feedback?.inbox ?? null, proposals: c.intent!.owns?.includes("meta") ? proposalsAsk(s.kind) : null, memory: memory ?? null, brief: brief ?? null, startLedgerEnv: START_LEDGER_ENV, draw: neuronDrawConf(ORG.neuron, assembly().phone.env) };
  return `#!/usr/bin/env node
// ${PRODUCT}이 만든다. 고치지 말고 ${DECLARATION_LABEL}의 session을 고쳐 \`${NEURON_CLI} apply\`
// start(Claude SessionStart 훅): 원천에서 프로젝트 메모리 색인과 지금 판을 받아 넣는다. 못 받으면 까닭 한 줄을 넣고 세션은 막지 않는다
// remember [--replaces <행 id>] [--distinct] "<한 줄>": 메모리에 사실 한 줄(행 하나)을 더한다. 같은 사실이 있으면 더하지 않고, 닮은 사실이 있으면 묻는다(--distinct면 다른 사실로 더한다)(상한과 상관없이 쌓는다: 넘침은 싣는 때에 자르고 빚으로 알린다)
// list: 쓰는 중인 색인을 자르지 않고 다 본다 · remember --in <묶음 id> "<한 줄>": 더한 사실을 그 묶음에 넣는다 · bundle "<요약>" <사실 id>…: 사실 여럿을 묶음 한 줄로 접는다(사실은 그대로) · bundle <묶음 id> [--add <id>…] [--remove <id>…] [--title "<요약>"]
// fold(Claude Stop 훅): 이 세션이 더한 사실이 묶이지 않은 채 색인이 물금(MEMORY_FOLD_AT)을 넘었으면 한 번 막고 제 몫을 접으라고 알린다(두 번째엔 보낸다)
// dream [--max <n>]: 몰아서 돌아보기가 작업 흔적과 대조할 메모리 행 차례(읽기만) · confirm <행 id> "<근거>": 대조해 맞은 사실을 확인함으로 · forget <행 id>…: 끝난 사실을 새 줄 없이 대체됨으로(지우지 않는다)
// show <행 id>: 사실은 본문, 묶음은 본문과 그 안 사실들 · migrate: 문서인 메모리를 데이터베이스로 옮기고 빠진 칸을 더한다(여러 번 돌려도 같다) · mirror: Claude 자기 메모리에 쓴 사실을 옮긴다
const { argv, env, exit, stdout, stderr, execPath } = globalThis['process'];
${TAKE_NEW_ENV}
${PROXY_RESPAWN}
const Clock = globalThis['Date'];
const C = ${JSON.stringify(conf)};
const MEMORY_FIELDS = ${JSON.stringify(MEMORY_FIELDS)}, MEMORY_STATES = ${JSON.stringify(MEMORY_STATES)}, MEMORY_CHECKS = ${JSON.stringify(MEMORY_CHECKS)}, MEMORY_KINDS = ${JSON.stringify(MEMORY_KINDS)}, MEMORY_SCHEMA = ${JSON.stringify(MEMORY_SCHEMA)};
const MEMORY_MAX = ${MEMORY_MAX}, MEMORY_FOLD_AT = ${MEMORY_FOLD_AT}, BRIEF_MAX = ${BRIEF_MAX}, REMEMBER_MAX = ${REMEMBER_MAX}, REMEMBER_USAGE = ${JSON.stringify(REMEMBER_USAGE)}, DREAM_MAX = ${DREAM_MAX}, DREAM_FOLD_MAX = ${DREAM_FOLD_MAX}, DREAM_WHY = ${JSON.stringify(DREAM_WHY)};
${embedValues({ CLAUDE_EVENTS, HOOK_DEADLINE_ENV, HOOK_BUDGET_ENV, KEY_IDS_ENV, SNAPSHOT_DIR, BLOCKED_LOG, MEMORY_WAIT_MS, NEURON_READ_MS, NEURON_NAMES })}
${embedFunctions([...HOOK_IO_FUNCTIONS, harnessOf, memoryDate, memoryAddedAt, isBundle, membersOf, memoryFieldsOf, memoryRowsOf, liveMemory, foldedIds, rowTag, memoryLine, memoryFreshness, memoryIndex, foldDue, foldHints, bundleBasis, bundleProblems, dreamQueue, dreamSize, sameFact, similarFact, staleNeuron, missingNeuron, ...SESSION_CONFIG_FUNCTIONS, ...keyProbeFunctions(keyAsk), ...wireFunctions(wireAt), sessionConfigCandidates, injectedCandidates, openedFolder, envCandidates, folderCandidates, openedState, placeOf, sessionStateName, pickProject, sessionContext, loadsHere, stateHomeOf, deviceHomeOf, keyIdOf, snapshotSeed, agoOf, blockedLine, memoryCopyName, memoryCopyOf, passingFailure, callTrailSay, drawPlan, drawFallbackOf, drawFellSay, ...(conf.draw ? sources().neuronRead.functions : []), ...harnessTableFunctions(assembly().harnesses.scripts)])}
${harnessTableRuntime(assembly().harnesses.scripts)}
// 키: 환경 변수, 없으면 이 기기의 키 파일(사람 기기에서 연 세션: Claude·Codex), 둘 다 없으면 키 없이(클라우드면 네트워크 시크릿이 붙인다)
const { existsSync, readFileSync } = await import("node:fs"), { homedir } = await import("node:os");
// 키 없이 도는 원천(keyEnv·keyFile이 null)은 키를 찾지 않는다
const fileKey = () => { if (!C.keyFile) return undefined; try { return readFileSync(deviceHomeOf(env, homedir(), existsSync) + "/" + C.keyFile, "utf8"); } catch { return undefined; } };
// 세션 설정이 이 프로젝트의 원천 키 자리를 말했으면 그것만 본다: 비었으면 키 없이 보내지 않는다(네트워크 시크릿이 다른 키를 붙이면 우회가 된다, rule:neuron.key-no-fallback)
// 이 훅을 부른 하네스의 번역 하나(아래는 어느 모양인지 모른다)
const H = runtimeOf(harnessOf(env[C.harnessEnv], (() => { const r = sessionConfigOf(env[C.sessionConfigEnv]); return r.kind === "ok" ? r.config.harness : undefined; })(), Object.keys(HARNESS_TABLE)), HARNESS_TABLE);
${HOOK_WAIT_RUNTIME}
${wireRuntime(wireAt)}
${drawRuntime(conf.draw ? sources().neuronRead : null)}
${keyProbeRuntime(keyAsk)}
${SESSION_CONFIG_NOW_RUNTIME}
// 프로젝트 id를 준 세션 설정은 그 id를 가리키는 자리로 프로젝트를 고른다: 이 자리와 이 기기의 다른 자리(hoist가 적은 것)
const devicePlacesOf = () => { if (C.execution?.version === 2) return C.execution.places; try { const j = JSON.parse(readFileSync(deviceHomeOf(env, homedir(), existsSync) + "/places.json", "utf8")); return Array.isArray(j) ? j.filter((p) => p && typeof p.project === "string") : []; } catch { return []; } };
const configNow = () => sessionConfigNow(() => [{ project: C.project, ...(C.id ? { id: C.id } : {}), ...(C.space ? { space: C.space } : {}) }, ...devicePlacesOf()]);
const sourceKey = sourceKeyFor(configNow(), C.project, C.keyEnv ?? undefined, env, fileKey);
const key = sourceKey.kind === "key" ? sourceKey.key : undefined;
const cloud = harnessEnvOf(env, HARNESS_TABLE).cloud;
const noKey = "이 기기엔 " + C.keyEnv + "도 키 파일(" + deviceHomeOf(env, homedir(), existsSync) + "/" + C.keyFile + ")도 없어요. 사람에게 이 저장소의 원천 키를 " + C.keyCmd + "로 넣어 달라고 해요(값은 표준 입력으로)";
const origin = (C.originEnv && env[C.originEnv]) || C.origin;
// 원천에 보내는 자리: 키가 환경에 없으면 키 없이 보낸다(클라우드면 세션 환경의 네트워크 시크릿이 원천 주소로 가는 요청에 붙인다, 세션은 키를 보지 못한다).
// 어떤 머리글로 붙이나·어디로 보내나는 원천 길(wire.send)만 안다
const at = () => ({ where: origin, ...(key ? { key } : {}), conf: C.source });
const why = (error) => error + (key ? "" : cloud ? ", " + C.keyEnv + "도 없고 원천 주소의 네트워크 시크릿도 붙지 않았어요" : ", 이 기기에 원천 키가 없어요");
const cut = (t, max, where) => t.length <= max ? t : t.slice(0, max) + "\\n…(" + max + "자에서 잘랐어요. 나머지는 원천 " + where + "에서 읽어요)";
// 메모리 옮기기 훅(mirror)은 따로 돌아 실패가 어디에도 안 보였다(2026-11-06 제보 ad80542b: 색인 상한에 막혀 조용히 빠짐): 훅이면 실패를 에이전트에게 글로 낸다
let hookEvent = null;
const fail = (t) => {
  if (hookEvent) { stdout.write((H.outputOf(hookEvent, { kind: "context", text: "메모리 옮기기: 자기 메모리에 쓴 사실을 원천 메모리(" + (C.memory ? C.memory.doc : "") + ")에 옮기지 못했어요. " + t }) ?? "") + "\\n"); exit(0); }
  stderr.write(t + "\\n"); exit(1);
};
// opt.until(epoch ms): 이 부름이 든 일 전체(메모리의 문서와 모든 쪽)의 기한, opt.trail: 부름마다 걸린 때를 적을 곳(opt.what이 이름)
// opt.w: 지금 원천 대신 보낼 길(neuron 읽기, drawRead). 원천 키의 판정은 지금 원천에만 걸린다
async function call(q, opt = {}) {
  if (!opt.w && sourceKey.kind === "bad") return { error: sourceKey.reason };
  const began = Clock.now();
  const wait = opt.until === undefined ? hookWait(10000) : Math.max(0, Math.min(hookWait(10000), opt.until - began));
  const r = wait > 0 ? await (opt.w ? opt.w.send(q, wait) : wire.send(at(), q, wait)) : { error: "기한이 다 돼 묻지 않았어요", late: true };
  if (opt.trail) opt.trail.push({ what: opt.what ?? "부름", ms: Clock.now() - began, ...(r.error ? { error: r.error } : {}) });
  return r;
}
async function get(q) {
  const r = await call(q);
  if (r.error) return r;
  const text = wire.briefOf(r.json, r.text);
  return text === undefined ? { error: "답의 모양이 달라요" } : { text };
}
// 원천 키가 빠졌나: 빠졌으면 사람에게 할 말, 아니면 null. 키 없이 도는 원천은 묻지 않는다. 클라우드에서 세션 환경이 키를 붙이나는 원천 길이 알아본다(무엇을 어디에 더하나까지)
async function keyMissing() {
  // 조직에 neuron이 있으면 원천 키로 원천을 읽지 않으니 원천 키가 빠졌는지 묻지 않는다
  if (C.draw || key || !C.probe || !wire.keyNeeded()) return null;
  if (!cloud) return noKey + ". 그전엔 이 세션에서 규칙 사본 받기(apply·check)·제보·제안이 안 돼요."; // 사람 기기: 키가 없으면 머리를 붙일 프록시도 없다
  const say = await wire.unkeyedSay(at(), C.probe, hookWait(5000));
  return say && say.missing + "(" + C.keyEnv + "도 없어요). 이 세션에선 규칙 사본 받기(apply·check)·제보·제안이 안 돼요. 사람에게 한 번 말해요: " + say.fix + ".";
}
// 세션 환경이 붙이는 키가 이 저장소 제보함에 쓸 수 있나(클라우드, 키 없이 도는 세션만). check는 CI 키만 보고, 프로젝트 스레드는 프로젝트에 정한 환경의 키를 받아 다른 저장소 키가 붙을 수 있다(2026-11-06 우편함 스레드 제보 403)
async function inboxBlocked() {
  if (C.draw || key || !cloud || !C.inbox) return null;
  const d = await call(wire.docCall(C.inbox));
  if (d.error ? !d.refused : wire.docOf(d.json).editable !== false) return null;
  const me = await call(keyProbe.call);
  return keyProbe.nameOfAnswer(me.json) ?? "이름 모름";
}
// 이 기기의 ${PRODUCT}이 기본 가지보다 낮나(사람 기기만: 클라우드는 늘 새로 받는다). 기본 가지를 짧게 받아(5초) 그 package.json이 건 판과 깔린 판을 맞댄다. git이 없거나 못 받으면 조용히 넘긴다(세션을 막지 않는다)
// 걸린 ${PRODUCT} 꾸러미가 이 기기에 없으면 그 판: 클라우드에서도 본다(설정 스크립트가 깔지 않으면 ${NEURON_CLI}가 조용히 안 돌았다, 2026-11-06)
// 실행기(${LAUNCHER_FILE})가 있는 자리는 실행기가 판을 받아 띄우니 깔지 않아도 되고 낮아도 된다(도식 7c, 2026-11-08 Mac 자리의 세션이 0.97.0이 낮다고 잘못 알림)
// 깔린 ${PRODUCT}을 맞대는 두 검사(없음·낮음)가 함께 쓰는 한 곳: 실행기가 있는 자리면 깔린 꾸러미는 쓰이지 않아 맞댈 것이 없다(null)
async function installedNeuron() {
  const { fileURLToPath } = await import("node:url");
  const root = ${place ? JSON.stringify(place + "/") : 'fileURLToPath(new URL("../..", import.meta.url))'};
  try { readFileSync(root + "${LAUNCHER_FILE}", "utf8"); return null; } catch {}
  let installed = null;
  for (const name of NEURON_NAMES) { try { installed = JSON.parse(readFileSync(root + "node_modules/" + name + "/package.json", "utf8")).version; break; } catch {} }
  return { root, installed };
}
async function neuronAbsent() {
  const local = await installedNeuron();
  if (!local) return null;
  const { root, installed } = local;
  let pkg = null;
  try { pkg = readFileSync(root + "package.json", "utf8"); } catch {}
  return missingNeuron(installed, pkg);
}
async function neuronBehind() {
  if (cloud) return null;
  const local = await installedNeuron();
  if (!local) return null;
  const { root, installed } = local;
  const { execFile } = await import("node:child_process");
  const git = (args, ms) => new Promise((ok) => execFile("git", ["-C", root, ...args], { timeout: ms, env: { ...env, GIT_TERMINAL_PROMPT: "0" } }, (e, out) => ok(e ? null : String(out).trim())));
  if ((await git(["rev-parse", "--show-toplevel"], 2000)) === null) return null;
  const base = (await git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], 2000)) || "origin/main";
  await git(["fetch", "--quiet", "origin", base.slice(base.indexOf("/") + 1)], 5000);
  const s = staleNeuron(installed, await git(["show", base + ":package.json"], 2000));
  return s ? { ...s, base } : null;
}
// 원천에 쓰는 길: 조직에 neuron이 있으면(C.draw) 정본인 neuron에만 쓴다(확인표나 NEURON_KEY). 그 길이 없으면 선언의 원천으로 돌아가지 않고 실패한다(rule:org.source-in-neuron).
// neuron 없는 조직만 선언의 원천에 쓴다. 새 행 id(added)는 쓴 길이 읽는다. 선언의 원천에 쓴 뒤의 읽기는 그 원천에서(draw.wrote)
async function write(name, ...args) {
  if (C.draw && !drawWrite) return { error: NO_DRAW };
  const w = drawWrite, W = w ?? wire;
  const r = await call(W[name](...args), w ? { w } : {});
  if (r.error) return r;
  if (!w) draw.wrote = true;
  return { ...r, added: name === "addCall" ? W.addedOf(r.json ?? {}) : undefined };
}
// 문서 하나를 쓰기와 같은 길에서 읽는다(조직에 neuron이 있으면 neuron만, 없으면 선언의 원천)
async function docNow(id) {
  if (C.draw && !drawRead?.ready) return { error: NO_DRAW };
  const n = drawRead?.ready && !draw.wrote ? drawRead : null, W = n ?? wire;
  const r = await call(W.docCall(id), n ? { w: n } : {});
  return r.error ? r : { ...r, doc: W.docOf(r.json) };
}
/**
 * 메모리: 데이터베이스면 { db, intro, rows(칸 이름 → 값) }, 아직 문서면 { doc, body }.
 * live면 쓰는 중인 행만 원천에 묻는다(where): 시작 글은 쓰는 중인 행만 싣는데 대체된 행까지 받아 왔다(2026-11-15 160행 중 53행, 치명적인 결함으로 다뤘다).
 * 원천이 where를 모르면 다 오고, 거르기는 늘 liveMemory가 한다(받은 것으로 판정이 갈리지 않는다).
 * opt({ until, trail }): 문서와 모든 쪽을 한 기한 안에서만 기다리고 부름마다 걸린 때를 적는다(시작 훅, 쪽이 늘어도 기다림은 늘지 않는다)
 */
async function memoryNow(live, opt = {}) {
  draw.fell = null;
  const plan = drawPlan(drawRead !== null, draw.wrote, Boolean(drawRead?.ready));
  // 조직에 neuron이 있는데 이 문에 그 길이 없으면 선언의 원천으로 읽지 않는다: 까닭을 남기고 실패한다(시작 훅은 이 기기의 사본으로 열거나 분명히 실패한다)
  if (plan.via === "now" && drawRead) { draw.fell = { fallback: plan.fallback ?? "no-access", error: NO_DRAW }; return { error: NO_DRAW }; }
  if (plan.via === "now") return memoryVia(null, live, opt, plan);
  const n = await memoryVia(drawRead, live, { ...opt, until: Math.min(opt.until ?? Infinity, Clock.now() + Math.min(NEURON_READ_MS, hookWait(10000))), what: "neuron " }, plan);
  if (!n.error) return n;
  // neuron이 정본이라 지금 원천으로 돌아가 읽지 않는다(그 길은 걷었다): 실패를 그대로 돌려주고, 시작 훅은 이 기기의 사본으로 열거나 분명히 실패한다.
  // 못 읽은 까닭은 시작 낭비 기록에 한 줄로 남겨 재기(draw의 "<자리> 메모리" fell_back)가 센다
  const fallback = drawFallbackOf(n);
  draw.fell = { fallback, error: n.error };
  await ledger({ doc: C.memory.doc, via: "neuron", fallback });
  return n;
}
/**
 * 메모리를 한 길(w: neuron 읽기, null이면 지금 원천)로 읽는다. mark(via·fallback)는 시작 낭비 기록 줄에 실린다(contracts/start-waste): 길마다 한 줄이 아니라 읽은 한 번에 한 줄이다(실패한 neuron 읽기는 줄을 남기지 않는다)
 */
async function memoryVia(w, live, opt, mark) {
  const W = w ?? wire, what = (t) => ({ ...opt, ...(w ? { w } : {}), what: (opt.what ?? "") + t });
  const pageOf = (cursor) => W.pageCall(C.memory.doc, { limit: 200, ...(live ? { where: { [MEMORY_FIELDS.state]: MEMORY_STATES.live } } : {}), ...(cursor ? { cursor } : {}) });
  // 이 기기의 지난 사본이 데이터베이스였으면 첫 쪽은 문서와 함께 묻는다: 차례로 물으면 왕복 하나가 시작 훅의 긴 길에 더해졌다(2026-11-30 재기).
  // 사본이 없거나 문서였으면 문서를 본 뒤에 묻는다(문서인 메모리에 헛된 부름을 더하지 않게). 그사이 문서로 바뀌었으면 그 답은 버린다
  const copy = await copyNow();
  // 쓰는 중인 행의 사본(시작 훅이 둔 것)이 있고 원천이 바뀌었나를 알려 주면, 표를 먼저 묻고 사본의 표와 같으면 사본으로 답한다:
  // 행이 많은 메모리는 쪽을 cursor로 차례로 받아 왕복이 쪽 수만큼 이어졌다(2026-11-30 큰 메모리 5쪽 ≈1.5초).
  // 표는 읽기 앞에 받아 함께 둔다(읽기가 표보다 늦어도 된다: 그사이 바뀌었으면 다음 표가 달라 다시 받는다, 원천 사본 층과 같은 차례)
  let stamp;
  if (live && copy?.value?.db === true && !w && wire.stampCall) {
    const s = await call(wire.stampCall(C.memory.doc), what("표"));
    stamp = s.error ? undefined : wire.stampOf(s.json, C.memory.doc);
    if (stamp !== undefined && copy.value.stamp === stamp) return copy.value;
  }
  const first = copy?.value?.db === true ? call(pageOf(), what("행 1쪽")) : null;
  const d = await call(W.docCall(C.memory.doc), what("문서"));
  if (d.error) return d;
  if (d.json === undefined) { await ledger({ doc: C.memory.doc, ...mark }); return { doc: true, body: d.text ?? "" }; }
  const got = W.docOf(d.json), intro = got.body ?? "";
  if (!got.fieldDefs) { await ledger({ doc: C.memory.doc, ...mark }); return { doc: true, body: intro }; }
  // 칸 정의와 행은 받은 자리에서 한 번 판정한다(memoryFieldsOf·memoryRowsOf): 모양이 다른 칸·행은 그것만 빠지고 센다
  const fields = memoryFieldsOf(got.fieldDefs);
  const rows = [];
  let cursor, dropped = 0, pages = 0;
  do {
    const p = ++pages === 1 && first ? await first : await call(pageOf(cursor), what("행 " + pages + "쪽"));
    const pg = p.error ? null : W.pageOf(p.json);
    if (!pg) return p.error ? p : { error: "행 답의 모양이 달라요" };
    // 행 id는 고정 id다: 같은 id가 또 오면 같은 행이라 한 번만 담는다. 원천의 쪽 나누기가 앞 쪽의 마지막 행을 다음 쪽 첫 행으로 또 준다
    // (2026-11-15 원천 커서가 경계를 포함, 200행 넘는 메모리에서 한 줄이 두 번 실리고 show·forget·--replaces가 "여럿에 맞아요"로 막혔다)
    const page = memoryRowsOf(fields, pg.rows);
    dropped += page.dropped;
    for (const r of page.rows) if (!rows.some((x) => x.id === r.id)) rows.push(r);
    cursor = pg.next;
  } while (cursor);
  // 받은 행 가운데 쓰는 중이 아닌 행(대체됨): where를 모르는 원천이면 여기서 드러난다
  await ledger({ doc: C.memory.doc, ...mark, superseded: rows.filter((r) => (r.values[MEMORY_FIELDS.state] ?? MEMORY_STATES.live) !== MEMORY_STATES.live).length });
  return { db: true, intro, rows, dropped, fieldNames: fields.map((f) => f.name.normalize("NFC")), ...(stamp !== undefined ? { stamp } : {}) };
}
/**
 * 메모리 사본(이 기기): ${PRODUCT} 명령의 원천 사본과 같은 자리(NEURON_HOME/source/<자리>, 자리는 원천 주소와 키마다 snapshotSeed)에 둔다.
 * 시작 훅이 받으면 두고, 원천이 잠깐 답하지 않으면 언제 것인지 밝혀 싣는다(domain/session-start). 못 두거나 못 읽어도 시작을 막지 않는다
 */
async function copyDir() {
  const { createHash } = await import("node:crypto");
  return stateHomeOf(env, homedir(), existsSync) + "/" + SNAPSHOT_DIR + "/" + createHash("sha256").update(snapshotSeed(origin, key ?? "", keyIdOf(env, key ?? ""))).digest("hex").slice(0, 16);
}
async function keepCopy(m) {
  try {
    const { mkdirSync, writeFileSync, renameSync } = await import("node:fs");
    const dir = await copyDir(), file = dir + "/" + memoryCopyName(C.memory.doc), tmp = file + "." + globalThis['process'].pid + ".tmp";
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(tmp, JSON.stringify({ at: Clock.now(), value: m }), { mode: 0o600 });
    renameSync(tmp, file);
  } catch {}
}
async function copyNow() {
  try { return memoryCopyOf(readFileSync((await copyDir()) + "/" + memoryCopyName(C.memory.doc), "utf8")); } catch { return null; }
}
// 원천이 잠깐 막힌 것을 ${PRODUCT} 명령과 같은 막힘 기록에 남긴다: 부름마다 걸린 때까지(다시 나면 어느 부름이 몇 초였는지 본다)
async function noteBlocked(error, trail) {
  try {
    const { appendFileSync, mkdirSync } = await import("node:fs");
    const dir = await copyDir();
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    appendFileSync(dir + "/" + BLOCKED_LOG, blockedLine(new Clock().toISOString(), "session start", C.memory.doc, error + " (부름: " + callTrailSay(trail) + ")"), { mode: 0o600 });
    return dir + "/" + BLOCKED_LOG;
  } catch { return null; }
}
// 사본으로 실었으면 훅이 끝난 뒤 따로 원천에서 다시 받아 사본을 고친다: 원천이 오래 느려도 사본이 낡아만 가지 않게.
// 훅을 붙잡지 않는다(떼어 낸 자식, 입출력 없이). 자식엔 훅 기한·시작 기록 자리를 넘기지 않는다(훅 밖이라 기한이 없고, 시작 기록은 이미 닫혔다)
async function refreshCopy() {
  try {
    const { spawn } = await import("node:child_process"), { fileURLToPath } = await import("node:url");
    const rest = { ...env };
    delete rest[HOOK_DEADLINE_ENV];
    delete rest[HOOK_BUDGET_ENV];
    delete rest[C.startLedgerEnv];
    spawn(execPath, [fileURLToPath(import.meta.url), "memory-copy"], { detached: true, stdio: "ignore", env: rest }).unref();
  } catch {}
}
// memory-copy(시작 훅이 사본으로 실은 뒤 떼어 낸 자식): 메모리를 받아 사본을 고친다. 같은 기기에서 하나만 돈다(잠금, 2분 넘은 잠금은 죽은 것으로 본다)
/**
 * neuron 걸음 1a 나란히 보기: 원천 메모리의 행을 모두(대체됨 포함) 내고, 지금 시작 훅이 그리는 절(쓰는 중인 행만 읽어 그린 것)도 함께 낸다.
 * neuron 쪽 들이기·그리기와 견주는 일(server/scripts/memory-compare.ts)이 이 JSON을 받는다. 옛 길을 걷기 전 나란히 돌리는 동안만 쓴다
 * @intent principle:code.side-by-side@1
 */
async function memoryRows() {
  if (!C.memory) fail("선언에 session.memory가 없어요");
  const all = await memoryNow(false), live = await memoryNow(true);
  for (const m of [all, live]) { if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")"); if (m.doc) fail("메모리가 아직 문서예요: 행이 없어요"); }
  stdout.write(JSON.stringify({ doc: C.memory.doc, intro: all.intro, rows: all.rows, dropped: all.dropped, now: memoryIndex(live.intro, live.rows).text }) + "\\n");
}
async function memoryCopy() {
  if (!C.memory) return;
  const { mkdirSync, rmSync, statSync, writeFileSync } = await import("node:fs");
  const dir = await copyDir(), lock = dir + "/" + memoryCopyName(C.memory.doc) + ".lock";
  try { mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch { return; }
  const take = () => { try { writeFileSync(lock, String(globalThis['process'].pid), { flag: "wx", mode: 0o600 }); return true; } catch { return false; } };
  if (!take()) {
    let age = 0;
    try { age = Clock.now() - statSync(lock).mtimeMs; } catch {}
    if (age < 120000) return;
    rmSync(lock, { force: true });
    if (!take()) return;
  }
  try { const m = await memoryNow(true, { until: Clock.now() + 60000 }); if (!m.error) await keepCopy(m); } finally { rmSync(lock, { force: true }); }
}
const head = "## 프로젝트 메모리(" + (C.memory ? C.memory.doc : "") + ")\\n\\n";
// 시작 글의 낭비 기록(contracts/start-waste): 자리 입구가 시작 훅에 기록 파일 자리를 줬을 때만 한 줄 덧붙인다(숫자와 문서 id만). 못 써도 시작을 막지 않는다
async function ledger(line) {
  const p = env[C.startLedgerEnv];
  if (!p) return;
  try { const { appendFileSync } = await import("node:fs"); appendFileSync(p, JSON.stringify(line) + "\\n"); } catch {}
}
// 세션의 프로젝트(rule:neuron.session-project): 정해졌고 이 자리가 그 프로젝트가 아니면 이 자리의 메모리·알림을 싣지 않는다(판정은 순수 층 loadsHere).
// 주입자는 에이전트 입구와 같다: 환경 선언(projectEnv)과 세션 상태(use가 확정, 기기 임시 폴더). 세션 id는 훅 입력에서 읽고, 손으로 부르면(터미널) 읽지 않는다
async function hookInput() {
  const stdin = globalThis['process'].stdin;
  if (stdin.isTTY) return {};
  let text = "";
  const read = (async () => { for await (const chunk of stdin) text += chunk; })();
  // 훅은 입력을 닫아 준다. 닫지 않는 부름에 매달리지 않게 1초만 기다리고 입력을 놓는다(시계가 끝을 붙잡지 않게 unref)
  await Promise.race([read, new Promise((r) => globalThis['setTimeout'](r, 1000).unref?.())]);
  stdin.destroy?.();
  try { return JSON.parse(text || "{}") ?? {}; } catch { return {}; }
}
async function sessionOwnsHere(given) {
  const input = given ?? await hookInput();
  const f = H.factsOf("session-start", input, env), session = f.session;
  const { join } = await import("node:path"), { tmpdir } = await import("node:os");
  let state = { loaded: [] };
  if (session) { try { const j = JSON.parse(readFileSync(join(tmpdir(), C.sessionDir, sessionStateName(session)), "utf8")); if (j && Array.isArray(j.loaded)) state = j; } catch {} }
  // 폴더 주입자: 세션을 연 폴더(상태에 적힌 것, 아직 없으면 이 훅 입력의 cwd)가 이 자리 안이면 이 자리 프로젝트. 자리는 훅이 도는 저장소 뿌리.
  // 남의 자리 안에서 연 세션은 이 훅이 돌지 않는다(디스패처는 연 폴더가 든 저장소 훅만 돌린다): 연 폴더가 위 폴더일 때만 여럿이 돌고, 그때는 고르지 않는다
  const place = { root: f.root || globalThis['process'].cwd(), project: C.project };
  return loadsHere(state, pickProject(injectedCandidates({ config: configNow(), project: env[C.projectEnv] }, state, input.cwd, [place])), C.project);
}
const notOwner = (cmd) => "이 세션은 " + C.project + "가 아닌 프로젝트의 일을 해요: " + C.project + " 메모리엔 쓰지 않아요(rule:neuron.session-project). 세션 프로젝트 자리에서 " + cmd + "해요";
/**
 * 시작 글의 부분 하나(메모리·제안함·판·키·${PRODUCT} 판)가 던져도 그 부분만 빠지고 나머지는 싣는다: 빠진 부분은 무엇이 멈췄는지 한 줄로 밝힌다.
 * 먼저 띄운 확인(키·제보함·판)도 바로 받아 두어(settled) 늦게 기다려도 처리 안 된 거절로 훅이 죽지 않는다.
 * 2026-11-16 전수 점검: 부분 하나가 던지면 시작 글 전체가 빠지고 아무 말도 남지 않았다
 * @intent principle:code.contain-failure@1
 */
const settled = (f) => Promise.resolve().then(f).then((v) => ({ v }), (e) => ({ e: e instanceof Error ? e.message : String(e) }));
const stopped = (what, e) => "세션 잇기: " + what + "을(를) 싣다 멈췄어요(" + e + "). 나머지는 실었어요. 다시 나면 ${NEURON_CLI} feedback으로 알려요";
async function start() {
  if (!(await sessionOwnsHere())) return;
  const parts = [];
  // 부분들(메모리·제안함·판)은 함께 받는다: 차례로 받으면 앞 부분이 느릴 때 뒤 부분은 기한이 다 돼 묻지도 못했다. 싣는 차례는 그대로다(부분마다 자리 하나)
  const slots = [];
  const within = (what, f) => { const out = []; slots.push(out); return settled(() => f(out)).then((r) => { if (r.e !== undefined) out.push(stopped(what, r.e)); }); };
  const missing = settled(keyMissing), blocked = settled(inboxBlocked), behind = settled(neuronBehind);
  const jobs = [];
  if (C.memory) jobs.push(within("프로젝트 메모리", async (parts) => {
    // 문서와 모든 쪽을 한 기한 안에서만 기다린다(쪽이 늘어도 기다림은 늘지 않는다). 원천이 잠깐 답하지 않으면 이 기기의 사본을 언제 것인지 밝혀 싣는다(domain/session-start)
    const trail = [];
    const got = await memoryNow(true, { until: Clock.now() + hookWait(MEMORY_WAIT_MS), trail });
    let m = got, note = "";
    if (!got.error) await keepCopy(got);
    else if (passingFailure(got.error)) {
      const log = await noteBlocked(got.error, trail);
      const copy = await copyNow();
      const calls = "부름: " + callTrailSay(trail) + (log ? ", 기록: " + log : "");
      if (copy) {
        m = copy.value;
        note = "\\n(원천이 기한 안에 답하지 않아(" + got.error + ") 이 기기의 사본(" + agoOf(Clock.now() - copy.at) + " 전에 받은 것)을 실었어요. 원천의 지금 판이 아닐 수 있어요. " + calls + ")";
        await refreshCopy();
      } else m = { error: got.error + "; 이 기기에 지난 사본도 없어요; " + calls };
    } else m = { error: got.error + (trail.length ? "; 부름: " + callTrailSay(trail) : "") };
    if (draw.fell && m.error) m = { error: drawFellSay(draw.fell) + "; " + m.error };
    else if (draw.fell) note += "\\n(" + drawFellSay(draw.fell) + ")";
    if (m.error) parts.push("세션 잇기: 프로젝트 메모리(" + C.memory.doc + ")를 받지 못했어요(" + why(m.error) + "). 사람에게 한 번 말해요(커넥터 같은 다른 연결로 돌아 읽지 않아요: 키를 좁게 둔 뜻이 없어져요).");
    else if (m.doc) parts.push(head + cut(m.body.trim() || "(비어 있어요)", MEMORY_MAX, "문서 " + C.memory.doc) + "\\n(메모리가 아직 문서예요: node ${SESSION_FILE} migrate로 데이터베이스로 옮겨요)" + note);
    else {
      const idx = memoryIndex(m.intro, m.rows);
      // 상한을 넘으면 최근 줄부터 상한까지만 싣고, 뺀 줄이 있다고 밝힌다(몰래 자르지 않는다). 사실은 원천에 다 있다.
      // 묶음 문제(낡은 요약 등)는 대체된 행까지 봐야 해서 시작 글에서 세지 않는다: check가 메모리 원천을 다 읽어 알린다(memoryNeeds)
      parts.push(head + (idx.text || "(비어 있어요)") + (idx.over ? "\\n(" + overNote(idx) + ")" : "") + (m.dropped ? "\\n(원천 답에서 모양이 다른 행 " + m.dropped + "개는 싣지 않았어요: 원천엔 그대로 있어요)" : "") + note);
      await ledger({ index: idx.size });
    }
    // 시작 글에 실은 메모리 몫(바이트): 받지 못했다는 알림 한 줄은 메모리 몫이 아니다
    if (!m.error) await ledger({ memory: new TextEncoder().encode(parts[parts.length - 1]).length });
  }));
  if (C.proposals) jobs.push(within("${PRODUCT} 제안함", async (parts) => {
    // 전역 문서의 주인(${PRODUCT})만: 이식한 저장소가 낸 제안이 정해진 때 없이 쌓이지 않게 열 때마다 수를 싣는다(2026-11-12 열린 제안 5개가 쌓여 있었다)
    // 조직에 neuron이 있으면 제안함도 neuron에서만 읽는다(선언의 원천으로 돌아가지 않는다)
    const P = !C.draw ? wire : drawRead?.ready && C.proposals.part ? drawRead : null;
    const q = P && (C.proposals.part ? P.rowsCall(C.proposals.ref, C.proposals.open) : wire.proposalsCall(C.proposals.ref));
    const r = P ? await call(q, C.draw ? { w: P } : {}) : { error: C.proposals.part ? NO_DRAW : "제안함이 선언의 원천 캘린더에만 있어 neuron에서 읽지 못해요" };
    const open = r.error ? null : C.proposals.part ? P.rowsOf(r.json) : wire.openOf(r.json);
    if (!open) parts.push("${PRODUCT} 제안함: 열린 제안을 읽지 못했어요(" + why(r.error ?? "답의 모양이 달라요") + ")");
    else if (open.length) parts.push("## ${PRODUCT} 제안함\\n\\n열린 제안 " + open.length + "개예요(이식한 저장소가 낸 전역 문서 고침): ${NEURON_CLI} propose list로 보고, 받으면 사람 허락을 받아 ${NEURON_CLI} intent add|edit로 원천을 바꾼 뒤 propose close로 닫아요(받지 않으면 까닭을 적어 닫아요).");
  }));
  if (C.brief) jobs.push(within("지금 판", async (parts) => {
    const b = await get(wire.briefCall(C.brief.path));
    parts.push(b.text !== undefined ? "## 지금 판(하는 일·최근 결과)\\n\\n" + cut(b.text.trim() || "(열린 일이 없어요)", BRIEF_MAX, C.brief.path) : "세션 잇기: 지금 판을 받지 못했어요(" + why(b.error) + ")");
  }));
  await Promise.all(jobs);
  parts.push(...slots.flat());
  const m0 = await missing, b0 = await blocked, d0 = await behind;
  for (const [what, r] of [["원천 키 확인", m0], ["제보함 확인", b0], ["${PRODUCT} 판 확인", d0]]) if (r.e !== undefined) parts.push(stopped(what, r.e));
  if (m0.v) parts.push("세션 잇기: " + m0.v);
  const keyName = m0.v ? null : b0.v;
  if (keyName) parts.push("세션 잇기: 이 세션 환경이 원천에 붙이는 키(" + keyName + ")로는 이 저장소 제보함(" + C.inbox + ")에 쓸 수 없어요. 이 세션에선 제보가 막혀요. 사람에게 한 번 말해요: 이 저장소의 키가 아니면 이 프로젝트의 클라우드 환경이 다른 저장소의 키를 붙이는 거예요(이 저장소 키를 붙인 환경으로 바꿔요), 이 저장소 키면 그 키 권한에 제보함 쓰기를 더해요. 다른 키로 돌아 내지 않아요.");
  const a0 = await settled(neuronAbsent);
  if (a0.e !== undefined) parts.push(stopped("${PRODUCT} 깔림 확인", a0.e));
  const absent = a0.v;
  if (absent) parts.push("${PRODUCT} 판: 이 저장소가 건 ${PRODUCT}(" + absent + ")가 이 기기에 깔리지 않았어요. ${NEURON_CLI}(apply·check·feedback·propose)가 안 돌아요. npm ci로 깔아요(비공개 레지스트리 키가 있어야 해요). 클라우드 세션이면 사람에게 한 번 말해요: 이 저장소 클라우드 환경의 설정 스크립트에 npm ci를 더해요.");
  const old = absent ? null : d0.v;
  if (old) parts.push("${PRODUCT} 판: 이 기기에 깔린 ${PRODUCT}(" + old.have + ")가 기본 가지(" + old.base + ")가 건 판(" + old.want + ")보다 낮아요. 낮은 판에선 새 판의 훅·키 파일 같은 길이 없어 막힐 수 있어요. 지금 가지가 이미 합친 가지면 기본 가지로 옮겨 받고, 아니면 기본 가지를 합친 뒤 npm ci로 새 판을 깔아요.");
  if (parts.length) stdout.write(H.outputOf("session-start", { kind: "context", text: parts.join("\\n\\n") }) ?? "");
}
const today = () => new Clock().toISOString().slice(0, 10);
/** 색인이 상한을 넘었을 때의 한 줄(시작 글·remember·list가 같은 말을 쓴다) */
const overNote = (idx) => "색인이 상한 " + MEMORY_MAX + "자를 넘어(" + idx.size + "자) " + "가장 오래된 줄 " + idx.hidden + "개를 싣지 않았어요(원천엔 그대로 있어요: node ${SESSION_FILE} list로 다 봐요). 메모리 빚이에요: 사실을 더한 세션은 끝낼 때 제 몫을 접고, 남은 빚은 꿈꾸기가 받아요";
/**
 * 이 세션이 더한 사실(접을 몫의 바탕): 기기 임시 폴더의 세션 파일 하나({ added: 행 id[], asked }). 세션 id가 없으면(터미널에서 손으로) 적지 않는다.
 * 원천 행에 세션을 적지 않는다: 누가 더했나는 이 세션의 끝 훅만 쓰는 일시 상태다
 */
async function foldFile(session) {
  if (!session) return null;
  const { join } = await import("node:path"), { tmpdir } = await import("node:os");
  return join(tmpdir(), C.sessionDir, "memory-" + sessionStateName(session));
}
async function foldState(session) {
  const f = await foldFile(session);
  let st = { added: [], asked: false };
  if (f) { try { const j = JSON.parse(readFileSync(f, "utf8")); if (j && Array.isArray(j.added)) st = { added: j.added.filter((x) => typeof x === "string"), asked: j.asked === true }; } catch {} }
  return { file: f, ...st };
}
/** 적었나를 돌려준다(못 적으면 false) */
async function saveFold(st) {
  if (!st.file) return false;
  try { const { mkdirSync, writeFileSync } = await import("node:fs"), { dirname } = await import("node:path"); mkdirSync(dirname(st.file), { recursive: true }); writeFileSync(st.file, JSON.stringify({ added: st.added, asked: st.asked })); return true; } catch { return false; }
}
/** 예전 데이터베이스에 없는 나중 칸(확인·근거·확인한 날·요약 근거)은 그 칸을 처음 쓸 때 더한다: 쓰는 명령마다 같은 길 하나 */
async function laterFields(m, values) {
  const lack = MEMORY_SCHEMA.filter((x) => x.later && values[x.name] !== undefined && !(m.fieldNames ?? []).includes(x.name));
  if (!lack.length) return;
  const f = await write("addFieldsCall", C.memory.doc, lack.map((x) => ({ name: x.name, type: x.type, ...(x.options ? { options: x.options } : {}) })));
  if (f.error) fail("메모리에 칸(" + lack.map((x) => x.name).join("·") + ")을 두지 못했어요(" + why(f.error) + ")");
  m.fieldNames = [...(m.fieldNames ?? []), ...lack.map((x) => x.name)];
}
/** 사실 한 줄을 더한다. quiet면 같은 사실이 있을 때 아무 말 없이 넘어간다(mirror) */
async function remember(args, quiet, session = sessionIdOf(env, HARNESS_TABLE)) {
  // --replaces는 여러 번 줄 수 있다: 여러 줄을 한 줄로 합친다
  const replaces = [];
  const words = [];
  let into = null, check = null, basis = "", distinct = false, tags = "";
  // --checked "<근거>": 확인한 사실과 어떻게 알았나(링크·시험·읽은 곳), --guess: 아직 짐작
  for (let i = 0; i < args.length; i++) if (args[i] === "--replaces") replaces.push(args[++i] ?? ""); else if (args[i] === "--in") into = args[++i] ?? ""; else if (args[i] === "--checked") { check = MEMORY_CHECKS.checked; basis = (args[++i] ?? "").trim(); } else if (args[i] === "--guess") check = MEMORY_CHECKS.guess; else if (args[i] === "--distinct") distinct = true; else if (args[i] === "--tags") { tags = (args[++i] ?? "").trim(); if (!tags) fail("--tags에는 분류 표의 낱말을 줘요(쉼표로 여럿)"); } else words.push(args[i]);
  // 모르는 옵션은 사실의 글이 아니다(--help도): 저장하지 않고 쓰는 법을 낸다. 옵션 이름이 든 사실은 따옴표로 묶어 한 인자로 준다. 옮기기(quiet)는 옵션 없이 한 줄만 준다
  const odd = quiet ? undefined : words.find((w) => /^--?[a-zA-Z][\\w-]*(=.*)?$/.test(w));
  if (odd) fail((odd === "--help" || odd === "-h" ? "" : "모르는 옵션이에요: " + odd + ". 저장하지 않았어요. ") + "쓰는 법: node ${SESSION_FILE} " + REMEMBER_USAGE);
  if (check === MEMORY_CHECKS.checked && !basis) fail("--checked에는 근거(링크·시험·읽은 곳)를 줘요");
  const line = words.join(" ").replace(/\\s+/g, " ").trim();
  if (!line) fail("더할 한 줄을 줘요: node ${SESSION_FILE} remember [--replaces <행 id>] \\"<한 줄>\\"");
  if (line.length > REMEMBER_MAX) fail("한 줄은 " + REMEMBER_MAX + "자까지예요(지금 " + line.length + "자). 긴 글은 원천 문서로 두고 메모리엔 id·위치만 적어요");
  if (!C.memory) fail("선언에 session.memory가 없어요");
  // 남의 자리 메모리에는 쓰지 않는다(rule:neuron.session-project): 옮기기(quiet)는 부른 쪽이 이미 문을 지났다
  if (!quiet && !(await sessionOwnsHere())) fail(notOwner("remember"));
  const m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  if (m.doc) {
    // 아직 문서인 메모리: 예전처럼 덧붙인다(migrate 전까지)
    if (m.body.split("\\n").some((l) => sameFact(l.replace(/^\\s*[-*]\\s+/, ""), line))) { if (!quiet) stdout.write("이미 있어요\\n"); return; }
    const r = await write("appendCall", C.memory.doc, "- " + line + " (" + today() + ")");
    if (r.error) fail("메모리에 더하지 못했어요(" + why(r.error) + ")");
    stdout.write("메모리에 더했어요: " + line + "\\n(메모리가 아직 문서예요: node ${SESSION_FILE} migrate로 데이터베이스로 옮겨요)\\n");
    return;
  }
  const live = liveMemory(m.rows);
  // --in: 더한 사실을 넣을 묶음(쓰는 중인 묶음 하나로 정해져야 한다)
  let bundle = null;
  if (into !== null) {
    const hit = into ? live.filter((r) => isBundle(r) && r.id.startsWith(into)) : [];
    if (hit.length !== 1) fail("넣을 묶음 " + into + "를 " + (hit.length ? "하나로 정하지 못했어요: 더 길게 줘요" : "쓰는 중인 묶음에서 찾지 못했어요"));
    bundle = hit[0];
  }
  const old = [];
  for (const want of replaces) {
    const hit = want ? live.filter((r) => r.id.startsWith(want)) : [];
    if (hit.length !== 1) fail("바꿀 행 " + want + "를 " + (hit.length ? "하나로 정하지 못했어요: 더 길게 줘요" : "쓰는 중인 메모리에서 찾지 못했어요"));
    if (isBundle(hit[0])) fail("행 " + want + "는 묶음이에요: 묶음은 bundle <묶음 id> --title로 고쳐요");
    if (!old.includes(hit[0])) old.push(hit[0]);
  }
  const gone = (r) => old.includes(r);
  const dup = live.find((r) => !gone(r) && sameFact(r.title, line));
  if (dup) { if (!quiet) stdout.write("이미 있어요: " + memoryLine(dup, m.rows) + "\\n바꾸려면 --replaces " + dup.id.slice(0, 8) + "\\n"); return; }
  // 닮은 줄은 건너뛰지 않고 쓰는 쪽에 묻는다(옮기기(quiet)는 물을 쪽이 없어 그대로 더한다: 사실을 버리지 않는다)
  const near = quiet || distinct ? undefined : live.find((r) => !gone(r) && similarFact(r.title, line));
  if (near) fail("닮은 줄이 있어요: " + memoryLine(near, m.rows) + "\\n같은 사실이면 --replaces " + near.id.slice(0, 8) + "로 바꾸고, 다른 사실이면 --distinct를 붙여 더해요");
  const next = { id: "00000000", title: line, values: { [MEMORY_FIELDS.date]: today(), [MEMORY_FIELDS.state]: MEMORY_STATES.live, ...(check ? { [MEMORY_FIELDS.check]: check } : {}), ...(basis ? { [MEMORY_FIELDS.basis]: basis, [MEMORY_FIELDS.checkedOn]: today() } : {}), ...(old.length === 1 && old[0].values[MEMORY_FIELDS.when] ? { [MEMORY_FIELDS.when]: old[0].values[MEMORY_FIELDS.when] } : {}) } };
  // 바꾸는 사실이 묶음에 들었으면(--in을 주지 않았으면) 새 행이 그 묶음을 이어받는다: 대체는 같은 사실의 새 판이라 주제가 같다(제보 584e0174)
  const heir = !bundle && old.length ? live.find((r) => isBundle(r) && old.some((o) => membersOf(r).includes(o.id))) ?? null : null;
  if (heir) bundle = heir;
  // 상한과 상관없이 더한다(사실을 버리지 않는다). 넘침은 싣는 때에 오래된 줄부터 빠지고 빚으로 알린다
  const rest = m.rows.filter((r) => !gone(r)).map((r) => (bundle && r.id === bundle.id ? { ...r, values: { ...r.values, [MEMORY_FIELDS.members]: [...membersOf(r), next.id] } } : r));
  const after = memoryIndex(m.intro, [...rest, next]);
  // 예전 데이터베이스에 없는 나중 칸(확인·근거·확인한 날)은 처음 쓸 때 더한다
  await laterFields(m, next.values);
  const made = await write("addCall", C.memory.doc, { title: line, body: "", values: next.values });
  if (made.error) fail("메모리에 더하지 못했어요(" + why(made.error) + ")");
  const madeId = made.added;
  if (bundle) {
    const r = await write("setCall", bundle.id, { [MEMORY_FIELDS.members]: [...membersOf(bundle), madeId].filter(Boolean) });
    if (r.error || !madeId) fail("사실은 더했지만 묶음 " + bundle.id.slice(0, 8) + "에 넣지 못했어요(" + why(r.error ?? "새 행 id가 없어요") + "): bundle " + bundle.id.slice(0, 8) + " --add <새 행 id>로 넣어요");
  }
  // 묶지 않고 더한 사실은 이 세션의 접을 몫이다(끝 훅 fold가 본다). 묶음에 넣었으면 이미 접혔다
  if (!bundle && madeId) { const st = await foldState(session); if (st.file && !st.added.includes(madeId)) { st.added.push(madeId); await saveFold(st); } }
  for (const o of old) {
    const r = await write("setCall", o.id, { [MEMORY_FIELDS.state]: MEMORY_STATES.replaced });
    if (r.error) fail("새 줄은 더했지만 " + o.id + "를 대체됨으로 두지 못했어요(" + why(r.error) + "). 원천에서 그 행의 상태를 대체됨으로 바꿔요");
  }
  stdout.write("메모리에 더했어요: " + line + (bundle ? " (" + (heir ? "바꾼 행의 " : "") + "묶음 " + bundle.id.slice(0, 8) + "에 넣음: 요약이 이 사실을 담는지 다시 봐요)" : "") + (old.length ? " (" + old.map((o) => o.id.slice(0, 8)).join("·") + "를 대체)" : "") + (after.over ? "\\n" + overNote(after) : "") + (!bundle && after.size > MEMORY_FOLD_AT ? "\\n색인 " + after.size + "자가 접기 물금 " + MEMORY_FOLD_AT + "자를 넘어요: 끝내기 전에 이 사실을 맞는 묶음에 넣어요(node ${SESSION_FILE} bundle <묶음 id> --add " + String(madeId ?? "<행 id>").slice(0, 8) + "). 다음엔 remember --in <묶음 id>로 바로 넣어요" : "") + "\\n");
  // 태그: 분류 표로 판정하는 길은 neuron 명령 하나(learn tag)라 부르기만 한다. 태그가 안 달려도 사실은 이미 저장됐다
  if (tags) {
    const again = "${NEURON_CLI} learn tag " + String(madeId ?? "<행 id>").slice(0, 8) + " \\"" + tags + "\\"";
    if (!madeId) fail("사실은 저장했지만 새 행 id가 없어 태그를 달지 못했어요: " + again);
    const { fileURLToPath } = await import("node:url");
    const { execFile } = await import("node:child_process");
    const root = ${place ? JSON.stringify(place + "/") : 'fileURLToPath(new URL("../..", import.meta.url))'};
    const t = await new Promise((ok) => execFile(globalThis['process'].execPath, [root + "${LAUNCHER_FILE}", "learn", "tag", madeId, tags], { cwd: root, env, timeout: 60000 }, (e, out, err) => ok({ ok: !e, say: String(e ? err || e.message : out).trim() })));
    if (!t.ok) fail("사실은 저장했지만 태그를 달지 못했어요: " + t.say + "\\n다시: " + again);
    stdout.write(t.say + "\\n");
  }
}
/**
 * fold(Claude Stop 훅): 이 세션이 묶지 않고 더한 사실이 남았고 색인이 물금을 넘었으면 한 번 막고, 그 사실과 넣을 만한 묶음·명령을 준다.
 * 막기는 세션마다 한 번이다: 막기 전에 막았다고 적고(asked), 적힌 뒤 끝낼 때는 접었든 못 접었든 보낸다. 고리는 이 표시가 막는다: stop_hook_active로 건너뛰지 않는다(남의 훅이 첫 끝을 막은 뒤 더한 사실도 본다)
 * 메모리를 못 읽거나 세션 id가 없으면 짐작하지 않고 보낸다(끝내기를 막는 판정은 갈릴 때만: 갈리지 않는 판정으로 끝내기를 막은 꼴을 되풀이하지 않는다)
 * 한 세션의 몫은 제가 더한 사실까지다. 남은 빚은 꿈꾸기가 받는다(조정 2026-11-15)
 */
async function fold() {
  const input = await hookInput();
  const f = H.factsOf("stop", input, env);
  if (!C.memory) return;
  const st = await foldState(f.session);
  if (!st.file || st.asked || !st.added.length) return;
  const m = await memoryNow(true);
  if (m.error || !m.db) return;
  const { due, size } = foldDue(m.intro, m.rows, st.added);
  if (!due.length) return;
  st.asked = true;
  // 표시를 못 적으면 이어 가는 끝(again)에선 막지 않는다: 표시 없이 막으면 끝없이 막는다
  if (!(await saveFold(st)) && f.again) return;
  const S = "node ${SESSION_FILE}";
  const lines = due.map((r) => { const h = foldHints(r, m.rows, 2); return memoryLine(r) + (h.length ? "\\n    넣을 만한 묶음: " + h.map((b) => b.title.slice(0, 40) + " (" + b.id.slice(0, 8) + ")").join(" · ") : ""); });
  const reason = "메모리 접기: 색인이 " + size + "자로 접기 물금 " + MEMORY_FOLD_AT + "자(상한 " + MEMORY_MAX + "자)를 넘었는데, 이 세션이 더한 사실 " + due.length + "개가 묶이지 않았어요. 끝내기 전에 이 세션 몫만 접어요(남의 줄은 꿈꾸기가 받아요):\\n" + lines.join("\\n")
    + "\\n- 맞는 묶음이 있으면 " + S + " bundle <묶음 id> --add <행 id>…, 같은 주제끼리면 " + S + " bundle \\"<요약 한 줄>\\" <행 id>…, 끝난 사실이면 " + S + " forget <행 id>"
    + "\\n- 한 번만 막아요: 접지 못하면(맞는 묶음이 없거나 다른 세션과 겹쳐 실패) 그대로 끝내도 돼요. 사실은 원천에 남아요";
  stdout.write(H.outputOf("stop", { kind: "block", reason }) ?? "");
}
/** list: 쓰는 중인 색인을 자르지 않고 다 낸다(시작 글이 상한으로 뺀 오래된 줄까지). 읽기만 한다 */
async function list() {
  if (!C.memory) fail("선언에 session.memory가 없어요");
  const m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  if (m.doc) { stdout.write(m.body.trim() + "\\n(메모리가 아직 문서예요: node ${SESSION_FILE} migrate로 데이터베이스로 옮겨요)\\n"); return; }
  const live = liveMemory(m.rows), folded = foldedIds(m.rows), idx = memoryIndex(m.intro, m.rows);
  const lines = [...live.filter(isBundle).map((r) => memoryLine(r, m.rows)), ...live.filter((r) => !isBundle(r) && !folded.has(r.id)).map((r) => memoryLine(r))];
  stdout.write((lines.join("\\n") || "(비어 있어요)") + "\\n\\n색인 " + idx.size + "/" + MEMORY_MAX + "자" + (idx.over ? "\\n" + overNote(idx) : "") + "\\n");
}
async function show(id) {
  if (!id) fail("볼 행 id를 줘요: node ${SESSION_FILE} show <행 id>");
  const m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  const hit = (m.rows ?? []).filter((r) => r.id.startsWith(id));
  if (hit.length !== 1) fail(hit.length ? "행 " + id + "가 여럿에 맞아요: 더 길게 줘요" : "메모리에 행 " + id + "가 없어요");
  const d = await docNow(hit[0].id), text = d.error ? "" : d.doc.body ?? "", unread = d.error ? "\\n본문을 읽지 못했어요(" + why(d.error) + ")\\n" : "";
  const inside = isBundle(hit[0]) ? membersOf(hit[0]).map((x) => m.rows.find((r) => r.id === x)).filter(Boolean) : [];
  const probs = bundleProblems(m.rows).filter((p) => p.id === hit[0].id).map((p) => "- " + p.say);
  stdout.write(memoryLine(hit[0], m.rows) + "\\n" + unread + (text.trim() ? "\\n" + text.trim() + "\\n" : "") + (inside.length ? "\\n" + inside.map((r) => memoryLine(r) + (r.values[MEMORY_FIELDS.state] === MEMORY_STATES.replaced ? " [대체됨]" : "")).join("\\n") + "\\n" : "") + (probs.length ? "\\n다시 볼 것:\\n" + probs.join("\\n") + "\\n" : ""));
}
/**
 * 묶음: bundle "<요약 한 줄>" <사실 id>…로 만들고, bundle <묶음 id> [--add <id>…] [--remove <id>…] [--title "<요약>"]로 고친다.
 * 사실은 그대로 쓰는 중이고 색인에서 묶음 한 줄 아래로 접힌다. 사실 하나는 묶음 하나에만. 요약을 맞추면 묶음 날짜가 오늘이 된다
 */
async function bundleCmd(args) {
  if (!C.memory) fail("선언에 session.memory가 없어요");
  if (!(await sessionOwnsHere())) fail(notOwner("bundle"));
  const m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  if (!m.db) fail("메모리가 아직 문서예요: node ${SESSION_FILE} migrate로 데이터베이스로 옮겨요");
  const live = liveMemory(m.rows);
  if (!live.length && !m.rows.length) fail("메모리가 비었어요");
  const fact = (want) => {
    const hit = want ? live.filter((r) => !isBundle(r) && r.id.startsWith(want)) : [];
    if (hit.length !== 1) fail("사실 " + want + "를 " + (hit.length ? "하나로 정하지 못했어요: 더 길게 줘요" : "쓰는 중인 사실에서 찾지 못했어요(묶음은 묶음에 넣지 않아요)"));
    return hit[0];
  };
  const owners = new Map(live.filter(isBundle).flatMap((b) => membersOf(b).map((id) => [id, b.id])));
  const head = args[0] ?? "";
  const target = /^[0-9a-f-]{4,}$/i.test(head) ? live.filter((r) => isBundle(r) && r.id.startsWith(head)) : [];
  if (target.length > 1) fail("묶음 " + head + "가 여럿에 맞아요: 더 길게 줘요");
  if (target.length === 1) {
    // 고치기
    const b = target[0];
    let title = null;
    const add = [], remove = [];
    for (let i = 1; i < args.length; i++) {
      if (args[i] === "--title") title = (args[++i] ?? "").replace(/\\s+/g, " ").trim();
      else if (args[i] === "--add") { while (args[i + 1] && !args[i + 1].startsWith("--")) add.push(fact(args[++i])); }
      else if (args[i] === "--remove") { while (args[i + 1] && !args[i + 1].startsWith("--")) remove.push(args[++i]); }
      else fail("모르는 말이에요: " + args[i] + " (bundle <묶음 id> [--add <id>…] [--remove <id>…] [--title \\"<요약>\\"])");
    }
    if (title === null && !add.length && !remove.length) fail("고칠 것을 줘요: --add, --remove, --title");
    if (title !== null && (!title || title.length > REMEMBER_MAX)) fail("요약은 한 줄, " + REMEMBER_MAX + "자까지예요");
    for (const f of add) { const o = owners.get(f.id); if (o && o !== b.id) fail("사실 " + f.id.slice(0, 8) + "는 이미 묶음 " + o.slice(0, 8) + "에 있어요: 사실 하나는 묶음 하나에만"); }
    const members = [...new Set([...membersOf(b).filter((id) => !remove.some((x) => id.startsWith(x))), ...add.map((f) => f.id)])];
    if (!members.length) fail("묶음에 사실이 하나도 안 남아요: 묶음을 없애려면 원천에서 그 행의 상태를 대체됨으로 둬요");
    // 요약을 맞추면(--title) 그때의 사실들로 요약 근거를 새로 적는다. 사실만 넣고 빼면 근거는 그대로라 다시 볼 것이 된다
    const values = { [MEMORY_FIELDS.members]: members, ...(title !== null ? { [MEMORY_FIELDS.date]: today(), [MEMORY_FIELDS.summaryOf]: bundleBasis(members, m.rows) } : {}) };
    await laterFields(m, values);
    const v = await write("setCall", b.id, values);
    if (v.error) fail("묶음을 고치지 못했어요(" + why(v.error) + ")");
    if (title !== null) {
      const d = await docNow(b.id);
      const t = await write("setTextCall", b.id, { title, revision: d.error ? undefined : d.doc.revision });
      if (t.error) fail("사실 목록은 고쳤지만 요약을 바꾸지 못했어요(" + why(t.error) + ")");
    }
    const after = memoryIndex(m.intro, m.rows.map((r) => (r.id === b.id ? { ...r, title: title ?? r.title, values: { ...r.values, ...values } } : r)));
    stdout.write("묶음을 고쳤어요: " + (title ?? b.title) + " (사실 " + members.length + "개). 색인 " + after.size + "/" + MEMORY_MAX + "자" + (after.over ? "\\n" + overNote(after) : "") + "\\n");
    return;
  }
  // 만들기
  const ids = [], words = [];
  for (const a of args) if (/^[0-9a-f]{8}[0-9a-f-]*$/i.test(a)) ids.push(a); else words.push(a);
  const title = words.join(" ").replace(/\\s+/g, " ").trim();
  if (!title) fail("묶음의 요약 한 줄을 줘요: node ${SESSION_FILE} bundle \\"<요약 한 줄>\\" <사실 id>…");
  if (title.length > REMEMBER_MAX) fail("요약은 " + REMEMBER_MAX + "자까지예요(지금 " + title.length + "자)");
  if (ids.length < 2) fail("묶을 사실을 둘 이상 줘요(행 id 앞 8자)");
  const facts = [...new Set(ids.map(fact))];
  for (const f of facts) { const o = owners.get(f.id); if (o) fail("사실 " + f.id.slice(0, 8) + "는 이미 묶음 " + o.slice(0, 8) + "에 있어요: 사실 하나는 묶음 하나에만(옮기려면 bundle " + o.slice(0, 8) + " --remove " + f.id.slice(0, 8) + ")"); }
  const values = { [MEMORY_FIELDS.kind]: MEMORY_KINDS.bundle, [MEMORY_FIELDS.date]: today(), [MEMORY_FIELDS.state]: MEMORY_STATES.live, [MEMORY_FIELDS.members]: facts.map((f) => f.id), [MEMORY_FIELDS.summaryOf]: bundleBasis(facts.map((f) => f.id), m.rows) };
  await laterFields(m, values);
  const made = await write("addCall", C.memory.doc, { title, body: "", values });
  if (made.error) fail("묶음을 만들지 못했어요(" + why(made.error) + ")");
  const madeId = made.added;
  // 원천이 관계를 실제로 받았는지 다시 읽어 본다(받지 않았으면 사실이 접히지 않는다: 조용히 넘어가지 않는다)
  const back = await memoryNow();
  const mine = (back.rows ?? []).find((r) => r.id === madeId);
  if (!mine || membersOf(mine).length !== facts.length) fail("묶음 행은 만들었지만 원천이 묶는 것을 " + (mine ? membersOf(mine).length : 0) + "/" + facts.length + "개만 받았어요(" + (madeId ?? "") + "). 칸이 없으면 node ${SESSION_FILE} migrate로 더해요");
  const idx = memoryIndex(back.intro, back.rows);
  stdout.write("묶었어요: " + title + " (사실 " + facts.length + "개, " + mine.id.slice(0, 8) + "). 색인 " + idx.size + "/" + MEMORY_MAX + "자" + (idx.over ? "\\n" + overNote(idx) : "") + "\\n");
}
/** 문서인 메모리를 데이터베이스로: 칸을 두고, 글의 목록 줄을 행으로 옮기고(이미 있는 사실은 건너뛴다), 글엔 소개만 남긴다. 여러 번 돌려도 같다 */
async function migrate() {
  if (!C.memory) fail("선언에 session.memory가 없어요");
  if (!(await sessionOwnsHere())) fail(notOwner("migrate"));
  let m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  const raw = await docNow(C.memory.doc);
  if (raw.error) fail("메모리 문서를 읽지 못했어요(" + why(raw.error) + ")");
  const doc = raw.doc, body = doc.body ?? "";
  // 빠진 칸만 더한다(문서면 모두): 원천은 관계 대상이 이미 데이터베이스여야 받아서 관계 아닌 칸을 먼저, 자기를 가리키는 관계 칸을 뒤에 둔다
  const have = new Set(doc.fields ?? []);
  const todo = MEMORY_SCHEMA.filter((x) => !have.has(x.name));
  for (const pass of [todo.filter((x) => x.type !== "relation"), todo.filter((x) => x.type === "relation")]) {
    if (!pass.length) continue;
    const f = await write("addFieldsCall", C.memory.doc, pass.map((x) => ({ name: x.name, type: x.type, ...(x.options ? { options: x.options } : {}), ...(x.self ? { target: C.memory.doc } : {}) })));
    if (f.error) fail("메모리에 칸(" + pass.map((x) => x.name).join("·") + ")을 두지 못했어요(" + why(f.error) + ")");
  }
  if (todo.length) {
    m = await memoryNow();
    if (m.error || !m.db) fail("칸을 둔 뒤 메모리를 다시 읽지 못했어요(" + why(m.error ?? "데이터베이스가 아니에요") + ")");
  }
  const intro = [], facts = [];
  for (const l of body.split("\\n")) { const t = l.match(/^\\s*[-*]\\s+(.+)$/); if (t) facts.push(t[1].trim()); else intro.push(l); }
  let added = 0;
  for (const fact of facts) {
    const d = fact.match(/^(.*?)\\s*\\((\\d{4}-\\d{2}-\\d{2})\\)\\s*$/);
    const text = (d ? d[1] : fact).trim();
    if (!text || m.rows.some((r) => sameFact(r.title, text))) continue;
    const long = text.length > REMEMBER_MAX;
    const r = await write("addCall", C.memory.doc, { title: long ? text.slice(0, REMEMBER_MAX - 1) + "…" : text, body: long ? text : "", values: { ...(d ? { [MEMORY_FIELDS.date]: d[2] } : {}), [MEMORY_FIELDS.state]: MEMORY_STATES.live } });
    if (r.error) fail("줄을 옮기다 멈췄어요(" + why(r.error) + "): 다시 돌리면 옮긴 줄은 건너뛰고 이어 가요");
    m.rows.push({ id: r.added ?? "", title: text, values: {} });
    added++;
  }
  if (facts.length) {
    const s = await write("setTextCall", C.memory.doc, { body: intro.join("\\n").trim(), revision: doc.revision });
    if (s.error) fail("줄은 옮겼지만 글을 소개만 남기지 못했어요(" + why(s.error) + "): 다시 돌려요");
  }
  const idx = memoryIndex(intro.join("\\n"), (await memoryNow()).rows ?? []);
  stdout.write("메모리가 데이터베이스예요: " + (todo.length ? "칸 " + todo.map((x) => x.name).join("·") + "을 더했고, " : "") + "줄 " + added + "개를 행으로 옮겼어요. 색인 " + idx.size + "/" + MEMORY_MAX + "자" + (idx.over ? "\\n" + overNote(idx) : "") + "\\n");
}
/**
 * 꿈꾸기 차례: 몰아서 돌아보기가 이번에 작업 흔적과 대조할 행(읽기만, 고르기는 contracts/memory.ts의 dreamQueue). 대조와 고침은 돌아보기 세션이 한다.
 * --max는 볼 행 수. 날 경계(--since)는 두지 않는다: 확인했는지와 더한 시각으로만 고른다
 */
async function dream(args) {
  if (!C.memory) fail("선언에 session.memory가 없어요");
  let max = DREAM_MAX;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--max" && Number(args[i + 1]) >= 1) max = Math.floor(Number(args[++i]));
    else fail("모르는 말이에요: " + args[i] + " (dream [--max <n>])");
  }
  const m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  if (m.doc) fail("메모리가 아직 문서예요: node ${SESSION_FILE} migrate로 데이터베이스로 옮겨요");
  // 색인이 물금을 넘었으면 묶지 않은 사실(세션들이 남긴 빚)이 먼저고, --max를 주지 않았으면 더 많이 본다
  const over = memoryIndex(m.intro, m.rows).size > MEMORY_FOLD_AT;
  if (!args.includes("--max")) max = dreamSize(over);
  const q = dreamQueue(m.rows, max, over);
  if (!q.length) { stdout.write("꿈꾸기: 쓰는 중인 메모리 행이 없어요\\n"); return; }
  const live = liveMemory(m.rows), folded = foldedIds(m.rows), loose = live.filter((r) => !isBundle(r) && !folded.has(r.id)).length;
  const idx = memoryIndex(m.intro, m.rows).size;
  const lines = q.flatMap((x) => [
    "[" + x.why + "] " + memoryLine(x.row, m.rows) + (!isBundle(x.row) && !x.bundle ? " (묶지 않음)" : ""),
    ...x.inside.map((r) => "    " + memoryLine(r)),
  ]);
  const S = "node ${SESSION_FILE}";
  stdout.write("꿈꾸기 차례(" + q.length + "자리)\\n" + lines.join("\\n") + "\\n\\n"
    + "색인 " + idx + "/" + MEMORY_MAX + "자(접기 물금 " + MEMORY_FOLD_AT + "자), 묶지 않은 사실 " + loose + "개\\n" + (over ? "색인이 물금을 넘었어요: [" + DREAM_WHY.fold + "] 자리를 먼저 묶어 물금 아래로 내려요\\n" : "") + "\\n"
    + "자리마다 작업 흔적(작업 문서·합친 PR·스레드·원천)과 대조해요. 흔적으로 가릴 수 없으면 고치지 않아요.\\n"
    + "- 사실: 맞으면 " + S + " confirm <행 id> \\"<근거>\\", 틀렸으면 " + S + " remember --replaces <행 id> \\"<고친 한 줄>\\", 끝났거나 쓸모없으면 " + S + " forget <행 id>.\\n"
    + "- 묶음: 안의 사실을 위처럼 고친 뒤 " + S + " bundle <묶음 id> --title \\"<맞춘 요약>\\"로 요약을 맞춰요(빠질 사실은 --remove).\\n"
    + "- 묶지 않은 사실: 주제가 맞는 묶음이 있으면 " + S + " bundle <묶음 id> --add <행 id>, 같은 주제의 묶지 않은 사실이 여럿이면 " + S + " bundle \\"<요약 한 줄>\\" <행 id>…로 새 묶음을 만들어요. 색인을 작게 두는 것도 꿈꾸기 몫이에요.\\n"
    // 채우기(설계 문서 694c2a01 5절): 메모리에만 두면 상한에 밀려 빠지는 배움을 선반으로 건진다. 남에게 쓸모 있나는 딱 갈리지 않아 고르기는 돌아보기 세션이 한다
    + "- 남에게도 쓸 배움: 이 저장소를 모르는 에이전트가 같은 증상을 겪거나 같은 것을 지을 때도 쓸모 있는 사실이면 ${NEURON_CLI} learn add \\"<무엇>\\" --open \\"<열 때: 증상 / 짓는 일>\\" --tags <낱말,…> --basis \\"<원래 근거>, 메모리 <행 id>\\"로 선반에 올리고(낱말은 ${NEURON_CLI} learn words), 이 프로젝트의 지금 상태로 남길 것이 없으면 " + S + " forget <행 id>로 메모리에서 내려요. 선반이 없으면 건너뛰어요.\\n");
}
/** 대조해 맞은 사실을 확인함으로: 근거와 확인한 날(오늘)을 적는다. 날짜 칸(사실이 맞던 날)은 그대로 둔다(묶음의 낡은 요약 판정을 흔들지 않는다) */
async function confirm(args) {
  if (!C.memory) fail("선언에 session.memory가 없어요");
  const [want, ...rest] = args, basis = rest.join(" ").replace(/\\s+/g, " ").trim();
  if (!want || !basis) fail("행 id와 근거(링크·시험·읽은 곳)를 줘요: node ${SESSION_FILE} confirm <행 id> \\"<근거>\\"");
  if (!(await sessionOwnsHere())) fail(notOwner("confirm"));
  const m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  if (m.doc) fail("메모리가 아직 문서예요: node ${SESSION_FILE} migrate로 데이터베이스로 옮겨요");
  const hit = liveMemory(m.rows).filter((r) => r.id.startsWith(want));
  if (hit.length !== 1) fail("확인할 행 " + want + "를 " + (hit.length ? "하나로 정하지 못했어요: 더 길게 줘요" : "쓰는 중인 메모리에서 찾지 못했어요"));
  if (isBundle(hit[0])) fail("행 " + want + "는 묶음이에요: 묶음은 안의 사실을 확인하고 bundle <묶음 id> --title로 요약을 맞춰요");
  const values = { [MEMORY_FIELDS.check]: MEMORY_CHECKS.checked, [MEMORY_FIELDS.basis]: basis, [MEMORY_FIELDS.checkedOn]: today() };
  // 예전 데이터베이스에 없는 나중 칸은 처음 쓸 때 더한다(remember와 같다)
  await laterFields(m, values);
  const v = await write("setCall", hit[0].id, values);
  if (v.error) fail("행 " + hit[0].id.slice(0, 8) + "에 확인을 적지 못했어요(" + why(v.error) + ")");
  stdout.write("확인했어요: " + hit[0].title + " (" + basis + ", " + today() + ")\\n");
}
/** 끝난 사실(또는 묶음)을 새 줄 없이 대체됨으로 둔다. 지우지 않는다(사실만 저장, 무효는 상태로) */
async function forget(ids) {
  if (!C.memory) fail("선언에 session.memory가 없어요");
  if (!ids.length) fail("뺄 행 id를 줘요: node ${SESSION_FILE} forget <행 id>…");
  if (!(await sessionOwnsHere())) fail(notOwner("forget"));
  const m = await memoryNow();
  if (m.error) fail("메모리를 읽지 못했어요(" + why(m.error) + ")");
  if (m.doc) fail("메모리가 아직 문서예요: node ${SESSION_FILE} migrate로 데이터베이스로 옮겨요");
  const live = liveMemory(m.rows), hits = [];
  for (const want of ids) {
    const hit = live.filter((r) => r.id.startsWith(want));
    if (hit.length !== 1) fail("뺄 행 " + want + "를 " + (hit.length ? "하나로 정하지 못했어요: 더 길게 줘요" : "쓰는 중인 메모리에서 찾지 못했어요"));
    if (!hits.includes(hit[0])) hits.push(hit[0]);
  }
  for (const r of hits) {
    const v = await write("setCall", r.id, { [MEMORY_FIELDS.state]: MEMORY_STATES.replaced });
    if (v.error) fail("행 " + r.id.slice(0, 8) + "를 대체됨으로 두지 못했어요(" + why(v.error) + ")" + (hits.indexOf(r) ? ": 앞의 행은 이미 뺐어요" : ""));
  }
  const after = m.rows.map((r) => (hits.includes(r) ? { ...r, values: { ...r.values, [MEMORY_FIELDS.state]: MEMORY_STATES.replaced } } : r));
  const left = bundleProblems(after).filter((p) => hits.some((h) => membersOf(after.find((r) => r.id === p.id) ?? { values: {} }).includes(h.id)));
  stdout.write("뺐어요(대체됨): " + hits.map((r) => memoryLine(r, m.rows).slice(2)).join(" · ") + (left.length ? "\\n" + left.map((p) => "다시 볼 것: " + p.say).join("\\n") : "") + "\\n");
}
// mirror(Claude PostToolUse 훅, Write|Edit): 에이전트 자기 메모리 폴더(…/memory/ 아래 *.md, 팀 메모리처럼 한 겹 더 들어간 것도, 저장소 밖)에 쓴 사실을 원천 메모리에 한 줄로 옮긴다.
// 세션은 자기 메모리에 쓰라는 지시를 더 세게 받아 remember를 잊는다(2026-11-05 원천 메모리가 하루 내내 그대로, 결정 "훅이 옮기기"). 같은 사실이 있으면 더하지 않는다
// 동기로 돈다: 백그라운드(async)면 실패 글이 다음 차례에야 가고, 머리 없는 세션(-p)은 끝날 때 도는 훅을 죽여 원천이 막은 쓰기(남의 주인 자리)가 소리 없이 버려졌다(2026-12-21 제보).
// 쓸 수 있나는 원천만 판정한다: 막히면 그 까닭(주인 번호)을 그대로 세션에 낸다
// @intent principle:data.fail-loudly@1 principle:code.server-judges@1
async function mirror() {
  let input = "";
  for await (const chunk of globalThis['process'].stdin) input += chunk;
  let file, given;
  try { given = JSON.parse(input) ?? {}; file = given.tool_input?.file_path; } catch { return; }
  const root = H.factsOf("stop", {}, env).root || globalThis['process'].cwd();
  if (typeof file !== "string" || !/\\/memory\\/(?:[^/]+\\/)*[^/]+\\.md$/.test(file) || /\\/MEMORY\\.md$/.test(file) || file.startsWith(root + "/") || !C.memory) return;
  let text;
  try { text = readFileSync(file, "utf8"); } catch { return; }
  const front = text.match(/^---\\n([\\s\\S]*?)\\n---\\n?([\\s\\S]*)$/);
  const desc = front?.[1].match(/^description:\\s*(.+)$/m)?.[1];
  const line = (desc ?? (front ? front[2] : text).split("\\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#")) ?? "").replace(/\\s+/g, " ").trim().slice(0, REMEMBER_MAX);
  if (!line) return;
  // 저장소 위 폴더에서 연 세션은 디스패처가 자리마다 이 훅을 돌린다: 세션 프로젝트 자리 메모리에만 옮긴다
  if (!(await sessionOwnsHere(given))) return;
  hookEvent = "after-tool";
  await remember([line], true, H.factsOf("after-tool", given, env).session);
}
const mode = argv[2];
if (mode === "start") await start();
else if (mode === "remember") await remember(argv.slice(3), false);
else if (mode === "show") await show(argv[3]);
else if (mode === "list") await list();
else if (mode === "bundle") await bundleCmd(argv.slice(3));
else if (mode === "dream") await dream(argv.slice(3));
else if (mode === "confirm") await confirm(argv.slice(3));
else if (mode === "forget") await forget(argv.slice(3));
else if (mode === "migrate") await migrate();
else if (mode === "mirror") await mirror();
else if (mode === "fold") await fold();
else if (mode === "memory-copy") await memoryCopy();
else if (mode === "memory-rows") await memoryRows();
else fail("명령: start | " + REMEMBER_USAGE + " | bundle \\"<요약>\\" <사실 id>… | bundle <묶음 id> [--add <id>…] [--remove <id>…] [--title \\"<요약>\\"] | show <행 id> | list | dream [--max <n>] | confirm <행 id> \\"<근거>\\" | forget <행 id>… | migrate | mirror | fold | memory-rows");
`;
}

/**
 * 이 모듈이 다는 훅(설정과 스스로 시험 칸이 같은 목록을 쓴다).
 * 메모리가 있으면 그 짝 맥락 책(원천 메모리 문서 id가 열쇠, concept:context)도 단다: 시작에 최근 맥락을 싣고, 끝에 새 대화 기록을 맥락 한 줄로 적는다.
 * 번호 책 세션(NPC)과 같은 명령(memory context·end)이라 세션마다 다른 길이 없다
 * @intent concept:context@1 principle:code.one-implementation@1
 */
function sessionHooks(c: NeuronConfig): Hook[] {
  const s = c.session!;
  const context = s.memory ? `${SESSION_LAUNCHER_FILE} memory %s --book ${s.memory.doc}` : null;
  return [{ by: "session", judge: "memory" as const, event: "session-start" as const, run: `${SESSION_FILE} start`, timeoutSec: 15 }, ...(s.memory ? [...(mirrorsMemory(c) ? [{ by: "session", judge: "memory" as const, event: "after-edit" as const, run: `${SESSION_FILE} mirror`, timeoutSec: 15, needs: ["edits", "memory"] as const }] : []), { by: "session", judge: "memory" as const, event: "stop" as const, run: `${SESSION_FILE} fold`, timeoutSec: 15 },
    { by: "session", judge: "memory" as const, event: "session-start" as const, run: context!.replace("%s", "context"), timeoutSec: 15 },
    { by: "session", judge: "memory" as const, event: "stop" as const, run: context!.replace("%s", "end"), timeoutSec: CONTEXT_END_TIMEOUT_SEC }] : [])];
}
/** 끝 훅의 맥락 적기 기한(초): 모델 한 번(싼 모델, 기록 24000자까지)이 드는 시간. 동기 훅이라 머리 없는 세션도 끝내기 전에 적는다 */
export const CONTEXT_END_TIMEOUT_SEC = 60;
