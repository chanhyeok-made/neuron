/**
 * neuron 걸음 1b 나란히 보기(원천 데이터베이스와 스킬 선반): 지금 길의 행을 neuron에 행 id 그대로 항목으로 들이고, 행 사이를 가리키는 칸은 관계 줄로 들인다.
 * neuron에서 다시 읽은 행으로 같은 판정(제품 표 문제·허락 목록)을 돌려 지금 길의 결과와 견준다.
 * 통과: 항목 수 = 행 수, 관계 줄 수 = 원천이 가리킨 수(관계 칸 값 + 가리키는 글 칸 값), 자료 다름 0, 판정 다름 0.
 *
 *   node .neuron/neuron.mjs source rows <문서 id>… > rows.json   (지금 길: 이 저장소의 원천 키로 읽는다)
 *   NEURON_SERVICE_URL=… NEURON_SERVICE_KEY_A=… npx tsx server/scripts/source-compare.ts --rows rows.json --part <문서 id>=<product|change|permission|project|row> … [--shelf skills/shelf.json] [--key-env …] [--dry]
 *
 * 글 문서(칸·행 없음)는 문서 머리 항목 하나로 들인다(걸음 2 새 그리기). neuron이 따로 모양을 둔 메모리·의도는 row로 다시 들이지 않는다(같은 사실이 둘이 된다):
 * intent는 원천 행에서 의도 항목(id = 의도 id)을 다시 쓰고(원천 행 id·판·차례는 몸의 row에), memory는 메모리 책을 문서 머리로 삼아 머리 칸만 더한다
 * (행은 neuron 메모리 길이 들이고 이 문은 쓰지 않는다. 행 글·행 판은 neuron 메모리 모양에 아직 없어 견줌에서 뺀다), doc(.dna)은 머리만 두고 행은 아래 문서 머리(위 문서·행 값·차례)에서 되읽는다.
 * 문서 머리는 원천이 준 위 문서·위 데이터베이스의 행 값·아래 문서를 함께 둔다. 되읽은 문서 전체(머리와 행)를 원천이 준 것과 견준다.
 * 가리키는 글 칸(지금 원천은 관계 칸이 아니라 글로 가리킨다): 제품 표의 "기대는 제품"(제품 이름, 쉼표로 여럿) → 그 제품 행, 바뀐 기록의 "의도"(의도 id) → 그 의도 항목.
 * 가리킨 곳을 찾지 못하면 짐작하지 않고 멈춘다(관계 칸 값은 가리킨 행을 못 읽어도 id가 있어 줄이 된다). 다시 들여도 같은 항목은 쓰지 않는다. 걸음 8에 옛 길과 함께 걷는다.
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:data.fixed-ids@1
 */
import { readFileSync } from "node:fs";
import { readPermissions } from "../../src/contracts/permissions";
import { productProblems, productsOfRows } from "../../src/directory/domain/products";
import { canon, type DbDoc, docHead, docOfNeuron, type HeadRows, intentItemsOf, type ItemOut, type LinkOut, MEMORY_ITEM_KIND, memoryHead, type RowKind as Kind, rowKey, rowsFromNeuron, rowsToNeuron, type RowsDoc } from "../../src/setup/domain/neuron-rows";

export { canon, type DbDoc, type ItemOut, type Kind, type LinkOut, rowKey, rowsFromNeuron, rowsToNeuron, type RowsDoc };
type Link = { name: string; to: string; rev: null };

/**
 * 같은 판정: 지금 길과 새 길에 같은 판정 함수를 주고 행만 바꾼다(제품 표 문제, 허락 목록). 바뀐 기록·스킬은 판정 없이 자료만 견준다.
 * 프로젝트 목록도 자료만 견준다: 읽는 꼴(projectsOfRows)은 글 칸과 관계 칸의 id만 읽어 자료가 같으면 같고, 그 어댑터는 조직 값을 고른 입구 뒤에서만 읽힌다
 */
export function judgeOf(kind: Kind, rows: readonly { id?: string; title: string; values: Readonly<Record<string, unknown>> }[]): unknown {
  if (kind === "product") return productProblems(productsOfRows(rows).map((p) => ({ ...p, relies: [...p.relies].sort() }))).sort();
  if (kind === "permission") { const p = readPermissions(rows as never); return { allow: [...p.allow].sort(), deny: [...p.deny].sort(), ask: [...p.ask].sort(), problems: [...p.problems].sort() }; }
  return null;
}

/** 스킬 선반 → 항목(관계 칸 없음): id는 skill:<이름>, 몸은 선반 줄 그대로 */
export function shelfToNeuron(shelf: { skills: Record<string, Record<string, unknown>> }): ItemOut[] {
  return Object.entries(shelf.skills).map(([name, s]) => ({ id: `skill:${name}`, kind: "skill", line: name, body: s }));
}

const KINDS: readonly HeadRows[] = ["product", "change", "permission", "project", "row", "intent", "memory", "doc"];
const OWN_SHAPE: ReadonlySet<HeadRows> = new Set(["intent", "memory", "doc"]);

/** 문서 머리 전체를 견줄 꼴: 판·글·제목·칸·위 문서·행 값·아래 문서와 행마다의 견줄 꼴(행 차례 포함) */
export function docKey(d: { revision?: number; body?: string; title?: string; fields?: unknown; parent?: unknown; row?: unknown; children?: unknown; rows?: readonly { id: string; title: string; body: string; revision: number; values: Readonly<Record<string, unknown>> }[] }): string {
  return canon({ revision: d.revision ?? 0, body: d.body ?? "", title: d.title ?? "", fields: d.fields ?? null, parent: d.parent ?? null, row: d.row ?? null, children: d.children ?? null,
    rows: d.rows ? d.rows.map((r) => `${r.id}\u0000${rowKey("row", r)}`) : null });
}

async function main(args: string[]): Promise<number> {
  const opt = (name: string, d: string) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1]! : d; };
  const many = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]!] : []));
  const keyEnv = opt("--key-env", "NEURON_SERVICE_KEY_A"), dry = args.includes("--dry");
  const rowsFile = opt("--rows", ""), shelfFile = opt("--shelf", "");
  const docs = rowsFile ? (JSON.parse(readFileSync(rowsFile, "utf8")) as { docs: RowsDoc[] }).docs : [];
  const parts = many("--part").map((p) => {
    const [doc, kind] = p.split("=");
    if (!doc || !KINDS.includes(kind as HeadRows)) throw new Error(`--part 모양: <문서 id>=<${KINDS.join("|")}> (받은 것: ${p})`);
    const d = docs.find((x) => x.id === doc);
    if (!d) throw new Error(`${rowsFile}에 ${doc}가 없어요`);
    return { doc: d, kind: kind as HeadRows };
  });
  // 위 데이터베이스(.dna)에서 몇째 행인가: 위 문서가 받은 문서들에 있으면 그 행 차례
  const orderIn = (d: RowsDoc) => { const up = d.parent ? docs.find((x) => x.id === d.parent) : undefined; const i = up?.rows?.findIndex((r) => r.id === d.id) ?? -1; return i >= 0 ? i : undefined; };
  if (!parts.length && !shelfFile) throw new Error("견줄 것이 없어요: --rows와 --part, 또는 --shelf");
  const skills = shelfFile ? shelfToNeuron(JSON.parse(readFileSync(shelfFile, "utf8"))) : [];
  const rowParts = parts.filter((p) => !OWN_SHAPE.has(p.kind)) as { doc: RowsDoc; kind: Kind }[];
  const sets = rowParts.map(({ doc, kind }) => ({ kind, doc: doc.id, head: docHead(doc, kind, orderIn(doc)), rows: doc.rows ?? [], ...rowsToNeuron(doc, kind) }));
  if (dry) { console.log(JSON.stringify({ parts: sets.map((s) => ({ kind: s.kind, doc: s.doc, rows: s.items.length, sourceRefs: s.refs })), own: parts.filter((p) => OWN_SHAPE.has(p.kind)).map((p) => ({ kind: p.kind, doc: p.doc.id, rows: p.doc.rows?.length ?? 0 })), skills: skills.length }, null, 2)); return 0; }

  const url = process.env.NEURON_SERVICE_URL?.replace(/\/$/, ""), key = process.env[keyEnv];
  if (!url) throw new Error("NEURON_SERVICE_URL이 없어요");
  if (!key) throw new Error(`${keyEnv}가 없어요`);
  const call = async (path: string, init?: RequestInit) => {
    const r = await fetch(`${url}${path}`, { ...init, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" } });
    if (!r.ok) throw new Error(`${init?.method ?? "GET"} ${path} ${r.status}: ${await r.text()}`);
    return (await r.json()) as Record<string, unknown>;
  };
  const before = new Map(((await call("/v1/items")).items as ItemOut[]).map((i) => [i.id, i]));
  const n = { written: 0, same: 0, linksAdded: 0, linksRemoved: 0 };
  const put = async (it: ItemOut, ls: Link[] | null) => {
    const b = before.get(it.id);
    if (b && b.kind === it.kind && b.line === it.line && canon(b.body) === canon(it.body)) n.same++;
    else { await call(`/v1/items/${encodeURIComponent(it.id)}`, { method: "PUT", body: JSON.stringify({ kind: it.kind, line: it.line, body: it.body, ...(it.scope ? { scope: it.scope } : {}), why: "걸음 1b·2 원천 들이기" }) }); n.written++; }
    if (!ls) return;
    const r = await call(`/v1/links/${encodeURIComponent(it.id)}`, { method: "PUT", body: JSON.stringify({ links: ls, why: "걸음 1b 원천 행 들이기" }) });
    n.linksAdded += r.added as number; n.linksRemoved += r.removed as number;
  };
  for (const s of sets) { await put(s.head, null); for (const it of s.items) await put(it, s.links.get(it.id)!); }
  for (const it of skills) await put(it, null);
  // neuron이 따로 모양을 둔 셋: 의도 항목은 원천 행에서 다시 쓰고, 메모리는 책에 머리 칸·항목에 행 글·판만 더하고, .dna는 머리만
  const missing: string[] = [];
  for (const { doc, kind } of parts.filter((p) => OWN_SHAPE.has(p.kind))) {
    const db = doc as DbDoc;
    if (kind === "intent") {
      await put(docHead(doc, "intent", orderIn(doc)), null);
      const { items, links } = intentItemsOf(db, before);
      for (const it of items) await put(it, links.get(it.id)!);
    } else if (kind === "memory") {
      // 행은 neuron 메모리 길(importMemory)만 쓴다: 이 문이 메모리 항목을 쓰지 않는다(범위 없는 PUT이 책 범위를 비운 일이 있었다, 2026-12-09 스테이징)
      await put(memoryHead(doc, before.get(doc.id), orderIn(doc)), null);
      for (const r of db.rows) { const b = before.get(r.id); if (!b || b.kind !== MEMORY_ITEM_KIND) missing.push(r.id); }
    } else await put(docHead(doc, "doc", orderIn(doc)), null);
  }

  const after = (await call("/v1/items")).items as ItemOut[];
  const got = (await call("/v1/links")).links as LinkOut[];
  const out = sets.map((s) => {
    const ids = new Set(s.items.map((i) => i.id));
    const mine = after.filter((i) => ids.has(i.id)), lines = got.filter((l) => ids.has(l.from));
    const back = rowsFromNeuron(mine, lines, s.kind);
    const local = new Map(s.rows.map((r) => [r.id, rowKey(s.kind, r)]));
    const dataDiff = back.filter((r) => local.get(r.id) !== rowKey(s.kind, r)).map((r) => r.id);
    const same = canon(judgeOf(s.kind, s.rows)) === canon(judgeOf(s.kind, back));
    return { kind: s.kind, doc: s.doc, rows: s.rows.length, items: back.length, sourceRefs: s.refs, neuronLinks: lines.length,
      countMatch: back.length === s.rows.length && lines.length === s.refs, sameData: dataDiff.length === 0, ...(dataDiff.length ? { dataDiff } : {}),
      ...(judgeOf(s.kind, s.rows) === null ? {} : { sameJudge: same, judged: judgeOf(s.kind, s.rows) }) };
  });
  const skillIds = new Set(skills.map((s) => s.id));
  const skillBack = new Map(after.filter((i) => skillIds.has(i.id)).map((i) => [i.id, canon(i.body)]));
  const skillDiff = skills.filter((s) => skillBack.get(s.id) !== canon(s.body)).map((s) => s.id);
  // 알고 둔 빈 곳: neuron 메모리 모양에는 행 글·행 판이 없다(메모리 문서는 그리기에서 읽히는지만 본다 checkOnly). 걸음 8 전에 메모리 길에 더한다
  const gapOf = <D extends Parameters<typeof docKey>[0]>(kind: HeadRows, d: D): D => kind === "memory" && d.rows ? { ...d, rows: d.rows.map((r) => ({ ...r, body: "", revision: 0 })) } : d;
  const own = parts.filter((p) => OWN_SHAPE.has(p.kind)).map(({ doc, kind }) => {
    const back = docOfNeuron(doc.id, after, got);
    const want = docKey(gapOf(kind, doc)), have = back ? docKey(gapOf(kind, back)) : null;
    const rowsDiff = back?.rows && doc.rows ? doc.rows.filter((r) => { const x = back.rows!.find((y) => y.id === r.id); return !x || rowKey("row", x) !== rowKey("row", r); }).map((r) => r.id) : [];
    return { kind, doc: doc.id, rows: doc.rows?.length ?? 0, items: back?.rows?.length ?? 0, same: want === have, ...(rowsDiff.length ? { rowsDiff: rowsDiff.slice(0, 20) } : {}) };
  });
  const result = { ...n, parts: out, own, ...(missing.length ? { missingMemory: missing } : {}), ...(skills.length ? { skills: { shelf: skills.length, items: skillBack.size, sameData: skillDiff.length === 0, ...(skillDiff.length ? { skillDiff } : {}) } } : {}) };
  console.log(JSON.stringify(result, null, 2));
  const ok = out.every((p) => p.countMatch && p.sameData && p.sameJudge !== false) && own.every((p) => p.same) && !missing.length && (!skills.length || (skillBack.size === skills.length && skillDiff.length === 0));
  return ok ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e: Error) => { console.error(`source-compare: ${e.message}`); process.exit(2); });
}
