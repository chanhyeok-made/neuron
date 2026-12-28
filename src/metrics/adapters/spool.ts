/** 쌓아 두는 보내기 어댑터: 안쪽 보내는 곳(재기 싱크)을 감싸 못 보낸 것을 기기 임시 폴더의 파일에 쌓는다(훅과 같은 파일·같은 차례 deliver) */
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkEvent, type RuleEvent, SHAPE } from "../domain/event";
import { deliver, enqueue, sendDue, SPOOL, type SendLimit, type SpoolDue, type SpoolLimit, type SpoolMark } from "../domain/spool";
import { type Stamp, stamped } from "../domain/stamp";
import type { MetricQueue, MetricSink } from "../ports";

/** stamp를 주면 재기 자신의 사건(버린 수 metrics.dropped · 차오름 metrics.backlog)에 그 도장을 찍는다 */
const markOf = (stamp?: Stamp): SpoolMark | undefined => (stamp ? (d) => stamped(stamp, [{ ...d, source: "cli" }]).events[0] ?? null : undefined);
const fileIo = (dir: string) => {
  const path = join(dir, SPOOL.file);
  return {
    read: () => { try { return readFileSync(path, "utf8"); } catch { return null; } },
    size: () => { try { return statSync(path).size; } catch { return 0; } },
    write: (text: string) => { mkdirSync(dir, { recursive: true }); writeFileSync(path, text); },
    append: (text: string) => { mkdirSync(dir, { recursive: true }); appendFileSync(path, text); },
  };
};
const mb = (n: number) => (n % 1_000_000 === 0 ? `${n / 1_000_000}MB` : `${n}바이트`);

/** stamp를 주면 상한을 넘어 버린 수와 차오름을 담은 사건에 그 도장을 찍어 함께 보내거나 쌓는다 */
export function spooledSink(inner: MetricSink, dir = join(tmpdir(), SPOOL.dir), limit: SendLimit = SPOOL, stamp?: Stamp): MetricSink {
  const mark = markOf(stamp);
  const io = { ...fileIo(dir), post: (events: readonly RuleEvent[]) => inner.send(events) };
  return {
    async send(events) {
      const r = await deliver(events, io, limit, (e) => checkEvent(e, SHAPE).length === 0, mark);
      return "error" in r ? { ok: false, error: `${r.error}, 쌓아 둠 ${r.queued}개${r.dropped ? `, 상한 ${mb(limit.maxBytes)}를 넘어 오래된 ${r.dropped}개를 버림` : ""}` } : { ok: true };
    },
  };
}

/** 쌓기만 하는 어댑터(동기, 같은 파일): 끝나는 neuron 명령이 추적을 남긴다. 다음 보내기(spooledSink·훅)가 함께 보낸다. 쌓기만 해도 상한을 지킨다(넘친 수는 stamp로 표시) */
export function spoolQueue(dir = join(tmpdir(), SPOOL.dir), limit: SpoolLimit = SPOOL, stamp?: Stamp): MetricQueue {
  const io = fileIo(dir), mark = markOf(stamp);
  return { queue: (events) => enqueue(events, io, (e) => checkEvent(e, SHAPE).length === 0, limit, mark) };
}

/** 쌓기만 하는 명령도 먼저 보낼 때인가(domain sendDue): 차올랐거나 가장 오래된 것이 묵었으면. 같은 임시 폴더에서 보내는 훅이 없으면 아무도 보내지 않는다. 앞 8KB만 읽는다 */
export function spoolDue(dir = join(tmpdir(), SPOOL.dir), limit: SpoolDue = SPOOL, now = Date.now()): boolean {
  const io = fileIo(dir), size = io.size();
  if (!size) return false;
  let head: string | null = null;
  try {
    const fd = openSync(join(dir, SPOOL.file), "r");
    try { const b = Buffer.alloc(8192); head = b.subarray(0, readSync(fd, b, 0, b.length, 0)).toString("utf8"); } finally { closeSync(fd); }
  } catch {}
  return sendDue(head, size, now, limit);
}
