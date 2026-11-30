/**
 * 호출 관측 호출자 몫: 켤지·예산 나눔, session 지문, 예약 줄 판정, 내기 순서·예산·재시도
 * @intent principle:code.contain-failure@1 principle:code.checked-at-boundary@1
 */
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { callObserverOf, observationPlanOf, observedSpawn, receiptOfFrame, sessionFingerprintOf, type ObservedEnd } from "./call-observation-caller";
import { sessionConfigOf } from "../../contracts/session-config";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const config = (extra: Record<string, unknown> = {}) => sessionConfigOf(JSON.stringify({ projectId: "p", hookObservation: { version: 1, endpoint: "http://127.0.0.1:9/obs", tokenEnv: "OBS_TOKEN", requestTimeoutMs: 500, totalWaitBudgetMs: 2000, ...extra } }));
const CALL = "11111111-1111-4111-8111-111111111111";
const wire = (fields: Record<string, unknown> = {}) => ({ schema: "call.provider.v1", parentCallId: CALL, providerInvocationId: "22222222-2222-4222-8222-222222222222", phase: "begin", at: "2026-11-29T05:00:00.000Z", mode: "stop", session: { kind: "missing" }, file: { basis: "disk-at-entry", read: "error", reason: "io" }, ...fields });
const frame = (v: unknown, endedByLf = true) => ({ kind: "frame" as const, bytes: new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v)), endedByLf });

describe("켤지와 예산 나눔(observationPlanOf)", () => {
  const env = { OBS_TOKEN: "t" };
  it("설정·bearer가 있고 바깥 기한이 ΣH + W + 5000을 담으면 켠다: 자식마다 floor(W/2n), 나머지는 로컬", () => {
    // 훅 둘(10초·20초), W=2000: 필요한 때 30000+2000+5000=37000
    expect(observationPlanOf(config(), env, 37_000, 0, [10, 20])).toEqual({ active: true, endpoint: "http://127.0.0.1:9/obs", token: "t", requestTimeoutMs: 500, localMs: 1000, childMs: 500 });
    expect(observationPlanOf(config(), env, 36_999, 0, [10, 20])).toEqual({ active: false, reason: "unsupported-budget" });
    expect(observationPlanOf(config(), env, null, 0, [10])).toEqual({ active: false, reason: "unsupported-budget" });
  });
  it("설정·bearer·동기 훅이 없거나 설정이 틀리면 켜지 않는다", () => {
    expect(observationPlanOf(sessionConfigOf(JSON.stringify({ projectId: "p" })), env, 1e9, 0, [10])).toEqual({ active: false, reason: "not-configured" });
    expect(observationPlanOf(sessionConfigOf("{"), env, 1e9, 0, [10])).toEqual({ active: false, reason: "bad-config" });
    expect(observationPlanOf(config(), {}, 1e9, 0, [10])).toEqual({ active: false, reason: "missing-token" });
    expect(observationPlanOf(config(), env, 1e9, 0, [])).toEqual({ active: false, reason: "no-sync-hooks" });
  });
  it("들어온 context가 있으면 중첩: 그 callId가 parent, 들어온 몫이 W다(설정 총예산으로 다시 시작하지 않는다). 둘이 짝이 아니거나 틀리면 켜지 않는다", () => {
    const nested = { ...env, CALL_OBSERVATION_CONTEXT: JSON.stringify({ version: 1, callId: CALL }), CALL_OBSERVATION_ALLOWANCE: JSON.stringify({ version: 1, ms: 300 }) };
    expect(observationPlanOf(config(), nested, 1e9, 0, [10])).toEqual({ active: true, endpoint: "http://127.0.0.1:9/obs", token: "t", requestTimeoutMs: 500, parentCallId: CALL, localMs: 150, childMs: 150 });
    expect(observationPlanOf(config(), { ...nested, CALL_OBSERVATION_ALLOWANCE: JSON.stringify({ version: 1, ms: 0 }) }, 1e9, 0, [10])).toMatchObject({ active: true, localMs: 0, childMs: 0 });
    for (const bad of [
      { CALL_OBSERVATION_CONTEXT: nested.CALL_OBSERVATION_CONTEXT },
      { CALL_OBSERVATION_ALLOWANCE: nested.CALL_OBSERVATION_ALLOWANCE },
      { ...nested, CALL_OBSERVATION_CONTEXT: JSON.stringify({ version: 1, callId: "AAAAAAAA-1111-4111-8111-111111111111" }) },
      { ...nested, CALL_OBSERVATION_CONTEXT: JSON.stringify({ version: 2, callId: CALL }) },
      { ...nested, CALL_OBSERVATION_CONTEXT: JSON.stringify({ version: 1, callId: CALL, x: 1 }) },
      { ...nested, CALL_OBSERVATION_ALLOWANCE: JSON.stringify({ version: 1, ms: -1 }) },
    ]) expect(observationPlanOf(config(), { ...env, ...bad }, 1e9, 0, [10])).toEqual({ active: false, reason: "invalid-context" });
  });
});

describe("session 지문(sessionFingerprintOf)", () => {
  it("계약 3절 표대로: 칸 없음·null·문자열(UTF-8 바이트와 SHA256)·다른 형·잘못된 입력", () => {
    expect(sessionFingerprintOf("{}", sha)).toEqual({ kind: "missing" });
    expect(sessionFingerprintOf('{"session_id":null}', sha)).toEqual({ kind: "null" });
    expect(sessionFingerprintOf('{"session_id":""}', sha)).toEqual({ kind: "string", bytes: 0, sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" });
    expect(sessionFingerprintOf('{"session_id":"가"}', sha)).toEqual({ kind: "string", bytes: 3, sha256: "64ee5293d31bc58b72d76ae9a86a902e90442428e29f24f4ecb257ba841cdd36" });
    expect(sessionFingerprintOf('{"session_id":" a "}', sha)).toMatchObject({ bytes: 3 });
    expect(sessionFingerprintOf('{"session_id":1}', sha)).toEqual({ kind: "invalid", type: "number" });
    expect(sessionFingerprintOf('{"session_id":[]}', sha)).toEqual({ kind: "invalid", type: "array" });
    expect(sessionFingerprintOf('{"session_id":{}}', sha)).toEqual({ kind: "invalid", type: "object" });
    expect(sessionFingerprintOf('{"session_id":true}', sha)).toEqual({ kind: "invalid", type: "boolean" });
    expect(sessionFingerprintOf("[]", sha)).toEqual({ kind: "invalid", type: "input" });
    expect(sessionFingerprintOf("", sha)).toEqual({ kind: "invalid", type: "input" });
  });
});

describe("예약 줄 판정(receiptOfFrame)", () => {
  it("맞는 줄은 영수증, 다른 판·다른 parent·무효·잘림·초과는 까닭", () => {
    const ok = receiptOfFrame(frame(wire()), CALL);
    expect(ok).toMatchObject({ receipt: wire(), key: `${CALL} 22222222-2222-4222-8222-222222222222 begin` });
    // 키 차례가 달라도 같은 내용
    const reordered = receiptOfFrame(frame('{"phase":"begin",' + JSON.stringify(wire()).slice(1).replace('"phase":"begin",', "")), CALL);
    expect("content" in reordered && "content" in ok && reordered.content === ok.content).toBe(true);
    expect(receiptOfFrame(frame(wire(), false), CALL)).toMatchObject({ key: expect.any(String) }); // 끝 LF가 없어도 완전하면 받는다
    expect(receiptOfFrame(frame(wire({ schema: "call.provider.v2" })), CALL)).toEqual({ reason: "unknown-version" });
    expect(receiptOfFrame(frame(wire({ parentCallId: "33333333-3333-4333-8333-333333333333" })), CALL)).toEqual({ reason: "wrong-parent" });
    expect(receiptOfFrame(frame(wire({ outcome: "returned" })), CALL)).toEqual({ reason: "invalid-frame" });
    expect(receiptOfFrame(frame(JSON.stringify(wire()).slice(0, -1) + ',"mode":"x"}'), CALL)).toEqual({ reason: "invalid-frame" }); // 겹친 키
    expect(receiptOfFrame(frame(JSON.stringify(wire()) + ',"x":1'), CALL)).toEqual({ reason: "invalid-frame" }); // 봉투 칸을 만들 수 없다
    expect(receiptOfFrame({ kind: "frame", bytes: new Uint8Array([0x7b, 0xff, 0x7d]), endedByLf: true }, CALL)).toEqual({ reason: "invalid-frame" });
    expect(receiptOfFrame(frame(JSON.stringify(wire()).slice(0, 20), false), CALL)).toEqual({ reason: "truncated-frame" });
    expect(receiptOfFrame({ kind: "oversize" }, CALL)).toEqual({ reason: "oversize-frame" });
  });
});

/** 가짜 포트: 시계는 post가 걸린 만큼만 간다. 낸 본문을 모은다 */
function fakePorts(answer: (n: number) => number | "throw", cost = 100) {
  let t = 0, id = 0;
  const posted: { body: Record<string, unknown>; wait: number }[] = [];
  const ports = {
    post: async (body: string, wait: number) => { t += Math.min(cost, wait); posted.push({ body: JSON.parse(body), wait }); const a = answer(posted.length); if (a === "throw") throw new Error("down"); return a; },
    now: () => t, iso: () => "2026-11-29T05:00:00.000Z", uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
  };
  return { ports, posted };
}
const ended = (fields: Partial<ObservedEnd> = {}): ObservedEnd => ({ status: 0, signal: null, errorCode: null, stdout: "", stderr: "", frames: [], ...fields });

describe("호출자 순서·예산(callObserverOf)", () => {
  const meta = { event: "Stop", session: { kind: "missing" } };
  it("begin → 새 callId context와 몫으로 띄움 → 영수증·진단 → end. 같은 줄은 하나로, 같은 키 다른 내용은 충돌 사실", async () => {
    const { ports, posted } = fakePorts(() => 201, 1);
    const observer = callObserverOf({ requestTimeoutMs: 500, localMs: 10_000, childMs: 7 }, ports, meta);
    let given: Record<string, string> = {};
    const end = await observer.run("obs.stop", async (extra, capture) => {
      given = extra;
      expect(capture).toBe(true);
      const callId = JSON.parse(extra.CALL_OBSERVATION_CONTEXT!).callId;
      const begin = wire({ parentCallId: callId });
      return ended({ status: 2, stdout: "", frames: [frame(begin), frame(begin), frame(wire({ parentCallId: callId, mode: "other" })), frame(wire({ parentCallId: CALL }))] });
    });
    expect(end.status).toBe(2);
    const callId = JSON.parse(given.CALL_OBSERVATION_CONTEXT!).callId;
    expect(JSON.parse(given.CALL_OBSERVATION_ALLOWANCE!)).toEqual({ version: 1, ms: 7 });
    expect(posted.map((p) => [p.body.phase, p.body.callId === callId, p.body.reason ?? null, p.body.count ?? null])).toEqual([
      ["caller.begin", true, null, null],
      ["provider.receipt", true, null, null],
      ["observer.diagnostic", true, "conflicting-frame", 1],
      ["observer.diagnostic", true, "wrong-parent", 1],
      ["caller.end", true, null, null],
    ]);
    expect(posted[0]!.body).toMatchObject({ hookId: "obs.stop", event: "Stop", session: { kind: "missing" } });
    expect(posted[4]!.body).toMatchObject({ status: 2, signal: null, errorCode: null, policyOutputParse: "absent" });
    expect(new Set(posted.map((p) => p.body.eventId)).size).toBe(5);
  });
  it("begin을 못 내도 훅은 돈다. 모르는 끝(5xx·연결)만 같은 본문으로 한 번 더, 4xx는 다시 내지 않는다", async () => {
    const { ports, posted } = fakePorts((n) => (n === 1 ? "throw" : n === 2 ? 503 : 409));
    const observer = callObserverOf({ requestTimeoutMs: 500, localMs: 10_000, childMs: 0 }, ports, meta);
    let ran = false;
    await observer.run("a.stop", async () => { ran = true; return ended({ stdout: '{"decision":"block"}' }); });
    expect(ran).toBe(true);
    expect(posted.map((p) => p.body.phase)).toEqual(["caller.begin", "caller.begin", "caller.end"]);
    expect(posted[0]!.body.eventId).toBe(posted[1]!.body.eventId);
    expect(posted[2]!.body.policyOutputParse).toBe("ok");
  });
  it("한 번 기다림은 min(requestTimeoutMs, 남은 L)이고 기다린 만큼 줄어, 0이면 내기와 선택 파싱을 멈춘다(예약 줄은 모으지 않게 알린다)", async () => {
    const { ports, posted } = fakePorts(() => 500, 400);
    const observer = callObserverOf({ requestTimeoutMs: 500, localMs: 700, childMs: 0 }, ports, meta);
    let capture: boolean | null = null;
    await observer.run("a.stop", async (_e, c) => { capture = c; return ended({ frames: [frame(wire())] }); });
    expect(posted.map((p) => p.wait)).toEqual([500, 300]);
    expect(capture).toBe(false);
    expect(observer.left()).toBe(0);
    await observer.skipped();
    expect(posted).toHaveLength(2);
  });
  it("기한으로 돌리지 않은 훅은 caller.skipped(없는 begin을 채우지 않는다). 중첩이면 parentCallId를 단다", async () => {
    const { ports, posted } = fakePorts(() => 201);
    await callObserverOf({ requestTimeoutMs: 500, parentCallId: CALL, localMs: 1000, childMs: 0 }, ports, meta).skipped();
    expect(posted.map((p) => p.body)).toEqual([{ schema: "call.observation.v1", eventId: expect.any(String), callId: expect.any(String), parentCallId: CALL, phase: "caller.skipped", at: "2026-11-29T05:00:00.000Z", reason: "deadline" }]);
  });
});

describe("활성 자식 띄우기(observedSpawn)", () => {
  const ports = { spawn, after: (ms: number, f: () => void) => { const t = setTimeout(f, ms); return () => clearTimeout(t); } };
  const node = (code: string) => `${JSON.stringify(process.execPath)} -e ${JSON.stringify(code)}`;
  it("stderr의 예약 줄은 정책에서 떼어 모으고, 정책 바이트 한도는 뗀 뒤에만 센다", async () => {
    const big = "x".repeat(3000);
    const r = await observedSpawn(ports, node(`process.stderr.write("call-observation:{\\"a\\":\\"${big}\\"}\\n이유\\n"); process.stdout.write("out"); process.exit(2)`), { env: process.env, input: "", ms: 5000, maxBuffer: 16, capture: true });
    expect(r).toMatchObject({ status: 2, signal: null, errorCode: null, stdout: "out", stderr: "이유\n" });
    expect(r.frames).toHaveLength(1);
  });
  it("한도를 넘으면 끊고(ETIMEDOUT), 정책 버퍼를 넘으면 끊는다(ENOBUFS). 넘긴 입력을 받는다", async () => {
    // `; true`: 셸이 exec하지 못해 손자가 파이프를 쥔다(Linux dash와 같은 꼴). 끊은 뒤 손자를 기다리지 않는다
    const slow = await observedSpawn(ports, node("setTimeout(() => {}, 5000)") + "; true", { env: process.env, input: "", ms: 100, maxBuffer: 1 << 20, capture: true });
    expect(slow).toMatchObject({ status: null, signal: "SIGTERM", errorCode: "ETIMEDOUT" });
    const loud = await observedSpawn(ports, node(`process.stderr.write("y".repeat(100)); setTimeout(() => {}, 5000)`) + "; true", { env: process.env, input: "", ms: 5000, maxBuffer: 10, capture: true });
    expect(loud).toMatchObject({ status: null, errorCode: "ENOBUFS", stderr: "y".repeat(10) });
    const echo = await observedSpawn(ports, node(`let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(s))`), { env: process.env, input: "들어감", ms: 5000, maxBuffer: 1 << 20, capture: false });
    expect(echo).toMatchObject({ status: 0, stdout: "들어감", frames: [] });
  });
});
