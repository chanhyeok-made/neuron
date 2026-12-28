/**
 * neuron 원천 길(설계 95cb1896 11-2 길 A′의 클라이언트 쪽): 문서 저장 엔진(storeAnswer)은 neuron 서버가 조직 항목 위에서 돌리고(POST /v1/store),
 * 여기는 요청(StoreCall)을 그대로 보내고 답을 받는 얇은 보내기 하나다. 요청 짓기·답 읽기는 다른 문서 저장 종류와 같은 STORE_CALLS를 쓴다(구현 하나).
 * 매핑(neuron-rows)을 클라이언트에 옮겨 싣지 않으니 입구 스크립트에도 이 보내기만 실린다(옮겨 실린 함수는 가져온 이름을 부르지 않는다).
 * 원천 종류 한 줄(SourceWire: 키·사람이 여는 자리·STORE_CALLS)은 선언을 neuron으로 돌리는 판에 이 보내기 위에 더한다.
 * 닿는 곳: at.where는 neuron 서비스 주소, at.key는 Bearer 값(서비스 열쇠나 전화망 확인표). 바뀐 기록의 까닭은 at.conf.why(글)를 싣는다
 * @intent rule:neuron.abstract-first@1 principle:code.one-engine@1 principle:code.one-implementation@1 principle:data.fail-loudly@1 rule:neuron.key-no-fallback@1
 */
import type { WireAnswer, WireAt } from "../../contracts/source";
import type { StoreCall } from "./store-wire";

/** 요청 하나를 neuron 서버의 원천 길에 보낸다(다시 보내지 않는다). 닿지 못하면 unreached, 키·권한을 받지 않으면 refused */
export async function neuronSend(at: WireAt, call: StoreCall, waitMs: number): Promise<WireAnswer> {
  try {
    const why = typeof at.conf.why === "string" && at.conf.why ? at.conf.why : undefined;
    const r = await globalThis["fetch"](at.where.replace(/\/+$/, "") + "/v1/store", {
      method: "POST",
      // 고른 조직(조직 값 neuron.org)은 neuron-org 머리로: 그 조직의 번호·열쇠가 아니면 neuron이 막는다(다른 조직 값으로 새지 않는다)
      headers: { ...(at.key ? { authorization: "Bearer " + at.key } : {}), ...(typeof at.conf.org === "string" && at.conf.org ? { "neuron-org": at.conf.org } : {}), "content-type": "application/json" },
      body: JSON.stringify(why ? { call, why } : { call }),
      // 0은 "그 종류의 기본"(StoreAt.waitMs): 이 길의 기본은 15초다
      signal: AbortSignal.timeout(waitMs > 0 ? waitMs : 15000),
    });
    return neuronAnswerOf(r.status, await r.text());
  } catch (e) { return { error: "연결 안 됨: " + (e as Error).message, unreached: true }; }
}

/**
 * neuron 원천 길의 HTTP 답(상태·글) → 뜻으로 가른 답(순수). 서버는 { json } 또는 { error }로 답하고, 다른 모양은 짐작하지 않고 실패로 둔다.
 * 실패 글(error)에 싣는 답 본문은 한 줄로 접는다(원문은 text에 그대로): 오류 글은 시작 글·알림에 한 줄로 실리는데, 배포 중 앞단이 준 여러 줄 HTML(502)이
 * 그대로 실려 시작 글에 같은 줄이 겹쳤다(2026-12-20 21:05Z·21:07Z 시작 둘 duplicate_lines 5·15, monitor signal/dna-start-waste, 전화 대화 43a5946e66d2947a1598 차례 14)
 */
export function neuronAnswerOf(status: number, text: string): WireAnswer {
  if (status < 200 || status >= 300) return { error: "HTTP " + status + ": " + text.replace(/\s+/g, " ").trim().slice(0, 300), text, ...(status === 401 || status === 403 ? { refused: true as const } : {}) };
  let body: unknown;
  try { body = JSON.parse(text); } catch { return { error: "neuron 원천 길이 JSON이 아닌 답을 줬어요", text }; }
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (typeof b.error === "string") return { error: b.error };
  if (!("json" in b)) return { error: "neuron 원천 길의 답에 json도 error도 없어요", text };
  return { text: JSON.stringify(b.json), json: b.json };
}
