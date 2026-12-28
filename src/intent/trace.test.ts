/** 의도에서 본 영향 범위와 검사(trace.ts) @intent rule:neuron.versions@1 */
import { describe, expect, it } from "vitest";
import { parseIntents } from "./format";
import { affected, findings, impact, mentionFindings, movedMap, type Mark } from "./trace";

const { intents } = parseIntents([
  "- **사실만 저장한다.** `principle:facts` · 판 2",
  "## 개념",
  "### 시리즈", "`concept:series` · 판 1", "- 모델 칸: `field:rrule`",
  "## 규칙",
  "### 회차는 계산한다", "`rule:computed` · 판 1", "- 걸리는 개념: `concept:series`", "- 구체화하는 원칙: `principle:facts@1`",
  "### 떠도는 규칙", "`rule:lonely` · 판 1",
  "## 명령",
  "### 펼치기", "`command:expand` · 판 3", "- 지키는 규칙: `rule:computed`",
].join("\n"));
const mark = (intent: string, rev: number | null, file: string, test = false): Mark => ({ intent, rev, owner: file, file, line: 1, test });
const marks = [mark("rule:computed", 1, "src/expand.ts"), mark("command:expand", 2, "src/expand.ts"), mark("command:expand", 3, "src/expand.test.ts", true), mark("rule:nope", 1, "src/x.ts"), mark("rule:computed", null, "src/y.ts")];

describe("의도 키트 계산", () => {
  it("원칙이 바뀌면 그것을 구체화한 규칙과 그 규칙을 지키는 명령까지", () => {
    expect([...affected(intents, "principle:facts")]).toEqual([["principle:facts", 0], ["rule:computed", 1], ["command:expand", 2]]);
    expect([...affected(intents, "field:rrule").keys()]).toEqual(["field:rrule", "concept:series", "rule:computed", "command:expand"]);
  });

  it("영향 범위의 코드는 그 의도들을 바로 구현·시험한 곳, 판이 다르면 다시 볼 것", () => {
    const r = impact(intents, marks, "rule:computed");
    expect(r.intents.map((x) => x.id)).toEqual(["rule:computed", "command:expand"]);
    expect(r.code.map((c) => [c.file, c.intent, c.stale])).toEqual([["src/expand.ts", "rule:computed", false], ["src/expand.ts", "command:expand", true], ["src/expand.test.ts", "command:expand", false], ["src/y.ts", "rule:computed", true]]);
  });

  it("검사: 없는 의도·판 없는 표시는 오류, 어긋난 판·원칙 판은 다시 볼 것, 구현·시험 없는 규칙", () => {
    expect(findings(intents, marks).map((f) => [f.level, f.intent, f.code])).toEqual([
      ["warn", "command:expand", "stale"],
      ["error", "rule:nope", "unknown"],
      ["error", "rule:computed", "no-rev"],
      ["warn", "rule:computed", "stale-link"],
      ["warn", "rule:computed", "no-test"],
      ["warn", "rule:lonely", "no-impl"],
      ["warn", "rule:lonely", "no-test"],
    ]);
  });

  it("원천 일부를 읽지 못해 의도 목록이 다 있지 않으면 '없는 의도'(표시·관계)는 가르지 않고, 나머지 판정은 그대로(2026-11-09 Mac 틀린 키로 표시 60여 줄이 없는 의도로 덮음)", () => {
    const { intents: xs } = parseIntents(["## 규칙", "### 하나", "`rule:one` · 판 1", "- 구체화하는 원칙: `principle:unread@1`"].join("\n"));
    const ms = [mark("rule:one", 1, "src/a.ts"), mark("rule:unread-doc", 1, "src/b.ts"), mark("rule:one", null, "src/c.ts")];
    const codes = (complete: boolean) => findings(xs, ms, new Set(), complete).map((f) => f.code);
    expect(codes(true)).toEqual(["unknown", "no-rev", "dangling", "no-test"]);
    expect(codes(false)).toEqual(["no-rev", "no-test"]);
  });

  it("에이전트가 지키는 규칙(agentRules 문서)은 구현·시험 표시를 요구하지 않는다", () => {
    const codes = findings(intents, [], new Set(["rule:lonely"])).filter((f) => f.intent === "rule:lonely");
    expect(codes).toEqual([]);
  });

  it("옮긴 의도: 옛 id를 가리킨 관계·표시는 이은 의도로 읽고, 옮긴 곳 없는 안 쓰는 의도·없는 의도를 가리키면 다시 볼 것", () => {
    const { intents: xs } = parseIntents([
      "- **사실만 저장한다.** `principle:facts` · 판 2",
      "- **계산한 것에 상태를 붙이지 않는다.** `principle:derived` · 판 1",
      "  - 상태: 안 씀",
      "  - 옮긴 곳: `principle:old`",
      "- **옛 이름.** `principle:old` · 판 1",
      "  - 상태: 안 씀",
      "  - 옮긴 곳: `principle:facts`",
      "- **그냥 버린 것.** `principle:gone` · 판 1",
      "  - 상태: 안 씀",
      "## 규칙",
      "### 참조는 고정 id로", "`rule:refs` · 판 1", "- 구체화하는 원칙: `principle:derived@1`, `principle:gone@1`, `principle:missing@1`",
      "### 회차", "`rule:computed` · 판 2",
      "### 옛 규칙", "`rule:old` · 판 1", "- 상태: 안 씀", "- 옮긴 곳: `rule:computed`",
    ].join("\n"));
    expect([...movedMap(xs)]).toEqual([["principle:derived", "principle:facts"], ["principle:old", "principle:facts"], ["rule:old", "rule:computed"]]);
    expect([...affected(xs, "principle:facts").keys()]).toContain("rule:refs");
    const ms = [mark("rule:old", 1, "src/a.ts"), mark("rule:old", 1, "src/a.test.ts", true), mark("rule:refs", 1, "src/r.ts"), mark("rule:refs", 1, "src/r.test.ts", true)];
    expect(findings(xs, ms).map((f) => [f.level, f.intent, f.code])).toEqual([
      ["warn", "rule:refs", "retired"],
      ["warn", "rule:refs", "dangling"],
    ]);
  });
});

describe("글 속 이름", () => {
  it("아는 묶음의 없는 의도·안 쓰는 의도·옮긴 의도를 글이 부르면 다시 볼 것, 모르는 묶음(다른 저장소)은 보지 않는다", () => {
    const { intents: xs } = parseIntents([
      "- **a.** 글 `principle:meta.a` · 판 1",
      "- **old.** 옛 글 `principle:meta.old` · 판 1",
      "  - 상태: 안 씀",
      "  - 옮긴 곳: `principle:meta.a`",
      "- **gone.** 글 `principle:meta.gone` · 판 1",
      "  - 상태: 안 씀",
      "### r", "`rule:x.r` · 판 1", "`principle:meta.a@1`를 따르고 `principle:meta.b`·`principle:meta.old`·`principle:meta.gone`·`rule:other.z`를 봐요",
    ].join("\n"));
    expect(mentionFindings(xs).map((f) => [f.intent, f.code])).toEqual([["rule:x.r", "dangling-mention"], ["rule:x.r", "moved-mention"], ["rule:x.r", "retired-mention"]]);
  });
});
