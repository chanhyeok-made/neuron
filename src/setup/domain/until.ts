/**
 * 지울 날 표시(순수): 남겨 둔 옛 가지·임시 길에 단 `@until <YYYY-MM-DD> <걷을 것·까닭>` 주석. 그날이 지나면 check가 막는다(그날까지는 지나간다).
 * "~이 서면 끈다"처럼 끝 날짜 없는 길은 잊힌다: 날짜를 적고, 그날을 검사가 기억한다(2026-11-17 조정 점검, 전화 대화 5521c41f0db78a3e8466).
 * 표시의 모양은 neuron을 쓰는 모든 저장소의 계약이다: 바꾸면 판을 올리고 옛 모양을 같이 읽는다.
 * - `@until` 바로 뒤 낱말이 숫자로 시작해야 표시다(설명 글의 `@until <날짜>`는 표시가 아니다). 숫자로 시작하는데 YYYY-MM-DD가 아니면 막는다(짐작하지 않는다).
 * - 날짜 뒤에 걷을 것(까닭)이 있어야 한다: 그날 막혔을 때 무엇을 볼지 알게.
 * - 더 둘 까닭이 생기면 날짜를 미루고 까닭을 고친다(미룬 것은 diff에 남는다).
 * 막는 것만 딱 갈린다(날짜가 지났나, 모양이 맞나). 남은 날이 적으면 알리기만 한다
 * @intent principle:meta.check-over-memory@2 principle:code.decisive-checks@1 principle:data.fail-loudly@1
 */
import type { FindingBody } from "../../contracts/layer";
import { daysBetween } from "./gate";
import { PLACE_DIRS } from "../../contracts/place";

/** 표시 글자(계약) */
export const UNTIL_TAG = "@until";
/** 지울 날이 이만큼 남으면 알린다(막지 않는다) */
export const UNTIL_WARN_DAYS = 14;
/** 표시를 찾는 파일: 주석을 쓰는 코드·설정 글(설명 문서 .md는 표시를 설명할 뿐이라 보지 않는다) */
const SCANNED = /\.(?:[cm]?[jt]sx?|swift|kts?|java|py|rb|go|rs|sh|ya?ml|toml|c|h|cc|cpp|m|mm|cs|php|sql|gradle)$/;
/** neuron이 만드는 자리(자리 폴더 .neuron/·옛 .dna/)는 저장소 글이 아니다. 꾸러미·빌드는 목록이 이미 뺀다 */
const SKIP = new RegExp(`(?:^|/)(?:${[...PLACE_DIRS.map((d) => d.replace(".", "\\.")), "node_modules", "dist", "build", "\\.next"].join("|")})/`);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type UntilMark = { path: string; line: number; date: string; why: string };
export type UntilProblem = { path: string; line: number; say: string };

/** 있는 날인가(2026-02-30은 아니다): 달마다 날수를 센다 */
function validDate(d: string): boolean {
  if (!DATE.test(d)) return false;
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return !!days && day >= 1 && day <= days;
}

/** 파일 하나의 표시와 모양이 틀린 표시 */
export function untilIn(path: string, text: string): { marks: UntilMark[]; problems: UntilProblem[] } {
  const marks: UntilMark[] = [];
  const problems: UntilProblem[] = [];
  const re = new RegExp(`${UNTIL_TAG}\\s+(\\d\\S*)(.*)$`);
  text.split("\n").forEach((l, i) => {
    const m = re.exec(l);
    if (!m) return;
    const date = m[1]!;
    const why = m[2]!.replace(/\*\/.*$/, "").replace(/-->.*$/, "").trim();
    const line = i + 1;
    if (!validDate(date)) problems.push({ path, line, say: `${UNTIL_TAG} 뒤 "${date}"가 날짜(YYYY-MM-DD)가 아니에요` });
    else if (!why) problems.push({ path, line, say: `${UNTIL_TAG} ${date} 뒤에 걷을 것(까닭)이 없어요` });
    else marks.push({ path, line, date, why });
  });
  return { marks, problems };
}

/** 자리 전체의 표시(보는 파일만 읽는다) */
export function untilMarks(paths: readonly string[], read: (path: string) => string | null): { marks: UntilMark[]; problems: UntilProblem[] } {
  const each = paths.filter((p) => SCANNED.test(p) && !SKIP.test(p)).flatMap((p) => { const t = read(p); return t === null ? [] : [untilIn(p, t)]; });
  return { marks: each.flatMap((x) => x.marks), problems: each.flatMap((x) => x.problems) };
}

const RULE = "principle:meta.check-over-memory";
/** 표시 → 지적: 지난 날(그날 다음 날부터)과 틀린 모양은 막고, 남은 날이 적으면 알린다 */
export function untilFindings(found: { marks: readonly UntilMark[]; problems: readonly UntilProblem[] }, today: string): FindingBody[] {
  const at = (x: { path: string; line: number }) => `${x.path}:${x.line}`;
  return [
    ...found.problems.map((x): FindingBody => ({ level: "error", say: `${at(x)}: ${x.say}`, fix: `\`${UNTIL_TAG} <YYYY-MM-DD> <걷을 것>\` 모양으로 적어요`, rule: RULE, key: `until:${at(x)}` })),
    ...found.marks.flatMap((x): FindingBody[] => {
      const left = daysBetween(today, x.date);
      if (left < 0) return [{ level: "error", say: `${at(x)}: 지울 날(${x.date})이 지났어요: ${x.why}`, fix: "걷어요. 더 둘 까닭이 생겼으면 날짜를 미루고 까닭을 고쳐요", rule: RULE, key: `until:${at(x)}` }];
      if (left <= UNTIL_WARN_DAYS) return [{ level: "note", say: `${at(x)}: 지울 날(${x.date})까지 ${left}일 남았어요: ${x.why}`, rule: RULE, key: `until:${at(x)}` }];
      return [];
    }),
  ];
}
