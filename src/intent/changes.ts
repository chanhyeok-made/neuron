/**
 * 의도의 바뀐 기록(순수): 원천 의도 행을 더하고·고치고·지울 때마다 무엇이(전·뒤), 왜(까닭·근거), 누가 허락했나를 기록 데이터베이스에 행 하나로 남긴다.
 * 지우기는 행을 없애지 않고 상태를 "안 씀"으로 두고 판을 올린다(데이터를 잃지 않는다). 전역 문서(메타·전역 원칙)를 바꾸려면 사람의 허락 글이 있어야 한다.
 * 기록과 원천이 어긋나면(기록 없이 바뀐 행, 원천에서 지워진 행) check가 알린다: 의도마다 마지막 기록의 지문이 지금 행의 지문과 같아야 한다.
 * 2026-11-12 결정: 허락 단계까지, 바뀐 기록은 지우기·더하기·고치기를 모두 맥락과 함께 분명히 남긴다(전화 대화 039eba465bc1e0b9b98b 차례 9)
 * @intent rule:neuron.intent-changes@1 rule:neuron.versions@1 principle:meta.versioned@2 principle:meta.worklog@3 principle:data.no-loss@2
 */
import { textPrint } from "./format";
import { type FieldSpec, renderIntents, type RowIntent, type RowLike } from "./rows";
import { INTENT_ATTRS, INTENT_KINDS, INTENT_RELATIONS, type IntentAttr, type IntentKind, type IntentRelation } from "./vocabulary";

/** 바뀜의 종류. 처음 기록은 기록을 시작할 때 이미 있던 의도(바뀐 것이 아니라 그때의 모양을 남긴다) */
export const CHANGE_OPS = { seed: "처음 기록", add: "더하기", edit: "고치기", retire: "지우기" } as const;
export type ChangeOp = keyof typeof CHANGE_OPS;
/** 기록 데이터베이스의 칸 이름(사람이 원천에서 보는 이름) */
export const CHANGE_FIELDS = { intent: "의도", op: "바뀜", rev: "판", print: "지문", doc: "원천", why: "까닭", link: "근거", approval: "허락", by: "누가" } as const;
export const CHANGE_SCHEMA: readonly FieldSpec[] = [
  { name: CHANGE_FIELDS.intent, type: "text", required: true },
  { name: CHANGE_FIELDS.op, type: "select", required: true, options: Object.values(CHANGE_OPS) },
  { name: CHANGE_FIELDS.rev, type: "number", required: true },
  { name: CHANGE_FIELDS.print, type: "text", required: true },
  { name: CHANGE_FIELDS.doc, type: "text", required: true },
  { name: CHANGE_FIELDS.why, type: "text", required: true },
  { name: CHANGE_FIELDS.link, type: "text" },
  { name: CHANGE_FIELDS.approval, type: "text" },
  { name: CHANGE_FIELDS.by, type: "text" },
];
/** 지운 의도의 상태(행은 남는다) */
export const RETIRED = "안 씀";

/** 기록 한 줄 */
export type ChangeEntry = { intent: string; op: ChangeOp; rev: number; print: string; doc: string; why: string; link?: string; approval?: string; by?: string };

/** 의도의 지문: 뜻을 이루는 칸(종류·판·제목·글·관계·속성)이 하나라도 바뀌면 달라진다. 관계·속성은 차례와 상관없이 같은 지문 */
export function intentPrint(x: RowIntent): string {
  const links = x.links.map((l) => `${l.relation}=${l.to}`).sort();
  const attrs = Object.entries(x.attrs ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).sort();
  const text = [x.id, x.kind, String(x.rev), x.title.trim(), x.text.trim(), ...links, "|", ...attrs].join("\n");
  return textPrint(text);
}

const OP_OF = Object.fromEntries((Object.entries(CHANGE_OPS) as [ChangeOp, string][]).map(([k, v]) => [v, k])) as Record<string, ChangeOp>;
/** 기록 행 → 기록(만든 차례 그대로). 모양이 틀린 행은 problems로 */
export function entriesOfRows(rows: readonly RowLike[]): { entries: ChangeEntry[]; problems: string[] } {
  const entries: ChangeEntry[] = [];
  const problems: string[] = [];
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  for (const r of rows) {
    const v = r.values;
    const intent = str(v[CHANGE_FIELDS.intent]), op = OP_OF[String(v[CHANGE_FIELDS.op] ?? "")], rev = v[CHANGE_FIELDS.rev], print = str(v[CHANGE_FIELDS.print]), doc = str(v[CHANGE_FIELDS.doc]), why = str(v[CHANGE_FIELDS.why]);
    if (!intent || !op || typeof rev !== "number" || !print || !doc || !why) { problems.push(`기록 행 "${r.title}": 의도·바뀜·판·지문·원천·까닭이 비었거나 모양이 달라요`); continue; }
    const link = str(v[CHANGE_FIELDS.link]), approval = str(v[CHANGE_FIELDS.approval]), by = str(v[CHANGE_FIELDS.by]);
    entries.push({ intent, op, rev, print, doc, why, ...(link ? { link } : {}), ...(approval ? { approval } : {}), ...(by ? { by } : {}) });
  }
  return { entries, problems };
}

/** 의도마다 마지막 기록 */
export function lastEntries(log: readonly ChangeEntry[]): Map<string, ChangeEntry> {
  const out = new Map<string, ChangeEntry>();
  for (const e of log) out.set(e.intent, e);
  return out;
}

/** 원천 문서 하나에서 읽은 의도(어느 문서의 몇째 행인가까지) */
export type DocIntents = { doc: string; topic: string; intents: readonly RowIntent[] };

/** 기록과 원천이 어긋난 곳: 기록 없이 생긴·바뀐 의도, 원천에서 사라진 의도(마지막 기록은 남아 있다). 읽은 문서만 본다(못 읽은 문서를 지운 것으로 읽지 않는다) */
export type Drift = { unlogged: { id: string; doc: string; topic: string; known: boolean }[]; removed: { id: string; doc: string; last: ChangeEntry }[] };
export function changeDrift(docs: readonly DocIntents[], log: readonly ChangeEntry[]): Drift {
  const last = lastEntries(log);
  const here = new Set(docs.flatMap((d) => d.intents.map((x) => x.id)));
  const read = new Set(docs.map((d) => d.doc));
  const unlogged = docs.flatMap((d) => d.intents.filter((x) => last.get(x.id)?.print !== intentPrint(x)).map((x) => ({ id: x.id, doc: d.doc, topic: d.topic, known: last.has(x.id) })));
  const removed = [...last.values()].filter((e) => read.has(e.doc) && !here.has(e.intent)).map((e) => ({ id: e.intent, doc: e.doc, last: e }));
  return { unlogged, removed };
}

/** 고칠 것(사람·에이전트가 주는 것). 없는 칸은 그대로 둔다. 속성 값 ""는 그 속성을 비운다 */
export type IntentPatch = { title?: string; text?: string; attrs?: IntentAttrsPatch; links?: readonly { relation: IntentRelation; to: string }[] };
export type IntentAttrsPatch = Partial<Record<IntentAttr, string>>;
export type ChangeRequest =
  | ({ op: "add"; id: string; doc: string; topic: string } & IntentPatch)
  | ({ op: "edit"; id: string } & IntentPatch)
  | { op: "retire"; id: string; movedTo?: string }
  /** 원천에서 이미 바뀐 것(앱에서 손으로 고친 것)을 뒤에 적는다 */
  | { op: "record"; id: string };
/** 확인한 허락: ref는 대화#차례, ask는 허락한 부탁 글(card false면 허락 글 자체), by는 허락한 사람. direct는 허락할 사람 본인이 화면에서 직접 바꾼 것(부탁 글이 없다) */
export type Approved = { ref: string; ask: string; by: string; at: string; card?: false; direct?: true };
/**
 * 허락 근거 절(바뀐 기록 본문·뺀 까닭이 같은 말): 누가·언제·원문을 베낀다. 전화망이 글을 30일만 쥐어(2026-12-05부터, 대화 1c7af7a7a25bf74065ec)
 * 주소(대화#차례)만 적으면 근거가 사라진다
 */
export const approvedLines = (a: Approved): string[] => a.direct ? [`${a.by}이 ${a.at}에 화면에서 직접 바꿨어요(이 층을 허락하는 사람 본인).`] : [`${a.by}이 ${a.at}에 허락했어요(전화 대화 ${a.ref.replace("#", " 차례 ")}). ${a.card === false ? "허락 글" : "허락한 부탁"}:`, "", ...a.ask.split("\n").map((l) => `> ${l}`)];
/**
 * 이 바꿈을 낳은 사람 글(--said)의 원문: 전화망이 글을 며칠만 쥐어도 근거가 기록에 남게 베낀다(전화 대화 7029fb37e3d985367e8a 차례 3).
 * by는 글쓴이(대화의 이름, 없으면 번호): 대화가 지워지면 누가 한 말인지도 기록에만 남는다(전화 대화 a0ff367fd26a3190acc8 차례 1)
 */
export type Heard = { ref: string; body: string; at: string; by: string; from?: string; via?: string };
/** 사람 글 원문을 남기는 절(바뀐 기록·제안 본문이 같은 모양) */
export const heardLines = (h: Heard): string[] => ["## 사람 말", `${h.by}이 ${h.at}에 한 말(전화 대화 ${h.ref.replace("#", " 차례 ")}):`, ...(h.from ? [`글쓴이 번호: ${h.from}`] : []), ...(h.via ? [`서버 인용을 받은 곳: 대화 ${h.via.replace("#", " 차례 ")}`] : []), "", ...h.body.split("\n").map((l) => `> ${l}`)];
/** 목록에 없는 차례: 전화망이 지운 차례(gone 안)면 그렇게, 아니면 없는 차례로 말한다 */
export const turnMissing = (conv: string, seq: number, gone = 0): string =>
  seq <= gone ? `대화 ${conv} 차례 ${seq}는 전화망이 지웠어요(차례 ${gone}까지 지움, 글을 쥐는 기한이 지났어요)` : `대화 ${conv}에 차례 ${seq}가 없어요`;
export type ChangeMeta = { why: string; link?: string; approved?: Approved | null; by?: string };
/** 지금 원천의 의도(행 id·글 판까지) */
export type SourceIntent = RowIntent & { doc: string; topic: string; rowId: string; revision: number };

/** 계획: 원천 행에 쓸 것(record면 없다)과 기록 한 줄, 기록 행의 글 */
/** clear: 이 종류가 쓰지 않는데 원천 행에 남은 관계 칸(고치기가 비운다) */
export type ChangePlan = { op: ChangeOp; before: RowIntent | null; after: RowIntent | null; target: { doc: string; topic: string; rowId?: string; revision?: number }; entry: ChangeEntry; write: boolean; clear: IntentRelation[] };

const sameText = (a?: string, b?: string) => (a ?? "").trim() === (b ?? "").trim();
const asRow = ({ id, kind, title, rev, text, links, attrs }: RowIntent): RowIntent => ({ id, kind, title, rev, text, links, ...(attrs && Object.keys(attrs).length ? { attrs } : {}) });
const patched = (x: RowIntent, p: IntentPatch, rev: number): RowIntent => {
  const attrs = { ...(x.attrs ?? {}) };
  for (const [k, v] of Object.entries(p.attrs ?? {}) as [IntentAttr, string][]) if (v.trim()) attrs[k] = v.trim(); else delete attrs[k];
  return asRow({ ...x, rev, title: p.title?.trim() ?? x.title, text: p.text?.trim() ?? x.text, links: p.links ? [...p.links] : x.links, attrs });
};

/** 속성·관계 값의 모양(쓰기 전에 막는다: 원천이 칸 제약을 꺼 둔 데이터베이스도 있다) */
function patchProblems(kind: IntentKind, p: IntentPatch): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(p.attrs ?? {})) {
    if (!Object.hasOwn(INTENT_ATTRS, k)) { out.push(`모르는 속성 "${k}"(있는 것: ${Object.keys(INTENT_ATTRS).join("·")})`); continue; }
    const options = INTENT_ATTRS[k as IntentAttr].options as readonly string[] | null;
    if (options && v && !options.includes(v)) out.push(`속성 "${k}"는 ${options.join("·")} 가운데 하나예요(받은 것 ${v})`);
  }
  for (const l of p.links ?? []) {
    const r = Object.hasOwn(INTENT_RELATIONS, l.relation) ? INTENT_RELATIONS[l.relation] : undefined;
    if (!r) out.push(`모르는 관계 "${l.relation}"(있는 것: ${Object.keys(INTENT_RELATIONS).join("·")})`);
    else if (r.from !== kind) out.push(`${INTENT_KINDS[kind]}에는 관계 "${l.relation}"를 쓰지 않아요`);
  }
  return out;
}

/**
 * 바꿀 것 하나를 계획한다(쓰지 않는다): 지금 원천의 의도와 기록을 보고, 고칠 행과 남길 기록을 낸다. 막을 것은 problems로(아무것도 쓰지 않는다).
 * - 모두: 까닭이 있어야 하고, 근거는 https 주소. 전역 문서면 확인한 허락이 있어야 한다
 * - 더하기: 없는 id(지운 것도 있는 것이다), id는 종류로 시작, 제목이 있어야, 판 1
 * - 고치기: 있는 id, 바뀐 것이 있어야, 판 +1. 지운 의도는 고치지 않는다
 * - 지우기: 있는 id, 상태를 안 씀으로, 판 +1(행은 남는다)
 * - 뒤에 적기: 원천의 지금 모양을 기록에 남긴다(원천에서 사라졌으면 지우기로)
 * 고치기·지우기 전에 그 의도가 기록과 맞아야 한다: 앞서 기록 없이 바뀐 것을 먼저 뒤에 적는다(전 글이 기록에 있어야 이번 바뀜을 읽는다)
 */
export function planChange(req: ChangeRequest, now: readonly SourceIntent[], log: readonly ChangeEntry[], meta: ChangeMeta, isGlobal: (doc: string) => boolean): { ok: true; plan: ChangePlan } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  if (!meta.why?.trim()) problems.push("까닭(--why)이 없어요: 무엇을 왜 바꾸는지, 어떤 일에서 나왔는지 적어요");
  if (meta.link !== undefined && !/^https:\/\/\S+$/.test(meta.link)) problems.push("근거(--link)는 https 주소예요(스레드·PR·제보)");
  const cur = now.find((x) => x.id === req.id);
  const last = lastEntries(log).get(req.id);
  const doc = req.op === "add" ? req.doc : cur?.doc ?? last?.doc;
  if (!doc) return { ok: false, problems: [...problems, `의도 ${req.id}가 원천에도 기록에도 없어요`] };
  if (isGlobal(doc) && !meta.approved) problems.push(`${req.id}는 전역 문서(메타·전역 원칙)의 의도예요: 사람의 허락이 있어야 바꿔요(허락 받는 법은 지시 글 '의도' 절에 있어요, 받은 허락은 --approval로 줘요)`);
  const inSync = !cur || last?.print === intentPrint(cur);
  const entryOf = (op: ChangeOp, x: RowIntent | null, rev: number, print: string): ChangeEntry => ({
    intent: req.id, op, rev, print, doc, why: meta.why.trim(), ...(meta.link ? { link: meta.link } : {}), ...(meta.approved ? { approval: meta.approved.ref } : {}), ...(meta.by ? { by: meta.by } : {}),
  });
  const target = cur ? { doc: cur.doc, topic: cur.topic, rowId: cur.rowId, revision: cur.revision } : { doc, topic: req.op === "add" ? req.topic : "" };
  const done = (op: ChangeOp, before: RowIntent | null, after: RowIntent | null, write: boolean) =>
    problems.length ? { ok: false as const, problems } : { ok: true as const, plan: { op, before, after, target, write, clear: write ? [...(cur?.stray ?? [])] : [], entry: entryOf(op, after, after?.rev ?? last?.rev ?? 0, after ? intentPrint(after) : last!.print) } };

  if (req.op === "add") {
    if (cur || last) return { ok: false, problems: [...problems, `${req.id}는 이미 ${cur ? "원천에 있어요" : "기록에 있어요(지운 의도의 id는 다시 쓰지 않아요)"}: 고치기(edit)를 써요`] };
    const kind = req.id.split(":")[0] as IntentKind;
    if (!Object.hasOwn(INTENT_KINDS, kind)) problems.push(`id ${req.id}는 종류(${Object.keys(INTENT_KINDS).join("·")})와 :로 시작해요`);
    if (!req.title?.trim()) problems.push("제목(--title)이 없어요");
    if (Object.hasOwn(INTENT_KINDS, kind)) problems.push(...patchProblems(kind, req));
    const after = patched({ id: req.id, kind, title: "", rev: 1, text: "", links: [] }, req, 1);
    return done("add", null, after, true);
  }
  if (req.op === "record") {
    if (cur && inSync) return { ok: false, problems: [...problems, `${req.id}는 기록과 맞아요: 뒤에 적을 바뀜이 없어요`] };
    if (!cur) return done("retire", null, null, false);
    const op: ChangeOp = !last ? "add" : cur.attrs?.["상태"] === RETIRED ? "retire" : "edit";
    return done(op, null, asRow(cur), false);
  }
  if (!cur) return { ok: false, problems: [...problems, `${req.id}가 원천에 없어요${last ? `(기록엔 있어요: 원천에서 행이 지워졌으면 record로 지우기를 뒤에 적어요)` : ""}`] };
  if (!inSync) problems.push(`${req.id}는 기록 없이 바뀐 것이 있어요: 먼저 \`intent record ${req.id} --why "<그때 까닭>"\`로 뒤에 적어요`);
  if (cur.attrs?.["상태"] === RETIRED) return { ok: false, problems: [...problems, `${req.id}는 지운 의도예요: 고치지 않고 새 id로 더해요`] };
  if (req.op === "retire") {
    if (req.movedTo && !now.some((x) => x.id === req.movedTo)) problems.push(`옮긴 곳 ${req.movedTo}가 원천에 없어요`);
    const after = patched(cur, { attrs: { "상태": RETIRED, ...(req.movedTo ? { "옮긴 곳": `\`${req.movedTo}\`` } : {}) } }, cur.rev + 1);
    return done("retire", asRow(cur), after, true);
  }
  problems.push(...patchProblems(cur.kind, req));
  const next = patched(cur, req, cur.rev + 1);
  const same = sameText(next.title, cur.title) && sameText(next.text, cur.text) && intentPrint({ ...next, rev: cur.rev }) === intentPrint(cur);
  // 쓰지 않는 관계 칸만 비우는 고치기는 뜻이 그대로라 판을 올리지 않는다(그 의도를 구현한 곳이 다시 볼 것이 되지 않게)
  const after = same && cur.stray?.length ? { ...next, rev: cur.rev } : next;
  if (same && !cur.stray?.length) problems.push(`${req.id}에 바뀐 것이 없어요(--title·--text·--attr·--rel 가운데 하나를 줘요)`);
  return done("edit", asRow(cur), after, true);
}

/**
 * 처음 기록: 바뀐 기록(처음 기록이 아닌 것)이 아직 없는 문서의 의도마다 지금 모양을 남긴다. 이미 처음 기록한 의도는 건넌다(멈춘 데서 이어 간다).
 * 바뀐 기록이 하나라도 생긴 문서는 쓰지 않는다: 그 뒤의 바뀜을 처음 기록으로 가리지 않게
 */
export function seedEntries(docs: readonly DocIntents[], log: readonly ChangeEntry[], meta: { why: string; link?: string; by?: string }): { entries: { entry: ChangeEntry; after: RowIntent }[]; skipped: string[] } {
  const logged = new Set(log.filter((e) => e.op !== "seed").map((e) => e.doc));
  const seen = new Set(log.map((e) => e.intent));
  const entries = docs.filter((d) => !logged.has(d.doc)).flatMap((d) => d.intents.filter((x) => !seen.has(x.id)).map((x) => ({ after: x, entry: { intent: x.id, op: "seed" as const, rev: x.rev, print: intentPrint(x), doc: d.doc, why: meta.why.trim(), ...(meta.link ? { link: meta.link } : {}), ...(meta.by ? { by: meta.by } : {}) } })));
  return { entries, skipped: docs.filter((d) => logged.has(d.doc)).map((d) => d.topic) };
}

/** 의도 하나를 사본과 같은 Markdown으로(기록 행의 전·뒤) */
const shown = (x: RowIntent) => renderIntents("", [x]).trim();

/** 기록 행(제목·글·칸 값): 사람이 원천에서 행 하나만 열어도 무엇이 어떻게 왜 바뀌었는지 보이게 */
export function changeRow(e: ChangeEntry, before: RowIntent | null, after: RowIntent | null, approved?: Approved | null, last?: ChangeEntry, heard?: Heard | null): { title: string; body: string; values: Record<string, string | number> } {
  const from = before?.rev ?? last?.rev;
  const title = `${CHANGE_OPS[e.op]} ${e.intent} 판 ${from !== undefined && e.op !== "seed" && e.op !== "add" ? `${from}→` : ""}${e.rev}`;
  const body = [
    "## 까닭", e.why, ...(e.link ? ["", `근거: ${e.link}`] : []),
    ...(approved ? ["", "## 허락", ...approvedLines(approved)] : []),
    ...(heard ? ["", ...heardLines(heard)] : []),
    ...(before ? ["", `## 전 (판 ${before.rev})`, shown(before)] : []),
    ...(after ? ["", `## 뒤 (판 ${after.rev})`, shown(after)] : e.op === "retire" ? ["", "## 뒤", `원천에서 행이 사라졌어요. 마지막 기록(판 ${e.rev})의 글이 이 기록 앞 행에 있어요`] : []),
  ].join("\n");
  const values: Record<string, string | number> = { [CHANGE_FIELDS.intent]: e.intent, [CHANGE_FIELDS.op]: CHANGE_OPS[e.op], [CHANGE_FIELDS.rev]: e.rev, [CHANGE_FIELDS.print]: e.print, [CHANGE_FIELDS.doc]: e.doc, [CHANGE_FIELDS.why]: e.why };
  if (e.link) values[CHANGE_FIELDS.link] = e.link;
  if (e.approval) values[CHANGE_FIELDS.approval] = e.approval;
  if (e.by) values[CHANGE_FIELDS.by] = e.by;
  return { title, body, values };
}

/** 허락 글 자리(대화 id#차례) */
export function approvalRef(s: string): { conv: string; seq: number } | null {
  const m = /^([A-Za-z0-9]{20})#(\d+)$/.exec(s.trim());
  return m ? { conv: m[1]!, seq: Number(m[2]) } : null;
}
/** 대화의 글(전화망 read가 주는 것 가운데 쓰는 칸) */
export type PhoneMessage = { seq: number; from: string; kind: string; body: string; at: string };
/**
 * 허락 확인(순수): 그 차례가 허락하는 사람(approvers의 번호)이 쓴 허락 글(kind approval, "허락해요(허락 부탁 N)")이고, 가리킨 N번이 허락 부탁이며 그 글에 이 의도 id가 있어야 한다.
 * 다른 일에 받은 허락을 이 의도에 쓰지 않게 부탁 글에서 id를 찾는다.
 * 쓴 번호를 보는 까닭: 사람 번호를 가진 누구나 approval을 쓸 수 있어, 사람이 여럿인 조직에서는 그 층을 허락할 수 없는 사람의 허락으로 메타·전역 원칙이 바뀐다(설계 bade2e13 걸음 1, 2026-11-18)
 */
export function approvalOf(ref: { conv: string; seq: number }, messages: readonly PhoneMessage[], intentId: string, approvers: readonly string[], labels: Readonly<Record<string, string>> = {}, gone = 0): { ok: true; approved: Approved } | { ok: false; problem: string } {
  const m = messages.find((x) => x.seq === ref.seq);
  if (!m) return { ok: false, problem: turnMissing(ref.conv, ref.seq, gone) };
  const n = m.kind === "approval" ? /^허락해요\(허락 부탁 (\d+)\)$/.exec(m.body.trim()) : null;
  if (!n) return { ok: false, problem: `대화 ${ref.conv} 차례 ${ref.seq}는 허락 글이 아니에요(사람이 허락 부탁에 허락해요를 누른 글을 줘요)` };
  const who = (x: string) => (Object.hasOwn(labels, x) ? `${labels[x]}(${x})` : x);
  if (!approvers.includes(m.from)) return { ok: false, problem: `대화 ${ref.conv} 차례 ${ref.seq}의 허락은 ${who(m.from)}이 썼어요: 이 층을 허락하는 사람(${approvers.map(who).join(", ") || "없음"})의 허락이 아니에요` };
  const ask = messages.find((x) => x.seq === Number(n[1]));
  if (!ask && Number(n[1]) <= gone) return { ok: false, problem: `허락 글이 가리킨 허락 부탁: ${turnMissing(ref.conv, Number(n[1]), gone)}` };
  if (!ask || !ask.body.startsWith("[허락 부탁]")) return { ok: false, problem: `허락 글이 가리킨 차례 ${n[1]}의 허락 부탁을 읽지 못했어요` };
  // id 하나로 맞는지 본다(글자 포함이 아니라): rule:a.b의 허락이 rule:a.bc·rule:a.b.c를 바꾸는 데 쓰이지 않게(review F19). 뒤의 @판·문장 끝 마침표는 된다
  const whole = new RegExp(`(?<![\\w.:-])${intentId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-]|\\.[\\w])`);
  if (!whole.test(ask.body)) return { ok: false, problem: `허락 부탁(차례 ${n[1]})에 ${intentId}가 없어요: 이 의도를 바꾸는 허락이 아니에요` };
  return { ok: true, approved: { ref: `${ref.conv}#${ref.seq}`, ask: ask.body.replace(/^\[허락 부탁\]\n?/, "").trim(), by: (Object.hasOwn(labels, m.from) ? labels[m.from] : undefined) ?? m.from, at: m.at } };
}

/**
 * 허락 글 베끼기(순수): 누가 무엇을 허락했나만 베끼고, 그 허락이 이 바꿈에 맞나는 판정하지 않는다(판정이 있는 곳은 approvalOf).
 * 허락 카드에 누른 허락이면 그 부탁 글을, 아니면(카드가 지워졌거나 글로 한 허락) 그 글 자체를 베낀다. 글이 없으면 분명히 실패한다
 */
export function approvalCopyOf(ref: { conv: string; seq: number }, messages: readonly PhoneMessage[], labels: Readonly<Record<string, string>> = {}, gone = 0): { ok: true; approved: Approved } | { ok: false; problem: string } {
  const m = messages.find((x) => x.seq === ref.seq);
  if (!m) return { ok: false, problem: turnMissing(ref.conv, ref.seq, gone) };
  const n = m.kind === "approval" ? /^허락해요\(허락 부탁 (\d+)\)$/.exec(m.body.trim()) : null;
  const ask = n ? messages.find((x) => x.seq === Number(n[1]) && x.body.startsWith("[허락 부탁]")) : undefined;
  const base = { ref: `${ref.conv}#${ref.seq}`, by: (Object.hasOwn(labels, m.from) ? labels[m.from] : undefined) ?? m.from, at: m.at };
  return { ok: true, approved: ask ? { ...base, ask: ask.body.replace(/^\[허락 부탁\]\n?/, "").trim() } : { ...base, ask: m.body.trim(), card: false } };
}

/** 기록과 원천이 어긋난 것을 사람이 읽는 줄로(check·intent log가 같은 말) */
export function driftLines(d: Drift, cli: string): string[] {
  return [
    ...d.unlogged.map((u) => `${u.topic} ${u.id}: ${u.known ? "기록 없이 바뀌었어요" : "기록 없이 생겼어요"}. \`${cli} intent record ${u.id} --why "<까닭>" [--link <근거>]\`로 뒤에 적어요`),
    ...d.removed.map((r) => `${r.id}: 원천에서 행이 지워졌어요(마지막 기록 판 ${r.last.rev}의 글은 기록에 남아 있어요). 행은 지우지 않고 상태를 안 씀으로 둬요: 다시 만들어 지우기로 두거나 \`${cli} intent record ${r.id} --why "<까닭>"\`로 뒤에 적어요`),
  ];
}
