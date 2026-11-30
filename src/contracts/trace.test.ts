/** 커밋에 남긴 일감 연결과 남의 훅 보존을 실제 Git으로 확인한다. @intent principle:meta.worklog@3 principle:code.tests-earn-place@1 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TRACE_TRAILER, traceHookPlan, traceHookText, traceOfCommitShell } from "./trace";

describe("일감 추적 커밋 훅", () => {
  it("없으면 세우고, 같으면 두고, dna 표시가 있는 옛 글은 새로, 남의 훅은 건드리지 않는다", () => {
    const want = traceHookText();
    expect(traceHookPlan(null, want)).toBe("write");
    expect(traceHookPlan(want, want)).toBe("same");
    expect(traceHookPlan("#!/bin/sh\n# dna-trace-hook: 옛 판\n", want)).toBe("write");
    expect(traceHookPlan("#!/bin/sh\nnpx lint-staged\n", want)).toBe("foreign");
  });
  it("실제 git: DNA_TRACE가 있으면 커밋 끝줄로 붙고(같은 줄은 바꾸고), 없으면 그대로, CI 셸이 그 값을 읽는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-trace-"));
    const git = (args: string[], env: Record<string, string> = {}) => execFileSync("git", args, { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: dir, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", ...env } });
    git(["init", "-q"]);
    const hooks = mkdtempSync(join(tmpdir(), "dna-trace-hooks-"));
    git(["config", "core.hooksPath", hooks]);
    const hook = join(hooks, "prepare-commit-msg");
    writeFileSync(hook, traceHookText());
    chmodSync(hook, 0o755);
    const read = () => execFileSync("sh", ["-c", traceOfCommitShell("HEAD")], { cwd: dir, encoding: "utf8" }).trim();
    git(["commit", "-q", "--allow-empty", "-m", "하나"], { DNA_TRACE: "job1:run7" });
    expect(read()).toBe("job1:run7");
    expect(git(["log", "-1", "--format=%B"])).toContain(`${TRACE_TRAILER}: job1:run7`);
    git(["commit", "-q", "--amend", "--allow-empty", "--no-edit"], { DNA_TRACE: "job2:run8" });
    expect(git(["log", "-1", "--format=%B"]).match(new RegExp(TRACE_TRAILER, "g"))).toHaveLength(1);
    expect(read()).toBe("job2:run8");
    git(["commit", "-q", "--allow-empty", "-m", "둘"]);
    expect(read()).toBe("");
  });
});
