/** 쓰임새: 제보 하나를 검사해 받는 함(제보 데이터베이스 id)에 행으로 낸다. 서비스 서버와 neuron feedback 문이 같은 함수를 부른다 */
import { FEEDBACK_FIELDS, FEEDBACK_KINDS, FEEDBACK_STATES, type FeedbackReport, type FeedbackState, reportProblems, reportRow } from "../contracts/feedback";
import type { FeedbackInbox } from "./ports";
import { NEURON_CLI } from "../contracts/cli-name";

export async function sendFeedback(port: FeedbackInbox | null, inbox: string | undefined, r: Partial<FeedbackReport>): Promise<{ ok: true; id: string } | { ok: false; problems: string[] }> {
  const bad = reportProblems(r);
  if (!inbox) bad.push("받는 함(제보 데이터베이스 id)이 없어요: 선언의 feedback.inbox");
  if (bad.length) return { ok: false, problems: bad };
  if (!port) return { ok: false, problems: ["원천 키가 없어요: 제보는 이 서비스의 키(제보 데이터베이스에 행을 더할 수 있는 키)로 내요"] };
  const sent = await port.add(inbox!, reportRow(r as FeedbackReport));
  return sent.ok ? sent : { ok: false, problems: [`제보를 내지 못했어요(${sent.error})${scopeHint(sent.error)}`] };
}

/** 제보 행의 상태를 바꾼다(고침·안 함 등). 받는 함이 고치기를 모르면 까닭을 돌려준다 */
export async function setFeedbackState(port: FeedbackInbox | null, row: string, state: FeedbackState): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!port?.setValues) return { ok: false, error: "원천 키가 없거나 받는 함이 행 고치기를 몰라요" };
  const r = await port.setValues(row, { [FEEDBACK_FIELDS.state]: FEEDBACK_STATES[state] });
  return r.ok ? r : { ok: false, error: `${r.error}${scopeHint(r.error)}` };
}
/** 키 권한으로 막힌 답(403)이면 무엇을 고칠지 붙인다: 다른 권한으로 돌아가지 말고 키에 함 쓰기를 더한다 */
const scopeHint = (error: string) => (/\b403\b|key_scope/.test(error) ? ": 이 키는 제보함에 쓸 권한이 없어요. 다른 권한으로 돌아가지 말고 키 권한에 제보함 쓰기를 더해요(`" + NEURON_CLI + " check`도 알려요)" : "");

/** 제보함의 행 하나(원천에서 읽은 모양: 칸 이름 → 값) */
export type InboxRow = { id: string; title: string; body: string; values: Readonly<Record<string, unknown>> };
export type OpenReport = { id: string; title: string; kind: string; state: string; from: string; link?: string; at?: string; body: string };

/**
 * 처리할 제보: 상태가 새로·보는 중인 행(all이면 모두), 들어온 차례대로. 순수.
 * 언제 볼지(사람이 부를 때, 예약 세션)는 부르는 쪽이 정하고, 이 함수는 무엇이 열려 있는지만 낸다(2026-11-03 결정: 부르는 쪽이 트리거만 주면 언제든 돈다)
 */
export function openReports(rows: readonly InboxRow[], all = false): OpenReport[] {
  const open: readonly string[] = [FEEDBACK_STATES.new, FEEDBACK_STATES.looking];
  return rows.map((r) => {
    const v = (k: string) => (typeof r.values[k] === "string" ? (r.values[k] as string) : "");
    const link = v(FEEDBACK_FIELDS.link), at = v(FEEDBACK_FIELDS.created).slice(0, 10);
    return { id: r.id, title: r.title, kind: v(FEEDBACK_FIELDS.kind), state: v(FEEDBACK_FIELDS.state) || FEEDBACK_STATES.new, from: v(FEEDBACK_FIELDS.from), ...(link ? { link } : {}), ...(at ? { at } : {}), body: r.body.trim() };
  }).filter((r) => all || open.includes(r.state));
}

/** 목록: 행마다 머리 한 줄만(본문은 show로 그때 부른다, meta.progressive). 제보가 많아도 한 줄씩이라 늘 짧다 */
export function renderReports(rs: readonly OpenReport[]): string {
  if (!rs.length) return "처리할 제보가 없어요";
  const line = (r: OpenReport) => `- [${r.state}] ${r.title} (${[r.kind || "종류 없음", r.from || "보낸 곳 없음", r.at].filter(Boolean).join(", ")}) 행 ${r.id}${r.link ? ` ${r.link}` : ""}`;
  return [...rs.map(line), "자세히: " + NEURON_CLI + " feedback show <행 id>"].join("\n");
}

/** 제보 하나 자세히: 머리와 본문 전체. 행 id는 앞부분만 줘도 하나로 정해지면 찾는다 */
export function renderReport(rs: readonly OpenReport[], id: string): { ok: true; text: string } | { ok: false; error: string } {
  const hit = rs.filter((r) => r.id === id || (id.length >= 6 && r.id.startsWith(id)));
  if (hit.length !== 1) return { ok: false, error: hit.length ? `행 id ${id}가 여럿에 맞아요: 더 길게 줘요` : `제보함에 행 ${id}가 없어요` };
  const r = hit[0]!;
  return { ok: true, text: [`[${r.state}] ${r.title}`, `종류 ${r.kind || "없음"} · 보낸 곳 ${r.from || "없음"}${r.at ? ` · 들어온 날 ${r.at}` : ""} · 행 ${r.id}${r.link ? ` · ${r.link}` : ""}`, "", r.body || "(본문 없음)"].join("\n") };
}

/** 고친 곳이 PR이 아니라 원천의 바뀐 기록일 때의 모양: `change:<바뀐 기록 행 id>` */
const CHANGE_REF = /^change:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

/**
 * 고친 곳(--link)이 받는 모양인가(순수): https 주소(PR 등) 또는 원천의 바뀐 기록 행. 바뀐 기록이면 그 행 id를 돌려줘 부르는 쪽이 실제로 있는지 본다.
 * 규칙·원천만 고쳐 닫는 제보에는 PR이 없는데 https만 받아서, 거짓 주소를 대지 않으면 닫을 수 없었다(2026-12-29, 전화 대화 f63a743d9557a9dbc41a 차례 5)
 * @intent principle:meta.fact-checked@2 principle:data.fail-loudly@1
 */
export function fixedPlace(link: string): { ok: true; change?: string } | { ok: false; error: string } {
  const change = CHANGE_REF.exec(link)?.[1];
  if (change) return { ok: true, change };
  return /^https:\/\/\S+$/.test(link) ? { ok: true } : { ok: false, error: "고친 곳(--link)은 https 주소나 change:<바뀐 기록 행 id>예요" };
}

/**
 * 처리 적기: 상태를 바꾸고, 고친 곳(링크)·까닭(notes)은 행 본문 끝에 날짜와 한 줄로 덧붙인다.
 * 링크 칸은 제보자가 단 근거라 덮지 않는다: 2026-11-16 돌아보기에서 `--link <고친 PR>`이 제보자의 스레드·PR 주소를 덮어 근거를 잃었고, --notes는 말없이 버려졌다(principle:data.no-loss, data.fail-loudly).
 * 덧붙이기를 먼저 해서, 못 남기면 상태도 바꾸지 않는다(까닭 없이 닫힌 행이 남지 않게)
 * @intent principle:data.no-loss@2 principle:data.fail-loudly@1
 */
export async function settleReport(port: FeedbackInbox | null, row: string, state: FeedbackState, why: { link?: string; notes?: string; on: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const { link, notes, on } = why;
  const place = link === undefined ? null : fixedPlace(link);
  if (place && !place.ok) return place;
  if (!port?.setValues) return { ok: false, error: "원천 키가 없거나 받는 함이 행 고치기를 몰라요" };
  const said = [link, notes?.trim()].filter(Boolean).join(" · ");
  if (said) {
    if (!port.appendBody) return { ok: false, error: "받는 함이 본문 덧붙이기를 몰라 고친 곳·까닭을 남길 수 없어요: 상태도 바꾸지 않았어요" };
    const a = await port.appendBody(row, `${on} ${FEEDBACK_STATES[state]}: ${said}`);
    if (!a.ok) return { ok: false, error: `고친 곳·까닭을 본문에 덧붙이지 못해 상태도 바꾸지 않았어요: ${a.error}` };
  }
  return port.setValues(row, { [FEEDBACK_FIELDS.state]: FEEDBACK_STATES[state] });
}

/** 고친 제보가 남길 샌 줄(재기 계약을 모르는 모양: 문이 재기의 leak으로 옮긴다) */
export type ReportLeak = { rule: string; cause: string | undefined; at?: string; ref: string; fixed: string; fixedAt?: string };

/** 제보 행 하나를 id(앞부분 6자 이상도)로 찾는다 */
export function reportRowOf(rows: readonly InboxRow[], id: string): InboxRow | null {
  const hit = rows.filter((r) => r.id === id || (id.length >= 6 && r.id.startsWith(id)));
  return hit.length === 1 ? hit[0]! : null;
}

/** 원천의 생성시각 값(`2026-11-16 03:12:00.123+00` 같은 꼴도) → UTC ISO 밀리초. 못 읽으면 undefined */
export function createdIso(v: unknown): string | undefined {
  if (typeof v !== "string" || !v.trim()) return undefined;
  const t = [v, v.trim().replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00")].map(Date.parse).find(Number.isFinite);
  return t === undefined ? undefined : new Date(t).toISOString();
}

/**
 * 고침으로 닫는 제보가 남길 샌 줄(순수). 제보함은 사람·에이전트가 잡은 고장이 들어오는 곳이라(사람과 다른 에이전트·다른 저장소 세션이 낸다),
 * 버그를 고침으로 닫을 때 어느 규칙이 왜 샜나를 함께 적게 한다: 잡은 쪽은 제보만 내고 `leak`을 부르는 기억에 기대지 않는다(2026-11-27, 전화 대화 ee2eebb41080282e7d9e 차례 5).
 * 샌 때는 제보가 들어온 때(본 때라 실제로 샌 때보다 늦을 수 있다: 걸린 때를 줄여 잴 뿐 부풀리지 않는다), ref는 제보 행(`feedback:<행 id>`), 반영한 곳은 고친 링크.
 * 버그가 아닌 제보(바람·질문)는 규칙을 주면 적고, 안 주면 적지 않는다.
 * 새 제보를 받지 않는 함(open: false)은 남은 옛 행을 비우기만 한다: 버그도 규칙을 주면 적고, 안 주면 그냥 닫는다. 꼭 받으면 모르는 까닭을 지어 적거나 고친 것을 "안 함"으로 닫게 된다(2026-12-31, 전화 대화 e6d11111fd3bce8a214b 차례 5)
 * @intent principle:meta.check-over-memory@2 principle:meta.measure@3 principle:data.fail-loudly@1
 */
export function reportLeak(r: InboxRow, state: FeedbackState, why: { rule?: string; cause?: string; link?: string; fixedAt?: string }, box: { open: boolean }): { ok: true; leak: ReportLeak | null } | { ok: false; error: string } {
  const bug = r.values[FEEDBACK_FIELDS.kind] === FEEDBACK_KINDS.bug;
  if (state !== "fixed") return why.rule === undefined ? { ok: true, leak: null } : { ok: false, error: `--rule은 고침(fixed)으로 닫을 때만 줘요` };
  if (why.rule === undefined) {
    if (!bug || !box.open) return { ok: true, leak: null };
    return { ok: false, error: `버그를 고침으로 닫을 때는 어느 규칙이 왜 샜나를 함께 적어요: ${NEURON_CLI} feedback set ${r.id} fixed --link <고친 PR|change:<바뀐 기록 행 id>> --rule <규칙 id> --cause <missing|unfound|misread|ignored> [--fixed-at <고친 PR이 합쳐진 때>](규칙이 없었으면 --rule unknown --cause missing). 상태는 바꾸지 않았어요` };
  }
  if (!why.link) return { ok: false, error: "샌 줄의 반영한 곳이 없어요: --link <고친 PR|change:<바뀐 기록 행 id>>를 함께 줘요" };
  const at = createdIso(r.values[FEEDBACK_FIELDS.created]);
  return { ok: true, leak: { rule: why.rule, cause: why.cause, ...(at ? { at } : {}), ref: `feedback:${r.id}`, fixed: why.link, ...(why.fixedAt ? { fixedAt: why.fixedAt } : {}) } };
}

/**
 * neuron이 스스로 내는 행(다시 볼 것)의 짝: 같은 제목·보낸 곳의 열린 제보 id. 순수.
 * 합쳐지지 않은 apply(버린 가지·다시 돈 apply)도 행을 내서, 짝을 보지 않으면 같은 행이 여러 번 쌓이고 갚아도 마지막 것만 닫혔다(2026-11-05 돌아보기)
 */
export function sameOpenReports(rows: readonly InboxRow[], title: string, from: string): string[] {
  return openReports(rows).filter((r) => r.title === title && r.from === from).map((r) => r.id);
}
