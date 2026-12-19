/**
 * 검사 문 하나(순수): 모든 검사·층·할 것의 지적(contracts/layer의 Finding 한 모양)을 오늘로 한 번 거르고, 막을지를 정한다.
 * check와 재기(막은 횟수)가 모두 이 결과를 받는다(구성도 문서 14df4ee6 7절 4a).
 * 새 판의 검사가 엄격해지면 그 검사의 지적은 엄격해진 날부터 GRACE_DAYS 동안 알리기만 한다: CI·세션이 늘 최신 판으로 돌아서(0.192.0)
 * 새 판이 나오자마자 쓰는 저장소의 모든 PR이 막히지 않게. 빚은 사실(엄격해진 날·오늘)에서 계산하고 저장하지 않는다(설계 문서 d6f7e995)
 * @intent principle:code.one-implementation@1 rule:dna.checks-guard@1 principle:data.facts-only@3
 */
import type { Finding } from "../../contracts/layer";

/** 예전 기준선 파일(빚을 저장하던 곳): apply가 걷는다 */
export const OLD_BASELINE_FILE = ".dna/baseline.json";
/** 엄격해진 검사의 유예: 이 날수가 지나면 막는다(유예이지 면제가 아니다) */
export const GRACE_DAYS = 14;
/**
 * 엄격해진 검사: 지적 key의 앞말 → 엄격해진 날(YYYY-MM-DD). 검사를 새로 두거나 엄격하게 고치면 여기 한 줄을 더한다.
 * 유예가 끝난 줄은 지워도 같다(시험이 오래된 줄을 알린다)
 */
export const STRICTER: Readonly<Record<string, string>> = {
  "refs:": "2026-11-07",
  "parts:": "2026-11-09",
  "selftest:": "2026-11-09",
  // 0.627.0이 제안함을 다른 자리로 옮겨 이식한 저장소 키에 그 자리 넣기가 빠졌다: 키를 다시 받는 동안 알리기만 한다(modules/intent keyGapKey)
  "key:제안함:": "2026-12-19",
};

/** 두 날(YYYY-MM-DD) 사이 날수(순수) */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
/** 그 key가 걸린 엄격해진 날(가장 긴 앞말) */
export function stricterSince(key: string | undefined, table: Readonly<Record<string, string>> = STRICTER): string | undefined {
  if (!key) return undefined;
  const hit = Object.keys(table).filter((p) => key.startsWith(p)).sort((a, z) => z.length - a.length)[0];
  return hit ? table[hit] : undefined;
}

export type Gated = {
  /** 받은 지적을 같은 차례로 거른 것(유예 안의 오류는 note로) */
  findings: Finding[];
  /** error가 하나라도 있으면 막는다 */
  blocks: boolean;
};

/**
 * 유예 안의 지적 앞말: 어느 조직이 읽어도 뜻이 서게 "dna가 언제 더한 검사이고 언제부터 막나"를 날로 적는다.
 * "<날>부터, N일 남음"은 그 판 전부터 쓰던 저장소에만 뜻이 있어, 오늘 세운 새 조직 저장소에는 무엇이 남았는지 알 수 없었다(조정 대화 6480ba3499862d705631 차례 17의 60)
 */
export const graceSay = (since: string): string => `새 검사(dna가 ${since}에 더한 검사라 ${blocksFrom(since)}부터 막고, 그 전까지는 알리기만 해요)`;
/** 유예가 끝나 막기 시작하는 날(YYYY-MM-DD): 엄격해진 날 + GRACE_DAYS + 1 */
export const blocksFrom = (since: string): string => dayOf(Math.round(Date.parse(`${since}T00:00:00Z`) / 86400000) + GRACE_DAYS + 1);
/** 1970-01-01부터 센 날수 → YYYY-MM-DD(순수, 그레고리력 UTC: 날수에서 해·달·날을 바로 셈한다) */
function dayOf(days: number): string {
  const z = days + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1, m = mp < 10 ? mp + 3 : mp - 9, y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function gate(findings: readonly Finding[], today: string, table: Readonly<Record<string, string>> = STRICTER): Gated {
  const all = findings.map((f): Finding => {
    const since = f.level === "error" ? stricterSince(f.key, table) : undefined;
    if (!since) return f;
    const left = GRACE_DAYS - daysBetween(since, today);
    return left >= 0 ? { ...f, level: "note", say: `${graceSay(since)}: ${f.say}` } : f;
  });
  return { findings: all, blocks: all.some((f) => f.level === "error") };
}
