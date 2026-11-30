/**
 * for 목록에 명령 바꿈을 바로 쓰지 않는다(목록 받기의 실패가 빈 목록·초록이 된다, 리뷰 F1)
 * @intent principle:meta.check-over-memory@2
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loopsOverCommand } from "./shell-loops";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe("for 목록에 명령 바꿈을 바로 쓰지 않는다", () => {
  it("판정: 명령 바꿈 목록만 잡고, 변수 목록과 주석은 보지 않는다", () => {
    expect(loopsOverCommand(["for r in $(gh api x); do", "for f in $files; do", "# for r in $(x)", "for x in `ls`; do", "repos=$(gh api x) || exit 1"].join("\n"))).toEqual([1, 4]);
  });
  it("dna가 만드는 글(src)에 없다", () => {
    const files = walk(join(root, "src")).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f));
    expect(files.flatMap((f) => loopsOverCommand(readFileSync(f, "utf8")).map((n) => `${f.slice(root.length)}:${n}`))).toEqual([]);
  });
});
