/**
 * 판이 바뀐 의도를 가리키는 의도는 "다시 볼 것"(순수). 관계 칸은 가리키기만 하고(판을 박지 않는다), 판이 오른 일을 이벤트로 남긴다:
 * apply가 사본의 판이 오른 의도를 보면, 그 의도를 가리키는 의도마다 하나씩 쌓는다. 확인하면(`dna recheck`, 가리키는 쪽의 판을 올림) 닫는다.
 * 열린 것은 check가 알리고, 오래 두면 막는다. 저장하는 것은 사실(바뀐 일·확인한 일)뿐이고 "아직 안 봄"은 계산이다(2026-11-03)
 * @intent rule:neuron.versions@1 rule:neuron.checks-guard@1 principle:data.facts-only@3
 */
import type { FindingBody } from "../../contracts/layer";
import { NEURON_CLI } from "../../contracts/cli";
import { PLACE_DIR } from "../../contracts/place";
import { PRODUCT } from "../../contracts/neuron-package";

export const RECHECK_FILE = `${PLACE_DIR}/recheck.json`;
/** 열린 채로 이만큼 지나면 check가 막는다 */
export const RECHECK_GRACE_DAYS = 7;

type IntentLike = { id: string; rev: number; links: readonly { relation: string; to: string }[] };
/** 다시 볼 것 하나: from이 기대는 to가 판 was→rev로 바뀌었다(since 날, YYYY-MM-DD). report는 알린 제보 행 */
export type Recheck = { from: string; to: string; relation: string; was: number; rev: number; since: string; report?: string };
export type Rechecks = Record<string, Recheck>;

export const recheckKey = (from: string, to: string) => `${from} → ${to}`;

export function readRechecks(text: string | null): Rechecks {
  if (text === null) return {};
  try {
    const open = (JSON.parse(text) as { open?: unknown }).open;
    if (!open || typeof open !== "object") return {};
    const out: Rechecks = {};
    for (const [k, v] of Object.entries(open as Record<string, Partial<Recheck>>)) {
      if (typeof v?.from !== "string" || typeof v.to !== "string" || typeof v.was !== "number" || typeof v.rev !== "number" || typeof v.since !== "string") continue;
      out[k] = { from: v.from, to: v.to, relation: typeof v.relation === "string" ? v.relation : "", was: v.was, rev: v.rev, since: v.since, ...(typeof v.report === "string" ? { report: v.report } : {}) };
    }
    return out;
  } catch {
    return {};
  }
}

export const renderRechecks = (r: Rechecks): string =>
  `${JSON.stringify({ note: `${PRODUCT}이 만든 다시 볼 것: 가리키는 의도의 판이 오른 일. 확인하면 \`` + NEURON_CLI + " recheck <from> [<to>]`로 닫거나 가리키는 의도의 판을 올려요. 손으로 고치지 않아요", open: Object.fromEntries(Object.entries(r).sort(([a], [z]) => a.localeCompare(z))) }, null, 2)}\n`;

export type RecheckStep = { next: Rechecks; added: (Recheck & { key: string })[]; closed: (Recheck & { key: string; why: string })[] };

/**
 * apply 앞뒤 사본의 의도로 다음 다시 볼 것을 센다.
 * 더하기: 판이 오른 의도(앞에도 있던 것)를 가리키는 의도마다. 이미 열린 같은 짝이면 새 판으로 고친다(처음 바뀐 날은 그대로).
 * 닫기: 가리키는 의도의 판이 올랐다(다시 보고 고쳤다), 관계가 없어졌다, 어느 쪽이 사라졌다
 */
export function nextRechecks(open: Rechecks, before: readonly IntentLike[], after: readonly IntentLike[], today: string): RecheckStep {
  const was = new Map(before.map((x) => [x.id, x.rev]));
  const now = new Map(after.map((x) => [x.id, x]));
  const next: Rechecks = {};
  const closed: RecheckStep["closed"] = [];
  for (const [key, r] of Object.entries(open)) {
    const from = now.get(r.from), to = now.get(r.to);
    const why = !from || !to ? "의도가 없어졌어요" : !from.links.some((l) => l.to === r.to) ? "관계가 없어졌어요" : (was.get(r.from) ?? from.rev) < from.rev ? `${r.from}의 판을 올렸어요` : null;
    if (why) closed.push({ ...r, key, why }); else next[key] = r;
  }
  const added: RecheckStep["added"] = [];
  for (const to of after) {
    const b = was.get(to.id);
    if (b === undefined || b >= to.rev) continue;
    for (const from of after) {
      if (from.id === to.id) continue;
      const link = from.links.find((l) => l.to === to.id);
      if (!link) continue;
      const key = recheckKey(from.id, to.id);
      if (next[key]) { next[key] = { ...next[key]!, rev: to.rev }; continue; }
      next[key] = { from: from.id, to: to.id, relation: link.relation, was: b, rev: to.rev, since: today };
      added.push({ ...next[key]!, key });
    }
  }
  return { next, added, closed };
}

/** 확인: from(과 to)에 맞는 열린 것을 닫는다 */
export function confirmRechecks(open: Rechecks, from: string, to?: string): { next: Rechecks; closed: (Recheck & { key: string })[] } {
  const next: Rechecks = {};
  const closed: (Recheck & { key: string })[] = [];
  for (const [key, r] of Object.entries(open)) if (r.from === from && (!to || r.to === to)) closed.push({ ...r, key }); else next[key] = r;
  return { next, closed };
}

const days = (a: string, b: string) => Math.floor((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export const recheckSay = (r: Recheck) => `다시 볼 것 ${r.from}: ${r.relation ? `"${r.relation}" ` : ""}${r.to}가 판 ${r.was}→${r.rev}로 바뀌었어요(${r.since}). 확인하면 \`${NEURON_CLI} recheck ${r.from} ${r.to}\``;

/** check: 열린 것은 알리고, grace일을 넘긴 것은 막는다 */
export function recheckFindings(open: Rechecks, today: string, grace = RECHECK_GRACE_DAYS): FindingBody[] {
  return Object.values(open).map((r) => {
    const late = days(r.since, today) > grace;
    return { level: late ? ("error" as const) : ("note" as const), say: late ? `${recheckSay(r)} — ${grace}일 넘게 열려 있어요` : recheckSay(r), rule: "rule:neuron.versions" };
  });
}
