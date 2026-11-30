/**
 * ikie의 바뀌었나 묻는 길(doc-revisions?stamp=1) 하나를 원천 읽기(Source.stamps)와 키 정보(writable·space)가 함께 쓴다: 그 답은 문서마다 표·공간·고칠 수 있나를 한 번에 준다.
 * - ask: 지금 묻는다(표는 늘 새로). 받은 문서의 공간·고칠 수 있나는 이 실행 동안 둔다(키 정보는 실행마다 문서당 한 번 받던 것과 같다).
 * - meta: 이 실행에서 이미 받았거나 묻는 중이면 그 답, 아니면 같은 차례(매크로태스크)에 온 것끼리 요청 하나로 묻는다.
 * 다시 띄울 때 문서마다 GET /api/v1/docs/{id}로 받던 고칠 수 있나·공간(8번, 0.75~0.97초)을 표 묻기 한 번에 싣는다(2026-11-26 대화 56be89deb4e207daa3f5 차례 17, 원천 쪽 대화 7ab51c502195db36d297 차례 9)
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1 principle:data.fail-loudly@1
 */
import { getRetry } from "../frame";

/** 문서 하나의 답: 표(데이터베이스가 아니면 null), 공간·고칠 수 있나(원천이 실었을 때만) */
export type IkieRev = { stamp: string | null; spaceId?: string | null; editable?: boolean };
export type IkieRevisions = {
  /** 지금 묻는다(STAMPS_PAGE개씩 함께): 받은 쪽의 문서만 답에 둔다. 하나도 못 받으면 undefined */
  ask(ids: readonly string[]): Promise<ReadonlyMap<string, IkieRev> | undefined>;
  /** 문서 하나: 답에 없거나(못 읽는 문서) 못 받으면 null(부르는 쪽이 다른 길로 묻는다) */
  meta(id: string): Promise<IkieRev | null>;
};
/** 한 번에 붙이는 id 수(원천이 받는 가장 큰 값) */
export const STAMPS_PAGE = 20;

export function ikieRevisions(at: { origin: string; key: string; path: string; header: string; limit: <T>(job: () => Promise<T>) => Promise<T> }): IkieRevisions {
  const metas = new Map<string, Promise<IkieRev | null>>();
  const page = async (ids: readonly string[]): Promise<Map<string, IkieRev> | null> => {
    const u = new URL(`${at.origin}${at.path}`);
    for (const id of ids) u.searchParams.append("id", id);
    const r = await at.limit(() => getRetry(u, at.key ? { [at.header]: at.key } : {}));
    if (r instanceof Error || !r.ok) return null;
    const d = (await r.json().catch(() => null)) as { docs?: unknown } | null;
    if (!d || !Array.isArray(d.docs)) return null;
    const out = new Map<string, IkieRev>();
    for (const x of d.docs as { id?: unknown; stamp?: unknown; spaceId?: unknown; editable?: unknown }[]) {
      if (!x || typeof x.id !== "string") continue;
      out.set(x.id, {
        stamp: typeof x.stamp === "string" ? x.stamp : null,
        ...(typeof x.spaceId === "string" || x.spaceId === null ? { spaceId: x.spaceId } : {}),
        ...(typeof x.editable === "boolean" ? { editable: x.editable } : {}),
      });
    }
    return out;
  };
  const ask: IkieRevisions["ask"] = async (ids) => {
    if (!ids.length) return undefined;
    const pages: string[][] = [];
    for (let i = 0; i < ids.length; i += STAMPS_PAGE) pages.push(ids.slice(i, i + STAMPS_PAGE));
    const got = pages.map((p) => {
      const q = page(p);
      // 묻는 동안 온 meta도 이 답을 기다린다
      for (const id of p) metas.set(id, q.then((m) => m?.get(id) ?? null));
      return q;
    });
    const all = await Promise.all(got);
    if (all.every((x) => x === null)) return undefined;
    const out = new Map<string, IkieRev>();
    for (const m of all) if (m) for (const [id, v] of m) out.set(id, v);
    return out;
  };
  /** 이 차례에 온 meta: 차례가 끝나면 아직 묻지 않은 것만 한 요청으로 */
  const queued = new Map<string, { p: Promise<IkieRev | null>; go: (v: Promise<IkieRev | null>) => void }>();
  const flush = () => {
    const q = [...queued];
    queued.clear();
    // 그사이 ask가 물은 문서는 그 답을 쓴다(ask는 기다리기 전에 metas를 채운다)
    const left = q.map(([x]) => x).filter((x) => !metas.has(x));
    if (left.length) void ask(left);
    for (const [x, { go }] of q) go(metas.get(x) ?? Promise.resolve(null));
  };
  return {
    ask,
    meta(id) {
      const known = metas.get(id) ?? queued.get(id)?.p;
      if (known) return known;
      let go!: (v: Promise<IkieRev | null>) => void;
      const p = new Promise<IkieRev | null>((g) => { go = g; });
      if (!queued.size) setTimeout(flush, 0);
      queued.set(id, { p, go });
      return p;
    },
  };
}
