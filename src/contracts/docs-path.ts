/** 문서 몇 개분만 받는 길(GET /v1/docs)의 꼴: 원천 읽기 어댑터(neuron-source)와 서버 문(http)이 같은 것을 쓴다 @intent principle:meta.one-source@1 */
export const DOCS_PATH = "/v1/docs";
/** 요청 하나에 싣는 문서 수의 위(서버가 막고, 클라이언트는 나눠 보낸다) */
export const DOCS_MAX = 50;
/** ref는 행까지, head는 머리(칸)만 */
export const docsPath = (refs: readonly string[], heads: readonly string[]): string =>
  `${DOCS_PATH}?${[...refs.map((r) => `ref=${encodeURIComponent(r)}`), ...heads.map((r) => `head=${encodeURIComponent(r)}`)].join("&")}`;
