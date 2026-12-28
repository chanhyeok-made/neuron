/**
 * 끊긴 부분 되잇기(유스케이스, project relink): 위 문서(parent)를 잃어 프로젝트 DB(.dna)의 행으로 보이지 않는 옛 부분의 머리를 다시 그 아래에 건다.
 * 0.641.0부터 들이기가 위를 지운 머리는 지금 막혀 있지만(render-sync keptParent), 이미 지워진 머리는 되읽을 선언의 원천이 없어 스스로 돌아오지 않는다:
 * 소비 저장소 둘이 부분 0개로 읽혀 규칙 없이 돌았다(2026-12-27, 대화 74130db9e12bca7221cd). 그 자리에서 project fill을 돌리면 빈 부분이 새로 생겨 옛 문서가 가려진다.
 * 후보는 알리기만 하고(같은 제목의 옛 사본일 수 있다) 잇는 문서는 부르는 쪽이 id로 고른다. 쓰기는 그 자리 주인의 권한으로만 된다(rule:neuron.key-no-fallback)
 * @intent principle:data.no-loss@2 principle:data.fail-loudly@1
 */
import { NEURON_CLI } from "../../contracts/cli";
import { DOC_KIND, MEMORY_BOOK_KIND, type DocHeadBody, type ItemOut } from "../domain/neuron-rows";
import type { PartId } from "../domain/source-schema";
import type { NeuronStore } from "../ports";

export type PartLabels = Readonly<Record<PartId, string>>;
export type PartAt = { part: PartId; ref: string };
type Heads = Pick<NeuronStore, "items" | "putItem">;

const HEADS = [DOC_KIND, MEMORY_BOOK_KIND];
const bodyOf = (i: ItemOut) => i.body as DocHeadBody;
const isPart = (labels: PartLabels, p: string): p is PartId => Object.hasOwn(labels, p);

/** 이 프로젝트의 끊긴 부분 후보(순수): 위 문서가 없고, 제목이 부분을 만들 때 쓰는 모양("규칙 · <이름>") 그대로이고, 그 부분이 .dna 아래에 없는 머리 */
export function lostParts(heads: readonly ItemOut[], home: string, name: string, labels: PartLabels): PartAt[] {
  const kept = new Set(heads.filter((h) => bodyOf(h).parent === home).map((h) => bodyOf(h).row?.["종류"]));
  return (Object.keys(labels) as PartId[]).flatMap((part) => (kept.has(labels[part]) ? [] : heads.filter((h) => !bodyOf(h).parent && h.line === `${labels[part]} · ${name}`).map((h) => ({ part, ref: h.id }))));
}

/** 후보 알림: 그대로 부를 명령까지. 한 부분에 후보가 여럿이면 하나를 고르라고 한다 */
export function lostSay(lost: readonly PartAt[]): string {
  const twice = [...new Set(lost.filter((x) => lost.some((y) => y.part === x.part && y.ref !== x.ref)).map((x) => x.part))];
  return `위 문서를 잃은 옛 부분이 있어요: \`${NEURON_CLI} project relink ${lost.map((x) => `${x.part}=${x.ref}`).join(" ")}\`로 다시 이어요(먼저 \`${NEURON_CLI} source rows <id>\`로 내용을 봐요)${twice.length ? `. ${twice.join(", ")}는 후보가 여럿이라 하나만 남겨요` : ""}`;
}

export async function findLost(store: Heads, home: string, name: string, labels: PartLabels): Promise<PartAt[]> {
  return lostParts(await store.items(HEADS), home, name, labels);
}

/** "<부분>=<문서 id>" 줄 읽기(순수). 모르는 부분·같은 부분이나 문서 두 번은 까닭 */
export function relinkAsks(words: readonly string[], labels: PartLabels): PartAt[] | { error: string } {
  const out: PartAt[] = [];
  for (const w of words) {
    const at = w.indexOf("="), part = w.slice(0, at), ref = w.slice(at + 1).trim();
    if (at < 1 || !ref) return { error: `<부분>=<문서 id> 모양이 아니에요: ${w}` };
    if (!isPart(labels, part)) return { error: `모르는 부분이에요: ${part}(${Object.keys(labels).join("|")})` };
    if (out.some((x) => x.part === part || x.ref === ref)) return { error: `부분이나 문서를 두 번 적었어요: ${w}` };
    out.push({ part, ref });
  }
  return out;
}

/** 이을 머리들(순수): 하나라도 맞지 않으면 아무것도 쓰지 않게 까닭을 모두 준다. 이미 이어진 것은 뺀다. 위 문서와 빠진 행 값·차례만 더하고 나머지 몸은 그대로 둔다 */
export function relinkPlan(heads: readonly ItemOut[], home: string, asks: readonly PartAt[], labels: PartLabels): ItemOut[] | { errors: string[] } {
  if (bodyOf(heads.find((h) => h.id === home) ?? ({ body: {} } as ItemOut)).rowKind !== "doc") return { errors: [`${home}는 프로젝트 DB(.dna) 머리가 아니에요`] };
  const kids = heads.filter((h) => bodyOf(h).parent === home);
  const errors: string[] = [], out: ItemOut[] = [];
  let order = Math.max(-1, ...kids.map((k) => bodyOf(k).order ?? -1));
  for (const { part, ref } of asks) {
    const label = labels[part], h = heads.find((x) => x.id === ref);
    if (!h) { errors.push(`${ref} 문서 머리가 없어요`); continue; }
    const b = bodyOf(h), row = b.row ?? { 이름: part, 종류: label };
    if (row["종류"] !== label) { errors.push(`${ref}는 ${String(row["종류"])} 부분이라 ${label}로 잇지 않아요`); continue; }
    if (b.parent === home) continue;
    if (b.parent) { errors.push(`${ref}는 다른 문서(${b.parent}) 아래에 있어요`); continue; }
    const taken = kids.find((k) => bodyOf(k).row?.["종류"] === label || bodyOf(k).row?.["이름"] === row["이름"]);
    if (taken) { errors.push(`${label} 부분이 이미 있어요(${taken.id})`); continue; }
    out.push({ ...h, body: { ...b, parent: home, row, order: b.order ?? ++order } });
  }
  return errors.length ? { errors } : out;
}

export async function relinkParts(store: Heads, home: string, asks: readonly PartAt[], labels: PartLabels): Promise<{ ok: true; linked: string[] } | { ok: false; errors: string[] }> {
  const plan = relinkPlan(await store.items(HEADS), home, asks, labels);
  if (!Array.isArray(plan)) return { ok: false, errors: plan.errors };
  // 앞에서 이은 것은 남는다: 다시 부르면 남은 것만 잇는다
  for (const it of plan) await store.putItem(it, "project relink: 잃은 위 문서(.dna) 되찾기");
  return { ok: true, linked: plan.map((i) => `${i.line}(${i.id})`) };
}
