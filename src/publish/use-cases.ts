/**
 * 공개 저장소에 넣기(쓰임새): 폴더의 맨 위 항목을 짓고, 대상 머리를 보고(domain의 판정), 커밋해 민다.
 * 그새 머리가 앞서 나가 밀기가 거절되면 새 머리를 다시 읽어 같은 판정으로 다시 짠다(REBUILDS번까지): 다른 원본의 기계 커밋이면 그 위에 쌓고, 손 커밋이거나 내 길이 바뀌었으면 판정이 거절한다
 */
import { identityOf, planPublish, publishMessage, REST, SOURCE_NAME } from "./domain";
import { type PublishGit, type PublishSource, PushRejected } from "./ports";

/** 앞선 머리 위에 다시 짜는 수(두 원본의 CI는 줄 세울 수 없다: 대화 b3b1d6d9fae5bd46947e 차례 2) */
export const REBUILDS = 3;

export type PublishAsk = {
  readonly dir: string; readonly target: string; readonly branch: string; readonly source: string; readonly title: string; readonly as: string | undefined;
  /** 원본 이름(공개 꼬리에 실린다). 없으면 옛 꼴(원본 하나가 대상 전부) */
  readonly sourceName?: string | undefined;
  /** 맡는 맨 위 길(`.`은 나머지). 없으면 `.` 하나 */
  readonly own?: readonly string[] | undefined;
};
export type PublishDone =
  | { readonly ok: true; readonly kind: "first" | "next"; readonly commit: string; readonly tree: string; readonly rebuilt: number }
  | { readonly ok: true; readonly kind: "same"; readonly commit: string; readonly tree: string }
  /** refused: 대상이 손으로 바뀌었거나, 원본이 뒤로 갔거나, 다시 짜도 머리가 앞서 나갔다. failed: 그 밖(인자·겹침·읽기·자격) */
  | { readonly ok: false; readonly kind: "refused" | "failed"; readonly error: string };

export function publishTree(git: PublishGit, source: PublishSource, ask: PublishAsk): PublishDone {
  const failed = (error: string): PublishDone => ({ ok: false, kind: "failed", error });
  const as = identityOf(ask.as);
  if ("error" in as) return failed(as.error);
  if (!/^[0-9a-f]{40}$/.test(ask.source)) return failed(`원본 커밋은 40자리 sha로 줘요(받은 것: ${JSON.stringify(ask.source)})`);
  if (!ask.title.trim()) return failed("커밋 제목이 비었어요");
  if (ask.sourceName !== undefined && !SOURCE_NAME.test(ask.sourceName)) return failed(`원본 이름은 소문자·숫자·.-_로 40자까지예요(받은 것: ${JSON.stringify(ask.sourceName)}). 공개 꼬리에 실려요`);
  const mine = { name: ask.sourceName ?? null, own: ask.own ?? [REST], entries: git.entriesOf(ask.dir), source: ask.source };
  for (let rebuilt = 0; ; rebuilt++) {
    const plan = planPublish(git.headOf(ask.target, ask.branch), mine, (a, b) => source.isAncestor(a, b), (e) => git.treeOf(e));
    if (plan.kind === "refuse") return { ok: false, kind: "refused", error: plan.why };
    if (plan.kind === "fail" || plan.kind === "unknown") return failed(plan.why);
    if (plan.kind === "same") return { ok: true, kind: "same", commit: plan.head, tree: git.treeOf(mine.entries) };
    const tree = git.treeOf(plan.entries);
    const commit = git.commit(tree, plan.parent, publishMessage(ask.title, plan.lines, tree), as);
    try { git.push(ask.target, commit, ask.branch); } catch (e) {
      if (!(e instanceof PushRejected)) throw e;
      if (rebuilt < REBUILDS) continue;
      return { ok: false, kind: "refused", error: `대상 머리가 ${REBUILDS}번 다시 짜는 동안에도 앞서 나가 밀기가 거절됐어요(덮어쓰지 않아요): ${e.message}` };
    }
    return { ok: true, kind: plan.kind, commit, tree, rebuilt };
  }
}
