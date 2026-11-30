import { sessionConfigOf as parseSessionConfig } from "../../contracts/session-config";
const sessionConfigOf = parseSessionConfig; // 생성 스크립트에는 함께 실은 함수 이름을 그대로 부른다
/**
 * 만든 훅 스크립트(의존성 없이 도는 .mjs)가 함께 쓰는 글 조각(순수). 모듈은 서로 몰라야 해서(층 검사) 같은 조각을 여기 한 곳에 둔다
 * @intent principle:code.one-implementation@1
 */
import { HOOK_BUDGET_ENV, HOOK_DEADLINE_ENV } from "./hook-io";
import type { HarnessRuntime } from "../../contracts/harness";
import type { KeyProbe, SourceWire } from "../../contracts/source";

/**
 * 기기 dna 자리(순수, 한 곳): 기기에 두는 dna 파일(디스패처·자리 목록·원천 키 파일)은 모두 이 아래다. DNA_HOME이 있으면 그곳(세션 생성기가 뿌리마다 격리해 준다),
 * 없으면 홈/.dna. 자리를 따로 셈하는 곳이 생기면 격리가 한 곳씩 새므로(2026-11-08 제보: 자리 목록만 홈에 썼다) 모두 이 함수로 얻는다. 훅 스크립트에 옮겨 실어 스스로 완결
 */
export function deviceHomeOf(env: Readonly<Record<string, string | undefined>>, home: string): string {
  return (env.DNA_HOME || home.replace(/\/+$/, "") + "/.dna").replace(/\/+$/, "");
}

/** 가변 원천 사본·말 판정만 시도 상태로 옮긴다. 키는 deviceHomeOf에 남긴다. */
export function stateHomeOf(env: Readonly<Record<string, string | undefined>>, home: string): string {
  const r = sessionConfigOf(env.DNA_SESSION_CONFIG);
  if (r.kind === "bad") throw new Error(r.reason);
  return r.kind === "ok" && r.config.hookExecution?.version === 2 ? r.config.hookExecution.stateDirectory : deviceHomeOf(env, home);
}

/**
 * 이 기기의 원천 키 파일(기기 dna 자리 아래 상대 경로, 권한 600): 클라우드 세션은 환경의 네트워크 시크릿이 키를 붙이고, 사람 기기에서 연 세션(Mac의 Claude·Codex)은 이 파일을 읽는다.
 * 환경 변수가 먼저다. 파일 이름은 키 이름(원천 종류가 프로젝트 이름으로 짓는다, 금고 이름과 같다)
 */
export const deviceKeyFile = (keyName: string): string => `keys/${keyName}`;

/**
 * 세션 프록시 다시 돌기: 네트워크 시크릿은 세션 프록시(HTTPS_PROXY)를 거친 요청에만 붙는다. node의 fetch는 그 변수를 보지 않아 프록시를 건너뛰므로(2026-11-02 401),
 * 보게 해서 한 번 다시 돈다(NODE_USE_ENV_PROXY: Node 22.21·24.5부터, 모르는 판은 무시하고 그대로 돈다). 앞에 `const { argv, env, exit, execPath } = globalThis['process'];`가 있어야 한다
 */
export const PROXY_RESPAWN = `// 네트워크 시크릿은 세션 프록시(HTTPS_PROXY)를 거친 요청에만 붙는다. node의 fetch는 그 변수를 보지 않아 프록시를 건너뛰므로(2026-11-02 401),
// 보게 해서 한 번 다시 돈다(NODE_USE_ENV_PROXY: Node 22.21·24.5부터, 모르는 판은 무시하고 그대로 돈다)
if ((env.HTTPS_PROXY || env.https_proxy) && !env.NODE_USE_ENV_PROXY) {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(execPath, argv.slice(1), { env: { ...env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" }, stdio: "inherit" });
  exit(r.status ?? 1);
}`;

/**
 * 훅 기한 안에서만 바깥을 기다리는 글 조각(훅 스크립트 둘이 같이 싣는다): 바깥에 묻는 곳은 제 시간 넘김을 hookWait(ms)로 감싼다.
 * 기한(hook-io HOOK_DEADLINE_ENV)이 다 되면 0이라 바로 끊기고, 부른 곳은 받지 못한 것으로 끝까지 돈다.
 * 앞에 env·Clock과 함수 hookWaitMs·hookDeadlineOf·hookOuterOf가 있어야 한다
 */
export const HOOK_WAIT_RUNTIME = `// 훅 기한(${HOOK_DEADLINE_ENV}) 안에서만 바깥을 기다린다: 기한이 다 되면 묻지 않고(0) 받지 못한 것으로 끝까지 돈다(끊기면 시작 훅 증거가 서지 않는다)
// 기한이 없으면(하네스가 직접 돌린 훅) 뜬 때 + 세우기가 명령 앞에 실은 예산(${HOOK_BUDGET_ENV})이 기한이다
const hookWait = (ms) => hookWaitMs(ms, hookOuterOf(env, globalThis['performance'].timeOrigin), Clock.now());`;

/**
 * 세션 설정의 원천 키가 가리키는 공간을 아는 글 조각(훅 스크립트 둘이 같이 싣는다): 세션 시작 훅이 한 번 원천에 묻고(learnKeySpace) 기기 임시 폴더에 둔다.
 * 파일 이름은 키의 해시라 키 값은 적지 않는다. 다른 훅은 둔 것만 읽는다(묻지 않는다: 고치기 직전처럼 잦은 훅이 원천을 부르지 않게).
 * sessionConfigNow(() => 자리들)는 키만 준 세션 설정에 프로젝트 이름을 채운 것(projectOfKeySpace)이다.
 * 키를 묻는 길(probe)은 선언의 원천 종류가 고른 것(깔린 원천 표의 probe, 조립 지점이 넘긴다)이고, 원천이 없으면 없다(묻지 않고 원천이 없다고 알린다).
 * 앞에 env·hookWait(HOOK_WAIT_RUNTIME)·원천 길(wire, wireRuntime)과 C.sessionDir·C.sessionConfigEnv·C.origin·C.originEnv·C.source(선언의 원천), 함수 sessionConfigOf·configKeyOf·keySpaceFileName·keySpaceOfCache·projectOfKeySpace와
 * 그 길의 함수(keyProbeFunctions)가 있어야 한다. 이 글은 길의 이름만 부른다(keyProbe)
 */
export function keyProbeFunctions(probe: KeyProbe | undefined): readonly ((...args: never[]) => unknown)[] {
  return probe ? [...probe.uses, probe.homeOfAnswer, probe.nameOfAnswer] : [];
}
const KEY_SPACE_BODY = `// 세션 설정의 원천 키(keys.source)가 가리키는 공간: 세션 시작에 한 번 원천에 묻고 기기 임시 폴더에 둔다(이름은 키의 해시)
const KS = { fs: await import("node:fs"), path: await import("node:path"), os: await import("node:os"), crypto: await import("node:crypto") };
const configKey = () => { const k = configKeyOf(sessionConfigOf(env[C.sessionConfigEnv]), C.sessionConfigEnv, env); return k.kind === "key" ? k.key : undefined; };
const keySpaceFile = (k) => KS.path.join(KS.os.tmpdir(), C.sessionDir, keySpaceFileName(KS.crypto.createHash("sha256").update(k).digest("hex")));
const keySpaceKnown = () => { const k = configKey(); if (!k) return undefined; try { return keySpaceOfCache(KS.fs.readFileSync(keySpaceFile(k), "utf8")); } catch { return undefined; } };
async function learnKeySpace() {
  // 프로젝트 id를 준 설정은 키의 공간을 묻지 않는다(id로 고른다, projectOfId)
  const read = sessionConfigOf(env[C.sessionConfigEnv]);
  if (read.kind === "ok" && read.config.projectId) return undefined;
  const k = configKey();
  if (!k || keySpaceKnown()) return undefined;
  const o = (C.originEnv && env[C.originEnv]) || C.origin;
  if (!o || !keyProbe || !wire) return "세션 설정의 원천 키로 프로젝트를 고르지 못했어요: 이 자리 선언에 원천(intent.source)이 없어요";
  const r = await wire.send({ where: o, key: k, conf: C.source ?? {} }, keyProbe.call, hookWait(8000));
  const got = keyProbe.homeOfAnswer(r);
  if (got.kind !== "ok") return "세션 설정(" + C.sessionConfigEnv + ")의 원천 키로 프로젝트를 고르지 못했어요(" + got.reason + "). 짐작하지 않아요: 설정을 준 쪽(사람·환경)에 알려요";
  try { KS.fs.mkdirSync(KS.path.dirname(keySpaceFile(k)), { recursive: true }); KS.fs.writeFileSync(keySpaceFile(k), JSON.stringify(got.space), { mode: 0o600 }); } catch {}
  return undefined;
}
// 자리 목록(places, 함수)은 프로젝트 id나 키의 공간을 알 때만 읽는다(잦은 훅이 기기 자리 목록을 매번 읽지 않게)
// 설정이 말한 키 자리가 비었으면 설정을 못 읽은 것과 같다(다른 키로 프로젝트를 고르지 않는다)
const sessionConfigNow = (places) => { const r = sessionConfigOf(env[C.sessionConfigEnv]), k = configKeyOf(r, C.sessionConfigEnv, env); if (k.kind === "bad") return k; if (r.kind === "ok" && r.config.projectId) return projectOfId(r, places()); const ks = r.kind === "ok" ? keySpaceKnown() : undefined; return ks ? projectOfKeySpace(r, ks, places()) : r; };`;
export const keySpaceRuntime = (probe: KeyProbe | undefined): string => `// 원천 종류가 고른 키 묻는 길: 주소와 답 풀이(원천이 없으면 null)
const keyProbe = ${probe ? `{ call: ${JSON.stringify(probe.call)}, homeOfAnswer: ${probe.homeOfAnswer.name}, nameOfAnswer: ${probe.nameOfAnswer.name} }` : "null"};
${KEY_SPACE_BODY}`;

/**
 * 원천 길(SourceWire)을 스크립트에 싣는다: 함수는 embedFunctions로 옮기고(wireFunctions), 이 글이 그 이름을 묶어 `wire`로 둔다.
 * 스크립트는 원천의 길·몸·답 모양·머리글을 모르고 wire.…Call(요청 짓기)·wire.send(보내기)·wire.…Of(답 읽기)만 부른다. 원천이 없으면 null
 */
export function wireFunctions(wire: SourceWire | undefined): readonly ((...args: never[]) => unknown)[] {
  if (!wire) return [];
  const { uses, ...fns } = wire;
  return [...(Object.values(fns) as ((...args: never[]) => unknown)[]), ...uses];
}
export const wireRuntime = (wire: SourceWire | undefined): string =>
  `// 원천 종류가 고른 원천 길: 요청 짓기(…Call, 속은 그 길만 안다)·보내기(send)·답 읽기(…Of)
const wire = ${wire ? `{ ${Object.entries(wire).filter(([k]) => k !== "uses").map(([k, f]) => `${k}: ${(f as { name: string }).name}`).join(", ")} }` : "null"};`;

/**
 * 재기 싱크에 보내는 길(MetricWire)을 스크립트에 싣는다: 함수는 embedFunctions로 옮기고(metricWireFunctions), 이 글이 그 이름을 묶어 `metricWire`로 둔다.
 * 스크립트는 싱크의 길·몸 모양을 모르고 metricWire.bodiesOf(요청 몸들)·metricWire.requestOf(보낼 요청)만 부른다
 */
type Fn = (...args: never[]) => unknown;
/**
 * 하네스 구현 하나가 입구 스크립트에 싣는 몫(끼울 자리의 계약): 그 하네스가 돌 때 쓰는 것(harness: id·번역·증거·환경 변수, 깐 하네스 표 HARNESS_TABLE의 한 줄),
 * 입구 설정(C)에 더하는 칸, 옮겨 싣는 순수 함수, 하네스 훅 표(HARNESS_HOOKS)에 제 줄을 더하는 글.
 * 입구는 깐 하네스 표(우리 층의 조립 지점)가 준 것만 싣고 하네스 이름을 모른다
 */
export type HarnessScript = { readonly harness: HarnessRuntime; readonly conf: Readonly<Record<string, unknown>>; readonly functions: readonly Fn[]; readonly runtime: string };

/** 깐 하네스 표(HARNESS_TABLE)의 번역 함수들: embedFunctions로 옮긴다(같은 함수를 여러 하네스가 써도 한 번만 실린다) */
export function harnessTableFunctions(hs: readonly HarnessScript[]): readonly Fn[] {
  const fns = hs.flatMap((h) => [h.harness.factsOf, h.harness.outputOf] as Fn[]);
  // 이름으로 부르니 맨 위에 이름으로 놓이는 함수(function 이름(…))만 받는다: 화살표·메서드 모양은 옮기면 이름이 없거나 문법이 틀린다
  const bad = fns.filter((f) => !/^function [A-Za-z_$][\w$]*\s*\(/.test(String(f)));
  if (bad.length) throw new Error(`깐 하네스의 번역은 이름 있는 함수(function 이름(…))로 둬요: ${hs.filter((h) => bad.includes(h.harness.factsOf as Fn) || bad.includes(h.harness.outputOf as Fn)).map((h) => h.harness.id).join(", ")}`);
  // 다른 함수가 같은 이름이면 표가 이름으로 부를 때 하나가 다른 하나를 가린다: 조립에서 멈춘다(같은 함수를 여러 하네스가 같이 쓰는 것은 된다, 전화 대화 4dbeaaa9206a31fcbf71 차례 2)
  const clash = sameNameOf(fns);
  if (clash.length) throw new Error(`깐 하네스의 번역 함수 이름이 다른 함수와 겹쳐요(하네스마다 다른 이름을 둬요): ${clash.join(", ")} — ${hs.filter((h) => clash.includes(h.harness.factsOf.name) || clash.includes(h.harness.outputOf.name)).map((h) => h.harness.id).join(", ")}`);
  return fns;
}
/**
 * 깐 하네스 표를 입구 스크립트에 싣는다(`const HARNESS_TABLE = {...}`): 번역은 옮긴 함수의 이름으로, 나머지는 값으로. 입구의 맨 앞(harnessOf·runtimeOf를 부르기 전)에 둔다.
 * 앞에 harnessTableFunctions를 옮겨 실어야 한다
 */
export const harnessTableRuntime = (hs: readonly HarnessScript[]): string =>
  `// 깐 하네스 표(조립이 고른 하네스마다 한 줄: id → 번역·증거·환경 변수). 입구는 이 표로만 하네스를 고르고 이름을 모른다
const HARNESS_TABLE = { ${hs.map(({ harness: { id, factsOf, outputOf, ...rest } }) => `${JSON.stringify(id)}: { factsOf: ${factsOf.name}, outputOf: ${outputOf.name}, ...${JSON.stringify({ id, ...rest })} }`).join(", ")} };`;
/** 재기 싱크에 보내는 길의 옮겨 싣는 몫(모양만: 이 층은 재기 층을 가져오지 않는다, metrics/ports MetricWire가 이 모양을 채운다) */
type EmbeddedMetricWire = { readonly bodiesOf: Fn; readonly requestOf: Fn; readonly uses: readonly Fn[] };
export function metricWireFunctions(wire: EmbeddedMetricWire): readonly ((...args: never[]) => unknown)[] {
  return [wire.bodiesOf, wire.requestOf, ...wire.uses];
}
export const metricWireRuntime = (wire: EmbeddedMetricWire): string =>
  `// 깐 재기 싱크에 보내는 길: 요청 몸 나누기(bodiesOf)·보낼 요청(requestOf, 속은 그 길만 안다)
const metricWire = { bodiesOf: ${wire.bodiesOf.name}, requestOf: ${wire.requestOf.name} };`;

/**
 * 순수 함수를 스크립트 글로 옮긴다(같은 구현을 두 번 쓰지 않게). 함수는 스스로 완결되어야 한다(인자·내장·함께 옮긴 함수만 부른다).
 * 옮기는 도구(tsx·esbuild)가 이름 붙이기(__name)를 끼워 넣을 수 있어 그 받침을 먼저 둔다
 */
export function embedFunctions(fns: readonly ((...args: never[]) => unknown)[]): string {
  // 옮긴 함수가 가져온(import) 이름을 부르면 스크립트에선 그 이름이 없어 돌 때 터진다. 시험 실행기(vitest)는 가져온 이름을 __vite_ssr_import_N__으로 바꿔 두므로,
  // 스크립트를 만드는 모든 시험에서 여기서 분명히 멈춘다(2026-11-07 renderReview가 DNA_CLI를 가져와 부른 일). 값이 필요하면 같은 파일의 이름으로 두고 embedValues로 싣는다
  const leaked = fns.filter((f) => /__vite_ssr_import_\d+__/.test(String(f))).map((f) => f.name);
  if (leaked.length) throw new Error(`스크립트에 옮길 함수가 가져온 이름을 불러요: ${leaked.join(", ")}`);
  // 같은 함수를 두 몫이 함께 실어도(깐 하네스 표의 번역과 훅 입출력 함수 등) 한 번만 싣는다: 모듈 맨 위에 같은 이름의 함수를 두 번 두면 문법 오류다
  // 다른 함수가 같은 이름이면 하나만 실을 수 없으니 멈춘다(어느 것이 돌지 짐작하지 않는다)
  const clash = sameNameOf(fns);
  if (clash.length) throw new Error(`스크립트에 옮길 다른 함수들이 이름이 같아요: ${clash.join(", ")}`);
  return ["const __name = (f) => f;", ...[...new Set(fns)].map((f) => String(f))].join("\n");
}
/** 같은 이름을 가진 서로 다른 함수의 이름(같은 함수가 여러 번 온 것은 겹침이 아니다) */
function sameNameOf(fns: readonly ((...args: never[]) => unknown)[]): string[] {
  const seen = new Map<string, unknown>(), out = new Set<string>();
  for (const f of fns) {
    const had = seen.get(f.name);
    if (had !== undefined && had !== f) out.add(f.name);
    else seen.set(f.name, f);
  }
  return [...out];
}

/**
 * 옮긴 함수가 부르는 이름(값)을 같은 이름으로 싣는다: 정규식은 글 그대로, 나머지는 JSON. 함수가 이 이름을 가져온 글이 아니라 같은 파일의 이름으로 부를 때만 맞다
 */
export function embedValues(values: Readonly<Record<string, unknown>>): string {
  return Object.entries(values).map(([k, v]) => `const ${k} = ${v instanceof RegExp ? String(v) : JSON.stringify(v)};`).join("\n");
}
