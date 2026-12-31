/**
 * 3층 맥락 조합(순수): 원천의 의도를 언제 싣나로 가른 하네스 중립 묶음. 늘(전문이 세션마다), 경로(그 파일을 만질 때 전문), 부를 때(색인 한 줄만, 전문은 show).
 * 지시 글(Section)은 이 묶음을 그린 것이고, 하네스 어댑터(5층)는 그린 글과 경로 규칙을 제 파일로 옮길 뿐이다.
 * 검사는 그린 글을 어림으로 읽지 않고 이 묶음을 센다(요구: 상한), 그리고 하네스가 실제로 읽는 글(보기)에 묶음의 의도가 모두 있는지 대조한다(같나).
 * 2026-11-09 구성도(문서 14df4ee6) 3층. 전에는 "늘 실리는 의도" 수를 하네스 글의 id 언급으로 셌다(손으로 쓴 글의 언급까지)
 * @intent rule:neuron.context-size@1 rule:neuron.one-channel@1 rule:neuron.checks-guard@1
 */
import type { Finding, Layer } from "../../contracts/layer";
import { NEURON_CLI } from "../../contracts/cli-name";
import { mentionsIn } from "../../intent/trace";
import type { PathRule } from "./setup";

/** 받은 선반에서 실은 것의 출처: 선반 이름, 받는 깊이(full·line·ref·index), 그 깊이를 준 줄의 까닭(domain/receives) */
export type ShelfOrigin = { shelf: string; depth: "full" | "line" | "ref" | "index"; why?: string };
/** 묶음의 의도 하나: 어느 원천 주제에서, 지시 글에 어떻게 실었나. shelf: 받은 선반에서 왔으면 그 출처 */
export type ContextItem = { id: string; from: string; how: "full" | "guarded" | "index" | "skipped"; shelf?: ShelfOrigin };
/** 받은 선반의 메모리 줄 수(의도가 아니라 상한 수에는 세지 않고, 지시 글 길이로만 든다) */
export type ShelfMemory = ShelfOrigin & { count: number };
/** 켠 묶음 하나를 어떻게 실었나: 전문(full)·길어서 제목만(index)·찾기로 골라 제목만(find)·못 읽음(missed), 실은 항목 수와 이미 실려 뺀 수. 에이전트의 고름이라 의도 상한(maxListed)에는 세지 않는다 */
export type PackLoad = { id: string; line: string; version: number; how: "full" | "index" | "find" | "missed"; items: number; same: number };
/** 맥락 묶음. byPath는 경로 규칙(전문은 그 파일을 만질 때), 그 의도의 색인 줄은 always·onCall 쪽에 있다. memory는 받은 선반이, packs는 켠 묶음이 있을 때만 */
export type ContextBundle = { always: ContextItem[]; byPath: PathRule[]; onCall: ContextItem[]; memory?: ShelfMemory[]; packs?: PackLoad[] };

export const emptyBundle = (): ContextBundle => ({ always: [], byPath: [], onCall: [] });
export const mergeBundles = (xs: readonly (ContextBundle | undefined)[]): ContextBundle => {
  const memory = xs.flatMap((x) => x?.memory ?? []), packs = xs.flatMap((x) => x?.packs ?? []);
  return { always: xs.flatMap((x) => x?.always ?? []), byPath: xs.flatMap((x) => x?.byPath ?? []), onCall: xs.flatMap((x) => x?.onCall ?? []), ...(memory.length ? { memory } : {}), ...(packs.length ? { packs } : {}) };
};

/** 지시 글에 이름이 실리는 의도(늘이든 색인이든): 세션마다 드는 몫 */
export const listedIds = (b: ContextBundle): string[] => [...new Set([...b.always, ...b.onCall].map((x) => x.id))];

/** 요구: 세션마다 실리는 의도 수의 상한 */
export type ContextNeed = { maxListed: number };
/** 보기: 하네스마다 세션을 열 때 실제로 읽는 글(어댑터의 channels를 이은 것) */
export type ContextSeen = readonly { agent: string; text: string }[];

/**
 * 대조(순수): 세션마다 이름이 실리는 의도가 상한을 넘나(묶음에서 센다), 하네스가 읽는 글에 묶음의 의도가 모두 있나(어댑터가 빠뜨리면 그 하네스만 모른다)
 */
export function compareContext(need: ContextNeed, bundle: ContextBundle, seen: ContextSeen): Finding[] {
  const out: Finding[] = [];
  const listed = listedIds(bundle);
  if (listed.length > need.maxListed) out.push({ layer: "context", level: "error", say: `세션마다 실리는 의도가 ${listed.length}개예요(상한 ${need.maxListed}, 늘 실리는 것도 색인 한 줄도 하나로 세요. 경로·부를 때로 옮겨도 색인 한 줄이 남아 줄지 않아요): 겹치는 의도는 합치고 쓰지 않는 것은 \`intent retire\`로 내려요. 꼭 넘겨야 하면 선언의 context.maxListed와 context.why에 까닭을 적어요`, rule: "rule:neuron.context-size", key: "context:always-rules", value: listed.length });
  for (const { agent, text } of seen) {
    const has = new Set(mentionsIn(text));
    const missing = listed.filter((id) => !has.has(id));
    if (missing.length) out.push({ layer: "context", level: "error", say: `${agent}가 읽는 지시 글에 실려야 할 의도 ${missing.length}개가 없어요(${missing.slice(0, 5).map((id) => `\`${id}\``).join(", ")}${missing.length > 5 ? " …" : ""}): \`${NEURON_CLI} apply\`로 다시 세워요`, rule: "rule:neuron.source-copy", key: `context:missing:${agent}` });
  }
  return out;
}

/**
 * 이 세션에 무엇이 어떻게 실렸나(순수, neuron prepare --loads): 전문·시험이 지켜 한 줄·색인 한 줄·조건이 맞지 않아 id만·경로 규칙, 그리고 지시 글 길이와 상한.
 * 세션마다(번호마다 적용 조건 when) 실리는 규칙을 실제 세우기로 보인다(조정 2026-11-14 대화 2e956a3b 차례 98: 새 번호를 내기 전에 확인)
 */
export type ShelfReport = { shelf: string; depth: ShelfOrigin["depth"]; why?: string; ids: string[]; memory: number };
export function loadsReport(b: ContextBundle, x: { chars: number; budget: number; when?: readonly string[] }): { text: string; json: { when: string[]; full: string[]; guarded: string[]; index: string[]; skipped: string[]; byPath: string[]; chars: number; budget: number; shelves?: ShelfReport[]; packs?: PackLoad[] } } {
  const pick = (how: ContextItem["how"]) => [...new Set([...b.always, ...b.onCall].filter((i) => i.how === how).map((i) => i.id))];
  // 받은 선반: 선반·깊이·까닭마다 한 줄(무엇이·어느 깊이로·왜). 선반이 없으면 json에 칸이 없다(옛 모양 그대로)
  const groups = new Map<string, ShelfReport>();
  const groupOf = (o: ShelfOrigin) => { const k = [o.shelf, o.depth, o.why ?? ""].join("\n"); if (!groups.has(k)) groups.set(k, { shelf: o.shelf, depth: o.depth, ...(o.why ? { why: o.why } : {}), ids: [], memory: 0 }); return groups.get(k)!; };
  for (const i of [...b.always, ...b.onCall]) if (i.shelf) groupOf(i.shelf).ids.push(i.id);
  for (const m of b.memory ?? []) groupOf(m).memory += m.count;
  const shelves = [...groups.values()];
  const json = { when: [...(x.when ?? [])], full: pick("full"), guarded: pick("guarded"), index: pick("index"), skipped: pick("skipped"), byPath: b.byPath.map((r) => r.id), chars: x.chars, budget: x.budget, ...(shelves.length ? { shelves } : {}), ...(b.packs?.length ? { packs: b.packs } : {}) };
  const DEPTH = { full: "전문", line: "한 줄", ref: "열 때와 id", index: "id만" } as const;
  const line = (name: string, ids: readonly string[]) => `- ${name} ${ids.length}개${ids.length ? `: ${ids.join(", ")}` : ""}`;
  const text = [
    `실린 의도(적용 조건 ${json.when.length ? json.when.join(", ") : "없음: 모두 싣기"}):`,
    line("전문", json.full),
    line("한 줄(시험이 지킴, 전문은 부를 때)", json.guarded),
    line("색인 한 줄(전문은 부를 때)", json.index),
    line("조건이 맞지 않아 id만", json.skipped),
    line("경로 규칙(그 파일을 만질 때 전문)", json.byPath),
    ...shelves.map((g) => `- 선반 ${g.shelf} ${DEPTH[g.depth]} ${g.ids.length}개${g.memory ? `·메모리 ${g.memory}줄` : ""}${g.ids.length ? `: ${g.ids.join(", ")}` : ""} (왜: ${g.why ?? "까닭 없음"})`),
    ...(b.packs ?? []).map((p) => `- 묶음 ${p.line} 버전 ${p.version} ${{ full: "전문", index: "제목과 id", find: "제목만(필요할 때 찾기)", missed: "못 읽음" }[p.how]} ${p.items}개${p.same ? `(이미 실린 ${p.same}개는 뺌)` : ""}`),
    `- 지시 글 ${x.chars}자(상한 ${x.budget}자)`,
  ].join("\n");
  return { text, json };
}

/** 3층(맥락 조합): 묶음은 모듈이 원천에서 만들어 넘긴다(만들기는 그대로 돌려준다) */
export const CONTEXT_LAYER: Layer<{ bundle: ContextBundle; maxListed: number }, ContextNeed, ContextBundle, ContextSeen> = {
  id: "context",
  requires: (x) => ({ maxListed: x.maxListed }),
  build: (x) => x.bundle,
  compare: compareContext,
};
