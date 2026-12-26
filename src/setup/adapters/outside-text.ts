/**
 * 자리 밖 파일 하나를 링크를 따라가지 않고 읽고 쓴다. 가두기 밖에서 도는 준비가 쓰는 길이라, 세션이 그 파일이나 그 폴더를 링크로 바꿔 두면 다른 파일을 고치게 된다
 * 쓰기는 옆에 다 쓴 뒤 한 번에 바꿔 끼운다: 작업 트리 여럿의 준비가 같은 파일을 함께 쓰므로, 비우고 쓰는 사이를 다른 준비가 읽으면 있던 줄을 잃는다
 * @intent principle:code.checked-at-boundary@1 principle:data.no-loss@1
 */
import { randomUUID } from "node:crypto";
import { closeSync, constants, fchmodSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { OutsideText } from "../ports";

const linked = (path: string) => Object.assign(new Error(`링크예요: ${path}`), { code: "ELOOP" });
const plainDir = (path: string) => { if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw linked(path); };
const withFile = <T>(path: string, flags: number, run: (fd: number) => T): T => {
  plainDir(dirname(path));
  const fd = openSync(path, flags | constants.O_NOFOLLOW, 0o644);
  try { return run(fd); } finally { closeSync(fd); }
};

export const outsideText: OutsideText = {
  read(path) {
    try { return withFile(path, constants.O_RDONLY, (fd) => readFileSync(fd, "utf8")); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
  },
  write(path, text) {
    mkdirSync(dirname(path), { recursive: true });
    const had = lstatSync(path, { throwIfNoEntry: false });
    if (had?.isSymbolicLink()) throw linked(path);
    const next = `${path}.${randomUUID()}`;
    try {
      withFile(next, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, (fd) => { if (had) fchmodSync(fd, had.mode & 0o777); writeFileSync(fd, text); });
      renameSync(next, path);
    } catch (e) { rmSync(next, { force: true }); throw e; }
  },
};
