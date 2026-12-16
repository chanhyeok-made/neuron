/**
 * 메모리 책 읽기·쓰기 판정(순수): 범위 열쇠는 제 범위의 책만, 번호 책(`number:<번호>.<이름>`)은 그 번호의 확인표와 조직 서비스 열쇠만.
 * 번호 책은 한 번호가 여러 책(예: 상대마다 하나)을 따로 쌓는 자리다: 책을 고르는 쪽(자리)이 번호와 이름을 정하고, 다른 번호의 책에는 닿지 않는다.
 * @intent principle:code.server-judges@1
 */
import type { Caller } from "./shapes";

export const NUMBER_BOOK_PREFIX = "number:";
/** 번호 책 id: number:<16자리 번호>.<이름(소문자·숫자·.-)> */
export const NUMBER_BOOK = /^number:([0-9a-f]{16})\.([a-z0-9][a-z0-9.-]*)$/;

/** 막으면 까닭, 받으면 null */
export function memoryAccess(c: Caller, book: string): string | null {
  if (c.scope !== undefined && c.scope !== book) return "범위 열쇠는 제 범위의 책만 읽고 써요";
  if (!book.startsWith(NUMBER_BOOK_PREFIX)) return null;
  const m = NUMBER_BOOK.exec(book);
  if (!m) return "번호 책 id 모양이 아니에요: number:<번호>.<이름>";
  const service = c.who === undefined && c.scope === undefined && c.number === undefined;
  return service || c.number === m[1] ? null : "번호 책은 그 번호만 읽고 써요";
}

export const isNumberBook = (book: string) => NUMBER_BOOK.test(book);
