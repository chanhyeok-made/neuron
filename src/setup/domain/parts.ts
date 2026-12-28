/**
 * 2층 원천의 부분(순수): 이 프로젝트가 원천에 갖춰야 할 부분(요구)과, 선언이 부분마다 건 자리(만들기)를, 원천에서 본 칸·행과 대조한다.
 * 요구는 여기 한 곳이다: init·`<부분> init`·check가 이것을 읽는다(2026-11-09 init만 알던 모양 때문에 스펙 없는 neuron 저장소가 "맞아요"로 넘어간 일).
 * 원천이 무엇인지(문서 원천 등)는 모르고, 본 것은 계약(SeenField)으로만 받는다
 * @intent principle:code.declared-implemented@1 rule:neuron.checks-guard@1 rule:neuron.source-copy@1
 */
import { NEURON_CLI } from "../../contracts/cli";
import type { Finding, Layer, Level } from "../../contracts/layer";
import { declaredLayer } from "../../intent/layers";
import type { NeuronConfig } from "./config";
import { WAIVABLE_PARTS, type FoundPart, type PartId, type ProjectParts, type SeenField } from "./source-schema";

/** 요구 하나: 이 부분이 있어야 하고, 없을 때의 무게와 까닭, 켜는 길 */
export type PartNeed = { part: PartId; level: Level; why: string; fix: string; rule: string };
/**
 * 이 프로젝트의 요구: 있어야 할 부분들과, 부분마다 사람이 보는 이름(만들 때 provision에 주는 이름 = 프로젝트 이름).
 * 같은 부분이 여럿이면 "이름 · 주제"로 가른다(2026-11-09 결정: 문서 이름 규칙도 하나로 맞춘다. 제품 이름마다 갈렸던 일)
 */
export type PartRequires = { needs: PartNeed[]; name: string };
/** 선언이 건 자리: 부분 → 원천 자리(여럿일 수 있다: 규칙 문서 둘) */
export type PartBindings = Readonly<Partial<Record<PartId, readonly string[]>>>;
/**
 * 원천에서 본 것: 선언이 건 자리마다 칸과 행 수(못 읽었으면 error), 그리고 원천 목록에서 찾은 부분(found, 못 찾았으면 없다).
 * 프로젝트는 곧 찾은 부분 목록이다(구성도 문서 14df4ee6 8절). 선언을 걷는 동안 둘이 같아야 한다
 */
export type PartSeen = { at: Readonly<Record<string, { fields?: readonly SeenField[]; rows?: number; items?: readonly PartItem[]; error?: string }>>; found?: ProjectParts };
/** 의도 부분의 행 하나(겹침 대조): 제목과 글 */
export type PartItem = { id: string; title: string; body: string };
/** 행이 의도인 부분: 같은 의도가 두 부분에 있으면 안 된다(메모리·제보·허락의 행은 의도가 아니다) */
export const INTENT_PARTS: readonly PartId[] = ["rules", "principles", "spec", "context", "guide"];

const hasCode = (c: NeuronConfig) => !!c.intent?.code?.roots?.length;
const need = (part: PartId, why: string, fix: string, rule: string): PartNeed => ({ part, level: "error", why, fix, rule });

/**
 * 이 프로젝트의 요구(순수): 필수 부분과 조건부 필수(스펙은 코드가 있으면). 안내·제품 원칙·허락은 선택이라 요구하지 않는다(구성도 문서 14df4ee6 8절, 2026-11-09).
 * 작업 기록도 필수 부분이다(행 하나가 부탁 하나, contracts/worklog.ts). 원천 자리(.dna)가 없는 선언은 원천을 쓰지 않는 저장소라 요구하지 않는다
 */
export function partNeeds(c: NeuronConfig): PartRequires {
  return { needs: neededParts(c), name: c.project.name };
}
function neededParts(c: NeuronConfig): PartNeed[] {
  if (!c.intent?.home) return [];
  const make = `${NEURON_CLI} project fill(원천 .dna 아래에 빠진 필수 부분을 만들어요. 새 저장소는 ${NEURON_CLI} init이 만들어요)`;
  return [
    need("rules", "프로젝트 규칙이 없어요: 이 저장소에서 일하는 방식이 메타 규칙에서 구체화되지 않아요", make, "rule:neuron.seven-layers"),
    need("context", "맥락이 없어요: 제품·구조 설명과 저장소 자리(코드 뿌리·적용 조건)를 둘 곳이 없어요", make, "rule:neuron.seven-layers"),
    ...(hasCode(c) ? [need("spec", "코드가 있는데 스펙이 없어요: 무엇을 구현했고 무엇을 시험해야 하는지 잴 기준이 없어요", make, "principle:code.declared-implemented")] : []),
    need("memory", "프로젝트 메모리가 없어요: 세션끼리 이을 곳이 없어 다음 세션이 같은 것을 다시 물어요", make, "rule:neuron.source-copy"),
    need("worklog", "작업 기록이 없어요: 부탁마다 무엇을 왜 했는지 남길 곳이 없어 다음 사람과 에이전트가 다시 물어요", make, "rule:neuron.worklog-bundle"),
    need("feedback", "제보함이 없어요: 새 판의 빚·다시 볼 것·에이전트 제보가 쌓일 곳이 없어요", make, "rule:neuron.source-copy"),
  ];
}

/**
 * 빠진 필수 부분(순수): 요구(partNeeds)인데 원천과 선언을 합친 설정이 걸지 않았고 뺀 까닭도 없는 부분. check의 parts 오류와 같은 판정이다(compareParts).
 * 저장소 없는 자리는 check를 돌지 않아, 필수가 되기 전에 세운 프로젝트(작업 기록 0.312.0 전)는 아무도 모른 채 그 기능 없이 돌았다(전화 대화 de10ef847f9621bea87d, 2026-11-26).
 * 그래서 세우기(prepare)가 시작 글에 알리고 project fill이 채운다
 * @intent principle:meta.check-over-memory@2
 */
export function missingParts(c: NeuronConfig, waived: readonly string[]): PartId[] {
  const bound = partBindings(c);
  return neededParts(c).map((n) => n.part).filter((part) => !bound[part]?.length && !(WAIVABLE_PARTS.includes(part) && waived.includes(part)));
}
/** 빠진 필수 부분 알림 한 줄(시작 글·fill이 같은 글) */
export const missingSay = (parts: readonly PartId[]): string => `이 프로젝트 DB에 필수 부분이 빠졌어요(${parts.join(", ")}): 그 기능 없이 돌아요. \`${NEURON_CLI} project fill\`로 이 자리 원천 키로 채워요(빼야 하는 부분이면 까닭·허락과 함께 \`${NEURON_CLI} <부분> waive\`)`;

/** 선언이 부분마다 건 자리(순수) */
export function partBindings(c: NeuronConfig): PartBindings {
  const i = c.intent;
  // 층은 docs의 layer 한 곳(옛 역할 목록은 layer가 없을 때만, declaredLayer). 전역 원칙(layer 없음, principles 목록)은 원천의 부분이 아니라 걸지 않는다
  const at = (layer: string) => (i ? i.docs.filter((d) => declaredLayer(i, d.topic) === layer).map((d) => d.doc) : []);
  const out: Partial<Record<PartId, readonly string[]>> = {};
  const set = (part: PartId, refs: readonly string[]) => { if (refs.length) out[part] = refs; };
  set("rules", at("rule"));
  set("context", at("context"));
  set("principles", at("product-principle"));
  set("spec", at("spec"));
  set("guide", at("guide"));
  set("feedback", c.feedback ? [c.feedback.inbox] : []);
  set("memory", c.session?.memory ? [c.session.memory.doc] : []);
  // 작업 기록은 어댑터가 그리는 자리(기본 원천은 작업 문서 묶음): 선언의 worklog.docs
  set("worklog", c.worklog?.docs ? [c.worklog.docs.id] : []);
  set("permissions", c.permissions ? [c.permissions.doc] : []);
  set("products", c.products ? [c.products.table] : []);
  set("changelog", i?.changelog ? [i.changelog] : []);
  return out;
}

/**
 * 대조(순수): 요구했는데 걸지 않은 부분, 비어 있는 스펙. 칸 모양(shapeProblems)은 지금 모듈마다 보고 있어(intent·session·feedback의 할 것),
 * 검사 문 하나로 모을 때(구성도 차례 4) 여기로 옮긴다: 두 곳에서 같은 칸을 알리지 않게
 */
export function compareParts(req: PartRequires, bound: PartBindings, seen: PartSeen): Finding[] {
  const out: Finding[] = [];
  // 프로젝트 DB에 뺀 까닭이 적힌 필수 부분은 요구를 채운 것으로 보되 보이게 알린다(조용히 빼지 않는다). 까닭은 원천의 칸 하나가 정본이다
  const waived = new Map((seen.found?.parts ?? []).flatMap((p) => (p.waived && WAIVABLE_PARTS.includes(p.part) ? [[p.part, p] as const] : [])));
  for (const n of req.needs) {
    if (bound[n.part]?.length) continue;
    const w = waived.get(n.part);
    if (w) out.push({ layer: "parts", level: "note", say: `${n.part} 부분을 이 프로젝트에서 뺐어요(행 ${w.ref}, 뺀 까닭: ${w.waived})`, fix: `까닭이 끝나면(시험이 끝나 열쇠를 걷을 때 등) 되살려요: 프로젝트 DB 칸이면 ${NEURON_CLI} ${n.part} waive --off, 세션 설정(자리 줄)의 waive면 그 항목을 지워요`, rule: n.rule, key: `parts:waived:${n.part}` });
    else out.push({ layer: "parts", level: n.level, say: n.why, fix: n.fix, rule: n.rule, key: `parts:${n.part}` });
  }
  for (const [part, refs] of Object.entries(bound) as [PartId, readonly string[]][]) {
    for (const ref of refs) {
      const s = seen.at[ref];
      // 원천을 읽지 못한 자리(비밀이 없는 CI 등)는 모양을 말하지 않는다: 읽기 실패는 원천을 읽는 쪽이 알린다
      if (!s?.fields) continue;
      if (part === "spec" && s.rows === 0) out.push({ layer: "parts", level: "error", say: `스펙 원천(${ref})에 행이 없어요: 코드가 구현하는 개념·사실·명령을 행으로 적어요`, fix: `첫 행: ${NEURON_CLI} intent add <스펙 주제> concept:<이름> --title <제목> --text <글> --why <까닭>(init이 만든 저장소의 스펙 주제는 spec)`, rule: "principle:code.declared-implemented", key: `parts:spec-rows:${ref}` });
    }
  }
  if (seen.found) out.push(...compareFound(bound, seen.found.parts), ...seen.found.loose.map((ref): Finding => ({ layer: "parts", level: "warn", say: `프로젝트 DB(.dna)의 ${ref}에 종류·이름이 비었어요: 부분으로 읽지 못해요`, fix: `${NEURON_CLI} apply가 선언이 건 대로 적어요. 선언이 모르는 자리면 원천에서 종류·이름을 적거나 .dna 밖으로 옮겨요`, rule: "rule:neuron.source-copy", key: `parts:loose:${ref}` })));
  out.push(...compareOverlap(bound, seen.at));
  return out;
}

/**
 * 찾은 부분 × 선언이 건 자리(순수, 선언을 걷는 동안만): 원천에 있는데 선언이 모르는 부분은 기능이 켜지지 않고(경고),
 * 같은 자리를 다른 부분으로 걸면 다른 층의 글이 섞인다(오류). 선언이 건 자리가 목록에 없는 것은 말하지 않는다: 다른 공간의 문서(전역 원칙)일 수 있다
 */
export function compareFound(bound: PartBindings, found: readonly FoundPart[]): Finding[] {
  const boundAs = new Map<string, PartId>();
  for (const [part, refs] of Object.entries(bound) as [PartId, readonly string[]][]) for (const ref of refs) boundAs.set(ref, part);
  return found.flatMap(({ part, ref, waived }): Finding[] => {
    const as = boundAs.get(ref);
    // 뺀 부분은 걸지 않는 것이 맞다(compareParts가 뺐다고 알린다)
    if (!as && waived && WAIVABLE_PARTS.includes(part)) return [];
    if (!as) return [{ layer: "parts", level: "warn", say: `원천에 ${part} 부분(${ref})이 있는데 선언이 걸지 않았어요: 그 부분의 기능이 켜지지 않아요`, fix: "선언에 걸거나, 쓰지 않는 부분이면 원천에서 보관해요", rule: "rule:neuron.source-copy", key: `parts:found:${ref}` }];
    return as === part ? [] : [{ layer: "parts", level: "error", say: `원천의 ${part} 부분(${ref})을 선언은 ${as}로 걸었어요: 다른 층의 글이 섞여요`, rule: "rule:neuron.seven-layers", key: `parts:as:${ref}` }];
  });
}

const squash = (t: string) => t.replace(/\s+/g, "");

/**
 * 겹침(순수): 의도 부분들 사이에 제목이 같거나 글이 같은 행이 있으면 같은 의도가 두 곳에 있는 것이다(한쪽만 고치면 어긋난다, rule:neuron.source-copy).
 * "같다"는 제목은 그대로, 글은 공백을 뺀 글자가 같을 때만이다. 비슷한 글을 어림으로 재지 않는다. 같은 부분 안의 겹침은 그 부분의 일이라 보지 않는다
 */
export function compareOverlap(bound: PartBindings, at: PartSeen["at"]): Finding[] {
  const rows = INTENT_PARTS.flatMap((part) => (bound[part] ?? []).flatMap((ref) => (at[ref]?.items ?? []).map((x) => ({ ...x, part, ref }))));
  const out: Finding[] = [];
  const by = (what: string, key: (x: (typeof rows)[number]) => string) => {
    const groups = new Map<string, typeof rows>();
    for (const x of rows) { const k = key(x); if (k) groups.set(k, [...(groups.get(k) ?? []), x]); }
    for (const xs of groups.values()) {
      if (new Set(xs.map((x) => x.ref)).size < 2) continue;
      const ids = xs.map((x) => x.id || x.title).sort();
      out.push({ layer: "parts", level: "error", say: `${what}이 같은 행이 두 부분에 있어요(${xs.map((x) => `${x.part} ${x.id || x.title}`).join(", ")}): 한 곳에만 두고 다른 쪽은 걷거나 가리키기만 해요`, rule: "rule:neuron.source-copy", key: `parts:overlap:${ids.join("+")}` });
    }
  };
  by("제목", (x) => x.title.trim());
  by("글", (x) => squash(x.body));
  // 제목과 글이 둘 다 같으면 한 번만 알린다
  return out.filter((f, k) => out.findIndex((g) => g.key === f.key) === k);
}

/** 2층(원천의 부분): 요구·만들기·대조 */
export const PARTS_LAYER: Layer<NeuronConfig, PartRequires, PartBindings, PartSeen> = {
  id: "parts",
  requires: partNeeds,
  build: partBindings,
  compare: compareParts,
};
