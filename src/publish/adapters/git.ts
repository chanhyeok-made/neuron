/**
 * 공개 저장소에 넣기의 git 어댑터: 일터 저장소를 건드리지 않고 잠깐 쓰는 빈 git 폴더(GIT_DIR) 하나에서 트리를 짓고 커밋해 민다.
 * 꺼낸 폴더 안의 .git은 싣지 않고(git이 늘 뺀다), 실행 비트(100755)는 그대로 싣는다. 대상은 git이 받는 주소 무엇이든(로컬 경로 포함), 자격은 git 자신의 것(credential helper·GIT_ASKPASS)으로 받고 인자로 받지 않는다.
 * 커밋 글쓴이는 받은 이름만 쓴다(이 기계의 user.name·서명 설정이 끼지 않게 커밋 때는 전역·시스템 설정을 읽지 않는다). 밀기는 전역 설정(인증·주소 바꾸기)을 그대로 쓴다
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Entry, TargetHead } from "../domain";
import { type PublishGit, type PublishSource, PushRejected } from "../ports";

/** 글에 찍힌 주소의 자격(`user:token@`)을 가린다 */
export const redact = (text: string): string => text.replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, "$1***@");

export function gitPublisher(): PublishGit & { close(): void } {
  const gitDir = mkdtempSync(join(tmpdir(), "publish-"));
  const run = (args: readonly string[], env: NodeJS.ProcessEnv = {}, cwd?: string, input?: string): string =>
    execFileSync("git", args, { cwd, input, encoding: "utf8", stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"], env: { ...process.env, GIT_DIR: gitDir, ...env } }).trim();
  // 맨 위 항목: `<mode> <type> <sha>\t<name>`(이름은 -z로 받아 따옴표가 끼지 않게)
  const entries = (tree: string): Entry[] => run(["ls-tree", "-z", tree]).split("\0").filter(Boolean).map((l) => {
    const m = /^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(l);
    if (!m) throw new Error(`트리 줄을 읽지 못했어요: ${JSON.stringify(l)}`);
    return { mode: m[1]!, type: m[2]!, sha: m[3]!, name: m[4]! };
  });
  run(["init", "-q", "--bare"]);
  // 받기가 뒤에서 거두기(gc·maintenance)를 띄우면 지우는 동안 파일을 써서 폴더 지우기가 깨진다
  run(["config", "gc.auto", "0"]);
  run(["config", "maintenance.auto", "false"]);
  const isolated = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  return {
    entriesOf(dir) {
      const env = { ...isolated, GIT_WORK_TREE: dir, GIT_INDEX_FILE: join(gitDir, "publish-index") };
      run(["add", "-A", "-f", "."], env, dir);
      return entries(run(["write-tree"], env));
    },
    treeOf(list) {
      return run(["mktree", "-z"], {}, undefined, list.map((e) => `${e.mode} ${e.type} ${e.sha}\t${e.name}\0`).join(""));
    },
    headOf(target, branch): TargetHead {
      const ref = `refs/heads/${branch}`;
      const line = run(["ls-remote", target, ref]);
      if (!line) return { none: true };
      run(["fetch", "-q", "--no-tags", "--depth=1", target, `+${ref}:refs/remotes/target/${branch}`]);
      const sha = run(["rev-parse", `refs/remotes/target/${branch}`]);
      const tree = run(["rev-parse", `${sha}^{tree}`]);
      return { sha, tree, message: run(["log", "-1", "--format=%B", sha]), entries: entries(tree) };
    },
    commit(tree, parent, message, as) {
      const who = { GIT_AUTHOR_NAME: as.name, GIT_AUTHOR_EMAIL: as.email, GIT_COMMITTER_NAME: as.name, GIT_COMMITTER_EMAIL: as.email };
      return run(["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", message], { ...isolated, ...who });
    },
    push(target, commit, branch) {
      try { run(["push", "-q", target, `${commit}:refs/heads/${branch}`]); } catch (e) {
        const err = String((e as { stderr?: unknown }).stderr ?? "");
        if (/\[rejected\]|non-fast-forward|fetch first/.test(err)) throw new PushRejected(redact(err.trim()));
        throw e;
      }
    },
    close() { rmSync(gitDir, { recursive: true, force: true, maxRetries: 3 }); },
  };
}

/** 원본 저장소(repo 폴더)의 조상 관계. 커밋이 없으면 unknown */
export function gitSource(repo: string): PublishSource {
  const has = (sha: string) => { try { execFileSync("git", ["cat-file", "-e", `${sha}^{commit}`], { cwd: repo, stdio: "ignore" }); return true; } catch { return false; } };
  return {
    isAncestor(older, newer) {
      if (!has(older) || !has(newer)) return "unknown";
      try { execFileSync("git", ["merge-base", "--is-ancestor", older, newer], { cwd: repo, stdio: "ignore" }); return true; } catch (e) { if ((e as { status?: number }).status === 1) return false; throw e; }
    },
  };
}
