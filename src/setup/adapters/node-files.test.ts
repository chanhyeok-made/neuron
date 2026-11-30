/** 파일 포트는 자리(와 더 받은 폴더) 안에서만 읽고 쓴다: 링크로 밖을 가리키면 멈춘다 @intent principle:data.fail-loudly@1 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { nodeFiles } from "./node-files";

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("파일 포트의 울타리", () => {
  it("자리 안은 그대로 읽고 쓰고, 링크로 밖을 가리키면 읽기·쓰기·지우기를 멈추고 목록에서 뺀다", () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), "dna-files-")));
    made.push(home);
    const root = join(home, "repo"), out = join(home, "secret");
    mkdirSync(join(root, "in"), { recursive: true });
    mkdirSync(out);
    writeFileSync(join(out, "key"), "k");
    writeFileSync(join(root, "a.md"), "a");
    symlinkSync(join(root, "a.md"), join(root, "same.md"));
    symlinkSync(join(out, "key"), join(root, "AGENTS.md"));
    symlinkSync(out, join(root, "in", "dir"));
    const f = nodeFiles(root);
    f.write("in/new.txt", "n");
    expect([f.read("in/new.txt"), f.read("same.md"), f.read("none")]).toEqual(["n", "a", null]);
    expect(() => f.read("AGENTS.md")).toThrow("자리 밖");
    expect(() => f.write("in/dir/x", "x")).toThrow("자리 밖");
    expect(() => f.write("../secret/y", "y")).toThrow("자리 밖");
    expect(() => f.remove("AGENTS.md")).toThrow("자리 밖");
    expect([existsSync(join(out, "x")), existsSync(join(out, "y")), readFileSync(join(out, "key"), "utf8")]).toEqual([false, false, "k"]);
    expect(f.list(".")).toEqual(["a.md", "in/new.txt", "same.md"]);
    // 더 받은 폴더(세션 폴더) 안은 된다
    nodeFiles(root, [home]).write("../secret/z", "z");
    expect(readFileSync(join(out, "z"), "utf8")).toBe("z");
  });

  it("목록은 일터 안의 어떤 파일 상태에도 멈추지 않고 읽어도 되는 보통 파일만 낸다: 끊긴 링크·읽을 수 없는 파일·열 수 없는 폴더·FIFO·위 폴더로 도는 링크를 뺀다(read는 그대로 크게 실패한다)", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "dna-files-")));
    made.push(root);
    // 헤드리스 Chrome이 일터 안 프로필에 남기는 끊긴 링크(전화 대화 de7767ad0938190dc174 차례 1)
    mkdirSync(join(root, ".mock", "chrome"), { recursive: true });
    symlinkSync("157.0.8103.51:1", join(root, ".mock", "chrome", "RunningChromeVersion"));
    writeFileSync(join(root, "a.md"), "a");
    writeFileSync(join(root, "locked.md"), "x");
    chmodSync(join(root, "locked.md"), 0o000);
    mkdirSync(join(root, "shut"));
    writeFileSync(join(root, "shut", "b.md"), "b");
    chmodSync(join(root, "shut"), 0o000);
    // 읽으면 멈추는 FIFO(소켓·장치처럼 보통 파일이 아닌 것), 위 폴더로 도는 링크, 자리 안의 다른 폴더를 가리키는 링크(그대로 걷는다)
    execFileSync("mkfifo", [join(root, ".mock", "chrome", "pipe")]);
    symlinkSync("..", join(root, ".mock", "chrome", "loop"));
    mkdirSync(join(root, "in"));
    writeFileSync(join(root, "in", "c.md"), "c");
    symlinkSync(join(root, "in"), join(root, ".mock", "in-link"));
    try {
      const f = nodeFiles(root);
      expect(f.list(".")).toEqual([".mock/in-link/c.md", "a.md", "in/c.md"]);
      expect(f.list(".mock")).toEqual([".mock/in-link/c.md"]);
      expect(() => f.read("locked.md")).toThrow();
      expect(f.read(".mock/chrome/RunningChromeVersion")).toBeNull();
    } finally {
      chmodSync(join(root, "locked.md"), 0o644);
      chmodSync(join(root, "shut"), 0o755);
    }
  });
});
