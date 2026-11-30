/** 의도 문서 모양 읽기(format.ts)와 코드 표시 */
import { describe, expect, it } from "vitest";
import { agentText, conditionsOf, copyPrint, handEdited, intentMarks, parseIntents, readSnapshot, snapshotHeader, snapshotOf, touchedIntentsOf } from "./format";

describe("의도 문서 모양", () => {
  it("영역 의도는 이름 아래 id·판, 설명, 관계 목록(가리킨 판은 @N)으로 읽는다", () => {
    const { intents, problems } = parseIntents(["## 규칙", "", "### 본 판 위에서만", "`rule:a.b` · 판 2", "", "설명 한 줄.", "- 걸리는 개념: `concept:x`, `concept:y`", "- 구체화하는 원칙: `principle:p.q@3`", "", "### 판 빠진 id", "`rule:a.c`"].join("\n"));
    expect(intents).toEqual([{ id: "rule:a.b", kind: "rule", title: "본 판 위에서만", rev: 2, text: "설명 한 줄.", line: 3, links: [{ relation: "걸리는 개념", to: "concept:x", rev: null }, { relation: "걸리는 개념", to: "concept:y", rev: null }, { relation: "구체화하는 원칙", to: "principle:p.q", rev: 3 }] }]);
    expect(problems.map((p) => p.line)).toEqual([10]);
  });

  it("### 아래 줄이 id를 적으려 하지 않으면 의도가 아니라 소제목이다(안내의 분류 머리): 앞 의도를 끊고, 모양이 틀린 id는 그대로 문제", () => {
    const text = ["## 질문", "", "### 데이터 원칙", "`rule:g.one` · 판 1", "", "하나.", "", "### data", "", "| 질문 | 증거 |", "|---|---|", "| 사실만? | `principle:data.facts-only@1` |", "", "### 저장소 규칙", "`principle:meta.layers@3`을 따르는지 봐요.", "", "### 종류 틀림", "`thing:a` · 판 1", "", "### 판 없음", "`rule:g.two`"].join("\n");
    const { intents, problems } = parseIntents(text);
    expect(intents.map((x) => [x.id, x.text])).toEqual([["rule:g.one", "하나."]]);
    expect(problems.map((p) => p.line)).toEqual([17, 20]);
  });

  it("규칙은 다른 규칙에 기댈 수 있다(기대는 규칙, 판까지)", () => {
    const { intents, problems } = parseIntents(["## 규칙", "", "### 태그 안내", "`rule:g.tags` · 판 1", "", "설명.", "- 기대는 규칙: `rule:tag.lasting@1`"].join("\n"));
    expect(problems).toEqual([]);
    expect(intents[0]!.links).toEqual([{ relation: "기대는 규칙", to: "rule:tag.lasting", rev: 1 }]);
  });

  it("원칙은 목록 한 줄: 굵은 이름, 설명, 줄 끝 주소와 판", () => {
    const { intents } = parseIntents("원칙이에요.\n\n- **사실만 저장한다.** 상태는 계산한다. — 왜: 어긋난다. `principle:data.facts-only` · 판 2\n- **주소 없는 줄.** 설명");
    expect(intents).toEqual([{ id: "principle:data.facts-only", kind: "principle", title: "사실만 저장한다", rev: 2, text: "상태는 계산한다. — 왜: 어긋난다.", line: 3, links: [] }]);
  });

  it("종류에 맞지 않는 관계와 같은 id는 문제로 남긴다", () => {
    const { problems } = parseIntents(["### 가", "`concept:a` · 판 1", "- 지키는 규칙: `rule:b`", "### 나", "`concept:a` · 판 1"].join("\n"));
    expect(problems.map((p) => p.message)).toEqual(['개념에는 "지키는 규칙"를 쓰지 않아요', "같은 의도 id가 둘이에요: concept:a"]);
  });

  it("표시는 여럿을 띄어 쓰고 판이 없으면 null", () => {
    const mark = "@" + "intent"; // 이 시험 파일이 표시로 읽히지 않게
    expect(intentMarks(`/** 설명\n * ${mark} rule:a.b@1 command:c.d principle:e.f@2 */`)).toEqual([{ id: "rule:a.b", rev: 1, line: 2 }, { id: "command:c.d", rev: null, line: 2 }, { id: "principle:e.f", rev: 2, line: 2 }]);
  });

  it("사본은 원천 문서·판을 맨 위에 적고 글은 그대로", () => {
    expect(snapshotOf("d1", 4, "글\n\n")).toBe(`${snapshotHeader("d1", 4, "글")}\n\n글\n`);
  });

  it("사본 머리의 지문으로 손 고침을 원천 없이 가른다(지문 없는 옛 사본은 가르지 않는다)", () => {
    const copy = snapshotOf("d1", 4, "## 규칙\n\n글");
    expect(readSnapshot(copy)).toMatchObject({ doc: "d1", revision: 4, body: "## 규칙\n\n글", print: copyPrint("## 규칙\n\n글") });
    expect([handEdited(copy), handEdited(copy.replace("글", "고친 글")), handEdited(copy + "\n\n")]).toEqual([false, true, false]);
    const old = "<!-- 원천 문서 d1 · 판 4. 손으로 고치지 않아요: 원천에서 고치고 가져와요 -->\n\n고친 글\n";
    expect([readSnapshot(old)?.body, readSnapshot(old)?.print, handEdited(old)]).toEqual(["고친 글", undefined, false]);
  });

  it("손 고침이 아닌 바뀜(CRLF로 받기, 줄 끝 빈칸·끝 빈 줄 지우기)은 가르지 않고, 보이는 글자가 바뀌면 가른다", () => {
    const copy = snapshotOf("d1", 4, "## 규칙  \n\n- 글\n");
    const crlf = copy.replace(/\n/g, "\r\n");
    expect([handEdited(crlf), handEdited(copy.replace("규칙  ", "규칙")), handEdited(copy + "\n\n")]).toEqual([false, false, false]);
    expect([handEdited(copy.replace("- 글", "* 글")), handEdited(crlf.replace("- 글", "- 고친 글"))]).toEqual([true, true]);
  });
});

describe("고칠 때 싣기(touchedIntentsOf)", () => {
  /** 이 시험 파일이 표시로 읽히지 않게 나눠 쓴다 */
  const MARK = "// @" + "intent ";
  const text = ["### 하나", "`rule:x.one` · 판 2", "", "하나는 이래요.", "", "### 둘", "`rule:x.two` · 판 1", "", "둘은 " + "길".repeat(300) + "."].join("\n");
  const { intents } = parseIntents(text);
  it("표시한 의도의 전문을 싣고, 한도를 넘는 것은 id만 적는다. 표시가 없거나 사본에 없으면 null", () => {
    expect(touchedIntentsOf(MARK + "rule:x.one@2", intents, "show", 4000)).toContain("하나는 이래요.");
    const cut = touchedIntentsOf(MARK + "rule:x.one@2 rule:x.two@1", intents, "show", 100)!;
    expect(cut).toContain("하나는 이래요.");
    expect(cut).toContain("길어서 싣지 않았어요: `rule:x.two`");
    expect(touchedIntentsOf("const a = 1;", intents, "show", 4000)).toBeNull();
    expect(touchedIntentsOf(MARK + "rule:x.none@1", intents, "show", 4000)).toBeNull();
  });
});

describe("적용 조건 가르기(conditionsOf)", () => {
  it("괄호 밖 쉼표·가운뎃점에서만 가른다", () => {
    expect(conditionsOf("서버, 클라이언트 앱")).toEqual(["서버", "클라이언트 앱"]);
    expect(conditionsOf("meadow·orchard")).toEqual(["meadow", "orchard"]);
  });
  it("괄호 안은 설명이라 가르지 않고, 괄호까지 쓴 이름과 괄호 앞 이름이 둘 다 그 조건이다", () => {
    expect(conditionsOf("옛 판과 새 판이 같이 도는 곳(배포 사이, 출시된 앱, 저장한 데이터를 옛 판이 읽을 때)")).toEqual(["옛 판과 새 판이 같이 도는 곳(배포 사이, 출시된 앱, 저장한 데이터를 옛 판이 읽을 때)", "옛 판과 새 판이 같이 도는 곳"]);
    expect(conditionsOf("공개 API, AI 도구(MCP)")).toEqual(["공개 API", "AI 도구(MCP)", "AI 도구"]);
  });
  it("지시 글 거르기: 괄호 앞 이름으로 맞고, 괄호 안의 한 갈래만으로는 맞지 않는다", () => {
    const body = "## 원칙\n\n- **옛 판과 지킨다.** 글. `principle:code.api-compat` · 판 1\n  - 적용 조건: 옛 판과 새 판이 같이 도는 곳(배포 사이, 출시된 앱)\n";
    expect(agentText(body, { when: new Set(["옛 판과 새 판이 같이 도는 곳"]) })).toContain("**옛 판과 지킨다.**");
    expect(agentText(body, { when: new Set(["출시된 앱"]) })).not.toContain("**옛 판과 지킨다.**");
  });
});
