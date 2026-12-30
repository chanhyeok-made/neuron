/**
 * 검사 바닥을 진짜 git 저장소에서: 원격(맨 저장소)과 받은 일터를 두고 옛 어긋남은 그대로 두며, 늘면 막고, 줄여 합치면 다음 기준선이 낮아지고, 같은 입력은 다시 돌지 않는다
 * @intent principle:meta.check-over-memory@2 principle:data.facts-only@3 principle:code.decisive-checks@1
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { FloorDecl } from "../contract";
import { runFloor } from "../use-cases/floor";
import { gitFloorPasses, gitFloorRepo } from "./git";
import { shellFloorRunner } from "./shell";

const top = mkdtempSync(join(tmpdir(), "neuron-floor-"));
afterAll(() => rmSync(top, { recursive: true, force: true }));
const ENV = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_NOSYSTEM: "1", HOME: top };
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...ENV }, stdio: ["ignore", "pipe", "pipe"] }).trim();
const skip = (n: string) => ["it", `.skip("${n}", () => {});`].join("");
const marked = (n: string) => `// skip: #7 서버가 없어요\n${skip(n)}`;
const decl: FloorDecl = {
  checks: {
    "skip-needs-issue": { count: { files: ["src/**/*.test.ts"], pattern: "^\\s*it\\.skip\\(", unlessAbove: "//\\s*skip:\\s*#\\d+\\s+\\S" }, why: "건너뛴 시험은 지키던 것을 조용히 놓아요", link: "https://example.com/rule", instead: "윗줄에 `// skip: #이슈 까닭`을 달아요" },
    docs: { run: "test -f docs/a.md", paths: ["docs/**"] },
  },
};

const origin = join(top, "origin.git"), work = join(top, "work");
git(top, "init", "-q", "--bare", "-b", "main", origin);
git(top, "clone", "-q", origin, work);
const put = (rel: string, text: string) => { mkdirSync(join(work, rel, ".."), { recursive: true }); writeFileSync(join(work, rel), text); };
const floor = (o: { ci?: boolean } = {}) => runFloor(decl, { repo: gitFloorRepo(work, {}), runner: shellFloorRunner(work, () => {}), passes: gitFloorPasses(work) }, { ...o, always: ["neuron.config.ts"] });

describe("검사 바닥(진짜 git)", () => {
  it("옛 어긋남은 기준선으로 두고, 늘면 막고, 줄면 통과하고, 같은 입력은 다시 돌지 않는다", async () => {
    // main: 까닭 없이 건너뛴 시험 하나(옛 것)
    put("src/a.test.ts", [skip("옛것"), "", "it(\"돈다\", () => {});"].join("\n"));
    put("docs/a.md", "글");
    git(work, "add", "-A"); git(work, "commit", "-qm", "base"); git(work, "push", "-q", "origin", "main");
    git(work, "remote", "set-head", "origin", "main");
    git(work, "checkout", "-qb", "feat");

    const quiet = await floor();
    expect(quiet.ok).toBe(true);
    expect(quiet.results.map((r) => r.kind)).toEqual(["untouched", "untouched"]);

    // 하나 더 건너뛰면(커밋 전, 새 파일도) 막고 그 자리에서 까닭·근거·대신과 자리를 보인다
    put("src/b.test.ts", skip("새것"));
    const grew = await floor();
    expect(grew.ok).toBe(false);
    expect(grew.text).toContain("🔴 skip-needs-issue: 어긋남이 기준선 1개에서 2개로 늘었어요");
    expect(grew.text).toContain("  왜: 건너뛴 시험은 지키던 것을 조용히 놓아요\n  근거: https://example.com/rule\n  대신: 윗줄에 `// skip: #이슈 까닭`을 달아요");
    expect(grew.text).toContain("    src/b.test.ts:1");
    expect(grew.text).toContain("origin/HEAD와의 갈래");

    // 까닭을 달면 세지 않는다(같은 수: 통과)
    put("src/b.test.ts", marked("새것"));
    expect((await floor()).ok).toBe(true);

    // 옛 것까지 고치면 줄었다고 알리고, 같은 입력의 두 번째는 다시 돌지 않는다
    put("src/a.test.ts", "it(\"돈다\", () => {});");
    const lowered = await floor();
    expect(lowered.text).toContain("기준선 1개에서 줄었어요");
    const again = await floor();
    expect(again.results.find((r) => r.id === "skip-needs-issue")?.kind).toBe("cached");
    // CI는 기록을 보지 않고 모두 돈다
    const ci = await floor({ ci: true });
    expect(ci.results.map((r) => r.kind)).toEqual(["count", "run"]);

    // 합치면 그 판이 다음 기준선이다: 손으로 적은 기준선이 없어 올릴 길이 없다
    git(work, "add", "-A"); git(work, "commit", "-qm", "lower"); git(work, "push", "-q", "origin", "feat:main"); git(work, "fetch", "-q", "origin");
    git(work, "checkout", "-qb", "next", "origin/main");
    put("src/c.test.ts", skip("다시"));
    const next = await floor();
    expect(next.ok).toBe(false);
    expect(next.text).toContain("기준선 0개에서 1개로 늘었어요");
  });

  it("돌리는 검사는 닿는 경로가 바뀔 때만 돌고, 실패하면 막는다", async () => {
    rmSync(join(work, "src/c.test.ts"));
    rmSync(join(work, "docs/a.md"));
    const r = await floor();
    expect(r.results.map((x) => [x.id, x.kind])).toEqual([["skip-needs-issue", "untouched"], ["docs", "run"]]);
    expect(r.ok).toBe(false);
    expect(r.text).toContain("🔴 docs: `test -f docs/a.md`가 1로 끝났어요");
  });

  it("통과 기록은 커밋되지 않는 git 폴더 안에 둔다", () => {
    expect(existsSync(join(work, ".git", "neuron-floor-passes.json"))).toBe(true);
    expect(git(work, "status", "--porcelain")).not.toContain("neuron-floor");
  });

  it("PR에서 받은 것이 합침 커밋이면 첫 부모를 기준 판으로 쓴다: 열쇠도 받아 오기도 없이(fetch-depth 2, persist-credentials: false)", async () => {
    // GitHub의 pull_request처럼: 합칠 가지(main) 위에 PR 머리를 합친 커밋을 지어, 원격 없이 얕게(부모까지만) 받는다
    const pr = join(top, "pr"), shallow = join(top, "shallow");
    git(top, "clone", "-q", origin, pr);
    git(pr, "checkout", "-qb", "pr-head");
    mkdirSync(join(pr, "src"), { recursive: true });
    writeFileSync(join(pr, "src", "d.test.ts"), skip("PR이 더한 것"));
    git(pr, "add", "-A"); git(pr, "commit", "-qm", "pr head");
    git(pr, "checkout", "-q", "main"); git(pr, "merge", "-q", "--no-ff", "-m", "Merge pr-head into main", "pr-head");
    git(top, "clone", "-q", "--no-local", "--depth=2", `file://${pr}`, shallow);
    git(shallow, "remote", "remove", "origin"); // 받아 올 길이 없다: 첫 부모를 못 쓰면 실패해야 한다
    const repo = gitFloorRepo(shallow, { GITHUB_BASE_REF: "main" });
    const base = repo.base();
    expect("sha" in base && base.how).toBe("PR 합침 커밋의 첫 부모(main 끝)");
    expect("sha" in base && base.sha).toBe(git(shallow, "rev-parse", "HEAD^1"));
    expect(repo.changed("sha" in base ? base.sha : null)).toEqual(["src/d.test.ts"]);
    const r = await runFloor(decl, { repo, runner: shellFloorRunner(shallow, () => {}), passes: gitFloorPasses(shallow) }, { ci: true });
    expect(r.text).toContain("어긋남이 기준선 0개에서 1개로 늘었어요");
    // 부모를 받지 않았으면(fetch-depth 1) 받아 오려다 못 받으면 짐작하지 않고 멈추고, 고치는 길(fetch-depth: 2)을 알린다
    const one = join(top, "one");
    git(top, "clone", "-q", "--no-local", "--depth=1", `file://${pr}`, one);
    git(one, "remote", "remove", "origin");
    expect(() => gitFloorRepo(one, { GITHUB_BASE_REF: "main" }).base()).toThrow("fetch-depth: 2");
  });

  it("기준 판을 고를 수 없으면 짐작하지 않고 멈춘다", () => {
    expect(() => gitFloorRepo(work, { NEURON_FLOOR_BASE: "없는가지" }).base()).toThrow("NEURON_FLOOR_BASE(없는가지)가 커밋이 아니에요");
  });
  it("통과는 공용 git 폴더로 다른 일터와 나누고, 오래 안 쓴 것은 다음에 적을 때 걷는다", () => {
    const other = join(top, "other"), a = "a".repeat(64), b = "b".repeat(64);
    git(work, "worktree", "add", "-q", "--detach", other);
    const mine = gitFloorPasses(work), theirs = gitFloorPasses(other);
    mine.share(a);
    expect([theirs.shared(a), theirs.shared(b)]).toEqual([true, false]);
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
    utimesSync(join(work, ".git", "neuron-floor-passes", a), old, old);
    theirs.share(b);
    expect([mine.shared(a), mine.shared(b)]).toEqual([false, true]);
  });
});
