/**
 * 받는 함을 원천 공개 API로: 데이터베이스(제보 데이터베이스)에 넣기(POST /api/v1/docs/{id}/children, Bearer 키)가 새 행이다.
 * 넣기(append)는 바로 아래에 새 것만 넣는 권한이라, 남의 함(neuron 제보함)에도 문서 하나 단위로 넣기만 주면 된다. 쓰기는 넣기를 품는다. 상태 바꾸기(setValues)는 쓰기가 있어야 한다.
 * 본문 덧붙이기(appendBody)는 행 문서 끝에 글을 더하는 길(POST /api/v1/docs/{id}/append, 몸 { text })이다.
 * 원천 종류 하나(ikie)의 구현 예: HTTP는 그 원천 어댑터(source/adapters 아래) 하나가 갖고, 여기는 그 위의 받는 함(sourceInbox)이다. 공개 이름(dna-tools 꾸러미의 feedback/http)이라 파일 이름·모양은 그대로 두고, 구현 예라는 것은 우리 층 표의 칸 지도(src/our/frame.json parts)가 적는다
 * @intent principle:code.one-implementation@1 principle:code.api-compat@3
 */
import { type FeedbackInbox, sourceInbox } from "../../source/frame";
import { ikieHttpSource } from "../../source/adapters/ikie";

export function httpFeedbackInbox(origin: string, key: string): FeedbackInbox {
  return sourceInbox(ikieHttpSource({ origin, key }));
}
