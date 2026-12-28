/**
 * 작업 문서 쓰기(쓰임새): 작업 기록 묶음(프로젝트 DB의 작업 기록 부분, 선언의 worklog.docs) 아래에 부탁 하나마다 문서 하나를 두고, 한 일을 덧붙이고, 지난 문서를 찾는다.
 * 원천 포트(Source의 addDoc·append·read)만 알아 어느 원천이든 같은 길이다. 작업 기록 도구(원천 종류의 workTool)가 없는 원천(파일·SQL)에서 에이전트가 쓰는 길이다:
 * 예전엔 그런 원천에서 작업 문서 자리만 서고 쓸 길이 없어 PR 본문에 남기라고만 했다(대화 eea21ff6cffb11cbcfe2 차례 4의 3), 차례 5에서 공개 전 필수로 정함)
 * @intent rule:neuron.worklog-bundle@1 principle:meta.worklog@3 principle:code.ports-adapters@1
 */
import type { Source } from "../domain/source-schema";

export type WorkDocs = Pick<Source, "addDoc" | "append" | "read">;
type Out<T> = ({ ok: true } & T) | { ok: false; error: string };
export type WorkDoc = { id: string; title: string; body: string };

/** 새 작업 문서의 첫 글(순수): 부탁과 까닭, 그 아래 한 일을 덧붙일 자리 */
export function workDocBody(ask: string, why: string | undefined, at: string): string {
  const head = [`부탁: ${ask.trim()}`, ...(why?.trim() ? [`까닭: ${why.trim()}`] : []), `시작: ${at}`];
  return `${head.join("\n")}\n\n## 한 일`;
}

/** 끝낸 문서의 표시 줄(덧붙인 글에 이 줄이 있으면 끝낸 것으로 읽는다: 상태를 따로 두지 않고 쓴 글에서 읽는다) */
export const WORK_DONE_LINE = "- 끝냄";
export const workDone = (body: string): boolean => body.split("\n").includes(WORK_DONE_LINE);

/** 덧붙이는 글 한 덩이(순수): 언제와 글. 결과 링크(--link)는 줄마다 "결과: <주소>" */
export function workNote(text: string, links: readonly string[], at: string, done = false): string {
  return [`### ${at}`, text.trim(), ...links.map((l) => `- 결과: ${l.trim()}`), ...(done ? [WORK_DONE_LINE] : [])].filter(Boolean).join("\n");
}

/** 묶음 아래 문서(묶음에 없는 id면 쓰지 않는다: 남의 문서에 덧붙이지 않게) */
async function childrenOf(src: WorkDocs, bundle: string): Promise<Out<{ ids: readonly string[] }>> {
  const r = await src.read(bundle, { rows: false });
  if (!r.ok) return { ok: false, error: `작업 기록 묶음(${bundle})을 읽지 못했어요: ${r.error}` };
  return { ok: true, ids: r.children ?? [] };
}

export async function startWork(src: WorkDocs, bundle: string, ask: string, why: string | undefined, now: Date): Promise<Out<{ id: string; say: string }>> {
  const title = ask.trim().replace(/\s+/g, " ");
  if (!title) return { ok: false, error: "부탁(제목)이 비었어요" };
  const made = await src.addDoc(bundle, title.slice(0, 200), workDocBody(title, why, now.toISOString().slice(0, 16) + "Z"));
  if (!made.ok) return { ok: false, error: `작업 문서를 만들지 못했어요: ${made.error}` };
  return { ok: true, id: made.id, say: `작업 문서를 만들었어요: ${made.id} "${title.slice(0, 200)}"` };
}

export async function noteWork(src: WorkDocs, bundle: string, id: string, text: string, links: readonly string[], now: Date, done = false): Promise<Out<{ say: string }>> {
  if (!text.trim() && !links.length && !done) return { ok: false, error: "덧붙일 글이 비었어요" };
  const kids = await childrenOf(src, bundle);
  if (!kids.ok) return kids;
  const hit = kids.ids.filter((k) => k === id || k.startsWith(id));
  if (hit.length !== 1) return { ok: false, error: hit.length ? `id ${id}에 맞는 작업 문서가 여럿이에요: 더 길게 줘요` : `작업 기록 묶음(${bundle}) 아래에 ${id} 문서가 없어요: \`worklog find\`로 id를 봐요` };
  const w = await src.append(hit[0]!, workNote(text, links, now.toISOString().slice(0, 16) + "Z", done));
  if (!w.ok) return { ok: false, error: `작업 문서 ${hit[0]}에 덧붙이지 못했어요: ${w.error}` };
  return { ok: true, say: `작업 문서 ${hit[0]}에 덧붙였어요${done ? "(끝냄)" : ""}` };
}

/** 묶음 아래 문서를 읽어 말(제목·본문에 든 글, 대소문자 무시)로 거른다. 비면 다. 새것이 끝에 온다 */
export async function findWork(src: WorkDocs, bundle: string, q: string | undefined): Promise<Out<{ docs: readonly WorkDoc[] }>> {
  const kids = await childrenOf(src, bundle);
  if (!kids.ok) return kids;
  const docs: WorkDoc[] = [];
  for (const id of kids.ids) {
    const d = await src.read(id, { rows: false });
    if (!d.ok) return { ok: false, error: `작업 문서 ${id}를 읽지 못했어요: ${d.error}` };
    docs.push({ id, title: d.title ?? "", body: d.body });
  }
  const want = q?.trim().toLowerCase();
  return { ok: true, docs: want ? docs.filter((d) => `${d.title}\n${d.body}`.toLowerCase().includes(want)) : docs };
}
