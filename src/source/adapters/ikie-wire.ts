import type { NewRow, SourceWire, WireAnswer, WireAt, WireField } from "../frame";
/**
 * ikie 원천 길(SourceWire): ikie 공개 API의 길·몸·답 모양을 아는 곳 하나. 입구 스크립트(session.mjs·agent.mjs)가 이 함수들을 글로 옮겨 싣고,
 * 꾸러미의 ikie 원천 어댑터(ikie.ts)와 제안함 어댑터(setup/adapters/http)도 같은 함수로 요청을 짓는다(구현은 하나).
 * 길: GET(?children=false)·PATCH /api/v1/docs/{id}, POST /api/v1/docs(행), POST /api/v1/docs/{id}/children(넣기만), PATCH /api/v1/docs/{id}/values,
 * POST /api/v1/docs/{id}/append, PUT /api/v1/docs/{id}/fields, GET /api/v1/docs/{id}/rows?where=·limit·cursor, GET /api/v1/items/{제안함 캘린더}/inside(제안함은 ikie 캘린더, 제안은 그 항목).
 * 보내기(ikieSend)도 여기다: 원천 주소 뒤에 길을 붙이고 키는 Authorization: Bearer로 붙인다. 키 없이 도는 세션의 머리글 확인만 선언의 읽는 길(docPath)과 머리글(header)을 쓴다.
 * 함수는 스스로 완결된다(글로 옮겨 실으니 바깥 이름을 부르지 않는다. 같은 길의 함수끼리는 부른다)
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */

/** ikie 요청 하나: 방법, 원천 주소 뒤의 길, 몸(없으면 보내지 않는다). 이 파일과 꾸러미의 ikie 어댑터만 속을 본다 */
export type IkieCall = { method: "GET" | "POST" | "PUT" | "PATCH"; path: string; body?: unknown };

/** 요청 하나를 보낸다(다시 보내지 않는다): 원천 주소(at.where) 뒤에 길, 키가 있으면 Bearer. HTTP 상태는 여기서 뜻으로 옮긴다(401·403은 refused, 닿지 못하면 unreached) */
export async function ikieSend(at: WireAt, call: IkieCall, waitMs: number): Promise<WireAnswer> {
  try {
    const has = call.body !== undefined && call.body !== null;
    const r = await globalThis["fetch"](at.where + call.path, { method: call.method, headers: { ...(at.key ? { authorization: "Bearer " + at.key } : {}), ...(has ? { "content-type": "application/json" } : {}) }, body: has ? JSON.stringify(call.body) : undefined, signal: AbortSignal.timeout(waitMs) });
    return ikieAnswerOf(r.status, await r.text());
  } catch (e) { return { error: "연결 안 됨: " + (e as Error).message, unreached: true }; }
}
/** ikie의 HTTP 답(상태·글) → 뜻으로 가른 답(순수). 상태 수는 이 어댑터 안에만 있다. ikieSend가 부르니 함께 스크립트에 싣는다 */
export function ikieAnswerOf(status: number, text: string): WireAnswer {
  if (status < 200 || status >= 300) return { error: "HTTP " + status, text, ...(status === 401 || status === 403 ? { refused: true as const } : {}) };
  try { return { text, json: JSON.parse(text) }; } catch { return { text }; }
}
export function ikieKeyNeeded(): boolean {
  return true;
}
/**
 * 키 없이 도는 세션: 세션 환경의 네트워크 시크릿(프록시)이 원천 머리글을 붙이나. 선언의 읽는 길(conf.docPath)로 문서 하나를 머리글 없이 읽어 401·403이면 붙지 않은 것이다.
 * 꾸러미(apply·check·제보)가 그 길과 머리글(conf.header)로 읽어서다. 닿지 못하면 모른다(null)
 */
export async function ikieUnkeyedSay(at: WireAt, ref: string, waitMs: number): Promise<{ missing: string; fix: string } | null> {
  const docPath = typeof at.conf.docPath === "string" ? at.conf.docPath : "", header = typeof at.conf.header === "string" ? at.conf.header : "";
  if (!docPath || !header) return null;
  try {
    const r = await globalThis["fetch"](at.where + docPath.replace("{id}", encodeURIComponent(ref)), { signal: AbortSignal.timeout(waitMs) });
    if (r.status !== 401 && r.status !== 403) return null;
  } catch { return null; }
  return { missing: "원천 머리 " + header + "가 붙지 않아요", fix: "이 저장소 클라우드 환경의 네트워크 시크릿(" + at.where.replace(/^https?:\/\//, "") + ")에 '헤더 추가'로 " + header + ": <키>를 더해요(시크릿 하나에 머리 여럿)" };
}

/** 문서 하나: 하위 문서 목록은 빼고 받는다(읽는 곳은 본문·칸만 쓴다. ikie #1764, 2026-11-15 메모리 문서 43KB 중 38KB가 children) */
export function ikieDocCall(ref: string): IkieCall {
  return { method: "GET", path: "/api/v1/docs/" + encodeURIComponent(ref) + "?children=false" };
}
export function ikieDocOf(json: unknown): { body?: string; revision?: number; editable?: boolean; fields?: string[]; fieldDefs?: unknown[] } {
  const d = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  const db = d.database && typeof d.database === "object" ? (d.database as { fields?: unknown }) : null;
  const fields = db && Array.isArray(db.fields) ? db.fields.map((x) => String((x as { name?: unknown })?.name ?? "").normalize("NFC")) : undefined;
  return {
    ...(typeof d.body === "string" ? { body: d.body } : {}),
    ...(typeof d.revision === "number" ? { revision: d.revision } : {}),
    ...(typeof d.editable === "boolean" ? { editable: d.editable } : {}),
    ...(fields ? { fields, fieldDefs: db!.fields as unknown[] } : {}),
  };
}
export function ikieAddCall(ref: string, row: NewRow, appendOnly?: boolean): IkieCall {
  return appendOnly
    ? { method: "POST", path: "/api/v1/docs/" + encodeURIComponent(ref) + "/children", body: { title: row.title, body: row.body, values: row.values } }
    : { method: "POST", path: "/api/v1/docs", body: { parentId: ref, title: row.title, body: row.body, values: row.values } };
}
export function ikieAddedOf(json: unknown): string | undefined {
  const id = json && typeof json === "object" ? (json as { id?: unknown }).id : undefined;
  return typeof id === "string" && id ? id : undefined;
}
export function ikieSetCall(row: string, values: Readonly<Record<string, unknown>>): IkieCall {
  return { method: "PATCH", path: "/api/v1/docs/" + encodeURIComponent(row) + "/values", body: { values } };
}
export function ikieSetTextCall(row: string, t: { title?: string; body?: string; revision?: number }): IkieCall {
  return { method: "PATCH", path: "/api/v1/docs/" + encodeURIComponent(row), body: { ...(t.title !== undefined ? { title: t.title } : {}), ...(t.body !== undefined ? { body: t.body } : {}), revision: t.revision } };
}
/** 칸 정의 → ikie 칸 입력: 선택지는 { name }으로, 관계 대상은 target으로 */
export function ikieAddFieldsCall(ref: string, fields: readonly WireField[]): IkieCall {
  const one = (f: WireField) => ({ name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.options ? { options: f.options.map((name) => ({ name })) } : {}), ...(f.target ? { target: f.target } : {}) });
  return { method: "PUT", path: "/api/v1/docs/" + encodeURIComponent(ref) + "/fields", body: { fields: fields.map(one) } };
}
export function ikieRowsCall(ref: string, where: Readonly<Record<string, string>>): IkieCall {
  return { method: "GET", path: "/api/v1/docs/" + encodeURIComponent(ref) + "/rows?where=" + encodeURIComponent(JSON.stringify(where)) };
}
export function ikiePageCall(ref: string, q: { where?: Readonly<Record<string, string>>; cursor?: string; limit: number }): IkieCall {
  return { method: "GET", path: "/api/v1/docs/" + encodeURIComponent(ref) + "/rows?limit=" + q.limit + (q.where ? "&where=" + encodeURIComponent(JSON.stringify(q.where)) : "") + (q.cursor ? "&cursor=" + encodeURIComponent(q.cursor) : "") };
}
export function ikiePageOf(json: unknown): { rows: unknown[]; next?: string } | null {
  const j = json && typeof json === "object" ? (json as { rows?: unknown; next?: unknown }) : {};
  if (!Array.isArray(j.rows)) return null;
  return { rows: j.rows, ...(typeof j.next === "string" && j.next ? { next: j.next } : {}) };
}
/** 바뀌었나 하나(doc-revisions?stamp=1, IKIE_STAMPS_PATH와 같은 길): 데이터베이스면 칸·행 값까지 더한 표가 온다(대화 7ab51c502195db36d297 차례 15) */
export function ikieStampCall(ref: string): IkieCall {
  return { method: "GET", path: "/api/v1/agent/doc-revisions?stamp=1&id=" + encodeURIComponent(ref) };
}
/** 표 답 → 그 문서의 표(답에 없거나 모양이 다르면 undefined) */
export function ikieStampOf(json: unknown, ref: string): string | undefined {
  const docs = json && typeof json === "object" ? (json as { docs?: unknown }).docs : undefined;
  const d = Array.isArray(docs) ? docs.find((x) => x && typeof x === "object" && (x as { id?: unknown }).id === ref) : undefined;
  const t = d ? (d as { stamp?: unknown }).stamp : undefined;
  return typeof t === "string" && t ? t : undefined;
}
export function ikieAppendCall(row: string, text: string): IkieCall {
  return { method: "POST", path: "/api/v1/docs/" + encodeURIComponent(row) + "/append", body: { text } };
}
/** 지금 판: 선언한 길 그대로(GET, 원천 주소 뒤) */
export function ikieBriefCall(path: string): IkieCall {
  return { method: "GET", path };
}
/** 지금 판 답: 글이거나 { body }·{ text } */
export function ikieBriefOf(json: unknown, text: string | undefined): string | undefined {
  if (json === undefined) return text;
  const o = json && typeof json === "object" ? (json as { body?: unknown; text?: unknown }) : {};
  return typeof o.body === "string" ? o.body : typeof o.text === "string" ? o.text : undefined;
}
export function ikieRowsOf(json: unknown): { id: string; title: string }[] | null {
  const rows = json && typeof json === "object" ? (json as { rows?: unknown }).rows : undefined;
  if (!Array.isArray(rows)) return null;
  return rows.filter((x) => x && typeof x === "object").map((x) => ({ id: String((x as { id?: unknown }).id ?? ""), title: String((x as { title?: unknown }).title ?? "") }));
}
export function ikieProposalsCall(ref: string): IkieCall {
  return { method: "GET", path: "/api/v1/items/" + encodeURIComponent(ref) + "/inside" };
}
/** 제안함 답 → 끝내지 않은(status가 done이 아닌) 항목의 id·제목. ikie 상태 낱말은 넘기지 않는다 */
export function ikieOpenOf(json: unknown): { id: string; title: string }[] | null {
  const c = json && typeof json === "object" ? (json as { children?: unknown }).children : undefined;
  if (!Array.isArray(c)) return null;
  return c.filter((x) => x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" && (x as { status?: unknown }).status !== "done").map((x) => ({ id: (x as { id: string }).id, title: String((x as { title?: unknown }).title ?? "") }));
}
export function ikieDocLink(origin: string, ref: string): string {
  return origin + "/docs/" + ref;
}

export const IKIE_WIRE: SourceWire = {
  send: ikieSend,
  keyNeeded: ikieKeyNeeded,
  unkeyedSay: ikieUnkeyedSay,
  docCall: ikieDocCall,
  docOf: ikieDocOf,
  addCall: ikieAddCall,
  addedOf: ikieAddedOf,
  setCall: ikieSetCall,
  setTextCall: ikieSetTextCall,
  appendCall: ikieAppendCall,
  addFieldsCall: ikieAddFieldsCall,
  rowsCall: ikieRowsCall,
  rowsOf: ikieRowsOf,
  pageCall: ikiePageCall,
  pageOf: ikiePageOf,
  stampCall: ikieStampCall,
  stampOf: ikieStampOf,
  proposalsCall: ikieProposalsCall,
  openOf: ikieOpenOf,
  briefCall: ikieBriefCall,
  briefOf: ikieBriefOf,
  docLink: ikieDocLink,
  uses: [ikieAnswerOf],
};
