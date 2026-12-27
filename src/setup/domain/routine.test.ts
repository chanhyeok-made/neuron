/** 루틴: 걸린 깨움과 대화 글 → 볼 범위·돈 횟수 @intent principle:meta.measure@3 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import { isoOf, routineTally, type RoutineMessage, type WakeNow } from "./routine";
import { runRoutine } from "../use-cases/routine";
import type { RoutinePhone } from "../ports";

const SELF = "0000000000000b01";
const RETRO_WAKE_ID = "dna-retro";
const WAKE: WakeNow = { id: RETRO_WAKE_ID, conv: "0000000000000000a001", everyHours: 24, note: "방법 문서 ae2b8ce4", next: "2026-11-15T01:47:00.000Z" };
const retroTally = (m: readonly RoutineMessage[], self: string, now: number) => routineTally({ id: RETRO_WAKE_ID, everyHours: 24 }, m, self, now);
const at = (s: string) => Date.parse(s);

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
  it("매주 도는 루틴의 볼 범위는 간격 두 번까지(지난 결과가 없으면 2주 전부터)", () => {
    expect(routineTally({ id: "dna-shelf", everyHours: 168 }, [], SELF, at("2026-11-16T01:30:00Z")).since).toBe("2026-11-02T01:30:00.000Z");
  });
  it("남의 번호가 쓴 결과는 세지 않는다", () => {
    const m = msgs.map((x) => (x.seq === 3 ? { ...x, from: "0000000000000b03" } : x));
    expect(retroTally(m, SELF, now).done).toBe(0);
  });
});

describe("routine 명령", () => {
  const phone = (wakes: WakeNow[], read: string[] = []): RoutinePhone => ({
    self: SELF,
    wakes: async () => ({ ok: true, wakes }),
    messages: async (conv) => (read.push(conv), { ok: true, messages: [] }),
  });
  const now = () => at("2026-11-14T06:30:00Z");
  it("깨움이 말한 대화를 읽고 볼 범위와 깨움 글(방법)을 낸다", async () => {
    const read: string[] = [];
    const r = await runRoutine({ phone: phone([WAKE], read), now }, "retro");
    expect(r.ok).toBe(true);
    expect(read).toEqual(["0000000000000000a001"]);
    expect(r.lines.join("\n")).toContain("볼 범위: 2026-11-12T06:30:00.000Z 뒤");
    expect(r.lines.join("\n")).toContain("방법 문서 ae2b8ce4");
  });
  it("이름·깨움·전화기가 없거나 한 번짜리 깨움이면 분명히 실패하고, 있는 루틴을 알린다", async () => {
    const none = await runRoutine({ phone: phone([WAKE, { ...WAKE, id: "pr-merge", everyHours: null }]), now }, "shelf");
    expect(none).toMatchObject({ ok: false });
    expect(none.lines.join("\n")).toContain("(있는 것: retro)");
    expect((await runRoutine({ phone: phone([WAKE]), now }, undefined)).ok).toBe(false);
    expect((await runRoutine({ phone: { missing: "없는 것" }, now }, "retro")).ok).toBe(false);
    expect((await runRoutine({ phone: phone([{ ...WAKE, everyHours: null }]), now }, "retro")).ok).toBe(false);
  });
});

describe("ISO 셈", () => {
  it("Date의 ISO와 같다(윤년·달 끝·해 끝)", () => {
    for (const s of ["1970-01-01T00:00:00.000Z", "2024-02-29T23:59:59.999Z", "2026-11-15T01:47:00.000Z", "2026-12-31T12:00:00.500Z", "2100-03-01T00:00:00.000Z"]) expect(isoOf(Date.parse(s))).toBe(s);
  });
});
