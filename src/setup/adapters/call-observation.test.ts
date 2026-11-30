/** 원본 bytes → 검증·정규화·해시 경계. @intent principle:code.tests-earn-place@1 */
import { expect, it } from "vitest";
import { readCallObservation } from "./call-observation";

const base = { schema: "call.observation.v1", eventId: "22222222-2222-4222-8222-222222222222", callId: "11111111-1111-4111-8111-111111111111", at: "2026-11-29T05:00:00.000Z" };
const read = (v: unknown) => readCallObservation(Buffer.from(JSON.stringify(v)));
const skipped = { ...base, phase: "caller.skipped", reason: "not-selected" };
const wire = { schema: "call.provider.v1", parentCallId: base.callId, providerInvocationId: "33333333-3333-4333-8333-333333333333", phase: "end", at: base.at, mode: "stop", session: { kind: "missing" }, outcome: "caught-error", decision: "unknown", elapsedMs: 0 };

it("키 순서·공백과 무관하게 검증된 전체 envelope를 ASCII 순서로 정규화하고 고정 SHA를 낸다", () => {
  const raw = '{ "reason":"not-selected", "phase":"caller.skipped", "eventId":"22222222-2222-4222-8222-222222222222", "schema":"call.observation.v1", "callId":"11111111-1111-4111-8111-111111111111", "at":"2026-11-29T05:00:00.000Z" }';
  expect(readCallObservation(Buffer.from(raw))).toEqual({
    ok: true, event: skipped,
    canonicalJson: '{"at":"2026-11-29T05:00:00.000Z","callId":"11111111-1111-4111-8111-111111111111","eventId":"22222222-2222-4222-8222-222222222222","phase":"caller.skipped","reason":"not-selected","schema":"call.observation.v1"}',
    canonicalPayloadSha256: "2a7c46bf72043c1ee35e9420cbeaa63bc983c5fdd2650ffcf9119f1db1295b56",
  });
});

it("원본의 중복 키는 값이 같아도, 이스케이프나 중첩으로 숨겨도 거절한다", () => {
  for (const raw of ['{"a":1,"a":1}', '{"a":1,"\\u0061":2}', '{"session":{"kind":"missing","kind":"null"}}'])
    expect(readCallObservation(Buffer.from(raw))).toEqual({ ok: false, reason: "duplicate-key" });
});

it("UTF-8 오류를 대체 문자로 접지 않고 JSON 문법 오류/뒤따르는 값도 거절한다", () => {
  expect(readCallObservation(Uint8Array.of(123, 34, 255, 34, 58, 48, 125))).toEqual({ ok: false, reason: "invalid-utf8" });
  for (const raw of ['{"a":1,}', '{"a":01}', '{}{}', '{"a":"\\q"}', '{"a":NaN}', '{"a":1e400}'])
    expect(readCallObservation(Buffer.from(raw))).toEqual({ ok: false, reason: "invalid-json" });
});

it("모르는 칸·서버 귀속 칸·빠진 필수 칸·틀린 판/식별자/날짜를 허용하지 않는다", () => {
  const { eventId: _, ...withoutId } = skipped;
  for (const v of [{ ...skipped, scopeId: "other" }, { ...skipped, surprise: true }, withoutId, { ...skipped, schema: "call.observation.v2" }, { ...skipped, callId: "NOT-UUID" }, { ...skipped, at: "2026-02-30T05:00:00.000Z" }, { ...skipped, parentCallId: null }])
    expect(read(v)).toEqual({ ok: false, reason: "invalid-envelope" });
});

it("caller 결과와 session 모양의 범위/필수 칸을 검사하고 숨은 서버 값을 받지 않는다", () => {
  const end = { ...base, phase: "caller.end", status: null, signal: "SIGTERM", errorCode: "ETIMEDOUT", elapsedMs: 12, policyOutputParse: "absent" };
  expect(read(end).ok).toBe(true);
  expect(read({ ...end, status: 0.5 })).toEqual({ ok: false, reason: "invalid-json" });
  expect(read({ ...end, elapsedMs: -1 })).toEqual({ ok: false, reason: "invalid-envelope" });
  const begin = { ...base, phase: "caller.begin", hookId: "pack.stop", event: "Stop", session: { kind: "missing" } };
  expect(read(begin).ok).toBe(true);
  for (const session of [{ kind: "null", hidden: "x" }, { kind: "string", bytes: -1, sha256: "a".repeat(64) }, { kind: "invalid", type: "undefined" }])
    expect(read({ ...begin, session })).toEqual({ ok: false, reason: "invalid-envelope" });
});

it("공급자의 parent·outcome/decision과 진입 지문 조합을 검사한다", () => {
  const event = { ...base, phase: "provider.receipt", receipt: wire };
  expect(read(event).ok).toBe(true);
  for (const receipt of [{ ...wire, parentCallId: base.eventId }, { ...wire, decision: "pass" }, { ...wire, file: { basis: "disk-at-entry", read: "error", reason: "io" } }])
    expect(read({ ...event, receipt })).toEqual({ ok: false, reason: "invalid-envelope" });
  const { outcome: _, decision: __, elapsedMs: ___, ...entry } = wire;
  const begin = { ...entry, phase: "begin", file: { basis: "disk-at-entry", read: "not-attempted", reason: "no-allowance" } };
  expect(read({ ...event, receipt: begin }).ok).toBe(true);
  expect(read({ ...event, receipt: { ...begin, file: { ...begin.file, sha256: "a".repeat(64) } } })).toEqual({ ok: false, reason: "invalid-envelope" });
});

it("진단은 명시한 이유와 양의 안전한 정수 개수만 받는다", () => {
  const diagnostic = { ...base, phase: "observer.diagnostic", reason: "conflicting-frame", count: 1 };
  expect(read(diagnostic).ok).toBe(true);
  expect(read({ ...diagnostic, count: 0 })).toEqual({ ok: false, reason: "invalid-envelope" });
  expect(read({ ...diagnostic, count: 9007199254740992 })).toEqual({ ok: false, reason: "invalid-json" });
  expect(read({ ...diagnostic, reason: "raw-secret" })).toEqual({ ok: false, reason: "invalid-envelope" });
});
