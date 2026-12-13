/**
 * 공개 묶음 내기(순수): 조직이 제 항목 몇을 묶음으로 내고, 낼 때마다 그때의 항목을 판 하나의 사본으로 둔다.
 * 무엇을 받나(요청 모양), 누가 내나(판정), 무엇을 담나(고르기)를 여기 한 곳에 둔다. 문(door)은 읽고 쓰기만 한다.
 * @intent principle:code.pure-largest@1 principle:code.server-judges@1 principle:code.checked-at-boundary@1
 */
import type { Role } from "./policy";
import { ID } from "./shapes";

/** 한 판에 담는 항목 수의 위: 한 번 내기가 한 트랜잭션에 끝나게. 넘으면 조용히 자르지 않고 막는다 */
export const BUNDLE_MAX_ITEMS = 500;
/** 판 글(무엇이 바뀌었나)의 길이 위 */
export const BUNDLE_NOTE_MAX = 500;

/** 내기 요청: 범위 하나의 항목 모두나, 항목 id 목록 가운데 하나. 묶음 이름(line)은 처음 낼 때만 정한다 */
export type PublishIn = { pick: { scope: string } | { ids: string[] }; note: string; line?: string };

/** 들어오는 경계에서 한 번 모양을 본다: 틀리면 까닭 글 */
export function publishIn(v: unknown): PublishIn | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "본문은 { scope } 또는 { ids }가 든 객체여야 해요";
  const o = v as Record<string, unknown>;
  if ((o.scope === undefined) === (o.ids === undefined)) return "scope(범위 id)와 ids(항목 id 목록) 가운데 하나만 줘요";
  const note = o.note ?? "";
  if (typeof note !== "string" || note.length > BUNDLE_NOTE_MAX) return `note는 ${BUNDLE_NOTE_MAX}자까지의 글이에요`;
  if (o.line !== undefined && (typeof o.line !== "string" || !/^[^\n\r]{1,100}$/.test(o.line))) return "line은 한 줄 100자까지의 글이에요";
  const line = o.line as string | undefined;
  if (o.scope !== undefined) {
    if (typeof o.scope !== "string" || !ID.test(o.scope)) return "scope는 범위 id예요";
    return { pick: { scope: o.scope }, note, ...(line ? { line } : {}) };
  }
  if (!Array.isArray(o.ids) || o.ids.length === 0 || o.ids.length > BUNDLE_MAX_ITEMS) return `ids는 항목 id 1~${BUNDLE_MAX_ITEMS}개예요`;
  const bad = o.ids.find((i) => typeof i !== "string" || !ID.test(i));
  if (bad !== undefined) return `항목 id 모양이 아니에요: ${String(bad)}`;
  return { pick: { ids: [...new Set(o.ids as string[])] }, note, ...(line ? { line } : {}) };
}

/** 부르는 쪽의 사실(문이 읽어 준다) */
export type PublishFacts = { scoped: boolean; who: string | null; role: Role | null };
/** 묶음은 조직 밖으로 나갈 글이라 조직 주인·관리자나 조직의 서비스 열쇠만 낸다. 범위 열쇠는 못 낸다 */
export function mayPublish(f: PublishFacts): boolean {
  if (f.scoped) return false;
  return f.who === null || f.role === "owner" || f.role === "admin";
}

export type ItemRow = { id: string; kind: string; line: string; body: Record<string, unknown>; rev: number; scope_id: string | null };

/**
 * 담을 항목을 고른다. ids로 골랐는데 없는 id가 있으면 조용히 빼지 않고 막는다(받는 쪽이 빠진 판을 받지 않게).
 * 빈 판과 위를 넘는 판도 막는다. 차례는 id 차례(같은 항목이면 같은 판 모양)
 * @intent principle:data.fail-loudly@1
 */
export function pickItems(pick: PublishIn["pick"], rows: readonly ItemRow[]): { ok: true; items: ItemRow[] } | { ok: false; reason: string } {
  let items: ItemRow[];
  if ("scope" in pick) items = rows.filter((r) => r.scope_id === pick.scope);
  else {
    const have = new Map(rows.map((r) => [r.id, r]));
    const missing = pick.ids.filter((i) => !have.has(i));
    if (missing.length) return { ok: false, reason: `없는 항목이에요: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` 외 ${missing.length - 5}개` : ""}` };
    items = pick.ids.map((i) => have.get(i)!);
  }
  if (!items.length) return { ok: false, reason: "담을 항목이 없어요" };
  if (items.length > BUNDLE_MAX_ITEMS) return { ok: false, reason: `한 판에 ${BUNDLE_MAX_ITEMS}개까지 담아요(${items.length}개)` };
  return { ok: true, items: [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) };
}

/** 판 하나의 머리(목록에 그린다) */
export type BundleVersion = { version: number; note: string; by: string | null; publishedAt: string; count: number };
/** 묶음 하나(목록): 판은 새것부터 */
export type BundleOut = { id: string; line: string; createdAt: string; versions: BundleVersion[] };
/** 판 하나의 사본 */
export type BundleCopy = BundleVersion & { bundle: string; items: { id: string; kind: string; line: string; body: Record<string, unknown>; rev: number }[] };
