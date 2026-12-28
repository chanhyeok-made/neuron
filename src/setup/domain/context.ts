/**
 * 에이전트가 세션마다 읽는 글(순수): 지시 파일과 그 파일이 불러오는 파일(@경로), 세션을 열 때 훅이 넣는 글.
 * 이 글은 매 세션 다시 읽혀 토큰이 되므로 크기에 상한을 두고, 같은 문장이 두 통로에 실리면 막는다
 * @intent rule:neuron.one-channel@1 rule:neuron.context-size@1 rule:neuron.checks-guard@1
 */

/** 기본 상한(글자 수, 에이전트 하나가 세션마다 읽는 지시 글 전체). 원칙 전문을 싣는 neuron 저장소가 2만 자 안팎이다 */
export const DEFAULT_CONTEXT_BUDGET = 24_000;
/** 겹침으로 보는 가장 짧은 문장(글자 수): 짧은 머리말·목록 머리는 겹쳐도 보지 않는다 */
export const MIN_SENTENCE = 40;
/**
 * 늘 실리는 의도 수의 상한: 크기 상한만으론 짧은 규칙이 끝없이 늘 수 있다(지시가 많을수록 하나하나를 덜 지킨다, IFScale 2025). 색인 한 줄도 하나로 센다
 * @intent rule:neuron.context-size@1
 */
export const ALWAYS_RULES_MAX = 100;

export type Channel = { path: string; text: string };
/** key·value: 검사 문(domain/gate.ts)이 엄격해진 검사를 알아볼 자리와 잰 값 */
export type ContextFinding = { level: "error"; say: string; rule: string; key: string; value?: number };

/** 지시 파일이 불러오는 파일: 줄 하나가 통째로 `@경로`인 것(Claude Code의 @import). 경로는 그 파일 기준이 아니라 저장소 루트 기준으로 본다 */
export const importsOf = (text: string): string[] => [...text.matchAll(/^@([^\s@]+)\s*$/gm)].map((m) => m[1]!.replace(/^\.\//, ""));

/** 훅이 세션을 열 때 넣는 글: Claude Code 훅 출력(JSON)의 additionalContext, JSON이 아니면 글 그대로 */
export function hookContextOf(text: string): string {
  try {
    const j = JSON.parse(text) as { hookSpecificOutput?: { additionalContext?: unknown } };
    const c = j.hookSpecificOutput?.additionalContext;
    return typeof c === "string" ? c : "";
  } catch {
    return text;
  }
}

/** 지시 파일에서 시작해 불러오는 파일까지(한 번씩, 없는 파일은 뺀다) */
export function loadedFrom(entry: string, read: (path: string) => string | null): Channel[] {
  const out: Channel[] = [];
  const seen = new Set<string>();
  const visit = (path: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    const text = read(path);
    if (text === null) return;
    out.push({ path, text });
    for (const p of importsOf(text)) visit(p);
  };
  visit(entry);
  return out;
}

/** 견줄 문장: 마크다운 표시·구간 표시를 걷고 공백을 하나로. 짧은 것은 뺀다 */
export function sentencesOf(text: string): string[] {
  return text
    .replace(/<!--[\s\S]*?-->/g, "\n")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-+>]|\*(?=\s)|\d+\.|#+)\s+/, "").replace(/[*`]/g, ""))
    .flatMap((line) => line.split(/(?<=[.!?。])\s+/))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= MIN_SENTENCE);
}

const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);

/** 한 에이전트가 읽는 통로들의 크기와 겹침 */
export function contextFindings(agent: string, channels: readonly Channel[], budget: number, maxBytes?: number): { size: number; findings: ContextFinding[] } {
  const size = channels.reduce((n, c) => n + c.text.length, 0);
  const findings: ContextFinding[] = [];
  // 글자 수 상한과 따로, 잘리는 바이트 상한(한글은 한 글자가 3바이트라 글자 수로는 넘는 줄 모른다)
  const bytes = channels.reduce((n, c) => n + new TextEncoder().encode(c.text).length, 0);
  if (maxBytes !== undefined && bytes > maxBytes) findings.push({ level: "error", say: `${agent}가 읽는 지시 글이 ${bytes}바이트예요(${maxBytes}바이트가 넘으면 뒤가 잘려 읽히지 않아요). 매번 필요하지 않은 글을 빼요(context.split으로 원칙을 색인으로)`, rule: "rule:neuron.context-size", key: `context.bytes:${agent}`, value: bytes });
  if (size > budget) findings.push({ level: "error", say: `${agent}가 세션마다 읽는 지시 글이 ${size}자예요(상한 ${budget}자: ${channels.map((c) => `${c.path} ${c.text.length}`).join(", ")}). 매번 필요하지 않은 설명은 문서로 빼고 언제 읽을지만 적어요. 꼭 넘겨야 하면 선언의 context.budget과 context.why에 까닭을 적어요`, rule: "rule:neuron.context-size", key: `context.size:${agent}`, value: size });
  const first = new Map<string, string>();
  const said = new Set<string>();
  for (const c of channels) {
    for (const s of new Set(sentencesOf(c.text))) {
      const at = first.get(s);
      if (at === undefined) first.set(s, c.path);
      else if (at !== c.path && !said.has(`${at}|${c.path}`)) {
        said.add(`${at}|${c.path}`);
        findings.push({ level: "error", say: `${agent}: 같은 글이 ${at}와 ${c.path}에 함께 실려요("${clip(s)}"). 한 통로에만 두고 다른 곳에는 어디 있는지만 적어요`, rule: "rule:neuron.one-channel", key: `context.overlap:${agent}:${at}|${c.path}` });
      }
    }
  }
  return { size, findings };
}
