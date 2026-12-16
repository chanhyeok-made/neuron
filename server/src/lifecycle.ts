/**
 * 수명 고리의 판정(순수, 설계 판 2 5절·걸음 7): 메모리 책 하나에서 기한 지난 사실, 물금을 넘었나, 돌아보기가 볼 차례를 낸다.
 * 차례·물금은 자리의 옛 길(session dream·fold)과 같은 함수(contracts/memory)를 써서 나란히 견줄 수 있다. 정하는 것은 하지 않는다:
 * 버리기는 정책의 승인자가, 묶기는 돌아보기 세션의 모델이 정한다. DB도 시계도 모른다(부르는 쪽이 행과 오늘을 준다)
 * @intent principle:code.pure-largest@1 principle:code.one-implementation@1 principle:data.facts-only@3
 */
import { dreamQueue, dreamSize, MEMORY_FOLD_AT, memoryExpired, memoryIndex, type MemoryRow } from "../../src/contracts/memory";

/** 수명 설정의 종류와 id: 조직에 하나. 없으면 기본 일수로 재기만 하고 제안은 내지 않는다(사람에게 짐작으로 묻지 않는다) */
export const LIFECYCLE_KIND = "lifecycle", LIFECYCLE_ID = "lifecycle:memory";
/** 수명 쓸기가 제안을 낼 때 쓰는 계정(기기): 제안한 쪽은 승인자로 세지 않으니 사람의 표가 꼭 있어야 받는다. 바깥 열쇠는 이 이름으로 제안하지 못한다(문의 propose) */
export const LIFECYCLE_PROPOSER = "neuron-lifecycle";
/** 제안을 낸 서버 안의 일(제안 표의 maker 칸): 서버만 적고, 바깥 열쇠로 낸 제안은 늘 null이다 */
export type ServerMaker = "lifecycle";
/**
 * 수명 쓸기가 그 책에 낸 버리기 제안인가. 근거는 서버만 적는 maker 칸이다: 계정명·꼬리표·출처는 바깥 열쇠도 같은 값으로 낼 수 있어(이전 판은 그 계정명도 막지 않았다) 함께 맞아야 할 뿐 근거가 되지 못한다.
 * 번호 책 행을 바꾸는 제안 가운데 적용 때 받는 것은 이것뿐이다(저장된 제안을 적용할 때 본다: maker 칸이 생기기 전의 제안은 누가 냈는지 모르니 닫힌다)
 * @intent principle:code.same-check@1 principle:data.no-loss@2
 */
export function lifecycleRetire(p: { action: string; by: string; maker: string | null; tags: readonly string[]; origin: { kind: string; ref?: string } }, book: string): boolean {
  return p.maker === "lifecycle" && p.action === "retire" && p.by === LIFECYCLE_PROPOSER && p.tags.includes(LIFECYCLE_KIND) && p.origin.kind === "memory" && (p.origin.ref ?? "").startsWith(`${LIFECYCLE_ID}#${book}@`);
}
/** 기본 수명 일수: 이만큼 확인되지 않은 사실이 버릴 후보다(틀의 기본값, 조직이 lifecycle 항목으로 바꾼다) */
export const DEFAULT_TTL_DAYS = 90;
export type Lifecycle = { ttlDays: number; propose: boolean; from: "default" | "item" };

/** 수명 항목 몸의 모양을 본다(쓰는 때와 읽는 때 같은 판정). 틀리면 까닭 */
export function lifecycleIn(body: unknown): { ttlDays: number; propose: boolean } | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "수명 항목의 몸이 객체가 아니에요";
  const o = body as Record<string, unknown>;
  if (!Number.isInteger(o.ttlDays) || (o.ttlDays as number) < 1 || (o.ttlDays as number) > 3650) return `ttlDays는 1~3650의 정수예요: ${String(o.ttlDays)}`;
  if (typeof o.propose !== "boolean") return "propose는 true·false로 꼭 적어요(기본값 없음)";
  return { ttlDays: o.ttlDays as number, propose: o.propose };
}

/** 서버 메모리 항목 하나: 원천 행 모양 + 서버 칸(사람이 적은 기한, 정책이 닫은 상태) */
export type LifeRow = MemoryRow & { expires: string | null; retired: boolean };
export type LifecycleOut = {
  ttlDays: number; propose: boolean; from: Lifecycle["from"];
  size: number; foldAt: number; over: boolean;
  expired: { id: string; line: string; due: string }[];
  queue: { id: string; why: string; inside: string[]; bundle: string | null }[];
};

/** 책 하나의 수명 판정: 정책이 닫은(retired) 행은 빼고 본다(유효가 닫혔다) */
export function lifecycleOf(intro: string, rows: readonly LifeRow[], life: Lifecycle, today: string, max?: number): LifecycleOut {
  const live: MemoryRow[] = rows.filter((r) => !r.retired).map(({ id, title, values }) => ({ id, title, values }));
  const expires = new Map(rows.filter((r) => r.expires).map((r) => [r.id, r.expires!.slice(0, 10)]));
  const { size } = memoryIndex(intro, live);
  const over = size > MEMORY_FOLD_AT;
  return {
    ttlDays: life.ttlDays, propose: life.propose, from: life.from, size, foldAt: MEMORY_FOLD_AT, over,
    expired: memoryExpired(live, life.ttlDays, today, expires).map(({ row, due }) => ({ id: row.id, line: row.title, due })),
    queue: dreamQueue(live, max ?? dreamSize(over), over).map((q) => ({ id: q.row.id, why: q.why, inside: q.inside.map((r) => r.id), bundle: q.bundle })),
  };
}
