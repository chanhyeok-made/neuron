/**
 * 프로젝트 DB의 부분 목록 ↔ 선언의 프로젝트 층(순수). 프로젝트는 곧 프로젝트 DB의 행들이라(SourceStore.parts, 구성도 14df4ee6 8절),
 * 행마다 종류(part)와 사본 이름(topic)이 칸 값으로 있다. 그래서 저장소 선언이 부분 문서 id를 다시 적지 않아도 같은 선언을 만든다.
 * 설계: 문서 119070d6 "프로젝트 정의를 저장소 파일에서 원천으로"(프로젝트 id = 프로젝트 DB 자리 하나)
 * @intent rule:neuron.source-copy@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { WAIVABLE_PARTS, type FoundPart, type PartId, type PartRef } from "../../contracts/source";
import { declaredLayer } from "../../intent/layers";
import type { NeuronConfig } from "./config";
import { hasOwnKey } from "../../contracts/own";
import type { SessionWaive } from "../../contracts/session-config";

/** 세션 설정의 waive로 뺀 행에 붙는 꼬리(부분 검사 note가 어디서 뺐는지 말한다) */
export const SESSION_WAIVE_MARK = "세션 설정 waive";

/**
 * 선언(세션 설정 waive)이 뺀 부분을 프로젝트 DB 행에 얹는다(순수): 판정은 그대로 projectFromParts·compareParts 하나가 한다(뺀 까닭 칸과 같은 길).
 * 프로젝트 DB 칸에 이미 적힌 까닭이 이긴다(정본은 원천). 뺄 수 없는 부분이면 따르지 않고 알린다(WAIVABLE_PARTS 한 곳). 행이 아직 없으면 얹을 것이 없다(만든 뒤 다음 읽기에 얹힌다)
 */
export function withDeclaredWaivers(parts: readonly FoundPart[], waive: readonly SessionWaive[]): { parts: FoundPart[]; problems: string[] } {
  const problems: string[] = [];
  const by = new Map<string, SessionWaive>();
  for (const w of waive) {
    if (WAIVABLE_PARTS.includes(w.part as PartId)) by.set(w.part, w);
    else problems.push(`세션 설정의 waive가 ${w.part} 부분을 빼려 하는데 이 부분은 뺄 수 없어요(뺄 수 있는 것: ${WAIVABLE_PARTS.join(", ")}): 자리 줄에서 지워요`);
  }
  const out = parts.map((p) => { const w = by.get(p.part); return w && !p.waived ? { ...p, waived: `${w.why} (허락: ${w.approval}, ${SESSION_WAIVE_MARK})` } : p; });
  return { parts: out, problems };
}

/** 의도 부분 ↔ 선언의 층(intent/layers.ts DECLARED_LAYERS) */
const INTENT_LAYERS = { rules: "rule", principles: "product-principle", spec: "spec", context: "context", guide: "guide" } as const satisfies Partial<Record<PartId, string>>;
const PART_OF_LAYER = new Map<string, PartId>(Object.entries(INTENT_LAYERS).map(([part, layer]) => [layer, part as PartId]));

/** 원천에서 모은 프로젝트 층: 의도 문서 목록과 neuron이 쓰는 데이터베이스 자리. 원천 주소·자리 칸은 여기 없다(어댑터·자리 선언 몫) */
export type ProjectFromParts = {
  docs: { topic: string; doc: string; layer: string }[];
  feedback?: { inbox: string };
  memory?: string;
  permissions?: { doc: string };
  /** 의도 바뀐 기록(intent.changelog) */
  changelog?: string;
  /** 분류 표(선반만 쓴다: 배움의 적용 조건 낱말, contracts/vocab) */
  vocab?: string;
  vault?: { names: string[] };
  worklog?: { docs: { name: string; id: string }; tasks?: boolean };
  /** 프로젝트 DB에 뺀 까닭이 적힌 부분: 선언이 같은 부분을 걸어도 켜지 않는다(원천이 이긴다) */
  waived: PartId[];
  problems: string[];
};

export function projectFromParts(all: readonly FoundPart[]): ProjectFromParts {
  const problems: string[] = [];
  // 뺀 부분(waived)은 걸지 않는다: 그 기능이 켜지지 않는다(작업 기록이면 작업 문서 신호만, worklog signalsOnly). 뺄 수 없는 부분에 적힌 까닭은 짐작해 따르지 않고 알린다
  for (const p of all) if (p.waived && !WAIVABLE_PARTS.includes(p.part)) problems.push(`${p.part} 부분(${p.ref})에 뺀 까닭이 적혔는데 이 부분은 뺄 수 없어요(뺄 수 있는 것: ${WAIVABLE_PARTS.join(", ")}): 칸을 비워요`);
  const parts = all.filter((p) => !(p.waived && WAIVABLE_PARTS.includes(p.part)));
  /** 하나여야 하는 부분(제보함·메모리·허락): 여럿이면 짐작하지 않는다 */
  const one = (part: PartId): string | undefined => {
    const refs = parts.filter((p) => p.part === part).map((p) => p.ref);
    if (refs.length > 1) problems.push(`${part} 부분이 프로젝트 DB에 여럿이에요(${refs.join(", ")}): 하나로 합쳐요`);
    return refs.length === 1 ? refs[0] : undefined;
  };
  const docs = parts.flatMap((p) => (hasOwnKey(INTENT_LAYERS, p.part) ? [{ topic: p.topic, doc: p.ref, layer: INTENT_LAYERS[p.part] }] : []));
  const inbox = one("feedback"), memory = one("memory"), allow = one("permissions"), changelog = one("changelog"), vocab = one("vocab");
  const names = parts.filter((p) => p.part === "vault").map((p) => p.topic);
  const work = one("worklog");
  const workPart = parts.find((p) => p.part === "worklog");
  const workName = workPart?.name ?? "작업 기록";
  // 할 일 줄을 쓰나: 원천의 작업 기록 행이 정본(비면 선언·기본값을 따른다)
  const workTasks = work && workPart?.tasks !== undefined ? { tasks: workPart.tasks } : {};
  const waived = [...new Set(all.filter((p) => p.waived && WAIVABLE_PARTS.includes(p.part)).map((p) => p.part))];
  return { docs, waived, ...(names.length ? { vault: { names } } : {}), ...(work ? { worklog: { docs: { name: workName, id: work }, ...workTasks } } : {}), ...(inbox ? { feedback: { inbox } } : {}), ...(memory ? { memory } : {}), ...(allow ? { permissions: { doc: allow } } : {}), ...(changelog ? { changelog } : {}), ...(vocab ? { vocab } : {}), problems };
}

/**
 * 모은 것을 선언에 얹는다: 원천에서 찾은 칸이 이긴다. stale: 선언에 다시 적어 둔 프로젝트 칸(지울 것, 정본은 원천 하나).
 * replaced: 선언이 같은 사본 이름·같은 층에 건 다른 문서. 원천의 부분이 이기고, 가려진 문서는 부르는 쪽이 알린다. 선언을 걷은 저장소의 옛 커밋에 선 일터는
 * 옛 문서를 걸고 있어, 겹침으로 멈추면 세션이 뜨지 못한다(2026-12-27, 전화 대화 1d9f9d5192b3b02bf813 차례 2). 층이 다르면 뜻을 모르니 그대로 두어 겹침 검사가 막는다
 */
export function withProjectParts(c: NeuronConfig, found: ProjectFromParts): { config: NeuronConfig; stale: string[]; replaced: { topic: string; from: string; to: string }[] } {
  const stale: string[] = [];
  const intent = c.intent;
  if (!intent) return { config: c, stale, replaced: [] };
  const foundDocs = new Set(found.docs.map((d) => d.doc));
  // 선언에 적은 의도 문서 가운데 프로젝트 DB의 부분인 것은 원천 것으로 바뀐다. 부분이 아닌 문서(다른 공간의 전역 원칙)는 그대로 둔다
  const replaced = intent.docs.flatMap((d) => {
    const to = foundDocs.has(d.doc) ? undefined : found.docs.find((f) => f.topic === d.topic && f.layer === declaredLayer(intent, d.topic));
    return to ? [{ topic: d.topic, from: d.doc, to: to.doc }] : [];
  });
  const kept = intent.docs.filter((d) => !foundDocs.has(d.doc) && !replaced.some((r) => r.from === d.doc));
  const gone = new Set(intent.docs.filter((d) => foundDocs.has(d.doc)).map((d) => d.topic));
  if (gone.size) stale.push("intent.docs의 원천 부분 문서");
  // 프로젝트 DB의 부분은 곧 이 프로젝트 것이라 주인이다
  const owns = [...new Set([...(intent.owns ?? []).filter((t) => !gone.has(t)), ...found.docs.map((d) => d.topic)])];
  if (found.feedback && c.feedback) stale.push("feedback.inbox");
  if (found.memory && c.session?.memory) stale.push("session.memory");
  if (found.permissions && c.permissions) stale.push("permissions");
  if (found.changelog && intent.changelog) stale.push("intent.changelog");
  if (found.vault && c.vault) stale.push("vault");
  if (found.worklog && c.worklog?.docs) stale.push("worklog.docs");
  if (found.worklog?.tasks !== undefined && c.worklog?.tasks !== undefined) stale.push("worklog.tasks");
  const config: NeuronConfig = {
    ...c,
    intent: { ...intent, docs: [...kept, ...found.docs], ...(owns.length ? { owns } : {}), ...(found.changelog ? { changelog: found.changelog } : {}) },
    ...(found.feedback ? { feedback: found.feedback } : {}),
    ...(found.memory ? { session: { ...c.session, memory: { doc: found.memory } } } : {}),
    ...(found.permissions ? { permissions: found.permissions } : {}),
    ...(found.vault ? { vault: found.vault } : {}),
    ...(found.worklog ? { worklog: { ...c.worklog, docs: found.worklog.docs, ...(found.worklog.tasks !== undefined ? { tasks: found.worklog.tasks } : {}) } } : {}),
  };
  if (found.waived.includes("worklog")) {
    if (c.worklog) stale.push("worklog(프로젝트 DB에서 뺐어요)");
    delete config.worklog;
  }
  return { config, stale, replaced };
}

/**
 * 옮기기(순수): 프로젝트 DB 안에 있는데 종류·사본 이름이 빈 자리(loose)를 선언이 건 대로 적을 것. 선언의 topic이 그대로 사본 이름이 되어 사본 파일이 바뀌지 않는다.
 * 선언이 모르는 자리는 짐작하지 않고 unknown으로 돌려준다(사람이 종류·이름을 적거나 .dna 밖으로 옮긴다)
 */
export function claimsFromConfig(c: NeuronConfig, loose: readonly PartRef[]): { claims: { ref: PartRef; part: PartId; topic: string }[]; unknown: PartRef[] } {
  const i = c.intent;
  const declared = new Map<string, { part: PartId; topic: string }>();
  for (const d of i?.docs ?? []) {
    const layer = i ? declaredLayer(i, d.topic) : undefined;
    const part = layer ? PART_OF_LAYER.get(layer) : undefined;
    if (part) declared.set(d.doc, { part, topic: d.topic });
  }
  if (c.feedback?.inbox) declared.set(c.feedback.inbox, { part: "feedback", topic: "feedback" });
  if (c.session?.memory?.doc) declared.set(c.session.memory.doc, { part: "memory", topic: "memory" });
  if (c.permissions?.doc) declared.set(c.permissions.doc, { part: "permissions", topic: "permissions" });
  if (i?.changelog) declared.set(i.changelog, { part: "changelog", topic: "changelog" });
  if (c.worklog?.docs?.id) declared.set(c.worklog.docs.id, { part: "worklog", topic: "worklog" });
  const claims: { ref: PartRef; part: PartId; topic: string }[] = [], unknown: PartRef[] = [];
  for (const ref of loose) {
    const d = declared.get(ref);
    if (d) claims.push({ ref, ...d });
    else unknown.push(ref);
  }
  return { claims, unknown };
}
