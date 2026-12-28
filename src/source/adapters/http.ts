/**
 * 원천 어댑터가 함께 쓰는 HTTP(fetch) 도구: 다시 묻기·동시 상한·키 머리·막힌 답의 까닭. 비밀은 조립 지점이 넘긴다(여기서 환경 변수를 읽지 않는다)
 * @intent principle:code.one-implementation@1
 */
import type { ReadFailure } from "../../contracts/source";

/** 읽기(GET)의 시간 상한 */
export const TIMEOUT = 10_000;
/**
 * 원천 하나에 동시에 보내는 요청의 상한. 행마다 하나씩 차례로 받으면 행 60개에 30초가 넘었다(2026-11-03 CI의 neuron check 32초):
 * 같이 보내되 원천을 몰아치지 않게 묶는다. 한 번에 받는 길(벌크)이 원천에 생기면 그 길을 먼저 쓴다
 */
export const CONCURRENCY = 8;
/** 한 번에 받는 길(rowsPath)의 한 쪽 행 수: 원천이 받는 가장 큰 값(기본 원천 200) */
export const ROWS_PAGE = 200;

/**
 * 읽기(GET)는 한 번 실패해도 두 번 더 묻는다: 끊김·401·429·5xx. 키를 프록시가 바꿔 끼우는 환경(Codex 클라우드의 HTTP 시크릿)은 같은 요청에도 401이 섞여 왔다
 * (2026-11-06 진단: 같은 문서를 한꺼번에 16번 읽으면 8번이 401, 차례로 16번엔 1번). 그래도 막히면 마지막 답을 그대로 돌려 분명히 실패한다(principle:data.fail-loudly).
 * 쓰기(POST)는 다시 보내지 않는다(두 번 쓰일 수 있다)
 * @intent principle:data.fail-loudly@1
 */
export async function getRetry(url: string | URL, headers: Record<string, string>, waits: readonly number[] = [300, 900]): Promise<Response | Error> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) }).catch((e: Error) => e);
    const again = r instanceof Error || r.status === 401 || r.status === 429 || r.status >= 500;
    if (!again || i >= waits.length) return r;
    await new Promise((go) => setTimeout(go, waits[i]));
  }
}

/** 동시에 도는 일을 n개로 묶는다(차례는 들어온 순서) */
export function limiter(n: number): <T>(job: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: (() => void)[] = [];
  const next = () => { active--; waiting.shift()?.(); };
  return async (job) => {
    if (active >= n) await new Promise<void>((go) => waiting.push(go));
    active++;
    try { return await job(); } finally { next(); }
  };
}

/** 키 머리. 키가 ""이면 붙이지 않는다(클라우드 세션: 네트워크 시크릿이 붙인다) */
export const bearer = (key: string): Record<string, string> => key ? { authorization: `Bearer ${key}` } : {};

/**
 * 답 본문 → 실패 글에 싣는 한 줄(순수): 빈칸·줄바꿈을 한 칸으로 접고 max자까지. 실패 글은 시작 글·알림에 한 줄로 실리는데, 앞단이 준 여러 줄 HTML(502)이
 * 그대로 실리면 시작 글에 같은 줄이 겹친다(2026-12-20 neuron 원천 길, 2026-12-21 02:36Z 기억·맥락 책 길 duplicate_lines 8, 전화 대화 43a5946e66d2947a1598 차례 20).
 * 시작 훅 스크립트에 글로 옮겨 싣는 함수(neuronAnswerOf·sql-wire)는 이 함수를 부르지 못해 같은 접기를 제 안에 둔다
 * @intent principle:meta.fix-at-source@1
 */
export function bodyLine(text: string, max: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * 잠깐 막힌 답(408·429·5xx)을 누가 냈는지 가릴 머리글(한도·앞단): 원천 앱인지 앞단(CDN·방화벽)인지는 머리글과 본문 모양으로 가른다(2026-11-12 원천 주인 답, 대화 803b8a29).
 * 실패 글에 그대로 실어 시작 글·막힘 기록(사본 자리의 blocked.log)에 남긴다
 */
const DIAGNOSTIC = /^(retry-after|ratelimit.*|x-ratelimit.*|x-vercel-id|x-vercel-mitigated|x-vercel-cache|server|cf-ray|via)$/i;
export async function blockedSay(r: Response): Promise<string> {
  const heads = [...r.headers].filter(([k]) => DIAGNOSTIC.test(k)).map(([k, v]) => `${k}: ${v}`);
  const body = bodyLine(await r.text().catch(() => ""), 120);
  return [heads.join(", "), body ? `본문 ${body}` : ""].filter(Boolean).join("; ");
}

/**
 * 성공 답(2xx)의 JSON 몸(어댑터 모두가 이 하나로 읽는다). 몸을 읽지 못하면(잘린 몸·앞단이 준 HTML) 던지지 않고 실패 글: 던지면 그 읽기를 기다리던 훅·명령이 통째로 멈췄다.
 * 까닭은 잠깐(network): 원천이 아니라 오는 길에서 깨진 답이라, 받아 둔 사본·지시 글을 지우지 않고 둔다(causeOf의 408·429·5xx와 같다)
 * @intent principle:code.checked-at-boundary@1 principle:code.contain-failure@1
 */
export async function jsonOf(r: Response): Promise<{ ok: true; d: unknown } | { ok: false; error: string; cause: "network" }> {
  try { return { ok: true, d: await r.json() }; } catch { return { ok: false, error: `답이 JSON이 아니에요(HTTP ${r.status}, ${r.headers.get("content-type") || "종류 없음"})`, cause: "network" }; }
}

/** HTTP 답의 까닭: 401·403은 키, 408·429·5xx는 잠깐(네트워크), 나머지(404 등)는 모른다 */
export const causeOf = (status: number): Pick<ReadFailure, "cause"> => (status === 401 || status === 403 ? { cause: "auth" } : status === 408 || status === 429 || status >= 500 ? { cause: "network" } : {});
