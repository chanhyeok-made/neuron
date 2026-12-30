/**
 * 받고 싶은 선반·묶음 신청과 허락(쓰임새, neuron receive --ask·--grant). 받는 쪽은 제 칸을 고치지 못하니(domain changedReceives) 줄을 골라 목록 주인의 제안함에 신청하고,
 * 주인은 그 신청을 읽어 지금 칸에 합쳐 쓴다. 신청할 때와 허락할 때의 판정이 같은 함수라, 낸 신청이 모양 때문에 허락에서 막히지 않는다.
 * 합치기: 같은 자리(선반·번호·태그가 같은 줄, 같은 id의 빼기, 같은 묶음)는 신청한 줄로 바꾸고 나머지는 그대로 둔다
 * @intent principle:code.same-check@1 principle:data.fail-loudly@1 principle:meta.one-project@1
 */
import type { Bundle, ProjectRecord, ProjectStore } from "../../contracts/project";
import { NEURON_CLI } from "../../contracts/cli-name";
import type { Result } from "../../contracts/source";
import { bundlesText, changedReceives, excludesText, receivesFieldText, receivesOf, receivesText } from "../domain/receives";
import { NEURON_INBOX } from "../modules/intent";
import type { Proposals } from "../ports";
import { changeReceives } from "./shelves";

type Target = Pick<ProjectRecord, "id" | "name" | "receives" | "receivesError" | "excludes" | "bundles">;

/** 지금 칸에 신청한 줄을 합친 칸 줄(순수) */
export function mergedLines(now: Pick<Target, "receives" | "excludes" | "bundles">, lines: readonly string[]): Result<{ lines: string[] }> {
  const add = receivesOf(lines.join("\n"));
  if (!add.ok) return add;
  const at = (x: object) => JSON.stringify(x);
  const r = (x: { shelf: string; number?: string; tags?: readonly string[] }) => at([x.shelf, x.number, [...(x.tags ?? [])].sort()]);
  const e = (x: { id: string; number?: string }) => at([x.id, x.number]);
  const b = (x: { bundle: string; number?: string }) => at([x.bundle, x.number]);
  const join = <T,>(old: readonly T[] = [], next: readonly T[] = [], k: (x: T) => string) => [...old.filter((o) => !next.some((n) => k(n) === k(o))), ...next];
  const text = receivesFieldText(join(now.receives, add.receives, r), join(now.excludes, add.excludes, e), join(now.bundles, add.bundles, b));
  return { ok: true, lines: text.split("\n").filter(Boolean) };
}

const HEAD = "받는 선반 신청", PROJECT = "프로젝트:", WHY = "왜:", LINE = "- 줄 ";

/** 신청 글 ↔ 자료(순수): 주인이 읽는 글이자 허락이 다시 읽는 글이다 */
export const askNotes = (x: { project: { id: string; name: string }; why: string; lines: readonly string[] }): string => [`${PROJECT} ${x.project.name} ${x.project.id}`, `${WHY} ${x.why}`, ...x.lines.map((l) => `${LINE}${l}`), `허락: ${NEURON_CLI} receive --grant <이 제안의 id>`].join("\n");
export function askOf(notes: string): Result<{ project: string; why: string; lines: string[] }> {
  const rows = notes.split("\n").map((l) => l.trim());
  const project = rows.find((l) => l.startsWith(PROJECT))?.split(/\s+/).at(-1);
  const why = rows.find((l) => l.startsWith(WHY))?.slice(WHY.length).trim() ?? "";
  const lines = rows.filter((l) => l.startsWith(LINE)).map((l) => l.slice(LINE.length).trim());
  return project && lines.length ? { ok: true, project, why, lines } : { ok: false, error: `이 제안은 ${HEAD}이 아니에요(프로젝트나 줄이 없어요)` };
}

/** 신청하기(그 자리에서): 지금 칸에 합쳐도 맞는 줄인지 먼저 보고 제안함에 하나 남긴다 */
export async function askReceives(p: { projects: Pick<ProjectStore, "all">; proposals: Pick<Proposals, "send"> }, selfId: string | undefined, lines: readonly string[], x: { why?: string; link?: string }): Promise<Result<{ id: string; project: string }>> {
  const why = x.why?.replace(/\s+/g, " ").trim();
  if (!lines.length) return { ok: false, error: "받고 싶은 줄을 줘요" };
  if (!why) return { ok: false, error: "--why <까닭>을 줘요(주인이 보고 정해요)" };
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all({ fresh: true });
  if (!all.ok) return all;
  const me = all.projects.find((o) => o.id === selfId);
  if (!me) return { ok: false, error: "이 자리의 프로젝트가 목록에 없어요" };
  const m = mergedLines(me, lines);
  if (!m.ok) return m;
  // 스스로 고치는 것이 아니라 신청이라 부르는 쪽(callerId)은 비운다: 나머지 판정은 주인이 고칠 때와 같다
  const c = changedReceives(undefined, me, all.projects, m.lines, all.bundles ?? []);
  if (!c.ok) return c;
  if (c.same) return { ok: false, error: "이미 그대로 받고 있어요" };
  const s = await p.proposals.send(NEURON_INBOX, { title: `${HEAD}: ${me.name}`, notes: askNotes({ project: me, why, lines }), link: x.link ?? "" });
  return s.ok ? { ok: true, id: s.id, project: me.name } : { ok: false, error: `신청을 남기지 못했어요: ${s.error}` };
}

/** 허락하기(목록 주인이): 신청을 읽어 지금 칸에 합쳐 쓰고 신청을 닫는다. 쓰기 길은 receive와 같은 changeReceives다 */
export async function grantReceives(p: { projects: ProjectStore; proposals: Pick<Proposals, "read" | "close"> }, callerId: string | undefined, id: string): Promise<Result<{ project: { id: string; name: string; number?: string }; text: string; why: string; closeError?: string }>> {
  if (!p.proposals.read || !p.proposals.close) return { ok: false, error: "이 자리는 제안함을 읽고 닫을 수 없어요" };
  const d = await p.proposals.read(id);
  if (!d.ok) return { ok: false, error: `신청 ${id}를 읽지 못했어요: ${d.error}` };
  const a = askOf(d.notes);
  if (!a.ok) return a;
  const all = await p.projects.all?.({ fresh: true }) ?? { ok: false as const, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  if (!all.ok) return all;
  const target = all.projects.find((x) => x.id === a.project);
  if (!target) return { ok: false, error: `신청한 프로젝트 ${a.project}가 목록에 없어요` };
  if (target.receivesError) return { ok: false, error: `${target.name}의 "받는 선반" 칸이 지금 틀려 있어요(${target.receivesError}): receive로 칸을 먼저 바로잡아요` };
  const m = mergedLines(target, a.lines);
  if (!m.ok) return m;
  const w = await changeReceives({ projects: p.projects }, callerId, target.id, m.lines);
  if (!w.ok) return w;
  const text = [receivesText(w.receives), excludesText(w.excludes), bundlesText(w.bundles)].filter(Boolean).join("\n");
  const c = await p.proposals.close(id, `허락함: ${a.lines.join(" / ")}`);
  return { ok: true, project: { id: target.id, name: target.name, ...(target.number ? { number: target.number } : {}) }, text, why: a.why, ...(c.ok ? {} : { closeError: c.error }) };
}

/** 고를 수 있는 묶음(순수): 이름, id, 든 줄, 쓰는 자리 */
export function bundleList(bundles: readonly Bundle[], projects: readonly ProjectRecord[]): string {
  if (!bundles.length) return "묶음이 없어요";
  const shelf = (id: string) => projects.find((p) => p.id === id)?.name ?? id;
  return bundles.map((b) => {
    const by = projects.filter((p) => p.bundles?.some((u) => u.bundle === b.id)).map((p) => p.name);
    const inside = b.error ? [`칸이 틀렸어요: ${b.error}`] : [...b.receives.map((r) => `${receivesText([r])} (${shelf(r.shelf)})`), ...(b.excludes.length ? [excludesText(b.excludes)] : [])];
    return [`- ${b.name} \`${b.id}\`: ${by.length ? `받는 자리 ${by.join(", ")}` : "받는 자리 없음"}`, ...inside.map((l) => `  - ${l}`)].join("\n");
  }).join("\n");
}
