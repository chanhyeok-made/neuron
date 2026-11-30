/** 호출 관측 v1의 공통 입력 경계. 저장·인증·실행 서비스는 모른다.
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1
 */
export type CallObservationEvent = Readonly<Record<string, unknown>> & {
  readonly schema: "call.observation.v1";
  readonly eventId: string;
  readonly callId: string;
  readonly parentCallId?: string;
  readonly phase: "caller.begin" | "caller.end" | "caller.skipped" | "provider.receipt" | "observer.diagnostic";
  readonly at: string;
};
export type CallObservationProblem = "invalid-utf8" | "invalid-json" | "duplicate-key" | "invalid-envelope";
export type CallObservationParsed =
  | { ok: true; event: CallObservationEvent; canonicalJson: string }
  | { ok: false; reason: CallObservationProblem };

/** 원본 HTTP 본문(bytes)에 한 번 적용한다. 부르는 쪽에서 먼저 JSON.parse/stringify하지 않는다.
 * 검사 조각을 모두 이 안에 둔다: 호출자 실행 스크립트(dispatcherScript)가 embedFunctions로 같은 구현을 옮겨 싣는다(principle:code.one-implementation).
 */
export function parseCallObservation(raw: Uint8Array): CallObservationParsed {
  type Obj = Record<string, unknown>;
  const object = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
  const keys = (o: Obj, required: string[], optional: string[] = []) => required.every((k) => Object.hasOwn(o, k)) && Object.keys(o).every((k) => required.includes(k) || optional.includes(k));
  const oneOf = (v: unknown, values: string[]) => typeof v === "string" && values.includes(v);
  const integer = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
  const nonnegative = (v: unknown) => integer(v) && v >= 0;
  const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
  const sha = (v: unknown) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
  const identifier = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_.-]+$/.test(v);
  function utc(v: unknown): boolean {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)) return false;
    const year = Number(v.slice(0, 4)), month = Number(v.slice(5, 7)), day = Number(v.slice(8, 10));
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    return days !== undefined && day >= 1 && day <= days && Number(v.slice(11, 13)) < 24 && Number(v.slice(14, 16)) < 60 && Number(v.slice(17, 19)) < 60;
  }
  function session(v: unknown): boolean {
    if (!object(v)) return false;
    if (oneOf(v.kind, ["missing", "null"])) return keys(v, ["kind"]);
    if (v.kind === "string") return keys(v, ["kind", "bytes", "sha256"]) && nonnegative(v.bytes) && sha(v.sha256);
    return v.kind === "invalid" && keys(v, ["kind", "type"]) && oneOf(v.type, ["boolean", "number", "array", "object", "input"]);
  }
  function file(v: unknown): boolean {
    if (!object(v) || v.basis !== "disk-at-entry") return false;
    if (v.read === "ok") return keys(v, ["basis", "read", "sha256"]) && sha(v.sha256);
    if (!keys(v, ["basis", "read", "reason"])) return false;
    return (v.read === "error" && oneOf(v.reason, ["io", "deadline", "too-large"])) ||
      (v.read === "not-attempted" && oneOf(v.reason, ["no-allowance", "unsupported-reader", "unsupported-processing"]));
  }
  function provider(v: unknown, callId: unknown): boolean {
    if (!object(v) || v.schema !== "call.provider.v1" || v.parentCallId !== callId || !uuid(v.providerInvocationId) || !utc(v.at) || typeof v.mode !== "string" || !/^[a-z0-9.-]{1,64}$/.test(v.mode) || !session(v.session)) return false;
    const base = ["schema", "parentCallId", "providerInvocationId", "phase", "at", "mode", "session"];
    if (v.phase === "begin") return keys(v, [...base, "file"]) && file(v.file);
    return v.phase === "end" && keys(v, [...base, "outcome", "decision", "elapsedMs"]) && nonnegative(v.elapsedMs) &&
      ((v.outcome === "returned" && oneOf(v.decision, ["pass", "block", "unknown"])) || (v.outcome === "caught-error" && v.decision === "unknown"));
  }
  function envelope(v: unknown): v is CallObservationEvent {
    if (!object(v) || v.schema !== "call.observation.v1" || !uuid(v.eventId) || !uuid(v.callId) || !utc(v.at) || (Object.hasOwn(v, "parentCallId") && !uuid(v.parentCallId))) return false;
    const base = ["schema", "eventId", "callId", "phase", "at"];
    const shape = (fields: string[]) => keys(v, [...base, ...fields], ["parentCallId"]);
    switch (v.phase) {
      case "caller.begin": return shape(["hookId", "event", "session"]) && identifier(v.hookId) && identifier(v.event) && session(v.session);
      case "caller.end": return shape(["status", "signal", "errorCode", "elapsedMs", "policyOutputParse"]) && (v.status === null || integer(v.status)) && (v.signal === null || identifier(v.signal)) && (v.errorCode === null || identifier(v.errorCode)) && nonnegative(v.elapsedMs) && oneOf(v.policyOutputParse, ["ok", "invalid", "absent"]);
      case "caller.skipped": return shape(["reason"]) && oneOf(v.reason, ["deadline", "not-selected"]);
      case "provider.receipt": return shape(["receipt"]) && provider(v.receipt, v.callId);
      case "observer.diagnostic": return shape(["reason", "count"]) && integer(v.count) && v.count > 0 && oneOf(v.reason, ["invalid-frame", "unknown-version", "wrong-parent", "truncated-frame", "oversize-frame", "conflicting-frame", "telemetry-error", "budget-exhausted"]);
      default: return false;
    }
  }

  /** JSON.parse에서 사라지는 중복 키도 이스케이프를 푼 키로 거절한다.
   * v1에는 배열이 없다. 깊이8을 넘는 입력도 v1 모양이 될 수 없어 여기서 거절한다.
   * 예외에는 입력/키/내용을 넣지 않는다.
   */
  function strictJson(text: string): unknown {
    let at = 0;
    const bad = (): never => { throw "invalid-json"; };
    const space = () => { while (/[\x20\x09\x0a\x0d]/.test(text[at] ?? "!") && at < text.length) at++; };
    function string(): string {
      const start = at++;
      while (at < text.length) {
        const ch = text[at++];
        if (ch === "\\") { at++; continue; }
        if (ch === '"') {
          try { return JSON.parse(text.slice(start, at)) as string; } catch { return bad(); }
        }
      }
      return bad();
    }
    function value(depth: number): unknown {
      if (depth > 8) return bad();
      space();
      if (text[at] === '"') return string();
      if (text[at] === "{") {
        at++;
        const out: Obj = Object.create(null);
        const seen = new Set<string>();
        space();
        if (text[at] === "}") { at++; return out; }
        for (;;) {
          space();
          if (text[at] !== '"') return bad();
          const key = string();
          if (seen.has(key)) throw "duplicate-key";
          seen.add(key);
          space();
          if (text[at++] !== ":") return bad();
          out[key] = value(depth + 1);
          space();
          const end = text[at++];
          if (end === "}") return out;
          if (end !== ",") return bad();
        }
      }
      const token = /^(?:null|true|false|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(at))?.[0];
      if (!token) return bad();
      at += token.length;
      const parsed: unknown = JSON.parse(token);
      if (typeof parsed === "number" && !Number.isSafeInteger(parsed)) return bad();
      return parsed;
    }
    const result = value(0);
    space();
    if (at !== text.length) return bad();
    return result;
  }
  function canonical(v: unknown): string {
    if (object(v)) return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
    return JSON.stringify(v);
  }

  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw); }
  catch { return { ok: false, reason: "invalid-utf8" }; }
  let parsed: unknown;
  try { parsed = strictJson(text); }
  catch (reason) { return { ok: false, reason: reason === "duplicate-key" ? "duplicate-key" : "invalid-json" }; }
  if (!envelope(parsed)) return { ok: false, reason: "invalid-envelope" };
  return { ok: true, event: parsed, canonicalJson: canonical(parsed) };
}
