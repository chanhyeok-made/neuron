/**
 * 호출 관측 v1의 호출자 몫(공통 호출 관측 계약 0841b84d 판6 2–4절): 직접 자식 훅 호출의 사실(begin·end·skipped), 공급자 예약 줄(영수증·진단), 대기 예산.
 * 수집 창구·저장 서비스·공급자 이름을 모른다. 프로세스·HTTP·시계·id·해시는 부르는 쪽이 포트로 준다(ObservationPorts).
 * 생성 훅 스크립트(Codex dispatcherScript, 자리 입구의 공통 고리 hook-loop runHooks)에 embedFunctions로 옮겨 실으므로 함수마다 스스로 완결되게 둔다(인자·내장·함께 싣는 함수만 부른다).
 * @intent principle:code.ports-adapters@1 principle:code.checked-at-boundary@1 principle:code.contain-failure@1 principle:code.one-implementation@1
 */
import { parseCallObservation as parseObservation } from "../../contracts/call-observation";
import { hookSuppliersProblem as suppliersProblem } from "../../contracts/hook-suppliers";
import { sessionConfigOf as configOf, type SessionConfigRead } from "../../contracts/session-config";
import { observationStderrSplitter as stderrSplitter, type ObservationFrame } from "./call-observation-stderr";
const parseCallObservation = parseObservation; // 생성 스크립트에는 함께 실은 함수 이름을 그대로 부른다
const observationStderrSplitter = stderrSplitter;
const sessionConfigOf = configOf;
const hookSuppliersProblem = suppliersProblem;

/** 공급자 활성화 입력과 자손 대기 몫의 환경 변수(계약 2절·4절). 아래 함수들은 같은 글자를 쓴다(시험이 본다) */
export const CALL_OBSERVATION_CONTEXT_ENV = "CALL_OBSERVATION_CONTEXT";
export const CALL_OBSERVATION_ALLOWANCE_ENV = "CALL_OBSERVATION_ALLOWANCE";

export type ObservationPlan =
  | { active: false; reason: "not-configured" | "bad-config" | "missing-token" | "invalid-context" | "no-sync-hooks" | "unsupported-budget" }
  | { active: true; endpoint: string; token: string; requestTimeoutMs: number; parentCallId?: string; localMs: number; childMs: number };

/**
 * 이번 동기 dispatch를 관측할지와 대기 예산 W의 나눔(순수). timeoutsSec는 돌릴 동기 훅마다의 제 한도(초, H).
 * - 들어온 context가 있으면 중첩 호출이다: 그 callId를 parentCallId로, 들어온 allowance를 W로 쓴다(설정 총예산으로 다시 시작하지 않는다). 둘 중 하나라도 없거나 틀리면 관측하지 않는다.
 * - 관측 대기를 H에서 빼지 않는다: 바깥 기한(outer)까지 남은 때가 ΣH + W + 남겨 둘 몫(HOOK_RESERVE_MS 5000, 끝 처리·출력)을 다 담을 때만 켠다. 못 담으면 unsupported-budget(켜지 않는다).
 * - 나눔: 직접 자식마다 floor(W/2n)(공급자의 선택 지문 읽기 몫), 나머지는 이 호출자의 요청 대기 몫 L. L + Σ Wi = W. 쓰지 않은 몫은 돌려받지 않는다(v1).
 */
export function observationPlanOf(read: SessionConfigRead, env: Readonly<Record<string, string | undefined>>, outer: number | null, now: number, timeoutsSec: readonly number[]): ObservationPlan {
  if (read.kind === "bad") return { active: false, reason: "bad-config" };
  const o = read.kind === "ok" ? read.config.hookObservation : undefined;
  if (!o) return { active: false, reason: "not-configured" };
  const token = env[o.tokenEnv];
  if (!token) return { active: false, reason: "missing-token" };
  const exact = (text: string | undefined, fields: string[]): Record<string, unknown> | null => {
    try {
      const v = JSON.parse(text ?? "");
      return v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === fields.length && fields.every((k) => Object.hasOwn(v, k)) && v.version === 1 ? v : null;
    } catch { return null; }
  };
  let total = o.totalWaitBudgetMs, parentCallId: string | undefined;
  const context = env["CALL_OBSERVATION_CONTEXT"], allowance = env["CALL_OBSERVATION_ALLOWANCE"];
  if (context !== undefined || allowance !== undefined) {
    const c = exact(context, ["version", "callId"]), a = exact(allowance, ["version", "ms"]);
    if (!c || typeof c.callId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(c.callId)) return { active: false, reason: "invalid-context" };
    if (!a || typeof a.ms !== "number" || !Number.isSafeInteger(a.ms) || a.ms < 0) return { active: false, reason: "invalid-context" };
    parentCallId = c.callId;
    total = a.ms;
  }
  const n = timeoutsSec.length;
  if (!n) return { active: false, reason: "no-sync-hooks" };
  const own = timeoutsSec.reduce((sum, sec) => sum + sec * 1000, 0);
  if (outer === null || outer - now < own + total + 5000) return { active: false, reason: "unsupported-budget" }; // 5000은 HOOK_RESERVE_MS(시험이 본다)
  const childMs = Math.floor(total / (2 * n));
  return { active: true, endpoint: o.endpoint, token, requestTimeoutMs: o.requestTimeoutMs, ...(parentCallId ? { parentCallId } : {}), localMs: total - n * childMs, childMs };
}

/** 훅 입력 원문 → session 지문(계약 3절 표). 문자열은 UTF-8 바이트의 SHA256(sha256: 바이트 → 소문자 hex). trim·정규화·강제 변환을 하지 않는다 */
export function sessionFingerprintOf(raw: string, sha256: (bytes: Uint8Array) => string): Record<string, unknown> {
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return { kind: "invalid", type: "input" }; }
  if (!input || typeof input !== "object" || Array.isArray(input)) return { kind: "invalid", type: "input" };
  if (!Object.hasOwn(input, "session_id")) return { kind: "missing" };
  const v = (input as Record<string, unknown>).session_id;
  if (v === null) return { kind: "null" };
  if (typeof v === "string") { const bytes = new TextEncoder().encode(v); return { kind: "string", bytes: bytes.length, sha256: sha256(bytes) }; }
  return { kind: "invalid", type: Array.isArray(v) ? "array" : typeof v };
}

export type FrameRead = { receipt: Record<string, unknown>; key: string; content: string } | { reason: "invalid-frame" | "unknown-version" | "wrong-parent" | "truncated-frame" | "oversize-frame" };

/**
 * 예약 줄 하나 → 영수증 또는 진단 까닭(순수). 검사는 공통 검사기(parseCallObservation) 하나로: 줄을 provider.receipt 봉투의 receipt 자리에 넣어 원본 바이트째 검사한다.
 * 먼저 줄 하나가 JSON 값 하나인지 보므로 봉투의 다른 칸을 만들 수 없다. key는 같은 진입·phase, content는 정규화한 내용(겹침·충돌 가르기)
 */
export function receiptOfFrame(frame: ObservationFrame, callId: string): FrameRead {
  if (frame.kind === "oversize") return { reason: "oversize-frame" };
  const broken = frame.endedByLf ? "invalid-frame" : "truncated-frame";
  let text: string, wire: unknown;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(frame.bytes);
    wire = JSON.parse(text);
  } catch { return { reason: broken }; }
  if (!wire || typeof wire !== "object" || Array.isArray(wire)) return { reason: broken };
  const w = wire as Record<string, unknown>;
  if (typeof w.schema === "string" && w.schema !== "call.provider.v1") return { reason: "unknown-version" };
  if (typeof w.parentCallId === "string" && w.parentCallId !== callId) return { reason: "wrong-parent" };
  // 자리 값(eventId·at)은 고정해 둔다: 같은 줄이면 content가 같다
  const head = '{"schema":"call.observation.v1","eventId":"00000000-0000-4000-8000-000000000000","callId":' + JSON.stringify(callId) + ',"phase":"provider.receipt","at":"1970-01-01T00:00:00.000Z","receipt":';
  const parsed = parseCallObservation(new TextEncoder().encode(head + text + "}"));
  if (!parsed.ok) return { reason: "invalid-frame" };
  const receipt = parsed.event.receipt as Record<string, unknown>;
  return { receipt, key: receipt.parentCallId + " " + receipt.providerInvocationId + " " + receipt.phase, content: parsed.canonicalJson };
}

/** 직접 자식 하나를 돌린 끝(spawnSync와 같은 뜻: 끊기면 status null·signal, 못 띄우거나 한도·버퍼를 넘으면 errorCode) */
export type ObservedEnd = { status: number | null; signal: string | null; errorCode: string | null; stdout: string; stderr: string; frames: ObservationFrame[] };

/**
 * 활성 호출의 자식 하나를 띄워 끝을 기다린다. stderr는 읽는 자리에서 바로 예약 줄을 떼고(observationStderrSplitter), 정책 버퍼 한도(maxBuffer)는 뗀 뒤의 정책 바이트에만 센다:
 * 예약 줄이 정책 출력의 한도를 먼저 쓰지 않는다(계약 3절). 한도를 넘거나(ENOBUFS) 시간이 지나면(ETIMEDOUT) SIGTERM으로 끊는다(spawnSync와 같은 끝).
 * 포트: spawn은 node:child_process의 spawn, after(ms, f)는 ms 뒤에 f를 부르고 그 예약을 거두는 함수를 준다(시계). capture=false면 예약 줄을 떼기만 하고 모으지 않는다(대기 몫 0)
 */
export function observedSpawn(ports: { spawn: (command: string, options: Record<string, unknown>) => unknown; after: (ms: number, f: () => void) => () => void }, command: string, opts: { env: Record<string, string | undefined>; input: string; ms: number; maxBuffer: number; capture: boolean; cwd?: string }): Promise<ObservedEnd> {
  type Child = { stdout: NodeJS.ReadableStream & { destroy(): void }; stderr: NodeJS.ReadableStream & { destroy(): void }; stdin: NodeJS.WritableStream & { on(e: string, f: () => void): unknown }; on(e: string, f: (...a: never[]) => void): unknown; kill(signal: string): boolean };
  return new Promise((done) => {
    const split = observationStderrSplitter();
    const out: Uint8Array[] = [], err: Uint8Array[] = [], frames: ObservationFrame[] = [];
    let outBytes = 0, errBytes = 0, errorCode: string | null = null, finished = false, p: Child | null = null;
    let exited: [number | null, string | null] | null = null;
    // 끊은 뒤에는 셸이 끝난 때 끝낸다: 셸이 exec하지 않는 곳(dash 등)에서 손자가 파이프를 쥐고 있어도 close를 기다리지 않는다(끈 길의 spawnSync와 같다)
    const cut = (code: string) => { if (errorCode === null) errorCode = code; try { p?.kill("SIGTERM"); } catch {} if (exited) finish(...exited); };
    // 정책 바이트만 한도까지 모은다(넘으면 앞 몫만 남기고 끊는다)
    const keep = (into: Uint8Array[], piece: Uint8Array, had: number): number => {
      const room = opts.maxBuffer - had;
      into.push(piece.slice(0, Math.max(0, Math.min(room, piece.length))));
      if (piece.length > room) cut("ENOBUFS");
      return had + piece.length;
    };
    const take = (r: { policy: Uint8Array[]; frames: ObservationFrame[] }) => { for (const piece of r.policy) errBytes = keep(err, piece, errBytes); frames.push(...r.frames); };
    const text = (parts: Uint8Array[]) => { const all = new Uint8Array(parts.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of parts) { all.set(x, at); at += x.length; } return new TextDecoder().decode(all); };
    const finish = (status: number | null, signal: string | null) => {
      if (finished) return;
      finished = true;
      stopTimer();
      try { p?.stdout.destroy(); p?.stderr.destroy(); } catch {}
      take(split.end(opts.capture));
      done({ status, signal, errorCode, stdout: text(out), stderr: text(err), frames });
    };
    const stopTimer = ports.after(opts.ms, () => cut("ETIMEDOUT"));
    try { p = ports.spawn(command, { shell: true, env: opts.env, ...(opts.cwd ? { cwd: opts.cwd } : {}), stdio: ["pipe", "pipe", "pipe"] }) as Child; }
    catch (e) { errorCode = (e as { code?: string })?.code ?? "spawn-error"; finish(null, null); return; }
    p.stdout.on("data", (x: Uint8Array) => { outBytes = keep(out, x, outBytes); });
    p.stderr.on("data", (x: Uint8Array) => take(split.write(x, opts.capture)));
    p.on("error", (e: { code?: string }) => { if (errorCode === null) errorCode = typeof e?.code === "string" ? e.code : "spawn-error"; finish(null, null); });
    p.on("exit", (code: number | null, signal: string | null) => { exited = [code, signal]; if (errorCode !== null) finish(code, signal); });
    p.on("close", (code: number | null, signal: string | null) => finish(code, signal));
    p.stdin.on("error", () => {});
    p.stdin.end(opts.input);
  });
}

/** 관측이 바깥과 닿는 포트: post는 이벤트 본문 하나를 ms 안에 내고 HTTP 끝 코드를 준다(연결·기한 오류는 던진다) */
export type ObservationPorts = { post: (body: string, ms: number) => Promise<number>; now: () => number; iso: () => string; uuid: () => string };

/**
 * 활성 계획의 창구에 내는 post 포트(계약 5절: 창구는 {endpoint}/events 하나, bearer). 하네스마다의 호출자(Codex 디스패처·Claude Code 자리 입구)가 같은 것을 쓴다.
 * request(fetch 모양)는 부르는 쪽이 준다(포트). 끝 코드만 보고 본문은 읽어 버린다
 */
export function observationPostOf(plan: { endpoint: string; token: string }, request: (url: string, init: Record<string, unknown>) => Promise<{ status: number; arrayBuffer(): Promise<unknown> }>): (body: string, ms: number) => Promise<number> {
  const url = new URL("events", plan.endpoint.endsWith("/") ? plan.endpoint : plan.endpoint + "/").href;
  return async (body, ms) => {
    const r = await request(url, { method: "POST", headers: { authorization: "Bearer " + plan.token, "content-type": "application/json" }, body, signal: AbortSignal.timeout(ms) });
    try { await r.arrayBuffer(); } catch {}
    return r.status;
  };
}

/**
 * 활성 계획 하나의 호출자(계약 4절 순서): 자식마다 caller.begin → 새 callId context와 몫 Wi로 띄움 → 예약 줄을 영수증·진단으로 → caller.end. 기한으로 돌리지 않은 훅은 caller.skipped.
 * 내기는 로컬 몫 L 안에서만: 한 번의 대기는 min(requestTimeoutMs, 남은 L), 기다린 만큼 L에서 뺀다. 기록됐는지 모르는 끝(5xx·연결·기한)만 같은 본문으로 한 번 더 낸다(재시도 상한 2번, 새 id를 만들지 않는다).
 * L이 0이면 새 요청과 선택 파싱을 멈춘다(예약 줄 떼기는 자식 실행 쪽에서 그대로 한다). 내기의 실패·관측 오류는 훅 실행과 그 끝을 바꾸지 않는다
 */
export function callObserverOf(plan: { requestTimeoutMs: number; parentCallId?: string; localMs: number; childMs: number }, ports: ObservationPorts, meta: { event: string; session: Record<string, unknown> }) {
  let local = plan.localMs;
  const relation = plan.parentCallId ? { parentCallId: plan.parentCallId } : {};
  async function submit(fields: Record<string, unknown>): Promise<"committed" | "rejected" | "unknown" | "budget-exhausted" | "invalid"> {
    let body: string;
    try {
      // 낼 사실도 같은 검사기로 본다: 이 판이 모양을 잘못 만들었으면 내지 않는다(받는 쪽도 거절한다)
      const checked = parseCallObservation(new TextEncoder().encode(JSON.stringify({ schema: "call.observation.v1", eventId: ports.uuid(), ...fields, at: ports.iso() })));
      if (!checked.ok) return "invalid";
      body = checked.canonicalJson;
    } catch { return "invalid"; }
    for (let attempt = 0; attempt < 2; attempt++) {
      if (local <= 0) return "budget-exhausted";
      const wait = Math.min(plan.requestTimeoutMs, local), t0 = ports.now();
      let status = 0;
      try { status = await ports.post(body, wait); } catch {}
      local -= Math.max(0, ports.now() - t0);
      if (status === 200 || status === 201) return "committed";
      if (status >= 400 && status < 500) return "rejected";
    }
    return "unknown";
  }
  return {
    left: () => Math.max(0, local),
    async skipped(): Promise<void> {
      try { await submit({ callId: ports.uuid(), ...relation, phase: "caller.skipped", reason: "deadline" }); } catch {}
    },
    /** start(덧붙일 환경, 예약 줄을 모을까)가 자식을 띄워 끝을 준다. 그 끝을 그대로 돌려준다(관측은 끝을 바꾸지 않는다) */
    async run(hookId: string, start: (extra: Record<string, string>, capture: boolean) => Promise<ObservedEnd>): Promise<ObservedEnd> {
      const callId = ports.uuid();
      try { await submit({ callId, ...relation, phase: "caller.begin", hookId, event: meta.event, session: meta.session }); } catch {}
      const t0 = ports.now();
      const end = await start({ CALL_OBSERVATION_CONTEXT: JSON.stringify({ version: 1, callId }), CALL_OBSERVATION_ALLOWANCE: JSON.stringify({ version: 1, ms: plan.childMs }) }, local > 0);
      const elapsedMs = Math.max(0, Math.round(ports.now() - t0));
      try {
        if (local > 0) {
          const seen = new Map<string, string>(), receipts: Record<string, unknown>[] = [], counts: Record<string, number> = {};
          const count = (reason: string) => { counts[reason] = (counts[reason] ?? 0) + 1; };
          for (const frame of end.frames) {
            const r = receiptOfFrame(frame, callId);
            if ("reason" in r) { count(r.reason); continue; }
            const had = seen.get(r.key);
            if (had === undefined) { seen.set(r.key, r.content); receipts.push(r.receipt); }
            else if (had !== r.content) count("conflicting-frame"); // 첫 영수증을 두고 충돌 사실을 더한다
          }
          for (const receipt of receipts) await submit({ callId, ...relation, phase: "provider.receipt", receipt });
          for (const [reason, n] of Object.entries(counts)) await submit({ callId, ...relation, phase: "observer.diagnostic", reason, count: n });
        }
        const out = end.stdout.trim();
        let policyOutputParse = "absent";
        if (out) { try { JSON.parse(out); policyOutputParse = "ok"; } catch { policyOutputParse = "invalid"; } }
        const ident = (v: string | null) => (v === null || /^[A-Za-z0-9_.-]+$/.test(v) ? v : "unknown");
        await submit({ callId, ...relation, phase: "caller.end", status: end.status, signal: ident(end.signal), errorCode: ident(end.errorCode), elapsedMs, policyOutputParse });
      } catch {}
      return end;
    },
  };
}

/** 호출자 스크립트(Codex dispatcherScript·Claude Code 자리 입구)에 함께 싣는 함수: 세션 설정 읽기(sessionConfigOf와 그것이 부르는 hookSuppliersProblem)까지 */
export const CALL_OBSERVATION_CALLER_FUNCTIONS = [hookSuppliersProblem, sessionConfigOf, parseCallObservation, observationStderrSplitter, observationPlanOf, sessionFingerprintOf, receiptOfFrame, observedSpawn, observationPostOf, callObserverOf] as const;
