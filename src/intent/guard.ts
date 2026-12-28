/**
 * "지키는 것" 칸의 시험 가리킴(순수): 칸 글 안의 `파일::시험 이름`(백틱으로 감싼다)이 그 의도를 지키는 시험이다.
 * 가리킴이 있는 의도는 지시 글에 한 줄로만 싣고(검사가 지키니 늘 읽힐 까닭이 줄었다), check는 그 시험이 있고 건너뛰지 않는지 본다.
 * 가리킴이 없는 칸(사람 말로 적은 검사)은 예전처럼 둔다
 * @intent rule:neuron.checks-guard@1 rule:neuron.context-size@1
 */

export type GuardRef = { file: string; name: string };

/** 칸 글 → 시험 가리킴들 */
export const guardRefs = (v: string | undefined): GuardRef[] => [...(v ?? "").matchAll(/`([^`\s:]+)::([^`]+)`/g)].map((m) => ({ file: m[1]!, name: m[2]!.trim() }));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 시험 파일 글에서 그 이름의 시험(it·test·describe)이 있나, 건너뛰나(skip·todo·xit 등). 없으면 "missing", 건너뛰면 "skipped", 돌면 null */
export function guardProblem(text: string, name: string): "missing" | "skipped" | null {
  const re = new RegExp(`\\b(x?(?:it|test|describe))((?:\\.\\w+)*)\\(\\s*(["'\`])${esc(name)}\\3`, "g");
  const hits = [...text.matchAll(re)];
  if (!hits.length) return "missing";
  return hits.some((m) => !m[1]!.startsWith("x") && !/\.(skip|todo)\b/.test(m[2]!)) ? null : "skipped";
}
