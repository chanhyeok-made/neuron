/**
 * 4층 훅 판정: 켜진 판정마다 때의 훅이 있나, 하네스가 그 훅의 사실을 줄 수 있나
 * @intent principle:code.declared-implemented@1 rule:dna.checks-guard@1
 */
import { describe, expect, it } from "vitest";
import type { DnaConfig } from "./config";
import { HOOKS_LAYER, judgeNeeds } from "./judges";
import type { Hook } from "./setup";

const config = (x: Partial<DnaConfig>) => ({ project: { name: "x" }, ...x }) as DnaConfig;

describe("4층 훅 판정", () => {
  it("판정은 부분·기능이 있을 때만 켜진다: 메모리·제보함·작업 기록·하네스·경로 규칙·턴 끝 시험", () => {
    expect(judgeNeeds({ config: config({}), made: { pathRules: 0, workTool: true, phone: true } })).toEqual([]);
    const all = config({ intent: {}, session: { memory: { doc: "m" } }, feedback: { inbox: "f" }, worklog: {} } as unknown as Partial<DnaConfig>);
    expect(judgeNeeds({ config: all, made: { pathRules: 2, workTool: true, phone: true } }).map((n) => n.judge)).toEqual(["memory", "inbox", "worklog", "doc-signals", "one-project", "path-rules", "turn-end", "said", "learn"]);
    // 작업 문서 신호는 작업 기록 부분이 없어도 원천을 쓰는 프로젝트(intent.home)면 켜진다(worklog.ts signalsOnly)
    expect(judgeNeeds({ config: config({ intent: { home: "h" } } as unknown as Partial<DnaConfig>), made: { pathRules: 0, workTool: true, phone: true } }).map((n) => n.judge)).toContain("doc-signals");
    expect(judgeNeeds({ config: config({ intent: {} } as unknown as Partial<DnaConfig>), made: { pathRules: 0, workTool: true, phone: true } }).map((n) => n.judge)).not.toContain("doc-signals");
    expect(judgeNeeds({ config: { ...all, guards: false } as DnaConfig, made: { pathRules: 0, workTool: true, phone: true } }).map((n) => n.judge)).not.toContain("turn-end");
    // 작업 문서를 쓰는 도구가 없는 원천(파일)이면 작업 기록·작업 문서 신호 판정은 켜지지 않는다: 지킬 도구가 없다
    // 전화망이 없는 조직(org.phone 없음)엔 전화 대화를 읽는 판정이 켜지지 않는다
    expect(judgeNeeds({ config: all, made: { pathRules: 0, workTool: true, phone: false } }).map((n) => n.judge)).not.toContain("said");
    expect(judgeNeeds({ config: all, made: { pathRules: 0, workTool: true, phone: false } }).map((n) => n.judge)).not.toContain("learn");
    const noTool = judgeNeeds({ config: all, made: { pathRules: 0, workTool: false, phone: true } }).map((n) => n.judge);
    expect(noTool).not.toContain("worklog");
    expect(noTool).not.toContain("doc-signals");
    expect(noTool).toContain("memory");
  });

  it("켜진 판정의 때에 훅이 없으면 오류, 하네스가 사실을 못 주면 그 하네스에서 경고", () => {
    const c = config({ session: { memory: { doc: "m" } } } as unknown as Partial<DnaConfig>);
    const need = HOOKS_LAYER.requires({ config: c, made: { pathRules: 0, workTool: true, phone: true }, hooks: [] });
    expect(HOOKS_LAYER.compare(need, [], [{ harness: "claude", provides: [] }]).map((f) => [f.level, f.key])).toEqual([["error", "hooks:missing:memory:session-start"], ["error", "hooks:missing:memory:stop"]]);
    const start: Hook = { by: "session", judge: "memory", event: "session-start", run: "s start" };
    const fold: Hook = { by: "session", judge: "memory", event: "stop", run: "s fold" };
    expect(HOOKS_LAYER.compare(need, [start, fold], [{ harness: "claude", provides: [] }])).toEqual([]);
    // 같은 때의 훅이 사실을 바라면 그 사실을 주는 하네스에서만 돈다
    const picky: Hook = { ...start, needs: ["memory"] };
    expect(HOOKS_LAYER.compare(need, [picky, fold], [{ harness: "claude", provides: ["memory"] }, { harness: "codex", provides: ["edits"] }]).map((f) => [f.level, f.key])).toEqual([["warn", "hooks:cannot:codex:memory:session-start"]]);
  });
});
