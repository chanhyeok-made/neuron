/** 루틴: 선언 → 깨움, 대화 글 → 볼 범위·돈 횟수 @intent principle:meta.measure@3 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { isoOf, nextRoutineAt, routinesProblems, routineTally, routineWakeOf, wakeMatches, type RoutineDecl, type RoutineMessage } from "./routine";
import { runRoutine } from "../use-cases/routine";
import type { RoutinePhone } from "../ports";

const DECL: RoutineDecl = { conv: "453b09c22c9c69fca7b7", at: "10:47+09:00", method: "ae2b8ce4-deff-4bfc-897a-95aeaf649da5" };
const SELF = "0000000000000b01";
const RETRO_WAKE_ID = "dna-retro";
const nextRetroAt = nextRoutineAt;
const retroTally = (m: readonly RoutineMessage[], self: string, now: number) => routineTally("retro", DECL, m, self, now);
const at = (s: string) => Date.parse(s);

describe("선언 routines의 모양", () => {
  it("맞는 선언은 문제가 없고, 없으면 묻지 않는다", () => {
    expect(routinesProblems({ retro: DECL })).toEqual([]);
    expect(routinesProblems(undefined)).toEqual([]);
  });
  it("대화·때·간격·방법이 틀리면 칸마다 한 줄", () => {
    expect(routinesProblems({ retro: { conv: "x", at: "25:00", everyHours: 0, weekday: 7, method: "ae2b8ce4" } })).toHaveLength(5);
    expect(routinesProblems({ retro: { ...DECL, at: "01:47Z" } })).toEqual([]);
    expect(routinesProblems({ Retro_1: DECL })).toHaveLength(1);
  });
});

describe("다음에 깰 때", () => {
  it("오늘 그 때가 지났으면 내일, 아직이면 오늘(at의 시간대로)", () => {
    expect(new Date(nextRetroAt(DECL, at("2026-11-14T06:30:00Z"))).toISOString()).toBe("2026-11-15T01:47:00.000Z");
    expect(new Date(nextRetroAt(DECL, at("2026-11-14T01:00:00Z"))).toISOString()).toBe("2026-11-14T01:47:00.000Z");
    // KST로는 이미 다음 날이 된 때(UTC 15시 뒤)
    expect(new Date(nextRetroAt(DECL, at("2026-11-14T16:00:00Z"))).toISOString()).toBe("2026-11-15T01:47:00.000Z");
    // 꼭 그 때면 다음 번
    expect(new Date(nextRetroAt(DECL, at("2026-11-14T01:47:00Z"))).toISOString()).toBe("2026-11-15T01:47:00.000Z");
  });
  it("간격이 하루보다 짧으면 그 간격으로 가장 가까운 다음 때", () => {
    expect(new Date(nextRetroAt({ ...DECL, everyHours: 6 }, at("2026-11-14T06:30:00Z"))).toISOString()).toBe("2026-11-14T07:47:00.000Z");
    expect(new Date(nextRetroAt({ ...DECL, everyHours: 6 }, at("2026-11-14T00:30:00Z"))).toISOString()).toBe("2026-11-14T01:47:00.000Z");
  });
});

describe("매주 도는 루틴", () => {
  const WEEKLY: RoutineDecl = { ...DECL, at: "10:17+09:00", everyHours: 168, weekday: 1 };
  it("시작 요일이 있으면 그 요일의 그 때부터 한 주씩(at의 시간대로)", () => {
    // 2026-11-14는 토요일: 다음 월요일 11-16 10:17 KST
    expect(isoOf(nextRoutineAt(WEEKLY, at("2026-11-14T06:30:00Z")))).toBe("2026-11-16T01:17:00.000Z");
    // 월요일 그 때 앞이면 그날, 뒤면 다음 주
    expect(isoOf(nextRoutineAt(WEEKLY, at("2026-11-16T00:00:00Z")))).toBe("2026-11-16T01:17:00.000Z");
    expect(isoOf(nextRoutineAt(WEEKLY, at("2026-11-16T02:00:00Z")))).toBe("2026-11-23T01:17:00.000Z");
    // KST로는 이미 월요일(UTC 일요일 16시)
    expect(isoOf(nextRoutineAt(WEEKLY, at("2026-11-15T16:00:00Z")))).toBe("2026-11-16T01:17:00.000Z");
  });
  it("어느 날 돌려도 다음 때가 같다(깨움을 흔들지 않는다)", () => {
    const days = ["2026-11-17T05:00:00Z", "2026-11-19T05:00:00Z", "2026-11-22T05:00:00Z"].map((d) => isoOf(nextRoutineAt(WEEKLY, at(d))));
    expect(new Set(days)).toEqual(new Set(["2026-11-23T01:17:00.000Z"]));
  });
  it("볼 범위는 간격 두 번까지(지난 결과가 없으면 2주 전부터)", () => {
    expect(routineTally("skills-shelf", WEEKLY, [], SELF, at("2026-11-16T01:30:00Z")).since).toBe("2026-11-02T01:30:00.000Z");
  });
});

describe("걸린 깨움 견주기", () => {
  const want = routineWakeOf("retro", DECL, at("2026-11-14T06:30:00Z"), "할 일");
  it("같은 대화·간격·글·다음 때면 다시 걸지 않는다", () => {
    expect(wakeMatches({ id: RETRO_WAKE_ID, conv: DECL.conv, everyHours: 24, note: "할 일", next: "2026-11-15T01:47:00.000Z" }, want)).toBe(true);
  });
  it("없거나 하나라도 다르면 다시 건다", () => {
    expect(wakeMatches(undefined, want)).toBe(false);
    expect(wakeMatches({ id: RETRO_WAKE_ID, conv: DECL.conv, everyHours: 24, note: "옛 글", next: "2026-11-15T01:47:00.000Z" }, want)).toBe(false);
    expect(wakeMatches({ id: RETRO_WAKE_ID, conv: DECL.conv, everyHours: 24, note: "할 일", next: "2026-11-15T00:47:00.000Z" }, want)).toBe(false);
  });
});

describe("볼 범위와 돈 횟수", () => {
  const now = at("2026-11-16T02:30:00Z");
  const msgs: RoutineMessage[] = [
    { seq: 1, from: "0000000000000b03", kind: "say", at: "2026-11-14T06:34:00Z" },
    { seq: 2, from: SELF, kind: "say", at: "2026-11-15T01:47:00Z", wake: RETRO_WAKE_ID },
    { seq: 3, from: SELF, kind: "result", at: "2026-11-15T02:10:00Z", outcome: "done" },
    { seq: 4, from: SELF, kind: "say", at: "2026-11-16T01:47:00Z", wake: RETRO_WAKE_ID },
    { seq: 5, from: SELF, kind: "say", at: "2026-11-16T01:50:00Z", wake: "other-wake" },
  ];
  it("지난 끝낸 결과 뒤부터 보고, 도는 중인 마지막 깨움은 빼먹음으로 세지 않는다", () => {
    expect(retroTally(msgs, SELF, now)).toEqual({ since: "2026-11-15T02:10:00Z", lastDone: { seq: 3, at: "2026-11-15T02:10:00Z" }, woke: 2, done: 1, missed: [] });
  });
  it("결과 없이 다음 깨움이 오면 빼먹은 깨움이다(not_done은 끝낸 것이 아니다)", () => {
    const m = msgs.map((x) => (x.seq === 3 ? { ...x, outcome: "not_done" } : x));
    expect(retroTally(m, SELF, now)).toMatchObject({ woke: 2, done: 0, missed: ["2026-11-15T01:47:00Z"] });
  });
  it("끝낸 결과가 없거나 이틀보다 오래면 이틀 전부터", () => {
    expect(retroTally([], SELF, now)).toEqual({ since: "2026-11-14T02:30:00.000Z", woke: 0, done: 0, missed: [] });
    expect(retroTally(msgs, SELF, at("2026-11-18T02:30:00Z")).since).toBe("2026-11-16T02:30:00.000Z");
  });
  it("남의 번호가 쓴 결과는 세지 않는다", () => {
    const m = msgs.map((x) => (x.seq === 3 ? { ...x, from: "0000000000000b03" } : x));
    expect(retroTally(m, SELF, now).done).toBe(0);
  });
});

describe("dna routine", () => {
  const phone = (wakes: Parameters<typeof wakeMatches>[0][] = []) => {
    const set: unknown[] = [];
    const p: RoutinePhone = {
      self: SELF,
      wakes: async () => ({ ok: true, wakes: wakes.filter((w) => !!w) as NonNullable<(typeof wakes)[number]>[] }),
      wake: async (w) => (set.push(w), { ok: true }),
      messages: async () => ({ ok: true, messages: [] }),
    };
    return { p, set };
  };
  const now = () => at("2026-11-14T06:30:00Z");
  it("선언대로 깨움이 없으면 걸고, 볼 범위·방법·끝낼 곳을 낸다", async () => {
    const { p, set } = phone();
    const r = await runRoutine({ phone: p, now }, { retro: DECL }, "retro", "acme-dna", "node .dna/dna.mjs");
    expect(r.ok).toBe(true);
    expect(set).toEqual([{ id: RETRO_WAKE_ID, conv: DECL.conv, at: "2026-11-15T01:47:00.000Z", everyHours: 24, note: "acme-dna 루틴 retro 차례예요. 이 저장소에서 `node .dna/dna.mjs routine retro`부터 돌려 볼 범위와 방법을 받아요." }]);
    expect(r.lines.join("\n")).toContain("선언대로 다시 걸었어요");
    expect(r.lines.join("\n")).toContain(DECL.method);
  });
  it("선언대로 걸려 있으면 다시 걸지 않는다", async () => {
    const note = "acme-dna 루틴 retro 차례예요. 이 저장소에서 `node .dna/dna.mjs routine retro`부터 돌려 볼 범위와 방법을 받아요.";
    const { p, set } = phone([{ id: RETRO_WAKE_ID, conv: DECL.conv, everyHours: 24, note, next: "2026-11-15T01:47:00.000Z" }]);
    const r = await runRoutine({ phone: p, now }, { retro: DECL }, "retro", "acme-dna", "node .dna/dna.mjs");
    expect(set).toEqual([]);
    expect(r.lines.join("\n")).toContain("선언대로 걸려 있어요");
  });
  it("선언이나 전화기가 없으면 분명히 실패한다", async () => {
    expect((await runRoutine({ phone: phone().p, now }, undefined, "retro", "x", "dna")).ok).toBe(false);
    expect((await runRoutine({ phone: phone().p, now }, { retro: DECL }, "shelf", "x", "dna")).ok).toBe(false);
    expect((await runRoutine({ phone: phone().p, now }, { retro: DECL }, undefined, "x", "dna")).ok).toBe(false);
    expect((await runRoutine({ phone: { missing: "없는 것" }, now }, { retro: DECL }, "retro", "x", "dna")).ok).toBe(false);
    expect((await runRoutine({ phone: phone().p, now }, { retro: { ...DECL, at: "10:47" } }, "retro", "x", "dna")).ok).toBe(false);
  });
});

describe("ISO 셈", () => {
  it("Date의 ISO와 같다(윤년·달 끝·해 끝)", () => {
    for (const s of ["1970-01-01T00:00:00.000Z", "2024-02-29T23:59:59.999Z", "2026-11-15T01:47:00.000Z", "2026-12-31T12:00:00.500Z", "2100-03-01T00:00:00.000Z"]) expect(isoOf(Date.parse(s))).toBe(s);
  });
});
