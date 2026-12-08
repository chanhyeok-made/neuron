/**
 * neuron 걸음 1b 나란히 보기(의도): 지금 길의 의도 사본(.dna/intents/*.md)을 neuron에 id 그대로 항목과 관계 줄로 들이고,
 * neuron에서 다시 읽은 의도로 판 검사(표시·관계·구현·순환·언급)를 돌려 지금 길의 결과와 견준다.
 * 통과: 항목 수 = 의도 수, 관계 줄 수 = 원천 관계 칸 수, 판 검사 결과 다름 0(나가는 값 0).
 *
 *   NEURON_SERVICE_URL=… NEURON_SERVICE_KEY_A=… npx tsx server/scripts/intent-compare.ts [--dir .dna/intents] [--roots src,server] [--key-env NEURON_SERVICE_KEY_A] [--dry]
 *
 * 다시 들여도 같은 항목은 쓰지 않아 판이 오르지 않는다. 옛 길을 걷기 전 나란히 돌리는 동안만 쓴다(걸음 8에 옛 길과 함께 걷는다).
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { type Intent, type IntentLink } from "../../src/intent/format";
import { intentsOf, marksOf } from "../../src/intent/read";
import { cycleFindings, type Finding, findings, type Mark, mentionFindings } from "../../src/intent/trace";
import type { IntentRelation } from "../../src/intent/vocabulary";

/** 의도 항목의 몸: 의도 판(version)은 항목 판(rev, neuron이 올림)과 다른 값이다. copy·line은 어느 사본 몇째 줄에서 왔나 */
export type IntentBody = { version: number; text: string; attrs?: Intent["attrs"]; source: { copy: string; line: number } };
type ItemOut = { id: string; kind: string; line: string; body: Record<string, unknown> };
type LinkOut = { from: string; name: string; to: string; rev: number | null };

/** 의도 → 항목과 관계 줄. 한 의도에 같은 관계 줄이 둘이면 짐작하지 않고 실패한다 */
export function toNeuron(intents: readonly (Intent & { file: string })[], dir: string): { items: ItemOut[]; links: Map<string, { name: string; to: string; rev: number | null }[]> } {
  const ids = new Set<string>();
  const items: ItemOut[] = [], links = new Map<string, { name: string; to: string; rev: number | null }[]>();
  for (const x of intents) {
    if (ids.has(x.id)) throw new Error(`같은 의도 id가 두 사본에 있어요: ${x.id}`);
    ids.add(x.id);
    const body: IntentBody = { version: x.rev, text: x.text, ...(x.attrs ? { attrs: x.attrs } : {}), source: { copy: relative(dir, x.file).replace(/\.md$/, ""), line: x.line } };
    items.push({ id: x.id, kind: x.kind, line: x.title, body });
    const ls = x.links.map((l) => ({ name: l.relation, to: l.to, rev: l.rev }));
    if (new Set(ls.map((l) => `${l.name}\u0000${l.to}`)).size !== ls.length) throw new Error(`${x.id}에 같은 관계 줄이 두 번 있어요`);
    links.set(x.id, ls);
  }
  return { items, links };
}

/** neuron에서 읽은 항목·관계 줄 → 의도(판 검사가 받는 모양). 원천에서 온 차례(사본·줄)로 놓는다 */
export function fromNeuron(items: readonly ItemOut[], links: readonly LinkOut[], kinds: ReadonlySet<string>, dir: string): (Intent & { file: string })[] {
  const by = new Map<string, LinkOut[]>();
  for (const l of links) by.set(l.from, [...(by.get(l.from) ?? []), l]);
  return items.filter((i) => kinds.has(i.kind)).map((i) => {
    const b = i.body as unknown as IntentBody;
    const ls: IntentLink[] = (by.get(i.id) ?? []).map((l) => ({ relation: l.name as IntentRelation, to: l.to, rev: l.rev }));
    return { id: i.id, kind: i.kind as Intent["kind"], title: i.line, rev: b.version, text: b.text, line: b.source.line, links: ls, ...(b.attrs ? { attrs: b.attrs } : {}), file: join(dir, `${b.source.copy}.md`) };
  }).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

/** 판 검사(의도 자료만 쓰는 넷): 지금 길과 새 길에 같은 표시·같은 에이전트 규칙을 주고 의도 자료만 바꾼다 */
export const checkOf = (intents: readonly Intent[], marks: readonly Mark[], byAgents: ReadonlySet<string>): Finding[] =>
  [...findings(intents, marks, byAgents), ...mentionFindings(intents), ...cycleFindings(intents)];

/** 관계 줄 순서를 뺀 같은 꼴(사본의 줄 차례와 DB의 정렬이 다르다) */
const linkKey = (x: Intent) => x.links.map((l) => `${l.relation}\u0000${l.to}\u0000${l.rev}`).sort().join("\n");
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

function walk(root: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(root)) {
    if (n === "node_modules" || n === "dist" || n.startsWith(".")) continue;
    const p = join(root, n);
    if (statSync(p).isDirectory()) out.push(...walk(p)); else out.push(p);
  }
  return out;
}

async function main(args: string[]): Promise<number> {
  const opt = (name: string, d: string) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1]! : d; };
  const dir = opt("--dir", ".dna/intents"), roots = opt("--roots", "src").split(","), keyEnv = opt("--key-env", "NEURON_SERVICE_KEY_A");
  const ruleTopics = new Set(opt("--rule-topics", "dna,rules-org").split(","));
  const dry = args.includes("--dry");
  const { intents, problems } = intentsOf(readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => ({ path: join(dir, f), text: readFileSync(join(dir, f), "utf8") })));
  if (problems.length) throw new Error(`사본 모양이 틀렸어요:\n${problems.join("\n")}`);
  const code = roots.flatMap(walk).filter((f) => f.endsWith(".ts")).map((path) => ({ path, text: readFileSync(path, "utf8") }));
  const marks = marksOf({ docs: [], dir, code: { roots, test: "\\.test\\.ts$" } }, code);
  const byAgents = new Set(intents.filter((x) => ruleTopics.has(relative(dir, x.file).replace(/\.md$/, ""))).map((x) => x.id));
  const { items, links } = toNeuron(intents, dir);
  const sourceLinks = [...links.values()].reduce((n, l) => n + l.length, 0);
  if (dry) { console.log(JSON.stringify({ intents: items.length, sourceLinks, marks: marks.length }, null, 2)); return 0; }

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
  for (const it of items) {
    const b = before.get(it.id);
    if (b && b.kind === it.kind && b.line === it.line && canon(b.body) === canon(it.body)) n.same++;
    else { await call(`/v1/items/${encodeURIComponent(it.id)}`, { method: "PUT", body: JSON.stringify({ kind: it.kind, line: it.line, body: it.body, why: "걸음 1b 의도 들이기" }) }); n.written++; }
    const r = await call(`/v1/links/${encodeURIComponent(it.id)}`, { method: "PUT", body: JSON.stringify({ links: links.get(it.id), why: "걸음 1b 의도 들이기" }) });
    n.linksAdded += r.added as number; n.linksRemoved += r.removed as number;
  }
  const kinds = new Set(intents.map((x) => x.kind));
  const after = ((await call("/v1/items")).items as ItemOut[]).filter((i) => kinds.has(i.kind as Intent["kind"]));
  const ids = new Set(items.map((i) => i.id));
  const got = ((await call("/v1/links")).links as LinkOut[]).filter((l) => ids.has(l.from));
  const back = fromNeuron(after.filter((i) => ids.has(i.id)), got, kinds, dir);
  // 같은 의도 자료인가(관계 차례는 빼고), 그리고 같은 판 검사 결과인가
  const local = new Map(intents.map((x) => [x.id, x]));
  const dataDiff = back.filter((x) => { const l = local.get(x.id); return !l || l.rev !== x.rev || l.title !== x.title || l.text !== x.text || linkKey(l) !== linkKey(x) || canon(l.attrs ?? null) !== canon(x.attrs ?? null); }).map((x) => x.id);
  const want = checkOf(intents, marks, byAgents).map((f) => canon(f)).sort(), have = checkOf(back, marks, byAgents).map((f) => canon(f)).sort();
  const onlyNow = want.filter((f) => !have.includes(f)), onlyNew = have.filter((f) => !want.includes(f));
  const extra = after.filter((i) => !ids.has(i.id)).map((i) => i.id);
  const out = {
    intents: intents.length, items: back.length, sourceLinks, neuronLinks: got.length, ...n, marks: marks.length,
    countMatch: back.length === intents.length && got.length === sourceLinks,
    sameData: dataDiff.length === 0, ...(dataDiff.length ? { dataDiff } : {}),
    findings: want.length, sameCheck: onlyNow.length === 0 && onlyNew.length === 0, ...(onlyNow.length || onlyNew.length ? { onlyNow, onlyNew } : {}),
    ...(extra.length ? { notInSource: extra } : {}),
  };
  console.log(JSON.stringify(out, null, 2));
  return out.countMatch && out.sameData && out.sameCheck ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e: Error) => { console.error(`intent-compare: ${e.message}`); process.exit(2); });
}
