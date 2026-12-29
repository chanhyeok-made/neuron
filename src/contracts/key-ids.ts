/**
 * 키 이름 계약(순수, 세션을 띄우는 쪽의 이름을 모른다): 띄운 쪽이 세션에 진짜 키 대신 시도마다 새 표를 넣을 때, 표마다 "시도를 넘어 같은 이름"을 알려 주는 모양.
 * 띄운 쪽은 환경 변수 KEY_IDS_ENV에 JSON 객체 하나를 준다: 칸 이름은 세션이 받은 키 값(표), 값은 그 표 뒤의 진짜 키와 진짜 원천을 가리키는 이름이다.
 * 띄운 쪽은 약속한다: 같은 이름 ⇔ 같은 진짜 원천의 같은 진짜 키(권한이 같다). 이름에는 진짜 키 값을 그대로 넣지 않는다(해시나 금고 항목 이름 같은 것).
 * neuron은 이 이름을 기기에 남는 것(원천 사본 자리)을 가르는 데만 쓴다: 시도마다 바뀌는 창구 주소·표로 가르면 시도마다 새 자리가 되어 지난 사본이 늘 없다.
 * 이름이 없거나 JSON이 아니면 지금처럼 키 값으로 가른다(사본을 못 나눌 뿐, 다른 권한이 사본을 받지 않는다: rule:neuron.key-no-fallback).
 * 띄우기 앞 걸음(requires·prepare·install-hooks)을 진짜 키로 돌릴 때도 같은 환경 변수에 그 진짜 키 값 → 세션과 같은 이름을 준다(이름이 같으면 표든 진짜 키든 한 자리다).
 * 앞 걸음에만 이름이 없으면 그 걸음은 키 값으로 가른 다른 자리에 사본을 두어, 몇 초 뒤 세션 시작 훅이 같은 문서를 원천에서 다시 읽는다
 * (2026-11-25 자리 기록: 시작 훅이 원천을 약 40번 읽어 6~14초, 같은 자리에 사본이 있으면 약 1초. 전화 대화 56be89deb4e207daa3f5 차례 1).
 * 부탁: 2026-11-13 전화 대화 f2601768f9659125f5a4 차례 8~10(시작 훅 증거가 빠진 시도: 프로젝트 목록 429에 기댈 사본이 없었다).
 * @intent principle:data.fixed-ids@1 principle:code.ports-adapters@1
 */

/** 띄운 쪽이 키 값(표)마다 시도를 넘어 같은 이름을 주는 환경 변수(JSON 객체 { "<키 값>": "<이름>" }) */
export const KEY_IDS_ENV = "NEURON_KEY_IDS";

/** 이 키 값의 시도를 넘어 같은 이름(없으면 null): 환경 변수가 없거나, JSON 객체가 아니거나, 그 키의 이름이 빈 문자열이 아닌 글이 아니면 null */
export function keyIdOf(env: Readonly<Record<string, string | undefined>>, key: string): string | null {
  const raw = env[KEY_IDS_ENV];
  if (!raw || !key) return null;
  let map: unknown;
  try { map = JSON.parse(raw); } catch { return null; }
  if (!map || typeof map !== "object" || Array.isArray(map) || !Object.hasOwn(map, key)) return null;
  const id = (map as Record<string, unknown>)[key];
  return typeof id === "string" && id.trim() ? id : null;
}
