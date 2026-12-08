/**
 * pstack(cursor/plugins의 pstack 폴더)을 고정 커밋에서 받은 그대로 neuron 한 조직에 항목으로 들이고, 들인 수를 원본과 맞춘다.
 * 들이는 길은 종류를 모르는 항목 문(PUT /v1/items, GET /v1/index)이고, 이 스크립트는 pstack의 폴더 모양만 안다.
 *
 *   gh api repos/cursor/plugins/tarball/<커밋> > p.tgz && mkdir x && tar xzf p.tgz -C x
 *   npx tsx server/scripts/pstack-import.ts x/<풀린 폴더>/pstack --commit <커밋> [--dry]
 *     (NEURON_SERVICE_URL, 열쇠는 --key-env <env 이름>, 기본 NEURON_KEY)
 *
 * 원본 파일마다 항목 하나예요. 뺀 것은 목록(pstack:manifest)에 무엇을 왜 뺐는지 남겨요. 실행되는 것(스크립트·에이전트·자동화·스킬)은
 * state "off"로 들여 켜지 않아요(켜기는 승인 정책을 지나야 해요, 설계 판 2 2절).
 * @intent principle:data.no-loss@2 principle:data.fail-loudly@1
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const REPO = "cursor/plugins", ROOT = "pstack", LICENSE = "MIT";
type File = { path: string; text: string | null };
export type Planned = { id: string; kind: string; line: string; body: Record<string, unknown> };
export type Plan = { items: Planned[]; excluded: { path: string; why: string }[]; total: number };

/** 뺄 것과 까닭(정해진 규칙, 짐작 없음) */
const EXCLUDE: readonly { test: (p: string, f: File) => boolean; why: string }[] = [
  { test: (p) => p.startsWith("skills/statechart/scripts/test/"), why: "statechart 스크립트의 시험 입력 자료(지식이 아니고 스크립트를 돌릴 때만 씀, 원본 커밋에서 받을 수 있음)" },
  { test: (_p, f) => f.text === null, why: "그림(바이너리): 글 항목이 아니라서, 원본 커밋 경로로 가리킴" },
];
/** 실행되는 것: 들일 때 꺼 둔다 */
const RUNS = (p: string) => p.startsWith("agents/") || p.startsWith("automations/") || /(^|\/)scripts\//.test(p) || /(^|\/)plugin\.json$/.test(p);

/** id 마디: 소문자·숫자·.-만(neuron 항목 id 모양), 앞의 점은 뗀다 */
const seg = (s: string) => s.toLowerCase().replace(/^\.+/, "").replace(/[^a-z0-9.-]+/g, "-").replace(/^-+|-+$/g, "") || "x";
/** 머리말(---) 안의 description 한 줄, 없으면 첫 제목·첫 줄 */
export function lineOf(text: string): string {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1];
  const d = fm && /^description:\s*(?:"([^"]*)"|'([^']*)'|(.*))$/m.exec(fm);
  const desc = d ? (d[1] ?? d[2] ?? d[3] ?? "").trim() : "";
  if (desc && desc !== ">" && desc !== "|") return desc.slice(0, 300);
  const folded = fm && /^description:\s*[>|]-?\s*\n((?:\s+.*\n?)+)/m.exec(fm)?.[1];
  if (folded) return folded.split("\n").map((l) => l.trim()).filter(Boolean).join(" ").slice(0, 300);
  const body = fm ? text.slice(text.indexOf("\n---", 3) + 4) : text;
  const first = body.split("\n").map((l) => l.trim()).find((l) => l);
  return (first ?? "").replace(/^#+\s*/, "").slice(0, 300);
}

/** 경로 → 종류와 id. 머리 항목(원칙·플레이북·스킬·에이전트·안내)은 이름으로, 나머지는 경로로 */
export function placeOf(p: string): { kind: string; id: string; partOf?: string } {
  let m: RegExpExecArray | null;
  if ((m = /^skills\/principle-([^/]+)\/SKILL\.md$/.exec(p))) return { kind: "principle", id: `pstack:principle:${seg(m[1]!)}` };
  if ((m = /^skills\/poteto-mode\/playbooks\/([^/]+)\.md$/.exec(p))) return { kind: "playbook", id: `pstack:playbook:${seg(m[1]!)}`, partOf: "pstack:skill:poteto-mode" };
  if ((m = /^skills\/([^/]+)\/SKILL\.md$/.exec(p))) return { kind: "skill", id: `pstack:skill:${seg(m[1]!)}` };
  if ((m = /^agents\/([^/]+)\.md$/.exec(p))) return { kind: "agent", id: `pstack:agent:${seg(m[1]!)}` };
  if ((m = /^automations\/([^/]+)\/README\.md$/.exec(p))) return { kind: "automation", id: `pstack:automation:${seg(m[1]!)}` };
  if ((m = /^docs\/(guide|harness)\/([^/]+)\.md$/.exec(p))) return { kind: "guide", id: `pstack:guide:${seg(m[1]!)}:${seg(m[2]!)}` };
  const owner = (m = /^skills\/(principle-)?([^/]+)\//.exec(p)) ? (m[1] ? `pstack:principle:${seg(m[2]!)}` : `pstack:skill:${seg(m[2]!)}`)
    : (m = /^automations\/([^/]+)\//.exec(p)) ? `pstack:automation:${seg(m[1]!)}` : "pstack:readme";
  if (p === "README.md") return { kind: "guide", id: "pstack:readme" };
  return { kind: "file", id: `pstack:file:${p.split("/").map(seg).join(":")}`, partOf: owner };
}

/** 원본 파일들 → 들일 항목·뺀 것. 같은 id가 둘이면 짐작하지 않고 실패한다 */
export function plan(files: readonly File[], commit: string, copyright: string): Plan {
  const items: Planned[] = [], excluded: Plan["excluded"] = [];
  for (const f of files) {
    const ex = EXCLUDE.find((e) => e.test(f.path, f));
    if (ex) { excluded.push({ path: f.path, why: ex.why }); continue; }
    const { kind, id, partOf } = placeOf(f.path);
    const off = RUNS(f.path) || kind === "skill" || kind === "agent" || kind === "automation";
    items.push({
      id, kind, line: lineOf(f.text!) || f.path,
      body: { text: f.text, path: `${ROOT}/${f.path}`, ...(partOf ? { partOf } : {}), ...(off ? { state: "off" } : {}), source: { repo: REPO, commit, path: `${ROOT}/${f.path}`, license: LICENSE, copyright } },
    });
  }
  const seen = new Map<string, string>();
  for (const it of items) { const p = it.body.path as string; if (seen.has(it.id)) throw new Error(`같은 id ${it.id}: ${seen.get(it.id)} · ${p}`); seen.set(it.id, p); }
  return { items, excluded, total: files.length };
}

/** 종류마다 몇 개(맞추기의 기준) */
export const countByKind = (items: readonly { kind: string }[]) => items.reduce<Record<string, number>>((a, i) => ({ ...a, [i.kind]: (a[i.kind] ?? 0) + 1 }), {});

function walk(dir: string, root = dir): File[] {
  return readdirSync(dir).sort().flatMap((n) => {
    const full = join(dir, n);
    if (statSync(full).isDirectory()) return walk(full, root);
    const buf = readFileSync(full);
    return [{ path: relative(root, full).split("\\").join("/"), text: buf.includes(0) ? null : buf.toString("utf8") }];
  });
}

async function main(args: string[]): Promise<number> {
  const dir = args.find((a, i) => !a.startsWith("--") && !["--commit", "--key-env"].includes(args[i - 1] ?? ""));
  const opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const commit = opt("--commit"), dry = args.includes("--dry");
  if (!dir || !commit) throw new Error("pstack-import <pstack 폴더> --commit <커밋> [--dry] [--key-env <env>]");
  const files = walk(dir);
  const copyright = /^Copyright .*$/m.exec(files.find((f) => f.path === "LICENSE")?.text ?? "")?.[0];
  if (!copyright) throw new Error("LICENSE에서 저작권 표시를 못 찾았어요");
  const p = plan(files, commit, copyright);
  const want = countByKind(p.items);
  const manifest: Planned = {
    id: "pstack:manifest", kind: "manifest", line: `pstack ${commit.slice(0, 8)}: 원본 ${p.total}개 = 들임 ${p.items.length} + 뺌 ${p.excluded.length}`,
    body: { counts: want, total: p.total, included: p.items.length, excluded: p.excluded, source: { repo: REPO, commit, path: ROOT, license: LICENSE, copyright } },
  };
  console.log(JSON.stringify({ total: p.total, included: p.items.length, excluded: p.excluded.length, counts: want }));
  if (dry) return 0;
  const url = process.env.NEURON_SERVICE_URL, key = process.env[opt("--key-env") ?? "NEURON_KEY"];
  if (!url || !key) throw new Error("NEURON_SERVICE_URL과 열쇠 env가 있어야 해요");
  const auth = { authorization: `Bearer ${key}`, "content-type": "application/json" };
  for (const it of [...p.items, manifest]) {
    const { id, ...rest } = it;
    const r = await fetch(`${url}/v1/items/${encodeURIComponent(id)}`, { method: "PUT", headers: auth, body: JSON.stringify({ ...rest, why: `pstack ${commit} 들이기` }) });
    if (r.status !== 200) throw new Error(`${id}: ${r.status} ${await r.text()}`);
  }
  const lines = ((await (await fetch(`${url}/v1/index`, { headers: auth })).json()) as { lines: { id: string; kind: string }[] }).lines.filter((l) => l.id.startsWith("pstack:") && l.kind !== "manifest");
  const got = countByKind(lines), ids = new Set(lines.map((l) => l.id));
  const missing = p.items.filter((i) => !ids.has(i.id)).map((i) => i.id);
  const ok = missing.length === 0 && JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(want).sort());
  console.log(JSON.stringify({ ok, got, missing }));
  return ok ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error((e as Error).message); process.exit(2); });
