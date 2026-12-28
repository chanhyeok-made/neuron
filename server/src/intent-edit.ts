/**
 * 웹에서 사람이 원천 의도를 바로 고치기의 판정(순수): 누가 바로 고칠 수 있나, 그 문서의 바뀐 기록은 어디인가, 들어온 고치기의 모양.
 * 보기(GET)와 쓰기(POST)가 이 판정 하나를 같이 쓴다. 쓰는 일은 명령(intent edit·retire)과 같은 쓰임새(changeIntent)가 한다
 * (고치면 바로 반영한다고 정한 곳: 대화 c373fff28ca371327823 차례 2·6)
 * @intent principle:code.same-check@1 principle:code.server-judges@1 principle:code.pure-largest@1
 */
import { type IntentPatch, RETIRED } from "../../src/intent/changes";
import { INTENT_ATTRS } from "../../src/intent/vocabulary";
import type { ActsFacts } from "./me";

/** 부르는 쪽의 사실(me의 조직 일 판정과 같은 칸)에 더해: 읽기만 받은 확인표인가, 문 열쇠인가 */
export type EditCaller = ActsFacts & { readOnly: boolean; door: boolean };
/** 고칠 의도의 사실: 원천 문서에 든 행인가, 이미 버렸나, 전역 원칙인가, 부르는 사람이 전역 원칙을 허락하는 사람 본인인가 */
export type EditTarget = { sourced: boolean; retired: boolean; global: boolean; approver: boolean };

/** 바로 고치지 못하는 까닭(고칠 수 있으면 null) */
export function editRefusal(c: EditCaller, t: EditTarget): string | null {
  if (c.scoped || c.door || c.who === null || c.kind !== "person") return "바로 고치기는 이 조직의 사람 구성원만 해요";
  if (c.readOnly) return "읽기만 받은 확인표로는 고치지 않아요";
  if (c.role !== "owner" && c.role !== "admin" && c.role !== "edit") return "조직에서 고치는 역할(owner·admin·edit)이 없어요";
  if (!t.sourced) return "원천 문서에 든 의도가 아니에요";
  if (t.retired) return "이미 버린 의도예요";
  if (t.global && !t.approver) return "모두에게 실리는 원칙이라 허락하는 사람 본인만 바로 고쳐요";
  return null;
}

/**
 * 그 문서의 바뀐 기록 데이터베이스: 같은 자리(parent)에 있는 바뀐 기록. 자리가 없는 문서(전역)는 이미 그 문서를 적어 온 기록이다.
 * 하나로 정해지지 않으면 짐작하지 않고 막는다 @intent principle:data.fail-loudly@1
 */
export function changelogOf(placed: boolean, beside: readonly string[], wroteIt: readonly string[]): { ok: true; doc: string } | { ok: false; reason: string } {
  const found = [...new Set(placed ? beside : wroteIt)];
  if (found.length === 1) return { ok: true, doc: found[0]! };
  return { ok: false, reason: found.length ? `이 문서의 바뀐 기록이 ${found.length}곳이라 어디에 남길지 정할 수 없어요` : "이 문서의 바뀐 기록 데이터베이스가 없어요" };
}

/** 바로 고치기 화면이 그릴 속성 칸(고를 것이 있으면 그 목록). 상태의 "안 씀"은 버리기가 맡아 고를 것에 넣지 않는다 */
export const EDIT_ATTRS: readonly { name: string; options?: string[] }[] = Object.entries(INTENT_ATTRS).map(([name, a]) => (a.options ? { name, options: a.options.filter((o) => o !== RETIRED) } : { name }));

/** 들어온 고치기: rev는 화면이 읽은 항목 판(그새 바뀌었으면 막는다) */
export type IntentEdit = { op: "edit" | "retire"; rev: number; why: string; link?: string; patch: IntentPatch };
/** 바꿈 하나의 모양을 경계에서 본다(틀리면 까닭 글) @intent principle:code.checked-at-boundary@1 */
export function intentEditIn(x: unknown): IntentEdit | string {
  const o = (x && typeof x === "object" && !Array.isArray(x) ? x : {}) as Record<string, unknown>;
  if (o.op !== "edit" && o.op !== "retire") return "op는 edit나 retire예요";
  if (!Number.isInteger(o.rev)) return "rev는 읽은 항목의 판이에요";
  if (typeof o.why !== "string" || !o.why.trim()) return "까닭(why)을 적어 주세요";
  for (const k of ["title", "text", "link"] as const) if (o[k] !== undefined && typeof o[k] !== "string") return `${k}는 글이에요`;
  const attrs = o.attrs ?? {};
  if (typeof attrs !== "object" || Array.isArray(attrs) || Object.entries(attrs as object).some(([k, v]) => !Object.hasOwn(INTENT_ATTRS, k) || typeof v !== "string")) return `attrs는 속성(${Object.keys(INTENT_ATTRS).join("·")})마다 글이에요`;
  if (o.op === "edit" && (attrs as Record<string, string>)["상태"] === RETIRED) return "버리기는 op retire예요";
  if (o.op === "edit" && typeof o.title === "string" && !o.title.trim()) return "제목을 비울 수 없어요";
  const patch: IntentPatch = o.op === "retire" ? {} : { ...(o.title !== undefined ? { title: o.title as string } : {}), ...(o.text !== undefined ? { text: o.text as string } : {}), attrs: attrs as IntentPatch["attrs"] };
  return { op: o.op, rev: o.rev as number, why: o.why.trim(), ...(typeof o.link === "string" && o.link.trim() ? { link: o.link.trim() } : {}), patch };
}
