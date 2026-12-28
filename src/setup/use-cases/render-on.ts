/**
 * 서버 그리기(걸음 2 ②, 계약 contracts/render): 자리는 선언과 자리 사실(문서·꾸러미 파일·도구 뺀 것)을 보내고, 서버는 문서를 자기 항목에서
 * 자리의 neuron 원천 어댑터와 같은 순수 함수(docOfNeuron)로 채우고 꾸러미 파일·도구는 자기 꾸러미에서 채워, 자리와 같은 그리기 함수(drawn)로 그린다.
 * 그래서 서버가 그린 것은 자리가 neuron 길로 그린 것과 같아야 하고, `render diff --server`는 지금 길과 서버 그림을 render diff와 같은 셈(compareDrawn)으로 센다.
 * 꾸러미 판이나 조직 값 지문이 다르면 그리지 않는다(skipped): 다름이 코드 탓인지 입력 탓인지 가르지 못한다. 조직 값은 지금 프로세스 전역이라 서버는 자기 조직 값으로만 그린다
 * (ORG를 그리기의 입력으로 바꾸는 일은 걸음 4 앞, 설계 문서 cd040d2b "② 설계 고침")
 * @intent principle:code.one-implementation@1 principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:data.facts-only@3
 */
import { type RenderDrawn, type RenderRequest, type RenderResponse, renderResponseIn, SERVER_FILLED } from "../../contracts/render";
import type { ToolSpec } from "../../contracts/tool";
import type { NeuronConfig } from "../domain/config";
import { type Facts, type SourceDoc, unreadable } from "../domain/facts";
import { docOfNeuron, type ItemOut, type LinkOut } from "../domain/neuron-rows";
import { MODULES } from "../modules";
import type { Ports } from "../ports";
import { bundledFacts, gatherFacts, wantsOf } from "./facts";
import { compareDrawn, type Draw, drawn, type Drawn, type RenderDiff } from "./render-diff";

/** sha256 16진수(바깥 함수라 부르는 쪽이 어댑터에서 넣는다: 순수 층은 node:crypto를 모른다) */
export type Hash = (text: string) => string;

/** 조직 값 지문: 자리와 서버가 같은 조직 값으로 그리는지 본다 */
export const orgPrint = (org: unknown, hash: Hash): string => hash(JSON.stringify(org));

/** 꾸러미 판(꾸러미 package.json의 version). 못 읽으면 멈춘다(판 없이 견주면 skipped를 가르지 못한다) */
export function packageVersion(b: Ports["bundled"]): string {
  const t = b?.read("package.json");
  const v = t ? (JSON.parse(t) as { version?: unknown }).version : undefined;
  if (typeof v !== "string" || !v) throw new Error("꾸러미 package.json의 version을 읽지 못했어요");
  return v;
}

/** 자리 사실: 모은 사실에서 서버가 채우는 칸을 뺀 것 */
export function seatFactsOf(f: Facts): Record<string, unknown> {
  const out: Record<string, unknown> = { ...f };
  for (const k of SERVER_FILLED) delete out[k];
  return out;
}

/** 서버의 자리: 부른 쪽이 볼 수 있는 항목·관계 줄, 자기 꾸러미(파일·판·조직 값 지문·도구), 판 id를 낼 해시, 그리는 것(기본은 모듈 17개와 조립의 하네스 어댑터) */
export type RenderPlace = { items: readonly ItemOut[]; links: readonly LinkOut[]; bundled: Ports["bundled"]; version: string; org: string; tools: readonly ToolSpec[]; hash: Hash; draw?: Draw };

/** 그린 것을 계약 모양으로: 판 id는 꾸러미 판과 그린 것의 sha256(같은 입력이면 같은 id) */
function drawnOut(version: string, g: Drawn, hash: Hash): RenderDrawn {
  const files = Object.fromEntries([...g.files].sort(([a], [b]) => a.localeCompare(b)));
  const judges = Object.fromEntries(g.judges);
  return { ok: true, id: hash(JSON.stringify({ version, files, judges })), version, files, judges };
}

/** 서버 그리기(순수, 항목은 부르는 쪽이 읽어 준다) */
export function renderOn(req: RenderRequest, at: RenderPlace): RenderResponse {
  if (req.version !== at.version) return { ok: false, skipped: "version", mine: at.version, yours: req.version };
  if (req.org !== at.org) return { ok: false, skipped: "org", mine: at.org, yours: req.org };
  const c = req.config as unknown as NeuronConfig, d = at.draw ?? { modules: MODULES };
  const wants = wantsOf(c, d.modules);
  const docs: Record<string, SourceDoc> = {}, docErrors: Record<string, string> = {};
  for (const id of new Set(wants.flatMap((w) => (w.docs ?? []).flatMap((x) => x.ids)))) {
    const doc = docOfNeuron(id, at.items, at.links);
    if (doc) docs[id] = doc; else docErrors[id] = `neuron에 ${id} 문서가 없어요(들이지 않은 문서)`;
  }
  const facts = { ...(req.facts as unknown as Omit<Facts, "docs" | "docErrors" | "tools">), docs, docErrors, tools: at.tools, ...bundledFacts(wants, at.bundled) } as Facts;
  const unread = unreadable(facts);
  return unread.length ? { ok: false, unread } : drawnOut(at.version, drawn(c, facts, d), at.hash);
}

/** 서버가 그린 것을 견줄 꼴로 */
const drawnOf = (r: RenderDrawn): Drawn => ({ files: new Map(Object.entries(r.files)), judges: new Map(Object.entries(r.judges)) as Drawn["judges"] });

/** `render diff --server`의 결과: render diff와 같은 셈, 또는 서버가 그리지 않은 까닭 */
export type ServerDiff = (RenderDiff & { id?: string }) | { ok: false; skipped: "version" | "org"; mine: string; yours: string };

/**
 * 자리 쪽(render diff --server): 지금 길(이 자리 원천)로 모은 사실로 그리고, 같은 사실에서 문서·꾸러미 파일·도구를 뺀 자리 사실을 서버에 보내 그린 것과 견준다.
 * org는 자리의 조직 값 지문(orgPrint). post는 요청 본문을 보내고 응답 JSON을 돌려준다(HTTP는 부르는 쪽 어댑터). 응답 모양이 틀리면 멈춘다
 */
export async function renderDiffServer(c: NeuronConfig, p: Ports, org: string, post: (req: RenderRequest) => Promise<unknown>, tools: readonly ToolSpec[] = [], d: Draw = { modules: MODULES }): Promise<ServerDiff> {
  const f = await gatherFacts(c, p, d.modules, tools);
  const unreadNow = unreadable(f);
  if (unreadNow.length) return { ok: false, unreadNow, unreadNeuron: [] };
  const got = renderResponseIn(await post({ version: packageVersion(p.bundled), org, config: c as unknown as Record<string, unknown>, facts: seatFactsOf(f) }));
  if (typeof got === "string") throw new Error(`서버 그리기 응답: ${got}`);
  if (!got.ok) return "skipped" in got ? got : { ok: false, unreadNow: [], unreadNeuron: [...got.unread] };
  return { ...compareDrawn(drawn(c, f, d), drawnOf(got)), id: got.id };
}
