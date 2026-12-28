/**
 * 맥락 싣기(순수): 맥락 문서(intent.contexts)의 의도마다 "실리는 때"에 따라 지시에 싣는 자리를 고른다.
 * - 늘: 지시 글(AGENTS.md)에 전문
 * - 경로: 그 경로의 파일을 만질 때만. 경로 규칙(PathRule)으로 내고(경로로 저절로 싣는 하네스 어댑터가 제 파일로 푼다), 지시 글에는 색인 한 줄(경로와 intent show)
 * - 부를 때: 지시 글에 색인 한 줄만(전문은 `node .dna/agent.mjs show <id>`)
 * 실리는 때가 없으면 늘이다(예전 문서 그대로). 상태가 "안 씀"인 맥락은 싣지 않는다
 * 스펙·안내 문서(layer spec·guide)도 같은 길을 쓴다: 실리는 때를 적은 의도만 싣고(explicit), 적지 않은 의도는 사본·검사로만 둔다.
 * 프로젝트 규칙(agentRules)은 적지 않은 행이 전문이고, 경로·부를 때로 적은 행만 이 길로 뺀다
 * @intent rule:neuron.context-size@1 rule:neuron.one-channel@1
 */
import { conditionsOf, type Intent, parseIntents } from "../../intent/format";
import { INTENT_RELATIONS, type IntentRelation } from "../../intent/vocabulary";
import { SHOW_COMMAND } from "./agent-cli";
import type { ContextBundle } from "./context-bundle";
import type { PathRule } from "./setup";
export type Load = "늘" | "경로" | "부를 때";
export type ContextIntent = Intent & { load: Load; paths: string[] };

/** 경로 칸의 글 → glob 목록(쉼표·줄바꿈으로 나누고 `를 걷는다) */
export const pathsOf = (v: string | undefined): string[] => (v ?? "").split(/[,\n]/).map((s) => s.trim().replace(/^`|`$/g, "").trim()).filter(Boolean);

/**
 * 문서 글에서 실을 의도(안 씀은 뺀다)와 모양이 틀린 곳.
 * 맥락 문서는 맥락 의도 모두(실리는 때가 없으면 늘), explicit이면(스펙·안내) 종류와 상관없이 실리는 때를 적은 의도만
 */
export function contextsOf(body: string, opts: { explicit?: boolean; when?: ReadonlySet<string> } = {}): { contexts: ContextIntent[]; problems: string[] } {
  const problems: string[] = [];
  const contexts: ContextIntent[] = [];
  for (const x of parseIntents(body).intents) {
    if (x.attrs?.["상태"] === "안 씀") continue;
    if (opts.explicit ? !x.attrs?.["실리는 때"] : x.kind !== "context") continue;
    // 적용 조건: 원칙·규칙과 같은 판단(agentLoads). 이 저장소·세션의 조건(when)이 있는데 하나도 맞지 않으면 싣지 않는다(경로 규칙·색인에도).
    // 2026-11-14 한 소비 저장소의 세 번호(when)에서 맥락·스펙·경로로 싣는 규칙만 조건을 보지 않아 남의 번호의 것이 실릴 수 있었다
    const cond = x.attrs?.["적용 조건"];
    if (opts.when && cond && !conditionsOf(cond).some((c) => opts.when!.has(c))) continue;
    const load = (x.attrs?.["실리는 때"] ?? "늘") as Load;
    const paths = pathsOf(x.attrs?.["경로"]);
    if (load === "경로" && !paths.length) problems.push(`${x.id}: 실리는 때가 경로인데 경로가 없어요(늘로 실어요)`);
    contexts.push({ ...x, load: load === "경로" && !paths.length ? "늘" : load, paths });
  }
  return { contexts, problems };
}

/** 관계 줄(따르는 원칙·규칙 등): 맥락이 어느 규칙의 자리인지 */
const relLines = (x: Intent) => (Object.keys(INTENT_RELATIONS) as IntentRelation[]).flatMap((rel) => {
  const to = x.links.filter((l) => l.relation === rel).map((l) => `\`${l.to}${l.rev ? `@${l.rev}` : ""}\``);
  return to.length ? [`- ${rel}: ${to.join(", ")}`] : [];
});
const full = (x: Intent, level: string) => [`${level} ${x.title}`, `\`${x.id}\` · 판 ${x.rev}`, ...(x.text ? ["", x.text] : []), ...relLines(x)].join("\n");
const short = (x: Intent) => x.attrs?.["한 줄"];

/**
 * 색인 줄의 경로: 길면 목록 대신 몇 곳인지만 적어요(경로는 show 글에 있어요).
 * 늘 실리는 글이 경로 목록으로 커지던 것(제보 5dd6f346, rule:neuron.context-size). 한도는 경로 두세 개가 들어가는 길이예요
 */
export const INDEX_PATHS_MAX = 80;
function indexPaths(x: ContextIntent): string {
  const listed = x.paths.map((p) => `\`${p}\``).join(", ");
  return listed.length > INDEX_PATHS_MAX ? `${x.paths.length}곳(show에 있어요)` : listed;
}

/** 지시 글의 맥락 칸 하나(문서 하나): 늘인 맥락의 전문, 그 아래 그때 읽는 맥락의 색인. noun은 색인 머리의 이름(맥락·스펙·안내) */
export function contextSection(contexts: readonly ContextIntent[], noun = "맥락"): string {
  const always = contexts.filter((x) => x.load === "늘");
  const later = contexts.filter((x) => x.load !== "늘");
  const parts = always.map((x) => full(x, "###"));
  if (later.length) {
    parts.push([
      `### 그때 읽는 ${noun}`,
      `그 일을 하거나 그 파일을 고치기 전에 \`${SHOW_COMMAND}\`로 읽어요.`,
      "",
      ...later.map((x) => `- **${x.title}** \`${x.id}\`${x.load === "경로" ? ` 경로: ${indexPaths(x)}` : ""}${short(x) ? ` — ${short(x)}` : ""}`),
    ].join("\n"));
  }
  return parts.join("\n\n");
}

/** 경로로 싣는 의도 하나의 경로 규칙(순수): 이름은 id에서 종류를 뺀 것(context:app.capture → app.capture, rule:draw.no-wait → draw.no-wait) */
export const pathRuleOf = (x: ContextIntent, doc: string, rev: number, what: string): PathRule => ({ name: x.id.replace(/^[a-z]+:/, ""), id: x.id, paths: x.paths, body: full(x, "#"), doc, rev, what });

/** .claude/rules 파일이 늘 실리나(paths 머리말이 없으면 Claude가 세션마다 싣는다) */
export function alwaysLoaded(text: string): boolean {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  return !(fm && /^paths\s*:/m.test(fm[1]!));
}

/** contextSection이 그린 칸의 묶음 몫(순수, 같은 가름): 늘은 전문, 경로·부를 때는 색인 한 줄 */
export function contextItems(contexts: readonly ContextIntent[], from: string): Pick<ContextBundle, "always" | "onCall"> {
  return {
    always: contexts.filter((x) => x.load === "늘").map((x) => ({ id: x.id, from, how: "full" as const })),
    onCall: contexts.filter((x) => x.load !== "늘").map((x) => ({ id: x.id, from, how: "index" as const })),
  };
}
