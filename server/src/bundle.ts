/**
 * 공개 묶음 내기(순수): 조직이 제 항목 몇을 묶음으로 내고, 낼 때마다 그때의 항목을 판 하나의 사본으로 둔다.
 * 무엇을 받나(요청 모양), 누가 내나(판정), 무엇을 담나(고르기)를 여기 한 곳에 둔다. 문(door)은 읽고 쓰기만 한다.
 * @intent principle:code.pure-largest@1 principle:code.server-judges@1 principle:code.checked-at-boundary@1
 */
import type { Role } from "./policy";
import { COPIES_DIRS } from "../../src/contracts/org-shape";
import { ID } from "./shapes";

/** 한 판에 담는 항목 수의 위: 한 번 내기가 한 트랜잭션에 끝나게. 넘으면 조용히 자르지 않고 막는다 */
export const BUNDLE_MAX_ITEMS = 500;
/** 판 글(무엇이 바뀌었나)의 길이 위 */
export const BUNDLE_NOTE_MAX = 500;

/** 낸 묶음은 어느 조직이든 읽는다: 내는 곳(내기 응답·웹 단추·CLI)마다 이 한 문장을 보인다(정본은 여기 하나) */
export const PUBLIC_NOTICE = "내면 어느 조직이든 읽어요";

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
/** 묶음은 조직 밖으로 나갈 글이고 받는 줄은 조직 전체가 받는 틀을 정하므로, 내기와 받기 모두 조직 주인·관리자나 조직의 서비스 열쇠만 한다. 범위 열쇠는 못 한다 */
export function mayManageBundles(f: PublishFacts): boolean {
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
/** by(낸 사람)는 제 조직이 읽을 때만 실린다: 다른 조직에는 낸 조직 안의 사람을 주지 않으므로 칸이 없다(null은 '열쇠로 냄'이라는 뜻) */
export type BundleVersion = { version: number; note: string; by?: string | null; publishedAt: string; count: number };
/** 묶음 하나(목록): 판은 새것부터 */
export type BundleOut = { id: string; line: string; createdAt: string; versions: BundleVersion[] };
/** 판 하나의 사본 */
export type BundleCopy = BundleVersion & { bundle: string; items: { id: string; kind: string; line: string; body: Record<string, unknown>; rev: number }[] };

/** 받기 요청: pin(판 번호)을 주면 그 판에 고정, 비우거나 null이면 새 판을 따라 받는다 */
export type ReceiveIn = { pin: number | null };
export function receiveIn(v: unknown): ReceiveIn | string {
  if (v === undefined || v === null) return { pin: null };
  if (typeof v !== "object" || Array.isArray(v)) return "본문은 { pin } 객체예요(따라 받기면 비워요)";
  const pin = (v as Record<string, unknown>).pin ?? null;
  if (pin !== null && !(Number.isInteger(pin) && (pin as number) > 0 && (pin as number) < 1e9)) return "pin은 1부터의 판 번호예요(따라 받기면 null)";
  return { pin: pin as number | null };
}

/**
 * 받는 판을 고른다: 고정이면 그 판, 따라 받기면 마지막 판. 판이 없거나 고정한 판이 사라졌으면 다른 판으로 짐작하지 않고 까닭을 낸다
 * @intent principle:data.fail-loudly@1 principle:data.facts-only@1
 */
export function resolveReceipt(pin: number | null, versions: readonly number[]): { ok: true; version: number } | { ok: false; reason: string } {
  if (!versions.length) return { ok: false, reason: "묶음이 없어요(낸 조직이 지웠을 수 있어요)" };
  if (pin === null) return { ok: true, version: Math.max(...versions) };
  return versions.includes(pin) ? { ok: true, version: pin } : { ok: false, reason: `고정한 판 ${pin}이 없어요` };
}

/** 받는 줄 하나: version은 지금 받는 판(계산), latest는 낸 쪽의 마지막 판, problem은 받을 판을 찾지 못한 까닭 */
export type ReceiptOut = { from: string; bundle: string; pin: number | null; version: number | null; latest: number | null; by: string | null; setAt: string; problem?: string };

/**
 * 틀 파일 항목: 묶음으로 내는 꾸러미 사본 파일 하나(경로와 글). 경로는 조직이 싣는 사본 폴더(COPIES_DIRS: intents/·skills/) 아래만이다:
 * 꾸러미 자신의 파일(package.json 등)은 서버 꾸러미가 정하고 묶음이 덮지 못한다
 */
export const FILE_KIND = "file";
export type FileBody = { path: string; text: string };
const copied = (p: string) => COPIES_DIRS.some((d) => p.startsWith(`${d}/`)) && !p.split("/").some((s) => s === "" || s === "." || s === "..");

/** 파일 항목 몸의 모양: 틀리면 까닭 */
export function fileBodyIn(v: Record<string, unknown>): FileBody | string {
  if (typeof v.path !== "string" || !copied(v.path)) return `path는 ${COPIES_DIRS.join("/·")}/ 아래 파일 경로예요`;
  if (typeof v.text !== "string") return "text는 파일 글이에요";
  return { path: v.path, text: v.text };
}

/** 그리기 파일의 원천 하나: 제 조직의 파일 항목이나 받은 판 사본(at은 사람이 읽을 이름), 또는 받을 판을 못 찾은 까닭 */
export type FileSource = { at: string; items: readonly { id: string; kind: string; body: Record<string, unknown> }[] } | { at: string; problem: string };
/** 그리기 파일: 경로 → 글, 못 읽은 것(unread), 파일을 낸 원천 수(0이면 이 조직은 묶음 길이 없다) */
export type RenderFiles = { files: Record<string, string>; unread: string[]; sources: number };

/**
 * 원천들의 파일 항목을 그리기 파일로 모은다. 받을 판을 못 찾았거나, 항목 모양이 틀리거나, 같은 경로가 두 원천에서 오면
 * 다른 판이나 꾸러미로 짐작하지 않고 unread에 까닭을 둔다(그리지 않는다)
 * @intent principle:data.fail-loudly@1 principle:code.pure-largest@1
 */
export function renderFilesOf(sources: readonly FileSource[]): RenderFiles {
  const files: Record<string, string> = {}, from: Record<string, string> = {}, unread: string[] = [];
  let n = 0;
  for (const s of sources) {
    if ("problem" in s) { unread.push(`묶음 ${s.at}: ${s.problem}`); n++; continue; }
    const mine = s.items.filter((i) => i.kind === FILE_KIND);
    if (!mine.length) continue;
    n++;
    for (const i of mine) {
      const f = fileBodyIn(i.body);
      if (typeof f === "string") { unread.push(`${s.at}의 파일 항목 ${i.id}: ${f}`); continue; }
      if (Object.hasOwn(files, f.path)) { unread.push(`${f.path}: 두 곳에서 와요(${from[f.path]}, ${s.at})`); continue; }
      files[f.path] = f.text;
      from[f.path] = s.at;
    }
  }
  return { files, unread, sources: n };
}

/** 새 조직의 첫 받는 줄(배포 값): 조직을 만들 때 넣는다. 모양이 틀리면 서버가 뜨지 않는다(조용히 빈 원칙으로 그리지 않게) */
export type FirstReceipt = { from: string; bundle: string };
export function firstReceiptsIn(raw: string | undefined): FirstReceipt[] {
  if (raw === undefined || raw.trim() === "") return [];
  let v: unknown;
  try { v = JSON.parse(raw); } catch { throw new Error("첫 받는 줄 값은 [{\"from\":\"<조직>\",\"bundle\":\"<묶음>\"}] JSON이에요"); }
  if (!Array.isArray(v)) throw new Error("첫 받는 줄 값은 배열이에요");
  return v.map((x) => {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o.from !== "string" || !ID.test(o.from) || typeof o.bundle !== "string" || !ID.test(o.bundle)) throw new Error(`첫 받는 줄 모양이 틀려요: ${JSON.stringify(x)}`);
    return { from: o.from, bundle: o.bundle };
  });
}
