/** 의도 검사와 영향 범위: 사본·코드를 포트로 읽고 계산은 intent/ 순수 함수가 한다 */
import { FOREIGN_INTENT_SCHEMA, shapeProblems } from "../domain/source-schema";
import type { IntentConfig } from "../../intent/config";
import { intentsOf, isCode, marksOf } from "../../intent/read";
import { cycleFindings, type Finding, findings, impact, mentionFindings, renderImpact } from "../../intent/trace";
import { type LintFinding, lintIntentDoc } from "../../intent/lint";
import { intentShowOf, readSnapshot } from "../../intent/format";
import { SHOW_COMMAND } from "../domain/agent-cli";
import type { DnaConfig } from "../domain/config";
import { pathsOf } from "../domain/context-load";
import { dnaCopies } from "../domain/copy";
import { declaredLayer, layerFindings } from "../../intent/layers";
import { docsOf, layerOfTopic, ORG_RULE_DOCS, sourceText } from "../modules/intent";
import type { Files, Ports } from "../ports";

/** 받는 선반(조립이 얹은 것, domain/config IntentShelf): 선반의 부분은 이 저장소 몫이 아니다 */
type WithShelves = IntentConfig & { shelves?: readonly { docs: readonly { topic: string }[] }[] };

function read(c: WithShelves, files: Files) {
  const snapshots = files.list(c.dir).filter((f) => f.endsWith(".md")).map((path) => ({ path, text: files.read(path) ?? "" }));
  const listed = c.code.roots.flatMap((r) => files.list(r));
  // dna가 만든 사본의 표시는 dna 코드의 것이라 이 저장소의 구현으로 세지 않는다(domain/copy dnaCopies)
  const copies = dnaCopies(listed, (path) => files.read(path));
  const code = listed.filter((f) => isCode(c, f) && !copies.has(f)).map((path) => ({ path, text: files.read(path) ?? "" }));
  const { intents, problems } = intentsOf(snapshots);
  // 에이전트가 지키는 규칙: 층이 저장소 규칙인 문서(docs의 layer, 옛 agentRules도 읽는다).
  // 받는 선반의 부분도 넣는다: 선반 규칙은 받는 저장소가 구현할 것이 아니라 지시 글로 지키는 것이라 코드 표시를 요구하지 않는다(받는 자리가 알림, 대화 ac7cf63f7ce93a3a9aab 차례 9)
  const ruleFiles = new Set([...ORG_RULE_DOCS, ...c.docs.filter((d) => declaredLayer(c, d.topic) === "rule"), ...(c.shelves ?? []).flatMap((s) => s.docs)].map((d) => `${c.dir}/${d.topic}.md`));
  const byAgents = new Set(intentsOf(snapshots.filter((s) => ruleFiles.has(s.path))).intents.map((x) => x.id));
  return { intents, problems, marks: marksOf(c, code), byAgents };
}

/** unread: 이번에 읽지 못한 선언의 원천 문서(있으면 의도 목록이 다 있지 않다). behind: 쓰기 정본이 아닌 원천을 읽은 까닭(있으면 의도 목록이 늦을 수 있다) */
export type IntentReport = { count: number; problems: string[]; findings: Finding[]; ok: boolean; unread: string[]; behind?: string };

/**
 * 의도 검사: 표시·판(trace.ts)과 층(layers.ts). unread는 원천을 읽은 쪽(사실)이 넘긴 읽지 못한 문서 id: 있으면 "없는 의도" 판정을 하지 않는다
 * @intent rule:dna.seven-layers@2 principle:data.fail-loudly@1
 */
export function checkIntents(c: NonNullable<DnaConfig["intent"]>, files: Files, unread: readonly string[] = [], behind?: string): IntentReport {
  const { intents, problems, marks, byAgents } = read(c, files);
  const missed = docsOf(c).map((d) => d.doc).filter((doc) => unread.includes(doc));
  const topicOf = (file: string) => (file.startsWith(`${c.dir}/`) && file.endsWith(".md") ? file.slice(c.dir.length + 1, -3) : null);
  const layerOf = (file: string) => { const t = topicOf(file); return t ? layerOfTopic(c, t) : undefined; };
  // 쓰기 정본이 아닌 원천을 읽었으면(behind) 넘김 뒤 새로 쓴 행·올린 판이 없을 수 있다: 읽지 못한 문서와 같이 "없는 의도"를 가르지 않고, 원천보다 앞선 표시도 가르지 않는다
  // (2026-12-20 한 소비 저장소의 CI가 쓰기 정본에만 있는 규칙을 없는 의도로 막음)
  const fs = [...findings(intents, marks, byAgents, !missed.length && !behind), ...mentionFindings(intents), ...layerFindings(intents, layerOf), ...cycleFindings(intents)]
    .filter((f) => !(behind && f.code === "ahead"));
  return { count: intents.length, problems, findings: fs, ok: !problems.length && !fs.some((f) => f.level === "error"), unread: missed, ...(behind ? { behind } : {}) };
}

/** 의도 검사가 막을 때 지키는 의도(재기가 규칙에 붙인다): 판·id가 어긋난 것은 판 올리기, 구현·시험이 없는 것은 선언한 것의 구현 */
export const INTENT_PROBLEM_RULE = "rule:dna.versions";
export const intentRuleOf = (code: Finding["code"]) => (code === "no-impl" || code === "no-test" ? "principle:code.declared-implemented" : code === "layer-down" || code === "layer-down-mention" || code === "cycle" ? "rule:dna.seven-layers" : INTENT_PROBLEM_RULE);

/** 그래프 스냅샷의 의도 한 칸: 어느 원천 문서의 몇 판인지, 언제 실리는지, 무엇에 기대는지, 코드 몇 곳이 구현·시험하는지 */
/** text: 의도 글, source: 그 의도를 읽은 사본 파일·줄(세울 때 원천에서 만든 자리), links: 관계 이름(relation)까지: 그래프를 짓는 도구가 사본을 읽지 않고 간선 종류를 정한다(2026-11-09 온톨로지 요청 c0e3dda0) */
export type GraphIntent = { id: string; kind: string; rev: number; topic: string | null; title: string; text: string; source: { file: string; line: number } | null; load?: string; paths?: string[]; refs?: string[]; guard?: string; state?: string; links: { relation: string; to: string; rev: number | null }[]; impl: number; test: number; marks: GraphMark[] };
/** 코드의 표시 한 곳(저장소 루트 기준 파일·줄): 그래프를 짓는 도구가 표시를 그 줄의 이름에 붙일 수 있게 자리까지 싣는다 */
export type GraphMark = { file: string; line: number; rev: number | null; test: boolean };

/**
 * 의도 그래프(dna graph): 사본과 코드 표시에서 읽은 의도·관계·구현 수. 판정은 check의 판정을 그대로 함께 싣는다(판정 한 곳)
 * @intent rule:dna.source-copy@1
 */
export function intentGraph(c: IntentConfig, files: Files): GraphIntent[] {
  const snapshots = files.list(c.dir).filter((f) => f.endsWith(".md"));
  const topicOf = new Map<string, string>();
  for (const path of snapshots) for (const x of intentsOf([{ path, text: files.read(path) ?? "" }]).intents) topicOf.set(x.id, path.slice(c.dir.length + 1, -3));
  const { intents, marks } = read(c, files);
  return intents.map((x) => {
    const mine = marks.filter((m) => m.intent === x.id);
    const a = x.attrs ?? {};
    return {
      id: x.id, kind: x.kind, rev: x.rev, topic: topicOf.get(x.id) ?? null, title: x.title, text: x.text.trim(), source: topicOf.has(x.id) ? { file: `${c.dir}/${topicOf.get(x.id)}.md`, line: x.line } : null,
      ...(a["실리는 때"] ? { load: a["실리는 때"] } : {}), ...(a["경로"] ? { paths: pathsOf(a["경로"]) } : {}), ...(a["참조"] ? { refs: pathsOf(a["참조"]) } : {}), ...(a["지키는 것"] ? { guard: a["지키는 것"] } : {}), ...(a["상태"] ? { state: a["상태"] } : {}),
      links: x.links.map((l) => ({ relation: l.relation, to: l.to, rev: l.rev })), impl: mine.filter((m) => !m.test).length, test: mine.filter((m) => m.test).length,
      marks: mine.map((m) => ({ file: m.file, line: m.line, rev: m.rev, test: m.test })),
    };
  });
}

/** 저장소 사본의 의도(다시 볼 것이 apply 앞뒤를 견준다) */
export const intentsIn = (c: IntentConfig | undefined, files: Files) => (c ? read(c, files).intents : []);

/** 의도 id → 저장소 사본의 판(재기 이벤트가 그때의 판을 싣는다) */
export function revsOf(c: IntentConfig | undefined, files: Files): Map<string, number> {
  if (!c) return new Map();
  return new Map(read(c, files).intents.map((x) => [x.id, x.rev]));
}

/** 의도 하나의 전문(색인으로 실린 원칙을 읽을 때): 사본에서 글·관계·속성과 아래 마디의 한 줄. 없으면 null(.dna/agent.mjs show와 같은 함수) */
export const intentShow = (c: IntentConfig, files: Files, id: string): string | null => intentShowOf(read(c, files).intents, id, SHOW_COMMAND);

export function intentImpact(c: IntentConfig, files: Files, id: string): string {
  const { intents, marks } = read(c, files);
  return renderImpact(impact(intents, marks, id), id);
}

/**
 * 원천 문서 하나를 지금 읽어 검사한다(원천에서 고친 바로 뒤에). 견줄 것: 이 저장소의 그 문서 사본(지난 판), 다른 사본의 의도
 */
export async function lintDoc(c: NonNullable<DnaConfig["intent"]>, p: Ports, docId: string): Promise<{ ok: boolean; count: number; findings: LintFinding[]; error?: string }> {
  const source = p.docs(c.source);
  if (!source) return { ok: false, count: 0, findings: [], error: `원천을 읽을 비밀 ${c.source.keyEnv}가 없어요` };
  const r = await source.read(docId);
  if (!r.ok) return { ok: false, count: 0, findings: [], error: `원천 문서 ${docId}를 읽지 못했어요(${r.error})` };
  const topic = docsOf(c).find((d) => d.doc === docId)?.topic;
  const prev = topic ? readSnapshot(p.files.read(`${c.dir}/${topic}.md`) ?? "") : null;
  const others = intentsOf(p.files.list(c.dir).filter((f) => f.endsWith(".md") && f !== `${c.dir}/${topic}.md`).map((path) => ({ path, text: p.files.read(path) ?? "" }))).intents;
  const t = sourceText(r);
  const { intents, findings: lint } = lintIntentDoc(t.body, prev && prev.doc === docId ? prev.body : null, others);
  const shape = r.fields ? shapeProblems(FOREIGN_INTENT_SCHEMA, r.fields).map((p) => p.say) : [];
  const fs: LintFinding[] = [...[...shape, ...t.problems].map((message) => ({ level: "error" as const, message })), ...lint];
  return { ok: !fs.some((f) => f.level === "error"), count: intents.length, findings: fs };
}
