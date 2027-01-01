/**
 * 메모리 책 읽기·쓰기 판정(순수): 범위 열쇠는 제 범위의 책만, 번호 책은 그 번호의 확인표와 조직 서비스 열쇠만.
 * 번호 책은 두 모양이다. 상대 책(`number:<번호>.peer.<상대 번호>`)은 한 번호가 일대일 상대마다 쌓는 기억이라 대화가 바뀌어도 이어지고,
 * 그 상대를 peer로 실은 확인표만 닿는다. 대화 책(`number:<번호>.<대화>`)은 그 대화로 좁힌 표만 닿는다.
 * 같은 번호라도 번호 단위 표(conv 없음)나 다른 대화·다른 상대의 표로는 닿지 않는다.
 * 대화로 좁힌 표는 자리만 받는다(세션의 확인표 창구는 conv를 넘기지 않는다): 같은 번호의 다른 세션이 다른 사람의 기억을 읽지 못하게 하는 경계가 여기다.
 * @intent principle:code.server-judges@1
 */
import type { Caller } from "./shapes";

export const NUMBER_BOOK_PREFIX = "number:";
/**
 * 번호 책 id: number:<16자리 번호>.peer.<16자리 상대 번호> 또는 number:<16자리 번호>.<20자리 대화 id>
 * @until 2027-01-31 대화 책(number:<번호>.<대화>) 받기를 걷는다(Silo가 상대 책으로 옮긴 뒤, 행은 지우지 않는다)
 */
export const NUMBER_BOOK = /^number:([0-9a-f]{16})\.(?:peer\.([0-9a-f]{16})|([0-9a-f]{20}))$/;

/** 막으면 까닭, 받으면 null */
export function memoryAccess(c: Caller, book: string): string | null {
  if (c.scope !== undefined && c.scope !== book) return "범위 열쇠는 제 범위의 책만 읽고 써요";
  if (!book.startsWith(NUMBER_BOOK_PREFIX)) return null;
  const m = NUMBER_BOOK.exec(book);
  if (!m) return "번호 책 id 모양이 아니에요: number:<번호>.peer.<상대 번호> 또는 number:<번호>.<대화 id>";
  const service = c.who === undefined && c.scope === undefined && c.number === undefined;
  if (service) return null;
  if (c.number !== m[1]) return "번호 책은 그 번호만 읽고 써요";
  if (m[2] !== undefined) return c.peer === m[2] ? null : "상대 책은 그 상대를 실은 확인표(peer)만 읽고 써요";
  return c.conv === m[3] ? null : "번호 책은 그 대화로 좁힌 확인표(conv)만 읽고 써요";
}

export const isNumberBook = (book: string) => NUMBER_BOOK.test(book);

/**
 * 항목 하나가 번호 책에 속하면 그 책 id, 아니면 null. 범위(scope)가 번호 책이거나 id가 번호 책 id로 시작하면(책 머리·사실 행 `<책>:f-…`) 속한다.
 * 모양이 틀린 `number:`도 번호 책 자리로 세어(그대로 돌려 memoryAccess가 막게) 짐작으로 열어 두지 않는다
 */
const BOOK_HEAD = /^(number:[0-9a-f]{16}\.(?:peer\.[0-9a-f]{16}|[0-9a-f]{20}))(?::|$)/;
export function numberBookOf(id: string, scope: string | null | undefined): string | null {
  for (const v of [scope, id]) if (v?.startsWith(NUMBER_BOOK_PREFIX)) return BOOK_HEAD.exec(v)?.[1] ?? v;
  return null;
}

/**
 * 공용 항목 길(항목 읽기·쓰기·목록·색인·관계·그리기·내보내기·제안)의 판정 한 곳: 번호 책에 속한 항목은 그 책의 memoryAccess를 그대로 따른다.
 * 메모리 전용 길과 공용 길이 같은 행을 다루므로 같은 판정에서 나온다. 조직 서비스 열쇠는 모든 행에 닿는다(memoryAccess와 같다)
 * @intent principle:code.same-check@1 principle:code.server-judges@1
 */
export function itemAccess(c: Caller, id: string, scope: string | null | undefined): string | null {
  const book = numberBookOf(id, scope);
  if (book === null) return null;
  if (c.who === undefined && c.scope === undefined && c.number === undefined) return null;
  return memoryAccess(c, book);
}

/**
 * 한 행이 번호 책 경계를 넘나(쓰기 전 판정): 있던 범위와 쓸 범위가 다른 책이거나 책 안팎이면 까닭, 같으면 null.
 * 공용 행을 책으로 끌어오면 남의 눈에서 사라지고, 책 행을 밖으로 내면 대화 기억이 조직에 퍼진다. 기다리던 제안도 그 사이에 경계를 넘지 못하게 하는 한 곳이다
 * @intent principle:code.same-check@1 principle:data.no-loss@2
 */
export function bookMove(id: string, from: string | null | undefined, to: string | null | undefined): string | null {
  const a = numberBookOf(id, from), b = numberBookOf(id, to);
  return a === b ? null : `번호 책(대화 기억) 안팎으로 행을 옮기지 않아요: ${id} (${a ?? "책 밖"} → ${b ?? "책 밖"})`;
}

/**
 * 항목 하나를 쓸 수 있나(쓰기 전 판정 한 곳): 쓸 범위·있던 범위의 번호 책 판정과 책 경계를 본다. 막히면 까닭, 쓸 수 있으면 null.
 * 쓰기(putItemIn)와 쓸 수 있나 묻기(원천 요청의 space 답 writable)가 이 하나를 같이 쓴다. 범위를 말하지 않으면(to 없음) 있던 범위가 남는다
 * @intent principle:code.same-check@1 principle:data.no-loss@2
 */
export function writeRefusal(c: Caller, id: string, before: { scope: string | null } | null, to: string | null | undefined): string | null {
  const denied = itemAccess(c, id, to ?? null) ?? (before ? itemAccess(c, id, before.scope) : null);
  return denied ?? (before ? bookMove(id, before.scope, to ?? before.scope) : null);
}

/** 제안 몸이 건드리는 행 id(대상·초안·합칠 행). 올릴 곳(to)은 범위라 따로 본다 */
export function proposalIds(payload: Record<string, unknown>): string[] {
  const item = payload.item as { id?: unknown } | undefined;
  return [payload.id, item?.id, ...(Array.isArray(payload.from) ? payload.from : [])].filter((x): x is string => typeof x === "string");
}

/**
 * 볼 수 없는 번호 책에 닿는 제안의 몸은 id만 남긴다(승인자 예외): 수명 쓸기의 버리기 제안을 정책 승인자가 정하려면 어느 행인지(행 id·책 id·기한)는 알아야 하지만,
 * 그 행의 글·값은 그 대화로 좁힌 표만 본다
 */
export function payloadIdsOnly(payload: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ["id", "to", "from"]) if (k in payload) out[k] = payload[k];
  const item = payload.item as { id?: unknown; kind?: unknown } | undefined;
  if (item && typeof item === "object") out.item = { id: item.id, kind: item.kind };
  return out;
}

/** 주인 표시 칸(문서 몸): owner는 그 아래(부모 사슬) 항목의 주인 번호, open "add"는 남도 바로 아래에 새 행만 더할 수 있다는 뜻, open "closed"는 항목·원천 요청 길로는 누구도 바로 아래에 새 행을 두지 못한다는 뜻(읽기와 있던 행 고치기는 그대로, 기억 더하기와 승인된 제안은 이 표시를 보지 않는다), rowOwner는 행마다 그 행의 주인 번호를 적은 칸 이름(그 번호는 있던 자기 행을 고친다, 새 행과 남의 행은 그대로 막힌다) */
export const OWNER_MARK = "owner", OPEN_MARK = "open", OPEN_ADD = "add", OPEN_CLOSED = "closed", ROW_OWNER_MARK = "rowOwner";

/** 한 쓰기의 주인 자리(서버가 부모 사슬을 걸어 채운다): 있던 자리의 가장 가까운 주인(자기 포함), 쓸 자리의 가장 가까운 주인(부모부터), 쓸 자리 바로 위가 열어 둔 문인가, 같은 문서에 남는 있던 행이 제 칸에 적은 주인(rowOwner 표시, 없으면 null), 주인 표시를 바꾸나 */
export type OwnerAt = { isNew: boolean; beforeOwner: string | null; afterOwner: string | null; openAdd: boolean; rowOwner: string | null; markChanged: boolean };

/**
 * 프로젝트 단위 쓰기 판정(순수): 에이전트 확인표는 가장 가까운 주인이 다른 번호인 자리에 쓰지 못한다(있던 자리와 쓸 자리 둘 다).
 * 바로 위가 열어 둔 문(open add)이면 새 행만 더한다. 있던 행이 제 칸에 적은 주인(rowOwner)은 그 행을 고친다. 주인 표시(owner·open·rowOwner)는 사람과 조직 서비스 열쇠만 바꾼다(에이전트가 남의 자리를 제 것으로 만들지 못하게).
 * 사람·열쇠로 든 쪽과 주인 표시가 없는 자리(조직 공용)는 막지 않는다. 쓰기(putItemIn)와 쓸 수 있나(writable)가 이 하나를 같이 쓴다
 * @intent principle:code.same-check@1 principle:code.server-judges@1 principle:meta.one-project@3
 */
export function ownerRefusal(c: Caller, at: OwnerAt): string | null {
  if (c.kind !== "agent") return null;
  if (at.markChanged) return "주인 표시(owner·open·rowOwner)는 사람이나 조직 서비스 열쇠만 바꿔요";
  if (at.isNew && at.openAdd) return null;
  if (at.rowOwner !== null && at.rowOwner === c.number) return null;
  for (const o of [at.isNew ? null : at.beforeOwner, at.afterOwner]) {
    if (o !== null && o !== c.number) return `이 자리의 주인은 ${o}예요: 주인 ${o}에게 부탁하거나 제안으로 내요`;
  }
  return null;
}
