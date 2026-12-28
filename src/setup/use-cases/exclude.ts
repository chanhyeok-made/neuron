/**
 * 쓰임새: 선언 없는 자리(bare)가 git 저장소 안이면 세울 때 만드는 파일을 그 저장소의 info/exclude에 적는다. 저장소에는 아무것도 커밋하지 않으니
 * .gitignore를 고칠 수 없고(고친 것 자체가 바뀐 파일이 된다), 적지 않으면 세운 파일이 추적 안 된 것으로 보여 세션의 커밋에 딸려 간다.
 * 이미 추적하는 파일은 건드리지 않는다(exclude는 추적 안 된 것만 가린다). 작업 트리는 저장소의 exclude 하나를 함께 쓴다
 * @intent rule:neuron.one-click@1 principle:code.contain-failure@1
 */
import type { OutsideText, Shell } from "../ports";
import { withLines } from "../domain/text";

export type ExcludeResult = { ok: true; wrote: boolean } | { ok: false; error: string };

/** paths: 자리 기준 경로(파일이나 "/"로 끝나는 폴더). git 저장소가 아니면 할 것이 없다 */
export async function excludeSessionFiles(shell: Shell, text: OutsideText, paths: readonly string[]): Promise<ExcludeResult> {
  if (!paths.length) return { ok: true, wrote: false };
  const at = await shell.run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-prefix"]);
  if (!at.ok) return { ok: true, wrote: false };
  // 첫 줄은 git 공용 폴더의 절대 경로, 둘째 줄은 저장소 뿌리에서 이 자리까지("sub/", 뿌리면 비었다). exclude 경로를 --git-path로 묻지 않는다: git이 링크를 풀어 돌려줘 링크인지 알 수 없다
  const [common = "", prefix = ""] = at.out.split("\n");
  const file = `${common}/info/exclude`;
  if (!common.startsWith("/")) return { ok: false, error: `git exclude 자리를 읽지 못했어요(${at.out.trim()})` };
  try {
    const had = text.read(file);
    const next = withLines(had, [...new Set(paths)].sort().map((p) => `/${prefix}${p}`));
    if (next === (had ?? "")) return { ok: true, wrote: false };
    text.write(file, next);
    return { ok: true, wrote: true };
  } catch (e) {
    return { ok: false, error: `${file}에 쓰지 못했어요(${(e as NodeJS.ErrnoException).code ?? (e as Error).message})` };
  }
}
