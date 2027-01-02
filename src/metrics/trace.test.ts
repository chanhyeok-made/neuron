/** 재기 판 3: 추적 칸(trace·span·parent·ms), 새 종류의 모양표 검사, 쌓아 보내기, 추적 포트 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { spoolDue, spooledSink, spoolQueue } from "./adapters/spool";
import { checkEvent, eventProblems, relayOf, type RuleEvent, SHAPE } from "./domain/event";
import { ciRanOf, commandOf, composedOf, preparedOf, renderComparedOf, sourceReadOf, sourceReads, tallyRead } from "./domain/observe";
import { sessionConfigOf } from "../contracts/session-config";
import { capped, deliver, enqueue, sendDue, SPOOL, type SpoolMark } from "./domain/spool";
import type { MetricQueue, MetricSink, Stamp } from "./ports";
import { offRunTrace, runTraceOf } from "./use-cases";

const base = { schema: 3 as const, id: "u1", at: "2026-11-09T00:00:00.000Z", repo: "o/r", session: "s1" };
const ev = (n: number): RuleEvent => ({ ...base, id: `u${n}`, kind: "correction.asked", source: "hook" });

describe("계약 판 3", () => {
  it("모델 호출은 턴(trace)이 있어야 하고 토큰·멈춘 까닭만 싣는다", () => {
    expect(eventProblems({ kind: "llm.called", source: "hook", trace: "p1", span: "m1", model: "claude-x", tokens: { input: 3, output: 5, cacheRead: 100 }, size: 108, stop: "tool_use", ms: 1200 })).toEqual([]);
    expect(eventProblems({ kind: "llm.called", source: "hook" })).toEqual(["llm.called에 trace가 없어요"]);
    expect(eventProblems({ kind: "llm.called", source: "hook", trace: "p1", stop: "그냥" as never })).toEqual([expect.stringContaining("stop는")]);
  });
  it("칸마다 모양표 하나로 가린다: 글이 섞일 수 있는 칸(이름·판정 id)은 모양을 지난 것만", () => {
    expect(eventProblems({ kind: "tool.called", source: "hook", trace: "p1", tool: "bash", name: "Bash", size: 40, error: false })).toEqual([]);
    expect(eventProblems({ kind: "tool.called", source: "hook", trace: "p1", tool: "bash", name: "rm -rf /" })).toEqual([expect.stringContaining("name는")]);
    expect(eventProblems({ kind: "hook.ran", source: "hook", hook: "stop", verdict: "block", judges: ["paths", "intent.leak"], ms: 30 })).toEqual([]);
    expect(eventProblems({ kind: "hook.ran", source: "hook", hook: "stop", judges: ["코드 글"] })).toEqual([expect.stringContaining("judges는")]);
    expect(eventProblems({ kind: "source.read", source: "cli", docs: 12, rows: 300, bytes: 9000, unread: { network: 1 }, adapter: "file" })).toEqual([]);
    expect(eventProblems({ kind: "source.read", source: "cli", unread: { mystery: 1 } as never })).toEqual([expect.stringContaining("unread는")]);
    expect(eventProblems({ kind: "command.ran", source: "cli", command: "check", exit: 1, errors: 2, ms: 900 })).toEqual([]);
    expect(eventProblems({ kind: "ci.ran", source: "ci", job: "wake", outcome: "success", woke: 8 })).toEqual([]);
  });
  it("종류에 없는 칸은 막는다(예전 말 그대로)", () => {
    expect(eventProblems({ kind: "turn.ended", source: "hook", rule: "rule:a.b" })).toEqual(["turn.ended에 없는 칸 rule"]);
  });
  it("모르는 종류는 한 줄로", () => {
    expect(checkEvent({ kind: "nope", source: "hook" }, SHAPE)).toEqual(["모르는 종류 nope"]);
  });
});

describe("쌓아 보내기(훅과 명령이 같은 차례)", () => {
  // 상한은 바이트다. ev(1)~ev(9)는 줄 길이가 같아 "사건 n개만큼"으로 적는다(더하는 바이트는 표시 자리)
  const L = Buffer.byteLength(JSON.stringify(ev(1))) + 1;
  const lim = (n: number, extra = 0, fill = Infinity, sendAgeSec = 600) => ({ maxBytes: n * L + extra, fillBytes: fill, sendAgeSec });
  const ids = (t: string) => t.trim().split("\n").map((l) => (JSON.parse(l) as RuleEvent).id);
  const io = (text: string | null, ok: boolean) => {
    const w: string[] = [], posted: RuleEvent[][] = [];
    return { w, posted, io: { read: () => text, write: (t: string) => { w.push(t); }, append: (t: string) => { w.push((w.at(-1) ?? text ?? "") + t); }, post: async (es: readonly RuleEvent[]) => { posted.push([...es]); return ok ? ({ ok: true } as const) : ({ ok: false, error: "HTTP 503" } as const); } } };
  };
  const dropMark = (n: { i: number }) => (d: Parameters<SpoolMark>[0]): RuleEvent => ({ ...base, id: `m${++n.i}`, at: "2026-11-09T01:00:00.000Z", source: "hook", ...d });
  it("못 보내면 새것까지 상한만큼 새것만 쌓고, 다음에 쌓인 것과 함께 보내 비운다", async () => {
    const a = io(null, false);
    expect(await deliver([ev(1), ev(2), ev(3)], a.io, lim(2), () => true)).toEqual({ sent: 0, error: "HTTP 503", queued: 2, dropped: 1 });
    expect(ids(a.w[0]!)).toEqual(["u2", "u3"]);
    const b = io(a.w[0]!, true);
    expect(await deliver([ev(4)], b.io, lim(2), () => true)).toEqual({ sent: 3, queued: 0, dropped: 0 });
    expect(b.posted[0]!.map((e) => e.id)).toEqual(["u2", "u3", "u4"]);
    expect(b.w).toEqual([""]);
  });
  it("보내는 동안 다른 훅이 더한 줄은 걷지 않고 남겨 다음 보내기가 가져간다", async () => {
    let text = JSON.stringify(ev(1)) + "\n";
    const sio = { read: () => text, write: (t: string) => { text = t; }, append: (t: string) => { text += t; }, post: async () => { text += JSON.stringify(ev(9)) + "\n"; return { ok: true } as const; } };
    expect(await deliver([ev(2)], sio, lim(10), () => true)).toEqual({ sent: 2, queued: 0, dropped: 0 });
    expect(ids(text)).toEqual(["u9"]);
  });
  it("못 보내 쌓을 때 보내는 동안 다른 훅이 더한 줄을 덮어 잃지 않는다(review F5)", async () => {
    let text = JSON.stringify(ev(1)) + "\n";
    const sio = { read: () => text, write: (t: string) => { text = t; }, append: (t: string) => { text += t; }, post: async () => { text += JSON.stringify(ev(9)) + "\n"; return { ok: false, error: "HTTP 503" } as const; } };
    expect(await deliver([ev(2)], sio, lim(10), () => true)).toEqual({ sent: 0, error: "HTTP 503", queued: 3, dropped: 0 });
    expect(ids(text)).toEqual(["u1", "u9", "u2"]);
  });
  it("못 보내 쌓을 때 다시 읽은 뒤 쓰기 전에 다른 훅이 더한 줄도 잃지 않는다(2026-12-07 CI 끝 훅 재기 줄이 사라짐)", async () => {
    let text = JSON.stringify(ev(1)) + "\n", reads = 0;
    const sio = { read: () => { const t = text; if (++reads === 2) text += JSON.stringify(ev(9)) + "\n"; return t; }, write: (t: string) => { text = t; }, append: (t: string) => { text += t; }, post: async () => ({ ok: false, error: "HTTP 503" }) as const };
    expect(await deliver([ev(2)], sio, lim(10), () => true)).toEqual({ sent: 0, error: "HTTP 503", queued: 2, dropped: 0 });
    expect(ids(text)).toEqual(["u1", "u9", "u2"]);
  });
  it("상한을 넘어 버린 수를 결과로 내고, 그 수를 담은 이벤트를 쌓인 것 끝에 둔다(review F6)", async () => {
    const a = io(null, false);
    expect(await deliver([ev(1), ev(2), ev(3), ev(4)], a.io, lim(3, 20), () => true, dropMark({ i: 0 }))).toEqual({ sent: 0, error: "HTTP 503", queued: 3, dropped: 2 });
    const kept = a.w[0]!.trim().split("\n").map((l) => JSON.parse(l) as RuleEvent);
    expect(kept.map((e) => e.id)).toEqual(["u3", "u4", "m2"]);
    expect(kept[2]!.dropped).toBe(2);
    expect(checkEvent(kept[2]!, SHAPE)).toEqual([]);
    expect(checkEvent({ ...kept[2]!, dropped: 0 }, SHAPE)).not.toEqual([]);
  });
  it("상한은 개수가 아니라 바이트: 큰 사건 하나가 작은 사건 여럿의 자리를 쓴다", async () => {
    const big: RuleEvent = { ...ev(5), kind: "tool.called", trace: "t1", tool: "bash", name: "x".repeat(60) };
    const a = io(null, false);
    expect(await deliver([ev(1), ev(2), ev(3), big], a.io, lim(3), () => true)).toEqual({ sent: 0, error: "HTTP 503", queued: 2, dropped: 2 });
    expect(ids(a.w[0]!)).toEqual(["u3", "u5"]);
    expect(Buffer.byteLength(a.w[0]!)).toBeLessThanOrEqual(3 * L);
  });
  it("차올랐으면(fillBytes 이상) 쌓인 바이트·수·나이를 담은 차오름 신호를 함께 보내고, 못 보내면 하나만 남긴다", async () => {
    const text = [1, 2, 3].map((i) => JSON.stringify(ev(i))).join("\n") + "\n";
    const n = { i: 0 };
    const a = io(text, true);
    expect(await deliver([], a.io, lim(10, 0, 2 * L), () => true, dropMark(n))).toEqual({ sent: 4, queued: 0, dropped: 0 });
    const sig = a.posted[0]!.at(-1)!;
    expect([sig.kind, sig.bytes, sig.queued, sig.age]).toEqual(["metrics.backlog", 3 * L - 1 + 1, 3, 3600]);
    expect(checkEvent(sig, SHAPE)).toEqual([]);
    // 못 보내면 쌓이고, 다시 못 보내도 신호는 새 것 하나만
    let file = text;
    const sio = { read: () => file, write: (t: string) => { file = t; }, append: (t: string) => { file += t; }, post: async () => ({ ok: false, error: "HTTP 503" }) as const };
    await deliver([], sio, lim(10, 1000, 2 * L), () => true, dropMark(n));
    await deliver([], sio, lim(10, 1000, 2 * L), () => true, dropMark(n));
    const kinds = file.trim().split("\n").map((l) => (JSON.parse(l) as RuleEvent).kind);
    expect(kinds.filter((k) => k === "metrics.backlog")).toHaveLength(1);
    // 차오르기 전에는 신호가 없다
    const c = io(text, true);
    await deliver([], c.io, lim(10, 0, 4 * L), () => true, dropMark(n));
    expect(c.posted[0]!.map((e) => e.kind)).not.toContain("metrics.backlog");
    // 차올랐어도 가장 오래된 것이 sendAgeSec보다 어리면(바쁜 턴이 금방 채웠을 뿐, 보내기는 된다) 신호가 없다(고장 대화 3dfd477353a7d3a5c153)
    const d = io(text, true);
    await deliver([], d.io, lim(10, 0, 2 * L, 3601), () => true, dropMark(n));
    expect(d.posted[0]!.map((e) => e.kind)).not.toContain("metrics.backlog");
  });
  it("쌓기만(enqueue): 가림을 지난 것만 줄로 더하고, 상한 안이면 다시 쓰지 않으며, 다음 보내기가 함께 보낸다", async () => {
    let text = "";
    const writes: string[] = [];
    expect(enqueue([ev(1), { ...ev(2), rule: "x" } as RuleEvent], { append: (t) => { text += t; }, size: () => Buffer.byteLength(text), read: () => text, write: (t) => { writes.push(t); } }, (e) => checkEvent(e, SHAPE).length === 0, lim(10))).toBe(1);
    expect(writes).toEqual([]);
    const b = io(text, true);
    expect(await deliver([ev(3)], b.io, lim(10), () => true)).toEqual({ sent: 2, queued: 0, dropped: 0 });
    expect(b.posted[0]!.map((e) => e.id)).toEqual(["u1", "u3"]);
  });
  it("쌓기만 해도 상한을 넘으면 새것만 남기고, 버린 수 표시는 쌓을 때마다 늘지 않고 하나로 모인다", () => {
    let text = "";
    const n = { i: 0 };
    const qio = { append: (t: string) => { text += t; }, size: () => Buffer.byteLength(text), read: () => text, write: (t: string) => { text = t; } };
    for (let i = 1; i <= 9; i++) enqueue([ev(i)], qio, () => true, lim(4, 30), dropMark(n));
    const kept = text.trim().split("\n").map((l) => JSON.parse(l) as RuleEvent);
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(4 * L + 30);
    expect(kept.filter((e) => e.kind === "metrics.dropped")).toHaveLength(1);
    expect(kept.at(-2)!.id).toBe("u9");
    expect(kept.at(-1)!.dropped).toBe(9 - (kept.length - 1));
  });
  it("쌓기만 하다 넘쳐 다시 쓸 때, 읽은 사이 파일을 다시 쓴 프로세스(보내기)가 있으면 덮지 않는다", () => {
    let text = [1, 2, 3].map((i) => JSON.stringify(ev(i))).join("\n") + "\n", reads = 0;
    const qio = { append: (t: string) => { text += t; }, size: () => Buffer.byteLength(text), read: () => { if (++reads === 2) text = ""; return text; }, write: (t: string) => { text = t; } };
    expect(enqueue([ev(4)], qio, () => true, lim(2))).toBe(1);
    expect(text).toBe("");
  });
  it("상한 지키기(capped): 표시를 만들지 못하면 새것만 상한만큼", () => {
    expect(capped([ev(1), ev(2), ev(3)], 2 * L).kept.map((e) => e.id)).toEqual(["u2", "u3"]);
    expect(capped([ev(1), ev(2), ev(3)], 2 * L, () => null)).toEqual({ kept: [ev(2), ev(3)], dropped: 1 });
    expect(capped([ev(1)], 2 * L, () => null)).toEqual({ kept: [ev(1)], dropped: 0 });
  });
  it("가림을 못 지난 것은 버린다", async () => {
    const a = io(null, true);
    expect(await deliver([ev(1), { ...ev(2), rule: "x" } as RuleEvent], a.io, lim(10), (e) => checkEvent(e, SHAPE).length === 0)).toEqual({ sent: 1, queued: 0, dropped: 0 });
  });
  it("어댑터: 안쪽이 실패하면 파일에 쌓고 까닭에 쌓은 수를 붙인다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "spool-"));
    let ok = false;
    const inner: MetricSink = { send: async () => (ok ? { ok: true } : { ok: false, error: "PostHog 503" }) };
    expect(await spooledSink(inner, dir).send([ev(1)])).toEqual({ ok: false, error: "PostHog 503, 쌓아 둠 1개" });
    expect(await spooledSink(inner, dir, lim(1)).send([ev(5)])).toEqual({ ok: false, error: `PostHog 503, 쌓아 둠 1개, 상한 ${L}바이트를 넘어 오래된 1개를 버림` });
    // 도장을 주면 버린 수를 같은 도장으로 찍어 쌓인 것 끝에 둔다
    const st: Stamp = { next: () => ({ id: "d1", at: "2026-11-16T00:00:00.000Z" }), repo: "o/r" };
    expect((await spooledSink(inner, dir, lim(1, 120), st).send([ev(6), ev(7)])).ok).toBe(false);
    const spooled = readFileSync(join(dir, "spool.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RuleEvent);
    expect(spooled.map((e) => [e.id, e.kind, e.dropped])).toEqual([["u7", "correction.asked", undefined], ["d1", "metrics.dropped", 2]]);
    writeFileSync(join(dir, "spool.jsonl"), JSON.stringify(ev(1)) + "\n");
    ok = true;
    expect(await spooledSink(inner, dir).send([ev(2)])).toEqual({ ok: true });
    expect(readFileSync(join(dir, "spool.jsonl"), "utf8")).toBe("");
    writeFileSync(join(dir, "spool.jsonl"), "깨진 줄\n");
    expect(await spooledSink(inner, dir).send([ev(3)])).toEqual({ ok: true });
  });
  it("먼저 보낼 때(sendDue): 차올랐거나 가장 오래된 첫 줄이 묵었으면. 첫 줄을 못 읽으면 크기로만", () => {
    const at = Date.parse(base.at), due = { fillBytes: 1000, sendAgeSec: 600 };
    const head = JSON.stringify(ev(1)) + "\n";
    expect(sendDue(head, 10, at + 599_000, due)).toBe(false);
    expect(sendDue(head, 10, at + 600_000, due)).toBe(true);
    expect(sendDue(head, 1000, at, due)).toBe(true);
    expect(sendDue("깨진 줄\n", 10, at + 9e9, due)).toBe(false);
    expect(sendDue(null, 0, at + 9e9, due)).toBe(false);
  });
  it("어댑터: 먼저 보낼 때(spoolDue)는 파일 크기와 첫 줄의 나이로 본다(세션 없는 자리 데몬이 6시간 쌓기만 하던 일)", () => {
    const dir = mkdtempSync(join(tmpdir(), "spool-fill-"));
    const at = Date.parse(base.at), due = (n: number) => ({ fillBytes: n, sendAgeSec: 600 });
    expect(spoolDue(dir, due(2 * L), at + 9e9)).toBe(false);
    writeFileSync(join(dir, "spool.jsonl"), JSON.stringify(ev(1)) + "\n" + JSON.stringify(ev(2)) + "\n");
    expect(spoolDue(dir, due(2 * L), at)).toBe(true);
    expect(spoolDue(dir, due(10 * L), at + 60_000)).toBe(false);
    expect(spoolDue(dir, due(10 * L), at + 600_000)).toBe(true);
  });
});

describe("추적 포트", () => {
  const stamp = (more: Partial<Stamp> = {}): Stamp => { let n = 0; return { next: () => ({ id: `id-${++n}`, at: "2026-11-09T00:00:00.000Z" }), repo: "o/r", ...more }; };
  const queueOf = () => { const got: RuleEvent[] = []; return { got, queue: { queue: (es: readonly RuleEvent[]) => (got.push(...es), es.length) } satisfies MetricQueue }; };
  it("한 실행이 뿌리 span 하나, 안의 일은 그 아래에서 걸린 시간을 재고 실패해도 적는다. close 한 번에 쌓는다", async () => {
    const { got, queue } = queueOf();
    let now = 1000;
    const t = runTraceOf(queue, stamp(), () => now);
    expect(t.link).toBe(`${t.trace}:id-2`);
    expect(await t.span({ kind: "source.read", source: "cli", docs: 2 }, async () => { now += 250; return "v"; })).toBe("v");
    await expect(t.span({ kind: "context.composed", source: "cli", chars: 3 }, async () => { now += 5; throw new Error("x"); })).rejects.toThrow("x");
    t.event({ kind: "setup.prepared", source: "cli", outcome: "made" });
    expect(got).toEqual([]);
    now += 10;
    expect(t.close({ kind: "command.ran", source: "cli", command: "prepare", exit: 0 })).toEqual({ sent: 4, problems: [] });
    expect(got.map((e) => [e.kind, e.trace, e.span, e.parent, e.ms])).toEqual([
      ["source.read", "id-1", "id-3", "id-2", 250], ["context.composed", "id-1", "id-4", "id-2", 5], ["setup.prepared", "id-1", undefined, "id-2", undefined], ["command.ran", "id-1", "id-2", undefined, 265],
    ]);
  });
  it("넘겨받은 trace를 잇고 뿌리의 위는 넘겨준 span이다(일감 하나 = trace 하나). 에이전트 id는 모든 이벤트에", () => {
    const { got, queue } = queueOf();
    const t = runTraceOf(queue, stamp({ relay: { trace: "job1", parent: "run7" }, agentId: "agent-3" }), () => 0);
    expect(t.trace).toBe("job1");
    expect(t.link).toBe("job1:id-1");
    t.event({ kind: "setup.prepared", source: "cli", outcome: "same" });
    t.close({ kind: "command.ran", source: "cli", command: "prepare", exit: 0 });
    expect(got.map((e) => [e.kind, e.trace, e.span, e.parent, e.agentId])).toEqual([["setup.prepared", "job1", undefined, "id-1", "agent-3"], ["command.ran", "job1", "id-1", "run7", "agent-3"]]);
  });
  it("계약에 어긋나면 아무것도 쌓지 않고 까닭", () => {
    const { got, queue } = queueOf();
    const t = runTraceOf(queue, stamp(), () => 0);
    t.event({ kind: "setup.prepared", source: "cli" } as never);
    expect(t.close({ kind: "command.ran", source: "cli", command: "check", exit: 0 }).problems).toEqual(["setup.prepared: setup.prepared에 outcome가 없어요"]);
    expect(got).toEqual([]);
  });
  it("꺼지면 일만 돌리고 아무것도 쌓지 않으며 아래 일에 넘길 것도 없다", async () => {
    expect(await offRunTrace.span({ kind: "source.read", source: "cli" }, async () => 7)).toBe(7);
    expect(offRunTrace.close({ kind: "command.ran", source: "cli", command: "check", exit: 0 })).toEqual({ sent: 0, problems: [] });
    expect(offRunTrace.link).toBe("");
  });
  it("쌓기 어댑터는 같은 파일에 줄만 더하고(가림을 지난 것만) 다음 보내기가 함께 보낸다", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-queue-"));
    expect(spoolQueue(dir).queue([ev(1), { ...ev(2), kind: "모름" as never }])).toBe(1);
    const sent: RuleEvent[] = [];
    expect(await spooledSink({ send: async (es) => (sent.push(...es), { ok: true }) }, dir).send([ev(3)])).toEqual({ ok: true });
    expect(sent.map((e) => e.id)).toEqual(["u1", "u3"]);
  });
  it("쌓기만 하는 길도 상한을 지킨다: 보내지 않는 프로세스(임시 폴더가 다른 자리)가 쌓기만 해도 파일이 상한(1MB)을 넘지 않는다(/private/tmp 27,822줄, 대화 79baa2b8be9618cd6a89 차례 10)", () => {
    const dir = mkdtempSync(join(tmpdir(), "dna-queue-cap-"));
    // 상한을 줄여 같은 길을 본다: 1MB를 1만 번 나눠 쌓으면 10초가 든다(2026-11-16 시험 시간 측정). 상한을 넘으면 앞을 버리는 길은 크기와 상관없이 같다
    const limit = { ...SPOOL, maxBytes: SPOOL.maxBytes / 100, fillBytes: SPOOL.fillBytes / 100 };
    const q = spoolQueue(dir, limit);
    // 상한의 약 1.3배를 쌓기만 한다
    for (let i = 0; i < 100; i++) q.queue([ev(i)]);
    const text = readFileSync(join(dir, "spool.jsonl"), "utf8");
    expect(Buffer.byteLength(text)).toBeGreaterThan(limit.maxBytes * 0.5);
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(limit.maxBytes);
    // 새것을 남긴다
    expect((JSON.parse(text.trim().split("\n").at(-1)!) as RuleEvent).id).toBe("u99");
  });
});

describe("릴레이 trace와 에이전트 id", () => {
  it("trace:span 모양만 잇고, 에이전트 id는 id 모양만", () => {
    expect(relayOf("job1:run7", "agent-3", SHAPE)).toEqual({ trace: "job1", parent: "run7", agentId: "agent-3" });
    expect(relayOf(" job1:run7 ", undefined, SHAPE)).toEqual({ trace: "job1", parent: "run7" });
    expect(relayOf("job1", "에이전트", SHAPE)).toEqual({});
    expect(relayOf("a:b:c", "", SHAPE)).toEqual({});
    expect(relayOf("job 1:x", 3, SHAPE)).toEqual({});
  });
  it("세션 설정의 agentId는 id 모양이어야 한다", () => {
    expect(sessionConfigOf(JSON.stringify({ keys: { source: "K" }, agentId: "agent-3" }))).toEqual({ kind: "ok", config: { keys: { source: "K" }, agentId: "agent-3" } });
    expect(sessionConfigOf(JSON.stringify({ keys: { source: "K" }, agentId: "a b" })).kind).toBe("bad");
  });
});

describe("층이 한 일 → 초안", () => {
  it("명령: 모르는 이름은 other", () => {
    expect(commandOf("check", 1)).toEqual({ kind: "command.ran", source: "cli", command: "check", exit: 1 });
    // 준 말이 틀려 멈췄으면 까닭 이름만 싣고, 그 모양은 보내기 전의 가림을 지난다
    expect(commandOf("learn", 1, "add", "unknown-tag")).toEqual({ kind: "command.ran", source: "cli", command: "learn-add", exit: 1, slip: "unknown-tag" });
    expect(checkEvent({ ...commandOf("learn", 1, "add", "unknown-tag") }, SHAPE)).toEqual([]);
    expect(commandOf("leak", 0).command).toBe("other");
    expect(commandOf(undefined, 0).command).toBe("other");
    // 선반 배움은 아래 명령까지 가른다(엶·남김·놓침), 재지 않는 아래 명령은 그 명령 그대로
    expect(commandOf("shelf", 0, "show").command).toBe("shelf-show");
    expect(commandOf("learn", 0, "missed").command).toBe("learn-missed");
    expect(commandOf("shelf", 0, "remember").command).toBe("other");
    expect(commandOf("check", 0, "x").command).toBe("check");
  });
  it("세우기: 건너뜀 · 실패 · 옛 글 · 세움 · 같음, 까닭은 아는 것만", () => {
    expect(preparedOf({ problems: [], changes: [1], skipped: "다른 프로젝트" })).toMatchObject({ outcome: "skipped", changed: 1 });
    expect(preparedOf({ problems: ["막힘"], changes: [] }, "auth")).toEqual({ kind: "setup.prepared", source: "cli", outcome: "failed", changed: 0, reason: "auth", served: 0, checked: 0 });
    expect(preparedOf({ problems: [], changes: [1, 2], partial: ["원천 x"] }, "network")).toMatchObject({ outcome: "stale", reason: "network" });
    expect(preparedOf({ problems: [], changes: [1] })).toMatchObject({ outcome: "made" });
    expect(preparedOf({ problems: [], changes: [] }, "이상한")).toEqual({ kind: "setup.prepared", source: "cli", outcome: "same", changed: 0, served: 0, checked: 0 });
  });
  it("세우기: 사본으로 답한 수와 가장 오래된 나이(초), 훅으로 불렸으면 session-start", () => {
    const now = 1_000_000;
    expect(preparedOf({ problems: [], changes: [] }, undefined, { reads: [now - 30_000, now - 125_400], checked: 1, now, hook: true })).toMatchObject({ served: 2, checked: 1, age: 125, hook: "session-start" });
    expect(preparedOf({ problems: [], changes: [] }, undefined, { reads: [], now })).not.toHaveProperty("age");
    expect(checkEvent({ ...preparedOf({ problems: [], changes: [] }, undefined, { reads: [now - 1000], now, hook: true }) }, SHAPE)).toEqual([]);
    // 걸음 4 그리기 길: 고른 길·돌아간 까닭·돌아가 읽은 수가 칸으로 나가고, 모양 검사를 지난다
    const drew = preparedOf({ problems: [], changes: [] }, undefined, { reads: [], now }, { via: "neuron", fallback: "timeout", fellBack: 3 });
    expect(drew).toMatchObject({ via: "neuron", fallback: "timeout", fellBack: 3 });
    expect(checkEvent(drew, SHAPE)).toEqual([]);
    expect(preparedOf({ problems: [], changes: [] }, undefined, { reads: [], now }, { via: "now", fellBack: 0 })).not.toHaveProperty("fallback");
    expect(checkEvent({ ...drew, fallback: "guess" } as never, SHAPE)).not.toEqual([]);
    const cut = preparedOf({ problems: [], changes: [] }, undefined, { reads: [], now }, { via: "neuron", fallback: "unreachable", status: 502, fellBack: 11 });
    expect(cut).toMatchObject({ fallback: "unreachable", httpStatus: 502 });
    expect(checkEvent(cut, SHAPE)).toEqual([]);
  });
  it("새 그리기 나란히: 다름 0이면 success, 다름이 있으면 failure, 못 읽었으면 견주지 않고 skipped(못 읽은 수)", () => {
    const diff = { ok: true as const, files: 12, same: 11, differ: [{}], onlyNow: [], onlyNeuron: ["x"], judges: 8, judgeDiffer: [{}, {}] };
    const d = renderComparedOf({ ok: true }, diff);
    expect(d).toEqual({ kind: "render.compared", source: "cli", outcome: "failure", files: 12, same: 11, differ: 1, onlyNow: 0, onlyNeuron: 1, judged: 8, judgeDiffer: 2 });
    expect(eventProblems(d)).toEqual([]);
    expect(renderComparedOf({ ok: true }, { ...diff, same: 12, differ: [], onlyNeuron: [], judgeDiffer: [] }).outcome).toBe("success");
    expect(renderComparedOf({ ok: false, unread: [1, 2] }, null)).toEqual({ kind: "render.compared", source: "cli", outcome: "skipped", missed: 2 });
    expect(renderComparedOf({ ok: true }, { ok: false, unreadNow: [1], unreadNeuron: [2, 3] })).toMatchObject({ outcome: "skipped", missed: 3 });
  });
  it("맥락: 늘 싣는 의도 · 색인 · 경로 규칙 · 글자 수", () => {
    const d = composedOf({ always: [{ how: "full" }, { how: "guarded" }, { how: "index" }, { how: "skipped" }], onCall: [1, 2], byPath: [1] }, 900);
    expect(d).toEqual({ kind: "context.composed", source: "cli", always: 2, indexed: 3, pathRules: 1, chars: 900 });
    expect(eventProblems(d)).toEqual([]);
  });
  it("원천 읽기: 읽은 문서·행·글 크기, 못 읽은 까닭마다(모르면 auth). 읽은 것이 없으면 이벤트도 없다", () => {
    const t = sourceReads("http");
    expect(sourceReadOf(t)).toEqual([]);
    tallyRead(t, { ok: true, body: "abc", rows: [{ body: "de" }, { body: "" }] });
    tallyRead(t, { ok: false, cause: "network" });
    tallyRead(t, { ok: false });
    const [d] = sourceReadOf(t);
    expect(d).toEqual({ kind: "source.read", source: "cli", docs: 1, rows: 2, bytes: 5, unread: { network: 1, auth: 1 }, adapter: "http" });
    expect(eventProblems(d!)).toEqual([]);
  });
});

describe("CI 일의 끝", () => {
  it("일·끝을 확인하고 깨운 수·합침을 싣는다", () => {
    expect(ciRanOf("update", "success", { merged: true })).toEqual({ kind: "ci.ran", source: "ci", job: "update", outcome: "success", merged: true });
    expect(ciRanOf("wake", "cancelled", { woke: 8, merged: false })).toEqual({ kind: "ci.ran", source: "ci", job: "wake", outcome: "cancelled", woke: 8 });
    expect(ciRanOf("deploy", "success")).toEqual(expect.stringContaining("일 이름은"));
    expect(ciRanOf("check", undefined)).toEqual(expect.stringContaining("--outcome"));
    expect(eventProblems(ciRanOf("check", "failure") as never)).toEqual([]);
  });
});
