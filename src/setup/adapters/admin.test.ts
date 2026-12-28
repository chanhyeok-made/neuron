/**
 * 원천을 세우는 포트(SourceAdmin) 계약 시험: 같은 시나리오(__fixtures__/admin-contract.ts)를 어댑터마다 돌린다. 여기는 메모리 안 어댑터, 원천 구현은 그 구현 시험(admin.<종류>.test.ts)에서.
 * 새 원천은 자기 시험에서 같은 계약 본문을 불러 같은 계약을 지킨다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 rule:neuron.abstract-first@1
 */
import type { SourceAdmin } from "../domain/source-schema";
import { dna, sourceAdminContract, WORK } from "./__fixtures__/admin-contract";
import { memoryAdmin } from "./memory-source";

/** 메모리 안: 키 자신의 권한은 원천 종류를 모르는 키 모습으로 */
function memory(full: boolean): SourceAdmin {
  return memoryAdmin({
    work: [WORK],
    adds: [dna.proposals],
    issuer: {
      grants: full
        ? [{ ref: "*", can: ["read", "add", "write"] }, { ref: WORK.id, can: ["read", "write"] }, { ref: dna.proposals, can: ["read", "add"] }, { ref: dna.inbox, can: ["read", "add", "write"], doc: true }, { ref: dna.projects, can: ["read", "add", "write"], doc: true }]
        : [{ ref: WORK.id, can: ["read", "write"] }],
    },
  });
}

sourceAdminContract([["메모리", memory]]);
