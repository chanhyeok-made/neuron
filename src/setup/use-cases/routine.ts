/**
 * 쓰임새: 루틴(domain/routine). 이 번호에 걸린 전화 깨움(dna-<이름>)을 읽고, 그 대화의 깨움·결과 글로 볼 범위와 돈 횟수를 낸다.
 * 깨움이 곧 띄우기이자 정본이다: 대화·때·간격·방법은 깨움에만 있고, 바꾸거나 더하는 것은 전화기의 wake가 한다(같은 id면 하나로 남는다). 여기서는 걸지 않는다
 * @intent principle:meta.measure@3 principle:meta.one-source@3 principle:data.fail-loudly@1
 */
import { renderRoutine, routineNames, routineTally, routineWakeId } from "../domain/routine";
import type { NoPhone, RoutinePhone } from "../ports";

export type RoutinePorts = { phone: RoutinePhone | NoPhone; now(): number };
type Out = { ok: boolean; lines: string[] };

export async function runRoutine(p: RoutinePorts, name: string | undefined): Promise<Out> {
  if ("missing" in p.phone) return { ok: false, lines: [`깨움을 읽을 전화기가 없어요(${p.phone.missing}): 자리가 띄운 세션에서 돌려요`] };
  const wakes = await p.phone.wakes();
  if (!wakes.ok) return { ok: false, lines: [wakes.error] };
  const wake = name ? wakes.wakes.find((w) => w.id === routineWakeId(name)) : undefined;
  if (!name || !wake) {
    return { ok: false, lines: [`${name ? `이 번호에 깨움 ${routineWakeId(name)}이 없어요` : "루틴 이름을 줘요"}(있는 것: ${routineNames(wakes.wakes).join(", ") || "없음"}). 더하려면 전화기의 wake로 id=dna-<이름>, everyHours, note(방법 문서 id)를 걸어요`] };
  }
  if (wake.everyHours === null) return { ok: false, lines: [`깨움 ${wake.id}은 한 번짜리라 루틴이 아니에요: everyHours를 줘서 다시 걸어요`] };
  const conv = await p.phone.messages(wake.conv);
  if (!conv.ok) return { ok: false, lines: [conv.error] };
  const routine = { ...wake, everyHours: wake.everyHours };
  return { ok: true, lines: [renderRoutine({ name, wake: routine, tally: routineTally(routine, conv.messages, p.phone.self, p.now()) })] };
}
