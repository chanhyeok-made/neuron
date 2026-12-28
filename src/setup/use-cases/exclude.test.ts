/** 선언 없는 자리의 세운 파일을 저장소의 exclude에 적는다(진짜 git) @intent rule:neuron.one-click@1 */
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { outsideText as text } from "../adapters/outside-text";
import { processShell } from "../adapters/process";
import { excludeSessionFiles } from "./exclude";

const git = (dir: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, encoding: "utf8" });
const repo = () => {
  const dir = mkdtempSync(join(tmpdir(), "exclude-"));
  git(dir, "init", "-q");
  writeFileSync(join(dir, "a.txt"), "a");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "a");
  return dir;
};

describe("세운 파일을 git에서 가리기", () => {
  it("작업 트리의 아래 폴더 자리에서도 세운 파일이 git status에 나오지 않고, 다시 불러도 한 번만 적는다", async () => {
    const wt = join(mkdtempSync(join(tmpdir(), "exclude-wt-")), "w");
    git(repo(), "worktree", "add", "-q", wt);
    const place = join(wt, "sub");
    mkdirSync(join(place, ".neuron"), { recursive: true });
    writeFileSync(join(place, ".neuron", "agent.mjs"), "x");
    writeFileSync(join(place, "mine.txt"), "x");
    expect(await excludeSessionFiles(processShell(place), text, [".neuron/"])).toEqual({ ok: true, wrote: true });
    expect(git(wt, "status", "--porcelain", "--untracked-files=all")).toBe("?? sub/mine.txt\n");
    expect(await excludeSessionFiles(processShell(place), text, [".neuron/"])).toEqual({ ok: true, wrote: false });
  });
  it("git 저장소가 아니면 아무것도 하지 않고, 쓰지 못하면 까닭을 돌려준다", async () => {
    expect(await excludeSessionFiles(processShell(mkdtempSync(join(tmpdir(), "exclude-no-"))), text, [".neuron/"])).toEqual({ ok: true, wrote: false });
    const r = await excludeSessionFiles(processShell(repo()), { read: text.read, write: () => { throw Object.assign(new Error("x"), { code: "EPERM" }); } }, [".neuron/"]);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("EPERM") });
  });
  it("exclude나 그 폴더가 링크면 따라가 쓰지 않는다(가두기 밖 준비가 남의 파일을 고치지 않게)", async () => {
    const dir = repo(), info = join(dir, ".git", "info"), away = mkdtempSync(join(tmpdir(), "exclude-away-"));
    rmSync(join(info, "exclude"), { force: true });
    symlinkSync(join(away, "new"), join(info, "exclude"));
    expect(await excludeSessionFiles(processShell(dir), text, [".neuron/"])).toMatchObject({ ok: false, error: expect.stringContaining("ELOOP") });
    expect(existsSync(join(away, "new"))).toBe(false);
    rmSync(join(info, "exclude"));
    writeFileSync(join(info, "exclude"), "had\n");
    renameSync(info, join(away, "info"));
    symlinkSync(join(away, "info"), info);
    expect(await excludeSessionFiles(processShell(dir), text, [".neuron/"])).toMatchObject({ ok: false, error: expect.stringContaining("ELOOP") });
    expect(readFileSync(join(away, "info", "exclude"), "utf8")).toBe("had\n");
  });
  it("다른 준비가 읽는 도중에 써도 읽던 쪽은 있던 글을 끝까지 받고, 옆 파일을 남기지 않는다", async () => {
    const dir = repo(), info = join(dir, ".git", "info");
    writeFileSync(join(info, "exclude"), "had\n");
    const reader = openSync(join(info, "exclude"), "r");
    expect(await excludeSessionFiles(processShell(dir), text, [".neuron/"])).toEqual({ ok: true, wrote: true });
    expect(readFileSync(reader, "utf8")).toBe("had\n");
    closeSync(reader);
    expect(readFileSync(join(info, "exclude"), "utf8")).toBe("had\n/.neuron/\n");
    expect(readdirSync(info)).toEqual(["exclude"]);
  });
});
