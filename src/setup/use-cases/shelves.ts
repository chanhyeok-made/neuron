/**
 * 받는 선반을 선언에 얹는다(유스케이스): 이 프로젝트의 목록 칸 "받는 선반"(domain/receives)에서 이 세션의 줄(번호)을 고르고, 줄이 가리킨 선반마다 그 선반의 부분(규칙·맥락·메모리)을 읽어
 * intent.shelves로 둔다. 그리기(깊이마다)는 의도 모듈이 한다. 받는 줄이 없으면 선언 그대로라 지시 글은 바이트까지 같다.
 * 선반은 목록에서 종류가 선반인 행만이고, 전역 문서는 목록 행이 아니라 줄로 닿지 않는다(메타·전역 원칙은 낮추거나 끌 수 없다).
 * 설계 문서 3700bfd1(2026-11-22)
 * @intent principle:data.fail-loudly@1 principle:code.ports-adapters@1 principle:meta.layers@4
 */
import { expandedTags, tagsChecked, unknownTagsSay, WORD_WAY, WORDS_SEE, type Vocab } from "../domain/vocab";
import { liveMemory, memoryDate, MEMORY_FIELDS, MEMORY_STATES, REMEMBER_MAX, type MemoryRow } from "../../contracts/memory";
import type { Bundle, BundleUse, ProjectRecord, ProjectStore, Receive, RuleExclude } from "../../contracts/project";
import type { Result } from "../../contracts/source";
import { NEURON_CLI } from "../../contracts/cli-name";
import type { NeuronConfig, IntentShelf } from "../domain/config";
import { projectFromParts, withProjectParts } from "../domain/project-pack";
import { REKEY_WAY } from "../domain/key-shape";
import { bundledLines, changedReceives } from "../domain/receives";
import { refHead, refLine } from "../domain/shelf";
import { projectAsked } from "../domain/shared-rules";
import type { SourceStore } from "../domain/source-schema";
import { conditionsOf } from "../../intent/format";
import { enablePart } from "./init";
import { PRODUCT } from "../../contracts/neuron-package";

/** 선반의 부분 사본 이름: 선반 행 id 앞 8자를 붙여 이 프로젝트의 사본과 겹치지 않게 한다 */
export const shelfTopic = (shelf: string, topic: string) => `shelf-${shelf.slice(0, 8).toLowerCase()}-${topic}`;

/**
 * fatal: 이 자리를 세우지 않는다(세션 설정의 프로젝트가 선반). problems: 알리고 그 선반 없이 세운다(목록·키를 못 읽음, 틀린 칸)
 */
export async function withShelves(projects: ProjectStore | null, storeOf: (home: string) => SourceStore | null, c: NeuronConfig, number: string | undefined): Promise<{ config: NeuronConfig; problems: string[]; fatal?: string }> {
  const id = c.project.id;
  if (!c.intent || !id || !projects?.all) return { config: c, problems: [] };
  const all = await projects.all();
  if (!all.ok) return { config: c, problems: [`받는 선반을 보려고 프로젝트 목록을 읽지 못했어요: ${all.error}`] };
  const self = all.projects.find((p) => p.id === id);
  if (!self) return { config: c, problems: [] };
  if (self.kind === "shelf") return { config: c, problems: [], fatal: `${self.name}(${id})는 선반이에요: 선반은 세션을 열지 않아요. 받는 프로젝트의 자리에서 열어요` };
  const problems: string[] = [];
  if (self.kindError) problems.push(`${self.name}의 "종류" 칸: ${self.kindError}`);
  if (self.receivesError) return { config: c, problems: [...problems, `${self.name}의 "받는 선반" 칸을 읽지 못했어요(${self.receivesError}): 선반 없이 세워요. 목록 주인(${PRODUCT})에게 고쳐 달라고 해요`] };
  // 이 세션의 줄: 자기 줄에 묶음 줄을 펼친다(자리 > 묶음, domain bundledLines). 묶음이 틀렸으면 칸이 틀린 것과 같이 선반·빼기 없이 세운다
  const b = bundledLines(self, all.bundles ?? [], number);
  if (!b.ok) return { config: c, problems: [...problems, `${b.error}: 선반·빼기 없이 세워요`] };
  // 빼기 줄: 조직 규칙을 지시 글에서 뺀다(modules/intent가 싣고 까닭을 적는다). 선반이 없어도 얹는다
  const { excludes, receives: lines } = b;
  const shelves: IntentShelf[] = [];
  for (const shelfId of [...new Set(lines.map((l) => l.shelf))]) {
    const rec = all.projects.find((p) => p.id === shelfId);
    if (!rec || rec.kind !== "shelf") { problems.push(`받는 선반 ${shelfId}는 목록에 ${rec ? "선반이 아니에요" : "없어요"}: 그 줄을 빼요`); continue; }
    const store = storeOf(rec.home);
    const parts = store ? await store.parts() : { ok: false as const, error: "원천 키가 없어요" };
    if (!parts.ok) { problems.push(`선반 ${rec.name}(${rec.home})을 읽지 못했어요(${parts.error}): 키를 다시 받으면 읽혀요(${REKEY_WAY})`); continue; }
    const pack = projectFromParts(parts.parts);
    for (const p of pack.problems) problems.push(`선반 ${rec.name}: ${p}`);
    const docs = pack.docs.flatMap((d) => (d.layer === "rule" || d.layer === "context" ? [{ topic: shelfTopic(rec.id, d.topic), doc: d.doc, layer: d.layer as "rule" | "context" }] : []));
    shelves.push({ id: rec.id, name: rec.name, docs, ...(pack.memory ? { memory: pack.memory } : {}), ...(pack.changelog ? { changelog: pack.changelog } : {}), ...(pack.vocab ? { vocab: pack.vocab } : {}), lines: lines.filter((l) => l.shelf === rec.id) });
  }
  if (!shelves.length && !excludes.length) return { config: c, problems };
  return { config: { ...c, intent: { ...c.intent, ...(shelves.length ? { shelves } : {}), ...(excludes.length ? { excludes: excludes.map(({ id, why }) => ({ id, why })) } : {}) } }, problems };
}

/** 선반이 가진 부분: 의도(규칙·맥락), 메모리(배움), 그 의도의 바뀐 기록(intent add --shelf가 쓴다), 배움의 분류 표(learn). 작업 기록·명세는 받는 프로젝트의 것이라 두지 않는다 */
export const SHELF_PARTS = ["rules", "context", "memory", "changelog", "vocab"] as const;

/** 목록에서 선반 하나(id나 이름). 선반이 아니면 짐작해 쓰지 않는다 */
export function shelfAsked(all: readonly ProjectRecord[], ask: string): Result<{ shelf: ProjectRecord }> {
  const s = projectAsked(all, ask);
  if (!s) return { ok: false, error: `프로젝트 목록에 선반 "${ask}"가 없어요(\`${NEURON_CLI} shelf\`로 선반 목록을 봐요)`, slip: "unknown-name" };
  if (s.kind !== "shelf") return { ok: false, error: `${s.name}(${s.id})는 선반이 아니라 프로젝트예요: 선반만 줘요`, slip: "unknown-name" };
  return { ok: true, shelf: s };
}

/**
 * 보기(shelf show)가 가리킨 선반과 행: 선반 이름 없이 행 id 앞자리만 주면, 선반이 하나일 때는 그 선반의 행으로 읽는다(learn이 선반을 고르는 법과 같다).
 * 여럿이면 짐작하지 않고 선반을 넣는 꼴을 알린다
 */
export function shelfShown(all: readonly ProjectRecord[], ask: string, row: string | undefined): Result<{ shelf: ProjectRecord; row?: string }> {
  if (!row && /^[0-9a-f][0-9a-f-]{5,}$/i.test(ask) && !projectAsked(all, ask)) {
    const shelves = all.filter((p) => p.kind === "shelf");
    if (shelves.length === 1) return { ok: true, shelf: shelves[0]!, row: ask };
    if (shelves.length) return { ok: false, error: `행 id 앞에 선반을 줘요: \`${NEURON_CLI} shelf show <선반> ${ask}\` (선반: ${shelves.map((s) => s.name).join(", ")})`, slip: "missing" };
  }
  const s = shelfAsked(all, ask);
  return s.ok ? { ...s, ...(row ? { row } : {}) } : s;
}

export type NewShelfPorts = {
  /** 목록(읽기·행 더하기: 목록 주인 neuron의 키) */
  projects: Required<Pick<ProjectStore, "all" | "add">>;
  /** 이 자리 공간 맨 위에 문서 하나(선반의 .dna) */
  top(title: string, body: string): Promise<Result<{ id: string }>>;
  /** 그 .dna의 원천 포트 */
  sourceAt(home: string): SourceStore;
};

/**
 * 새 선반(쓰임새, neuron shelf new): 이 자리 공간에 .dna 하나와 선반 부분(SHELF_PARTS)을 두고, 다 만든 뒤에 목록에 종류가 선반인 행을 더한다(행이 있으면 다 만든 선반).
 * 같은 이름의 선반이 있으면 만들지 않고 그것을 돌려준다. 같은 이름의 프로젝트가 있으면 멈춘다(이름으로 가리키는 길이 둘이 된다)
 */
export async function newShelf(p: NewShelfPorts, name: string, owner: { name: string; id?: string }): Promise<Result<{ created: boolean; shelf: Pick<ProjectRecord, "id" | "name" | "home">; added: string[] }>> {
  if (!name.trim()) return { ok: false, error: "선반 이름을 줘요" };
  const all = await p.projects.all({ fresh: true });
  if (!all.ok) return all;
  const same = all.projects.filter((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  if (same.some((x) => x.kind !== "shelf")) return { ok: false, error: `프로젝트 목록에 이름 "${name}"인 프로젝트가 이미 있어요: 선반은 다른 이름을 줘요` };
  if (same[0]) return { ok: true, created: false, shelf: same[0], added: [] };
  const top = await p.top(`선반 · ${name}`, `${name} 선반이에요. 주인은 ${owner.name}${owner.id ? `(${owner.id})` : ""}이고, 프로젝트마다 목록 칸 "받는 선반"으로 받아요. 받는 쪽은 고치지 않고 주인에게 부탁해요.`);
  if (!top.ok) return { ok: false, error: `선반의 .dna를 두지 못했어요(아무것도 만들지 않았어요): ${top.error}` };
  const store = p.sourceAt(top.id);
  const added: string[] = [];
  for (const part of SHELF_PARTS) {
    const r = await enablePart(store, part, name);
    if (!r.ok) return { ok: false, error: `선반 .dna ${top.id}를 두었지만 ${part} 부분을 만들지 못했어요: ${r.error}. 목록에 행을 더하지 않았어요: 같은 이름으로 다시 부르기 전에 그 문서를 지워요` };
    added.push(part);
  }
  const row = await p.projects.add({ name, home: top.id, kind: "shelf" });
  if (!row.ok) return { ok: false, error: `선반 .dna ${top.id}와 부분을 다 만들었지만 목록에 행을 더하지 못했어요: ${row.error}` };
  return { ok: true, created: true, shelf: { id: row.id, name, home: top.id }, added };
}

/**
 * "받는 선반" 칸 바꾸기(쓰임새, neuron receive): 판정은 domain changedReceives, 쓰기는 목록 포트 하나(목록 주인 neuron의 키). 같으면 쓰지 않는다.
 * 키는 바꾸지 않는다: 받는 쪽이 선반을 못 읽을 때만 키를 다시 받는다(SHELF_KEY_WAY)
 */
export async function changeReceives(p: { projects: ProjectStore }, callerId: string | undefined, ask: string, lines: readonly string[], opts: { bundle?: boolean } = {}): Promise<Result<{ project: Pick<ProjectRecord, "id" | "name">; receives: Receive[]; excludes: RuleExclude[]; bundles: BundleUse[]; same: boolean; created?: boolean; all: readonly ProjectRecord[]; allBundles: readonly Bundle[] }>> {
  if (!p.projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await p.projects.all({ fresh: true });
  if (!all.ok) return all;
  const bundles = all.bundles ?? [];
  // 묶음(--bundle): 이름이나 id로 고르고, 없으면 새 묶음 행을 더한다. 프로젝트 이름과 섞어 고르지 않는다
  let target: Pick<ProjectRecord, "id" | "name" | "kind" | "receives" | "receivesError" | "excludes" | "bundles"> | undefined, created = false, allBundles = bundles;
  if (opts.bundle) {
    const found = bundles.find((b) => b.id === ask || b.name === ask);
    if (found?.error) return { ok: false, error: `묶음 ${found.name}의 칸이 지금 틀려 있어요(${found.error}): 새 줄을 모두 다시 줘요` };
    if (found) target = { id: found.id, name: found.name, receives: found.receives, excludes: found.excludes };
    else {
      if (!p.projects.addBundle) return { ok: false, error: `묶음 "${ask}"가 없고 이 자리의 프로젝트 목록에는 행을 더할 수 없어요(쓰기 키 없음)` };
      if (projectAsked(all.projects, ask)) return { ok: false, error: `"${ask}"는 프로젝트 이름이에요: 묶음은 다른 이름으로 지어요` };
      // 줄을 먼저 판정하고(틀리면 빈 묶음 행을 남기지 않게) 맞을 때만 행을 더한다
      target = { id: NEW_BUNDLE, name: ask };
      created = true;
      allBundles = [...bundles, { id: NEW_BUNDLE, name: ask, receives: [], excludes: [] }];
    }
  } else target = projectAsked(all.projects, ask);
  if (!target) return { ok: false, error: `프로젝트 목록에 "${ask}"가 없어요${bundles.some((b) => b.name === ask) ? `(묶음이면 --bundle)` : ""}` };
  const c = changedReceives(callerId, target, all.projects, lines, allBundles);
  if (!c.ok) return c;
  if (created) {
    const a = await p.projects.addBundle!(ask);
    if (!a.ok) return a;
    target = { id: a.id, name: ask };
    allBundles = [...bundles, { id: a.id, name: ask, receives: c.receives, excludes: c.excludes }];
  }
  const out = { ok: true as const, project: { id: target.id, name: target.name }, receives: c.receives, excludes: c.excludes, bundles: c.bundles, same: c.same && !created, ...(created ? { created } : {}), all: all.projects, allBundles };
  if (c.same) return out;
  if (!p.projects.setReceives) return { ok: false, error: "이 자리의 프로젝트 목록은 칸을 고칠 수 없어요(쓰기 키 없음)" };
  const w = await p.projects.setReceives(target.id, c.receives, c.excludes, c.bundles);
  return w.ok ? out : w;
}

/** 아직 목록에 없는 묶음의 자리 id(판정에만 쓰고 쓰기 전에 받은 행 id로 바꾼다) */
const NEW_BUNDLE = "new-bundle-pending";

type I = NonNullable<NeuronConfig["intent"]>;

/**
 * 선반의 의도 선언(순수, intent add|edit|retire --shelf): 이 자리 원천 설정에 선반의 부분만 얹는다. 이 프로젝트의 의도 문서·주인인 전역 문서는 빼서
 * 바꾸기가 선반의 규칙·맥락과 선반의 바뀐 기록에만 닿는다(같은 바꾸기 길 changeIntent를 탄다)
 */
export function shelfIntent(i: I, shelf: Pick<ProjectRecord, "id" | "name" | "home">, parts: Parameters<typeof projectFromParts>[0]): { ok: true; intent: I } | { ok: false; error: string } {
  const pack = projectFromParts(parts);
  if (pack.problems.length) return { ok: false, error: `선반 ${shelf.name}: ${pack.problems.join("; ")}` };
  if (!pack.changelog) return { ok: false, error: `선반 ${shelf.name}에 바뀐 기록 부분이 없어요: \`${NEURON_CLI} shelf new ${shelf.name}\`를 다시 불러 채워요` };
  const bare = { project: { name: shelf.name, id: shelf.id }, intent: { ...i, home: shelf.home, docs: [], owns: [], shelves: undefined, changelog: undefined } } as unknown as NeuronConfig;
  return { ok: true, intent: withProjectParts(bare, pack).config.intent! };
}

/**
 * 선반 메모리 한 줄(쓰임새, neuron shelf remember): 사실 행 하나. 적용 조건을 주면 그 태그로 받는 줄의 깊이를 가르고(domain receives depthOf),
 * 선반에 분류 표가 있으면(vocab) 적용 조건도 배움의 태그와 같은 판정을 지난다. 열 때를 주면 받는 깊이 ref가 그 한 줄을 싣는다(domain shelf refLine). 두 칸 모두 처음 쓰는 줄이 칸을 더한다
 */
export async function shelfRemember(store: SourceStore, memory: string, line: string, whenText: string | undefined, today: string, opensText?: string, vocab?: Vocab): Promise<Result<{ id: string }>> {
  const t = line.trim();
  let when = whenText ? conditionsOf(whenText) : [];
  if (when.length && vocab) {
    const c = tagsChecked(vocab, when);
    if (!c.ok) return { ok: false, error: `${unknownTagsSay(c.unknown)}. ${WORD_WAY}`, slip: "unknown-tag" };
    when = c.tags;
  }
  const opens = opensText?.trim() ?? "";
  if (!t) return { ok: false, error: "더할 한 줄을 줘요" };
  if (t.length > REMEMBER_MAX) return { ok: false, error: `한 줄은 ${REMEMBER_MAX}자까지예요(${t.length}자)` };
  if (opens.length > REMEMBER_MAX) return { ok: false, error: `열 때는 ${REMEMBER_MAX}자까지예요(${opens.length}자)` };
  const fields = [...(when.length ? [MEMORY_FIELDS.when] : []), ...(opens ? [MEMORY_FIELDS.opens] : [])];
  if (fields.length) {
    const f = await store.addFields(memory, fields.map((name) => ({ name, type: "text" as const })));
    if (!f.ok) return { ok: false, error: `선반 메모리에 "${fields.join(", ")}" 칸을 두지 못했어요(더하지 않았어요): ${f.error}` };
  }
  return store.add(memory, { title: t, values: { [MEMORY_FIELDS.date]: today, [MEMORY_FIELDS.state]: MEMORY_STATES.live, ...(when.length ? { [MEMORY_FIELDS.when]: when.join(", ") } : {}), ...(opens ? { [MEMORY_FIELDS.opens]: opens } : {}) } });
}

/**
 * 선반 메모리 보기(순수, neuron shelf show <선반> [<행 id 앞자리>]): 앞자리를 주면 그 행 하나의 전문(무엇·열 때·적용 조건·근거·확인), 안 주면 쓰는 중인 행마다 ref 줄.
 * only를 주면 그 태그 가운데 하나라도 맞는 행만(받는 줄의 태그와 같은 판정: 표가 있으면 같은 말·위 낱말까지, 표에 없는 태그는 실패).
 * 받는 깊이 ref가 싣는 줄의 끝 명령이 이것이다. 앞자리가 둘 이상에 맞거나 없으면 짐작하지 않고 실패한다
 */
export function shelfMemoryView(rows: readonly MemoryRow[], read: string, prefix?: string, only?: { tags: string; vocab?: Vocab }): Result<{ text: string }> {
  if (prefix && only) return { ok: false, error: "행 id 앞자리와 --when은 같이 쓰지 않아요: 하나만 줘요", slip: "usage" };
  if (!prefix) {
    let live = liveMemory(rows);
    if (only) {
      const { vocab } = only;
      const want = vocab ? tagsChecked(vocab, conditionsOf(only.tags)) : { ok: true as const, tags: conditionsOf(only.tags) };
      if (!want.ok) return { ok: false, error: `${unknownTagsSay(want.unknown)}. ${WORDS_SEE}`, slip: "unknown-tag" };
      if (!want.tags.length) return { ok: false, error: "--when에 태그가 비었어요", slip: "missing" };
      live = live.filter((r) => {
        const w = r.values[MEMORY_FIELDS.when];
        const tags = typeof w === "string" ? conditionsOf(w) : [];
        return (vocab ? expandedTags(vocab, tags) : tags).some((t) => want.tags.includes(t));
      });
      if (!live.length) return { ok: true, text: `${want.tags.join(", ")}에 맞는 배움이 없어요` };
    }
    return { ok: true, text: live.length ? [`${refHead(read)}:`, ...live.map(refLine)].join("\n") : "선반 메모리에 쓰는 중인 줄이 없어요" };
  }
  const hit = rows.filter((r) => r.id.startsWith(prefix));
  if (hit.length !== 1) return { ok: false, error: hit.length ? `${prefix}로 시작하는 행이 ${hit.length}개예요: 더 길게 줘요` : `선반 메모리에 ${prefix}로 시작하는 행이 없어요`, slip: "unknown-row" };
  const r = hit[0]!;
  const v = (k: string) => { const x = r.values[k]; return typeof x === "string" && x.trim() ? x.trim() : ""; };
  const lines = [
    `무엇: ${r.title}`,
    ...(v(MEMORY_FIELDS.opens) ? [`열 때: ${v(MEMORY_FIELDS.opens)}`] : []),
    ...(v(MEMORY_FIELDS.when) ? [`적용 조건: ${v(MEMORY_FIELDS.when)}`] : []),
    ...(v(MEMORY_FIELDS.basis) ? [`근거: ${v(MEMORY_FIELDS.basis)}`] : []),
    ...(v(MEMORY_FIELDS.check) ? [`확인: ${v(MEMORY_FIELDS.check)}${v(MEMORY_FIELDS.checkedOn) ? ` (${v(MEMORY_FIELDS.checkedOn)})` : ""}`] : []),
    `날짜: ${memoryDate(r)} · 상태: ${v(MEMORY_FIELDS.state) || "?"} · 행 ${r.id}`,
  ];
  return { ok: true, text: lines.join("\n") };
}
