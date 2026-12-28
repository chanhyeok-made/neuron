/**
 * 원천 키 포트(SourceAccess) 계약 시험: 같은 시나리오(__fixtures__/access-contract)를 어댑터마다 돌린다(메모리 안). 원천 구현은 자기 구현 시험에서 같은 계약을 부른다.
 * 바라는 권한(keyWants)은 neuron 부분 이름이고 원천 종류를 모른다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { memoryAccess } from "../../setup/adapters/memory-source";
import { kindName, keyProbeOf } from "../../__fixtures__/example-assembly";
import { accessContract, KEY_VIEWS } from "./__fixtures__/access-contract";

describe("원천 키 포트 계약", () => {
  accessContract("메모리", (s) => memoryAccess(KEY_VIEWS[s]));
  it("메모리: 원천이 키를 알려 주지 않으면 답이 없다", async () => {
    expect(await memoryAccess(undefined).whoami()).toBeUndefined();
  });
  it("키 묻는 길은 비우면 기본 종류, 모르는 종류는 멈춘다", () => {
    expect(keyProbeOf(undefined)).toBe(keyProbeOf(kindName(undefined)));
    expect(() => keyProbeOf("mysql")).toThrow(/원천 종류 mysql의 키 묻는 길이 이 판에 없어요/);
  });
});
