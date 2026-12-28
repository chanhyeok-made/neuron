/**
 * 쓰임새: 예전에 커밋했던 세션 파일을 git에서 뺀다(파일은 자리에 그대로). 0.189.0부터 지시 글·훅·입구·의도 사본은 세울 때 원천에서 만들고 .gitignore에 두는데,
 * .gitignore는 이미 커밋한 파일을 빼지 않는다: 이식한 저장소가 옛 사본을 계속 커밋하면 하네스가 낡은 글을 읽는다. apply가 이것까지 해서 맞추기 PR 하나로 옮겨진다
 * @intent rule:neuron.fix-generator@1 rule:neuron.checks-guard@1
 */
import type { Shell } from "../ports";

export type UntrackResult = { ok: true; files: string[] } | { ok: false; error: string };

/** paths: 세션 자리(파일이나 "/"로 끝나는 폴더). git 저장소가 아니면 할 것이 없다 */
export async function untrackSessionFiles(shell: Shell, paths: readonly string[]): Promise<UntrackResult> {
  if (!paths.length) return { ok: true, files: [] };
  const ls = await shell.run("git", ["ls-files", "-z", "--", ...paths]);
  if (!ls.ok) return { ok: true, files: [] };
  const files = ls.out.split("\0").map((f) => f.trim()).filter(Boolean);
  if (!files.length) return { ok: true, files: [] };
  const rm = await shell.run("git", ["rm", "--cached", "-q", "--", ...files]);
  return rm.ok ? { ok: true, files } : { ok: false, error: rm.out.trim() };
}
