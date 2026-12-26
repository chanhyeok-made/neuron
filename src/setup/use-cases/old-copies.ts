/**
 * 쓰임새: 선언 없는 자리(bare)의 의도 사본은 0.681.0 전에 저장소 뿌리의 intents/에 섰다. 자리가 담아 둔 옛 일터를 이어 열면 그 사본이 되살아나
 * 추적 안 된 파일로 보이고 세션의 커밋에 딸려 간다(2026-12-26, 대화 f28625d72d015837d67a 차례 6). 그 사본만 걷는다.
 * 걷는 것은 셋이 다 맞을 때뿐이다: git이 추적하지 않고, 머리 줄의 지문이 글과 맞고(손대지 않은 사본), 같은 이름의 사본이 지금 자리에 있다. 하나라도 아니면 사람 파일로 보고 둔다
 * @until 2027-02-28 이 파일을 걷는다: 0.681.0 전에 담아 둔 일터를 더 이어 열지 않게 된 뒤
 * @intent principle:data.no-loss@1 principle:code.contain-failure@1
 */
import { handEdited, readSnapshot } from "../../intent/format";
import type { Files, Shell } from "../ports";

const OLD_DIR = "intents";

/** dir: 지금 사본 폴더. keep: 일터에 쓰지 말라는 세션이면 걷지 않고 찾은 것만 돌려준다 */
export async function removeOldCopies(shell: Shell, files: Pick<Files, "read" | "remove">, dir: string, keep = false): Promise<string[]> {
  // git이 추적하지 않는 것만 묻는다(링크 폴더는 따라가지 않는다). 저장소가 아니면 할 것이 없다
  const r = await shell.run("git", ["ls-files", "--others", "-z", "--", `${OLD_DIR}/`]);
  if (!r.ok) return [];
  const found = r.out.split("\0").filter((path) => {
    if (!path.startsWith(`${OLD_DIR}/`) || !path.endsWith(".md")) return false;
    const text = files.read(path);
    return text !== null && !!readSnapshot(text)?.print && !handEdited(text) && files.read(`${dir}/${path.slice(OLD_DIR.length + 1)}`) !== null;
  });
  if (!keep) for (const path of found) files.remove(path);
  return found;
}
