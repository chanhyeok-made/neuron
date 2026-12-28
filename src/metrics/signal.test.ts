/** 쓰는 만큼 쌓이는 재기(순수): 가림(허용한 칸만), 노출·연 때·턴 뽑기. 만든 스크립트를 실제로 돌리는 시험은 src/agent.e2e.test.ts */
import { describe, expect, it } from "vitest";
import { checkEvent, eventProblems, SHAPE } from "./domain/event";
import { claudeTurnLogOf } from "../setup/domain/harness/claude-code";
import { exposureOf, openedOf, repoOfUrl, revsIn, turnOf } from "./domain/signal";
import { reviewOf, renderReview, workLinesOf } from "./domain/work";

const stamped = { schema: 2, id: "u1", at: "2026-11-03T00:00:00.000Z", repo: "o/r", session: "s1" };

describe("가림(checkEvent)", () => {
  it("종류마다 허용한 칸만 지난다", () => {
    expect(checkEvent({ ...stamped, kind: "session.started", source: "hook", agent: "claude-code", rules: ["rule:neuron.merge-own@1"], index: [], chars: 10, start: "startup" }, SHAPE)).toEqual([]);
    expect(checkEvent({ ...stamped, kind: "session.started", source: "hook", prompt: "비밀 계획" }, SHAPE)).toEqual(["session.started에 없는 칸 prompt"]);
    expect(checkEvent({ ...stamped, kind: "turn.ended", source: "hook", rule: "rule:a.b" }, SHAPE)).toEqual(["turn.ended에 없는 칸 rule"]);
  });
  it("세션 시작은 지어진 커밋(sha 40자나 unknown)만 싣는다", () => {
    const sha = "dc1a59e".padEnd(40, "0");
    expect(eventProblems({ kind: "session.started", source: "hook", commit: sha })).toEqual([]);
    expect(eventProblems({ kind: "session.started", source: "hook", commit: "unknown" })).toEqual([]);
    for (const commit of ["dc1a59e", sha.toUpperCase(), "main", `${sha}0`]) expect(eventProblems({ kind: "session.started", source: "hook", commit })).toHaveLength(1);
    expect(eventProblems({ kind: "turn.ended", source: "hook", commit: sha })).toHaveLength(1);
  });
  it("세션 시작의 entry는 kept만 싣는다", () => {
    expect(eventProblems({ kind: "session.started", source: "hook", entry: "kept" })).toEqual([]);
    expect(eventProblems({ kind: "session.started", source: "hook", entry: "stale" as never })).toHaveLength(1);
    expect(eventProblems({ kind: "turn.ended", source: "hook", entry: "kept" })).toHaveLength(1);
  });
  it("글 칸에 코드·대화가 섞이면 막는다", () => {
    expect(eventProblems({ kind: "turn.ended", source: "hook", model: "claude opus 그리고 이 코드 const x = 1" })).toHaveLength(1);
    expect(eventProblems({ kind: "session.started", source: "hook", rules: ["rule:neuron.merge-own"] })).toHaveLength(1);
    expect(eventProblems({ kind: "turn.ended", source: "hook", tools: { bash: 1, "rm -rf": 2 } as never })).toHaveLength(1);
    expect(eventProblems({ kind: "turn.ended", source: "hook", tokens: { input: -1 } })).toHaveLength(1);
    expect(checkEvent({ ...stamped, repo: "o/r; DROP", kind: "rule.opened", source: "hook", rule: "rule:a.b" }, SHAPE)).toHaveLength(1);
  });
  it("규칙 이벤트에는 규칙 id가 있어야 한다", () => {
    expect(eventProblems({ kind: "rule.opened", source: "hook" })).toEqual(["규칙 id(rule)가 없어요"]);
  });
});

describe("노출·연 때·도구·판", () => {
  const agents = "## 메타\n- **규칙은 한 곳에.** `principle:meta.one-source` · 판 1\n## 원칙\n- **사실만.** `principle:data.facts-only`\n- **모름.** `principle:data.nope`\n- 구체화: `principle:meta.layers@3`";
  const copy = "- **사실만.** `principle:data.facts-only` · 판 2\n- **층.** `principle:meta.layers` · 판 3";
  it("전문으로 실린 규칙(판이 붙은 것)과 색인으로만 실린 규칙(판은 사본에서)을 가른다. 판을 모르는 id는 넣지 않는다", () => {
    expect(exposureOf([agents], [copy])).toEqual({ rules: ["principle:meta.one-source@1"], index: ["principle:data.facts-only@2"], chars: agents.length });
  });
  it("사본의 판을 읽는다", () => expect(revsIn([copy])).toEqual({ "principle:data.facts-only": 2, "principle:meta.layers": 3 }));
  it("셸 명령에서 연 의도 id만 뽑는다", () => {
    expect(openedOf("npx dna intent show principle:data.facts-only && npx dna intent show 'rule:neuron.merge-own@1'; ls")).toEqual(["principle:data.facts-only", "rule:neuron.merge-own"]);
    expect(openedOf("npx dna intent impact principle:data.facts-only")).toEqual([]);
    expect(openedOf(undefined)).toEqual([]);
  });
  it("명령으로 부른 때만 센다(다른 명령의 글에 든 것은 세지 않는다)", () => {
    expect(openedOf(`echo '{"tool_input":{"command":"npx dna intent show principle:data.facts-only"}}' | node x.mjs tool`)).toEqual([]);
    expect(openedOf('grep -n "dna intent show rule:a.b" README.md')).toEqual([]);
    expect(openedOf("cd /r && DNA_X=1 npx --no-install dna intent show rule:a.b | head")).toEqual(["rule:a.b"]);
    expect(openedOf("ls\nnpx dna intent show rule:c.d")).toEqual(["rule:c.d"]);
    expect(openedOf("(npx dna intent show rule:e.f)")).toEqual(["rule:e.f"]);
    // 실행기(도식 7c)로 부른 것도 같다
    expect(openedOf("node .dna/dna.mjs intent show rule:g.h && node ./.dna/dna.mjs intent show 'principle:i.j@2'")).toEqual(["rule:g.h", "principle:i.j"]);
    expect(openedOf("node .dna/dna.mjs intent impact rule:g.h")).toEqual([]);
  });
  it("에이전트 입구(.dna/agent.mjs show)도 연 것으로 센다", () => {
    expect(openedOf("node .dna/agent.mjs show principle:meta.progressive")).toEqual(["principle:meta.progressive"]);
    expect(openedOf("./.dna/agent.mjs show 'rule:neuron.private@1' && ls")).toEqual(["rule:neuron.private"]);
    expect(openedOf("node .dna/agent.mjs leak rule:neuron.private --cause ignored")).toEqual([]);
    // 어느 자리에서 불러도 같다: 저장소 위에서 뜬 클라우드 세션은 절대·상대 경로로 부른다(2026-11-08 시험표: 절대 경로로 연 것이 빠짐)
    expect(openedOf("node /home/user/shoebox/.dna/agent.mjs show principle:code.one-owner")).toEqual(["principle:code.one-owner"]);
    expect(openedOf("cd /home/user && node shoebox/.dna/agent.mjs show context:shoebox.meds 2>&1 | head")).toEqual(["context:shoebox.meds"]);
    expect(openedOf('"$CLAUDE_PROJECT_DIR"/.dna/agent.mjs show rule:a.b')).toEqual(["rule:a.b"]);
    expect(openedOf("node /r/.dna/dna.mjs intent show rule:c.d")).toEqual(["rule:c.d"]);
    expect(openedOf("cat /r/.dna/agent.mjs show rule:e.f")).toEqual([]);
    expect(openedOf("node .dna/metrics/signal.mjs show rule:neuron.private")).toEqual([]);
  });
  it("저장소 이름: GitHub 주소와 세션 프록시 주소", () => {
    expect(repoOfUrl("https://github.com/o/r.git\n")).toBe("o/r");
    expect(repoOfUrl("http://local_proxy@127.0.0.1:1234/git/o/r")).toBe("o/r");
    expect(repoOfUrl("git@github.com:o/r.git")).toBe("o/r");
    // 로컬 git 프록시: 토큰 마디 뒤의 끝 두 마디(2026-12-08까지 unknown으로 쌓였다)
    expect(repoOfUrl("http://127.0.0.1:61662/gh/ayjugTmZ_LwG-dj6/acme/app.git\n")).toBe("acme/app");
    expect(repoOfUrl("/Users/me/work/repo")).toBeUndefined();
    expect(repoOfUrl("https://example.com/")).toBeUndefined();
    expect(repoOfUrl(null)).toBeUndefined();
  });
});

const T = (x: object) => JSON.stringify(x);
/** 실제 Claude transcript 모양(2026-11-03 이 세션에서 본 칸): 응답 하나가 내용 조각마다 줄로 오고 usage는 같다 */
const transcript = [
  T({ type: "user", promptId: "p1", message: { role: "user", content: "앞 턴" } }),
  T({ type: "assistant", version: "2.1.317", message: { id: "m0", model: "claude-opus-5-5", usage: { input_tokens: 100, output_tokens: 1 }, content: [] } }),
  T({ type: "user", promptId: "p2", message: { role: "user", content: "ㄱㄱ" } }),
  T({ type: "assistant", version: "2.1.317", message: { id: "m1", model: "claude-opus-5-5", usage: { input_tokens: 2, output_tokens: 10, cache_read_input_tokens: 500, cache_creation_input_tokens: 30 }, content: [{ type: "thinking" }] } }),
  T({ type: "assistant", version: "2.1.317", message: { id: "m1", model: "claude-opus-5-5", usage: { input_tokens: 2, output_tokens: 10, cache_read_input_tokens: 500, cache_creation_input_tokens: 30 }, content: [{ type: "tool_use", id: "t1", name: "Bash" }] } }),
  T({ type: "user", promptId: "p2", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1" }] } }),
  T({ type: "assistant", isSidechain: true, message: { id: "s1", usage: { input_tokens: 999 }, content: [{ type: "tool_use", id: "t9", name: "Read" }] } }),
  T({ type: "assistant", message: { id: "m2", model: "claude-opus-5-5", usage: { input_tokens: 3, output_tokens: 20 }, content: [{ type: "tool_use", id: "t2", name: "mcp__notes__edit_doc" }, { type: "tool_use", id: "t3", name: "Edit" }] } }),
  "{반쯤 쓴 줄",
];

/** Claude 기록을 하네스 어댑터로 읽어 요약한다(기록 모양 시험은 setup/domain/harness/transcript.test.ts) */
const turnOfClaude = (lines: readonly string[], promptId?: string) => { const log = claudeTurnLogOf(lines, promptId); return log && turnOf(log, SHAPE); };

describe("턴(turnOf)", () => {
  it("마지막 턴의 응답마다 토큰을 한 번씩, 도구는 종류마다, 곁가지는 빼고 센다", () => {
    expect(turnOfClaude(transcript, "p2")).toEqual({ calls: 2, tools: { bash: 1, mcp: 1, edit: 1 }, tokens: { input: 5, output: 30, cacheRead: 500, cacheWrite: 30 }, context: { start: 532, end: 3, peak: 532 }, grew: {}, model: "claude-opus-5-5", version: "2.1.317" });
  });
  it("컨텍스트가 는 만큼을 그 사이에 돌아온 도구 이름마다 센다(한 응답이 여러 줄이어도, 도구가 둘이면 나눠서, 도구가 없으면 사람 말 몫)", () => {
    const at = (id: string, size: number, content: object[]) => T({ type: "assistant", message: { id, usage: { input_tokens: 1, cache_read_input_tokens: size - 1 }, content } });
    const lines = [
      T({ type: "user", promptId: "p", message: { role: "user", content: "제보 처리해줘" } }),
      at("a", 1000, [{ type: "thinking" }]),
      at("a", 1000, [{ type: "tool_use", id: "u1", name: "mcp__notes__list_docs" }]),
      at("b", 18000, [{ type: "tool_use", id: "u2", name: "Bash" }, { type: "tool_use", id: "u3", name: "Read" }]),
      at("c", 20000, [{ type: "text" }]),
      at("d", 20500, []),
      at("e", 9000, [{ type: "tool_use", id: "u4", name: "rm -rf /; 이건 이름이 아니다" }]),
      at("f", 9100, []),
    ];
    const t = turnOfClaude(lines, "p")!;
    expect(t.context).toEqual({ start: 1000, end: 9100, peak: 20500 });
    expect(t.grew).toEqual({ "mcp__notes__list_docs": 17000, Bash: 1000, Read: 1000, prompt: 500, other: 100 });
    expect(eventProblems({ kind: "turn.ended", source: "hook", context: t.context, grew: t.grew })).toEqual([]);
  });
  it("grew는 도구 이름 모양만, 다섯까지(내용이 섞여 나가지 않게)", () => {
    expect(eventProblems({ kind: "turn.ended", source: "hook", grew: { "cat secret.txt": 1 } })).toHaveLength(1);
    expect(eventProblems({ kind: "turn.ended", source: "hook", grew: { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1 } })).toHaveLength(1);
    expect(eventProblems({ kind: "turn.ended", source: "hook", context: { start: 1, middle: 2 } as never })).toHaveLength(1);
  });
  it("턴 id가 없으면 마지막으로 사람이 쓴 글부터 센다(도구 결과 줄은 사람의 말이 아니다)", () => expect(turnOfClaude(transcript)?.calls).toBe(2));
  it("사람의 줄을 못 찾으면 null(0을 채우지 않는다)", () => expect(turnOfClaude([T({ type: "summary" })])).toBeNull());
});

describe("돌아보기가 연 본문을 본다", () => {
  it("본문을 열었는데 못 찾았다고 샌 규칙은 문장을 고친다", () => {
    const r = reviewOf(workLinesOf([T({ t: "opened", at: "1", rule: "principle:data.facts-only" }), T({ t: "leaked", at: "3", rule: "principle:data.facts-only", cause: "unfound", of: "2" })].join("\n")), () => []);
    expect(r.opened).toEqual(["principle:data.facts-only"]);
    expect(r.leaks[0]).toMatchObject({ opened: "before", fix: expect.stringContaining("문장을 고치고") });
    expect(renderReview(r, "LEAK")).toContain("색인에서 본문을 연 의도 1개");
  });
  it("샌 뒤에 연 규칙은 못 찾은 것 그대로다(막힌 뒤 찾은 것): 연 때로 가른다. 샌 때 뒤 샌 기록 앞에 연 것도 뒤다", () => {
    const r = reviewOf(workLinesOf([T({ t: "leaked", at: "1", rule: "rule:a.b", cause: "unfound" }), T({ t: "opened", at: "2", rule: "rule:a.b" })].join("\n")), () => []);
    expect(r.leaks[0]).toMatchObject({ opened: "after", fix: expect.stringContaining("실리는 때·경로") });
    expect(renderReview(r, "LEAK")).toContain("열었음(샌 뒤에만)");
    const fixing = reviewOf(workLinesOf([T({ t: "opened", at: "2", rule: "rule:a.b" }), T({ t: "leaked", at: "3", rule: "rule:a.b", cause: "unfound", of: "1" })].join("\n")), () => []);
    expect(fixing.leaks[0]).toMatchObject({ opened: "after", fix: expect.stringContaining("실리는 때·경로") });
  });
});

