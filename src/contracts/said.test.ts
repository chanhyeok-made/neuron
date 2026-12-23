import { describe, expect, it } from "vitest";
import { SAID_PREFIX, saidCue, saidLocalOf, saidMarkBody, saidNudgeText, saidLinesOf, saidOpen, saidRefOf, saidToNudge, type SaidMessage } from "./said";

/**
 * 사람이 원칙·역할을 말하는 꼴의 보기 글 셋(지어낸 글: 역할을 묻는 말, 늘 지킬 것을 부탁하는 말, 다른 에이전트에게 맡기라는 말).
 * 이 일을 낳은 실제 사람 글로 같은 것을 보는 시험은 우리 층(src/our/said-real.test.ts)에 있다: 사람이 쓴 글은 공개 트리에 싣지 않는다
 */
const REAL = {
  53: "모든 에이전트가 맥락과 메모리를 아껴 쓰는지 살피고 줄일 길을 제안하는 역할도 해야 하는데, 그렇게 하고 있어?",
  55: "좋아. 아끼되 질은 떨어지지 않게 늘 앞뒤를 재 줘. 혼자 짐작하지 말고 잰 값과 자료로 정해.\n이런 건 원칙에 넣고 있지?",
  59: "이런 말을 하면 원칙으로 제안하거나 넣는 일을 모든 에이전트가 챙기게 하려면 어떻게 할지 고민해서 맡겨 줘",
} as const;
const CONV = "feb30c2f60eed0ab2efa";
const OWNER = "0000000000000b03";
const AGENT = "0000000000000b06";
const msg = (seq: number, from: string, body: string, refs?: string[]): SaidMessage => ({ seq, from, body, at: "2026-11-14T05:00:00.000Z", ...(refs ? { refs } : {}) });

describe("거르기(saidCue)", () => {
  it("원칙·역할을 말하는 꼴의 글 셋이 모두 후보다", () => {
    for (const body of Object.values(REAL)) expect(saidCue(body)).toBe(true);
  });
  it("낱말 없이 줄여 옮긴 말도 말끝(않게)으로 잡는다", () => {
    expect(saidCue("효율화는 성능을 떨어뜨리지 않게, 실측과 연구 자료로")).toBe(true);
  });
  it("그 자리 일만 말하는 글은 후보가 아니다", () => {
    expect(saidCue("PR 올렸어?")).toBe(false);
    expect(saidCue("ㅇㅋ 고마워")).toBe(false);
  });
});

describe("판정 없는 사람 글(saidOpen)", () => {
  const messages = [msg(53, OWNER, REAL[53]), msg(54, AGENT, "원칙에 넣을게요"), msg(55, OWNER, REAL[55]), msg(56, OWNER, "PR 올렸어?"), msg(59, OWNER, REAL[59])];
  it("사람(주인) 글 가운데 후보만, 에이전트 글은 빼고", () => {
    expect(saidOpen({ conv: CONV, owner: OWNER, messages, local: { settled: [], nudged: [] }, cue: true }).map((m) => m.seq)).toEqual([53, 55, 59]);
  });
  it("cue가 false면 사람 글 모두", () => {
    expect(saidOpen({ conv: CONV, owner: OWNER, messages, local: { settled: [], nudged: [] }, cue: false }).map((m) => m.seq)).toEqual([53, 55, 56, 59]);
  });
  it("대화 안의 판정 글(refs said:<대화>#<차례>)이 있으면 정한 것이다. 다른 대화를 가리키는 판정은 세지 않는다", () => {
    const marked = [...messages, msg(60, AGENT, "넣었어요", [`${SAID_PREFIX}${CONV}#53`, `${SAID_PREFIX}aaaaaaaaaaaaaaaaaaaa#55`])];
    expect(saidOpen({ conv: CONV, owner: OWNER, messages: marked, local: { settled: [], nudged: [] }, cue: true }).map((m) => m.seq)).toEqual([55, 59]);
  });
  it("시작한 때(since)보다 앞선 글은 올리지 않는다(켜는 날의 옛 글)", () => {
    const later = [...messages, { ...msg(70, OWNER, "앞으로 늘 실측으로"), at: "2026-11-14T06:00:00.000Z" }];
    expect(saidOpen({ conv: CONV, owner: OWNER, messages: later, local: { settled: [], nudged: [] }, cue: true, since: "2026-11-14T05:30:00.000Z" }).map((m) => m.seq)).toEqual([70]);
  });
  it("이 기기에서 정한 것(규칙 아님)은 다시 올리지 않는다", () => {
    expect(saidOpen({ conv: CONV, owner: OWNER, messages, local: { settled: [55], nudged: [] }, cue: true }).map((m) => m.seq)).toEqual([53, 59]);
  });
});

describe("끝 훅이 알릴 차례", () => {
  it("한 글은 한 번만 알린다", () => {
    const open = [msg(53, OWNER, REAL[53]), msg(59, OWNER, REAL[59])];
    expect(saidToNudge(open, { settled: [], nudged: [53] })).toEqual([59]);
    expect(saidToNudge(open, { settled: [], nudged: [53, 59] })).toEqual([]);
  });
  it("알림 글은 차례와 명령만 싣고 사람 글 본문은 싣지 않는다", () => {
    const t = saidNudgeText(CONV, [53, 59], "npx dna");
    expect(t).toContain("차례 53·59");
    expect(t).toContain(`--said ${CONV}#53`);
    expect(t).toContain("--not-rule");
    for (const body of Object.values(REAL)) expect(t).not.toContain(body.slice(0, 12));
  });
});

describe("모양", () => {
  it("<대화>#<차례>만 읽는다", () => {
    expect(saidRefOf(`${CONV}#55`)).toEqual({ conv: CONV, seq: 55 });
    expect(saidRefOf(`${CONV}#0`)).toBeNull();
    expect(saidRefOf("short#1")).toBeNull();
    expect(saidRefOf(5)).toBeNull();
  });
  it("판정 파일이 틀리면 빈 것으로 읽는다(정본이 아니라 알림을 줄이는 곳)", () => {
    expect(saidLocalOf("{")).toEqual({ settled: [], nudged: [] });
    expect(saidLocalOf(JSON.stringify({ settled: [1, "x", 2], nudged: null }))).toEqual({ settled: [1, 2], nudged: [] });
  });
  it("판정 글은 간 곳을 적는다", () => {
    expect(saidMarkBody(59, "intent", "rule:dna.said")).toBe("이 대화 차례 59의 말을 원천 의도 rule:dna.said에 넣었어요.");
  });
});

describe("사람 말 파일(saidLinesOf)", () => {
  const line = (o: object) => JSON.stringify({ conv: CONV, seq: 1, from: OWNER, at: "2026-12-23T00:00:00Z", kind: "say", body: "앞으로 늘 이렇게 해", ...o });
  it("줄마다 글 하나로 읽고(빈 줄은 건너뜀) refs도 그대로 둔다", () => {
    const text = [line({}), "", line({ seq: 2, from: AGENT, refs: [`${SAID_PREFIX}${CONV}#1`] }), ""].join("\n");
    expect(saidLinesOf(text)).toEqual({ kind: "ok", messages: [
      { conv: CONV, seq: 1, from: OWNER, at: "2026-12-23T00:00:00Z", body: "앞으로 늘 이렇게 해" },
      { conv: CONV, seq: 2, from: AGENT, at: "2026-12-23T00:00:00Z", body: "앞으로 늘 이렇게 해", refs: [`${SAID_PREFIX}${CONV}#1`] },
    ] });
  });
  it("모양이 틀린 줄은 건너뛰지 않고 몇째 줄인지 말하며 실패한다", () => {
    for (const bad of ["{", "[]", line({ conv: "short" }), line({ seq: 0 }), line({ body: 1 }), line({ refs: "x" })]) {
      const r = saidLinesOf(line({}) + "\n" + bad + "\n");
      expect(r.kind).toBe("bad");
      expect(r.kind === "bad" && r.reason).toMatch(/^2째 줄/);
    }
  });
  it("끝에 줄바꿈 없이 남은 조각은 자리가 덧붙이는 중인 줄이라 읽지 않는다(틀린 줄로 던지지 않는다)", () => {
    expect(saidLinesOf(line({}) + "\n" + line({ seq: 2 }).slice(0, 20))).toEqual({ kind: "ok", messages: [{ conv: CONV, seq: 1, from: OWNER, at: "2026-12-23T00:00:00Z", body: "앞으로 늘 이렇게 해" }] });
    expect(saidLinesOf(line({}))).toEqual({ kind: "ok", messages: [] });
  });
});
