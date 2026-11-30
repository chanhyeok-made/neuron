/**
 * 쓰임새: 루틴(domain/routine). 선언 routines의 한 칸대로 전화 깨움을 맞추고(다르면 다시 건다), 그 대화의 깨움·결과 글로 볼 범위와 돈 횟수를 낸다.
 * 깨움이 곧 띄우기다: 때가 되면 전화망이 그 대화에 깨움 글을 쓰고, dna 번호의 자리가 이 저장소의 세션을 띄운다
 * @intent principle:meta.measure@3 principle:meta.one-source@3 principle:data.fail-loudly@1
 */
import { renderRoutine, routinesProblems, routineTally, routineWakeId, routineWakeNote, routineWakeOf, wakeMatches, type RoutineDecl } from "../domain/routine";
import type { NoPhone, RoutinePhone } from "../ports";

export type RoutinePorts = { phone: RoutinePhone | NoPhone; now(): number };
type Out = { ok: boolean; lines: string[] };

const noPhone = (n: NoPhone) => `깨움을 걸 전화기가 없어요(${n.missing}): 자리가 띄운 세션에서 돌려요`;

export async function runRoutine(p: RoutinePorts, routines: Readonly<Record<string, RoutineDecl>> | undefined, name: string | undefined, project: string, cli: string): Promise<Out> {
  const names = Object.keys(routines ?? {});
  const decl = name ? routines?.[name] : undefined;
  if (!name || !decl) return { ok: false, lines: [`${name ? `선언의 routines에 ${name}이 없어요` : "루틴 이름을 줘요"}(있는 것: ${names.join(", ") || "없음"}). 더하려면 routines.<이름>에 { conv: <깨울 대화 id>, at: "10:47+09:00", method: <방법 원천 문서 id> }를 적어요`] };
  const bad = routinesProblems({ [name]: decl });
  if (bad.length) return { ok: false, lines: bad };
  if ("missing" in p.phone) return { ok: false, lines: [noPhone(p.phone)] };
  const now = p.now();
  const want = routineWakeOf(name, decl, now, routineWakeNote(project, name, cli));
  const [wakes, conv] = await Promise.all([p.phone.wakes(), p.phone.messages(decl.conv)]);
  if (!wakes.ok) return { ok: false, lines: [wakes.error] };
  if (!conv.ok) return { ok: false, lines: [conv.error] };
  const set = !wakeMatches(wakes.wakes.find((w) => w.id === routineWakeId(name)), want);
  if (set) {
    const r = await p.phone.wake(want);
    if (!r.ok) return { ok: false, lines: [r.error] };
  }
  return { ok: true, lines: [renderRoutine({ name, decl, wake: want, set, tally: routineTally(name, decl, conv.messages, p.phone.self, now) })] };
}
