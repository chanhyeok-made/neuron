/**
 * 받는 문서(순수, 한 곳): 프로젝트 목록 행의 칸 "받는 문서"가 그 프로젝트의 원천 키 몸에 더할 남의 문서와 동작, 그리고 키 모양 밖의 자리 권한 선언이다.
 * 남의 공간 문서(예: 인프라 주인의 선 문서)를 손으로 만든 키가 아니라 선언에서 받게: 키를 다시 받아도 빠지지 않는다. 칸은 목록 주인(neuron)이 고치고,
 * 읽는 쪽은 제 칸을 고치지 못한다(스스로 넓히지 않게). 넓히는 것은 키 요청이라 사람 허락 카드를 거친다. 칸을 바꾸면 neuron의 바뀐 기록에 행 하나가 남는다(use-cases/rules changeGrants).
 * 칸 글은 줄마다 `<문서 id>:<동작>`(쉼표·빈칸으로 여럿도), 또는 `<자리 id>:<동작>; 자리=캘린더|공간; 왜=<까닭>; 허락=<대화 id>#<차례>` 한 줄이다.
 * 자리 id가 없는 키 몫 둘은 머리에 말을 쓴다: `공간 만들기:<동작>`(새 공간 만들기, 동작은 만든 공간에 줄 상한), `만든 공간:read-docs`(같은 주인의 다른 키가 만든 공간 전부의 글 읽기).
 * 자리 줄은 키 모양(제품 공간·작업 캘린더·neuron 몫 자리) 밖의 권한을 남기는 선언이라 까닭과 허락 없이는 받지 않는다. 문서 줄에도 왜·허락을 달 수 있다.
 * 모르는 동작·자리·칸·모양·겹친 자리가 하나라도 있으면 짐작하지 않고 실패한다.
 * 2026-11-16: 비서가 인프라 주인의 문서 둘(선 문서 읽기, 비서 기록 덧붙이기)을 받아야 하는데 설정 키가 낸 키는 넓힐 수 없었다(대화 946d3032886257b3a9fd 차례 7)
 * 2026-11-22: 공간 만들기·만든 공간 읽기도 조정 키가 남기기로 한 것이라 같은 칸에 더했다(전화 대화 962b7670eada60672068 차례 33)
 * 2026-11-22: 조정 키가 모양보다 넓은데(남의 공간 읽기·쓰기) 몸이 모양만 내서 "다 빼기"와 "그대로 두기"밖에 없었다. 두 길이 되지 않게 이 칸을 자리 권한까지 넓혔다(전화 대화 962b7670eada60672068 차례 24)
 * @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 principle:meta.one-source@3 principle:meta.versioned@2
 */
import { DOC_ACCESS, GRANT_SCOPE_WORD, PLACE_ACCESS, type DocAccess, type DocGrant, type GrantAt, type PlaceAccess, type ProjectRecord } from "../../contracts/project";
import type { Can, KeyWant } from "../../contracts/source";
import { type Approved, approvedLines, CHANGE_FIELDS, CHANGE_OPS, type ChangeEntry } from "../../intent/changes";
import { textPrint } from "../../intent/format";
import { PRODUCT } from "../../contracts/neuron-package";

const HEAD = /^([0-9A-Za-z][0-9A-Za-z-]{7,63}):([a-z][a-z-]*)$/;
const APPROVAL = /^[A-Za-z0-9]{20}#\d+$/;
/** 칸 글의 자리 말 ↔ 자리 */
const AT_WORD: Readonly<Record<string, GrantAt>> = { 캘린더: "calendar", 공간: "space" };
const WORD_OF_AT: Readonly<Record<"calendar" | "space", string>> = { calendar: "캘린더", space: "공간" };
/** 머리 말로 쓰는 키 몫(자리 id가 없다)과 되는 동작: 만든 공간은 원천이 글 읽기만 준다 */
const SCOPE_HEAD = new RegExp(`^(${Object.keys(GRANT_SCOPE_WORD).join("|")}):([a-z][a-z-]*)$`);
const SCOPE_ACCESS: Readonly<Record<"new" | "made", readonly PlaceAccess[]>> = { new: PLACE_ACCESS, made: ["read-docs"] };
const isScope = (at: GrantAt | undefined): at is "new" | "made" => at === "new" || at === "made";
const KEYS = ["자리", "왜", "허락"] as const;

/** 한 줄(`; ` 뒤 칸이 있는 줄) → 받는 것 하나 */
function lineGrant(line: string): { ok: true; grant: DocGrant } | { ok: false; error: string } {
  const [head, ...rest] = line.split(";").map((x) => x.trim());
  const m = HEAD.exec(head ?? "") ?? SCOPE_HEAD.exec(head ?? "");
  if (!m) return { ok: false, error: `"${head}"는 <id>:<동작> 모양이 아니에요(자리 id 없는 키 몫은 ${Object.keys(GRANT_SCOPE_WORD).map((w) => `${w}:<동작>`).join(", ")})` };
  const kv: Record<string, string> = {};
  for (const part of rest.filter(Boolean)) {
    const i = part.indexOf("=");
    const k = i < 0 ? part : part.slice(0, i).trim();
    if (i < 0 || !(KEYS as readonly string[]).includes(k)) return { ok: false, error: `${m[1]}의 "${part}"를 몰라요(쓰는 칸: ${KEYS.map((x) => `${x}=…`).join(", ")})` };
    if (Object.hasOwn(kv, k)) return { ok: false, error: `${m[1]}에 ${k}가 두 번 있어요` };
    const v = part.slice(i + 1).trim();
    if (!v) return { ok: false, error: `${m[1]}의 ${k}가 비었어요` };
    kv[k] = v;
  }
  const id = m[1]!, access = m[2]!, why = kv["왜"], approval = kv["허락"];
  if (approval !== undefined && !APPROVAL.test(approval)) return { ok: false, error: `${id}의 허락 "${approval}"는 <대화 id 20자리>#<차례> 모양이 아니에요` };
  const scope = (GRANT_SCOPE_WORD as Readonly<Record<string, "new" | "made">>)[id];
  if (scope) {
    if (kv["자리"] !== undefined) return { ok: false, error: `${id}는 자리 하나가 아니라 키 몫이라 자리=를 적지 않아요` };
    if (!SCOPE_ACCESS[scope].includes(access as PlaceAccess)) return { ok: false, error: `${id}의 동작 "${access}"를 몰라요(되는 것: ${SCOPE_ACCESS[scope].join(", ")})` };
    if (!why || !approval) return { ok: false, error: `${id}는 키 모양 밖의 권한이라 왜=<까닭>과 허락=<대화 id>#<차례>가 꼭 있어요` };
    return { ok: true, grant: { id, access: access as PlaceAccess, at: scope, why, approval } };
  }
  if (kv["자리"] === undefined) {
    if (!(DOC_ACCESS as readonly string[]).includes(access)) return { ok: false, error: `${id}의 동작 "${access}"를 몰라요(문서 동작: ${DOC_ACCESS.join(", ")})` };
    return { ok: true, grant: { id, access: access as DocAccess, ...(why ? { why } : {}), ...(approval ? { approval } : {}) } };
  }
  const at = AT_WORD[kv["자리"]];
  if (!at) return { ok: false, error: `${id}의 자리 "${kv["자리"]}"를 몰라요(되는 것: ${Object.keys(AT_WORD).join(", ")}, 문서 하나면 자리를 적지 않아요)` };
  if (!(PLACE_ACCESS as readonly string[]).includes(access)) return { ok: false, error: `${id}의 동작 "${access}"를 몰라요(${kv["자리"]} 동작: ${PLACE_ACCESS.join(", ")})` };
  if (!why || !approval) return { ok: false, error: `${id}는 키 모양 밖의 ${kv["자리"]} 권한이라 왜=<까닭>과 허락=<대화 id>#<차례>가 꼭 있어요` };
  return { ok: true, grant: { id, access: access as PlaceAccess, at, why, approval } };
}

/** 칸 글 → 받는 것(순수). 빈 글은 빈 목록. `;`가 있는 줄은 그 줄 통째로 하나, 없는 줄은 쉼표·빈칸으로 가른 문서 줄들 */
export function grantsOf(text: string): { ok: true; grants: DocGrant[] } | { ok: false; error: string } {
  const grants: DocGrant[] = [];
  for (const line of text.split("\n").map((x) => x.trim()).filter(Boolean)) {
    // 머리 말(공간 만들기)에 빈칸이 있어 그 줄은 가르지 않는다
    const words = line.includes(";") || Object.keys(GRANT_SCOPE_WORD).some((w) => line.startsWith(`${w}:`)) ? [line] : line.split(/[\s,]+/).filter(Boolean);
    for (const w of words) {
      const g = lineGrant(w);
      if (!g.ok) return g;
      if (grants.some((x) => x.id === g.grant.id)) return { ok: false, error: `${g.grant.id}가 두 번 있어요: 자리 하나에 동작 하나만 둬요` };
      grants.push(g.grant);
    }
  }
  return { ok: true, grants };
}

/** 받는 것 → 칸 글(순수, grantsOf의 거꾸로): 한 줄에 하나 */
export const grantsText = (grants: readonly DocGrant[]): string =>
  grants.map((g) => [`${g.id}:${g.access}`, ...(g.at && !isScope(g.at) ? [`자리=${WORD_OF_AT[g.at]}`] : []), ...(g.why ? [`왜=${g.why}`] : []), ...(g.approval ? [`허락=${g.approval}`] : [])].join("; ")).join("\n");

/**
 * 칸 바꾸기(순수, neuron project-docs): 읽는 쪽이 제 칸을 고치면(부른 자리가 그 프로젝트) 원천에 묻기 전에 실패한다. 준 줄로 칸을 통째로 바꾼다(빈 목록이면 비운다)
 */
export function changedGrants(callerId: string | undefined, target: ProjectRecord, lines: readonly string[]): { ok: true; grants: DocGrant[]; same: boolean } | { ok: false; error: string } {
  if (callerId === target.id) return { ok: false, error: `${target.name} 자리에서는 제 "받는 문서" 칸을 고치지 못해요: 권한을 스스로 넓히지 않게 목록 주인(${PRODUCT})에게 부탁해요` };
  if (target.grantsError) return { ok: false, error: `${target.name}의 "받는 문서" 칸이 지금 틀려 있어요(${target.grantsError}): 새 줄을 모두 다시 줘요` };
  const g = grantsOf(lines.join("\n"));
  if (!g.ok) return { ok: false, error: `${g.error}(아무것도 바꾸지 않았어요)` };
  return { ok: true, grants: g.grants, same: grantsText(g.grants) === grantsText(target.grants ?? []) };
}

/** 목록 칸의 동작 → 키 권한(neuron 말). 쓰기는 읽기·넣기·쓰기를 품는다(원천의 문서 쓰기가 그렇다) */
export const GRANT_CAN: Readonly<Record<DocAccess, readonly Can[]>> = { read: ["read"], append: ["add"], tail: ["tail"], write: ["read", "add", "write"] };
/** 자리 줄의 동작 → 키 권한(neuron 말)과 일부 쓰기 */
const PLACE_CAN: Readonly<Record<PlaceAccess, { can: readonly Can[]; part?: "items" | "docs" }>> = { read: { can: ["read"] }, "read-docs": { can: ["read"], part: "docs" }, items: { can: ["read", "write"], part: "items" }, docs: { can: ["read", "write"], part: "docs" }, write: { can: ["read", "write"] } };
/** 자리 줄의 바람 이름(check·몸이 보이는 이름) */
export const DECLARED_NAME = "선언한 권한";

/** 받는 것 하나 → 바람 하나(순수) */
export function grantWant(g: DocGrant): KeyWant {
  if (!g.at) return { ref: g.id, name: "받는 문서", can: GRANT_CAN[g.access], doc: true };
  const p = PLACE_CAN[g.access];
  if (isScope(g.at)) return { ref: g.id, name: DECLARED_NAME, can: p.can, scope: g.at, ...(p.part ? { part: p.part } : {}) };
  return { ref: g.id, name: DECLARED_NAME, can: p.can, ...(g.at === "space" ? { space: true as const } : {}), ...(p.part ? { part: p.part } : {}) };
}

/**
 * 바라는 것에 받는 것을 더한다(순수): 문서 줄은 문서 하나의 바람(doc), 자리 줄은 그 자리의 바람(공간이면 space). 바람에 이미 있는 자리(neuron 몫 자리·제품 공간·작업 캘린더·남의 규칙 읽기)를
 * 다시 주면 어느 동작이 맞는지 몰라 실패한다
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1
 */
export function withGrants(wants: readonly KeyWant[], grants: readonly DocGrant[]): { ok: true; wants: KeyWant[] } | { ok: false; error: string } {
  const clash = grants.filter((g) => wants.some((w) => w.ref === g.id && !!w.doc === !g.at));
  if (clash.length) return { ok: false, error: `"받는 문서"의 ${clash.map((g) => g.id).join(", ")}는 키 몸에 이미 있어요(${PRODUCT} 몫 자리·제품 공간·작업 캘린더나 남의 규칙 읽기): 칸에서 빼요` };
  return { ok: true, wants: [...wants, ...grants.map(grantWant)] };
}

/**
 * 키 모양 검사가 더 바랄 것(순수): 자리 줄만(문서 줄은 모양 검사가 넘침으로 세지 않아 바람에 더하지 않는다, check 말이 지금과 같게).
 * 키 몫 줄(공간 만들기·만든 공간)은 키 모습(KeyView)에 없어 견줄 수 없으니 빼고, 몸에만 싣는다
 */
export const declaredWants = (grants: readonly DocGrant[]): KeyWant[] => grants.filter((g) => g.at && !isScope(g.at)).map(grantWant);

/** 칸 바꿈의 기록 열쇠(바뀐 기록의 칸 "의도"에 둔다): 의도 id가 아니라 목록 행의 칸이라 의도 검사(changeDrift)는 원천 문서로 읽지 않는다 */
export const grantsLogKey = (projectId: string): string => `목록:${projectId}/받는 문서`;
/** approved: 이 바꿈이 가리킨 허락 글(--approval과 새로 단 허락=)의 베낀 원문. 주소만 남기면 전화망이 30일 뒤 지운다 */
export type GrantsMeta = { why: string; link?: string; approval?: string; by?: string; approved?: readonly Approved[] };
/** 이 바꿈이 새로 가리킨 허락 자리: --approval과, 전에 없던 줄(id·동작·허락이 같은 줄이 전에 없으면)의 허락= */
export function grantsApprovalRefs(before: readonly DocGrant[], after: readonly DocGrant[], approval?: string): string[] {
  const had = new Set(before.map((g) => `${g.id}:${g.access}:${g.approval ?? ""}`));
  return [...new Set([...(approval ? [approval.trim()] : []), ...after.filter((g) => g.approval && !had.has(`${g.id}:${g.access}:${g.approval}`)).map((g) => g.approval!.trim())])];
}

/**
 * 칸 바꿈의 바뀐 기록 행(순수): 의도 바뀐 기록(intent/changes)과 같은 데이터베이스·칸에 행 하나. 무엇이(전·뒤 칸 글), 왜(까닭·근거), 누가 허락했나(허락 대화 id#차례), 누가.
 * 판은 그 칸의 앞 기록 수 + 1, 지문은 뒤 칸 글의 지문, 원천은 프로젝트 목록. 처음 기록이면 더하기, 그 뒤는 고치기
 * @intent principle:meta.versioned@2 principle:meta.worklog@3
 */
export function grantsChangeRow(project: { id: string; name: string }, list: string, before: readonly DocGrant[], after: readonly DocGrant[], prior: readonly ChangeEntry[], meta: GrantsMeta): { ok: true; row: { title: string; body: string; values: Record<string, string | number> } } | { ok: false; error: string } {
  if (!meta.why.trim()) return { ok: false, error: "까닭(--why)이 없어요: 칸을 바꾸면 무엇을 왜 바꿨는지 바뀐 기록에 남아요" };
  if (meta.approval !== undefined && !APPROVAL.test(meta.approval.trim())) return { ok: false, error: `허락 "${meta.approval}"는 <대화 id 20자리>#<차례> 모양이 아니에요` };
  const key = grantsLogKey(project.id);
  const mine = prior.filter((e) => e.intent === key);
  const rev = (mine.at(-1)?.rev ?? 0) + 1;
  const op = mine.length ? "edit" : "add";
  const text = grantsText(after);
  const shown = (gs: readonly DocGrant[]) => (gs.length ? ["```", grantsText(gs), "```"].join("\n") : "(빈 칸)");
  const body = [
    `${project.name}의 목록 칸 "받는 문서"를 바꿨어요.`, "", "## 까닭", meta.why.trim(), ...(meta.link ? ["", `근거: ${meta.link}`] : []),
    ...(meta.approved?.length ? ["", "## 허락", ...meta.approved.flatMap((a, k) => [...(k ? [""] : []), ...approvedLines(a)])] : meta.approval ? ["", "## 허락", `전화 대화 ${meta.approval.trim().replace("#", " 차례 ")}`] : []),
    "", `## 전 (판 ${rev - 1})`, shown(before), "", `## 뒤 (판 ${rev})`, shown(after),
  ].join("\n");
  const values: Record<string, string | number> = { [CHANGE_FIELDS.intent]: key, [CHANGE_FIELDS.op]: CHANGE_OPS[op], [CHANGE_FIELDS.rev]: rev, [CHANGE_FIELDS.print]: textPrint(text), [CHANGE_FIELDS.doc]: list, [CHANGE_FIELDS.why]: meta.why.trim() };
  if (meta.link) values[CHANGE_FIELDS.link] = meta.link;
  if (meta.approval) values[CHANGE_FIELDS.approval] = meta.approval.trim();
  if (meta.by) values[CHANGE_FIELDS.by] = meta.by;
  return { ok: true, row: { title: `${CHANGE_OPS[op]} ${key} 판 ${mine.length ? `${rev - 1}→` : ""}${rev}`, body, values } };
}
