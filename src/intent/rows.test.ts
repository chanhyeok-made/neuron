/** 의도를 데이터베이스 행으로(rows.ts): 행 → 의도 → 사본 글이 글 원천과 같은 길로 되읽히나 */
import { describe, expect, it } from "vitest";
import { agentText, intentMarks, parseIntents } from "./format";
import { INTENT_ATTRS, INTENT_KINDS } from "./vocabulary";
import { INTENT_SCHEMA, intentsOfRows, renderIntents, type RowLike, unreadSay } from "./rows";

const ref = (id: string) => ({ values: { id } });
const row = (title: string, values: RowLike["values"], body = ""): RowLike => ({ title, body, values });

describe("의도 데이터베이스", () => {
  it("종류가 쓰지 않는 관계는 의도에 넣지 않고 뗄 칸(stray)으로 남기며, 빈 관계 칸은 없는 것으로 본다", () => {
    const { intents, problems } = intentsOfRows([
      row("원칙 a", { id: "principle:code.a", 종류: "원칙", 판: 1, "구체화하는 원칙": [ref("principle:meta.b")] }),
      row("원칙 c", { id: "principle:code.c", 종류: "원칙", 판: 1, "구체화하는 원칙": [], "걸리는 개념": "" }),
    ]);
    expect(intents.map((x) => [x.links, x.stray])).toEqual([[[], ["구체화하는 원칙"]], [[], undefined]]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/intent edit principle:code\.a/);
  });

  it("여러 문단·목록인 행 본문도 사본을 오가며 글자 그대로 남는다", () => {
    const body = "첫 문단이에요. 이어지는 줄이에요.\n\n- 첫째예요.\n- 둘째예요.\n\n끝 문단이에요.";
    const { intents } = intentsOfRows([row("시험", { id: "rule:x.test", 종류: "규칙", 판: 1, "한 줄": "시험 한 줄" }, body)]);
    const back = parseIntents(renderIntents("규칙이에요.", intents)).intents;
    expect(back.map((x) => x.text)).toEqual([body]);
    expect(back[0]!.attrs).toEqual({ "한 줄": "시험 한 줄" });
  });

  it("원칙은 목록 한 줄로 그려 같은 의도로 되읽는다", () => {
    const { intents } = intentsOfRows([row("사실만 저장한다.", { id: "principle:data.facts-only", 종류: "principle", 판: 2 }, "상태는 계산한다.\n— 왜: 어긋난다.")]);
    expect(parseIntents(renderIntents("원칙이에요.", intents)).intents).toEqual([{ id: "principle:data.facts-only", kind: "principle", title: "사실만 저장한다", rev: 2, text: "상태는 계산한다. — 왜: 어긋난다.", line: 3, links: [] }]);
  });

  it("맥락과 속성(한 줄·실리는 때·경로 등)도 행 → 사본 → 같은 의도로 되읽는다", () => {
    const rows = [
      row("사실만 저장한다", { id: "principle:data.facts-only", 종류: "원칙", 판: 1, "한 줄": "상태는 계산한다", "실리는 때": "늘" }, "상태는 계산한다."),
      row("모델 바꾸기", { id: "rule:model.change", 종류: "규칙", 판: 1, "실리는 때": "경로", 경로: "packages/core/**", "지키는 것": "model.test.ts" }, "칸을 더하면 대응도 더한다."),
      row("항목", { id: "concept:item", 종류: "개념", 판: 1, "설명하는 맥락": [ref("context:data.model")] }),
      row("데이터 모델", { id: "context:data.model", 종류: "맥락", 판: 2, "따르는 규칙": [ref("rule:model.change")], "따르는 원칙": "`principle:data.facts-only`", "적용 조건": "서버, DB 마이그레이션", 상태: "쓰는 중" }, "일정과 할 일은 항목 하나다."),
    ];
    const { intents, problems } = intentsOfRows(rows);
    expect(problems).toEqual([]);
    const text = renderIntents("머리말.", intents);
    expect(text).toContain("- **사실만 저장한다.** 상태는 계산한다. `principle:data.facts-only` · 판 1\n  - 한 줄: 상태는 계산한다\n  - 실리는 때: 늘\n");
    expect(text).toContain("## 맥락\n\n### 데이터 모델\n`context:data.model` · 판 2\n\n일정과 할 일은 항목 하나다.\n- 따르는 규칙: `rule:model.change`\n- 따르는 원칙: `principle:data.facts-only`\n- 상태: 쓰는 중\n- 적용 조건: 서버, DB 마이그레이션");
    const back = parseIntents(text);
    expect(back.problems).toEqual([]);
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect(back.intents.map(({ line: _, ...x }) => ({ ...x, links: x.links.map(({ rev: __, ...l }) => l) })).sort(byId)).toEqual([...intents].sort(byId));
  });

  it("옛 앞머리(spec) id도 종류 칸의 종류로 사본을 오가고, 코드 표시와 이어진다", () => {
    const { intents, problems } = intentsOfRows([
      row("첫 규칙", { id: "spec:x.first", 종류: "규칙", 판: 1 }, "규칙 글."),
      row("첫 명령", { id: "spec:x.run", 종류: "명령", 판: 2, "지키는 규칙": [ref("spec:x.first")] }, "명령 글."),
    ]);
    expect(problems).toEqual([]);
    const back = parseIntents(renderIntents("스펙이에요.", intents));
    expect(back.problems).toEqual([]);
    expect(back.intents.map((x) => [x.id, x.kind, x.rev, x.links.map((l) => l.to)])).toEqual([["spec:x.run", "command", 2, ["spec:x.first"]], ["spec:x.first", "rule", 1, []]]);
    const mark = "@" + "intent"; // 이 시험 파일이 표시로 읽히지 않게
    expect(intentMarks(`// ${mark} spec:x.run@2 rule:a.b@1`)).toEqual([{ id: "spec:x.run", rev: 2, line: 1 }, { id: "rule:a.b", rev: 1, line: 1 }]);
    // 종류를 알 묶음 머리가 없으면 짐작하지 않고, 모르는 앞머리는 그대로 문제다
    expect(parseIntents("### a\n`spec:a` · 판 1").problems).toHaveLength(1);
    expect(parseIntents("## 규칙\n### a\n`rul:a` · 판 1").problems).toHaveLength(1);
    expect(intentsOfRows([row("a", { id: "rul:a", 종류: "규칙", 판: 1 })]).problems).toHaveLength(1);
  });

  it("고를 수 없는 속성 값과 겹친 속성은 문제로 남긴다", () => {
    expect(intentsOfRows([row("a", { id: "rule:a", 종류: "규칙", 판: 1, "실리는 때": "가끔" })]).problems).toEqual(['행 "a": "실리는 때"는 늘·경로·부를 때 가운데 하나예요(지금 가끔)']);
    expect(parseIntents("### a\n`rule:a` · 판 1\n- 상태: 물림\n- 상태: 안 씀").problems.map((p) => p.message)).toEqual(['"상태"는 쓰는 중·안 씀·초안 가운데 하나예요(지금 물림)', '"상태"가 두 번 있어요']);
    // 원칙 목록 줄 아래 들여 쓰지 않은 줄은 원칙에 붙지 않는다(예전처럼 무시)
    expect(parseIntents("- **a.** b `principle:a` · 판 1\n- 한 줄: c").intents[0]).not.toHaveProperty("attrs");
  });

  it("색인(context.split): 원칙은 굵은 문장 + id(+ 적용 조건)만, 실리는 때가 늘이면 전문, 안 쓰는 원칙은 빠진다", () => {
    const { intents } = intentsOfRows([
      row("사실만 저장한다", { id: "principle:data.facts-only", 종류: "원칙", 판: 2 }, "상태는 계산한다."),
      row("3방향으로 합친다", { id: "principle:data.three-way", 종류: "원칙", 판: 1, "적용 조건": "외부 연동" }, "모르는 칸도 둔다."),
      row("검사로 막는다", { id: "principle:meta.check", 종류: "원칙", 판: 1, "실리는 때": "늘" }, "훅과 시험."),
      row("물린 원칙", { id: "principle:data.old", 종류: "원칙", 판: 1, 상태: "안 씀" }, "옛 글."),
    ]);
    const text = renderIntents("머리말.", intents);
    expect(agentText(text, { index: true })).toBe("머리말.\n\n- **사실만 저장한다.** `principle:data.facts-only`\n- **3방향으로 합친다.** `principle:data.three-way` (외부 연동)\n- **검사로 막는다.** 훅과 시험. `principle:meta.check` · 판 1");
    // 색인이 아니면 그대로
    expect(agentText(text)).toContain("상태는 계산한다.");
  });

  it("적용 조건(intent.when): 조건이 하나라도 맞으면 싣고, 하나도 맞지 않으면 빼고 끝에 id만 남긴다. 조건 없는 원칙은 늘 싣는다", () => {
    const { intents } = intentsOfRows([
      row("사실만 저장한다", { id: "principle:data.facts-only", 종류: "원칙", 판: 2 }, "상태는 계산한다."),
      row("3방향으로 합친다", { id: "principle:data.three-way", 종류: "원칙", 판: 1, "적용 조건": "외부 연동" }, "모르는 칸도 둔다."),
      row("서버가 판단한다", { id: "principle:code.server-judges", 종류: "원칙", 판: 1, "적용 조건": "서버, 클라이언트 앱" }, "클라이언트는 그린다."),
    ]);
    const text = renderIntents("머리말.", intents);
    expect(agentText(text, { index: true, when: new Set(["서버"]) })).toBe("머리말.\n\n- **사실만 저장한다.** `principle:data.facts-only`\n- **서버가 판단한다.** `principle:code.server-judges` (서버, 클라이언트 앱)\n\n- 이 세션의 적용 조건(서버)에 맞지 않아 싣지 않은 것: `principle:data.three-way`");
    // 선언하지 않으면 모두 싣는다
    expect(agentText(text, { index: true })).toContain("principle:data.three-way` (외부 연동)");
  });

  it("한 줄 색인(메타 규칙): 한 줄 칸이 있는 원칙만 굵은 문장 + 한 줄 + id로, 없는 원칙은 전문", () => {
    const { intents } = intentsOfRows([
      row("정본은 한 곳에", { id: "principle:meta.one", 종류: "원칙", 판: 1, "한 줄": "사본은 만든 것이에요. — 왜: 어긋나요." }, "긴 본문과 까닭."),
      row("판을 올린다", { id: "principle:meta.ver", 종류: "원칙", 판: 2 }, "id는 그대로."),
    ]);
    const text = renderIntents("머리말.", intents);
    expect(agentText(text, { index: "line" })).toBe("머리말.\n\n- **정본은 한 곳에.** 사본은 만든 것이에요. — 왜: 어긋나요. `principle:meta.one`\n- **판을 올린다.** id는 그대로. `principle:meta.ver` · 판 2");
    // title(전역 원칙)은 한 줄 칸이 있어도 굵은 문장과 id만
    expect(agentText(text, { index: "title" })).toBe("머리말.\n\n- **정본은 한 곳에.** `principle:meta.one`\n- **판을 올린다.** `principle:meta.ver`");
    // 제품 원칙 색인은 한 줄 칸이 있으면 함께 싣는다
    expect(agentText(text, { index: true })).toBe("머리말.\n\n- **정본은 한 곳에.** 사본은 만든 것이에요. — 왜: 어긋나요. `principle:meta.one`\n- **판을 올린다.** `principle:meta.ver`");
  });

  it("지시에 실을 글: 속성 줄은 빼고, 안 쓰는 의도는 통째로 뺀다(사본에는 남는다)", () => {
    const { intents } = intentsOfRows([
      row("사실만 저장한다", { id: "principle:data.facts-only", 종류: "원칙", 판: 1, "한 줄": "사실만", "실리는 때": "늘" }, "상태는 계산한다."),
      row("계산한 것에 상태 없음", { id: "principle:data.no-state", 종류: "원칙", 판: 1, 상태: "안 씀" }, "합쳤다."),
      row("규칙 하나", { id: "rule:a.b", 종류: "규칙", 판: 2, 경로: "src/**", "구체화하는 원칙": "`principle:data.facts-only`" }, "본문."),
      row("물린 규칙", { id: "rule:a.c", 종류: "규칙", 판: 1, 상태: "안 씀" }, "옛 본문."),
      row("물린 맥락", { id: "context:a.d", 종류: "맥락", 판: 1, 상태: "안 씀" }, "옛 맥락."),
    ]);
    const text = renderIntents("머리말.\n\n---\n함께 보기", intents);
    expect(agentText(text)).toBe("머리말.\n\n- **사실만 저장한다.** 상태는 계산한다. `principle:data.facts-only` · 판 1\n\n## 규칙\n\n### 규칙 하나\n`rule:a.b` · 판 2\n\n본문.\n- 구체화하는 원칙: `principle:data.facts-only`");
    // 사본에는 모두 남아 id가 이어진다
    expect(parseIntents(text).intents.map((x) => x.id)).toEqual(["principle:data.facts-only", "principle:data.no-state", "rule:a.b", "rule:a.c", "context:a.d"]);
  });

  it("관계가 가리킨 행을 못 읽으면 관계를 모른다고 두고, 까닭(키 범위·원천이 늦음·모름)을 행 id와 함께 문제로 남긴다", () => {
    const rel = (t: object[]) => row("규칙", { id: "rule:a", 종류: "규칙", 판: 1, "구체화하는 원칙": t as never });
    const r = intentsOfRows([rel([ref("principle:meta.one-source"), { id: "p1", values: {}, unread: { error: "HTTP 404" } }, { id: "p2", values: {}, unread: { error: "HTTP 503", cause: "network" } }, { id: "p3", values: {} }])]);
    expect(r.intents[0]!.links).toEqual([{ relation: "구체화하는 원칙", to: "principle:meta.one-source" }]);
    expect([...r.unread]).toEqual(["rule:a"]);
    expect(r.problems).toEqual([
      '행 "규칙": "구체화하는 원칙"가 가리킨 행(p1)을 이 키로 볼 수 없어요(HTTP 404): 가리킨 의도가 이 키가 받은 문서 밖에 있어요',
      '행 "규칙": "구체화하는 원칙"가 가리킨 행(p2)을 원천이 늦거나 끊겨 읽지 못했어요(HTTP 503): 다시 돌리면 읽힐 수 있어요',
      '행 "규칙": "구체화하는 원칙"가 가리킨 행(p3)을 읽지 못했어요(까닭 모름, 키가 그 문서를 보는지 봐요)',
    ]);
    expect(unreadSay({ values: {} })).toBe("가리킨 행을 읽지 못했어요(까닭 모름, 키가 그 문서를 보는지 봐요)");
  });

  it("빈 칸·종류와 다른 id·종류에 맞지 않는 관계는 문제로 남긴다", () => {
    const { intents, problems } = intentsOfRows([row("빈", { id: "rule:a" }), row("어긋남", { id: "concept:b", 종류: "규칙", 판: 1, "걸리는 개념": [ref("concept:c")] }), row("모델", { id: "concept:d", 종류: "개념", 판: 1, "모델 칸": "`field:title`, `field:due`" })]);
    expect(problems).toEqual(['행 "빈": id·종류·판이 비었거나 모양이 달라요', '행 "어긋남": id concept:b가 종류 rule로 시작하지 않아요']);
    expect(intents.find((x) => x.id === "concept:d")!.links).toEqual([{ relation: "모델 칸", to: "field:title" }, { relation: "모델 칸", to: "field:due" }]);
  });
});
