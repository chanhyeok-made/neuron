/**
 * 선언 표(열쇠 → 값의 맨 객체)를 바깥에서 온 열쇠로 묻는 한 곳(순수). 표가 제 것으로 가진 열쇠만 찾는다:
 * `in`이나 `표[열쇠]`는 물려받은 이름(constructor·toString·__proto__)도 "있다"고 해, 모르는 종류를 아는 종류로 받거나 함수를 값으로 썼다(review F8~F14).
 * 스스로 완결된 함수다: 훅 스크립트에도 글로 옮겨 싣는다. 스크립트에 옮겨지는 함수 안(checkEvent 등)은 가져온 이름을 부를 수 없어 같은 일을 `Object.hasOwn`으로 바로 한다
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:code.one-implementation@1
 */

/** 표가 그 열쇠를 제 것으로 가졌나(열쇠가 글이 아니면 아니다) */
export function hasOwnKey<T extends object>(table: T, key: unknown): key is keyof T & string {
  return typeof key === "string" && Object.hasOwn(table, key);
}

/** 표가 제 것으로 가진 열쇠의 값, 아니면 undefined */
export function ownOf<V>(table: Readonly<Record<string, V>>, key: unknown): V | undefined {
  return typeof key === "string" && Object.hasOwn(table, key) ? table[key] : undefined;
}
