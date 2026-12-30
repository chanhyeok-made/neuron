/**
 * 검사 바닥의 저장소 어댑터(git): 일터 파일·기준 판·바뀐 경로를 git에서 읽는다.
 * 기준 판은 합치려는 가지와의 갈래 커밋이다. 고르는 차례: NEURON_FLOOR_BASE(ref) → CI가 준 PR(GITHUB_BASE_REF) →
 * origin/HEAD·origin/main·origin/master. 갈래를 못 찾으면(얕은 받기) 그 가지 끝, 원격 가지가 없으면 마지막 커밋(HEAD), 커밋이 없으면 기준 판이 없다.
 * PR에서 받은 것이 합침 커밋이면(GitHub의 pull_request는 refs/pull/N/merge를 받는다) 첫 부모가 곧 합칠 가지의 끝이라 그것을 기준 판으로 쓴다:
 * 열쇠도 받아 오기도 없이 fetch-depth 2면 되고(persist-credentials: false여도), 받아 온 가지 끝이 합침 커밋을 지은 때보다 새것이라 늘지 않은 PR이 막히는 틈도 없다(대화 6acab81bf5fe73a1955b 차례 2).
 * 합침 커밋이 아니거나 부모를 받지 않았으면(fetch-depth 1) 그 가지 끝만 받아 오고, 못 받으면 짐작하지 않고 던진다
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { FloorMemo, FloorPasses, FloorRepo, FloorTree } from "../ports";

const BIG = 256 * 1024 * 1024;
const git = (root: string, args: readonly string[], input?: string): string => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: BIG, stdio: ["pipe", "pipe", "pipe"], ...(input !== undefined ? { input } : {}) });
const tryGit = (root: string, args: readonly string[]): string | null => { try { return git(root, args).trim(); } catch { return null; } };
const nul = (s: string) => s.split("\0").filter(Boolean);
const isFile = (p: string) => { try { return statSync(p).isFile(); } catch { return false; } };

/** 저장소 뿌리(git이 아니면 던진다: 견줄 판도 바뀐 경로도 없다) */
export function gitRootOf(dir: string): string {
  const r = tryGit(dir, ["rev-parse", "--show-toplevel"]);
  if (!r) throw new Error(`${dir}는 git 저장소가 아니에요: 검사 바닥은 기준 판과 바뀐 경로를 git에서 읽어요`);
  return r;
}

/** 커밋 한 판의 파일: cat-file --batch로 한 번에 읽는다 */
function commitTree(root: string, sha: string): FloorTree {
  let list: string[] | null = null;
  return {
    files: () => (list ??= nul(git(root, ["ls-tree", "-r", "--name-only", "-z", sha]))),
    read(paths) {
      const out = new Map<string, string>();
      if (!paths.length) return out;
      const buf = execFileSync("git", ["cat-file", "--batch"], { cwd: root, maxBuffer: BIG, input: paths.map((p) => `${sha}:${p}`).join("\n") + "\n" });
      let at = 0;
      for (const p of paths) {
        const nl = buf.indexOf(10, at);
        const head = buf.subarray(at, nl).toString("utf8");
        at = nl + 1;
        const m = /^\S+ (\S+) (\d+)$/.exec(head);
        if (!m) continue; // missing
        const size = Number(m[2]);
        if (m[1] === "blob") out.set(p, buf.subarray(at, at + size).toString("utf8"));
        at += size + 1;
      }
      return out;
    },
  };
}

export function gitFloorRepo(root: string, env: Readonly<Record<string, string | undefined>>): FloorRepo {
  const head = tryGit(root, ["rev-parse", "--verify", "-q", "HEAD^{commit}"]);
  const resolve = (ref: string) => tryGit(root, ["rev-parse", "--verify", "-q", `${ref}^{commit}`]);
  const pick = (): { ref: string; sha: string; exact?: boolean } | null => {
    const asked = env.NEURON_FLOOR_BASE?.trim();
    if (asked) { const sha = resolve(asked); if (!sha) throw new Error(`NEURON_FLOOR_BASE(${asked})가 커밋이 아니에요`); return { ref: asked, sha }; }
    const pr = env.GITHUB_BASE_REF?.trim();
    if (pr) {
      // 합침 커밋의 첫 부모(둘째 부모가 있어야 합침 커밋이다): 그대로 기준 판(갈래를 다시 찾지 않는다)
      const first = resolve("HEAD^1");
      if (first && resolve("HEAD^2")) return { ref: `PR 합침 커밋의 첫 부모(${pr} 끝)`, sha: first, exact: true };
      const ref = `origin/${pr}`;
      if (!resolve(ref)) tryGit(root, ["fetch", "--no-tags", "--depth=1", "origin", `+refs/heads/${pr}:refs/remotes/origin/${pr}`]);
      const sha = resolve(ref);
      if (!sha) throw new Error(`PR의 기준 가지 ${ref}를 받지 못했어요(git fetch origin ${pr}). checkout에 fetch-depth: 2를 주면 합침 커밋의 첫 부모를 열쇠 없이 기준 판으로 써요`);
      return { ref, sha };
    }
    for (const ref of ["origin/HEAD", "origin/main", "origin/master"]) { const sha = resolve(ref); if (sha) return { ref, sha }; }
    return null;
  };
  const files = () => nul(git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])).filter((p) => isFile(join(root, p)));
  let work: string[] | null = null;
  return {
    head: () => head,
    work: {
      files: () => (work ??= files()),
      read(paths) { const m = new Map<string, string>(); for (const p of paths) { const f = join(root, p); if (isFile(f)) m.set(p, readFileSync(f, "utf8")); } return m; },
      digest(paths) { const m = new Map<string, string>(); for (const p of paths) { const f = join(root, p); if (isFile(f)) m.set(p, createHash("sha1").update(readFileSync(f)).digest("hex")); } return m; },
      present: (p) => existsSync(join(root, p)),
    },
    base() {
      if (!head) return { none: "커밋이 아직 없어요" };
      const got = pick();
      if (!got) return { sha: head, how: "원격 가지가 없어 마지막 커밋(HEAD)", tree: commitTree(root, head) };
      if (got.exact) return { sha: got.sha, how: got.ref, tree: commitTree(root, got.sha) };
      const mb = tryGit(root, ["merge-base", "HEAD", got.sha]);
      return mb ? { sha: mb, how: `${got.ref}와의 갈래`, tree: commitTree(root, mb) } : { sha: got.sha, how: `${got.ref} 끝(갈래를 못 찾음: 얕은 받기)`, tree: commitTree(root, got.sha) };
    },
    changed(base) {
      if (!base) return files();
      const tracked = nul(git(root, ["diff", "--name-only", "--no-renames", "-z", base, "--"]));
      const untracked = nul(git(root, ["ls-files", "-z", "--others", "--exclude-standard"]));
      return [...new Set([...tracked, ...untracked])].sort();
    },
  };
}

/** 나눠 적은 통과를 두는 날: 마지막으로 쓰인 뒤 이만큼 지나면 다음에 적을 때 걷는다 */
const SHARED_KEEP_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * 통과 기록: 일터마다 git 폴더 안의 파일 하나(커밋되지 않고, 일터를 지우면 함께 사라지는 버려도 되는 캐시)와,
 * 일터끼리 나누는 통과(공용 git 폴더의 neuron-floor-passes/<지문>, 지문 하나가 빈 파일 하나라 같이 적어도 덮지 않는다)
 */
export function gitFloorPasses(root: string): FloorPasses {
  const rel = tryGit(root, ["rev-parse", "--git-path", "neuron-floor-passes.json"]);
  const file = rel ? (isAbsolute(rel) ? rel : join(root, rel)) : join(root, ".git", "neuron-floor-passes.json");
  const common = tryGit(root, ["rev-parse", "--git-common-dir"]);
  const pool = common ? join(isAbsolute(common) ? common : join(root, common), "neuron-floor-passes") : null;
  const read = (): Record<string, FloorMemo> => {
    if (!existsSync(file)) return {};
    try {
      const j = JSON.parse(readFileSync(file, "utf8")) as { v?: number; passes?: Record<string, string>; checks?: Record<string, FloorMemo> };
      // 판 1(통과 지문만)도 읽는다: 새 판을 받은 일터가 지난 통과를 잃지 않게
      if (j.v === 1 && j.passes) return Object.fromEntries(Object.entries(j.passes).map(([id, key]) => [id, { key }]));
      return j.v === 2 && j.checks ? j.checks : {};
    } catch { return {}; }
  };
  return {
    read,
    put(id, memo) {
      const checks = read();
      if (memo) checks[id] = memo; else delete checks[id];
      // 다른 데 써서 옮긴다: 끊겨도 반쯤 쓴 파일이 남지 않게
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, `${JSON.stringify({ v: 2, checks }, null, 2)}\n`);
      renameSync(tmp, file);
    },
    shared: (key) => pool !== null && existsSync(join(pool, key)),
    share(key) {
      if (!pool) return;
      mkdirSync(pool, { recursive: true });
      const f = join(pool, key), now = Date.now();
      if (existsSync(f)) utimesSync(f, new Date(now), new Date(now)); else writeFileSync(f, "");
      for (const n of readdirSync(pool)) { const p = join(pool, n); const s = statSync(p, { throwIfNoEntry: false }); if (s && now - s.mtimeMs > SHARED_KEEP_MS) rmSync(p, { force: true }); }
    },
    hash: (input) => createHash("sha256").update(input).digest("hex"),
  };
}

