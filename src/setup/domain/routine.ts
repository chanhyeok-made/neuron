/**
 * 루틴(순수): 사람이 시키지 않아도 정해진 때에 도는 일. 전화망의 되풀이 깨움 하나(id dna-<이름>)가 곧 루틴이고, 그 대화·때·간격·방법의 정본이다.
 * 이 층은 그 대화의 글(깨움·결과)에서 볼 범위와 돈 횟수를 계산한다. 무엇을 하나는 깨움 글(note)이 가리키는 방법 문서가 정하고, 이 층은 모른다.
 * 돌았는지·끝냈는지는 그 대화의 깨움 글과 이 번호의 결과 글이 정본이다: 따로 저장하지 않고 읽을 때마다 센다.
 * 2026-12-27: 선언 routines의 칸이 깨움과 같은 사실을 두 번 적고 있어 걷었다(저장소에 선언을 두지 않는 자리, 대화 541f668c652b1c260997)
 * @intent principle:meta.measure@3 principle:meta.one-source@3 principle:data.facts-only@3 principle:data.fail-loudly@1 principle:meta.check-over-memory@2
 */

/** 걸려 있는 깨움(전화망 wakes의 한 줄에서 쓰는 칸): everyHours가 null이면 한 번짜리 */
export type WakeNow = { id: string; conv: string; everyHours: number | null; note: string; next: string | null };
/** 되풀이 깨움 = 루틴 */
export type Routine = WakeNow & { everyHours: number };

/** 돈 횟수를 세는 기간 */
export const ROUTINE_TALLY_DAYS = 7;
const WAKE_PREFIX = "dna-";
/** 깨움 id(이 번호 안에서 하나): 다시 걸면 하나로 남는다 */
export const routineWakeId = (name: string) => `${WAKE_PREFIX}${name}`;
/** 걸린 깨움 가운데 루틴의 이름들 */
export const routineNames = (wakes: readonly WakeNow[]) => wakes.filter((w) => w.id.startsWith(WAKE_PREFIX) && w.everyHours !== null).map((w) => w.id.slice(WAKE_PREFIX.length));
/** 볼 범위의 가장 이른 때: 간격 두 번(하루마다면 이틀). 그보다 오래된 흔적은 이미 낡았다(2026-11-09) */
export const lookbackHours = (r: Pick<Routine, "everyHours">) => 2 * r.everyHours;

/** UTC ms → ISO(…Z, 밀리초까지): 순수 층은 시계·Date를 부르지 않아 날짜를 셈으로 푼다(그레고리력, 1970년 뒤) */
export function isoOf(ms: number): string {
  const days = Math.floor(ms / 86_400_000);
  const rest = ms - days * 86_400_000;
  // 날 수 → 연·월·일(civil_from_days)
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mo = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (mo <= 2 ? 1 : 0);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${y}-${p(mo)}-${p(d)}T${p(Math.floor(rest / 3_600_000))}:${p(Math.floor(rest / 60_000) % 60)}:${p(Math.floor(rest / 1000) % 60)}.${p(rest % 1000, 3)}Z`;
}

/** 대화의 글(쓰는 칸만): wake는 깨움이 쓴 글의 깨움 id, outcome은 결과 글의 끝남 */
export type RoutineMessage = { seq: number; from: string; kind: string; at: string; wake?: string; outcome?: string };

export type RoutineTally = {
  /** 볼 범위의 시작(ISO): 지난 끝낸 결과 뒤, 그러나 lookbackHours보다 앞서지 않는다 */
  since: string;
  /** since가 지난 결과에서 왔으면 그 글의 차례 */
  lastDone?: { seq: number; at: string };
  /** ROUTINE_TALLY_DAYS(간격이 더 길면 간격 네 번) 안의 깨움 수와 그 뒤 다음 깨움 전에 끝낸(outcome done) 결과가 있었던 수 */
  woke: number;
  done: number;
  /** 끝낸 결과가 없는 깨움의 때(ISO) */
  missed: string[];
};

/** 대화의 글에서 볼 범위와 돈 횟수를 센다(self: 이 번호) */
export function routineTally(r: Pick<Routine, "id" | "everyHours">, messages: readonly RoutineMessage[], self: string, now: number): RoutineTally {
  const sorted = [...messages].sort((a, b) => a.seq - b.seq);
  const isDone = (m: RoutineMessage) => m.from === self && m.kind === "result" && m.outcome === "done";
  const lastDone = [...sorted].reverse().find(isDone);
  const floor = now - lookbackHours(r) * 3_600_000;
  const since = lastDone && Date.parse(lastDone.at) > floor ? lastDone.at : isoOf(floor);
  const from = now - Math.max(ROUTINE_TALLY_DAYS * 24, 4 * r.everyHours) * 3_600_000;
  const wakes = sorted.filter((m) => m.wake === r.id);
  let woke = 0;
  let done = 0;
  const missed: string[] = [];
  wakes.forEach((w, i) => {
    if (Date.parse(w.at) < from) return;
    woke++;
    const until = wakes[i + 1]?.seq ?? Infinity;
    if (sorted.some((m) => m.seq > w.seq && m.seq < until && isDone(m))) done++;
    else if (i + 1 < wakes.length) missed.push(w.at); // 마지막 깨움은 지금 도는 중일 수 있어 빼먹음으로 세지 않는다
  });
  return { since, ...(lastDone && since === lastDone.at ? { lastDone: { seq: lastDone.seq, at: lastDone.at } } : {}), woke, done, missed };
}

/** 루틴 세션이 받는 글 */
export function renderRoutine(o: { name: string; wake: Routine; tally: RoutineTally }): string {
  const { name, wake, tally } = o;
  const back = lookbackHours(wake);
  return [
    `루틴 ${name}(깨움 ${wake.id}, 대화 ${wake.conv})`,
    `- 때: ${wake.everyHours}시간마다, 다음 ${wake.next ?? "모름"}`,
    `- 볼 범위: ${tally.since} 뒤${tally.lastDone ? `(지난 결과 이 대화 차례 ${tally.lastDone.seq})` : `(이 대화에 ${back}시간 안의 끝낸 결과가 없어 ${back}시간 전부터)`}`,
    `- 지난 깨움 ${tally.woke}번, 끝낸 것 ${tally.done}번${tally.missed.length ? `(끝낸 결과가 없는 깨움: ${tally.missed.join(", ")})` : ""}`,
    `- 방법(깨움 글): ${wake.note}`,
    `- 끝나면: 대화 ${wake.conv}에 kind=result, outcome=done으로 방법 문서가 말한 것을 짧게 남겨요. 그 글이 다음 볼 범위의 시작이에요(못 끝내면 not_done과 남은 것)`,
  ].join("\n");
}
