/** 문이 받는 --이름: 모르는 것은 멈춘다(2026-11-06 옛 판이 --to neuron을 버리고 엉뚱한 제보함에 넣었다), neuron 명령 글은 한 곳 @intent principle:data.fail-loudly@1 rule:neuron.source-copy@1 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLI_COMMANDS, CLI_FLAGS, NEURON_CLI, runsBare, unknownOptions } from "./cli";

describe("unknownOptions", () => {
  it("명령이 받는 것과 공통(root·config)은 지나간다", () => {
    expect(unknownOptions("feedback", ["feedback", "제목", "--kind", "bug", "--to", "neuron", "--root", "."])).toEqual([]);
    expect(unknownOptions("update", ["update", "--major", "--out", "x"])).toEqual([]);
    expect(unknownOptions("graph", ["graph", "--json"])).toEqual([]);
    expect(unknownOptions("leak", ["leak", "unknown", "--cause", "missing", "--at", "2026-11-10T03:50:51Z"])).toEqual([]);
  });
  it("모르는 이름은 한 줄씩 알린다(같은 이름은 한 번)", () => {
    const r = unknownOptions("propose", ["propose", "t", "--to", "dna", "--to", "x", "--kind", "bug"]);
    expect(r).toHaveLength(2);
    expect(r[0]).toContain("--to");
    expect(r[1]).toContain("--kind");
    expect(unknownOptions("check", ["check", "--json"])[0]).toContain("node .neuron/neuron.mjs update");
  });
  it("도구는 도구가 스스로 본다", () => {
    expect(unknownOptions("tool", ["tool", "asc", "builds", "--platform", "ios"])).toEqual([]);
  });
  it("깃발 뒤의 말은 값이 아니다", () => {
    expect(CLI_FLAGS.has("--json") && CLI_FLAGS.has("--all") && !CLI_FLAGS.has("--to")).toBe(true);
  });
});

describe("문이 읽는 --이름은 그 명령의 표에", () => {
  // CliOptionName은 모든 명령 이름의 합이라 다른 명령에 있는 이름은 타입이 막지 못한다
  // (2026-11-22 0.426.0: project-docs가 --why·--approval을 읽는데 표에 없어 칸을 바꾸지 못했다, repos --json도)
  // 문의 명령 블록(맨 앞 줄의 cmd·words[0] === "<명령>")마다 opt·has가 읽는 이름을 모아 같은 판정 unknownOptions에 준다
  it("명령 블록마다 opt·has로 읽는 이름을 그 명령이 받는다", () => {
    const lines = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "cli.ts"), "utf8").split("\n");
    let cmds: string[] = [];
    const misses: string[] = [];
    lines.forEach((l, i) => {
      if (/^\S/.test(l) && !/^\}\s*$/.test(l)) cmds = /^(\} else )?if \(/.test(l) ? [...l.matchAll(/\b(?:cmd|words\[0\]) === "([^"]+)"/g)].map((m) => m[1]!) : [];
      const names = [...l.matchAll(/\b(?:opt|has)\("([a-z-]+)"\)/g)].map((m) => `--${m[1]}`);
      for (const c of names.length ? cmds : []) for (const u of unknownOptions(c, [c, ...names])) misses.push(`cli.ts:${i + 1} ${u.split("(")[0]}`);
    });
    expect(misses).toEqual([]);
  });
});

describe("dna 명령 글은 한 곳", () => {
  // 실행기(도식 7c)로 바꿀 때 NEURON_CLI 하나만 바뀌게: 글로 박은 명령이 남으면 그 자리만 옛 명령을 알린다
  it("src의 코드(주석·시험 빼고)에 dna 명령을 글로 박지 않고 NEURON_CLI를 쓴다", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    const hits = files.flatMap((f) => readFileSync(join(root, f), "utf8").split("\n").map((l, i) => ({ f, i: i + 1, l })))
      .filter(({ l }) => l.includes(NEURON_CLI) && !/^\s*(\*|\/\/|\/\*)/.test(l) && !l.includes("export const NEURON_CLI"));
    expect(hits.map(({ f, i }) => `${f}:${i}`)).toEqual([]);
  });
  // 세션·사람에게 보이는 글이 "dna <명령>"을 알리면 그 자리엔 그런 명령이 없다(자리는 NEURON_CLI로 돈다, PATH에 neuron 없음).
  // 2026-11-24 시작 글의 "dna prepare --fresh"(대화 71db982e276d931e2da0): 같은 꼴 16곳을 NEURON_CLI로 옮겼다
  it("src의 코드(주석·시험 빼고)에 'dna <명령>'을 글로 쓰지 않는다", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const names = [...Object.keys(CLI_COMMANDS), "apply", "check", "plan", "init", "env", "boot", "install-hooks"].map((n) => n.replace(/-/g, "\\-")).join("|");
    const bare = new RegExp(`(?:npx )?\\bdna (?:${names})(?![\\w-])`);
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    const hits = files.flatMap((f) => readFileSync(join(root, f), "utf8").split("\n").map((l, i) => ({ f, i: i + 1, l })))
      // 워크플로 이름(UPDATE_NAME)은 명령이 아니라 이름이다
      .filter(({ l }) => !/^\s*(\*|\/\/|\/\*)/.test(l) && !l.includes("UPDATE_NAME =") && bare.test(l.replace(/\/\*\*[^*]*\*\//g, "")));
    expect(hits.map(({ f, i }) => `${f}:${i}`)).toEqual([]);
  });
});

describe("runsBare", () => {
  it("원천만 쓰는 명령은 선언 없는 자리에서 돌고, 선언·저장소를 쓰는 것은 아니다(2026-11-10)", () => {
    expect([["prepare"], ["intent", "check"], ["feedback", "제목"], ["feedback", "list"], ["leak", "r"], ["render", "sync"], ["render", "diff"], ["graph"], ["source", "rows"], ["routine", "retro"], ["retro"]].every(runsBare)).toBe(true);
    expect([["apply"], ["check"], ["update"], ["feedback", "init"], ["session", "init"], []].some(runsBare)).toBe(false);
  });
});
