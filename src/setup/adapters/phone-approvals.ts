import type { ApprovalAsk, Approvals, ConvMessage, PhoneLine, RoutineMessage, RoutinePhone, SaidPhone, WakeNow } from "../../frame";
/**
 * 전화망(agent-mailbox) 에이전트 문의 어댑터: POST {서버}/n/{번호}/call/<도구>(Bearer 열쇠, x-phone 전화기).
 * 번호·열쇠·전화기는 조립이 이 구현의 환경 변수(PHONE_ENV)에서 읽어 넘긴다. Approvals(허락 읽기)·SaidPhone(사람 말 판정: 읽기·주인 번호·판정 글 쓰기)·RoutinePhone(루틴 깨움)이 같은 문을 쓴다
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1
 */

export type PhoneAccess = { url: string; number: string; key: string; phone: string };

/**
 * 이 전화기를 읽는 환경 변수 이름(자리가 띄운 세션에 자리가 넣는다, 지금 대화는 conv). 이 구현의 계약 이름이라 틀은 조립(InstalledPhone.env)으로만 읽는다.
 * 이름은 바꾸지 않는다: 자리·워크플로·만든 입구 스크립트가 같은 이름을 넣고 읽는다(조정 전화 대화 db1ba94f22412fb1663d 차례 24·28)
 */
export const PHONE_ENV = { url: "MB_URL", number: "MB_NUMBER", key: "MB_KEY", phone: "MB_PHONE", conv: "MB_CONV", assertionUrl: "MB_ASSERTION_URL", assertionKey: "MB_ASSERTION_KEY" } as const;

/** 환경에서 전화기를 읽는다: 넷이 다 있으면 닿는 길, 하나라도 없으면 빠진 이름(사람이 읽을 글) */
export function phoneAccessOf(env: Readonly<Record<string, string | undefined>>): { ok: true; access: PhoneAccess } | { ok: false; missing: string } {
  const names = [PHONE_ENV.url, PHONE_ENV.number, PHONE_ENV.key, PHONE_ENV.phone] as const;
  const [url, number, key, phone] = names.map((n) => env[n]);
  if (url && number && key && phone) return { ok: true, access: { url, number, key, phone } };
  return { ok: false, missing: `없는 환경 변수 ${names.filter((n) => !env[n]).join("·")}` };
}

type Call = (tool: string, body: unknown) => Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }>;

/** @intent principle:code.checked-at-boundary@1 */
function citationOf(value: unknown): NonNullable<ConvMessage["cites"]>[number] | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Record<string, unknown>;
  if (typeof c.conv !== "string" || !/^[A-Za-z0-9]{20}$/.test(c.conv)
    || typeof c.seq !== "number" || !Number.isSafeInteger(c.seq) || c.seq < 1
    || typeof c.from !== "string" || !c.from || typeof c.kind !== "string" || !c.kind
    || typeof c.body !== "string" || !c.body.trim() || typeof c.at !== "string" || !Number.isFinite(Date.parse(c.at))
    || (c.fromLabel !== undefined && typeof c.fromLabel !== "string")) return null;
  return { conv: c.conv, seq: c.seq, from: c.from, kind: c.kind, body: c.body, at: c.at, ...(typeof c.fromLabel === "string" ? { fromLabel: c.fromLabel } : {}) };
}

function caller(a: PhoneAccess): Call {
  return async (tool, body) => {
    const r = await fetch(`${a.url.replace(/\/$/, "")}/n/${encodeURIComponent(a.number)}/call/${tool}`, { method: "POST", headers: { authorization: `Bearer ${a.key}`, "x-phone": a.phone, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }).catch((e: Error) => e);
    if (r instanceof Error) return { ok: false, error: `전화망에 닿지 않아요: ${r.message}` };
    const d = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (!r.ok || !d) return { ok: false, error: `전화망 ${tool}이 실패했어요(HTTP ${r.status}${typeof d?.error === "string" ? ` ${d.error}` : ""})` };
    return { ok: true, data: d };
  };
}

function readOf(call: Call): Approvals["read"] {
  return async (conv) => {
    const r = await call("read", { conv, after: 0 });
    if (!r.ok) return { ok: false, error: `대화 ${conv}를 읽지 못했어요: ${r.error}` };
    const d = r.data as { messages?: unknown; members?: unknown; gone?: unknown };
    if (!Array.isArray(d.messages)) return { ok: false, error: `대화 ${conv}를 읽지 못했어요(글 목록이 없어요)` };
    const messages: ConvMessage[] = (d.messages as Record<string, unknown>[]).filter((m) => typeof m.seq === "number").map((m) => ({ seq: m.seq as number, from: String(m.from ?? ""), kind: String(m.kind ?? ""), body: String(m.body ?? ""), at: String(m.at ?? ""), ...(Array.isArray(m.refs) ? { refs: (m.refs as unknown[]).filter((x): x is string => typeof x === "string") } : {}) }));
    for (const [i, raw] of (d.messages as Record<string, unknown>[]).filter((m) => typeof m.seq === "number").entries()) {
      if (raw.cites === undefined) continue;
      // 모양이 틀린 인용은 그 글에만 표시한다: 다른 차례의 허락·판정 읽기를 막지 않고, 그 글을 고른 --said-via만 실패한다
      if (!Array.isArray(raw.cites)) { messages[i]!.citesError = `대화 ${conv} 차례 ${raw.seq}의 서버 인용 목록이 잘못됐어요`; continue; }
      const cites = raw.cites.map(citationOf);
      if (cites.some((c) => c === null)) { messages[i]!.citesError = `대화 ${conv} 차례 ${raw.seq}의 서버 인용 원문이 불완전해요`; continue; }
      messages[i]!.cites = cites as NonNullable<ConvMessage["cites"]>;
    }
    const labels = Object.fromEntries((Array.isArray(d.members) ? (d.members as Record<string, unknown>[]) : []).filter((m) => typeof m.number === "string").map((m) => [m.number as string, String(m.label ?? m.number)]));
    return { ok: true, messages, labels, ...(typeof d.gone === "number" && d.gone > 0 ? { gone: d.gone } : {}) };
  };
}

export function phoneApprovals(a: PhoneAccess): Approvals {
  return { read: readOf(caller(a)) };
}

/** 허락 부탁(ask_approval): 받는 사람은 전화망 서버가 정한다(이 번호의 주인) */
export function phoneAsk(a: PhoneAccess): ApprovalAsk {
  const call = caller(a);
  return {
    async ask(x) {
      const r = await call("ask_approval", x);
      if (!r.ok) return { ok: false, error: `허락을 부탁하지 못했어요: ${r.error}` };
      return typeof r.data.conv === "string" && r.data.conv ? { ok: true, conv: r.data.conv } : { ok: false, error: "허락 부탁의 답에 대화 id가 없어요" };
    },
  };
}

/** 전화기 하나로 여는 길 모두(조립이 이것 하나로 깐다) */
export function phoneLine(a: PhoneAccess): PhoneLine {
  return { approvals: phoneApprovals(a), asks: phoneAsk(a), said: phoneSaid(a), routine: phoneRoutine(a) };
}

export function phoneSaid(a: PhoneAccess): SaidPhone {
  const call = caller(a);
  return {
    read: readOf(call),
    async owner() {
      const r = await call("contacts", {});
      if (!r.ok) return { ok: false, error: `연락처를 읽지 못했어요: ${r.error}` };
      const n = (r.data.owner as { number?: unknown } | undefined)?.number;
      return typeof n === "string" && n ? { ok: true, number: n } : { ok: false, error: "연락처에 주인(사람) 번호가 없어요" };
    },
    async mark(conv, body, refs, id, toHuman) {
      const r = await call("send", { conv, kind: "say", body, refs, id, ...(toHuman ? { need: "none" } : {}) });
      return r.ok ? { ok: true, seq: typeof r.data.seq === "number" ? r.data.seq : undefined } : { ok: false, error: `대화 ${conv}에 판정 글을 쓰지 못했어요: ${r.error}` };
    },
  };
}

export function phoneRoutine(a: PhoneAccess): RoutinePhone {
  const call = caller(a);
  return {
    self: a.number,
    async wakes() {
      const r = await call("wakes", {});
      if (!r.ok) return { ok: false, error: `걸린 깨움을 읽지 못했어요: ${r.error}` };
      if (!Array.isArray(r.data.wakes)) return { ok: false, error: "걸린 깨움을 읽지 못했어요(wakes 목록이 없어요)" };
      const wakes: WakeNow[] = (r.data.wakes as Record<string, unknown>[]).filter((w) => typeof w.id === "string").map((w) => ({ id: w.id as string, conv: String(w.conv ?? ""), everyHours: typeof w.everyHours === "number" ? w.everyHours : null, note: String(w.note ?? ""), next: typeof w.next === "string" ? w.next : null }));
      return { ok: true, wakes };
    },
    async wake(w) {
      const r = await call("wake", w);
      return r.ok ? { ok: true } : { ok: false, error: `깨움 ${w.id}를 걸지 못했어요: ${r.error}` };
    },
    async messages(conv) {
      const r = await call("read", { conv, after: 0 });
      if (!r.ok) return { ok: false, error: `대화 ${conv}를 읽지 못했어요: ${r.error}` };
      const d = r.data as { messages?: unknown };
      if (!Array.isArray(d.messages)) return { ok: false, error: `대화 ${conv}를 읽지 못했어요(글 목록이 없어요)` };
      const messages: RoutineMessage[] = (d.messages as Record<string, unknown>[]).filter((m) => typeof m.seq === "number").map((m) => ({ seq: m.seq as number, from: String(m.from ?? ""), kind: String(m.kind ?? ""), at: String(m.at ?? ""), ...(typeof m.wake === "string" ? { wake: m.wake } : {}), ...(typeof m.outcome === "string" ? { outcome: m.outcome } : {}) }));
      return { ok: true, messages };
    },
  };
}
