/**
 * 쌓아 두고 보내기(순수한 차례, 입출력은 받은 io): 못 보낸 이벤트를 파일 하나에 쌓아 두었다가 다음 보낼 때 함께 보낸다.
 * 훅 스크립트와 neuron 명령이 같은 함수·같은 파일을 쓴다(훅에는 글로 옮겨 싣는다: 스스로 완결되어 있다)
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1
 */
import type { RuleEvent } from "./event";

/**
 * 쌓아 두는 곳(기기 임시 폴더 아래)과 상한: 용량(바이트)으로 잰다. 사건 크기가 들쭉날쭉해(평균 326바이트, /private/tmp 27,822줄 9,066,562바이트) 개수로는 디스크를 얼마 쓰는지 모른다(2026-11-15, 전화 대화 fafbf867b4f487de7627 차례 34).
 * maxBytes 1MB: 사건 약 3,000개. 평소 쌓인 것은 0~14줄(5KB 아래)이라 그 200배이고, 한 번에 보내는 배치로도 가볍다(재기 싱크로는 1000건씩 나눠 보낸다, 훅의 5초 안).
 * fillBytes 250KB(상한의 4분의 1): 넘친 채 보내는 차례마다, 가장 오래된 것이 sendAgeSec 넘게 묵었으면(그 사이 보낼 때가 왔는데 못 보냈다) 차오름 신호(metrics.backlog)를 함께 보내 버리기 전에 바깥에서 보이게 한다.
 * 크기만으로는 "한동안 못 보냈다"를 가르지 못한다: 도구를 많이 쓰는 턴은 쌓기만 하는 훅(after-tool의 hook.ran·hook.judged)이 4분 만에 250KB를 채운다(2026-12-11 20:06Z 한 세션, 549개·238초, 보내기는 됐다, 고장 대화 3dfd477353a7d3a5c153).
 * sendAgeSec 600(10분): 쌓기만 하는 명령과 훅은 가장 오래된 것이 이만큼 묵었으면 차오르기 전에도 보낸다(훅은 턴 끝만 보내면 도구를 오래 쓰는 한 턴이 그대로 나이가 된다: 2026-12-12 01:28Z 3044초, 같은 고장 대화). 같은 임시 폴더에서 보내는 훅이 없는 자리(세션 없는 자리 데몬이 80초마다 neuron을 부른다)는
 * 차오를 때까지 아무도 보내지 않아, 보낼 수 있는데도 6시간마다 차오름 신호가 울렸다(2026-11-16 00:32Z, 전화 대화 157c71e6fc4b8bacd186 차례 1). 차오름은 "한동안 못 보냈다"일 때만 울린다
 * 넘치면 오래된 것부터 버리고 버린 수를 metrics.dropped 하나에 모은다
 */
export const SPOOL = { dir: "dna-metrics", file: "spool.jsonl", maxBytes: 1_000_000, fillBytes: 250_000, sendAgeSec: 600 } as const;
export type SpoolLimit = { readonly maxBytes: number; readonly fillBytes: number };
/** 보내기(deliver)의 상한: 차오름 신호는 차오르고(fillBytes) 묵었을 때(sendAgeSec)만 */
export type SendLimit = SpoolLimit & { readonly sendAgeSec: number };
export type SpoolDue = { readonly fillBytes: number; readonly sendAgeSec: number };

/**
 * 쌓기만 하는 명령이 먼저 보낼 때인가(순수): 차올랐거나(size가 fillBytes 이상) 가장 오래된 것(head의 첫 줄)이 sendAgeSec 넘게 묵었으면.
 * 첫 줄을 읽지 못하면 나이로는 보내지 않는다(크기로는 여전히 보낸다)
 * @intent principle:data.no-loss@2
 */
export function sendDue(head: string | null, size: number, now: number, limit: SpoolDue): boolean {
  if (size >= limit.fillBytes) return true;
  if (!size || !head) return false;
  try {
    const at = Date.parse((JSON.parse(head.split("\n")[0]!) as { at?: string }).at ?? "");
    return Number.isFinite(at) && now - at >= limit.sendAgeSec * 1000;
  } catch { return false; }
}
/** 재기 자신의 사건을 만든다(도장 찍기): 버린 수 · 차오름. 만들지 못하면 null */
export type SpoolMark = (draft: { kind: "metrics.dropped"; dropped: number } | { kind: "metrics.backlog"; bytes: number; queued: number; age?: number }) => RuleEvent | null;

export type SpoolIo = {
  read(): string | null;
  write(text: string): void;
  append(text: string): void;
  post(events: readonly RuleEvent[]): Promise<{ ok: true } | { ok: false; error: string }>;
};

/**
 * 쌓인 것과 새것을 가림(ok)을 지난 것만 보내고, 실패하면 새것까지 상한만큼 쌓는다. 보낼 것이 없으면 sent 0.
 * 쌓인 것이 차오르고(fillBytes 이상) 가장 오래된 것이 sendAgeSec 넘게 묵었으면(나이를 모르면 알린다) 쌓인 바이트·수·나이(초)를 담은 metrics.backlog를 함께 보낸다(못 보내면 함께 쌓되 앞의 것은 하나로 바꾼다).
 * 실패해 쌓을 때는 파일을 다시 읽어 보내는 동안 다른 훅이 더한 줄까지 합친다(처음 읽은 것으로 덮으면 그 줄을 잃는다, review F5). 상한 안이면 다시 쓰지 않고 새것만 덧붙인다(다시 읽은 뒤 쓰기 전에 더해진 줄도 잃지 않게).
 * 상한을 넘어 버린 오래된 사건의 수는 결과(dropped)로 내고, mark를 주면 그 수를 담은 사건을 쌓인 것 끝에 함께 둔다(다음 보내기가 가져간다, review F6)
 * @intent principle:data.no-loss@2 principle:data.fail-loudly@1
 */
export async function deliver(fresh: readonly RuleEvent[], io: SpoolIo, limit: SendLimit, ok: (e: RuleEvent) => boolean, mark?: SpoolMark): Promise<{ sent: number; queued: 0; dropped: 0 } | { sent: 0; error: string; queued: number; dropped: number }> {
  const parse = (text: string | null) => (text ?? "").split("\n").flatMap((l) => { try { return l ? [JSON.parse(l) as RuleEvent] : []; } catch { return []; } });
  const text = io.read();
  const old = parse(text);
  const bytes = Buffer.byteLength(text ?? "");
  let signal: RuleEvent | null = null;
  if (mark && old.length && bytes >= limit.fillBytes) {
    const s = mark({ kind: "metrics.backlog", bytes, queued: old.length });
    const first = old.reduce((m, e) => Math.min(m, Date.parse(e.at) || m), Infinity);
    const age = s && Number.isFinite(first) ? Math.max(0, Math.floor((Date.parse(s.at) - first) / 1000)) : NaN;
    signal = !Number.isFinite(age) ? s : age >= limit.sendAgeSec ? { ...s!, age } : null;
  }
  const all = [...old, ...fresh, ...(signal ? [signal] : [])].filter(ok);
  if (!all.length) return { sent: 0, queued: 0, dropped: 0 };
  const r = await io.post(all).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
  if (r.ok) {
    // 보낸 줄만 걷는다: 보내는 동안 다른 훅이 더한 줄은 남겨 다음 보내기가 가져간다(통째로 비우면 그 줄을 잃는다)
    if (old.length) { try { const sent = new Set(old.map((e) => e.id)); io.write(unsentLines(io.read() ?? "", sent)); } catch {} }
    return { sent: all.length, queued: 0, dropped: 0 };
  }
  // 지금 파일(처음 읽은 것 + 보내는 동안 더해진 줄)에 새것을 더한다. 같은 id는 한 번만. 차오름 신호는 새 것 하나만 둔다
  let now: RuleEvent[];
  try { now = parse(io.read()); } catch { now = old; }
  const seen = new Set<string>();
  const merged = [...now, ...fresh, ...(signal ? [signal] : [])].filter((e) => ok(e) && !(signal && e.kind === "metrics.backlog" && e !== signal) && !seen.has(e.id) && !!seen.add(e.id));
  // 상한 안이고 바꿀 차오름 신호가 없으면 새것만 덧붙인다. 통째로 쓰면(writeFileSync는 먼저 비운다) 같은 때 도는 훅이 빈 파일을 읽고 제 것만 다시 써 앞의 줄을 모두 잃는다
  // (2026-12-01·12-07 CI: 끝 훅이 나란히 돌아 첫 끝의 재기 줄이 사라짐, 고장 대화 8417e79e0bae3c8ad6a9)
  const known = new Set(now.map((e) => e.id)), add = merged.filter((e) => !known.has(e.id));
  if (!signal && merged.reduce((n, e) => n + Buffer.byteLength(JSON.stringify(e)) + 1, 0) <= limit.maxBytes) {
    try { if (add.length) io.append(add.map((e) => JSON.stringify(e)).join("\n") + "\n"); } catch {}
    return { sent: 0, error: r.error, queued: merged.length, dropped: 0 };
  }
  const { kept, dropped } = capped(merged, limit.maxBytes, mark);
  try { io.write(kept.map((e) => JSON.stringify(e)).join("\n") + (kept.length ? "\n" : "")); } catch {}
  return { sent: 0, error: r.error, queued: kept.length, dropped };
}

/**
 * 상한 지키기(순수, 바이트): 넘치면 오래된 것부터 버리고 새것만 남긴다. mark를 주면 버린 수를 담은 사건(metrics.dropped) 하나가 끝에 붙는다(만들지 못하면 그 자리도 쌓인 것에 준다).
 * 이미 있던 버린 수 표시는 하나로 모은다: 상한에 붙은 채 쌓기만 하면 쌓을 때마다 표시가 하나씩 늘어 쌓인 것을 밀어낸다. dropped는 이번에 버린 사건 수(표시는 세지 않는다)
 * @intent principle:data.fail-loudly@1
 */
export function capped(events: readonly RuleEvent[], maxBytes: number, mark?: SpoolMark): { kept: RuleEvent[]; dropped: number } {
  const size = (e: RuleEvent) => Buffer.byteLength(JSON.stringify(e)) + 1;
  if (events.reduce((n, e) => n + size(e), 0) <= maxBytes) return { kept: [...events], dropped: 0 };
  const marks = events.filter((e) => e.kind === "metrics.dropped");
  const before = marks.reduce((n, e) => n + (typeof e.dropped === "number" ? e.dropped : 0), 0);
  const rest = events.filter((e) => e.kind !== "metrics.dropped");
  // 버린 수가 가장 클 때의 표시로 자리를 잡아 둔다(실제 표시는 이보다 길지 않다)
  const probe = mark ? mark({ kind: "metrics.dropped", dropped: before + rest.length }) : null;
  const pool = probe ? rest : [...events];
  let room = maxBytes - (probe ? size(probe) : 0), i = pool.length;
  while (i > 0 && room - size(pool[i - 1]!) >= 0) room -= size(pool[--i]!);
  const kept = pool.slice(i);
  if (!probe) return { kept, dropped: i };
  return { kept: [...kept, mark!({ kind: "metrics.dropped", dropped: before + i }) ?? probe], dropped: i };
}

/** 쌓인 글에서 보낸 id의 줄과 읽지 못하는 줄을 뺀 나머지(줄마다 끝에 줄바꿈) */
export function unsentLines(text: string, sent: ReadonlySet<string>): string {
  const keep = text.split("\n").filter((l) => { if (!l) return false; try { return !sent.has((JSON.parse(l) as RuleEvent).id); } catch { return false; } });
  return keep.length ? keep.join("\n") + "\n" : "";
}

/**
 * 보내지 않고 쌓기만(순수한 차례): 자주 도는 훅(도구 쓰기 전·뒤 등)은 네트워크를 기다리지 않게 줄만 더하고, 다음 deliver(세션 시작·턴 끝)가 함께 보낸다.
 * 가림(ok)을 지난 것만 쌓는다. 쌓은 수.
 * 쌓기만 해도 상한을 지킨다: 같은 임시 폴더에서 보내는 프로세스가 없으면(자리 데몬처럼 TMPDIR이 다른 곳) deliver가 오지 않아 줄이 끝없이 는다
 * (2026-11-10~13 /private/tmp에 27,822줄, 대화 79baa2b8be9618cd6a89 차례 10). 크기(size)만 보고, 넘쳤을 때만 읽어 다시 쓴다
 * @intent principle:data.no-loss@2
 */
export function enqueue(fresh: readonly RuleEvent[], io: { append(text: string): void; size(): number; read(): string | null; write(text: string): void }, ok: (e: RuleEvent) => boolean, limit: SpoolLimit, mark?: SpoolMark): number {
  const kept = fresh.filter(ok);
  if (!kept.length) return 0;
  try { io.append(kept.map((e) => JSON.stringify(e)).join("\n") + "\n"); } catch { return 0; }
  try {
    if (io.size() <= limit.maxBytes) return kept.length;
    const parse = (t: string) => t.split("\n").flatMap((l) => { try { return l ? [JSON.parse(l) as RuleEvent] : []; } catch { return []; } });
    const text = io.read() ?? "";
    // 상한의 10분의 9까지 줄여 둔다: 상한에 딱 맞추면 쌓을 때마다 다시 읽고 쓴다
    const left = capped(parse(text), Math.floor(limit.maxBytes * 0.9), mark).kept;
    // 읽은 사이 다른 프로세스가 줄을 더했으면 합치고, 파일을 다시 썼으면(보내기가 걷었으면) 덮지 않고 다음 쌓기에 맡긴다
    const now = io.read() ?? "";
    if (!now.startsWith(text)) return kept.length;
    const all = [...left, ...parse(now.slice(text.length))];
    io.write(all.map((e) => JSON.stringify(e)).join("\n") + "\n");
  } catch {}
  return kept.length;
}
