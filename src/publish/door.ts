/**
 * 공개 저장소에 넣기의 문: neuron publish <꺼낸 폴더> --to <대상 git 주소> --as "<이름> <메일>" --source <원본 커밋 sha> [--source-name <원본> [--own <길,…>]] [--branch main] [--title <커밋 제목>]
 * 원본 여럿이 한 대상의 폴더를 나눠 맡을 때는 원본 이름과 맡는 맨 위 길을 준다(`.`은 남이 맡지 않은 나머지, 기본 `.`). 이름 없이 부르면 옛 꼴(원본 하나가 대상 전부)이다
 * 꺼내기와 그 앞의 검사는 저장소마다 다르고(제 공개 트리를 폴더로 꺼내 제 검사를 통과한 뒤 부른다), 넣기는 모두에게 같다(docs/publish.md).
 * 대상 주소·글쓴이·원본 커밋은 부른 쪽이 꼭 준다(코드에 박지 않고, 짐작하는 기본값을 두지 않는다). 원본 저장소 안에서 부른다(넣은 원본끼리의 앞뒤를 본다).
 * 끝: 넣음·같음은 0, 거절(손으로 바뀜·앞서 나간 머리)은 4, 그 밖 실패는 1. 마지막 줄이 `publish: pushed <sha>` · `publish: same <sha>` · `publish: refused` · `publish: failed`로 셋(과 실패)을 가른다
 * @intent principle:code.one-implementation@1 principle:data.fail-loudly@1
 */
import { existsSync, statSync } from "node:fs";
import { gitPublisher, gitSource, redact } from "./adapters/git";
import { type PublishDone, publishTree } from "./use-cases";

/** 쓰는 법(명령 이름부터): 이 문은 자기를 부르는 CLI의 이름을 모른다 */
export const PUBLISH_USAGE = 'publish <꺼낸 폴더> --to <대상 git 주소> --as "<이름> <메일>" --source <원본 커밋 sha> [--source-name <원본> [--own <길,…>]] [--branch main] [--title <커밋 제목>]';
export const PUBLISH_EXIT = { pushed: 0, same: 0, refused: 4, failed: 1 } as const;

export type PublishArgs = { dir?: string; to?: string; as?: string; branch?: string; source?: string; title?: string; sourceName?: string; own?: string };

/** cwd: 원본 저장소 안(넣은 원본끼리의 앞뒤를 거기서 본다) */
export function publishAt(a: PublishArgs, cwd: string): PublishDone {
  const failed = (error: string): PublishDone => ({ ok: false, kind: "failed", error });
  if (!a.dir || !a.to || !a.source) return failed(`쓰는 법: ${PUBLISH_USAGE}`);
  if (!existsSync(a.dir) || !statSync(a.dir).isDirectory()) return failed(`꺼낸 폴더가 없어요: ${a.dir}`);
  if (a.own !== undefined && a.sourceName === undefined) return failed(`맡는 길(--own)을 주려면 원본 이름(--source-name)도 줘요. 쓰는 법: ${PUBLISH_USAGE}`);
  const git = gitPublisher();
  try {
    return publishTree(git, gitSource(cwd), { dir: a.dir, target: a.to, branch: a.branch ?? "main", source: a.source, title: a.title ?? `공개 트리 ${a.source.slice(0, 12)}`, as: a.as, sourceName: a.sourceName, own: a.own?.split(",").map((p) => p.trim()) });
  } catch (e) {
    return failed(`넣지 못했어요: ${redact((e as { stderr?: string }).stderr?.toString().trim() || (e as Error).message)}`);
  } finally { git.close(); }
}

/** 사람이 읽는 줄들과 마지막 한 줄(기계가 가른다), 끝 코드 */
export function publishSay(r: PublishDone, to: string): { lines: string[]; code: number } {
  const where = redact(to);
  if (!r.ok) return { lines: [r.error, `publish: ${r.kind}`], code: PUBLISH_EXIT[r.kind] };
  if (r.kind === "same") return { lines: [`넣을 것이 없어요: ${where}의 머리 ${r.commit.slice(0, 12)}가 같은 트리예요`, `publish: same ${r.commit}`], code: PUBLISH_EXIT.same };
  const again = r.rebuilt ? `, 앞선 머리 위에 ${r.rebuilt}번 다시 짬` : "";
  return { lines: [`${r.kind === "first" ? "첫 넣기(옛 역사 없이)" : "이어 넣기"}${again}: ${where}에 ${r.commit.slice(0, 12)}을 넣었어요(트리 ${r.tree.slice(0, 12)})`, `publish: pushed ${r.commit}`], code: PUBLISH_EXIT.pushed };
}
