/**
 * 원천 사본 층(DocSource 포트를 감싼다): 원천에서 읽은 답을 기기 한 곳(NEURON_HOME)에 두고, 세션을 띄우는 길이 바깥에 기대지 않게 한다.
 * - 사본을 그대로 쓰는 동안(정책 freshFor)에는 원천에 묻지 않는다. 같은 기기의 실행들은 열쇠마다 잠금으로 한 번만 읽고 나눠 쓴다(몰아 띄워도 읽기는 한 벌).
 * - 원천이 잠깐 답하지 않으면(cause network: 끊김·408·429·5xx) 정책이 허락할 때만 지난 사본으로 답하고 그렇다고 알린다(onStale).
 *   키·권한 실패(auth)와 모르는 까닭은 사본으로 돌아가지 않고 그대로 실패한다(rule:neuron.key-no-fallback). 사본은 키마다 따로 둔다(조립 지점이 키로 자리를 가른다).
 * - 정책이 0이면(띄우는 길이 아닌 명령) 늘 원천에서 읽고, 읽은 것으로 사본만 고친다.
 * - 정책에 기한(until)이 있으면 그 뒤로는 원천을 기다리지 않는다(다른 실행의 잠금도, 읽기 답도): 답하지 않은 것(network)으로 보고 사본으로 답한다.
 *   느린 원천에 훅이 끊기면 시작 훅 증거가 서지 않아 세션이 뜨지 못한다(2026-11-15, 전화 대화 3437c6bb31eabe2fbe7c)
 * - 원천이 바뀌었나를 알려 주면(DocSource.stamps) 사본을 그대로 쓰는 동안이 지난 문서 읽기는 다시 받기 전에 그 표를 묻는다: 함께 온 읽기를 요청 하나로 묶고,
 *   표가 사본의 표와 같으면 사본으로 답하고(그때부터 다시 그대로 쓰는 동안), 다르거나 없으면 원천에서 읽는다. 사본을 둘 때 그 읽기 앞에 받은 표를 함께 둔다
 *   (읽기가 표보다 늦어도 된다: 그사이 바뀌었으면 다음 표가 달라 다시 받는다). 글 2분 새로움은 그대로 두고 2~30분 뒤 다시 띄울 때의 받기를 줄인다(2026-11-26 대화 56be89deb4e207daa3f5 차례 17)
 * 2026-11-12: 몰아 띄운 세션이 세션마다 원천을 40번쯤 읽다 HTTP 429로 차례째 실패했다(제보 92a07516)
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BLOCKED_LOG, blockedLine, ONCE_DIR, ONCE_SCOPE, PAST_DEADLINE, snapshotKeepOf, type SnapshotPolicy, snapshotSeed, type StaleUse, SWEEP_MAX, SWEPT_DIR } from "../domain/source-snapshot";
import type { DocSource, ReadFailure, Remote } from "../ports";
import type { DocStamp } from "../../contracts/source";
import type { Result } from "../domain/source-schema";

export type { SnapshotPolicy, StaleUse };

/** 사본 하나: 읽은(확인한) 때, 답, 그 답의 원천 표(원천이 바뀌었나를 알려 줄 때만) */
export type Snapshot = { at: number; value: unknown; stamp?: string };
/** 사본 자리(기기 한 곳): 열쇠마다 마지막으로 읽은 답 하나와 읽는 차례 잠금 */
export interface SnapshotStore {
  get(key: string): Snapshot | null;
  put(key: string, value: unknown, at: number, stamp?: string): void;
  /** 그 열쇠를 읽는 차례를 잡는다: 잡았으면 놓는 함수, 다른 실행이 잡고 있으면 null */
  lock(key: string): (() => void) | null;
  /** 문서 읽기 사본이 있는 문서 id들(바뀌었나 묻기를 한 번에 몰아 묻는다) */
  ids?(): string[];
  /** 원천이 잠깐 막힌 것을 남긴다(막힘 기록: 누가 막았는지 머리글까지, 나중에 몰아서 본다) */
  noteBlocked?(at: number, id: string, error: string): void;
}
export type SnapshotDeps = { now?: () => number; sleep?: (ms: number) => Promise<void>; onStale?: (s: StaleUse) => void; /** 원천에서 다시 받지 않고 사본으로 답한 문서 읽기(그 사본을 읽은 때). checked: 원천의 표로 바뀌지 않았음을 방금 확인했다(at은 확인한 때) */ onServed?: (s: { id: string; at: number; checked?: boolean }) => void; /** 다른 실행의 읽기를 기다리는 가장 긴 때 */ waitMs?: number; /** 바뀌었나 물은 답(같은 사본 자리의 층들이 나눠 쓴다) */ stampBook?: StampBook; /** 한 실행 안의 읽기 답(같은 사본 자리의 층들이 나눠 쓴다: 포트를 몇 번 지어도 한 실행에 한 번 읽는다) */ memo?: RunMemo };
/** 한 실행 안의 읽기 답 자리(열쇠 → 답) */
export type RunMemo = { has(key: string): boolean; get(key: string): Promise<unknown> | undefined; set(key: string, v: Promise<unknown>): RunMemo };

const POLL = 100;
const WAIT = 20_000;
/** 원천이 막혔다는 표시(사본 자리 하나에 하나)와 그 표시를 믿는 동안: 이 동안 띄우는 길은 사본이 있는 것을 원천에 묻지 않는다 */
const BLOCKED = "source.blocked";
const BLOCK_HOLD = 30_000;
/** 바뀌었나를 한 번에 묻는 가장 많은 문서(원천 어댑터가 상한마다 나눠 함께 묻는다) */
const STAMP_MOST = 60;
/** 바뀌었나 물은 답을 다시 쓰는 동안(한 번 띄우기 안): 오래 도는 실행이 옛 답으로 사본을 계속 새것으로 치지 않게 */
const STAMP_REUSE = 30_000;

/**
 * 바뀌었나 묻기를 묶는다(사본 자리 하나에 하나, 그 자리의 층들이 나눠 쓴다): 물을 때 이 사본 자리에 있는 문서들을 함께 물어 그 답을 잠깐(STAMP_REUSE) 다시 쓴다.
 * 앞 읽기의 답을 보고 다음 문서를 읽는 길(프로젝트 목록 → 프로젝트 DB → 시작 글)이 표 묻기를 줄줄이 기다리지 않게. 모르는 문서는 한 차례(같은 매크로태스크)에 온 것끼리 요청 하나로.
 * 답이 없으면 undefined(다시 받는다). 앞서 받은 표로 답해도 된다: 표가 같으면 그 표를 받은 때 사본과 같았고, 다르면 그 뒤에 다시 받아 그 표와 둔다(다음에 다시 확인한다).
 * 답에 고칠 수 있나·공간이 함께 오면 키 정보(writable·space)도 그 답으로 한다(문서마다 따로 묻지 않는다)
 */
export type StampBook = { ask(id: string, inner: DocSource, store: SnapshotStore, now: number): Promise<DocStamp | undefined> };
export function stampBook(): StampBook {
  const answers = new Map<string, { at: number; p: Promise<DocStamp | undefined> }>();
  let asks: { id: string; go: (s: DocStamp | undefined) => void }[] = [];
  let primed = -Infinity;
  return {
    ask(id, inner, store, now) {
      const known = answers.get(id);
      if (known && now - known.at < STAMP_REUSE) return known.p;
      const p = new Promise<DocStamp | undefined>((go) => {
        if (!asks.length) setTimeout(async () => {
          const q = asks;
          asks = [];
          const mine = [...new Set(q.map((a) => a.id))];
          const fresh = (x: string) => { const a = answers.get(x); return a !== undefined && now - a.at < STAMP_REUSE; };
          // 사본 자리의 다른 문서들도 상한까지 함께 묻고 그 답을 잠깐 쓴다
          const prime = now - primed >= STAMP_REUSE;
          const more = prime ? (store.ids?.() ?? []).filter((x) => !mine.includes(x) && !fresh(x)).slice(0, Math.max(0, STAMP_MOST - mine.length)) : [];
          if (prime) primed = now;
          const later = new Map<string, (s: DocStamp | undefined) => void>();
          for (const x of more) answers.set(x, { at: now, p: new Promise((g) => later.set(x, g)) });
          const got = await inner.stamps!([...mine, ...more]).catch(() => undefined);
          const of = (x: string) => (got?.has(x) ? got.get(x) : undefined);
          for (const a of q) a.go(of(a.id));
          for (const [x, g] of later) g(of(x));
        }, 0);
        asks.push({ id, go });
      });
      answers.set(id, { at: now, p });
      return p;
    },
  };
}

type Read = Awaited<ReturnType<DocSource["read"]>>;
/** 기한까지 답이 없었다는 표지(읽기의 답과 섞이지 않는 값) */
const LATE = Symbol("late");

/**
 * 바깥 글(Remote 포트, 원천의 훅 묶음) 사본 층: 정책이 글을 그대로 쓰는 동안(freshFor, 띄우는 길만 2분)에는 이 기기의 사본으로 답하고, 그 밖에는 받아서 사본을 고친다.
 * 띄우기 앞 prepare가 받은 묶음을 몇 초 뒤 시작 훅의 prepare --hook이 또 받았다(파일 6개, 2026-11-30 재기).
 * 받지 못하면(null) 사본으로 돌아가지 않고 그대로 null이다: 묶음이 사라진 것을 지난 사본이 가리지 않게
 * @intent principle:code.ports-adapters@1
 */
export function snapshotRemote(inner: Remote, store: SnapshotStore, policy: SnapshotPolicy, now: () => number = Date.now): Remote {
  return {
    async get(url) {
      const key = `remote.${url}`;
      const fresh = policy.freshFor(undefined);
      const s = fresh > 0 ? store.get(key) : null;
      if (s && typeof s.value === "string" && now() - s.at < fresh) return s.value;
      const at = now();
      const v = await inner.get(url);
      if (v !== null) store.put(key, v, at);
      return v;
    },
  };
}

export function snapshotDocs(inner: DocSource, store: SnapshotStore, policy: SnapshotPolicy, deps: SnapshotDeps = {}): DocSource {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((go) => setTimeout(go, ms)));
  const waitMs = deps.waitMs ?? WAIT;
  // 한 실행 안에서는 열쇠마다 한 번만(같은 실행이 자기 잠금을 기다리지 않게). 같은 사본 자리의 층들이 나눠 쓴다(deps.memo):
  // 층마다 따로 두면 포트를 짓는 곳마다 같은 문서를 다시 읽는다(rules 한 번에 프로젝트 목록 세 번, 전화 대화 537c1de5ba2cdf810210 차례 1)
  const memo: RunMemo = deps.memo ?? new Map<string, Promise<unknown>>();
  /** 지난 사본으로 답한다(정책이 허락하고 사본이 있을 때만) */
  const staleOf = <T>(key: string, id: string | undefined, error: string, notify: boolean): { v: T } | null => {
    const s = policy.staleOnFailure ? store.get(key) : null;
    if (!s) return null;
    if (notify) deps.onStale?.({ id: id ?? key, at: s.at, error });
    return { v: s.value as T };
  };
  /** 원천이 막혔다고 이 기기의 다른 실행이 방금 알았나: 그 동안은 사본이 있는 것은 묻지 않는다(막힌 원천을 실행마다 다시 두드리지 않게) */
  const blocked = (): string | null => {
    const m = policy.staleOnFailure ? store.get(BLOCKED) : null;
    return m && now() - m.at < BLOCK_HOLD ? String((m.value as { error?: unknown } | null)?.error ?? "막힘") : null;
  };
  const until = policy.staleOnFailure ? policy.until : undefined;
  const book = deps.stampBook ?? stampBook();
  const stampOf = (id: string) => book.ask(id, inner, store, now());
  const late = () => until !== undefined && now() >= until;
  /** 원천의 답을 기한까지만 기다린다(기한이 없으면 끝까지). 기다리기를 멈춰도 읽기는 그대로 두고 실행을 붙잡지 않는다 */
  const bounded = <T>(p: Promise<T>): Promise<T | typeof LATE> => {
    if (until === undefined) return p;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cut = new Promise<typeof LATE>((go) => { timer = setTimeout(() => go(LATE), Math.max(0, until - now())); (timer as { unref?: () => void }).unref?.(); });
    return Promise.race([p, cut]).finally(() => clearTimeout(timer));
  };
  /**
   * 원천에서 읽고(ok면 사본에 둔다), 못 읽으면 까닭(network면 사본으로 돌아갈 수 있다). miss: 원천이 답하지 않았을 때 그 물음의 실패 답(기한을 넘긴 때).
   * stamped: 문서 읽기(원천의 표가 그 답을 덮는다): 그대로 쓰는 동안이 지난 사본이 있으면 다시 받기 전에 표를 묻는다
   */
  async function through<T>(key: string, id: string | undefined, fetch: () => Promise<T>, failed: (v: T) => ReadFailure | null, miss: (error: string) => T, fresh: number, notify: boolean, stamped = false): Promise<T> {
    /** 원천이 답하지 않았다: 막힘을 알리고(다른 실행·다음 읽기가 다시 기다리지 않게) 사본으로, 없으면 실패 답으로 */
    const unanswered = (error: string, v: T) => {
      if (notify) { store.put(BLOCKED, { error }, now()); store.noteBlocked?.(now(), id ?? key, error); }
      return staleOf<T>(key, id, error, notify)?.v ?? v;
    };
    let release: (() => void) | null = null;
    const freshNow = () => {
      const w = store.get(key);
      if (!w || now() - w.at >= fresh) return null;
      if (notify) deps.onServed?.({ id: id ?? key, at: w.at });
      return { v: w.value as T };
    };
    if (fresh > 0) {
      const s = freshNow();
      if (s) return s.v;
      const b = blocked();
      const held = b ? staleOf<T>(key, id, b, notify) : null;
      if (held) return held.v;
      // 다른 실행이 읽는 중이면 그 사본을 기다린다(몰아 띄워도 같은 문서는 한 번만 원천에 묻는다). 훅 기한을 넘겨 기다리지 않는다
      const waitEnd = Math.min(now() + waitMs, until ?? Infinity);
      while (!(release = store.lock(key)) && now() < waitEnd) {
        await sleep(POLL);
        const w = freshNow();
        if (w) return w.v;
      }
      // 잠금을 잡기 바로 전에 앞 실행이 사본을 두고 놓았거나 막혔다고 알렸을 수 있다
      const w = freshNow() ?? (() => { const b2 = blocked(); return b2 ? staleOf<T>(key, id, b2, notify) : null; })();
      if (w) { release?.(); return w.v; }
    }
    try {
      if (late()) return unanswered(PAST_DEADLINE, miss(PAST_DEADLINE));
      const prior = store.get(key);
      let stamp: string | undefined;
      if (fresh > 0 && stamped && id !== undefined && prior && inner.stamps) {
        const t = await bounded(stampOf(id));
        if (t !== LATE && typeof t?.stamp === "string") stamp = t.stamp;
        if (stamp !== undefined && prior.stamp === stamp) {
          store.put(key, prior.value, now(), stamp);
          if (notify) deps.onServed?.({ id, at: now(), checked: true });
          return prior.value as T;
        }
        // 기다리기가 기한으로 끊겼으면 시계를 다시 보지 않고 늦은 것이다(타이머가 Date.now보다 1ms쯤 먼저 깰 수 있다)
        if (t === LATE || late()) return unanswered(PAST_DEADLINE, miss(PAST_DEADLINE));
      }
      const v = await bounded(fetch());
      if (v === LATE) return unanswered(PAST_DEADLINE, miss(PAST_DEADLINE));
      const f = failed(v);
      // 표를 묻지 않고 읽었어도 답이 사본과 같으면 사본의 표는 그 답의 표다(표가 같으면 답도 같다): 다른 명령이 다시 읽어도 표를 잃지 않는다
      const kept = stamp ?? (prior?.stamp !== undefined && JSON.stringify(prior.value) === JSON.stringify(v) ? prior.stamp : undefined);
      if (!f) { store.put(key, v, now(), kept); return v; }
      if (f.cause !== "network") return v;
      return unanswered(f.error, v);
    } finally {
      release?.();
    }
  }
  /** notify: 지난 사본으로 답했으면 알린다(문서 읽기만. 알리지 않는 물음은 원래 답이 없어도 조용하다) */
  const once = <T>(key: string, id: string | undefined, fetch: () => Promise<T>, failed: (v: T) => ReadFailure | null, miss: (error: string) => T, notify: boolean, bypass = false, stamped = false): Promise<T> => {
    if (bypass) return through(key, id, fetch, failed, miss, 0, notify, stamped);
    if (!memo.has(key)) memo.set(key, through(key, id, fetch, failed, miss, policy.freshFor(id), notify, stamped));
    return memo.get(key) as Promise<T>;
  };
  const readFailed = (r: Read): ReadFailure | null => (r.ok ? null : { error: r.error, ...(r.cause ? { cause: r.cause } : {}) });
  // 알리지 않는 물음(답이 없으면 undefined): 답이 없으면 잠깐 막힌 것으로 보고 지난 사본을 쓸 수 있다
  const quiet = (v: unknown): ReadFailure | null => (v === undefined ? { error: "답 없음", cause: "network" } : null);
  const readMiss = (error: string): Read => ({ ok: false, error, cause: "network" });
  const none = () => undefined;
  // 키 자신의 답: 답이 없으면 잠깐 막힌 것(지난 사본), 읽지 못한 답은 사본에 두지 않고 그대로 돌려준다(막힘이 아니다)
  const keyFailed = (v: Result<object> | undefined): ReadFailure | null => (v === undefined ? quiet(v) : v.ok ? null : { error: v.error });
  /** 키 정보 하나(고칠 수 있나·공간): 바뀌었나 물은 답에 실려 왔으면 그것, 아니면 키 정보로 묻는다 */
  const marked = <T>(id: string, pick: (m: DocStamp) => { v: T } | null, ask: () => Promise<T>) => async (): Promise<T> => {
    const m = inner.stamps ? await bounded(stampOf(id)) : undefined;
    const got = m && m !== LATE ? pick(m) : null;
    return got ? got.v : ask();
  };
  return {
    read: (id, opts) => once(`${opts?.rows === false ? "fields" : "read"}.${id}`, id, () => inner.read(id, opts), readFailed, readMiss, true, opts?.fresh, true),
    ...(inner.daysLeft ? { daysLeft: () => once("key.daysLeft", undefined, () => inner.daysLeft!(), quiet, none, false) } : {}),
    ...(inner.keyName ? { keyName: () => once("key.name", undefined, () => inner.keyName!(), quiet, none, false) } : {}),
    // 사본 이름 key.whoami: 키 모습(KeyView)의 답을 둔다. 옛 key.access(기본 원천의 권한 모양)는 모양이 달라 읽지 않는다. 못 읽은 답(모르는 값)은 두지 않는다
    ...(inner.whoami ? { whoami: () => once("key.whoami", undefined, () => inner.whoami!(), keyFailed, none, false) } : {}),
    ...(inner.writable ? { writable: (id: string) => once(`writable.${id}`, id, marked(id, (m) => (m.writable === undefined ? null : { v: m.writable }), () => inner.writable!(id)), quiet, none, false) } : {}),
    // 공간 null은 원천이 "공간 없음"이라 한 것: 키 정보의 답(없으면 undefined)과 같다
    ...(inner.space ? { space: (id: string) => once(`space.${id}`, id, marked(id, (m) => (m.space === undefined ? null : { v: m.space ?? undefined }), () => inner.space!(id)), quiet, none, false) } : {}),
  };
}

/**
 * 사본 자리를 가르는 이름(원천 주소와 키마다): 키 글은 남기지 않는다.
 * 띄운 쪽이 그 키에 시도를 넘어 같은 이름(keyId, contracts/key-ids)을 주었으면 주소·키 대신 그 이름으로 가른다:
 * 창구 주소와 표는 시도마다 바뀌어, 그것으로 가르면 시도마다 새 자리가 되어 원천이 막힐 때 기댈 사본이 늘 없다(2026-11-13 대화 f2601768f9659125f5a4)
 * 이번 띄우기에만 쓰는 이름(ONCE_SCOPE)은 폴더 이름에도 드러낸다(sweepSnapshots가 짧게 두고 걷는다)
 */
export const snapshotScope = (origin: string, key: string, keyId: string | null = null) =>
  (keyId === null && key.startsWith(ONCE_SCOPE) ? ONCE_DIR : "") + createHash("sha256").update(snapshotSeed(origin, key, keyId)).digest("hex").slice(0, 16);

/** 잠금을 잡은 실행이 죽었을 때 다른 실행이 잠금을 넘겨받기까지(원천 요청 시간 넘김 10초 × 다시 묻기 셋) */
const LOCK_STALE = 35_000;

export { BLOCKED_LOG };

/** 사본 자리를 기기의 폴더 하나에(열쇠마다 파일 하나, 쓰기는 임시 파일 뒤 이름 바꾸기, 잠금은 배타 만들기). 읽고 쓰지 못하면 사본 없이 원천만 본다 */
export function nodeSnapshots(dir: string): SnapshotStore {
  const file = (key: string) => join(dir, `${encodeURIComponent(key)}.json`);
  const ensure = () => mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tryLock = (path: string) => {
    try { writeFileSync(path, String(process.pid), { flag: "wx", mode: 0o600 }); return true; } catch { return false; }
  };
  return {
    get(key) {
      try {
        const s = JSON.parse(readFileSync(file(key), "utf8")) as Snapshot;
        return typeof s?.at === "number" && "value" in s ? { at: s.at, value: s.value, ...(typeof s.stamp === "string" ? { stamp: s.stamp } : {}) } : null;
      } catch { return null; }
    },
    put(key, value, at, stamp) {
      try {
        ensure();
        const tmp = `${file(key)}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
        writeFileSync(tmp, JSON.stringify({ at, value, ...(stamp !== undefined ? { stamp } : {}) }), { mode: 0o600 });
        renameSync(tmp, file(key));
      } catch { /* 사본을 못 두면 다음에 원천에서 읽는다 */ }
    },
    ids() {
      try {
        const out = new Set<string>();
        for (const f of readdirSync(dir)) {
          const m = /^(?:read|fields|writable|space)\.(.+)\.json$/.exec(decodeURIComponent(f));
          if (m) out.add(m[1]!);
        }
        return [...out];
      } catch { return []; }
    },
    lock(key) {
      const path = `${file(key)}.lock`;
      try { ensure(); } catch { return () => {}; }
      if (!tryLock(path)) {
        let age = 0;
        try { age = Date.now() - statSync(path).mtimeMs; } catch { /* 그사이 놓였다 */ }
        if (age > LOCK_STALE) rmSync(path, { force: true });
        if (!tryLock(path)) return null;
      }
      return () => rmSync(path, { force: true });
    },
    noteBlocked(at, id, error) {
      try {
        ensure();
        const cmd = process.argv.slice(2).filter((a) => !a.startsWith("--root") && !a.startsWith("/")).slice(0, 2).join(" ");
        appendFileSync(join(dir, BLOCKED_LOG), blockedLine(new Date(at).toISOString(), cmd, id, error), { mode: 0o600 });
      } catch { /* 남기지 못해도 띄우기는 이어 간다 */ }
    },
  };
}

/** 자리를 마지막으로 쓴 때: 폴더(파일을 만들고 바꾸고 잠글 때 바뀐다)와 그 안 파일(이어 쓰는 막힘 기록)의 고친 때 가운데 가장 늦은 것. 폴더가 이미 새것이면 안은 보지 않는다 */
function lastUsed(dir: string, after: number): number {
  let last = statSync(dir).mtimeMs;
  if (last > after) return last;
  for (const f of readdirSync(dir)) last = Math.max(last, statSync(join(dir, f)).mtimeMs);
  return last;
}

/**
 * 한동안 쓰지 않은 사본 자리를 걷는다(prepare가 끝날 때마다 max개까지, 두는 동안은 snapshotKeepOf). 걷은 수를 돌려준다.
 * 쓰는 중인 자리는 잠금·쓰기가 방금 고친 때를 남겨 걸리지 않는다. 고르고 이름을 바꾸는 사이에 쓰기 시작했으면 이름을 되돌린다.
 * 하나를 못 걷어도(다른 실행이 먼저 걷었다 등) 나머지는 걷고, 던지지 않는다.
 * 2026-12-27: 걷는 곳이 없어 자리 하나에 3372개·9.0GB가 쌓였다(대화 78e4d286a69150fa1664)
 * @intent principle:code.contain-failure@1
 */
export function sweepSnapshots(root: string, now = Date.now(), max = SWEEP_MAX): number {
  let names: string[], swept = 0;
  try { names = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return 0; }
  for (const name of names) {
    if (swept >= max) break;
    const keep = snapshotKeepOf(name);
    if (keep === null) continue;
    const dir = join(root, name);
    try {
      if (keep === 0) { rmSync(dir, { recursive: true, force: true }); swept++; continue; }
      const after = now - keep;
      if (lastUsed(dir, after) > after) continue;
      const gone = join(root, `${SWEPT_DIR}${name}.${process.pid}`);
      renameSync(dir, gone);
      if (lastUsed(gone, after) > after) { renameSync(gone, dir); continue; }
      rmSync(gone, { recursive: true, force: true });
      swept++;
    } catch { /* 이 자리는 다음 걷기에 다시 본다 */ }
  }
  return swept;
}
