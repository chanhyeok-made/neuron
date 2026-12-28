import { harnessTable, sources } from "./assembly";
import { keyIdOf } from "./contracts/key-ids";
import type { SourceAt } from "./setup/adapters/sources";
import { nodeSnapshots, snapshotDocs, snapshotRemote, snapshotScope, stampBook, type RunMemo, type SnapshotPolicy, type StampBook, type StaleUse, sweepSnapshots } from "./setup/adapters/snapshot";
import { type DocSourceConfig, sourceOf } from "./setup/domain/config";
import { harnessEnvOf } from "./setup/domain/hook-io";
import type { SourceAdmin, SourceStore } from "./setup/domain/source-schema";
import type { DocSource, Remote, Source, SourceKeyInfo } from "./setup/ports";

/**
 * 원천에 닿는 길(키·주소·어댑터·사본): 조직 값(ORG)을 읽지 않는다. 조직 값을 아직 주지 않은 문(home new)도 이 길로 원천을 세운다.
 * app.ts가 그대로 다시 내보낸다(부르는 곳은 app 한 문)
 */

type Env = Readonly<Record<string, string | undefined>>;

/**
 * 사람이 부르는 원천 명령(제보·제안)의 키: 환경 변수, 없고 클라우드 세션이면 ""(키 없이 보내고 환경의 네트워크 시크릿이 원천 주소로 가는 요청에 머리를 붙인다. 세션은 키를 보지 못한다).
 * 클라우드 환경은 저장소마다 나누고 그 저장소의 키를 둔다(2026-11-04). 둘 다 아니면 undefined
 */
export const sourceKeyOf = (s: DocSourceConfig, env: Env): string | undefined => keyIn(s.keyEnv, env);
/**
 * 키 하나의 값: 키 없이 도는 원천(keyEnv 없음)이면 ""(붙일 키가 없다), 환경에 있으면 그것, 클라우드 세션이면 ""(키 없이 보내고 네트워크 시크릿이 붙인다), 아니면 없음
 * @intent principle:data.fail-loudly@1
 */
export function keyIn(keyEnv: string | undefined, env: Env): string | undefined {
  if (keyEnv === undefined) return "";
  return env[keyEnv] || (harnessEnvOf(env, harnessTable()).cloud ? "" : undefined);
}

/** 원천 선언 하나를 이 판의 원천 종류 표로 푼다(dna home new --source: 조직 값이 아직 없는 곳). 모르는 종류·틀린 칸은 멈춘다 */
export const homeSourceOf = (decl: unknown): DocSourceConfig => sourceOf(decl, sources().SOURCE_KINDS);

/** 원천 사본(기기 한 곳)의 쓰임: 문(cli)이 명령마다 한 번 정한다. 정하지 않으면 사본 없이 원천만 읽는다 */
export type SourceSnapshots = { dir: string; policy: SnapshotPolicy; onStale?: (s: StaleUse) => void; onServed?: (s: { id: string; at: number; checked?: boolean }) => void };
let snapshots: SourceSnapshots | null = null;
/** 사본 자리마다 바뀌었나 물은 답(그 자리의 층들이 나눠 쓴다: 한 번 띄우기에 묻기 한 번) */
let books = new Map<string, StampBook>();
/** 사본 자리마다 한 실행 안의 읽기 답(그 자리의 층들이 나눠 쓴다: 포트를 몇 번 지어도 한 실행에 한 번 읽는다) */
let memos = new Map<string, Map<string, Promise<unknown>>>();
export const useSourceSnapshots = (s: SourceSnapshots | null) => { snapshots = s; books = new Map(); memos = new Map(); };
/** 쓰지 않는 사본 자리를 몇 개 걷는다(사본을 켠 자리만, 정책은 domain/source-snapshot) */
export const sweepSourceSnapshots = (): number => (snapshots ? sweepSnapshots(snapshots.dir) : 0);
/** 쓰기 뒤에는 한 실행 안의 읽기 답과 바뀌었나 물은 답을 버린다: 쓴 뒤 다시 읽는 쪽이 쓰기 전 답을 받지 않게 */
const forgetReads = () => { books = new Map(); memos = new Map(); };
/** 원천 포트에서 읽기가 아닌 부름(쓰기·짓기) */
const READS = new Set(["read", "stamps", "rows", "whoami", "keyName", "daysLeft", "writable", "space", "parts", "fields"]);
/** 원천 포트의 쓰기를 부르면 한 실행의 읽기 답을 버린다(포트 모양은 그대로, 프로토타입으로 지은 포트도) */
function forgetting<T extends object>(port: T): T {
  return new Proxy(port, {
    get(t, name, recv) {
      const v = Reflect.get(t, name, recv);
      if (typeof v !== "function" || typeof name !== "string" || READS.has(name)) return v;
      return (...a: unknown[]) => { forgetReads(); const r = (v as (...x: unknown[]) => unknown).apply(t, a); if (r instanceof Promise) return r.finally(forgetReads); forgetReads(); return r; };
    },
  });
}

/**
 * 원천 정본 neuron(문(cli)이 명령마다 한 번 정한다, app.neuronPrimaryFor가 짓는다): 정하면 원천 포트의 읽기·쓰기, 프로젝트 DB의 부분 쓰기, 쓸 수 있나·공간·남은 날이 모두 neuron 길이고
 * 선언의 원천을 짓지 않는다(원천 키가 없어도 돈다). 키 자신을 말하는 사실(whoami·keyName)만 neuron에 답이 없어, 그 원천 키가 있을 때 부를 때만 선언의 원천에 묻는다.
 * 정하지 않으면 선언의 원천에 읽고 쓴다(확인표가 없는 문)
 * @intent rule:org.source-in-neuron@1 rule:neuron.key-no-fallback@1
 */
export type SourcePrimary = {
  readonly source: Source & SourceKeyInfo;
  /** 프로젝트 DB(부분 쓰기도 neuron으로) */
  store(home: string, read: DocSource): SourceStore;
  /** 자리 짓기(init·project new·home new·shelf new): 원천 키로 권한을 나누지 않으니 키를 만들지 않고 그 확인표로 짓는다 */
  readonly admin: SourceAdmin;
  /** 사본 자리를 가르는 주소와 이름(neuron 주소와 이 번호) */
  readonly origin: string;
  readonly scope: string;
};
let primary: SourcePrimary | null = null;
export const useSourcePrimary = (p: SourcePrimary | null) => { primary = p; blocked = null; };
/**
 * 원천 정본이 neuron인데 이 문에 neuron 길(확인표·NEURON_KEY)이 없을 때 그 까닭(문(cli)이 명령마다 한 번 정한다): 정하면 선언의 원천으로 돌아가지 않고
 * 원천에 닿는 모든 길(sourceFor·사본·프로젝트 DB·짓기·처음 들이기)이 없다고 답한다. 부르는 쪽은 키가 없을 때처럼 멈추고 이 까닭을 말한다(noKeySay)
 * @intent rule:org.source-in-neuron@1 rule:neuron.key-no-fallback@1 principle:data.fail-loudly@1
 */
let blocked: { why: string; of: (s: DocSourceConfig) => boolean } | null = null;
/** of: 막는 원천(이 조직의 선언의 원천). 다른 원천(새 조직을 세울 때 준 원천 등)은 막지 않는다. 비우면 모든 원천 */
export const useSourceBlocked = (why: string | null, of: (s: DocSourceConfig) => boolean = () => true) => { blocked = why ? { why, of } : null; if (why) primary = null; };
/** 원천 길이 막힌 까닭(막지 않았거나 s가 막은 원천이 아니면 null). s를 비우면 막았는지만 본다 */
export const sourceBlocked = (s?: DocSourceConfig): string | null => (blocked && (!s || blocked.of(s)) ? blocked.why : null);
/** 원천 포트 하나를 정본 길로(키가 다른 원천 포트도 같은 길로: 프로젝트 목록에 더하기). 정본이 없으면 그대로 */
export const sourceWrapped = (s: Source): Source => forgetting(primary?.source ?? s);
/** 정본 neuron의 원천 포트(정하지 않았으면 null): 키마다 받은 문서가 없는 원천인지 가를 때 */
export const primarySource = (): (Source & SourceKeyInfo) | null => primary?.source ?? null;

/** 정본 neuron 위에 키 자신의 사실(whoami·keyName)을 선언의 원천 키로: 키가 없으면 답이 없다(undefined, 짐작하지 않는다). 선언의 원천은 부를 때만 짓는다 */
function keyedPrimary(p: SourcePrimary, s: DocSourceConfig, env: Env): Source & SourceKeyInfo {
  let declared: (Source & SourceKeyInfo) | null | undefined;
  const now = () => {
    if (declared !== undefined) return declared;
    const key = sourceKeyOf(s, env);
    return (declared = key === undefined ? null : sources().sourceAdapterOf(s, { origin: sources().sourceOriginOf(s, env), key }));
  };
  return Object.assign(Object.create(p.source) as Source & SourceKeyInfo, {
    whoami: async () => now()?.whoami?.(),
    keyName: async () => now()?.keyName?.(),
  });
}

/**
 * 원천 하나(원천 포트와 키 정보): 키는 sourceKeyOf, 주소는 sourceOriginOf, 어댑터는 선언의 종류로 조립의 원천 표(assembly().sources)에서 고른다.
 * 원천 읽기·쓰기·제보함이 모두 이것에서 나온다(원천 어댑터를 고르는 곳은 표 한 곳). 키가 없으면 null
 * @intent rule:neuron.abstract-first@1 principle:code.one-engine@1
 */
export function sourceFor(s: DocSourceConfig, env: Env): { source: Source & SourceKeyInfo; origin: string; key: string } | null {
  if (primary) return { source: forgetting(keyedPrimary(primary, s, env)), origin: primary.origin, key: primary.scope };
  if (sourceBlocked(s)) return null;
  const key = sourceKeyOf(s, env);
  if (key === undefined) return null;
  const origin = sources().sourceOriginOf(s, env);
  return { source: forgetting(sources().sourceAdapterOf(s, { origin, key })), origin, key };
}

/**
 * 선언의 원천 그대로(neuron 원천 길 감싸개를 씌우지 않는다, 같은 키·같은 사본 층): neuron에 아직 없는 문서를 처음 들일 때만 쓴다(render sync).
 * 다른 권한이 아니라 선언의 키 그대로다(rule:neuron.key-no-fallback). 키가 없으면 null
 */
export function declaredDocsFor(s: DocSourceConfig, env: Env) {
  if (sourceBlocked(s)) return null;
  const key = sourceKeyOf(s, env);
  if (key === undefined) return null;
  const origin = sources().sourceOriginOf(s, env);
  return snapshotted(sources().sourceAdapterOf(s, { origin, key }), origin, key, keyIdOf(env, key));
}

/** 선언의 원천 그대로 읽는 프로젝트 DB 하나(declaredDocsFor와 같은 키): neuron에 아직 없는 선반 부분을 처음 들일 때 그 부분을 고른다(render sync). 키가 없으면 null */
export function declaredStoreFor(s: DocSourceConfig, home: string, env: Env): SourceStore | null {
  const at = atFor(s, env);
  const read = declaredDocsFor(s, env);
  return at && read ? sources().sourceStoreOf(s.kind, at, home, read) : null;
}

/**
 * 원천 읽기(feedback list·세우기·프로젝트 목록이 모두 이 길): 키는 sourceKeyOf. 사본을 정했으면 원천 주소와 키마다 가른 자리의 사본 층을 지난다
 * (키가 다르면 사본도 다르다: 한 키로 읽은 것을 다른 키가 받지 않는다, rule:neuron.key-no-fallback). 띄운 쪽이 그 키에 시도를 넘어 같은 이름을 주었으면 그 이름으로 가른다(contracts/key-ids)
 */
export function sourceDocsFor(s: DocSourceConfig, env: Env) {
  const at = sourceFor(s, env);
  if (!at) return null;
  const { source: http, origin, key } = at;
  return snapshotted(http, origin, key, primary ? null : keyIdOf(env, key));
}

/**
 * 문서 포트 하나에 기기 사본 층을 씌운다(사본을 정했을 때만): 원천 주소와 키(또는 시도를 넘어 같은 이름)로 자리를 가른다.
 * 지금 원천과 neuron 읽기가 같은 층을 지난다: 원천이 잠깐 막히면 지난 사본으로 열고(onStale), 정책이 허락하면 묻지 않고 사본으로 답한다(onServed)
 */
export function snapshotted<D extends DocSource>(docs: D, origin: string, key: string, keyId: string | null): D | DocSource {
  if (!snapshots) return docs;
  const dir = `${snapshots.dir.replace(/\/+$/, "")}/${snapshotScope(origin, key, keyId)}`;
  // 쓰기가 답을 버리면 다음 부름부터 새 자리를 본다(층을 지은 뒤에 쓴 것도)
  const book = () => books.get(dir) ?? books.set(dir, stampBook()).get(dir)!;
  const memo = () => memos.get(dir) ?? memos.set(dir, new Map()).get(dir)!;
  const runMemo: RunMemo = { has: (k) => memo().has(k), get: (k) => memo().get(k), set: (k, v) => { memo().set(k, v); return runMemo; } };
  return snapshotDocs(docs, nodeSnapshots(dir), snapshots.policy, { stampBook: { ask: (...a) => book().ask(...a) }, memo: runMemo, ...(snapshots.onStale ? { onStale: snapshots.onStale } : {}), ...(snapshots.onServed ? { onServed: snapshots.onServed } : {}) });
}

/** 바깥 글 읽기(훅 묶음): 사본을 정했으면 그 자리의 remote 폴더 사본 층을 지난다(키 없이 받는 글이라 키마다 가르지 않는다). 사본은 부를 때 본다(포트를 사본을 정하기 전에 만든다) */
export function remoteFor(inner: Remote): Remote {
  let at: { s: SourceSnapshots; r: Remote } | null = null;
  return {
    get(url) {
      if (!snapshots) return inner.get(url);
      if (at?.s !== snapshots) at = { s: snapshots, r: snapshotRemote(inner, nodeSnapshots(`${snapshots.dir.replace(/\/+$/, "")}/remote`), snapshots.policy) };
      return at.r.get(url);
    },
  };
}

/** 키 칸(keyEnv)으로 원천에 닿는 곳: 키 칸이 없으면 키 없이 도는 원천(key ""), 키 칸의 키가 없으면 null */
export function atFor(s: DocSourceConfig, env: Env, keyEnv: string | undefined = s.keyEnv): SourceAt | null {
  if (sourceBlocked(s) && keyEnv === s.keyEnv) return null;
  const key = keyIn(keyEnv, env);
  return key === undefined ? null : { origin: sources().sourceOriginOf(s, env), key };
}

/** 원천을 처음 세우는 어댑터(init·project new, 정본 neuron이면 그 자리 짓기): 원천 설정의 종류로 조립의 원천 표(assembly().sources)의 그 종류 세우기 어댑터를 고른다. 키(keyEnv, 기본은 원천 키)가 없으면 null */
export function sourceAdminFor(s: DocSourceConfig, env: Env, keyEnv: string | undefined = s.keyEnv): SourceAdmin | null {
  // 정본 neuron이면 원천 키(keyEnv가 원천 키 칸)로 짓던 자리를 neuron에 짓는다. 다른 키 칸(설정 키로 키 만들기)은 선언의 원천 그대로: 정본은 키를 만들지 않는다
  if (primary && keyEnv === s.keyEnv) return primary.admin;
  const at = atFor(s, env, keyEnv);
  return at && sources().sourceAdminOf(s.kind, at);
}

/** 프로젝트 DB(SourceStore): 선언의 원천 설정과 부분을 둘 자리(.dna)로, 조립의 원천 표(assembly().sources)의 그 종류 프로젝트 DB를 고른다. 키가 없으면 null */
export function sourceStoreFor(s: DocSourceConfig, home: string, env: Env): SourceStore | null {
  const read = sourceDocsFor(s, env);
  if (primary) return read && forgetting(primary.store(home, read));
  const at = atFor(s, env);
  return at && read ? forgetting(sources().sourceStoreOf(s.kind, at, home, read)) : null;
}
