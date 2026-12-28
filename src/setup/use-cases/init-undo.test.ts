/** @intent principle:data.no-loss@2 */
import { describe, expect, it } from "vitest";
import type { Dirs, Files } from "../ports";
import { initUndoneSay, undoable } from "./init-undo";

function memory(init: Record<string, string>): Files & { all: Map<string, string> } {
  const all = new Map(Object.entries(init));
  return { all, read: (p) => all.get(p) ?? null, write: (p, t) => void all.set(p, t), remove: (p) => void all.delete(p), list: () => [...all.keys()] };
}
function dirs(had: string[]): Dirs & { dropped: string[] } {
  const now = new Set(had), dropped: string[] = [];
  return { dropped, has: (d) => now.has(d), dropEmpty: (d) => void dropped.push(d), drop: (d) => void dropped.push(`${d}/**`) };
}

describe("init 되돌리기", () => {
  it("쓴 파일은 처음 쓰기 전 글로, 새로 만든 파일은 지우고, 여러 번 쓴 파일도 맨 처음 글로 돌린다", () => {
    const f = memory({ ".gitignore": "keep\n", "README.md": "사람 글" });
    const u = undoable(f);
    u.files.write(".gitignore", "keep\nnode_modules/\n");
    u.files.write(".gitignore", "또\n");
    u.files.write(".dna/dna.mjs", "x");
    u.files.remove("README.md");
    expect(u.undo()).toEqual({ restored: [".gitignore", "README.md"], removed: [".dna/dna.mjs"] });
    expect(Object.fromEntries(f.all)).toEqual({ ".gitignore": "keep\n", "README.md": "사람 글" });
  });
  it("적어 두지 않은 파일(그사이 사람·다른 길이 둔 것)은 건드리지 않는다", () => {
    const f = memory({});
    const u = undoable(f);
    u.files.write("a.txt", "init");
    f.write("b.txt", "사람");
    u.undo();
    expect(Object.fromEntries(f.all)).toEqual({ "b.txt": "사람" });
  });
  it("포트 밖에서 고칠 파일(keep)은 먼저 적어 되돌리고, 그대로면 건드리지 않는다", () => {
    const f = memory({ "package.json": "{}" });
    const u = undoable(f, { keep: ["package.json", "package-lock.json", ".npmrc"] });
    f.write("package.json", `{"x":1}`);
    f.write("package-lock.json", "{}");
    expect(u.undo()).toEqual({ restored: ["package.json"], removed: ["package-lock.json"] });
    expect(Object.fromEntries(f.all)).toEqual({ "package.json": "{}" });
  });
  it("init이 만든 폴더는 깊은 것부터 비었으면 걷고, 있던 폴더와 통째로 둔 폴더(whole)는 init 전에 있었으면 두지 않는다", () => {
    const f = memory({});
    const d = dirs([".github"]);
    const u = undoable(f, { dirs: d, whole: ["node_modules", ".github"] });
    u.files.write(".github/workflows/dna.yml", "x");
    u.files.write(".dna/dna/launch.mjs", "x");
    // node_modules는 init 뒤에 생겼다(꾸러미 받기)
    (d as { has: (x: string) => boolean }).has = (x) => x === ".github" || x === "node_modules";
    u.undo();
    expect(d.dropped).toEqual(["node_modules/**", ".github/workflows", ".dna/dna", ".dna"]);
  });
  it("알리는 글: 되돌린 것과 원천에 남은 것", () => {
    expect(initUndoneSay({ restored: [], removed: [] }, [])).toBe("init이 멈췄고, 저장소에 쓴 것은 없어요");
    const say = initUndoneSay({ restored: [".gitignore"], removed: ["neuron.config.mts"] }, ["프로젝트 목록의 \"x\" 행(r1)"]);
    expect(say).toContain("되돌린 파일 1개, 지운 새 파일 1개");
    expect(say).toContain("원천에 이미 만든 것은 되돌리지 않아 남아요: 프로젝트 목록의 \"x\" 행(r1)");
  });
});
