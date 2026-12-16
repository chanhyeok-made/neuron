/**
 * 메모리 책 읽기·쓰기 판정(순수): 범위 열쇠는 제 범위의 책만, 번호 책(`number:<번호>.<대화>`)은 그 번호·그 대화로 좁힌 확인표와 조직 서비스 열쇠만.
 * 번호 책은 한 번호가 대화(상대)마다 따로 쌓는 기억이다: 같은 번호라도 번호 단위 표(conv 없음)나 다른 대화의 표로는 닿지 않는다.
 * 대화로 좁힌 표는 자리만 받는다(세션의 확인표 창구는 conv를 넘기지 않는다): 같은 번호의 다른 세션이 다른 사람의 기억을 읽지 못하게 하는 경계가 여기다.
 * @intent principle:code.server-judges@1
 */
import type { Caller } from "./shapes";

export const NUMBER_BOOK_PREFIX = "number:";
/** 번호 책 id: number:<16자리 번호>.<20자리 대화 id> */
export const NUMBER_BOOK = /^number:([0-9a-f]{16})\.([0-9a-f]{20})$/;

/** 막으면 까닭, 받으면 null */
export function memoryAccess(c: Caller, book: string): string | null {
  if (c.scope !== undefined && c.scope !== book) return "범위 열쇠는 제 범위의 책만 읽고 써요";
  if (!book.startsWith(NUMBER_BOOK_PREFIX)) return null;
  const m = NUMBER_BOOK.exec(book);
  if (!m) return "번호 책 id 모양이 아니에요: number:<번호>.<대화 id>";
  const service = c.who === undefined && c.scope === undefined && c.number === undefined;
  if (service) return null;
  if (c.number !== m[1]) return "번호 책은 그 번호만 읽고 써요";
  return c.conv === m[2] ? null : "번호 책은 그 대화로 좁힌 확인표(conv)만 읽고 써요";
}

export const isNumberBook = (book: string) => NUMBER_BOOK.test(book);
