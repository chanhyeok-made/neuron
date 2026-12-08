/**
 * neuron 걸음 1b 나란히 보기(원천 데이터베이스와 스킬 선반): 지금 길의 행을 neuron에 행 id 그대로 항목으로 들이고, 행 사이를 가리키는 칸은 관계 줄로 들인다.
 * neuron에서 다시 읽은 행으로 같은 판정(제품 표 문제·허락 목록)을 돌려 지금 길의 결과와 견준다.
 * 통과: 항목 수 = 행 수, 관계 줄 수 = 원천이 가리킨 수(관계 칸 값 + 가리키는 글 칸 값), 자료 다름 0, 판정 다름 0.
 *
 *   node .neuron/neuron.mjs source rows <문서 id>… > rows.json   (지금 길: 이 저장소의 원천 키로 읽는다)
 *   NEURON_SERVICE_URL=… NEURON_SERVICE_KEY_A=… npx tsx server/scripts/source-compare.ts --rows rows.json --part <문서 id>=<product|change|permission|project> … [--shelf skills/shelf.json] [--key-env …] [--dry]
 *
 * 가리키는 글 칸(지금 원천은 관계 칸이 아니라 글로 가리킨다): 제품 표의 "기대는 제품"(제품 이름, 쉼표로 여럿) → 그 제품 행, 바뀐 기록의 "의도"(의도 id) → 그 의도 항목.
 * 가리킨 곳을 찾지 못하면 짐작하지 않고 멈춘다(관계 칸 값은 가리킨 행을 못 읽어도 id가 있어 줄이 된다). 다시 들여도 같은 항목은 쓰지 않는다. 걸음 8에 옛 길과 함께 걷는다.
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:data.fixed-ids@1
 */
import { readFileSync } from "node:fs";
import { readPermissions } from "../../src/contracts/permissions";
import type { DocField, DocRow } from "../../src/contracts/source";
import { PRODUCT_FIELDS } from "../../src/directory/contract";
import { productProblems, productsOfRows } from "../../src/directory/domain/products";
import { ID } from "../src/door";

export type Kind = "product" | "change" | "permission" | "project" | "skill";
export type RowsDoc = { id: string; title: string; fields: readonly DocField[]; rows: readonly DocRow[] };
export type ItemOut = { id: string; kind: string; line: string; body: Record<string, unknown> };
export type LinkOut = { from: string; name: string; to: string; rev: number | null };
type Link = { name: string; to: string; rev: null };

/** 가리키는 글 칸: 칸 이름과 값 → 가리킨 id들(못 찾으면 던진다), 항목을 가리키는 값이 아니면 null(글 그대로 둔다) */
type TextRef = { field: string; to: (value: string, byTitle: ReadonlyMap<string, string>) => string[] | null };
const list = (v: string) => v.split(/[,，、]/).map((x) => x.trim()).filter(Boolean);
export const TEXT_REFS: Partial<Record<Kind, TextRef>> = {
  product: { field: PRODUCT_FIELDS.relies, to: (v, byTitle) => list(v).map((n) => { const id = byTitle.get(n); if (!id) throw new Error(`"${PRODUCT_FIELDS.relies}"의 "${n}"이 표에 없어요`); return id; }) },
  // 바뀐 기록의 의도 칸은 의도 id 말고 목록 칸 바꿈(목록:<행>/<칸>)도 적는다: 항목 id 모양일 때만 관계 줄로
  change: { field: "의도", to: (v) => (ID.test(v.trim()) ? [v.trim()] : null) },
};

/** 행 → 항목 몸: 관계 칸과 가리키는 글 칸은 관계 줄로 가므로 몸에서 뺀다. 원천 판(revision)은 항목 판과 다른 값이다 */
export type RowBody = { doc: string; body: string; revision: number; values: Record<string, string | number> };

/** 데이터베이스 하나 → 항목과 관계 줄. 같은 행 id·같은 관계 줄이 둘이면 짐작하지 않고 실패한다 */
export function rowsToNeuron(doc: RowsDoc, kind: Kind): { items: ItemOut[]; links: Map<string, Link[]>; refs: number } {
  const relations = new Set(doc.fields.filter((f) => f.type === "relation").map((f) => f.name));
  const ref = TEXT_REFS[kind];
  const byTitle = new Map(doc.rows.map((r) => [r.title.trim(), r.id]));
  const items: ItemOut[] = [], links = new Map<string, Link[]>();
  let refs = 0;
  for (const r of doc.rows) {
    if (links.has(r.id)) throw new Error(`같은 행 id가 두 번 있어요: ${r.id}`);
    const values: Record<string, string | number> = {}, ls: Link[] = [];
    for (const [name, v] of Object.entries(r.values)) {
      if (relations.has(name) || Array.isArray(v)) {
        // 가리킨 행을 못 읽었어도(unread) id는 있다: 관계 줄은 id만 쓴다
        for (const t of v as readonly { id: string }[]) { ls.push({ name, to: t.id, rev: null }); refs++; }
      } else if (ref && name === ref.field && ref.to(String(v), byTitle)) {
        for (const to of ref.to(String(v), byTitle)!) { ls.push({ name, to, rev: null }); refs++; }
      } else values[name] = v as string | number;
    }
    if (new Set(ls.map((l) => `${l.name}\u0000${l.to}`)).size !== ls.length) throw new Error(`${r.id}에 같은 관계 줄이 두 번 있어요`);
    const body: RowBody = { doc: doc.id, body: r.body, revision: r.revision, values };
    items.push({ id: r.id, kind, line: r.title, body });
    links.set(r.id, ls);
  }
  return { items, links, refs };
}

/** neuron에서 읽은 항목·관계 줄 → 판정이 받는 행 모양. 관계 줄은 가리키는 글 칸이면 그 글로(제품은 이름, 차례는 이름 차례), 아니면 관계 값으로 되돌린다 */
export function rowsFromNeuron(items: readonly ItemOut[], links: readonly LinkOut[], kind: Kind): { id: string; title: string; body: string; revision: number; values: Record<string, unknown> }[] {
  const mine = items.filter((i) => i.kind === kind);
  const title = new Map(mine.map((i) => [i.id, i.line]));
  const by = new Map<string, LinkOut[]>();
  for (const l of links) by.set(l.from, [...(by.get(l.from) ?? []), l]);
  const ref = TEXT_REFS[kind];
  return mine.map((i) => {
    const b = i.body as unknown as RowBody;
    const values: Record<string, unknown> = { ...b.values };
    for (const l of by.get(i.id) ?? []) {
      if (ref && l.name === ref.field) {
        const t = kind === "product" ? title.get(l.to) : l.to;
        if (t === undefined) throw new Error(`${i.id}의 "${l.name}"이 가리키는 ${l.to}가 neuron에 없어요`);
        values[l.name] = [...(values[l.name] ? list(String(values[l.name])) : []), t].sort().join(", ");
      } else values[l.name] = [...((values[l.name] as { id: string }[] | undefined) ?? []), { id: l.to }].sort((x, y) => x.id.localeCompare(y.id));
    }
    return { id: i.id, title: i.line, body: b.body, revision: b.revision, values };
  });
}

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

/** 행 하나의 견줄 꼴: 가리키는 글 칸은 이름 차례를 빼고, 관계 값은 id 차례로 */
export function rowKey(kind: Kind, r: { title: string; body: string; revision: number; values: Readonly<Record<string, unknown>> }): string {
  const ref = TEXT_REFS[kind];
  const values = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, ref && k === ref.field ? list(String(v)).sort().join(", ")
    : Array.isArray(v) ? (v as { id: string }[]).map((t) => t.id).sort() : v]).filter(([k, v]) => !(ref && k === ref.field && v === "")));
  return canon({ title: r.title, body: r.body, revision: r.revision, values });
}

export const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

const KINDS: readonly Kind[] = ["product", "change", "permission", "project"];

async function main(args: string[]): Promise<number> {
  const opt = (name: string, d: string) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1]! : d; };
  const many = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]!] : []));
  const keyEnv = opt("--key-env", "NEURON_SERVICE_KEY_A"), dry = args.includes("--dry");
  const rowsFile = opt("--rows", ""), shelfFile = opt("--shelf", "");
  const docs = rowsFile ? (JSON.parse(readFileSync(rowsFile, "utf8")) as { docs: RowsDoc[] }).docs : [];
  const parts = many("--part").map((p) => {
    const [doc, kind] = p.split("=");
    if (!doc || !KINDS.includes(kind as Kind)) throw new Error(`--part 모양: <문서 id>=<${KINDS.join("|")}> (받은 것: ${p})`);
    const d = docs.find((x) => x.id === doc);
    if (!d) throw new Error(`${rowsFile}에 ${doc}가 없어요`);
    return { doc: d, kind: kind as Kind };
  });
  if (!parts.length && !shelfFile) throw new Error("견줄 것이 없어요: --rows와 --part, 또는 --shelf");
  const sets = parts.map(({ doc, kind }) => ({ kind, doc: doc.id, rows: doc.rows, ...rowsToNeuron(doc, kind) }));
  const skills = shelfFile ? shelfToNeuron(JSON.parse(readFileSync(shelfFile, "utf8"))) : [];
  if (dry) { console.log(JSON.stringify({ parts: sets.map((s) => ({ kind: s.kind, doc: s.doc, rows: s.items.length, sourceRefs: s.refs })), skills: skills.length }, null, 2)); return 0; }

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
    else { await call(`/v1/items/${encodeURIComponent(it.id)}`, { method: "PUT", body: JSON.stringify({ kind: it.kind, line: it.line, body: it.body, why: "걸음 1b 원천 행 들이기" }) }); n.written++; }
    if (!ls) return;
    const r = await call(`/v1/links/${encodeURIComponent(it.id)}`, { method: "PUT", body: JSON.stringify({ links: ls, why: "걸음 1b 원천 행 들이기" }) });
    n.linksAdded += r.added as number; n.linksRemoved += r.removed as number;
  };
  for (const s of sets) for (const it of s.items) await put(it, s.links.get(it.id)!);
  for (const it of skills) await put(it, null);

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
  const result = { ...n, parts: out, ...(skills.length ? { skills: { shelf: skills.length, items: skillBack.size, sameData: skillDiff.length === 0, ...(skillDiff.length ? { skillDiff } : {}) } } : {}) };
  console.log(JSON.stringify(result, null, 2));
  const ok = out.every((p) => p.countMatch && p.sameData && p.sameJudge !== false) && (!skills.length || (skillBack.size === skills.length && skillDiff.length === 0));
  return ok ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e: Error) => { console.error(`source-compare: ${e.message}`); process.exit(2); });
}
