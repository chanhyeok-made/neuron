/**
 * 자리 밖 파일 하나를 링크를 따라가지 않고 읽고 쓴다. 가두기 밖에서 도는 준비가 쓰는 길이라, 세션이 그 파일이나 그 폴더를 링크로 바꿔 두면 다른 파일을 고치게 된다
 * @intent principle:code.checked-at-boundary@1
 */
import { closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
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
    withFile(path, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC, (fd) => writeFileSync(fd, text));
  },
};
