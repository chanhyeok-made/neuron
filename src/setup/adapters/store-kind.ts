/**
 * 저장 종류 하나를 원천 칸 한 줄(InstalledSource)로 짓는다: 문서 저장 원천(파일·SQL·바깥 저장 종류)은 저장 짓기와 선언 쪽·키·사람 할 일만 주고,
 * 원천 길(storeWireOf: 엔진·요청 짓기·답 읽기)·원천 포트(storeSource)·세우기(storeAdmin)·프로젝트 DB(partStore)·제안함(sourceProposals)은 틀이 하나로 짓는다.
 * 틀이 함께 내는 파일·SQL(FILE_SOURCE·SQL_SOURCE)도 이것으로 짓고, 틀 밖의 저장 종류는 문(src/frame.ts)의 이 함수 하나로 원천 칸에 단다(조정 전화 대화 76bf7680a066959c2b71 차례 37)
 * @intent rule:neuron.abstract-first@1 principle:code.one-engine@1 principle:code.ports-adapters@1 principle:code.one-implementation@1
 */
import type { KeyProbe, SourceKind, SourceWire } from "../../contracts/source";
import { storeSource, type StoreAt } from "../../source/adapters/store-source";
import { storeWireOf, type StoreOf } from "../../source/adapters/store-wire";
import type { AdminView } from "../domain/source-schema";
import { partStore } from "./part-store";
import { sourceProposals } from "./source-proposals";
import type { InstalledSource, SourceAt } from "./sources";
import { storeAdmin, storePartWrites } from "./store-setup";

/**
 * 저장 종류 하나가 주는 것. 함수(store·keyNeeded·unkeyedSay·docLink·probe의 함수)는 입구 스크립트에 이름으로 옮겨 실리니,
 * 이름 있는 함수로 두고 다른 모듈에서 가져온 이름을 부르지 않는다(스스로 완결)
 */
export type StoreKindParts = {
  /** 선언 쪽(순수): 이름표·선언 풀기·받은 선언 믿기·제안함 자리·키 이름 */
  readonly kind: SourceKind;
  /** 사람이 읽는 이름(알림 글, 예: "파일 원천") */
  readonly name: string;
  /** 저장 짓기: 닿는 곳(주소·키)과 기다림 → 저장(DocStore) */
  readonly store: StoreOf;
  /** 꾸러미가 요청 하나에 기다리는 ms(0이면 그 저장의 기본) */
  readonly waitMs: number;
  readonly keyNeeded: SourceWire["keyNeeded"];
  readonly unkeyedSay: SourceWire["unkeyedSay"];
  readonly docLink: SourceWire["docLink"];
  /** 키가 가리키는 공간·이름을 묻는 길 */
  readonly probe: KeyProbe;
  /** 사람이 원천 화면에서 할 일(키 늘리기·새 키) */
  readonly guide: AdminView["guide"];
};

export function storeSourceKind(p: StoreKindParts): InstalledSource {
  const wire = storeWireOf({ store: p.store, keyNeeded: p.keyNeeded, unkeyedSay: p.unkeyedSay, docLink: p.docLink });
  const atOf = (at: SourceAt): StoreAt => ({ send: wire.send, at: { where: at.origin, ...(at.key ? { key: at.key } : {}), conf: {} }, waitMs: p.waitMs, name: p.name });
  return {
    kind: p.kind,
    wire,
    probe: p.probe,
    adapter: (_c, at) => storeSource(atOf(at)),
    admin: (at) => storeAdmin(atOf(at), p.guide),
    store: (at, home, read) => partStore({ home }, storePartWrites(atOf(at)), read),
    // 행마다의 권한이 없는 원천이라 제안함은 늘 집의 부분이다(종류의 box가 part: true를 준다)
    proposals: (_at, _box, source) => sourceProposals(source),
  };
}
