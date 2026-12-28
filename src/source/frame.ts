/**
 * 틀의 문 가운데 tools 꾸러미 몫: tools 꾸러미(source·feedback)에 드는 구현은 cli 꾸러미의 문(src/frame.ts)을 가져올 수 없어 이 문으로 닿는다.
 * 원천 종류 계약(docs/source-adapter.md), 문서 저장 종류가 짓는 저장의 모양, 원천 구현의 HTTP 받침, 제보 받는 함을 낸다. 조직 값 모양(core 몫 src/contracts/frame.ts)은 다시 내지 않는다: 원천 구현이 닿는 길이 조직 값 모양에 닿지 않게(src/release.test.ts).
 * src/frame.ts가 이것을 그대로 다시 낸다.
 * 이름마다의 뜻은 계약 글 docs/frame-door.md에 있다(검사 src/frame-door.test.ts)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:meta.layers@4
 */
export type {
  AdminView, BoxHome, Can, DocField, DocRow, DocValue, FieldDef, Grant, KeyBodies, KeyGrants, KeyProbe, KeyView, KeyWant, NewRow, PartId,
  ProposalBox, ReadFailure, Result, Source, SourceAdmin, SourceConfig, SourceKind, SourceSpace, SourceStore, SourceWire, WireAnswer, WireAt, WireField,
} from "../contracts/source";
export type { DocStore, StoreDoc, StoreOf } from "./adapters/store-wire";
export { bearer, blockedSay, bodyLine, causeOf, CONCURRENCY, getRetry, jsonOf, limiter, ROWS_PAGE, TIMEOUT } from "./adapters/http";
export type { FeedbackInbox } from "../feedback/ports";
export { sourceInbox } from "../feedback/adapters/source";
