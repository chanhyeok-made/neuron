import { NEURON_KEY_ENV } from "./setup/domain/neuron-draw";
import { DNA_PROJECT_LIST } from "./contracts/org";
export { checkSupplierFiles } from "./setup/adapters/hook-suppliers";
import { assembly, harnessTable, sources } from "./assembly";
import type { Harness } from "./contracts/harness";
import { START_LEDGER_ENV } from "./contracts/start-waste";
import { ORG } from "./contracts/org";
import { COPIES_DIRS, copiesRootOr } from "./contracts/org-shape";
import { declaredTrustProblems } from "./setup/domain/declared";
import { SESSION_DIR_ENV } from "./setup/domain/session-files";
/** 조립 지점: 저장소 폴더와 환경 변수로 포트에 어댑터를 붙인다. 비밀(환경 변수)을 읽는 곳은 여기 하나다 */
import { DEVICE_KEY_COMMAND } from "./setup/domain/agent-cli";
import { deviceKeyFile } from "./setup/domain/script";
import { configKeyOf, harnessesOf, keyOnlyRefused, keySpaceFileName, keySpaceOfCache, projectOfId, SESSION_CONFIG_ENV, type SessionConfigRead, sessionConfigOf, sourceKeyFor, type SourceSpace, type SpacedPlace } from "./contracts/session-config";
import { askKeySpace, keep, keySpaceDir, readKept, sha256Hex } from "./setup/adapters/key-space";
/** sha256 16진수(순수 쓰임새에 넣는 해시, 예: 서버 그리기의 조직 값 지문) */
export { sha256Hex };
import type { ToolRun } from "./contracts/tool";
import { sourceInbox } from "./feedback/adapters/source";
import type { FeedbackInbox } from "./feedback/ports";
import { httpRemote } from "./setup/adapters/http";
import { itemsPath } from "./setup/domain/neuron-rows";
import { type NeuronBearer, neuronGet, neuronRender, neuronSource, neuronStore } from "./setup/adapters/neuron-source";
import type { Source } from "./contracts/source";
import { mirrorFollow, type MirrorFollow, mirrorTally, type MirrorTally } from "./source/adapters/mirror-source";
import { neuronSend } from "./source/adapters/neuron-wire";
import { type StoreAt, storeSource, type StoreKeyInfo, type StoreSend } from "./source/adapters/store-source";
import { partStore } from "./setup/adapters/part-store";
import { storeAdmin, storePartWrites } from "./setup/adapters/store-setup";
import { assertionBearer } from "./setup/adapters/neuron-assertion";
import { githubUpstream } from "./setup/adapters/github-upstream";
export { saidStoreAt } from "./setup/adapters/said-store";
import { METRIC_SINK, wireSink } from "./metrics/adapters/wire-sink";
import { spoolDue, spooledSink, spoolQueue } from "./metrics/adapters/spool";
import type { MetricQuery, MetricQueue, MetricSink, Stamp } from "./metrics/ports";
import { type DnaConfig, type DnaDeclaration, type DocSourceConfig, declarationOf as declarationWith, metricsOf, PASSED_ENV, sourceOf } from "./setup/domain/config";
import { type DnaPlaces, setupKeyOrder, standingKeyOrder } from "./setup/domain/key-shape";
import { withGrants } from "./setup/domain/doc-grants";
import { withShelfReads } from "./setup/domain/receives";
import type { DocGrant } from "./contracts/project";
import { seenDocs, seenUnder } from "./setup/adapters/part-store";
import { sourceProjects } from "./setup/adapters/source-projects";
import type { ProjectStore } from "./contracts/project";
import { nodeDirs, nodeFiles } from "./setup/adapters/node-files";
import { ledgeredDocs } from "./setup/adapters/start-ledger";
import { commandKeySink, runAway, registryReleases, processShell, repoOf as gitRepoOf } from "./setup/adapters/process";
export { initTrailsAt } from "./setup/adapters/init-trail";
import { ghRepoFiles } from "./setup/adapters/github-repo-files";
import type { RepoFiles } from "./setup/ports";
import type { ApprovalAsk, Approvals, Dirs, NoPhone, DocSource, KeySink, NeuronStore, Ports, Proposals, RoutinePhone, RulesPorts, SaidPhone, ShelfUpstream, SourceWrites, UpdatePorts } from "./setup/ports";
import { TOOLS } from "./tools";
import { type AscSettings, ascRun } from "./tools/asc";
import { ascHttp } from "./tools/asc/adapters/http";
import { harnessEnvOf } from "./setup/domain/hook-io";
import { harnessBinOf, requirementsSeen, type RequirementSeen } from "./contracts/selftest";
import { nodeSelftestPlace } from "./selftest/adapters/node";
import type { SelftestPlace } from "./selftest/ports";
import { vitestAt, vitestRunner } from "./testaudit/adapters/vitest";
import { nodeTestArgsAt, nodeTestRunner } from "./testaudit/adapters/node";
import { goModAt, goTestRunner } from "./testaudit/adapters/go";
import { swiftPackageAt, swiftTestRunner } from "./testaudit/adapters/swift";
import { xcodeProjectAt, xcodebuildTestRunner, type XcodebuildOptions } from "./testaudit/adapters/xcodebuild";
import { pickRunner, type RunnerName, type RunnerSeen } from "./testaudit/domain/runners";
import { mutationReportAt } from "./testaudit/adapters/mutation-report";
import { osMachineGauge } from "./testaudit/adapters/machine";
import type { EvalModel } from "./evals/ports";
import { OPENROUTER_BASE_ENV, OPENROUTER_KEY_ENV, openRouterModel } from "./evals/adapters/openrouter";
import type { MachineGauge, MutationSource, TestRunner } from "./testaudit/ports";

import { atFor, primarySource, remoteFor, snapshotted, sourceBlocked, sourceDocsFor, sourceFor, sourceKeyOf, type SourcePrimary, sourceWrapped } from "./source-access";
import { sourcePlaces } from "./setup/adapters/source-places";
import { canonicalPlaceRoot } from "./setup/adapters/place-roots";
import { placesFailure } from "./setup/domain/trusted-places";
export { placesFailure } from "./setup/domain/trusted-places";
import type { PlacesFailure } from "./contracts/places";
import type { PlacesPorts } from "./setup/domain/trusted-places";
export { declaredDocsFor, declaredStoreFor, homeSourceOf, sourceAdminFor, sourceDocsFor, sourceFor, sourceKeyOf, sourceStoreFor, type SourcePrimary, type SourceSnapshots, sourceWrapped, sourceBlocked, useSourceBlocked, useSourcePrimary, useSourceSnapshots } from "./source-access";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * neuron에 드는 길(걸음 2 새 그리기 나란히): 주소와 Bearer 길을 고른다. 고르는 것은 사람이 준 것 하나뿐이고 실패하면 다른 길로 돌아가지 않는다(rule:dna.key-no-fallback).
 * - 기본: 이 자리 번호의 전화망 확인표(받는 곳·열쇠 이름은 조립의 전화기 assembly().phone.env, 받는 쪽은 조직 값 neuron.aud). neuron이 번호를 구성원으로 읽어 기록이 자리마다 남는다
 * - keyEnv를 주면(--key-env): 그 환경 변수의 서비스 열쇠. 주소는 NEURON_SERVICE_URL이 있으면 그것(로컬 서버 시험), 없으면 조직 값 neuron.url
 * 없으면 무엇이 없는지 글로(짐작해 비우지 않는다)
 * @intent rule:dna.key-no-fallback@1 principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
export function neuronAccessFor(env: Env, scope: "read" | "write", keyEnv?: string): { url: string; bearer: NeuronBearer } | { error: string } {
  const n = ORG.neuron;
  if (keyEnv) {
    const url = env.NEURON_SERVICE_URL ?? n?.url, key = env[keyEnv];
    if (!url) return { error: "NEURON_SERVICE_URL도 조직 값 neuron.url도 없어요" };
    if (!key) return { error: `${keyEnv}가 없어요` };
    return { url, bearer: async () => key };
  }
  if (!n) return { error: "조직 값에 neuron(주소·aud)이 없어요: 조직 값에 neuron 칸을 줘요(docs/README.md)" };
  const names = assembly().phone.env, url = env[names.assertionUrl], key = env[names.assertionKey];
  // 확인표 없는 문(CI·사람 손)은 서비스 열쇠 NEURON_KEY로 든다(확인표가 있으면 늘 확인표: 실패해도 열쇠로 돌아가지 않는다)
  if ((!url || !key) && env[NEURON_KEY_ENV]) return neuronAccessFor(env, scope, NEURON_KEY_ENV);
  if (!url || !key) return { error: `${names.assertionUrl}·${names.assertionKey}도 ${NEURON_KEY_ENV}도 없어요: 자리는 전화망 확인표 열쇠를 세션에 줘요(자리 주인에게 neuron aud 허락을 부탁해요), CI·손은 neuron 읽기 열쇠를 ${NEURON_KEY_ENV}로 줘요` };
  return { url: n.url, bearer: assertionBearer({ url, key, aud: n.aud, scope }) };
}

/** neuron 원천(읽기만): 모으기·모듈이 지금 원천과 같은 코드로 돈다 */
export function neuronDocsFor(env: Env, keyEnv?: string): DocSource | { error: string } {
  const a = neuronAccessFor(env, "read", keyEnv);
  return "error" in a ? a : neuronSource(neuronGet(a.url, a.bearer));
}

/**
 * neuron 원천(읽기·쓰기, 설계 95cb1896 11-2 길 A′): 원천 포트를 문서 저장 길 위에(storeSource) 짓고, 요청은 neuron 서버의 원천 길(POST /v1/store)로 보낸다.
 * 쓰기 판정과 바뀐 기록은 서버가 항목 쓰기와 같은 함수로 한다. why는 바뀐 기록에 남는 까닭이다. Bearer는 부를 때마다 받는다(확인표는 기한 전에 새로)
 */
/** neuron 자리 짓기의 안내: neuron은 원천 키가 없고 번호의 확인표(전화망 열쇠)로 닿는다 */
export const NEURON_ADMIN_GUIDE = {
  renew: "neuron은 원천 키가 없어 늘릴 키가 없어요: 확인표는 자리가 기한 전에 새로 받아요",
  newKey: "neuron은 원천 키를 만들지 않아요: 이 번호의 확인표가 neuron 쓰기(aud)를 받았는지 자리 주인에게 확인해요.",
} as const;

/**
 * 쓰기 정본 neuron(걸음 8 쓰기 넘김, 대화 e2d87d4b7d9755ca36b7): 원천 포트의 읽기·쓰기와 프로젝트 DB의 부분 쓰기를 neuron 원천 길(POST /v1/store)로 보낸다. why는 바뀐 기록의 까닭이다.
 * 키 사실 가운데 남은 날(끝나지 않음)·쓸 수 있나(쓰기와 같은 판정)·공간은 neuron이 답하고, 선언의 원천은 짓지 않는다(키 걷기 2단계). 키 자신(whoami·keyName)만 source-access가 원천 키로 묻는다.
 * 지금 원천에 그림자를 두지 않는다: 지금 원천(문서 원천)은 새 행의 id를 스스로 정해 neuron이 정한 id를 받지 못한다(principle:data.fixed-ids). 앞의 나란히 쓰기는 2026-12-18 05:11Z 뒤 어긋남 0, 읽기는 2026-12-19 04:05Z 뒤 neuron만이었다(principle:code.side-by-side)
 * @intent rule:org.source-in-neuron@1 principle:data.fixed-ids@1 principle:code.side-by-side@1
 */
export function neuronPrimaryFor(env: Env, why: string): { primary: SourcePrimary } | { error: string } {
  const at = neuronStoreAtFor(env, why);
  if ("error" in at) return at;
  const number = env[assembly().phone.env.number];
  return {
    primary: {
      source: storeSource(at),
      store: (home, read) => partStore({ home }, storePartWrites(at), read),
      // 자리 짓기도 같은 길(키 걷기 3-3): 원천 키를 만들지 않으니, 막히면 키 대신 이 번호의 확인표 허락을 고친다
      admin: storeAdmin(at, NEURON_ADMIN_GUIDE),
      origin: at.at.where,
      // 사본 자리는 neuronSeatDocsFor와 같이 neuron 주소와 이 번호로 가른다: 같은 번호면 neuron이 보이는 것이 같다
      scope: number ? `number:${number}` : env[assembly().phone.env.assertionKey] ?? (env[NEURON_KEY_ENV] ? `key:${sha256Hex(env[NEURON_KEY_ENV]!).slice(0, 16)}` : ""),
    },
  };
}

/**
 * 따라 쓰기(설계 95cb1896 9절 가): 입구 스크립트(session.mjs·agent.mjs)가 선언의 원천에 바로 쓴 것을 같은 요청으로 neuron 원천 길(POST /v1/store)에도 보내고, 되읽어 견준 수를 tally에 센다.
 * 보내기는 명령을 붙잡지 않게 5초까지만 기다린다(principle:code.contain-failure). neuron에 닿을 길(확인표·조직 값)이 없으면 그 까닭
 * @until 2027-02-28 입구 스크립트가 neuron에 바로 쓰면(쓰기 넘김 2단계) source-mirror와 이 함수를 걷는다
 */
export function neuronMirrorFor(env: Env, why: string): { follow: (primary: Pick<Source, "read">) => MirrorFollow; tally: MirrorTally } | { error: string } {
  const a = neuronAccessFor(env, "write");
  if ("error" in a) return a;
  const tally = mirrorTally();
  const shadow = async (call: Parameters<StoreSend>[1]) => {
    try { return await neuronSend({ where: a.url, key: await a.bearer(), conf: { why } }, call, 5000); } catch (e) { return { error: (e as Error).message, unreached: true as const }; }
  };
  return { follow: (p) => mirrorFollow(p, shadow, tally), tally };
}

export function neuronStoreSourceFor(env: Env, why?: string, keyEnv?: string): (Source & StoreKeyInfo) | { error: string } {
  const at = neuronStoreAtFor(env, why, keyEnv);
  return "error" in at ? at : storeSource(at);
}

/** neuron 원천 길에 닿는 곳(원천 포트·프로젝트 DB 부분 쓰기가 같이 쓴다): Bearer는 부를 때마다 받는다(확인표는 기한 전에 새로) */
function neuronStoreAtFor(env: Env, why?: string, keyEnv?: string): StoreAt | { error: string } {
  const a = neuronAccessFor(env, "write", keyEnv);
  if ("error" in a) return a;
  const send: StoreSend = async (at, call, waitMs) => neuronSend({ ...at, key: await a.bearer() }, call, waitMs);
  return { send, at: { where: a.url, conf: why ? { why } : {} }, waitMs: 0, name: "neuron 원천" };
}

/**
 * 자리 prepare가 문서를 읽는 neuron(걸음 8 읽기 넘김): inner(재기 감싸개)를 neuron 읽기 바로 위에 두고, 그 위에 지금 원천과 같은 기기 사본 층을 씌운다
 * (neuron이 잠깐 막히면 지난 사본으로 연다). 사본 자리는 neuron 주소와 이 번호로 가른다: 같은 번호면 neuron이 보이는 것이 같다(확인표는 띄울 때마다 새로 받는다).
 * 읽은 문서는 지금 원천 포트처럼 시작 낭비 기록(START_LEDGER)에 남긴다
 */
export function neuronSeatDocsFor(env: Env, inner: (d: DocSource) => DocSource = (d) => d): DocSource | { error: string } {
  const a = neuronAccessFor(env, "read");
  if ("error" in a) return a;
  const number = env[assembly().phone.env.number];
  const copied = snapshotted(inner(neuronSource(neuronGet(a.url, a.bearer))), a.url, number ? `number:${number}` : env[assembly().phone.env.assertionKey] ?? "", null);
  return ledgeredDocs(copied, env[START_LEDGER_ENV])!;
}

/** neuron 서버 그리기를 부르는 길(걸음 2 ②, render diff --server): 그리기는 읽기만 하니 읽기 확인표로 */
export function neuronRenderFor(env: Env, keyEnv?: string): ((req: unknown) => Promise<unknown>) | { error: string } {
  const a = neuronAccessFor(env, "read", keyEnv);
  return "error" in a ? a : neuronRender(a.url, a.bearer);
}

/**
 * neuron 항목 읽기(걸음 6c 도구 훅 나란히, 읽기 확인표): 길이 없으면 undefined(render diff가 이 견줌만 건너뛴다, 문서 길은 neuronDocsFor가 먼저 막는다).
 * kinds를 주면 그 종류만 묻는다(서버가 거른다). 거르기를 모르는 옛 서버가 모두 줘도 여기서 한 번 더 거른다
 */
export function neuronItemsFor(env: Env, keyEnv?: string, kinds?: readonly string[]): (() => Promise<readonly { id: string; kind: string; body: unknown }[]>) | undefined {
  const a = neuronAccessFor(env, "read", keyEnv);
  if ("error" in a) return undefined;
  const get = neuronGet(a.url, a.bearer);
  return async () => {
    const items = ((await get(itemsPath(kinds ?? []))) as { items: { id: string; kind: string; body: unknown }[] }).items;
    return kinds?.length ? items.filter((i) => kinds.includes(i.kind)) : items;
  };
}

/** neuron에 들이는 길(걸음 2 자리마다): 쓰기 확인표로(쓰기 표는 읽기도 된다) */
export function neuronStoreFor(env: Env, keyEnv?: string): NeuronStore | { error: string } {
  const a = neuronAccessFor(env, "write", keyEnv);
  return "error" in a ? a : neuronStore(a.url, a.bearer);
}

/** dna에 있는 플랫폼 도구(세우기에는 값으로 넘긴다) */
export const tools = () => TOOLS;

/** 꾸러미 파일(읽기만): 조직이 싣는 사본(COPIES_DIRS 아래)은 문이 받은 사본 뿌리, 나머지(틀 코드·package.json)는 이 꾸러미 폴더 */
export function bundledFiles(own: string = new URL("..", import.meta.url).pathname): NonNullable<Ports["bundled"]> {
  const pkg = nodeFiles(own), copies = nodeFiles(copiesRootOr(own));
  const at = (p: string) => (COPIES_DIRS.some((d) => p === d || p.startsWith(`${d}/`)) ? copies : pkg);
  return { read: (p) => at(p).read(p), list: (d) => at(d).list(d) };
}

/**
 * 원천 키는 환경 변수에 없어도 된다: 클라우드 세션이면 키 없이 보내고 네트워크 시크릿(프록시)이 원천 주소로 가는 요청에 머리를 붙인다.
 * 세션이 돌리는 코드(의존성 설치 스크립트·모델이 만든 명령)는 키를 보지 못한다. apply·check도 제보·제안과 같은 길(sourceKeyOf)로 읽는다.
 * 그렇게 키 없이 읽은 원천의 키 이름은 "있다"로 본다(사람 할 일로 띄우지 않는다): 정말 없으면 읽기가 막혀 그 까닭이 네트워크 시크릿을 보라는 말과 함께 드러난다(principle:data.fail-loudly)
 * @intent principle:data.fail-loudly@1
 */
export function portsFor(root: string, env: Env, onRead?: (r: Awaited<ReturnType<DocSource["read"]>>) => void): Ports {
  const proxied = new Set<string>();
  return {
    // 자리와, 저장소 여럿을 붙인 세션의 세션 폴더(자리 위, 같은 칸을 한 번 두는 곳) 안에서만 읽고 쓴다
    files: nodeFiles(root, env[SESSION_DIR_ENV] ? [env[SESSION_DIR_ENV]!] : []),
    // dna 꾸러미 루트(src/app.ts의 한 겹 위)의 package.json, 그리고 조직이 싣는 꾸러미 사본(문이 받은 뿌리: 전역 사본 intents/·스킬 선반)을 키 없이 읽는다
    bundled: bundledFiles(),
    docs: (s) => {
      const d = ledgeredDocs(observedDocs(sourceDocsFor(s, env), onRead), env[START_LEDGER_ENV]);
      // 키 없이 도는 원천(keyEnv 없음)은 붙일 키가 없다: 네트워크 시크릿을 보라는 말을 달지 않는다
      if (!d || !s.keyEnv || env[s.keyEnv]) return d;
      proxied.add(s.keyEnv);
      const hint = proxiedHint(s, env);
      return {
        read: async (id, opts) => { const r = await d.read(id, opts); return r.ok ? r : { ...r, error: r.error + hint }; },
        ...(d.daysLeft ? { daysLeft: () => d.daysLeft!() } : {}),
        ...(d.keyName ? { keyName: () => d.keyName!() } : {}),
        ...(d.whoami ? { whoami: () => d.whoami!() } : {}),
        ...(d.writable ? { writable: (id: string) => d.writable!(id) } : {}),
        ...(d.space ? { space: (id: string) => d.space!(id) } : {}),
      };
    },
    remote: remoteFor(httpRemote),
    // NEURON_KEY는 neuron에 드는 길이다: 자리는 확인표가 같은 몫을 한다
    secrets: (name) => !!env[name] || proxied.has(name) || (name === NEURON_KEY_ENV && !!env[assembly().phone.env.assertionUrl] && !!env[assembly().phone.env.assertionKey]),
    ...(env.GITHUB_ACTIONS === "true" && env[PASSED_ENV] !== undefined ? { passed: env[PASSED_ENV]!.split(",").map((s) => s.trim()).filter(Boolean) } : {}),
  };
}

/** 원천 읽기를 지켜보는 덧씌움: 읽기마다 결과를 지켜보는 쪽(재기)에 넘기고 그대로 돌려준다. 지켜보는 쪽이 없으면 그대로 */
function observedDocs(d: DocSource | null, onRead?: (r: Awaited<ReturnType<DocSource["read"]>>) => void): DocSource | null {
  if (!d || !onRead) return d;
  return { ...d, read: async (id, opts) => { const r = await d.read(id, opts); try { onRead(r); } catch {} return r; } };
}

/** dna update: 저장소 파일, 판 태그(git), 명령(npm·새로 깐 dna) */
/** 자리가 준 키 받는 곳(조립이 정한 환경 변수의 명령). 없으면 null: init은 이 기기의 키 파일에 둔다 */
export const keySinkFor = (env: Env): KeySink | null => ((v) => (v ? commandKeySink(v) : null))(env[assembly().keySink.env]);
export const updatePortsFor = (root: string): UpdatePorts => ({ files: nodeFiles(root), releases: registryReleases(root), shell: processShell(root) });
/** 다른 저장소의 기본 가지 파일(dna repos): 부른 쪽의 gh 로그인으로 읽는다 */
export const repoFilesFor = (root: string): RepoFiles => ghRepoFiles(processShell(root));

/** 저장소 폴더(init을 되돌릴 때, use-cases/init-undo) */
export const dirsFor = (root: string): Dirs => nodeDirs(root);

/** 도구마다 바깥 어댑터를 붙여 실행기를 만든다. 비밀이 모자라면 무엇이 없는지 말한다 */
export function toolRun(id: string, settings: unknown, env: Env): ToolRun | string {
  if (id === "asc") {
    // ASC API 키: Apple 문서의 자리(~/.appstoreconnect/private_keys/AuthKey_<키 id>.p8)가 기본
    const missing = ["ASC_ISSUER_ID", "ASC_KEY_ID"].filter((k) => !env[k]);
    if (missing.length) return `${missing.join(", ")}가 없어요(App Store Connect API 키: 발급자 id, 키 id. 키 파일은 ASC_KEY_PATH, 없으면 ~/.appstoreconnect/private_keys/AuthKey_<키 id>.p8)`;
    const keyPath = env.ASC_KEY_PATH || `${env.HOME}/.appstoreconnect/private_keys/AuthKey_${env.ASC_KEY_ID}.p8`;
    return ascRun(ascHttp({ issuer: env.ASC_ISSUER_ID!, keyId: env.ASC_KEY_ID!, keyPath }), settings as AscSettings);
  }
  return `도구 ${id}의 어댑터가 조립 지점에 없어요`;
}

/** 막힌 원천 키를 우회하지 않는다: 키는 저장소·세션마다 권한을 나눈 것이라, 다른 길로 같은 일을 하면 나눈 뜻이 없어진다(2026-11-05 다른 프로젝트 세션이 401을 받고 다른 기기 금고의 키로 curl해 읽었다). 막힌 그 자리에서 알린다 */
export const NO_FALLBACK = "커넥터·다른 키·다른 기기(금고의 키, 원격 셸)로 같은 일을 하지 말고, 막힌 것을 사람에게 알리고 이 세션의 키를 고쳐요";

/**
 * 원천 종류 표를 틀에 넘기는 조립 지점(7b-2): 틀(setup/domain·modules·use-cases)은 종류의 이름·값을 모르고, 문(cli)은 이것들만 부른다.
 * 선언 읽기(declarationOf), 집 원천(HOME_SOURCE), 데이터로 받은 선언의 믿을 값(declaredTrust), 키 이름·키 파일, 원천 이름(알림 글), 설정 키 환경 변수
 * @intent rule:dna.abstract-first@1 principle:code.ports-adapters@1
 */
export const declarationOf = (c: DnaDeclaration | DnaConfig): DnaConfig => declarationWith(c, sources().SOURCE_KINDS);
/** dna 집이 선 원천(조직 값 home.source, 비우면 표의 default 종류의 지금 값): 새 프로젝트와 `dna home new`가 이 원천에 서고, 선언이 원천을 적지 않은 자리도 이것을 읽는다 */
export const HOME_SOURCE: DocSourceConfig = sourceOf(ORG.home.source ?? {}, sources().SOURCE_KINDS);
/** 데이터로 받은 선언(--declared)이 비밀을 들고 갈 곳을 믿을 수 있나: 원천 칸은 그 종류가 보고, 작업 기록 주소(worklog.origin)는 작업 기록 모듈의 기본 주소만 받는다 */
export const declaredTrust = (c: unknown): string[] => declaredTrustProblems(c, sources().SOURCE_KINDS, assembly().sources.trusted);
/** 이 기기의 원천 키 파일(기기 dna 자리 아래 상대 경로): 이름은 원천 종류가 정한다(금고 이름과 같다) */
export const deviceKeyFileOf = (s: DocSourceConfig, project: string): string | null => ((n) => (n === null ? null : deviceKeyFile(n)))(sources().keyNameOf(s.kind, project));
/** 프로젝트 원천 키의 이름(금고 항목): 원천 종류가 정한다. 키 없이 도는 원천이면 null */
export const sourceKeyNameOf = (s: DocSourceConfig, project: string): string | null => sources().keyNameOf(s.kind, project);
/** 사람이 읽는 원천 이름(알림 글) */
export const sourceLabelOf = (s: DocSourceConfig): string => sources().sourceKindOf(s.kind).label;
/** 설정 키(새 프로젝트와 그 키를 만드는 키)가 든 환경 변수: 원천 종류가 정한다. 키 없이 도는 원천이면 null(설정 키 없이 세운다) */
export const setupKeyEnvOf = (s: DocSourceConfig): string | null => sources().setupKeyEnvOfKind(s.kind);
/** 설정 키의 옛 이름(원천 종류의 key.formerSetupEnv)만 있으면 이 실행의 환경(process.env)에 지금 이름으로 옮긴다: 뒤의 읽기(키 넣기 뒤에도)가 모두 같은 환경을 본다 */
export const adoptFormerSetupKey = (s: DocSourceConfig, env: NodeJS.ProcessEnv): void => { const e = sources().withFormerSetupKey(s.kind, env); if (e !== env) Object.assign(env, e); };
export const kindName = (kind: string | undefined): string => sources().kindName(kind);
export const sourceOriginOf = (s: DocSourceConfig, env: Env): string => sources().sourceOriginOf(s, env);

/**
 * 이 프로젝트의 원천 키를 저장소 키 환경 변수(keyEnv)에 둔다: 고르기는 런타임 입구와 같은 sourceKeyFor 하나(세션 설정 → 환경 변수 → 기기 키 파일).
 * 세션 설정이 말한 키 자리가 비었으면 다른 키로 돌지 않게 까닭을 돌려준다(문이 알리고 멈춘다). 파일 읽기(기기 dna 자리 아래 상대 경로)는 문이 넘긴다
 */
export function deviceKeyInto(env: Record<string, string | undefined>, readDevice: (rel: string) => string | null, name: string | undefined, source: DocSourceConfig | undefined, read: SessionConfigRead = sessionConfigOf(env[SESSION_CONFIG_ENV])): string | undefined {
  const keyEnv = source?.keyEnv;
  if (!name || !source || !keyEnv) return undefined;
  const file = deviceKeyFileOf(source, name);
  const k = sourceKeyFor(read, name, keyEnv, env, () => (file === null ? null : readDevice(file)));
  if (k.kind === "bad") return k.reason;
  if (k.kind === "key") env[keyEnv] = k.key;
  return undefined;
}

/**
 * 원천 키가 가리키는 공간: 훅이 둔 것(기기 임시 폴더, 이름은 키의 해시)이 있으면 그것, 없으면 원천에 묻고 둔다.
 * 원천 종류 kind가 고른 키 묻는 길을 쓰고, 모르는 종류는 멈춘다(project 명령이 쓴다)
 */
export async function keySpaceFor(origin: string, key: string, kind: string | undefined): Promise<{ kind: "ok"; space: SourceSpace } | { kind: "bad"; reason: string }> {
  const file = `${keySpaceDir()}/${keySpaceFileName(sha256Hex(key))}`;
  const had = keySpaceOfCache(readKept(file));
  if (had) return { kind: "ok", space: had };
  const got = await askKeySpace(origin, key, sources().keyProbeOf(kind), sources().sourceWireOf(kind));
  if (got.kind === "ok") keep(file, JSON.stringify(got.space));
  return got;
}

/** 이 기기의 dna 자리 목록(hoist가 기기 dna 자리 places.json에 자리마다 이름·프로젝트 id·공간을 적는다) */
export function devicePlacesOf(readDevice: (rel: string) => string | null): (SpacedPlace & { root: string })[] {
  try {
    const j = JSON.parse(readDevice("places.json") ?? "[]") as unknown;
    return Array.isArray(j) ? j.filter((p): p is SpacedPlace & { root: string } => !!p && typeof p.root === "string" && typeof p.project === "string") : [];
  } catch {
    return [];
  }
}

/** 이 자리 선언이 프로젝트를 고를 때 보는 모양: 이름과 선언이 가리키는 공간 */
export const spacedPlaceOf = (c: DnaConfig): SpacedPlace => ({ project: c.project.name, ...(c.project.id ? { id: c.project.id } : {}), ...(c.intent?.space ? { space: c.intent.space } : {}) });

/**
 * 지금 세션 설정(입구 하나, 훅과 같은 판단): 프로젝트 id를 줬으면 그 id를 가리키는 자리 이름을 채우고(projectOfId), 키만 줬으면 받지 않는다(keyOnlyRefused).
 * 원천 키는 읽을 권한일 뿐 프로젝트를 고르지 않는다(설계 문서 119070d6 판 6)
 */
export function sessionConfigNowFor(env: Env, places: readonly SpacedPlace[]): SessionConfigRead {
  const read = sessionConfigOf(env[SESSION_CONFIG_ENV]);
  const k = configKeyOf(read, SESSION_CONFIG_ENV, env);
  if (k.kind === "bad") return k;
  return read.kind === "ok" && read.config.projectId ? projectOfId(read, places) : keyOnlyRefused(read);
}

/** 원천 키가 아무 데도 없을 때(클라우드도 아니고 환경 변수도 키 파일도 없다): 이 기기에 키 파일을 두는 길을 말한다. 정본 neuron에 닿을 길이 없어 막았으면(useSourceBlocked) 그 까닭 */
export const noKeySay = (s: DocSourceConfig, name: string): string => sourceBlocked(s) ?? (!s.keyEnv
  // 키 없이 도는 원천(keyEnv 없음, 예: 파일 원천)엔 넣을 키·금고가 없다: 없는 키 이름(undefined)과 키 파일을 말하지 않는다(제보 53de57ea)
  ? `키 없이 도는 원천(${sourceLabelOf(s)}, ${s.origin})이에요: 원천 키로 읽는 길이 없어요. 넣을 키가 없으니 키를 찾지 말고, 프로젝트는 선언의 project.id(세션 설정의 projectId)로 골라요`
  : `원천 키가 없어요: 이 기기엔 ${s.keyEnv}도 키 파일(~/.dna/${deviceKeyFileOf(s, name)}, DNA_HOME이 있으면 그 아래)도 없어요. 사람에게 이 저장소의 원천 키(금고 ${sourceKeyNameOf(s, name)})를 \`${DEVICE_KEY_COMMAND}\`로 넣어 달라고 해요(값은 표준 입력으로). ${NO_FALLBACK}`);

/** 원천에 막히면 무엇을 볼지: 키 없이 보냈으면 클라우드 환경의 네트워크 시크릿, 어느 쪽이든 우회하지 않는다 */
/**
 * 원천을 못 읽었을 때 고칠 곳(순수): 키로 도는 원천이면 키, 키 없이 도는 원천(keyEnv 없음, 한 기기의 폴더)이면 그 자리가 이 기기에서 읽히나.
 * 예전엔 늘 "키를 고쳐요"라 파일 원천이 다른 기기(CI)에서 못 읽혀도 없는 키를 고치라고 했다(대화 76bf7680a066959c2b71 차례 19의 걸음 밟기)
 */
export const unreadFixSay = (s: DocSourceConfig | undefined): string => !s || s.keyEnv ? `키를 고쳐요(${NO_FALLBACK})` : `키 없이 도는 원천(${sourceLabelOf(s)})이에요: 원천 자리(${s.origin})가 이 기기에 있고 읽히나 봐요. 그 자리는 그 기기에서만 읽혀요(다른 기기·다른 권한으로 같은 일을 하지 않아요)`;
/** 키 없이 도는 원천(keyEnv 없음, 예: 파일 원천)은 우회할 키가 없어 덧붙일 말이 없다: 그 조직에 없는 것(키·금고)을 말하지 않는다(조정 대화 6480ba3499862d705631 차례 17의 58) */
export const proxiedHint = (s: DocSourceConfig, env: Env): string => !s.keyEnv ? "" : env[s.keyEnv] ? `(${NO_FALLBACK})` : `(${s.keyEnv}가 없어 키 없이 보냈어요: 이 저장소의 클라우드 환경에 원천 주소의 네트워크 시크릿(Authorization: Bearer <이 저장소의 원천 키>)이 있는지 봐요. ${NO_FALLBACK})`;

/** 원천이 키 권한으로 막았을 때(401·403) 어느 키가 붙었는지 한 줄: 클라우드 세션은 환경이 붙인 키라 다른 저장소의 키일 수 있다(2026-11-06 우편함 스레드) */
export async function keyNameSay(s: DocSourceConfig, env: Env, error: string): Promise<string> {
  if (!/\b40[13]\b|key_scope/.test(error)) return "";
  const name = await sourceDocsFor(s, env)?.keyName?.();
  return name ? `붙은 키는 "${name}"예요: 이 저장소의 키가 아니면 세션 환경(${s.keyEnv && env[s.keyEnv] ? s.keyEnv : "클라우드 환경의 네트워크 시크릿"})이 다른 저장소의 키를 붙인 거예요. 이 저장소 키로 바꿔요` : "";
}

/** 제안함: 원천과 같은 키·주소로, dna 집(조직 값 home)의 제안함 모습에 따라 조립의 원천 표(assembly().sources)의 그 종류 제안함이 고른다. 키가 없으면 null */
export function proposalsFor(s: DocSourceConfig, env: Env): Proposals | null {
  // 닿는 곳은 선언의 원천 키(캘린더 안 항목 제안함은 그 원천에만 있다), 부분 제안함은 원천 포트(정본 neuron이면 neuron) 위다.
  // 선언의 원천 키가 없으면 부분 제안함만 원천 포트가 닿는 곳(정본 neuron)으로 돈다: 그 원천 고유의 제안함은 그 키 없이 닿지 못해 null(짐작하지 않는다)
  const f = sourceFor(s, env);
  if (!f) return null;
  const box = sources().proposalBoxOf(s.kind, ORG.home);
  const at = atFor(s, env) ?? (box.part ? { origin: f.origin, key: f.key } : null);
  return at ? sources().proposalsOf(s.kind, at, box, f.source) : null;
}

/** 원천 행 쓰기(의도 바꾸기·바뀐 기록): 원천과 같은 키·주소로. 키가 없으면 null */
export function sourceWritesFor(s: DocSourceConfig, env: Env): SourceWrites | null {
  return sourceFor(s, env)?.source ?? null;
}

/** 이 실행의 전화기(조립의 전화 구현이 환경에서 연다). 없으면 빠진 것(부르는 쪽이 그 글로 분명히 실패한다) */
const phoneLineOf = (env: Env) => assembly().phone.open(env);

/** 사람의 허락 읽기: 자리가 띄운 세션의 전화기. 없으면 빠진 것(허락을 확인할 길이 없어 전역 문서를 바꾸지 못한다) */
export function approvalsFor(env: Env): Approvals | NoPhone {
  const o = phoneLineOf(env);
  return o.ok ? o.line.approvals : { missing: o.missing };
}

/** 사람에게 허락 부탁: 자리가 띄운 세션의 전화기로. 없으면 빠진 것 */
export function approvalAskFor(env: Env): ApprovalAsk | NoPhone {
  const o = phoneLineOf(env);
  return o.ok ? o.line.asks : { missing: o.missing };
}

/** 사람 말 판정의 전화: 자리가 띄운 세션의 전화기로. 없으면 빠진 것 */
export function saidPhoneFor(env: Env): SaidPhone | NoPhone {
  const o = phoneLineOf(env);
  return o.ok ? o.line.said : { missing: o.missing };
}

/** 스킬 선반의 원본 견주기: GitHub(열쇠는 GITHUB_TOKEN·GH_TOKEN이 있으면, 없으면 열쇠 없이) */
export function shelfUpstreamFor(env: Env): ShelfUpstream {
  return githubUpstream(env.GITHUB_TOKEN || env.GH_TOKEN || undefined);
}

/** 루틴의 전화: 자리가 띄운 세션의 전화기로. 없으면 빠진 것 */
export function routinePhoneFor(env: Env): RoutinePhone | NoPhone {
  const o = phoneLineOf(env);
  return o.ok ? o.line.routine : { missing: o.missing };
}

/** 제보 내기: 원천과 같은 키·주소로(제보 데이터베이스에 행을 더할 수 있는 키). 키가 없으면 null */
export function feedbackInboxFor(s: DocSourceConfig, env: Env): FeedbackInbox | null {
  const at = sourceFor(s, env);
  return at ? sourceInbox(at.source) : null;
}

/** 출처 저장소(owner/name): CI면 GITHUB_REPOSITORY, 아니면 git origin 주소에서 */
export const repoOf = (root: string, env: Env): string | undefined => env.GITHUB_REPOSITORY || gitRepoOf(root);

/**
 * 재기: 선언과 키로 보낼 곳(재기 싱크)을 붙이고, 이벤트마다 찍을 도장(id·시각·저장소·세션)을 만든다. 꺼졌으면 null.
 * 키·주소는 환경 변수가 먼저고 없으면 조직 값의 것(METRIC_SINK). 보내는 길은 조립이 깐 것(assembly().metrics). 0.301.0부터 모든 종류가 재기 싱크로만 간다(PostHog로 보내는 길은 없다).
 * 세션: 바깥이 준 것, CI면 그 실행 주소, 아니면 하네스가 알려 준 세션 id(대화 내용은 싣지 않는다). dna: 이 명령을 돌린 dna 판(판 사이를 견준다)
 */
export function metricsFor(c: DnaConfig, root: string, env: Env, dna?: string): { sink: MetricSink; queue: MetricQueue; stamp: Stamp; due: () => boolean } | null {
  if (!metricsOf(c)) return null;
  const run = env.GITHUB_RUN_ID && env.GITHUB_REPOSITORY ? `${env.GITHUB_SERVER_URL ?? "https://github.com"}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : undefined;
  const session = env.DNA_SESSION || run || harnessEnvOf(env, harnessTable()).session || undefined;
  const host = env[assembly().metrics.wire.env.host] || METRIC_SINK.host, key = env[assembly().metrics.wire.env.key] || METRIC_SINK.key;
  // 조직 값에 재기 싱크 칸이 없고 환경 변수도 없으면 보낼 곳이 없다: 재기를 켠 선언은 plan·check가 이미 멈춘다(setup/modules/org orgGaps). 여기서 지어내지 않는다
  if (!host || !key) return null;
  const sink = wireSink(assembly().metrics.wire, host, key);
  const stamp: Stamp = { next: () => ({ id: crypto.randomUUID(), at: new Date().toISOString() }), repo: repoOf(root, env) ?? "unknown", project: c.project.name, ...(session ? { session } : {}), ...(dna ? { dna } : {}) };
  // 상한을 넘어 버린 수(metrics.dropped)와 차오름(metrics.backlog)은 같은 도장으로 찍는다: 보낼 때도, 못 보내 쌓을 때도, 쌓기만 할 때도
  return { sink: spooledSink(sink, undefined, undefined, stamp), queue: spoolQueue(undefined, undefined, stamp), stamp, due: () => spoolDue() };
}

/**
 * 재기 읽기: 재기 싱크의 dna 프로젝트를 읽기 키로 읽는다(보내는 곳과 같은 싱크, 0.301.0부터의 기록). 그 앞의 기록은 PostHog 702887 화면에만 남았다.
 * 읽기는 이 자리가 재기를 보내나(선언의 metrics)와 상관없다: 읽는 것은 모든 저장소가 보낸 같은 dna 프로젝트라, 보내지 않는 자리(조정 자리 등)도 읽기 키만 있으면 읽는다(2026-11-27 전화 대화 ee2eebb41080282e7d9e 차례 1)
 */
export function metricsQueryFor(env: Env): MetricQuery | string {
  const key = env[assembly().metrics.wire.env.queryKey];
  if (!key) return `${assembly().metrics.wire.env.queryKey}(${assembly().metrics.queryKeySay})가 없어요`;
  const host = env[assembly().metrics.wire.env.host] || METRIC_SINK.host;
  if (!host) return `조직 값에 metrics(재기 보낼 곳)가 없고 ${assembly().metrics.wire.env.host}도 없어요: 읽을 곳이 없어요`;
  return assembly().metrics.query(host, key);
}

/**
 * 설정 키(원천 종류의 key.setupEnv)의 몸: init이 그 키로 하는 일에서 나온 권한(domain setupKeyOrder)을 원천 종류의 키 요청 몸(KeyBodies.setup)으로. 만료는 없다.
 * 받는 쪽(키 요청, KeyRequestBody)은 고치지 않고 publicKey만 더해 올린다
 */
export function setupKeyBody(work: string | undefined, name: string, dna: DnaPlaces, kind?: string): Record<string, unknown> {
  return sources().keyBodiesOf(kind).setup({ name, ...setupKeyOrder(work, dna) });
}

/**
 * 이미 선 프로젝트 키의 몸(dna project-key): 선 공간·작업 캘린더·dna 몫 자리와 남의 규칙 읽기(domain standingKeyOrder), 목록 칸 "받는 문서"와 "받는 선반"(선반 .dna 읽기)을 원천 종류의 키 요청 몸(KeyBodies.standing)으로.
 * 받는 쪽은 고치지 않고 키 요청(publicKey를 더해)에 올린다. 만료는 프로젝트 키와 같다. 받는 문서가 몸에 이미 있는 문서와 겹치면 실패
 */
export function projectKeyBody(name: string, space: string, work: string | undefined, dna: DnaPlaces, reads: readonly { id: string; access: "read" }[], days: number, grants: readonly DocGrant[] = [], kind?: string, shelves: readonly string[] = []): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  const order = standingKeyOrder(space, work, dna, reads), granted = withGrants(order.wants, grants);
  const wants = granted.ok ? withShelfReads(granted.wants, shelves) : granted;
  return wants.ok ? sources().keyBodiesOf(kind).standing({ name, days, ...order, wants: wants.wants }) : wants;
}

/**
 * 프로젝트 목록(원천 읽는 곳과 같은 키): 키가 없으면 null. addKeyEnv를 주면 그 키로 목록에 행을 더한다(add가 열린다):
 * 글이면 그 키 칸(설정 키), null이면 dna가 키를 만들지 않는 종류라 원천 키 그대로(키가 없으면 키 없이, setupKeyEnvOf가 null을 주는 종류)
 */
export function projectStoreFor(s: DocSourceConfig, env: Env, addKeyEnv?: string | null): ProjectStore | null {
  const read = sourceDocsFor(s, env);
  const addAt = addKeyEnv === undefined ? null : atFor(s, env, addKeyEnv ?? undefined);
  return read ? sourceProjects(read, undefined, addAt ? sourceWrapped(sources().sourceAdapterOf(s, addAt)) : undefined, sourceWritesFor(s, env) ?? undefined) : null;
}

/** 신뢰 준비 문 하나: 실행 캡처·기기 places·캐시를 읽지 않고 현재 키의 원천만 관측한다. */
export function placesPortsFor(config: DnaConfig | undefined, env: Env): PlacesPorts | PlacesFailure {
  const session = sessionConfigOf(env[SESSION_CONFIG_ENV]);
  if (session.kind === "bad" || (session.kind === "ok" && session.config.hookExecution)) return placesFailure([{ code: "invalid-input", reason: "places resolve는 실행 캡처 밖의 신뢰 준비에서만 불러요" }]);
  const key = configKeyOf(session, SESSION_CONFIG_ENV, env);
  if (key.kind === "bad") return placesFailure([{ code: "source-unavailable", reason: key.reason }]);
  const source = config?.intent?.source ?? HOME_SOURCE;
  const selected = key.kind === "key" && source.keyEnv ? { ...env, [source.keyEnv]: key.key } : env;
  return {
    ...(session.kind === "ok" && session.config.projectId ? { expectedProjectId: session.config.projectId } : {}),
    canonicalRoot: canonicalPlaceRoot,
    observe: sourcePlaces(() => sourceFor(source, selected)?.source ?? null, DNA_PROJECT_LIST),
    now: () => new Date().toISOString(),
  };
}

/**
 * 남의 프로젝트 규칙 읽기의 포트(dna rules·check): 목록, 이 키가 받은 문서(dna 몫 자리는 빼고: 모든 키가 받는 제보함·목록), 부분 하나의 행. 키가 없으면 null
 */
export function rulesPortsFor(s: DocSourceConfig, env: Env, skip: readonly string[]): RulesPorts | null {
  const read = sourceDocsFor(s, env);
  const projects = projectStoreFor(s, env);
  if (!read || !projects) return null;
  const skipped: DocSource = { ...read, read: read.read.bind(read), whoami: async () => { const k = await read.whoami?.(); return k?.ok ? { ok: true, key: { ...k.key, grants: k.key.grants.filter((g) => !skip.includes(g.ref)) } } : k; } };
  return {
    projects,
    // 정본 neuron이면 키마다 받은 문서가 없어(권한은 조직 판정) 볼 프로젝트의 위 문서 행을 읽고, 아니면 이 키가 받은 문서(whoami)를 본다
    seen: (homes) => {
      const p = primarySource();
      return p ? seenUnder(read, homes, async (id) => (await p.writable?.(id)) === true) : seenDocs(skipped);
    },
    rows: async (ref) => { const d = await read.read(ref); return d.ok ? (d.rows ? { ok: true, rows: d.rows, ...(d.pages ? { pages: d.pages } : {}) } : { ok: true, rows: [], text: true }) : { ok: false, error: d.error }; },
  };
}

/** 하네스 이름(id 또는 실행 파일 이름, 예: claude) → 하네스 id. 모르면 undefined */
export const harnessNamed = (name: string) => assembly().harnesses.probes.find((p) => p.id === name || p.bin === name)?.id as Harness | undefined;
export const harnessNames = () => assembly().harnesses.probes.map((p) => p.bin);
/**
 * 하네스에 필요한 것을 이 기기에서 확인한다(세션 생성기와의 경계 `requires`): 하네스 어댑터가 선언한 목록, 시험과 같은 것.
 * 하네스는 일터 밖(임시 폴더)에서 돌린다: 판·로그인은 자리와 상관없고, 일터에서 돌리면 하네스가 세션이 고칠 수 있는 프로젝트 설정을 읽는다
 * (가두기 밖에서 도는 준비, 전화 대화 6b030d757eaf28ccc22b 차례 14)
 */
export function harnessRequirements(id: Harness, env: Env): RequirementSeen[] {
  const p = assembly().harnesses.probes.find((x) => x.id === id)!;
  const bin = harnessBinOf(p, env);
  return requirementsSeen(p.requires, (a) => runAway(bin, a, env), { name: bin, env: p.binEnv });
}

/** 스스로 시험의 자리: 이 기기에서 하네스 표로 관찰을 모은다 */
/** 스스로 시험의 하네스: 세션 설정이 하네스를 정했으면 그것만(다른 하네스의 사용자 층은 이 세션 것이 아니다), 아니면 표 모두 */
/**
 * 스스로 시험이 보는 하네스: 사람이 고른 것(only, `selftest <하네스>…`)이 먼저, 다음은 세션 설정의 harness, 없으면 조립의 모두(깔린 것만 보고 없는 것은 안 봄).
 * 깔렸지만 쓰지 않는(로그인 안 한) 하네스가 있는 기기도 쓰는 하네스만 골라 초록에 닿는다(조정 대화 6480ba3499862d705631 차례 4의 31)
 */
export const selftestProbesOf = (env: Env, only: readonly Harness[] = []) => {
  if (only.length) return assembly().harnesses.probes.filter((p) => only.includes(p.id as Harness));
  const pick = harnessesOf(sessionConfigOf(env[SESSION_CONFIG_ENV]), assembly().harnesses.probes.map((p) => p.id as Harness));
  return pick.strict ? assembly().harnesses.probes.filter((p) => pick.harnesses.includes(p.id as Harness)) : assembly().harnesses.probes;
};
export const selftestPlaceFor = (root: string, version: string, workDir: string, env: Env, only: readonly Harness[] = []): SelftestPlace => nodeSelftestPlace({ root, version, workDir, probes: selftestProbesOf(env, only), env, asked: only });

/** 시험 정리의 시험 도구: 저장소에 있는 것을 찾고(어댑터마다 한 줄), 고르기는 domain(pickRunner)이 한다. 새 도구는 어댑터와 여기 한 줄만 더한다 */
export const testRunnerFor = (root: string, want?: string, xcode: XcodebuildOptions = {}): { kind: "ok"; runner: TestRunner } | { kind: "none"; reason: string } => {
  const vitest = vitestAt(root);
  const node = nodeTestArgsAt(root);
  const seen: RunnerSeen[] = [
    ...(vitest.kind === "ok" ? [{ name: "vitest", kind: "found" } as const] : vitest.kind === "bad" ? [{ name: "vitest", kind: "bad", reason: vitest.reason } as const] : []),
    ...(node.kind === "ok" ? [{ name: "node", kind: "found" } as const] : node.kind === "bad" ? [{ name: "node", kind: "bad", reason: node.reason } as const] : []),
    ...(goModAt(root) ? [{ name: "go", kind: "found" } as const] : []),
    ...(swiftPackageAt(root) ? [{ name: "swift", kind: "found" } as const] : []),
    ...(xcodeProjectAt(root) ? [{ name: "xcodebuild", kind: "found" } as const] : swiftPackageAt(root) ? [{ name: "xcodebuild", kind: "asked" } as const] : []),
  ];
  const picked = pickRunner(root, seen, want);
  if (picked.kind === "no") return { kind: "none", reason: picked.reason };
  const make: Record<RunnerName, () => TestRunner> = {
    vitest: () => vitestRunner(root, vitest.kind === "ok" ? vitest.bin : ""),
    node: () => nodeTestRunner(root, node.kind === "ok" ? node.args : []),
    go: () => goTestRunner(root),
    swift: () => swiftTestRunner(root),
    xcodebuild: () => xcodebuildTestRunner(root, xcode),
  };
  return { kind: "ok", runner: make[picked.name]() };
};
/** 시험 정리의 돌연변이 보고서(Stryker의 mutation-testing-report-schema JSON) */
export const mutationSourceAt = (path: string): MutationSource => mutationReportAt(path);
/** 시험 정리의 머신 바쁨(CPU 수·1분 평균 부하) */
export const machineGauge = (): MachineGauge => osMachineGauge();

/**
 * 지시 글 재기의 모델: 공급자를 모델 id 앞머리로 고른다(<공급자>:<모델 id>). 새 공급자는 어댑터와 여기 한 줄만 더한다.
 * 열쇠가 없으면 짐작하지 않고 무엇을 넣을지 알린다
 */
export const evalModelFor = (spec: string, env: Env): { kind: "ok"; model: EvalModel } | { kind: "none"; reason: string } => {
  const at = spec.indexOf(":");
  const via = at < 0 ? "" : spec.slice(0, at);
  const id = spec.slice(at + 1);
  const make: Record<string, () => { kind: "ok"; model: EvalModel } | { kind: "none"; reason: string }> = {
    openrouter: () => (env[OPENROUTER_KEY_ENV] ? { kind: "ok", model: openRouterModel(id, env[OPENROUTER_KEY_ENV]!, env[OPENROUTER_BASE_ENV]) } : { kind: "none", reason: `${OPENROUTER_KEY_ENV}가 없어요(OpenRouter 열쇠를 환경 변수로 넣어요)` }),
  };
  if (!id || !make[via]) return { kind: "none", reason: `모델은 <공급자>:<모델 id>로 적어요(공급자: ${Object.keys(make).join(", ")}). 받은 것: ${spec}` };
  return make[via]!();
};

/** 클라우드 세우기의 바깥: dna boot의 파일·프로세스, 설정 스크립트 씨앗의 gzip */
export { nodeBootIo } from "./setup/adapters/boot-io";
export { gzip64 } from "./setup/adapters/gzip";

/** 검사 바닥의 포트: 저장소는 git(기준 판은 CI가 준 PR 기준 가지나 원격 기본 가지와의 갈래), 명령은 저장소 뿌리의 셸, 통과 기록은 git 폴더 안 파일. 잇는 곳은 검사 바닥 안 한 곳(따로 선 문 dna-floor도 같은 것을 부른다) */
export { floorPortsAt } from "./floor/adapters";

export { executionPlaces, executionState, executionBinding, writeExecution, readExecution, installExecution } from "./setup/adapters/hook-execution";
