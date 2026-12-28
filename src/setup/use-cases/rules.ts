/**
 * 남의 프로젝트 규칙 읽기(쓰임새, neuron rules): 목록에서 나(세션 프로젝트)와 모든 프로젝트를 읽고, 내 키가 받은 문서로 무엇을 읽을 수 있나를 본 뒤(판정은 domain/shared-rules),
 * 읽어도 되는 대상의 규칙 쪽 부분만 지시 글과 같은 모양(intent/rows renderIntents)으로 낸다. 쓰지 않는다. 막히면 다른 키로 돌지 않고 실패한다
 * @intent principle:code.one-implementation@1 principle:data.fail-loudly@1 rule:neuron.key-no-fallback@1
 */
import type { DocGrant, ProjectRecord } from "../../contracts/project";
import { changedGrants, grantsApprovalRefs, grantsChangeRow, type GrantsMeta } from "../domain/doc-grants";
import { copyApprovals } from "./approval-copy";
import { entriesOfRows } from "../../intent/changes";
import { receivedHomes } from "../domain/receives";
import type { PartId, Result } from "../../contracts/source";
import { intentsOfRows, renderIntents, type RowLike } from "../../intent/rows";
import { changedReads, projectAsked, type GivenPart, readerGaps, readerKeyDocs, readTarget, type SeenDoc, sharedPartsOf } from "../domain/shared-rules";
import type { Approvals, NoPhone, RulesPorts } from "../ports";
import { NEURON_CLI } from "../../contracts/cli-name";
import { PRODUCT } from "../../contracts/neuron-package";

export type { RulesPorts } from "../ports";

/** 읽는 쪽의 지금 모습: 나, 목록, 받은 문서, 칸과 키의 어긋남 */
export type ReaderState = { self: ProjectRecord; all: readonly ProjectRecord[]; seen: readonly SeenDoc[]; missing: string[]; extra: string[] };

/** 읽는 프로젝트(id)들의 위 문서(.dna): 목록에 없는 id는 빼고(빠진 것은 readerGaps가 알린다) */
const homesOf = (all: readonly ProjectRecord[], ids: readonly string[]) => all.filter((x) => ids.includes(x.id)).map((x) => x.home);

export async function readerState(p: RulesPorts, selfId: string): Promise<Result<ReaderState>> {
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all();
  if (!all.ok) return all;
  const self = all.projects.find((x) => x.id === selfId);
  if (!self) return { ok: false, error: `프로젝트 목록에 이 프로젝트(${selfId})가 없어요` };
  const seen = await p.seen(homesOf(all.projects, self.reads ?? []));
  if (!seen.ok) return { ok: false, error: `이 키가 받은 문서를 읽지 못했어요: ${seen.error}` };
  return { ok: true, self, all: all.projects, seen: seen.docs, ...readerGaps(self, all.projects, seen.docs, seen.byKey) };
}

/** 키 몸에 넣을 남의 규칙 읽기(neuron project-key): 목록에서 나를 찾아 준 부분을 칸과 견준다(판정은 domain readerKeyDocs). 이 키로 받은 문서는 보지 않는다. later는 이번 키에 빠진 대상 */
export async function readerKeyDocsOf(p: Pick<RulesPorts, "projects">, selfId: string, given: readonly GivenPart[]): Promise<Result<{ docs: { id: string; access: "read" }[]; later: string[]; grants: readonly DocGrant[]; shelves: readonly string[] }>> {
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all();
  if (!all.ok) return all;
  const self = all.projects.find((x) => x.id === selfId);
  if (!self) return { ok: false, error: `프로젝트 목록에 이 프로젝트(${selfId})가 없어요` };
  // 목록 칸 "받는 문서"(domain doc-grants): 틀린 칸이면 몸을 내지 않는다(빠진 채 받으면 키를 다시 받을 때 잃는다)
  if (self.grantsError) return { ok: false, error: `${self.name}의 "받는 문서" 칸을 읽지 못했어요(${self.grantsError}): 목록 주인(${PRODUCT})에게 고쳐 달라고 해요` };
  // 목록 칸 "받는 선반"(domain receives): 선반마다 그 .dna 읽기. 틀리면 몸을 내지 않는다
  const shelves = receivedHomes(self, all.projects, all.bundles ?? []);
  if (!shelves.ok) return shelves;
  const r = readerKeyDocs(self, all.projects, given);
  return r.ok ? { ...r, grants: self.grants ?? [], shelves: shelves.homes } : r;
}

/**
 * 칸 바꿈을 남길 바뀐 기록(neuron의 의도 바뀐 기록 데이터베이스): 앞 기록 행 읽기와 행 더하기, 원천(프로젝트 목록) id, 까닭·허락
 */
/** approvals: 허락 글을 읽는 전화기(새로 가리킨 허락의 원문을 기록에 베낀다, 읽지 못하면 아무것도 쓰지 않는다) */
export type GrantsLog = { list: string; rows: () => Promise<Result<{ rows: readonly RowLike[] }>>; add: (row: { title: string; body: string; values: Record<string, string | number> }) => Promise<Result<Record<never, never>>>; meta: GrantsMeta; approvals: Approvals | NoPhone };

/**
 * "받는 문서" 칸 바꾸기(neuron project-docs): 판정은 domain changedGrants, 쓰기는 목록 포트 하나(목록에 쓸 수 있는 키만 원천이 받는다). 같으면 쓰지 않는다.
 * log를 주면 칸을 쓰기 전에 기록 행을 만들어 보고(까닭이 없거나 허락 모양이 틀리면 아무것도 쓰지 않는다), 칸 → 기록 차례로 쓴다. 기록을 못 쓰면 쓰려던 기록을 그대로 보여 주고 실패한다(잃지 않는다).
 * 키는 바꾸지 않는다: 그 프로젝트가 project-key로 몸을 내 키를 다시 받아야(사람 허락 카드) 칸대로 열린다
 * @intent principle:meta.versioned@2 principle:data.no-loss@2
 */
export async function changeGrants(p: Pick<RulesPorts, "projects">, callerId: string | undefined, ask: string, lines: readonly string[], log?: GrantsLog): Promise<Result<{ project: ProjectRecord; grants: DocGrant[]; same: boolean; logged?: string }>> {
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all();
  if (!all.ok) return all;
  const target = projectAsked(all.projects, ask);
  if (!target) return { ok: false, error: `프로젝트 목록에 "${ask}"가 없어요` };
  const c = changedGrants(callerId, target, lines);
  if (!c.ok) return c;
  const out = { ok: true as const, project: target, grants: c.grants, same: c.same };
  if (c.same) return out;
  if (!p.projects.setGrants) return { ok: false, error: "이 자리의 프로젝트 목록은 칸을 고칠 수 없어요(쓰기 키 없음)" };
  let row: Extract<ReturnType<typeof grantsChangeRow>, { ok: true }>["row"] | undefined;
  if (log) {
    const prior = await log.rows();
    if (!prior.ok) return { ok: false, error: `바뀐 기록을 읽지 못했어요(칸은 그대로예요): ${prior.error}` };
    const copied = await copyApprovals(log.approvals, grantsApprovalRefs(target.grants ?? [], c.grants, log.meta.approval));
    if (!copied.ok) return { ok: false, error: `${copied.error}(칸은 그대로예요)` };
    const made = grantsChangeRow(target, log.list, target.grants ?? [], c.grants, entriesOfRows(prior.rows).entries, { ...log.meta, approved: copied.approved });
    if (!made.ok) return { ok: false, error: `${made.error}(칸은 그대로예요)` };
    row = made.row;
  }
  const w = await p.projects.setGrants(target.id, c.grants);
  if (!w.ok || !log || !row) return w.ok ? out : w;
  const r = await log.add(row);
  return r.ok ? { ...out, logged: row.title } : { ok: false, error: `칸은 바꿨는데 바뀐 기록을 쓰지 못했어요(${r.error}). 이 기록을 손으로 남겨요:\n${row.title}\n${row.body}` };
}

/**
 * "읽는 프로젝트" 칸 바꾸기(neuron rules grant|revoke): 판정은 domain changedReads, 쓰기는 목록 포트 하나(목록에 쓸 수 있는 키만 원천이 받는다).
 * 바뀐 것이 없으면 쓰지 않는다. 키는 바꾸지 않는다: 읽는 쪽이 project-key로 다시 받아야 칸대로 읽힌다
 */
export async function changeReads(p: Pick<RulesPorts, "projects">, callerId: string | undefined, reader: string, targets: readonly string[], op: "grant" | "revoke"): Promise<Result<{ reader: ProjectRecord; reads: string[]; changed: ProjectRecord[]; names: string[] }>> {
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all();
  if (!all.ok) return all;
  const c = changedReads(callerId, all.projects, reader, targets, op);
  if (!c.ok) return c;
  const { reader: who, reads, changed } = c;
  const names = reads.map((id) => all.projects.find((x) => x.id === id)?.name ?? id);
  const out = { ok: true as const, reader: who, reads, changed, names };
  if (!changed.length) return out;
  if (!p.projects.setReads) return { ok: false, error: "이 자리의 프로젝트 목록은 칸을 고칠 수 없어요(쓰기 키 없음)" };
  const w = await p.projects.setReads(who.id, reads);
  return w.ok ? out : w;
}

/** rows: 원천에서 읽은 행 수, pages: 행이 아니라 읽지 않은 하위 페이지 수, notDatabase: 글 문서라 행이 없음. 의도가 0개일 때 "실제로 비었다"와 "못 읽었다"를 가른다 */
export type ReadPart = { part: PartId; ref: string; title: string; text: string; problems: string[]; rows: number; pages: number; notDatabase?: true };

/** 대상 하나의 규칙 쪽 부분: 칸에 없으면 원천에 묻지 않고 실패, 필수 부분을 못 읽으면 실패(빠진 것을 그대로 알린다) */
export async function readRules(p: RulesPorts, selfId: string, ask: string): Promise<Result<{ project: ProjectRecord; parts: ReadPart[] }>> {
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all();
  if (!all.ok) return all;
  const self = all.projects.find((x) => x.id === selfId);
  if (!self) return { ok: false, error: `프로젝트 목록에 이 프로젝트(${selfId})가 없어요` };
  const t = readTarget(self, all.projects, ask);
  if (!t.ok) return t;
  const seen = await p.seen([t.project.home]);
  if (!seen.ok) return { ok: false, error: `이 키가 받은 문서를 읽지 못했어요: ${seen.error}` };
  const gaps = readerGaps(self, all.projects, seen.docs, seen.byKey).missing.filter((m) => m.startsWith(`${t.project.name}의 `));
  if (gaps.length) return { ok: false, error: `이 키로 ${t.project.name}의 규칙을 다 읽지 못해요(빠진 것: ${gaps.join(", ")}): 키를 "읽는 프로젝트" 칸대로 다시 받아요` };
  const parts: ReadPart[] = [];
  for (const d of sharedPartsOf(t.project, seen.docs)) {
    const r = await p.rows(d.id);
    if (!r.ok) return { ok: false, error: `${t.project.name}의 ${d.title ?? d.id}를 읽지 못했어요: ${r.error}` };
    const { intents, problems } = intentsOfRows(r.rows as unknown as RowLike[]);
    parts.push({ part: d.part, ref: d.id, title: d.title ?? d.part, text: intents.length ? renderIntents("", intents).trim() : "", problems, rows: r.rows.length, pages: r.pages ?? 0, ...(r.text ? { notDatabase: true as const } : {}) });
  }
  return { ok: true, project: t.project, parts };
}

/**
 * 의도가 없는 부분의 말(순수): 읽기는 됐으니(못 읽으면 readRules가 실패한다) 행이 정말 0개인지, 행 아닌 하위 페이지만 있는지, 행을 모두 읽지 못했는지 가른다.
 * 읽는 쪽(리뷰)이 빈 묶음을 "비었다"와 "못 읽었다"로 나눠 볼 수 있게(2026-11-16 review, 전화 대화 3e81e6fe6f040e3c534e 차례 1)
 */
export function emptySay(x: Pick<ReadPart, "rows" | "pages" | "notDatabase">): string {
  if (x.notDatabase) return "(행 없음: 이 부분은 데이터베이스가 아니라 글 문서예요. 의도마다 행이 아니라서 읽지 않았어요: 주인이 데이터베이스로 옮겨야 읽혀요)";
  if (x.rows) return `(의도 없음: 행 ${x.rows}개를 읽었지만 의도로 읽히는 행이 없어요. 아래 읽지 못한 행을 봐요)`;
  if (x.pages) return `(행 없음: 하위 페이지 ${x.pages}개가 있지만 이 데이터베이스의 행이 아니라 읽지 않았어요)`;
  return "(행 없음: 원천에서 읽었고 행이 0개예요. 실제로 비었어요)";
}

/** 글로(지시 글과 같은 모양): 프로젝트 머리말 아래 부분마다 # 제목 */
export function renderRead(project: ProjectRecord, parts: readonly ReadPart[]): string {
  const head = `# ${project.name}의 규칙(읽기만, ${NEURON_CLI} rules)`;
  return [head, ...parts.map((x) => [`# ${x.title}`, x.text || emptySay(x), ...x.problems.map((q) => `- 읽지 못한 행: ${q}`)].join("\n\n"))].join("\n\n") + "\n";
}
