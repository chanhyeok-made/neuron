/**
 * 이 에이전트가 켠 묶음을 그 버전의 글로 받아 선언에 얹는다(intent.packs): 무엇을 켰고 어느 버전을 쓰나는 서버의 답 그대로다(GET /v1/agents/<번호>/packs).
 * 켠 묶음이 없으면 받은 선언 그대로라 지시 글은 바이트까지 같다. 한 묶음을 못 읽으면 그 묶음만 못 읽음(missed)으로 얹어 지시 글이 그렇다고 말한다: 조용히 빠지지 않는다.
 * 바깥 답의 모양은 여기서 한 번 확인한다(계약: docs/packs.md)
 * @intent principle:code.server-judges@1 principle:code.checked-at-boundary@1 principle:code.contain-failure@1 principle:data.fail-loudly@1
 */
import type { IntentPack, NeuronConfig } from "../domain/config";
import type { DocSource } from "../ports";

/** 묶음을 받는 명령: 세션의 지시 글을 세우는 것과 묶음을 보여 주는 것. 다른 명령은 묶음을 쓰지 않는다 */
export const PACK_COMMANDS: readonly string[] = ["prepare", "plan", "apply", "pack"];

export type PackDocs = Pick<DocSource, "read">;
type Obj = Record<string, unknown>;
const obj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === "string" && x.length > 0;
const SORTS = ["principle", "guide", "memory"] as const;
type Sort = (typeof SORTS)[number];

async function json(docs: PackDocs, path: string): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  const r = await docs.read(path);
  if (!r.ok) return { ok: false, error: r.error };
  try { return { ok: true, value: JSON.parse(r.body) }; } catch { return { ok: false, error: "답이 JSON이 아니에요" }; }
}

/** 켠 묶음 목록(읽는 법과 쓰는 버전). read가 없으면 그 칸을 모르는 옛 서버라 늘 읽기, 모르는 값이면 이 판보다 새 서버라 그 묶음만 unknown이다. 모양이 다르면 null @intent principle:code.api-compat@1 */
function usedOf(x: unknown): Pick<IntentPack, "id" | "line" | "read" | "version">[] | null {
  if (!obj(x) || !Array.isArray(x.packs)) return null;
  const out = x.packs.map((p: unknown) => {
    if (!obj(p) || !str(p.id) || !str(p.line) || !Number.isInteger(p.used)) return null;
    const read = p.read ?? "always";
    return { id: p.id, line: p.line, read: read === "always" || read === "find" ? (read as IntentPack["read"]) : "unknown" as const, version: p.used as number };
  });
  return out.every((p) => p !== null) ? out : null;
}
/** 버전 하나의 항목(의도의 글은 body.text, 기억의 글은 body.body). 모양이 다르면 null */
function itemsOf(x: unknown): IntentPack["items"] | null {
  if (!obj(x) || !Array.isArray(x.items)) return null;
  const out = x.items.map((i: unknown) => {
    if (!obj(i) || !str(i.id) || !str(i.line) || !SORTS.includes(i.sort as Sort)) return null;
    const body = obj(i.body) ? i.body : {}, text = i.sort === "memory" ? body.body : body.text;
    return { id: i.id, sort: i.sort as Sort, line: i.line, text: typeof text === "string" ? text.trim() : "" };
  });
  return out.every((i) => i !== null) ? out : null;
}

const SHAPE = "답의 모양이 계약과 달라요";

/** docs: 묶음 길을 읽는 포트. null이면 neuron이 없는 조직이라 할 것이 없다. number: 이 세션의 에이전트 번호 */
export async function withPacks(docs: PackDocs | { error: string } | null, config: NeuronConfig, number: string | undefined): Promise<{ config: NeuronConfig; problems: string[] }> {
  if (!docs || !number || !config.intent) return { config, problems: [] };
  if ("error" in docs) return { config, problems: [docs.error] };
  const at = `/v1/agents/${encodeURIComponent(number)}/packs`;
  const r = await json(docs, at);
  if (!r.ok) return { config, problems: [`켠 묶음을 읽지 못해 싣지 않았어요: ${r.error}`] };
  const used = usedOf(r.value);
  if (!used) return { config, problems: [`켠 묶음을 읽지 못해 싣지 않았어요: ${at} ${SHAPE}`] };
  if (!used.length) return { config, problems: [] };
  const packs = await Promise.all(used.map(async (p): Promise<IntentPack> => {
    const v = await json(docs, `/v1/packs/${encodeURIComponent(p.id)}/${p.version}`);
    const items = v.ok ? itemsOf(v.value) : null;
    return items ? { ...p, items } : { ...p, items: [], missed: v.ok ? SHAPE : v.error.split("\n")[0]!.slice(0, 200) };
  }));
  return { config: { ...config, intent: { ...config.intent, packs } }, problems: packs.flatMap((p) => [
    ...(p.missed ? [`${p.line} 버전 ${p.version}을 읽지 못했어요: ${p.missed}`] : []),
    ...(p.read === "unknown" ? [`${p.line}의 읽는 법을 이 판의 neuron이 몰라요: 제목만 실었어요`] : []),
  ]) };
}
