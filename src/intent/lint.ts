/**
 * 원천 문서를 고친 뒤 바로 보는 검사(순수): 저장소의 apply·check까지 기다리지 않고 쓴 자리에서 틀린 곳을 잡는다.
 * - 모양: 읽히지 않는 줄, 한 문서 안에서 겹친 id
 * - 다른 문서와 겹친 id(같은 id가 두 곳이면 관계가 어느 쪽을 가리키는지 모른다)
 * - 지난 사본과 견주기: 뜻(제목·설명·관계)이 바뀌었는데 판이 그대로, 판이 내려감, 있던 id가 사라짐
 */
import { type Intent, parseIntents } from "./format";

export type LintFinding = { level: "error" | "warn"; id?: string; message: string };

export function lintIntentDoc(body: string, previous: string | null, others: readonly Intent[] = []): { intents: Intent[]; findings: LintFinding[] } {
  const { intents, problems } = parseIntents(body);
  const out: LintFinding[] = problems.map((p) => ({ level: "error", message: `${p.line}줄: ${p.message}` }));
  const seen = new Set<string>();
  for (const x of intents) {
    if (seen.has(x.id)) out.push({ level: "error", id: x.id, message: "이 문서 안에 같은 id가 두 번 있어요" });
    seen.add(x.id);
    if (others.some((o) => o.id === x.id)) out.push({ level: "error", id: x.id, message: "다른 원천 문서에 같은 id가 있어요" });
  }
  if (previous !== null) {
    const before = new Map(parseIntents(previous).intents.map((x) => [x.id, x]));
    for (const x of intents) {
      const b = before.get(x.id);
      if (!b) continue;
      if (x.rev < b.rev) out.push({ level: "error", id: x.id, message: `판이 ${b.rev}에서 ${x.rev}로 내려갔어요` });
    }
    for (const id of before.keys()) if (!seen.has(id)) out.push({ level: "warn", id, message: "있던 id가 사라졌어요: 지울 거면 기대는 의도와 코드 표시를 먼저 고쳐요(id를 바꾼 거면 원래 id로 되돌려요)" });
  }
  return { intents, findings: out };
}
