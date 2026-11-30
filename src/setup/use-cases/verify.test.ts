/** 세션마다 읽는 통로: .claude/rules 아래 paths 머리말이 없는 파일은 세고, 경로로만 실리는 파일은 세지 않는다 */
import { describe, expect, it } from "vitest";
import { channelsOf, CHECKS } from "./verify";
import { onlyHarnesses } from "../../__fixtures__/harness-subset";

// 이 파일의 기대는 Claude Code·Codex만 끼운 조립에서 본다
onlyHarnesses(["claude-code", "codex"]);

describe("channelsOf", () => {
  it("Claude는 늘 실리는 규칙 파일까지, AGENTS.md만 읽는 에이전트는 그대로", () => {
    const files: Record<string, string> = {
      "CLAUDE.md": "# t\n@AGENTS.md\n",
      "AGENTS.md": "# 지시\n",
      ".claude/rules/style.md": "# 늘 실리는 규칙\n",
      ".claude/rules/dna/acme.capture.md": '---\npaths:\n  - "a/**"\n---\n# 경로 맥락\n',
    };
    const read = (p: string) => files[p] ?? null;
    const list = (d: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`));
    const out = channelsOf({ project: { name: "t" } }, read, list);
    expect(out.map((x) => [x.agent, x.channels.map((c) => c.path)])).toEqual([["claude", ["CLAUDE.md", "AGENTS.md", ".claude/rules/style.md"]], ["agents-md", ["AGENTS.md"]]]);
  });
});

describe("세션 잇기 글은 켠 것만 센다", () => {
  it("메모리만 켜면 지금 판 몫은 세지 않는다", () => {
    const read = (p: string) => ({ "CLAUDE.md": "# t\n" } as Record<string, string>)[p] ?? null;
    const size = (session: NonNullable<Parameters<typeof channelsOf>[0]["session"]>) => channelsOf({ project: { name: "t" }, session }, read)[0]!.channels.find((c) => c.path.startsWith(".neuron/session"))!.text.length;
    const memory = { doc: "11111111-2222-4333-8444-555555555555" };
    expect(size({ memory })).toBe(3_200);
    expect(size({ memory, brief: { path: "/b" } })).toBe(5_200);
  });
});


describe("의도 자리 검사(guard·paths)", () => {
  const files: Record<string, string> = {
    "intents/rules.md": ["<!-- 원천 문서 d · 판 1 -->", "", "## 규칙", "", "### 지켜지는 규칙", "`rule:t.kept` · 판 1", "", "글.", "- 지키는 것: `src/a.test.ts::돈다`, `src/a.test.ts::쉰다`, `src/gone.test.ts::없다`", "- 경로: src/**, old/**", "- 참조: src/a.test.ts"].join("\n"),
    "src/a.test.ts": 'it("돈다", () => {});\nit.skip("쉰다", () => {});\n',
  };
  const ports = { files: { read: (p: string) => files[p] ?? null, list: (d: string) => Object.keys(files).filter((p) => d === "." || p.startsWith(`${d}/`)) } } as never;
  const config = { project: { name: "t" }, intent: { source: { origin: "x", docPath: "/{id}", header: "h", keyEnv: "K" }, dir: "intents", docs: [{ topic: "rules", doc: "d" }], code: { roots: ["src"], test: "\\.test\\.ts$" }, whenPaths: { "DB": ["db/**"] } } } as never;
  const run = (by: string) => CHECKS.find((v) => v.id === by)!.run(config, ports, {});
  it("가리킨 시험이 없거나 건너뛰면 막는다", () => {
    const r = run("guard");
    expect(r.findings.some((l) => l.level === "error")).toBe(true);
    expect(r.findings.map((l) => l.say.split(". 시험을")[0])).toEqual(['rule:t.kept를 지키는 시험: src/a.test.ts의 시험 "쉰다"을 건너뛰어요', "rule:t.kept를 지키는 시험: 시험 파일 src/gone.test.ts이 없어요"]);
  });
  it("아무 파일에도 안 맞는 경로·조건 자리는 다시 볼 것(막지 않는다)", () => {
    const r = run("paths");
    expect(r.findings.some((l) => l.level === "error")).toBe(false);
    expect(r.findings.map((l) => l.say)).toEqual([expect.stringContaining("intent.whenPaths.DB: `db/**`"), expect.stringContaining("rule:t.kept: 경로 `old/**`")]);
  });
  it("의도 검사의 요약은 자기가 낸 다시 볼 것을 세고, recheck의 요약은 의도 사이의 것이라고 밝힌다(요약 \"다시 볼 것 0개\" 위에 판 어긋남 줄이 뜨던 일)", () => {
    // 판 0을 구현한 표시는 판 어긋남 한 줄을 더한다(시험 없음 한 줄은 둘 다)
    const summary = (mark: string) => { files["src/c.ts"] = `// @intent ${mark}\n`; const s = run("intent").summary; delete files["src/c.ts"]; return s; };
    expect([summary("rule:t.kept@1"), summary("rule:t.kept@0"), run("recheck").summary]).toEqual(["의도 1개(다시 볼 것 1개)", "의도 1개(다시 볼 것 2개)", "의도 사이 다시 볼 것 0개"]);
  });
  it("원천 문서를 읽지 못한 사실이 있으면 코드 표시의 '없는 의도'는 가르지 않고 한 줄로 알린다(읽기 실패는 1층 할 것이 막는다)", () => {
    files["src/b.ts"] = "// @intent rule:t.elsewhere@1\n";
    const intent = CHECKS.find((v) => v.id === "intent")!;
    const says = (docErrors: Record<string, string>) => intent.run(config, ports, { facts: { docErrors } as never }).findings.map((l) => [l.level, l.say.split(": ")[0]]);
    expect(says({})).toContainEqual(["error", "의도 오류 rule:t.elsewhere"]);
    const unread = says({ d: "HTTP 401" });
    expect([unread.some(([level]) => level === "error"), unread[0]]).toEqual([false, ["note", "원천 문서 1개를 읽지 못해 의도가 다 있지 않아요"]]);
    delete files["src/b.ts"];
  });
});

describe("검사 바닥이 없는 저장소는 check가 알리기만 한다", () => {
  const floor = CHECKS.find((v) => v.id === "floor")!;
  const decl = { checks: { test: { run: "npm test", paths: ["src/**"] } } };
  it("floor 칸이 없으면 막지 않는 알림 하나, 있거나 저장소 없는 자리면 보지 않는다", () => {
    expect(floor.enabled({ project: { name: "t" } }, {})).toBe(true);
    expect(floor.enabled({ project: { name: "t" }, floor: decl } as never, {})).toBe(false);
    expect(floor.enabled({ project: { name: "t" }, bare: true }, {})).toBe(false);
    const out = floor.run({ project: { name: "t" } }, {} as never, {});
    expect(out.findings.map((f) => [f.level, f.key])).toEqual([["note", "floor:none"]]);
    expect(out.findings[0]!.fix).toContain("docs/floor.md");
  });
});
