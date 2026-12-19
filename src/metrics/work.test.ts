/** 작업 단위 돌아보기: 기록 읽기, 지난 돌아보기 뒤만, 샌 까닭마다 고칠 곳, 실린 규칙 이벤트, 세우기(훅·지시) */
import { describe, expect, it } from "vitest";
import { CLAUDE_HOOKS, settingsHooks } from "../setup/agents/claude";
import { CODEX_HOOKS } from "../setup/agents/agents-md";
import { agentModule } from "../setup/modules/agent";
import { AGENT_FILE, OLD_AGENT_FILES } from "../setup/domain/agent-cli";
import { SHAPE } from "./domain/event";
import { leakMomentOf, leakOf, renderReview, reviewOf, ruleIdsIn, sinceLastReview, type WorkLine, workFileFor, workFileOf, workLinesOf } from "./domain/work";

const L = (x: object) => JSON.stringify(x);
const lines = (...xs: object[]) => workLinesOf(xs.map(L).join("\n"));

describe("작업 단위 기록", () => {
  it("못 읽는 줄·모르는 줄은 건너뛴다", () => {
    expect(workLinesOf(`${L({ t: "loaded", at: "a", file: "f", reason: "path_glob_match" })}\n{반쯤\n${L({ t: "x" })}\n`)).toHaveLength(1);
  });
  it("지난 돌아보기 뒤의 줄만이 이번 일이다", () => {
    const xs = lines({ t: "leaked", at: "1", rule: "rule:a.b", cause: "missing" }, { t: "reviewed", at: "2" }, { t: "leaked", at: "3", rule: "rule:c.d", cause: "ignored" });
    expect(sinceLastReview(xs).map((l) => (l as Extract<WorkLine, { t: "leaked" }>).rule)).toEqual(["rule:c.d"]);
  });
  it("세션 id에서 파일 이름은 글자만", () => expect(workFileOf("ab/../c d")).toBe("ab____c_d.jsonl"));
  it("세션 id가 없으면 가장 최근에 쓴 기록, 그것도 없으면 none", () => {
    expect(workFileFor("s1", [{ name: "x.jsonl", at: 9 }])).toBe("s1.jsonl");
    expect(workFileFor(undefined, [{ name: "a.jsonl", at: 1 }, { name: "b.jsonl", at: 2 }, { name: "c.txt", at: 3 }])).toBe("b.jsonl");
    expect(workFileFor(undefined, [])).toBe("none.jsonl");
  });
  it("규칙 글에서 의도 id를 읽는다", () => expect(ruleIdsIn("- **x** `rule:draw.no-wait` 경로: `apps/**`\n`context:acme.ios` `rule:draw.no-wait`")).toEqual(["rule:draw.no-wait", "context:acme.ios"]));
});

describe("돌아보기", () => {
  const ids = (f: string) => (f.endsWith("draw.md") ? ["rule:draw.no-wait"] : []);
  const draw = "/r/.claude/rules/dna/draw.md";
  it("못 찾은 규칙은 샌 때 앞에 실렸는지로 고칠 곳을 가른다", () => {
    const r = reviewOf(lines(
      { t: "loaded", at: "2026-11-10T01:00:00.000Z", file: draw, reason: "path_glob_match" },
      { t: "loaded", at: "2026-11-10T01:01:00.000Z", file: draw, reason: "path_glob_match" },
      { t: "leaked", at: "2026-11-10T03:00:00.000Z", rule: "rule:draw.no-wait", cause: "unfound", of: "2026-11-10T02:00:00.000Z" },
      { t: "leaked", at: "2026-11-10T03:01:00.000Z", rule: "rule:copy.tone", cause: "unfound" },
      { t: "leaked", at: "2026-11-10T03:02:00.000Z", rule: "unknown", cause: "missing" },
    ), ids);
    expect(r.loaded).toHaveLength(1);
    expect(r.leaks.map((l) => [l.rule, l.loaded])).toEqual([["rule:draw.no-wait", "before"], ["rule:copy.tone", "no"], ["unknown", "no"]]);
    expect(r.leaks.map((l) => l.fix.split(":")[0])).toEqual(["샌 때 앞에 실렸는데 못 찾았어요", "실리지 않았어요", "원천에 행을 더해요(저장소 규칙은 그 저장소 원천, 전역 규칙은 `node .neuron/neuron.mjs propose`)"]);
    expect(renderReview(r, "L")).toContain("샌 규칙 3개");
    expect(renderReview(r, "L")).toContain("실림(샌 때 앞)");
  });
  it("반례: 샌 뒤에 실린 규칙은 실렸는데 못 찾음이 아니다. 샌 기록이 나중에 적혀 그 앞 줄에 있어도 시각으로 가른다", () => {
    const r = reviewOf(lines(
      { t: "loaded", at: "2026-11-10T02:30:00.000Z", file: draw, reason: "path_glob_match" },
      { t: "leaked", at: "2026-11-10T03:00:00.000Z", rule: "rule:draw.no-wait", cause: "unfound", of: "2026-11-10T02:00:00.000Z" },
    ), ids);
    expect(r.leaks[0]).toMatchObject({ loaded: "after", fix: expect.stringContaining("샌 뒤에야 실렸어요") });
    // 샌 때가 없어도 샌 기록 뒤에만 실렸으면 뒤다
    const late = reviewOf(lines({ t: "leaked", at: "2026-11-10T01:00:00.000Z", rule: "rule:draw.no-wait", cause: "unfound" }, { t: "loaded", at: "2026-11-10T01:05:00.000Z", file: draw, reason: "x" }), ids);
    expect(late.leaks[0]!.loaded).toBe("after");
  });
  it("샌 때가 없고 샌 기록 앞에 실렸으면 차례를 모른다: 단정해 진단하지 않고 --at을 알린다", () => {
    const r = reviewOf(lines({ t: "loaded", at: "2026-11-10T01:00:00.000Z", file: draw, reason: "x" }, { t: "leaked", at: "2026-11-10T02:00:00.000Z", rule: "rule:draw.no-wait", cause: "unfound" }), ids);
    expect(r.leaks[0]).toMatchObject({ loaded: "unknown", fix: expect.stringContaining("--at") });
    expect(r.leaks[0]!.fix).not.toContain("문장을 짧게");
  });
  it("샌 때 읽기: UTC ISO 시각만, 지금보다 늦으면 안 된다", () => {
    const now = "2026-11-10T02:00:00.000Z";
    expect(leakMomentOf(undefined, now)).toEqual({ of: null });
    expect(leakMomentOf("2026-11-10T01:23Z", now)).toEqual({ of: "2026-11-10T01:23:00.000Z" });
    expect(leakMomentOf("2026-11-10T01:23:04.5Z", now)).toEqual({ of: "2026-11-10T01:23:04.500Z" });
    expect(leakMomentOf("2026-11-10T01:23:00+09:00", now)).toHaveProperty("error");
    expect(leakMomentOf("어제", now)).toHaveProperty("error");
    expect(leakMomentOf("2026-11-10", now)).toHaveProperty("error");
    expect(leakMomentOf("2026-11-11T00:00:00Z", now)).toHaveProperty("error");
  });
  it("샌 것 적기: 고장을 본 곳(ref)·반영한 곳(fixed)·샌 때(happened)를 재기 초안에 싣고, 주소 모양이 아니면 막는다", () => {
    const now = "2026-11-10T02:00:00.000Z";
    const ok = leakOf({ rule: "rule:a.b", cause: "misread", at: "2026-11-10T01:00Z", ref: "ee2eebb41080282e7d9e#1", fixed: "https://github.com/o/r/pull/7", rev: 2 }, now, SHAPE);
    expect(ok).toEqual({
      line: { t: "leaked", at: now, rule: "rule:a.b", cause: "misread", of: "2026-11-10T01:00:00.000Z" },
      draft: { kind: "rule.leaked", rule: "rule:a.b", cause: "misread", rev: 2, happened: "2026-11-10T01:00:00.000Z", ref: "ee2eebb41080282e7d9e#1", fixed: "https://github.com/o/r/pull/7" },
    });
    expect(leakOf({ rule: "unknown", cause: "missing" }, now, SHAPE)).toEqual({ line: { t: "leaked", at: now, rule: "unknown", cause: "missing" }, draft: { kind: "rule.leaked", rule: "unknown", cause: "missing" } });
    expect(leakOf({ rule: "rule:a.b", cause: "missing", ref: "a b" }, now, SHAPE)).toHaveProperty("error");
    expect(leakOf({ rule: "rule:a.b", cause: "missing", fixed: "x".repeat(201) }, now, SHAPE)).toHaveProperty("error");
    expect(leakOf({ rule: "rule:a.b", cause: "nope" }, now, SHAPE)).toHaveProperty("error");
    expect(leakOf({ rule: "not an id", cause: "missing" }, now, SHAPE)).toHaveProperty("error");
  });
  it("반영한 때는 반영한 곳과 함께, 샌 때보다 이르지 않게 적는다", () => {
    const now = "2026-11-27T00:00:00.000Z", x = { rule: "rule:a.b", cause: "ignored", at: "2026-11-16T00:00Z", ref: "feedback:r1", fixed: "https://github.com/o/r/pull/7" };
    expect(leakOf({ ...x, fixedAt: "2026-11-17T09:30Z" }, now, SHAPE)).toMatchObject({ draft: { happened: "2026-11-16T00:00:00.000Z", fixed_at: "2026-11-17T09:30:00.000Z" } });
    expect(leakOf({ ...x, fixedAt: "2026-11-15T00:00Z" }, now, SHAPE)).toEqual({ error: "반영한 때(2026-11-15T00:00:00.000Z)가 샌 때(2026-11-16T00:00:00.000Z)보다 일러요" });
    expect(leakOf({ ...x, fixed: undefined, fixedAt: "2026-11-17T00:00Z" }, now, SHAPE)).toHaveProperty("error");
    expect(leakOf({ ...x, fixedAt: "어제" }, now, SHAPE)).toHaveProperty("error");
  });
  it("샌 것이 없으면 적지 않은 교정을 묻는다(받은 명령으로)", () => expect(renderReview(reviewOf([], ids), "node .neuron/agent.mjs leak <규칙 id> --cause <까닭>")).toContain("`node .neuron/agent.mjs leak <규칙 id> --cause <까닭>`"));
});

describe("세우기", () => {
  it("의도를 켠 저장소면 선언 없이 켜지고, 어느 하네스에나 입구와 훅 아홉을 낸다(돌아보기는 일하는 세션에 싣지 않는다)(나중에 실린 글은 loaded, 고치기 직전 자리 판정은 place, 턴 끝 검사는 edit·paths·end·guard, 받은함이 있으면 inbox도)", () => {
    expect(agentModule.enabled({ project: { name: "x" } } as never)).toBe(false);
    expect(agentModule.enabled({ project: { name: "x" }, intent: {} } as never)).toBe(true);
    const c = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents" } } as never, {} as never);
    expect(c.setup?.sections?.map((x) => x.id)).not.toContain("review");
    expect(c.edits?.map((e) => [e.path, !!e.remove])).toEqual([[AGENT_FILE, false], [".gitignore", false], ...OLD_AGENT_FILES.map((p) => [p, true])]);
    expect(c.edits?.find((e) => e.path === AGENT_FILE)?.at).toBe("session");
    const hooks = settingsHooks({}, c.setup!.hooks!, CLAUDE_HOOKS);
    expect(hooks.InstructionsLoaded?.[0]).toMatchObject({ matcher: "path_glob_match|nested_traversal", hooks: [{ async: true }] });
    expect(c.setup!.hooks!.map((h) => h.run)).toEqual(["start", "tool", "stop", "loaded", "place", "edit", "paths", "end", "said", "learn", "guard"].map((m) => `${AGENT_FILE} ${m}`));
    // 막는 훅(고치기 직전 자리 판정, 턴 끝 검사)과 그 앞에 고친 경로를 적는 훅만 기다린다: 나머지는 세션을 늦추지 않게 async
    expect(c.setup!.hooks!.filter((h) => !h.async).map((h) => h.run)).toEqual(["place", "edit", "paths", "end", "said", "learn", "guard"].map((m) => `${AGENT_FILE} ${m}`));
    expect(hooks.PostToolUse?.find((e) => e.matcher === CLAUDE_HOOKS.editTools)).toBeTruthy();
    expect(hooks.PreToolUse?.find((e) => e.matcher === CLAUDE_HOOKS.editTools)?.hooks[0]?.command).toContain(`${AGENT_FILE} place`);
    // 같은 공통 훅을 Codex 몫으로 만들면 편집 줄은 Codex 어댑터의 도구 이름(apply_patch)이고, Codex가 모르는 때(나중에 실린 글)는 달지 않는다
    const codexHooks = settingsHooks({}, c.setup!.hooks!, CODEX_HOOKS);
    expect(codexHooks.PreToolUse?.find((e) => e.matcher === CODEX_HOOKS.editTools)?.hooks[0]?.command).toContain(`${AGENT_FILE} place`);
    expect(codexHooks.PostToolUse?.find((e) => e.matcher === CODEX_HOOKS.editTools)?.hooks[0]?.command).toContain(`${AGENT_FILE} edit`);
    expect(codexHooks.InstructionsLoaded).toBeUndefined();
    // 끈 저장소엔 달지 않는다
    // 받은함을 선언한 저장소엔 세션 열 때 받은 요청 싣기(inbox)를 기다리는 훅으로 단다
    const withInbox = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents", source: { origin: "https://o", docPath: "/d/{id}", header: "h", keyEnv: "K" } }, feedback: { inbox: "9148730e-fd74-4b9e-9cb5-ba83d6d55969" } } as never, {} as never);
    expect(withInbox.setup!.hooks!.find((h) => h.run === `${AGENT_FILE} inbox`)).toMatchObject({ event: "session-start", timeoutSec: 10 });
    expect(withInbox.setup!.hooks!.find((h) => h.run === `${AGENT_FILE} inbox`)?.async).toBeFalsy();
    const off = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents" }, guards: false } as never, {} as never);
    expect(off.setup!.hooks!.map((h) => h.run)).not.toContain(`${AGENT_FILE} guard`);
    const codex = agentModule.contribute({ project: { name: "x" }, intent: { dir: "intents" } } as never, {} as never);
    expect(codex.edits?.[0]?.path).toBe(AGENT_FILE);
    // 하네스가 Codex 하나뿐이어도 훅은 다 낸다: 무엇을 달지는 하네스 어댑터가 사실로 고른다(모듈은 하네스 이름을 모른다)
    expect(codex.setup?.hooks?.map((h) => h.run)).toEqual(c.setup!.hooks!.map((h) => h.run));
  });
});
