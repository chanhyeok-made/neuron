/**
 * 이 에이전트가 켠 묶음(조직 안 묶음, docs/packs.md)을 지시 글 절 하나로 그린다(순수). 묶음마다 쓰는 버전의 글이다.
 * 「필요할 때 찾기」(read find)로 고른 묶음과 읽는 법을 모르는 묶음(unknown)은 제목과 id만, 「늘 읽기」는 작은 묶음부터 PACKS_FULL_MAX자까지 전문을 싣고, 넘친 묶음은 통째로 제목과 id만 싣는다(전문은 pack show로): 한 묶음의 글이 중간에 잘려 일부만 규칙이 되지 않게.
 * 다른 절이 이미 전문으로 실은 의도(already)와 앞 묶음이 실은 의도는 다시 싣지 않고 그 수만 적는다.
 * 고르는 것(어느 묶음을, 어느 버전으로)은 서버의 판정이고 여기서는 받은 대로 그리기만 한다
 * @intent principle:meta.lean-context@2 principle:code.server-judges@1 principle:data.fail-loudly@1
 */
import { NEURON_CLI } from "../../contracts/cli";
import type { IntentPack } from "./config";
import type { PackLoad } from "./context-bundle";

/** 한 세션에 전문으로 싣는 묶음 글의 상한(모든 묶음을 더해, 글자 수) */
export const PACKS_FULL_MAX = 8_000;
/** 전문으로 싣지 못한 묶음의 제목 목록 상한(모든 묶음을 더해, 글자 수) */
export const PACKS_LIST_MAX = 3_000;

/** 묶음을 읽는 명령(뒤에 묶음 id를 붙인다) */
const SHOW = `${NEURON_CLI} pack show`;

/** 제목만 실은 까닭 */
const WHY_LINES: Record<IntentPack["read"], string> = { always: "글이 길어", find: "필요할 때 찾아 읽는 묶음이라", unknown: "고른 읽는 법을 이 판의 neuron이 몰라" };

type Item = IntentPack["items"][number];
/** 항목의 보이는 id: 의도는 온 id, 기억은 행 id 앞 8자 */
export const packItemTag = (i: Item): string => (i.sort === "memory" ? i.id.slice(0, 8) : i.id);
/** 항목 하나의 전문 */
export const packItemText = (i: Item): string => (i.text ? `#### ${i.line}\n\`${packItemTag(i)}\`\n\n${i.text}` : `- ${i.line} \`${packItemTag(i)}\``);
const lineOf = (i: Item) => `- ${i.line} \`${packItemTag(i)}\``;
const sizeOf = (xs: readonly Item[]) => xs.reduce((n, i) => n + packItemText(i).length + 2, 0);

export function packSection(x: { packs: readonly IntentPack[]; already: ReadonlySet<string> }): { body: string; loads: PackLoad[] } {
  const own = new Map(x.packs.map((p) => [p.id, p.items.filter((i) => !x.already.has(i.id))]));
  // 작은 묶음부터 상한까지 전문(크기가 같으면 받은 차례)
  const full = new Set<string>();
  let used = 0;
  for (const p of x.packs.filter((q) => !q.missed && q.read === "always").sort((a, b) => sizeOf(own.get(a.id)!) - sizeOf(own.get(b.id)!))) {
    used += sizeOf(own.get(p.id)!);
    if (used > PACKS_FULL_MAX) break;
    full.add(p.id);
  }
  const seen = new Set<string>(), loads: PackLoad[] = [], parts: string[] = [];
  let room = PACKS_LIST_MAX;
  // 전문인 묶음을 먼저 정해, 목록만 싣는 묶음과 겹친 의도는 전문 쪽에 남긴다
  for (const p of [...x.packs.filter((q) => full.has(q.id)), ...x.packs.filter((q) => !full.has(q.id))]) {
    const head = `### ${p.line} (버전 ${p.version})`, show = `${SHOW} ${p.id}`;
    if (p.missed) {
      parts.push(`${head}\n\n이번에 글을 읽지 못해 싣지 않았어요(${p.missed}). \`${show}\`로 읽고 시작해요.`);
      loads.push({ id: p.id, line: p.line, version: p.version, how: "missed", items: 0, same: 0 });
      continue;
    }
    const items = own.get(p.id)!.filter((i) => !seen.has(i.id));
    for (const i of items) seen.add(i.id);
    const same = p.items.length - items.length;
    const out: string[] = [];
    if (full.has(p.id)) out.push(...items.map(packItemText));
    else {
      const lines: string[] = [];
      for (const l of items.map(lineOf)) { if (l.length + 1 > room) break; room -= l.length + 1; lines.push(l); }
      out.push(`${WHY_LINES[p.read]} 제목만 실었어요. 닿는 일을 하기 전에 \`${show} <항목 id>\`로 전문을 읽어요.`);
      if (lines.length) out.push(lines.join("\n"));
      if (lines.length < items.length) out.push(`${items.length - lines.length}개 더 있어요: \`${show}\``);
    }
    if (same) out.push(`이 글의 다른 자리에 이미 실린 ${same}개는 다시 싣지 않았어요.`);
    parts.push([head, ...out].join("\n\n"));
    loads.push({ id: p.id, line: p.line, version: p.version, how: full.has(p.id) ? "full" : p.read === "find" ? "find" : "index", items: items.length, same });
  }
  const intro = `이 에이전트가 켠 묶음이에요: ${x.packs.map((p) => `${p.line}(버전 ${p.version}, \`${p.id}\`)`).join(", ")}. 여기 실린 원칙·지침은 다른 절의 규칙처럼 지켜요. 무엇을 켜고 어떻게 읽고 어느 버전을 쓸지는 이 에이전트의 주인이 골라요. 글이 끊겨 보이면 \`${SHOW} <묶음 id>\`로 읽어요.`;
  return { body: [intro, ...parts].join("\n\n"), loads };
}

/** 묶음 하나나 그 항목 하나의 전문(pack show): 묶음은 id나 이름, 항목은 id나 그 앞자리. 못 찾거나 여럿이면 까닭 */
export function packView(packs: readonly IntentPack[], asked: string, item?: string): { ok: true; text: string } | { ok: false; error: string } {
  const p = packs.find((q) => q.id === asked) ?? packs.find((q) => q.line === asked);
  if (!p) return { ok: false, error: `이 에이전트가 켠 묶음에 "${asked}"가 없어요${packs.length ? `(켠 묶음: ${packs.map((q) => `${q.line} ${q.id}`).join(", ")})` : "(켠 묶음이 없어요)"}` };
  if (p.missed) return { ok: false, error: `묶음 ${p.line}의 버전 ${p.version}을 읽지 못했어요: ${p.missed}` };
  const hits = item ? p.items.filter((i) => i.id === item) : p.items;
  const found = item && !hits.length ? p.items.filter((i) => i.id.startsWith(item)) : hits;
  if (item && found.length !== 1) return { ok: false, error: found.length ? `"${item}"로 시작하는 항목이 ${found.length}개예요: ${found.map((i) => i.id).join(", ")}` : `묶음 ${p.line}에 "${item}" 항목이 없어요` };
  return { ok: true, text: [`# ${p.line} (버전 ${p.version})`, ...found.map(packItemText)].join("\n\n") };
}
