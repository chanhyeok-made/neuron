/**
 * 스킬 선반: 선언한 스킬만 하네스의 스킬 폴더에 세우고(Claude .claude/skills, Codex .agents/skills), 선언하지 않은 것은 싣지 않으며,
 * 선반에 없거나 저장소 스킬과 이름이 겹치면 조용히 넘기지 않고 막는다
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1 principle:code.declared-implemented@1
 */
import { describe, expect, it } from "vitest";
import { missingSkills, parseShelf, shelfProblems, SHELF_INDEX, skillHead } from "../../contracts/skills";
import { compose } from "../compose";
import { AGENTS } from "../../__fixtures__/example-assembly";
import type { NeuronConfig } from "../domain/config";
import { SHELF_MARK, skillPlacement } from "../domain/skill-files";
import { skillsModule } from "./skills";

const HASH = "a".repeat(64);
const OWNER = "0000000000000b07";
const shelfJson = JSON.stringify({ format: 1, skills: { "make-logo": { owner: OWNER, license: "MIT", rev: 2, hash: HASH }, other: { owner: OWNER, license: "MIT", rev: 1, hash: HASH } } });
const skillMd = (name: string) => `---\nname: ${name}\ndescription: 로고를 만들 때\n---\n\n본문\n`;
const bundled = { [SHELF_INDEX]: shelfJson, "skills/make-logo/SKILL.md": skillMd("make-logo"), "skills/make-logo/rules/color.md": "색\n", "skills/other/SKILL.md": skillMd("other") };
const facts = (c: NeuronConfig, listed: Record<string, string[]> = {}) => {
  const dirs = skillsModule.wants!(c).bundledDirs ?? [];
  const bundledListed = Object.fromEntries(dirs.map((d) => [d, Object.keys(bundled).filter((p) => p.startsWith(`${d}/`))]));
  return { docs: {}, docErrors: {}, files: {}, listed, bundled, bundledListed, remote: {}, secrets: {}, tools: [] } as never;
};
const c: NeuronConfig = { project: { name: "logoer" }, skills: ["make-logo"] };
const only = [skillsModule];

describe("스킬 선반 모듈", () => {
  it("선언한 스킬만 두 하네스의 스킬 폴더에 세울 때 두고, 선언하지 않은 것은 싣지 않는다", () => {
    const out = compose(c, facts(c), only, AGENTS);
    expect(out.needs).toEqual([]);
    const paths = out.edits.filter((e) => e.at === "session" && e.path.includes("/skills/")).map((e) => e.path).sort();
    expect(paths).toEqual([
      ".agents/skills/make-logo/.dna-shelf", ".agents/skills/make-logo/SKILL.md", ".agents/skills/make-logo/rules/color.md",
      ".claude/skills/make-logo/.dna-shelf", ".claude/skills/make-logo/SKILL.md", ".claude/skills/make-logo/rules/color.md",
    ].sort());
    expect(out.edits.find((e) => e.path === ".claude/skills/make-logo/SKILL.md")!.next(null)).toBe(skillMd("make-logo"));
    expect(paths.some((p) => p.includes("/other/"))).toBe(false);
    // 세울 때만 만들고 커밋하지 않는다
    const ignore = out.edits.filter((e) => e.path === ".gitignore").flatMap((e) => e.ignores ?? []);
    expect(ignore).toEqual(expect.arrayContaining([".claude/skills/make-logo/", ".agents/skills/make-logo/"]));
  });
  it("선언이 없으면 켜지지 않는다", () => {
    expect(skillsModule.enabled({ project: { name: "x" } })).toBe(false);
    expect(skillsModule.enabled(c)).toBe(true);
  });
  it("선반에 없는 이름은 막는다(조용히 빼지 않는다)", () => {
    const bad: NeuronConfig = { ...c, skills: ["make-logo", "nope"] };
    const out = compose(bad, facts(bad), only, AGENTS);
    expect(out.needs.filter((n) => n.blocks).map((n) => n.say).join()).toContain("nope");
  });
  it("이름 모양이 틀리거나 두 번 적으면 선언 검사가 알린다", () => {
    expect(skillsModule.problems!({ ...c, skills: ["Make Logo", "a", "a"] }, [])).toHaveLength(2);
  });
  it("저장소가 커밋한 같은 이름의 스킬은 덮지 않고 막는다", () => {
    const out = compose(c, facts(c, { ".claude/skills": [".claude/skills/make-logo/SKILL.md"] }), only, AGENTS);
    expect(out.needs.some((n) => n.blocks && n.say.includes(".claude/skills/make-logo"))).toBe(true);
    // 손으로 깐 사본이면 지우면 된다는 것까지 알린다(소비 저장소 일터 df0c5edd, 조정 2026-11-13)
    expect(out.needs.find((n) => n.say.includes(".claude/skills/make-logo"))!.say).toContain("그 폴더를 지워요");
    expect(out.edits.some((e) => e.path.startsWith(".claude/skills/make-logo/"))).toBe(false);
    // 다른 하네스 폴더는 겹치지 않아 그대로 둔다
    expect(out.edits.some((e) => e.path === ".agents/skills/make-logo/SKILL.md")).toBe(true);
  });
});

describe("하네스 폴더에 두기(skillPlacement)", () => {
  const skill = { name: "make-logo", rev: 2, files: [{ path: "SKILL.md", text: skillMd("make-logo") }] };
  it("옛 판에만 있던 파일과, 선언에서 빠진 선반 스킬(표가 있는 폴더)은 걷고 저장소 스킬은 둔다", () => {
    const listed = [`d/make-logo/${SHELF_MARK}`, "d/make-logo/SKILL.md", "d/make-logo/old.md", `d/gone/${SHELF_MARK}`, "d/gone/SKILL.md", "d/mine/SKILL.md"];
    const { edits, needs } = skillPlacement("t", "d", [skill], listed);
    expect(needs).toEqual([]);
    expect(edits.filter((e) => e.remove).map((e) => e.path).sort()).toEqual([`d/gone/${SHELF_MARK}`, "d/gone/SKILL.md", "d/make-logo/old.md"]);
  });
  it("아무것도 선언하지 않아도 지난번에 둔 것은 걷는다", () => {
    const { edits } = skillPlacement("t", "d", [], [`d/gone/${SHELF_MARK}`, "d/gone/SKILL.md"]);
    expect(edits.every((e) => e.remove)).toBe(true);
    expect(edits).toHaveLength(2);
  });
});

describe("선반 계약", () => {
  const index = (parseShelf(shelfJson) as { ok: true; index: never }).index;
  it("목록·폴더·칸이 맞으면 문제가 없다", () => {
    expect(shelfProblems(index, { "make-logo": skillMd("make-logo"), other: skillMd("other") }, new Set([OWNER]))).toEqual([]);
  });
  it("목록에 없는 폴더, 이름이 다른 SKILL.md, 표에 없는 주인, 가지 이름 출처를 막는다", () => {
    const bad = { format: 1, skills: { x: { owner: "ffffffffffffffff", license: "MIT", rev: 1, hash: HASH, source: { repo: "a/b", commit: "main", path: "s/x" } } } };
    const got = shelfProblems(bad, { x: skillMd("y"), stray: skillMd("stray") }, new Set([OWNER]));
    expect(got.join("\n")).toMatch(/stray/);
    expect(got.join("\n")).toMatch(/폴더 이름과 달라요/);
    expect(got.join("\n")).toMatch(/제품 표의 주인이 아니에요/);
    expect(got.join("\n")).toMatch(/커밋\(40자\)/);
  });
  it("머리말의 따옴표를 벗기고, 선언한 것 중 없는 것을 찾는다", () => {
    expect(skillHead('---\nname: "a"\ndescription: \'b c\'\n---\n')).toEqual({ name: "a", description: "b c" });
    // 여러 줄 값: 블록 표시(>·|)와 이어 쓴 줄을 한 줄로(">" 한 글자로 읽혀 검사를 지나지 않게)
    expect(skillHead("---\nname: a\ndescription: >-\n  로고를\n  만들 때\nlicense: MIT\n---\n").description).toBe("로고를 만들 때");
    expect(skillHead("---\nname: a\ndescription: |\n  한 줄\n\n  두 줄\n---\n").description).toBe("한 줄 두 줄");
    expect(skillHead("---\nname: a\ndescription: 앞\n  뒤\nversion: 1\n---\n").description).toBe("앞 뒤");
    expect(skillHead("---\nname: a\ndescription: >\n---\n").description).toBe("");
    expect(missingSkills(["make-logo", "z"], index)).toEqual(["z"]);
    expect(parseShelf(null).ok).toBe(false);
  });
});
