/**
 * 셸 글에서 for 목록에 명령 바꿈($(…)·`…`)을 바로 쓴 줄(1부터). 그 꼴은 목록을 내는 명령이 실패해도 빈 목록으로 돌고 끝 코드가 0이라,
 * 할 일을 하나도 안 하고 초록으로 끝난다(2026-11-15 리뷰 F1: 새 판 깨우기가 저장소 목록을 못 받아도 성공). 목록은 먼저 변수에 받고 실패를 본다.
 * neuron이 만드는 워크플로·스크립트와 이 저장소가 손으로 둔 워크플로를 같은 판정으로 본다
 * @intent principle:meta.check-over-memory@2 principle:data.fail-loudly@1
 */
export function loopsOverCommand(text: string): number[] {
  return text.split("\n").flatMap((l, i) => (/\bfor\s+\w+\s+in\s+[^;]*(\$\(|`)/.test(l) && !/^\s*(#|\/\/|\*)/.test(l) ? [i + 1] : []));
}
