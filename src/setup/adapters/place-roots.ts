/** 실제 등록은 존재하는 디렉터리. 없어진 후보는 정규 경로를 보존해 처분과 맞댄다.
 * @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1
 */
import { lstatSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";
export function canonicalPlaceRoot(root: string, required: boolean): string {
  if (!isAbsolute(root) || normalize(root) !== root) throw new Error(`정규 절대 root가 필요해요: ${root}`);
  try {
    const real = realpathSync(root);
    if (!statSync(real).isDirectory()) throw new Error(`root가 디렉터리가 아니에요: ${root}`);
    return real;
  } catch (e) {
    if (required || (e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  // 사라진 후보의 상위 symlink까지 푼다. 끊어진 링크·권한 실패는 삭제로 추측하지 않는다.
  let head = root;
  const tail: string[] = [];
  for (;;) {
    try {
      lstatSync(head);
      return join(realpathSync(head), ...tail.reverse());
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      try { if (lstatSync(head).isSymbolicLink()) throw new Error(`끊어진 root 링크예요: ${head}`); } catch (x) { if ((x as NodeJS.ErrnoException).code !== "ENOENT") throw x; }
      const up = dirname(head);
      if (up === head) throw e;
      tail.push(basename(head)); head = up;
    }
  }
}
