/**
 * 루틴(순수): 사람이 시키지 않아도 정해진 때에 도는 일. 언제·어디서 띄우나(선언 routines의 한 칸)를 전화망 깨움 하나로 옮기고,
 * 그 대화의 글(깨움·결과)에서 볼 범위와 돈 횟수를 계산한다. 무엇을 하나는 방법 원천 문서(method)가 정하고, 이 층은 모른다.
 * 돌았는지·끝냈는지는 그 대화의 깨움 글과 dna 번호의 결과 글이 정본이다: 따로 저장하지 않고 읽을 때마다 센다.
 * 2026-11-14: claude.ai 루틴이 dna 밖에 있어 도구로 못 바꾸고, 돌았는지가 dna에 남지 않았다(대화 e1668857a4ee184ff117 차례 1).
 * 같은 날 선반 돌보기가 둘째 루틴으로 와서 돌아보기 전용이던 선언을 이름 붙은 루틴으로 넓혔다(대화 3a48518d69fa5f5be7bd 차례 4)
 * @intent principle:meta.measure@3 principle:meta.one-source@3 principle:data.facts-only@3 principle:data.fail-loudly@1 principle:meta.check-over-memory@2
 */
import { isSourceRef } from "../../contracts/source";

/**
 * 선언 routines의 한 칸: conv 깨움이 걸릴 대화(dna 번호가 든 대화), at 때(HH:MM와 시간대, 예: "10:47+09:00"), everyHours 간격(기본 24),
 * weekday 시작 요일(0 일요일~6 토요일, at의 시간대로, 없으면 오늘), method 방법 원천 문서 id
 */
export type RoutineDecl = { conv: string; at: string; everyHours?: number; weekday?: number; method: string };

export const ROUTINE_EVERY_HOURS = 24;
/** 돈 횟수를 세는 기간 */
export const ROUTINE_TALLY_DAYS = 7;
/** 깨움 id(이 번호 안에서 하나): 다시 걸면 하나로 남는다 */
export const routineWakeId = (name: string) => `dna-${name}`;
/** 볼 범위의 가장 이른 때: 간격 두 번(하루마다면 이틀). 그보다 오래된 흔적은 이미 낡았다(2026-11-09) */
export const lookbackHours = (r: RoutineDecl) => 2 * (r.everyHours ?? ROUTINE_EVERY_HOURS);

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const AT = /^([01]\d|2[0-3]):([0-5]\d)(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const CONV = /^[A-Za-z0-9]{20}$/;

/** 선언 routines의 모양: 틀린 곳마다 한 줄 */
export function routinesProblems(rs: Readonly<Record<string, RoutineDecl>> | undefined): string[] {
  const out: string[] = [];
  for (const [name, r] of Object.entries(rs ?? {})) {
    const at = `routines.${name}`;
    if (!NAME.test(name)) out.push(`${at}: 루틴 이름은 소문자·숫자·하이픈이에요`);
    if (!CONV.test(r?.conv ?? "")) out.push(`${at}.conv는 깨움을 걸 전화 대화 id(20자리)예요(받은 것 ${JSON.stringify(r?.conv)})`);
    if (!AT.test(r?.at ?? "")) out.push(`${at}.at은 하루 안의 때와 시간대예요(예: "10:47+09:00", 받은 것 ${JSON.stringify(r?.at)})`);
    const h = r?.everyHours;
    if (h !== undefined && !(Number.isInteger(h) && h >= 1 && h <= 8760)) out.push(`${at}.everyHours는 1~8760 사이의 정수(시간)예요`);
    const w = r?.weekday;
    if (w !== undefined && !(Number.isInteger(w) && w >= 0 && w <= 6)) out.push(`${at}.weekday는 0(일요일)~6(토요일)이에요`);
    if (!isSourceRef(r?.method)) out.push(`${at}.method는 방법을 적은 원천 문서 id예요(받은 것 ${JSON.stringify(r?.method)})`);
  }
  return out;
}

/** at의 시간대를 분으로(Z는 0) */
function offsetMinutes(tz: string): number {
  if (tz === "Z") return 0;
  const sign = tz[0] === "-" ? -1 : 1;
  const [h, m] = tz.slice(1).split(":").map(Number);
  return sign * (h! * 60 + m!);
}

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

/** 다음에 깰 때(UTC ms): 오늘(weekday가 있으면 오늘이거나 그 앞의 그 요일, at의 시간대로) at에서 시작해 everyHours씩 더해 now 뒤의 첫 때 */
export function nextRoutineAt(r: RoutineDecl, now: number): number {
  const m = AT.exec(r.at);
  if (!m) throw new Error(`루틴 at 모양이 틀렸어요: ${r.at}`);
  const off = offsetMinutes(m[3]!) * 60_000;
  const days = Math.floor((now + off) / 86_400_000); // at의 시간대로 오늘(1970-01-01 목요일부터의 날 수)
  const back = r.weekday === undefined ? 0 : (((days + 4) % 7) - r.weekday + 7) % 7;
  let t = (days - back) * 86_400_000 + (Number(m[1]) * 60 + Number(m[2])) * 60_000 - off;
  const step = (r.everyHours ?? ROUTINE_EVERY_HOURS) * 3_600_000;
  while (t - step > now) t -= step;
  while (t <= now) t += step;
  return t;
}

/** 깬 세션이 할 일(깨움 글 본문): 방법은 명령이 낸다(여기 다시 적지 않는다) */
export const routineWakeNote = (project: string, name: string, cli: string) => `${project} 루틴 ${name} 차례예요. 이 저장소에서 \`${cli} routine ${name}\`부터 돌려 볼 범위와 방법을 받아요.`;

/** 걸 깨움(전화망 wake의 몸) */
export type RoutineWake = { id: string; conv: string; at: string; everyHours: number; note: string };
export function routineWakeOf(name: string, r: RoutineDecl, now: number, note: string): RoutineWake {
  return { id: routineWakeId(name), conv: r.conv, at: isoOf(nextRoutineAt(r, now)), everyHours: r.everyHours ?? ROUTINE_EVERY_HOURS, note };
}

/** 걸려 있는 깨움(전화망 wakes의 한 줄에서 쓰는 칸) */
export type WakeNow = { id: string; conv: string; everyHours: number | null; note: string; next: string | null };
/** 걸린 깨움이 선언대로면 다시 걸지 않는다(같은 대화·간격·글·다음 때) */
export function wakeMatches(w: WakeNow | undefined, want: RoutineWake): boolean {
  return !!w && w.conv === want.conv && w.everyHours === want.everyHours && w.note === want.note && !!w.next && Date.parse(w.next) === Date.parse(want.at);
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

/** 대화의 글에서 볼 범위와 돈 횟수를 센다(self: dna 번호) */
export function routineTally(name: string, r: RoutineDecl, messages: readonly RoutineMessage[], self: string, now: number): RoutineTally {
  const sorted = [...messages].sort((a, b) => a.seq - b.seq);
  const isDone = (m: RoutineMessage) => m.from === self && m.kind === "result" && m.outcome === "done";
  const lastDone = [...sorted].reverse().find(isDone);
  const floor = now - lookbackHours(r) * 3_600_000;
  const since = lastDone && Date.parse(lastDone.at) > floor ? lastDone.at : isoOf(floor);
  const from = now - Math.max(ROUTINE_TALLY_DAYS * 24, 4 * (r.everyHours ?? ROUTINE_EVERY_HOURS)) * 3_600_000;
  const id = routineWakeId(name);
  const wakes = sorted.filter((m) => m.wake === id);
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

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
/** 루틴 세션이 받는 글 */
export function renderRoutine(o: { name: string; decl: RoutineDecl; wake: RoutineWake; set: boolean; tally: RoutineTally }): string {
  const { name, decl, wake, set, tally } = o;
  const every = wake.everyHours === 24 ? "매일" : wake.everyHours === 168 && decl.weekday !== undefined ? `매주 ${WEEKDAYS[decl.weekday]}요일` : `${wake.everyHours}시간마다`;
  const back = lookbackHours(decl);
  return [
    `루틴 ${name}(선언 routines.${name}, 대화 ${decl.conv})`,
    `- 깨움 ${wake.id}: ${every} ${decl.at}, 다음 ${wake.at}(${set ? "선언대로 다시 걸었어요" : "선언대로 걸려 있어요"})`,
    `- 볼 범위: ${tally.since} 뒤${tally.lastDone ? `(지난 결과 이 대화 차례 ${tally.lastDone.seq})` : `(이 대화에 ${back}시간 안의 끝낸 결과가 없어 ${back}시간 전부터)`}`,
    `- 지난 깨움 ${tally.woke}번, 끝낸 것 ${tally.done}번${tally.missed.length ? `(끝낸 결과가 없는 깨움: ${tally.missed.join(", ")})` : ""}`,
    `- 방법: 원천 문서 ${decl.method}(읽는 것·하는 것·하지 않는 것·남길 것)를 읽고 따라요`,
    `- 끝나면: 대화 ${decl.conv}에 kind=result, outcome=done으로 방법 문서가 말한 것을 짧게 남겨요. 그 글이 다음 볼 범위의 시작이에요(못 끝내면 not_done과 남은 것)`,
  ].join("\n");
}
