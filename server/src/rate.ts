/**
 * 요청 한도(걸음 9c, 순수): 한 창(1분) 동안 한 이름(주소·부르는 쪽)이 부른 수를 세고, 한도를 넘으면 다음 창까지 기다릴 초를 낸다.
 * 한도 값은 데이터(rate.json) 한 곳이 정한다. 세는 것은 이 서버 한 벌의 기억이다(복제가 하나일 때 맞고, 늘리면 공용 저장으로 옮긴다).
 * 받은 쓰기를 버리지 않는다: 넘은 요청은 처리하지 않고 429로 돌려보내 부른 쪽이 다시 보내게 한다.
 * @intent principle:meta.one-source@3 principle:code.pure-largest@1
 */
import LIMITS from "./rate.json";

export type RateLimits = { address: { perMinute: number }; caller: { perMinute: number } };
export const rateLimits: RateLimits = LIMITS;
const WINDOW = 60_000;
/** 넘으면 지난 창의 이름을 쓸어 기억이 끝없이 늘지 않게 한다 */
const SWEEP_AT = 10_000;

export type Take = { ok: true } | { ok: false; retryAfter: number };
export type Counter = { take(name: string, limit: number, now: number): Take };

/** 고정 창 세기: 이름마다 창 시작과 수 */
export function counter(): Counter {
  const seen = new Map<string, { start: number; n: number }>();
  return {
    take(name, limit, now) {
      if (seen.size > SWEEP_AT) for (const [k, v] of seen) if (now - v.start >= WINDOW) seen.delete(k);
      const w = seen.get(name);
      if (!w || now - w.start >= WINDOW) { seen.set(name, { start: now, n: 1 }); return { ok: true }; }
      if (w.n >= limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((w.start + WINDOW - now) / 1000)) };
      w.n += 1;
      return { ok: true };
    },
  };
}

/**
 * 부른 주소: 앞에 선 프록시 수(hops)만큼 x-forwarded-for의 오른쪽에서 센 값을 믿는다(그 왼쪽은 부른 쪽이 지어낼 수 있다).
 * hops가 0이거나 머리가 짧으면 소켓 주소
 */
export function addressOf(forwarded: string | string[] | undefined, socket: string | undefined, hops: number): string {
  const list = (Array.isArray(forwarded) ? forwarded.join(",") : forwarded ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const at = hops > 0 ? list[list.length - hops] : undefined;
  if (at) return at;
  return socket ?? "unknown";
}

/** NEURON_PROXY_HOPS 읽기: 없으면 null(주소 한도 끔), 0 이상 정수가 아니면 짐작하지 않고 실패한다 */
export function proxyHops(v: string | undefined): number | null {
  if (v === undefined || v === "") return null;
  if (!/^\d+$/.test(v)) throw new Error(`NEURON_PROXY_HOPS는 0 이상 정수여야 해요: ${v}`);
  return Number(v);
}
