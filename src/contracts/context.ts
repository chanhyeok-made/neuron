/**
 * 맥락(concept:context)의 계약(순수, 모양만): 대화하면서 저절로 쌓이는 일화 줄이다("언제·누구와·무엇을·어떻게 끝났나").
 * 기억(concept:memory, contracts/memory.ts)과 나눈다: 기억은 고른 사실이라 참·대체·묶음을 관리하고 늘 다 싣지만,
 * 맥락은 끝 훅(장치)만 쓰고, 참·거짓을 관리하지 않고, 최근 것부터 작은 상한과 기간 안에서만 싣는다. 지우지는 않는다.
 * 맥락이 기억이 되는 길은 올리기(모델·사람이 기억으로 적거나 꿈꾸기가 제안) 하나다: 이 계약에는 기억에 쓰는 길이 없다.
 * 상한·기간은 처음 값이다(고른 까닭은 원천 개념 행)
 * @intent concept:memory@1 concept:context@1 principle:data.no-loss@2 principle:code.server-judges@3
 */
import { dayAfter } from "./memory";

/** 맥락 줄 행의 종류(기억 행 memory와 다른 종류라 기억 색인·수명·들이기에 섞이지 않는다). 범위는 짝인 기억 책 id다 */
export const CONTEXT_KIND = "memory-context";
/** 세션을 열 때 싣는 맥락의 상한(글자) */
export const CONTEXT_MAX = 1_500;
/** 이보다 오래된 맥락은 싣지 않는다(일) */
export const CONTEXT_DAYS = 30;
/** 맥락 한 줄의 상한(글자) */
export const CONTEXT_LINE_MAX = 300;

/** 맥락 줄 하나: 적은 때(ISO 시각)와 글 */
export type ContextLine = { id: string; at: string; line: string };

/** 싣는 맥락: 최근 것부터 상한까지. hidden은 기간 안이지만 상한에 걸려 싣지 않은 줄 수, old는 기간이 지나 싣지 않은 줄 수 */
export type RecentContext = { text: string; shown: number; hidden: number; old: number };

/**
 * 시작 훅이 싣는 "최근 맥락"(순수): now에서 CONTEXT_DAYS 안의 줄을 최근 것부터, 줄마다 `- 날짜 글`로, 합이 CONTEXT_MAX를 넘기 전까지.
 * 맨 처음 줄 하나가 상한보다 길 수는 없다(줄 상한 < 실을 상한)
 */
export function recentContext(lines: readonly ContextLine[], now: string, max = CONTEXT_MAX, days = CONTEXT_DAYS): RecentContext {
  const from = dayAfter(now.slice(0, 10), -days) + now.slice(10);
  const fresh = lines.filter((l) => l.at >= from).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  const out: string[] = [];
  let size = 0;
  for (const l of fresh) {
    const s = `- ${l.at.slice(0, 10)} ${l.line}`;
    if (size + s.length + (out.length ? 1 : 0) > max) break;
    out.push(s);
    size += s.length + (out.length > 1 ? 1 : 0);
  }
  return { text: out.join("\n"), shown: out.length, hidden: fresh.length - out.length, old: lines.length - fresh.length };
}

/** 맥락 한 줄의 모양 판정(쓰기 전): 막으면 까닭, 받으면 null */
export function contextLineProblem(line: string): string | null {
  const l = line.trim();
  if (!l || /\n/.test(l)) return "맥락은 빈칸이 아닌 한 줄이에요";
  if (l.length > CONTEXT_LINE_MAX) return `맥락 한 줄은 ${CONTEXT_LINE_MAX}자까지예요`;
  return null;
}
