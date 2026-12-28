/**
 * 원천 키 포트(SourceAccess) 계약 본문: 같은 시나리오를 어댑터마다 돌린다. 시나리오는 키 셋(맞는 키·반쓰기 공간·남의 키)이고, 어댑터는 시나리오마다 그 키를 답하는 포트를 짓는다.
 * 틀 시험(access.test.ts)은 메모리 안 어댑터로 돌리고, 원천 구현은 자기 구현 시험에서 자기 답 모양으로 같은 키를 적어 이 본문을 부른다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */
import { expect, it } from "vitest";
import type { KeyView, SourceAccess } from "../../../contracts/source";
import { keyShapeGaps, keyWants, type KeyExpect } from "../../../setup/domain/key-shape";

export const DNA = { proposals: "dna-cal", proposalsPart: false, inbox: "inbox", projects: "projects" };
export const EXPECTS: KeyExpect[] = [{ space: "sp", work: "work", places: DNA }, { space: "sp", places: DNA }, { space: "sp", work: "work", places: DNA, owner: true }];

export type AccessScenario = "맞는키" | "공간반쓰기" | "남의키";
/** 시나리오마다 키가 본 모습(원천 종류를 모르는 말) */
export const KEY_VIEWS: Record<AccessScenario, KeyView> = {
  맞는키: { name: "키", home: { id: "sp", name: "제품" }, grants: [{ ref: "work", name: "일", can: ["read", "write"] }, { ref: "dna-cal", name: "DNA", can: ["add"] }, { ref: "sp", name: "제품", can: ["read", "write"] }, { ref: "inbox", name: "제보함", can: ["add"], doc: true }, { ref: "projects", can: ["read"], doc: true }] },
  공간반쓰기: { name: "키", home: { id: "sp", name: "제품" }, grants: [{ ref: "work", name: "일", can: ["read", "write"] }, { ref: "dna-cal", name: "DNA", can: ["add"] }, { ref: "sp", name: "제품", can: ["read", "write"], part: true }, { ref: "inbox", can: ["read", "add", "write"], doc: true }, { ref: "projects", can: ["read"], doc: true }] },
  남의키: { name: "키", home: { id: "other", name: "남" }, grants: [{ ref: "x-cal", name: "남 캘린더", can: ["read", "write"] }, { ref: "other", name: "남", can: ["read", "write"] }] },
};

/** 어댑터 하나로 계약을 돌린다(describe 안에서 부른다) */
export function accessContract(name: string, make: (s: AccessScenario) => SourceAccess): void {
  it(`${name}: 맞는 키는 어긋남이 없고, 반쓰기 공간은 빠졌고, 남의 키는 넘친다`, async () => {
    const gaps = async (s: AccessScenario, e: KeyExpect) => { const r = await make(s).whoami(); if (!r?.ok) throw new Error("답 없음"); return keyShapeGaps(keyWants(e), r.key); };
    expect(await gaps("맞는키", EXPECTS[0]!)).toEqual({ missing: [], extra: [] });
    expect((await gaps("공간반쓰기", EXPECTS[0]!)).missing).toEqual(["제품 공간(제품) 쓰기"]);
    expect((await gaps("남의키", EXPECTS[1]!)).extra).toEqual(["남 캘린더 쓰기", "남 쓰기"]);
  });
}
