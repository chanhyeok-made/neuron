/**
 * 받은 선반 하나를 지시 글 절로 그린다(순수): 선반의 의도(규칙·맥락 사본)와 메모리 행마다 받는 줄의 깊이(domain/receives depthOf)로 싣는다.
 * full은 전문, line은 굵은 머리와 한 줄(intent/format lineOf, 메모리는 제목), ref는 메모리 행마다 "열 때 → 무엇 앞머리"와 읽는 명령(의도는 굵은 머리와 id),
 * index는 id만(전문은 부를 때), none은 싣지 않는다. 안 씀인 의도·대체된 메모리는 싣지 않는다.
 * 선반에 분류 표가 있으면 항목의 태그는 표의 이름으로 바로잡고 위 낱말까지 펼쳐서, 받는 줄의 태그는 표의 이름으로 바로잡아서 맞댄다(domain/vocab, 태그=성능 줄이 렌더링 배움에 맞는다).
 * ref 메모리 줄은 선반마다 REF_MAX자까지 최근 것부터 싣고, 넘친 줄 수와 다 보는 명령을 적는다(세션 메모리 상한과 따로다, 설계 문서 694c2a01 4절).
 * 실린 의도는 맥락 묶음에 들어가 상한(context.maxListed)과 --loads에 그대로 센다(전문은 늘, 한 줄·색인은 부를 때 몫).
 * 설계 문서 3700bfd1(2026-11-22)
 * @intent principle:meta.lean-context@2 principle:code.same-check@1 principle:data.fail-loudly@1
 */
import type { Receive, ReceiveDepth } from "../../contracts/project";
import { foldedIds, liveMemory, memoryAddedAt, memoryFreshness, memoryLine, MEMORY_FIELDS, rowTag, type MemoryRow } from "../../contracts/memory";
import { conditionsOf, lineOf, parseIntents } from "../../intent/format";
import { depthOf, receivesText } from "./receives";
import { expandedTags, tagName, type Vocab } from "./vocab";

/** 선반에서 실은 것 하나: 의도 id(메모리 행이면 memory), 어떻게 실었나, 그 깊이를 준 줄의 까닭 */
export type ShelfItem = { id: string; how: "full" | "index"; depth: Exclude<ReceiveDepth, "none">; why?: string };
export type ShelfMemoryLoad = { depth: Exclude<ReceiveDepth, "none">; count: number; why?: string };

const RETIRED = "안 씀";
/** ref 깊이로 싣는 선반 메모리 줄의 상한(선반 하나, 글자 수). 여는 명령을 줄에서 빼며 그 몫만큼 낮췄다: 그대로 두면 줄어든 자리를 배움이 더 채워 지시 글이 줄지 않는다(실리는 줄 수는 앞과 비슷하다, 2027-01-02) */
export const REF_MAX = 1_100;
/**
 * full·line 깊이로 싣는 선반 메모리 줄의 상한(선반 하나, 글자 수): 선반 메모리는 받는 쪽 몰래 늘어나 지시 글 상한을 넘긴다(2026-12-22, 70줄).
 * 최근 것부터 싣고 넘친 줄은 ref 줄로 내려 REF_MAX 아래에 싣는다(그것도 넘치면 세어 다 보는 명령)
 */
export const LINE_MAX = 3_000;
/** ref 줄에 싣는 무엇(제목)의 앞머리 글자 수 */
const REF_HEAD = 40;

/** ref 줄 묶음의 머리(순수): 여는 명령은 줄마다 되풀이하지 않고 여기 한 번만 적는다 @intent principle:meta.lean-context@2 */
export const refHead = (read: string): string => `열 때가 맞으면 \`${read} <줄 끝 id>\`로 전문을 읽어요`;
/** 메모리 행 하나의 ref 줄(순수): 열 때가 없으면 무엇 앞머리만. 여는 명령은 refHead가 준다 */
export function refLine(row: MemoryRow): string {
  const o = row.values[MEMORY_FIELDS.opens];
  const head = row.title.length > REF_HEAD ? `${row.title.slice(0, REF_HEAD)}…` : row.title;
  return `- ${typeof o === "string" && o.trim() ? `열 때: ${o.trim()} → ` : ""}${head} \`${rowTag(row.id)}\``;
}
const whyOf = (l?: Receive) => (l ? l.why ?? receivesText([l]) : undefined);

export function shelfSection(x: {
  shelf: { id: string; name: string };
  docs: readonly { topic: string; body: string }[];
  memory?: { doc: string; rows: readonly MemoryRow[] };
  lines: readonly Receive[];
  when?: ReadonlySet<string>;
  show: string;
  /** 선반 메모리 한 줄을 다 읽는 명령(뒤에 행 id 앞자리를 붙인다). ref 줄의 머리와 넘침 안내에 쓴다 */
  showRow: string;
  /** 선반의 분류 표(없으면 태그를 글자 그대로 맞댄다) */
  vocab?: Vocab;
}): { body: string; items: (ShelfItem & { from: string })[]; memory: ShelfMemoryLoad[]; problems: string[] } {
  const problems: string[] = [];
  const items: (ShelfItem & { from: string })[] = [];
  const full: string[] = [], line: string[] = [], ref: string[] = [], index: string[] = [];
  const v = x.vocab;
  const lines = v ? x.lines.map((l) => (l.tags?.length ? { ...l, tags: l.tags.map((t) => tagName(v, t)) } : l)) : x.lines;
  const fit = (tags: readonly string[]) => depthOf(lines, v ? expandedTags(v, tags) : tags, x.when);
  for (const d of x.docs) {
    for (const it of parseIntents(d.body).intents) {
      if (it.attrs?.["상태"] === RETIRED) continue;
      const tags = it.attrs?.["적용 조건"] ? conditionsOf(it.attrs["적용 조건"]) : [];
      const r = fit(tags);
      if (!r.ok) { problems.push(`선반 ${x.shelf.name}의 ${it.id}: ${r.error}`); continue; }
      if (r.depth === "none") continue;
      const why = whyOf(r.line);
      items.push({ id: it.id, from: d.topic, how: r.depth === "full" ? "full" : "index", depth: r.depth, ...(why ? { why } : {}) });
      if (r.depth === "full") full.push(`#### ${it.title}\n\`${it.id}\` · 판 ${it.rev}\n\n${it.text.trim()}`);
      else if (r.depth === "line") { const l = lineOf(it); line.push(`- **${it.title}**${l && l !== it.title ? ` ${l}` : ""} \`${it.id}\``); }
      else if (r.depth === "ref") ref.push(`- **${it.title}** \`${it.id}\``);
      else index.push(`\`${it.id}\``);
    }
  }
  // 메모리: 쓰는 중이고 묶음에 접히지 않은 행(묶음은 한 줄로). 제목이 곧 한 줄이라 full·line이 같은 글이다
  const memory: ShelfMemoryLoad[] = [];
  const memLines: string[] = [];
  const memFull: MemoryRow[] = [];
  const memRefs: MemoryRow[] = [];
  const tagsBy = new Map<string, readonly string[]>();
  let memIndex = 0, refOver = 0;
  if (x.memory) {
    const folded = foldedIds(x.memory.rows);
    const by = new Map<string, ShelfMemoryLoad>();
    for (const row of liveMemory(x.memory.rows).filter((r) => !folded.has(r.id))) {
      const w = row.values[MEMORY_FIELDS.when];
      const r = fit(typeof w === "string" && w.trim() ? conditionsOf(w) : []);
      if (!r.ok) { problems.push(`선반 ${x.shelf.name}의 메모리 ${row.id.slice(0, 8)}: ${r.error}`); continue; }
      if (r.depth === "none") continue;
      const why = whyOf(r.line);
      const key = `${r.depth}\n${why ?? ""}`;
      by.set(key, { depth: r.depth, count: (by.get(key)?.count ?? 0) + 1, ...(why ? { why } : {}) });
      tagsBy.set(row.id, r.line?.tags ?? []);
      if (r.depth === "index") memIndex++;
      else if (r.depth === "ref") memRefs.push(row);
      else memFull.push(row);
    }
    memory.push(...by.values());
    // full·line 메모리 줄: 최근 것부터 상한까지, 넘친 줄은 ref 줄로 내린다
    const rows = x.memory.rows;
    let lineChars = 0;
    for (const row of [...memFull].sort((a, b) => memoryFreshness(b, rows).localeCompare(memoryFreshness(a, rows)))) {
      const l = memoryLine(row, rows);
      if (lineChars + l.length + 1 > LINE_MAX) { memRefs.push(row); continue; }
      memLines.push(l);
      lineChars += l.length + 1;
    }
  }
  // ref 메모리 줄: 최근 것부터 상한까지(넘친 줄은 세어 다 보는 명령을 적는다)
  const refLines: string[] = [];
  let refChars = 0;
  const overTags: (readonly string[])[] = [];
  for (const row of [...memRefs].sort((a, b) => memoryAddedAt(b).localeCompare(memoryAddedAt(a)))) {
    const l = refLine(row);
    if (refChars + l.length + 1 > REF_MAX) { refOver++; overTags.push(tagsBy.get(row.id) ?? []); continue; }
    refLines.push(l);
    refChars += l.length + 1;
  }
  // 넘친 줄이 모두 태그로 고른 것이면 그 태그로 거른 목록을 가리킨다(선반 전체를 열면 고르지 않은 배움이 섞인다). 태그 없는 줄이 섞이면 전체 목록
  const moreTags = overTags.every((t) => t.length) ? [...new Set(overTags.flat())] : [];
  const showMore = `${x.showRow}${moreTags.length ? ` --when "${moreTags.join(", ")}"` : ""}`;
  const blocks = [
    `선반 **${x.shelf.name}**(\`${x.shelf.id}\`)에서 받은 것이에요. 이 선반은 고치지 않고 주인에게 부탁해요. 한 줄·id만 실린 의도의 전문은 \`${x.show}\`로 읽어요.`,
    ...full,
    [...line, ...ref, ...(index.length ? [`- 부를 때 읽는 것: ${index.join(" ")}`] : [])].join("\n"),
    memLines.length ? `선반 메모리:\n${memLines.join("\n")}` : "",
    refLines.length || refOver ? `선반 배움(${refHead(x.showRow)}):\n${[...refLines, ...(refOver ? [`- ${refOver}줄 더: \`${showMore}\``] : [])].join("\n")}` : "",
    memIndex ? `- 선반 메모리 ${memIndex}줄은 이 세션에 싣지 않았어요(선반 메모리 ${x.memory!.doc})` : "",
  ].filter(Boolean);
  return { body: items.length || memory.length ? blocks.join("\n\n") : "", items, memory, problems };
}
