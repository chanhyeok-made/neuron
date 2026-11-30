/** 원천 종류 하나(ikie)의 HTTP 어댑터(구현 예): 원천 키 정보(ikieKeyInfo), 원천 읽기·쓰기와 키 정보를 묶은 httpDocSource, 그 원천 고유의 제안함 httpProposals. 고르는 곳은 우리 층의 조립 지점(src/our/sources.ts). 비밀은 조립 지점이 넘긴다(여기서 환경 변수를 읽지 않는다) */
import { bearer, CONCURRENCY, type DocSourceConfig, getRetry, limiter, type Proposals, type Source, type SourceKeyInfo, TIMEOUT } from "../../frame";
import { ikieHttpSource } from "../../source/adapters/ikie";
import { IKIE_DEFAULTS, IKIE_STAMPS_PATH, type IkieSourceConfig } from "../../source/adapters/ikie-kind";
import { ikieKeyView } from "../../source/adapters/ikie-key";
import { ikieRevisions, type IkieRevisions } from "../../source/adapters/ikie-revisions";
import { ikieOpenOf, ikieProposalsCall } from "../../source/adapters/ikie-wire";

/**
 * 원천 키 정보를 이 원천으로(GET /api/v1/agent/key, GET /api/v1/docs/{id}, Bearer): 남은 날·이름·키 자신의 모습(SourceAccess.whoami, 답 풀이는 이 원천의 키 어댑터), 문서마다 고칠 수 있나·공간.
 * revisions(바뀌었나 묻는 길)를 받으면 고칠 수 있나·공간은 먼저 그 답에서(같은 차례의 문서들을 요청 하나로), 답에 없거나 두 칸 가운데 하나라도 없으면 문서 길로 묻는다
 */
export function ikieKeyInfo(origin: string, key: string, limit: <T>(job: () => Promise<T>) => Promise<T> = limiter(CONCURRENCY), revisions?: IkieRevisions): SourceKeyInfo {
  /** 키 문서 답(GET /api/v1/docs/{id}, Bearer): 고칠 수 있나·공간을 한 번에(문서마다 한 번만 받는다) */
  const metas = new Map<string, Promise<{ editable?: unknown; spaceId?: unknown } | null>>();
  const byDoc = (id: string) => limit(async () => {
    const r = await getRetry(`${origin}/api/v1/docs/${encodeURIComponent(id)}`, bearer(key));
    return !(r instanceof Error) && r.ok ? ((await r.json().catch(() => null)) as { editable?: unknown; spaceId?: unknown } | null) : null;
  });
  const meta = (id: string) => {
    // 표 답은 두 칸(editable·spaceId)이 함께 있을 때만 이 문서의 답이다: 하나라도 없으면 문서 길로 둘 다 받는다(한 칸만 온 답에서 공간을 빈 것으로 읽지 않게)
    if (!metas.has(id)) metas.set(id, revisions ? revisions.meta(id).then((r) => (r && typeof r.editable === "boolean" && r.spaceId !== undefined ? r : byDoc(id))) : byDoc(id));
    return metas.get(id)!;
  };
  // 키 자신(GET /api/v1/agent/key): 남은 날과 공간이 같은 답에서 나와 한 번만 받는다
  let me: Promise<{ name?: unknown; daysLeft?: unknown; access?: unknown } | null> | undefined;
  const self = () => (me ??= getRetry(`${origin}/api/v1/agent/key`, bearer(key)).then((r) => (!(r instanceof Error) && r.ok ? r.json() : null)).catch(() => null));
  return {
    /** 키 자신(GET /api/v1/agent/key, Bearer): 남은 날. 예전 키(작업 기록 키)·못 읽으면 undefined로 알리지 않는다 */
    async daysLeft() {
      const d = await self();
      return d && (typeof d.daysLeft === "number" || d.daysLeft === null) ? d.daysLeft : undefined;
    },
    async keyName() {
      const n = (await self())?.name;
      return typeof n === "string" && n ? n : undefined;
    },
    /** 키 자신의 모습(같은 답의 access → ikieKeyView): 캘린더(picked)·공간·모든 캘린더·문서 하나 단위의 권한과 가리키는 공간. 모양이 다르면 undefined로 알리지 않는다 */
    async whoami() {
      const d = await self();
      return d?.access ? ikieKeyView(typeof d.name === "string" ? d.name : undefined, d.access) : undefined;
    },
    /** 고칠 수 있나(GET /api/v1/docs/{id}, Bearer의 editable). 못 읽으면 undefined로 알리지 않는다 */
    async writable(id) {
      const d = await meta(id);
      return typeof d?.editable === "boolean" ? d.editable : undefined;
    },
    /** 있는 공간(같은 답의 spaceId). 못 읽으면 undefined로 알리지 않는다 */
    async space(id) {
      const d = await meta(id);
      return typeof d?.spaceId === "string" && d.spaceId ? d.spaceId : undefined;
    },
  };
}

/** 이 원천(원천 포트의 읽기·쓰기)과 키 정보: 둘이 같은 동시 상한을 나눠 쓴다. ikie 지금 문서 길이면 바뀌었나 묻는 길(IKIE_STAMPS_PATH)도 단다(읽기와 키 정보가 나눠 쓴다) */
export function httpDocSource(s: DocSourceConfig, origin: string, key: string): Source & SourceKeyInfo {
  const limit = limiter(CONCURRENCY);
  const read = s as IkieSourceConfig; // 조립 지점이 이 종류 줄일 때만 부른다: 칸은 그 원천 선언 쪽(resolve)이 이미 보았다
  // 바뀌었나 묻는 길 하나를 읽기(표)와 키 정보(고칠 수 있나·공간)가 나눠 쓴다: 다시 띄울 때 문서마다 받던 키 문서 답이 표 묻기에 실린다
  const revisions = read.docPath === IKIE_DEFAULTS.docPath ? ikieRevisions({ origin, key, path: IKIE_STAMPS_PATH, header: read.header, limit }) : undefined;
  return { ...ikieHttpSource({ origin, key, read, limit, ...(revisions ? { revisions } : {}) }), ...ikieKeyInfo(origin, key, limit, revisions) };
}


/**
 * 이 원천 고유의 제안함(집의 부분이 아닌 옛 집): 제안함 ref는 이 원천의 캘린더이고 제안은 그 안의 항목이다.
 * 내기 POST /api/v1/items/{제안함}/proposals(키에 그 캘린더의 제안 권한), 열기 /inside, 읽기 /items/{id}, 끝내기 /items/{id}/done. 같은 계약 시험(proposals.test.ts)을 메모리 어댑터와 함께 지킨다
 * @intent principle:code.ports-adapters@1 rule:dna.abstract-first@1
 */
export function httpProposals(origin: string, key: string): Proposals {
  return {
    repoRequired: true,
    async send(inbox, p) {
      const r = await fetch(`${origin}/api/v1/items/${encodeURIComponent(inbox)}/proposals`, { method: "POST", headers: { ...bearer(key), "content-type": "application/json" }, body: JSON.stringify(p), signal: AbortSignal.timeout(TIMEOUT) }).catch((e: Error) => e);
      if (r instanceof Error) return { ok: false, error: `연결 안 됨: ${r.message}` };
      const d = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!r.ok || typeof d.id !== "string") return { ok: false, error: `HTTP ${r.status}${d.error ? ` ${d.error}` : ""}` };
      return { ok: true, id: d.id };
    },
    async open(inbox) {
      // 입구 스크립트(session.mjs)가 싣는 것과 같은 원천 길(이 원천의 wire)로 묻고 읽는다
      const q = ikieProposalsCall(inbox);
      const r = await fetch(`${origin}${q.path}`, { method: q.method, headers: bearer(key), signal: AbortSignal.timeout(TIMEOUT) }).catch((e: Error) => e);
      if (r instanceof Error) return { ok: false, error: `연결 안 됨: ${r.message}` };
      if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
      const items = ikieOpenOf(await r.json().catch(() => ({})));
      return items ? { ok: true, items } : { ok: false, error: "제안함 답의 모양이 달라요" };
    },
    async read(id) {
      const r = await fetch(`${origin}/api/v1/items/${encodeURIComponent(id)}`, { headers: bearer(key), signal: AbortSignal.timeout(TIMEOUT) }).catch((e: Error) => e);
      if (r instanceof Error) return { ok: false, error: `연결 안 됨: ${r.message}` };
      if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
      const d = (await r.json().catch(() => ({}))) as { details?: { notes?: unknown }; links?: { url?: unknown; title?: unknown }[] };
      if (!d.details || typeof d.details !== "object") return { ok: false, error: "제안 답의 모양이 달라요" };
      const links = (Array.isArray(d.links) ? d.links : []).filter((l) => typeof l.url === "string").map((l) => ({ url: l.url as string, title: String(l.title ?? "") }));
      return { ok: true, notes: typeof d.details.notes === "string" ? d.details.notes : "", links };
    },
    async close(id, note) {
      const r = await fetch(`${origin}/api/v1/items/${encodeURIComponent(id)}/done`, { method: "POST", headers: { ...bearer(key), "content-type": "application/json" }, body: JSON.stringify({ done: true, note }), signal: AbortSignal.timeout(TIMEOUT) }).catch((e: Error) => e);
      if (r instanceof Error) return { ok: false, error: `연결 안 됨: ${r.message}` };
      return r.ok ? { ok: true } : { ok: false, error: `HTTP ${r.status}` };
    },
  };
}
