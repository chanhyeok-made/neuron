import type { KeySinkPlace } from "../../frame";
/**
 * 키 받는 곳의 자리 구현 하나: 자리(seat)가 띄운 세션에 받는 명령을 env로 준다(계약 모양은 setup/domain/key-sink).
 * 이름은 자리와 맞춘 값이라 바꾸지 않는다: 바꾸면 자리가 먼저 알아야 한다(전화 대화 89796e1b8b6f6faa63ca 차례 3, 조정 대화 db1ba94f22412fb1663d 차례 28)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */

export const SEAT_KEY_SINK: KeySinkPlace = { env: "MB_KEY_SINK" };
