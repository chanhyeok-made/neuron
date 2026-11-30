/** 사본 글과 코드 글에서 의도와 표시를 모은다(순수: 글은 쓰임새가 포트로 읽어 넘긴다) */
import { DEFAULT_CODE_EXTS, type IntentConfig } from "./config";
import { type Intent, intentMarks, parseIntents } from "./format";
import type { Mark } from "./trace";

export type Text = { path: string; text: string };

/** 사본마다 의도(어느 사본에서 왔나 file과 함께)와 모양이 틀린 곳 */
export function intentsOf(snapshots: readonly Text[]): { intents: (Intent & { file: string })[]; problems: string[] } {
  const intents: (Intent & { file: string })[] = [];
  const problems: string[] = [];
  for (const s of [...snapshots].sort((a, b) => a.path.localeCompare(b.path))) {
    const r = parseIntents(s.text);
    intents.push(...r.intents.map((x) => ({ ...x, file: s.path })));
    problems.push(...r.problems.map((p) => `${s.path}:${p.line} ${p.message}`));
  }
  return { intents, problems };
}

/** 표시를 찾을 파일인가 */
export const isCode = (c: IntentConfig, path: string) => (c.code.exts ?? DEFAULT_CODE_EXTS).some((e) => path.endsWith(e));

/** 코드 글의 표시(표시의 주인은 파일) */
export function marksOf(c: IntentConfig, code: readonly Text[]): Mark[] {
  const test = new RegExp(c.code.test);
  return code.flatMap((f) => (f.text.includes("@intent") ? intentMarks(f.text).map((m) => ({ intent: m.id, rev: m.rev, owner: f.path, file: f.path, line: m.line, test: test.test(f.path) })) : []));
}
