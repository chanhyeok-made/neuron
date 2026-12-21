/** 세우기 어댑터가 함께 쓰는 HTTP: 바깥 글 읽기(Remote 포트)와, 원천 어댑터가 함께 쓰는 HTTP 도구의 옛 자리(정본은 source/adapters/http). 원천 종류 하나의 HTTP 어댑터는 그 구현 파일에 있다 */
import type { Remote } from "../ports";
import { TIMEOUT } from "../../source/adapters/http";
/** 원천 어댑터가 함께 쓰는 HTTP 도구: 정본은 source/adapters/http(세우기의 다른 어댑터가 옛 자리에서 가져온다) */
export { blockedSay, bodyLine, bearer, causeOf, CONCURRENCY, getRetry, jsonOf, limiter, ROWS_PAGE } from "../../source/adapters/http";

/** 한 실행은 바깥 글을 주소마다 한 번 받는다: 띄우는 문이 미리 띄운 받기(facts warmFacts)와 사실 모으기가 같은 답을 나눈다 */
const got = new Map<string, Promise<string | null>>();
export const httpRemote: Remote = {
  get(url) {
    let p = got.get(url);
    if (!p) got.set(url, (p = fetch(url, { signal: AbortSignal.timeout(TIMEOUT) }).then((r) => (r.ok ? r.text() : null)).catch(() => null)));
    return p;
  },
};
