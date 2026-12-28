/**
 * 경로 글롭(순수): Claude 규칙 파일의 paths와 같은 문법만(**, *, ?, {a,b}). 저장소 파일 목록에 하나라도 맞는지 본다
 * @intent rule:neuron.checks-guard@1
 */

import * as shared from "../../contracts/glob";

/** 판정은 contracts/glob 한 곳. 이 모듈의 이름으로 다시 두는 까닭: 훅 스크립트에 옮겨 담는 unreadPathRules가 가져온 이름을 부르지 않게(옮길 때는 같은 이름의 함수가 함께 실린다) */
export const globRegex = shared.globRegex, globMatches = shared.globMatches, globHits = shared.globHits;


/*
 * 안 읽고 고친 경로 규칙(순수): 이번 세션에 바뀐 파일이 경로 규칙의 글롭에 맞는데, 그 규칙이 실리거나(InstructionsLoaded) 열린(show) 기록이 없으면 턴 끝에 한 번 막는다.
 * 실림 기록이 없는 에이전트(Codex)도 같은 판정이다: 열면 기록되고, 한 번 막은 규칙은 다시 막지 않는다.
 * 바뀐 파일은 git으로 본다(셸로 고친 것까지 잡힌다). 세션을 열 때 이미 바뀌어 있던 파일은 뺀다
 * @intent rule:neuron.checks-guard@1 rule:neuron.nodes@1
 */

export type PathRule = { id: string; paths: readonly string[] };

/** 규칙 파일(.claude/rules 아래)의 paths 머리말 → 글롭들. 없으면 빈 목록(늘 실리는 파일) */
export function pathsOfRuleFile(text: string): string[] {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!fm) return [];
  const out: string[] = [];
  let inPaths = false;
  for (const line of fm[1]!.split("\n")) {
    if (/^paths\s*:/.test(line)) { inPaths = true; continue; }
    if (!/^\s+-/.test(line)) { inPaths = false; continue; }
    if (inPaths) out.push(line.replace(/^\s+-\s*/, "").trim().replace(/^["']|["']$/g, ""));
  }
  return out.filter(Boolean);
}

/** git status --porcelain 글 → 바뀐 파일(이름 바꿈은 새 이름) */
export function changedOfStatus(text: string): string[] {
  return text.split("\n").filter((l) => l.length > 3).map((l) => { const p = l.slice(3); const to = p.split(" -> ")[1] ?? p; return to.replace(/^"|"$/g, ""); });
}

/** 막을 규칙: 바뀐 파일(세션 시작 때 바뀌어 있던 것은 뺀다) 중 글롭에 맞는 첫 파일과 함께. done은 실렸거나 열렸거나 이미 막은 규칙 */
export function unreadPathRules(changed: readonly string[], before: readonly string[], rules: readonly PathRule[], done: ReadonlySet<string>): { id: string; file: string }[] {
  const fresh = changed.filter((f) => !before.includes(f));
  const out: { id: string; file: string }[] = [];
  for (const r of rules) {
    if (done.has(r.id)) continue;
    const file = fresh.find((f) => r.paths.some((g) => globHits(g, [f])));
    if (file) out.push({ id: r.id, file });
  }
  return out;
}
