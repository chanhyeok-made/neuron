/**
 * 쓰기 깨움: 지켜보는 문서(또는 그 바로 아래 행)가 바뀌면 정한 주소를 한 번 부른다. 사본을 내는 일이 시각이 아니라 쓰기에서 시작하게 한다.
 * 무엇을 보고 어디를 부르나는 배포 값이다(NEURON_WATCHES, JSON [{org, doc, url, body?}]): 코드는 조직·제품·받는 쪽을 모른다.
 * 열쇠는 NEURON_WATCH_TOKEN 하나(Bearer)이고 로그에 싣지 않는다. 잇단 쓰기는 하나로 모은다. 부름의 실패는 쓰기에 닿지 않고, 몇 번 다시 보낸 뒤 로그로 남긴다.
 * 모으는 사이 파드가 죽으면 그 깨움은 없어진다: 받는 쪽이 드문 예약을 그물로 둔다
 * @intent principle:meta.trigger-over-timer@1 principle:code.contain-failure@1 principle:data.fail-loudly@1 principle:code.checked-at-boundary@1
 */
import { ID } from "./shapes";

export type Watch = { org: string; doc: string; url: string; body?: unknown };
/** 쓰기 하나가 끝난 뒤: 바뀐 항목과 그 부모 문서의 id */
export type Written = { org: string; docs: readonly string[] };
type Post = (url: string, body: string) => Promise<number>;

/** 배포 값 읽기: 모양이 틀리거나 열쇠가 없으면 서버가 뜨지 않는다(안 깨우는 것을 조용히 넘기지 않게) */
export function watchesIn(raw: string | undefined, token: string | undefined): Watch[] {
  if (raw === undefined || raw.trim() === "") return [];
  let v: unknown;
  try { v = JSON.parse(raw); } catch { throw new Error("NEURON_WATCHES는 [{\"org\",\"doc\",\"url\",\"body\"?}] JSON이에요"); }
  if (!Array.isArray(v)) throw new Error("NEURON_WATCHES는 배열이에요");
  const out = v.map((x, i) => {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o.org !== "string" || !ID.test(o.org) || typeof o.doc !== "string" || !ID.test(o.doc) || typeof o.url !== "string" || !/^https:\/\//.test(o.url)) throw new Error(`NEURON_WATCHES의 ${i + 1}번째 모양이 틀려요(org·doc은 id, url은 https)`);
    return { org: o.org, doc: o.doc, url: o.url, ...(o.body !== undefined ? { body: o.body } : {}) };
  });
  if (out.length && !token) throw new Error("NEURON_WATCHES가 있으면 NEURON_WATCH_TOKEN도 있어야 해요");
  return out;
}

export const fetchPost = (token: string): Post => async (url, body) =>
  (await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "user-agent": "neuron" }, body })).status;

/** 쓰기를 받아 모았다가 부른다. settle은 마지막 쓰기 뒤 기다릴 때, retries는 실패한 뒤 다시 보낼 때까지의 사이들 */
export function writeWatch(watches: readonly Watch[], post: Post, log: (line: string) => void, settle = 5_000, retries: readonly number[] = [5_000, 30_000, 120_000]) {
  const timers = new Map<Watch, NodeJS.Timeout>();
  const arm = (w: Watch, wait: number, tried: number) => {
    clearTimeout(timers.get(w));
    timers.set(w, setTimeout(() => { timers.delete(w); void send(w, tried); }, wait));
  };
  const send = async (w: Watch, tried: number) => {
    let status = 0, error: string | undefined;
    try { status = await post(w.url, JSON.stringify(w.body ?? {})); } catch (e) { error = e instanceof Error ? e.message : String(e); }
    const ok = status >= 200 && status < 300;
    log(JSON.stringify({ event: "write_watch", org: w.org, doc: w.doc, ok, status, tried: tried + 1, ...(error ? { error } : {}) }));
    // 그 사이 새 쓰기가 다시 걸었으면 그 부름이 대신한다
    if (!ok && tried < retries.length && !timers.has(w)) arm(w, retries[tried]!, tried + 1);
  };
  return {
    wrote: (x: Written) => { for (const w of watches) if (w.org === x.org && x.docs.includes(w.doc)) arm(w, settle, 0); },
    /** 닫을 때: 모으던 것을 바로 보낸다(배포가 깨움을 삼키지 않게) */
    flush: async () => { const due = [...timers.keys()]; for (const t of timers.values()) clearTimeout(t); timers.clear(); await Promise.all(due.map((w) => send(w, retries.length))); },
  };
}
