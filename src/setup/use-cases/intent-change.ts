/**
 * 원천 의도 바꾸기와 바뀐 기록(neuron intent add|edit|retire|record|log): 원천을 지금 읽고(사본 층을 건너), 허락을 확인하고, 계획(intent/changes.ts 순수)대로 행을 쓴 뒤 기록 행을 남긴다.
 * 쓰는 차례는 행 → 기록이다. 기록을 못 쓰면 쓰려던 기록을 그대로 보여 주고 실패한다(잃지 않는다): check도 기록 없는 바뀜으로 알린다
 * @intent rule:neuron.intent-changes@1 principle:data.no-loss@2 principle:data.fail-loudly@1
 */
import { type Approved, approvalOf, type Heard, approvalRef, changeDrift, changeRow, type ChangeEntry, type ChangeRequest, type DocIntents, driftLines, entriesOfRows, lastEntries, planChange, seedEntries, type SourceIntent } from "../../intent/changes";
import { INTENT_FIELDS, intentsOfRows, type RowIntent, type RowLike } from "../../intent/rows";
import { INTENT_KINDS, INTENT_RELATIONS, type IntentRelation } from "../../intent/vocabulary";
import { NEURON_CLI } from "../../contracts/cli";
import type { NeuronConfig } from "../domain/config";
import type { SourceDoc } from "../domain/facts";
import { docsOf, editableOf, GLOBAL_APPROVERS, isGlobalPrinciple } from "../modules/intent";
import type { Approvals, DocSource, NoPhone, SourceStore, SourceWrites } from "../ports";
import { type FieldDef, PART_SCHEMAS } from "../domain/source-schema";
import { PRODUCT } from "../../contracts/neuron-package";

type I = NonNullable<NeuronConfig["intent"]>;
export type { IntentRelation };
export type IntentChangePorts = { docs: DocSource; writes: SourceWrites | null; approvals: Approvals | NoPhone };
/** direct: 허락할 사람 본인이 화면에서 직접 바꾸는 때(부르는 쪽 서버가 그 사람임을 확인하고 준다, 명령은 주지 않는다) */
export type ChangeArgs = { why?: string; link?: string; approval?: string; by?: string; heard?: Heard; direct?: { by: string; at: string } };
type Out = { ok: boolean; lines: string[] };

export const NO_CHANGELOG = `바뀐 기록 데이터베이스가 없어요: \`${NEURON_CLI} intent log init\`으로 .dna 아래에 만들어요(프로젝트 DB에 바뀐 기록으로 적혀 ${PRODUCT}이 찾아요, 선언 없는 자리에서도 돼요)`;

/** 원천 문서 하나의 의도(행 id·글 판까지). 모양이 틀린 행은 빼고 problems로 */
function intentsOfDoc(doc: string, topic: string, d: SourceDoc): { intents: SourceIntent[]; problems: string[] } {
  const intents: SourceIntent[] = [];
  const problems: string[] = [];
  for (const row of d.rows ?? []) {
    const r = intentsOfRows([row as unknown as RowLike]);
    problems.push(...r.problems);
    for (const x of r.intents) intents.push({ ...x, doc, topic, rowId: row.id, revision: row.revision });
  }
  return { intents, problems };
}

/** 주인인 원천과 기록을 지금 읽는다(사본 층을 건너). others: 관계가 가리킬 수 있는 다른 선언 문서도(못 읽어도 막지 않는다) */
async function readNow(c: I, docs: DocSource, others: boolean) {
  const owned = editableOf(c);
  const read = async (id: string) => docs.read(id, { fresh: true });
  const got = await Promise.all(owned.map(async (d) => ({ ...d, r: await read(d.doc) })));
  const failed = got.filter((g) => !g.r.ok).map((g) => `${g.topic}(${g.doc}): ${(g.r as { error?: string }).error ?? "읽지 못함"}`);
  const sources = got.filter((g) => g.r.ok).map((g) => ({ ...g, d: g.r as SourceDoc }));
  const now = sources.flatMap((s) => intentsOfDoc(s.doc, s.topic, s.d).intents);
  const extra = others ? (await Promise.all(docsOf(c).filter((d) => !owned.some((o) => o.doc === d.doc)).map(async (d) => { const r = await read(d.doc); return r.ok ? intentsOfDoc(d.doc, d.topic, r).intents : []; }))).flat() : [];
  const log = c.changelog ? await read(c.changelog) : null;
  return { owned, sources, now, all: [...now, ...extra], failed, log };
}

/**
 * 원천 행의 칸 값: 종류·판·속성, 관계는 칸 모양대로(관계 칸은 가리킨 행 id, 글 칸은 `id`).
 * 속성·관계 칸은 의도 스키마에서 "쓸 때 더한다"라, 원천에 없는 칸은 막지 않고 lack으로 돌려 쓰기 전에 더한다(`dna fields`는 고를 수 있는 칸을 더하지 않는다).
 * 2026-11-14 한 소비 저장소가 규칙 행에 적용 조건을 달려다 "칸이 없어요 → neuron fields"로 막혔고, neuron fields는 그 칸을 더하지 않아 길이 닫혀 있었다(전화 대화 5f228ff4)
 */
function valuesOf(x: RowIntent, before: RowIntent | null, fields: SourceDoc["fields"], all: readonly SourceIntent[]): { values: Record<string, unknown>; problems: string[]; lack: FieldDef[] } {
  const values: Record<string, unknown> = {};
  const problems: string[] = [];
  const lack: FieldDef[] = [];
  if (!before) Object.assign(values, { [INTENT_FIELDS.id]: x.id, [INTENT_FIELDS.kind]: INTENT_KINDS[x.kind] });
  values[INTENT_FIELDS.rev] = x.rev;
  const names = new Set((fields ?? []).map((f) => f.name));
  for (const k of new Set([...Object.keys(x.attrs ?? {}), ...Object.keys(before?.attrs ?? {})]) as Set<keyof NonNullable<RowIntent["attrs"]>>) {
    const v = x.attrs?.[k] ?? "";
    if (v === (before?.attrs?.[k] ?? "")) continue;
    if (!names.has(k)) {
      const def = PART_SCHEMAS.rules.fields.find((f) => f.name === k);
      if (!def) { problems.push(`속성 "${k}"은 의도 스키마에 없어요`); continue; }
      if (!v) continue; // 없는 칸을 비우는 것은 할 일이 없다
      lack.push(def);
    }
    values[k] = v;
  }
  const rels = (l: RowIntent["links"]) => (Object.keys(INTENT_RELATIONS) as IntentRelation[]).map((rel) => [rel, l.filter((y) => y.relation === rel).map((y) => y.to).sort().join(",")] as const);
  const was = new Map(rels(before?.links ?? []));
  for (const [rel, to] of rels(x.links)) {
    if (to === (was.get(rel) ?? "")) continue;
    let f: { type: string } | undefined = (fields ?? []).find((y) => y.name === rel);
    // 관계 칸도 속성 칸처럼 원천에 없으면 명세대로 더하고 쓴다: fields로만 세운 조직 규칙 원천에 "구체화하는 원칙"이 없어 첫 행을 쓰지 못했다(대화 efaf4f63d028aebc423a, 2026-11-29)
    if (!f && to) {
      const def = PART_SCHEMAS.rules.fields.find((y) => y.name === rel);
      if (def) { lack.push(def); f = def; }
    }
    if (!f) { problems.push(`원천 데이터베이스에 관계 칸 "${rel}"이 없어요`); continue; }
    const ids = to ? to.split(",") : [];
    if (f.type === "relation") {
      const rows = ids.map((id) => all.find((y) => y.id === id)?.rowId);
      const lost = ids.filter((_, k) => !rows[k]);
      if (lost.length) problems.push(`관계 "${rel}"가 가리킨 ${lost.join(", ")}를 원천에서 찾지 못했어요`);
      values[rel] = rows.filter(Boolean);
    } else values[rel] = ids.map((id) => `\`${id}\``).join(", ");
  }
  return { values, problems, lack };
}

/** 허락 글을 읽어 확인한다(전역 문서만). 없으면 null(계획이 막는다) */
async function approvalFor(a: ChangeArgs, intentId: string, approvals: Approvals | NoPhone): Promise<{ ok: true; approved: Approved | null } | { ok: false; problem: string }> {
  if (a.direct) return { ok: true, approved: { ref: `화면에서 직접(${a.direct.by})`, ask: "", ...a.direct, direct: true } };
  if (!a.approval) return { ok: true, approved: null };
  const ref = approvalRef(a.approval);
  if (!ref) return { ok: false, problem: `--approval은 <대화 id 20자리>#<차례>예요(받은 것 ${a.approval})` };
  if ("missing" in approvals) return { ok: false, problem: `허락을 확인할 전화기가 없어요(${approvals.missing}): 자리가 띄운 세션에서 돌려요` };
  const r = await approvals.read(ref.conv);
  if (!r.ok) return { ok: false, problem: r.error };
  const v = approvalOf(ref, r.messages, intentId, GLOBAL_APPROVERS, r.labels, r.gone);
  return v.ok ? { ok: true, approved: v.approved } : v;
}

/** 의도 하나를 바꾼다(더하기·고치기·지우기·뒤에 적기) */
export async function changeIntent(c: I, p: IntentChangePorts, req: ChangeRequest | ({ op: "add"; id: string; topic: string } & Omit<Extract<ChangeRequest, { op: "add" }>, "op" | "id" | "doc" | "topic">), a: ChangeArgs): Promise<Out> {
  if (!c.changelog) return { ok: false, lines: [NO_CHANGELOG] };
  if (!p.writes) return { ok: false, lines: ["원천 키가 없어 원천에 쓸 수 없어요"] };
  const s = await readNow(c, p.docs, req.op === "add" || req.op === "edit");
  if (s.failed.length) return { ok: false, lines: [`주인인 원천을 읽지 못했어요: ${s.failed.join("; ")}`] };
  if (!s.log?.ok) return { ok: false, lines: [`바뀐 기록 ${c.changelog}를 읽지 못했어요${s.log && !s.log.ok ? `: ${s.log.error}` : ""}`] };
  const log = entriesOfRows((s.log.rows ?? []) as unknown as RowLike[]).entries;
  let full: ChangeRequest = req as ChangeRequest;
  if (req.op === "add") {
    const d = s.owned.find((x) => x.topic === req.topic);
    if (!d) return { ok: false, lines: [`${req.topic}는 이 저장소가 고치는 원천이 아니에요(고치는 것: ${s.owned.map((x) => x.topic).join(", ")})`] };
    full = { ...req, doc: d.doc } as ChangeRequest;
  }
  const ap = await approvalFor(a, req.id, p.approvals);
  if (!ap.ok) return { ok: false, lines: [ap.problem] };
  const plan = planChange(full, s.now, log, { why: a.why ?? "", ...(a.link ? { link: a.link } : {}), approved: ap.approved, ...(a.by ? { by: a.by } : {}) }, isGlobalPrinciple);
  if (!plan.ok) return { ok: false, lines: plan.problems };
  const { op, before, after, target, entry, write, clear } = plan.plan;
  const lines: string[] = [];
  if (write && after) {
    const fields = s.sources.find((x) => x.doc === target.doc)?.d.fields;
    const v = valuesOf(after, before, fields, s.all);
    if (v.problems.length) return { ok: false, lines: v.problems };
    if (v.lack.length) {
      const r = await p.writes.addFields(target.doc, v.lack);
      if (!r.ok) return { ok: false, lines: [`원천 ${target.topic}에 칸(${v.lack.map((f) => f.name).join("·")})을 더하지 못했어요(아무것도 바뀌지 않았어요): ${r.error}`] };
      lines.push(`원천 ${target.topic}에 쓰는 칸을 더했어요: ${v.lack.map((f) => f.name).join("·")}`);
    }
    for (const rel of clear) v.values[rel] = (fields ?? []).find((y) => y.name === rel)?.type === "relation" ? [] : "";
    if (clear.length) lines.push(`이 종류가 쓰지 않는 관계 칸을 비워요: ${clear.join(", ")}`);
    if (op === "add") {
      const made = await p.writes.add(target.doc, { title: after.title, body: after.text, values: v.values });
      if (!made.ok) return { ok: false, lines: [`원천에 행을 더하지 못했어요(아무것도 바뀌지 않았어요): ${made.error}`] };
      lines.push(`원천 ${target.topic}에 ${after.id} 판 1을 더했어요(행 ${made.id})`);
    } else {
      if (before && (before.title !== after.title || before.text !== after.text)) {
        const t = await p.writes.setText(target.rowId!, { ...(before.title !== after.title ? { title: after.title } : {}), ...(before.text !== after.text ? { body: after.text } : {}), revision: target.revision! });
        if (!t.ok) return { ok: false, lines: [`원천 행의 제목·글을 고치지 못했어요(아무것도 바뀌지 않았어요): ${t.error}`] };
      }
      const r = await p.writes.set(target.rowId!, v.values);
      if (!r.ok) return { ok: false, lines: [`원천 행의 칸을 고치지 못했어요(제목·글은 이미 바뀌었을 수 있어요: check가 기록 없는 바뀜으로 알려요): ${r.error}`] };
      lines.push(`원천 ${target.topic}의 ${after.id}를 ${op === "retire" ? "지웠어요(행은 남기고 상태 안 씀)" : "고쳤어요"}: 판 ${before?.rev}→${after.rev}`);
    }
  }
  const prior = op === "retire" && !after ? lastEntries(log).get(req.id) : undefined;
  const row = changeRow(entry, before, after, ap.approved, prior, a.heard);
  const logged = await p.writes.add(c.changelog, row);
  if (!logged.ok) return { ok: false, lines: [...lines, `바뀐 기록을 남기지 못했어요(${logged.error}). 남기려던 기록이에요, 그대로 다시 남겨요:`, JSON.stringify(row)] };
  lines.push(`바뀐 기록을 남겼어요(행 ${logged.id}): ${row.title}`);
  // 쓴 뒤 바뀐 문서를 새로 읽어 기기 사본을 고친다: 쓰기 전에 읽은 사본이 남으면 띄우는 길(prepare)이 사본을 믿는 동안 방금 쓴 것을 못 본다
  // (2026-11-13 한 소비 저장소: 일곱 줄을 차례로 더한 뒤 곧바로 prepare하니 마지막 줄이 빠졌다, 대화 5b8b5b4f). 다시 읽기가 실패해도 쓴 것은 그대로라 막지 않는다
  await Promise.all([...(write ? [target.doc] : []), c.changelog!].map((id) => p.docs.read(id, { fresh: true }).catch(() => null)));
  if (write) lines.push(`사본은 \`${NEURON_CLI} apply\`로 받아요`);
  return { ok: true, lines };
}

/** 기록 보기: 의도 하나의 기록(없으면 마지막 20개)과 원천과 어긋난 곳 */
export async function intentLog(c: I, docs: DocSource, id?: string): Promise<Out> {
  if (!c.changelog) return { ok: false, lines: [NO_CHANGELOG] };
  const s = await readNow(c, docs, false);
  if (!s.log?.ok) return { ok: false, lines: [`바뀐 기록 ${c.changelog}를 읽지 못했어요`] };
  const rows = s.log.rows ?? [];
  const { entries, problems } = entriesOfRows(rows as unknown as RowLike[]);
  const shown = rows.map((r, k) => ({ r, e: entries[k] })).filter((x) => x.e && (!id || x.e.intent === id));
  const lines = (id ? shown : shown.slice(-20)).map(({ r, e }) => `- ${r.title} · ${e!.why.split("\n")[0]}${e!.approval ? ` · 허락 ${e!.approval}` : ""} (행 ${r.id})`);
  const drift = changeDrift(s.sources.map((x) => ({ doc: x.doc, topic: x.topic, intents: s.now.filter((y) => y.doc === x.doc) })), entries);
  const off = driftLines(drift, NEURON_CLI).filter((l) => !id || l.includes(id));
  return { ok: true, lines: [...(lines.length ? lines : ["기록이 없어요"]), ...problems, ...(off.length ? ["", "원천과 기록이 어긋난 곳:", ...off.map((l) => `- ${l}`)] : []), ...(s.failed.length ? [`읽지 못한 원천: ${s.failed.join("; ")}`] : [])] };
}

/**
 * 기록 데이터베이스 만들기: 원천 포트가 .dna(home) 아래에 바뀐 기록 부분으로 만든다(프로젝트 DB의 행이라 선언 없는 자리도 찾는다, 다른 부분과 같은 길).
 * 이미 있으면 빠진 칸만 더한다(여러 번 돌려도 같다)
 */
export async function initLog(c: I, docs: DocSource, writes: SourceWrites | null, source: Pick<SourceStore, "provision"> | null, name: string): Promise<Out & { id?: string }> {
  if (!writes) return { ok: false, lines: ["원천 키가 없어 원천에 쓸 수 없어요"] };
  let id = c.changelog;
  if (!id) {
    if (!c.home || !source) return { ok: false, lines: ["intent.home(.dna 자리)이 없어요: 기록 데이터베이스를 둘 곳이에요"] };
    const made = await source.provision(PART_SCHEMAS.changelog, name, "changelog");
    if (!made.ok) return { ok: false, lines: [`기록 데이터베이스를 만들지 못했어요: ${made.error}`] };
    return { ok: true, id: made.ref, lines: [`기록 데이터베이스를 만들었어요: ${made.ref}(.dna 아래 바뀐 기록). 이제 \`${NEURON_CLI} intent add|edit|retire\`가 돼요. 이미 있는 의도는 \`${NEURON_CLI} intent log seed --why "<까닭>"\`으로 처음 기록해요`] };
  }
  const d = await docs.read(id, { fresh: true, rows: false });
  const have = new Set(d.ok ? (d.fields ?? []).map((f) => f.name) : []);
  const lack = PART_SCHEMAS.changelog.fields.filter((f) => !have.has(f.name));
  if (lack.length) {
    const r = await writes.addFields(id, lack);
    if (!r.ok) return { ok: false, id, lines: [`기록 데이터베이스 ${id}에 칸을 더하지 못했어요: ${r.error}`] };
  }
  return { ok: true, id, lines: [`기록 데이터베이스 ${id}: ${lack.length ? `칸 ${lack.map((f) => f.name).join("·")}을 더했어요` : "칸이 다 있어요"}`] };
}

/** 처음 기록: 기록이 없는 주인인 문서의 의도마다 지금 모양을 남긴다 */
export async function seedLog(c: I, docs: DocSource, writes: SourceWrites | null, a: ChangeArgs): Promise<Out> {
  if (!c.changelog) return { ok: false, lines: [NO_CHANGELOG] };
  if (!writes) return { ok: false, lines: ["원천 키가 없어 원천에 쓸 수 없어요"] };
  if (!a.why?.trim()) return { ok: false, lines: ["까닭(--why)이 없어요"] };
  const s = await readNow(c, docs, false);
  if (s.failed.length) return { ok: false, lines: [`주인인 원천을 읽지 못했어요(못 읽은 문서는 처음 기록하지 않아요): ${s.failed.join("; ")}`] };
  if (!s.log?.ok) return { ok: false, lines: [`바뀐 기록 ${c.changelog}를 읽지 못했어요`] };
  const log: ChangeEntry[] = entriesOfRows((s.log.rows ?? []) as unknown as RowLike[]).entries;
  const by: DocIntents[] = s.sources.map((x) => ({ doc: x.doc, topic: x.topic, intents: s.now.filter((y) => y.doc === x.doc) }));
  const seed = seedEntries(by, log, { why: a.why, ...(a.link ? { link: a.link } : {}), ...(a.by ? { by: a.by } : {}) });
  let wrote = 0;
  for (const { entry, after } of seed.entries) {
    const r = await writes.add(c.changelog, changeRow(entry, null, after));
    if (!r.ok) return { ok: false, lines: [`${wrote}개를 남기고 ${entry.intent}에서 멈췄어요(${r.error}): 다시 돌리면 남은 것부터 이어 가요`] };
    wrote++;
  }
  return { ok: true, lines: [`처음 기록 ${wrote}개를 남겼어요${seed.skipped.length ? `(이미 기록이 있는 문서는 건넜어요: ${seed.skipped.join(", ")})` : ""}`] };
}
