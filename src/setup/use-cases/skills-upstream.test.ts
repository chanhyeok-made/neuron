/** 선반 원본 견주기: 같은 저장소·커밋은 한 번만 묻고, 스킬 경로 아래 바뀐 파일만 센다 @intent principle:meta.versioned@2 principle:code.decisive-checks@1 */
import { describe, expect, it } from "vitest";
import { filesUnder, renderUpstream, type ShelfIndex, upstreamVerdict } from "../../contracts/skills";
import { shelfUpstream } from "./skills-upstream";
import type { ShelfUpstream } from "../ports";

const C1 = "a".repeat(40);
const C2 = "b".repeat(40);
const H = "c".repeat(40);
const entry = (repo: string, commit: string, path: string) => ({ owner: "0000000000000b07", license: "MIT", rev: 1, hash: "0".repeat(64), source: { repo, commit, path } });
const INDEX: ShelfIndex = { format: 1, skills: {
  a: entry("o/skills", C1, "skills/a"),
  b: entry("o/skills", C1, "skills/b"),
  g: entry("v/guide", C2, "AGENTS.md"),
  own: { owner: "0000000000000b07", license: "MIT", rev: 1, hash: "0".repeat(64) },
} };

describe("스킬 경로 아래 파일", () => {
  it("폴더면 그 아래, 파일이면 그 파일만(비슷한 이름은 빼고)", () => {
    expect(filesUnder("skills/a", ["skills/a/SKILL.md", "skills/ab/SKILL.md", "skills/a", "README.md"])).toEqual(["skills/a/SKILL.md", "skills/a"]);
    expect(filesUnder("AGENTS.md", ["AGENTS.md", "AGENTS.md.bak"])).toEqual(["AGENTS.md"]);
    expect(filesUnder(".", ["x", "y/z"])).toEqual(["x", "y/z"]);
  });
});

describe("dna skills upstream", () => {
  it("같은 저장소·커밋은 한 번만 묻고, 바깥 출처가 없는 스킬은 보지 않는다", async () => {
    const asked: string[] = [];
    const up: ShelfUpstream = { changes: async (repo, commit) => (asked.push(`${repo}@${commit}`), repo === "o/skills" ? { ok: true, head: H, files: ["skills/b/SKILL.md", "README.md"], truncated: false } : { ok: false, error: "404" }) };
    const rs = await shelfUpstream(INDEX, up);
    expect(asked.sort()).toEqual([`o/skills@${C1}`, `v/guide@${C2}`]);
    expect(rs.map((r) => [r.name, r.ok ? r.changed : r.error])).toEqual([["a", []], ["b", ["skills/b/SKILL.md"]], ["g", "404"]]);
    const text = renderUpstream(rs);
    expect(text).toContain("원본이 바뀐 것 1개 · 그대로 1개 · 모르는 것 0개 · 못 본 것 1개");
    expect(text).toContain("- b: o/skills aaaaaaa → ccccccc에서 1개 파일이 바뀌었어요");
    expect(text).toContain("- g: v/guide를 보지 못했어요: 404");
  });
});

describe("원본 견주기가 잘렸을 때(F3)", () => {
  it("잘린 비교에서 이 경로의 파일이 안 보이면 그대로가 아니라 모름", async () => {
    const up: ShelfUpstream = { changes: async () => ({ ok: true, head: H, files: ["README.md"], truncated: true }) };
    const rs = await shelfUpstream(INDEX, up);
    expect(rs.filter((r) => r.ok).map((r) => upstreamVerdict(r))).toEqual(["unknown", "unknown", "unknown"]);
    const text = renderUpstream(rs);
    expect(text).toContain("그대로 0개 · 모르는 것 3개");
    expect(text).toContain("- a: o/skills aaaaaaa → ccccccc 비교가 잘려 이 경로가 바뀌었는지 몰라요");
    expect(text).not.toContain("그대로: ");
  });
});
