/**
 * 셸 명령 글 짓기(순수): 바깥에서 온 값(파일 이름·경로)은 작은따옴표로 감싸 글자 그대로 넘긴다.
 * 큰따옴표(JSON.stringify)로 감싸면 `$(…)`·`` ` ``·`$x`가 풀려 돈다(review F25, 2026-11-15: 턴 끝 검사가 시험 파일 이름을 그렇게 붙였다).
 * 훅 스크립트에 글로 옮겨 싣는 함수라 이 파일 밖의 이름을 부르지 않는다
 * @intent principle:code.checked-at-boundary@1 principle:code.one-implementation@1
 */

/** 셸 작은따옴표로 감싸기 */
export function shq(s: string): string {
  return "'" + s.split("'").join("'\\''") + "'";
}

/** 선언한 명령(셸 글 그대로) 뒤에 값들을 하나씩 글자 그대로 붙인 명령 */
export function shellCommandOf(run: string, args: readonly string[]): string {
  return [run, ...args.map(shq)].join(" ");
}
