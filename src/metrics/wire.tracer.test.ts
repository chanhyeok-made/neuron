/** tracer로 보내기: 몸 모양, 수 묶음 펴기, 1000건씩 나누기, 실패면 쌓기
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1
 */
import { describe, expect, it } from "vitest";
import { TRACER_WIRE, tracerBatchesOf, tracerBatchOf } from "./adapters/tracer";
import { wireSink } from "./adapters/wire-sink";
import type { RuleEvent } from "./domain/event";
import { COUNT_FIELDS } from "./domain/wire";

const ev = (kind: string, extra: Record<string, unknown> = {}): RuleEvent => ({ schema: 3, id: `0b7c1a52-6c1e-4f43-9a3e-${kind.length.toString().padStart(12, "0")}`, at: "2026-11-14T06:00:00.000Z", repo: "example-org/example-dna", kind, source: "cli", ...extra }) as unknown as RuleEvent;

const fakeFetch = (status = 200, failFrom = Infinity) => {
  const calls: { url: string; auth: string | null; body: { batch: Record<string, unknown>[] } }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: new Headers(init.headers).get("authorization"), body: JSON.parse(String(init.body)) });
    return new Response("{}", { status: calls.length > failFrom ? 503 : status });
  }) as unknown as typeof fetch;
  return { calls, f };
};

describe("tracer로 보내기", () => {
  it("tracer 몸: event·distinct_id(세션)·properties·timestamp·uuid. 때와 id는 properties에 두지 않는다", () => {
    const b = tracerBatchOf([ev("said.settled", { session: "s1", said: "feb30c2f60eed0ab2efa#59", settle: "intent", found: "self", cue: true, ms: 5 })]);
    expect(b.batch[0]).toEqual({ event: "said.settled", distinct_id: "s1", timestamp: "2026-11-14T06:00:00.000Z", uuid: ev("said.settled").id, properties: { schema: 3, repo: "example-org/example-dna", source: "cli", session: "s1", said: "feb30c2f60eed0ab2efa#59", settle: "intent", found: "self", cue: true, ms: 5 } });
    expect(tracerBatchOf([ev("said.nudged")]).batch[0]!.distinct_id).toBe("example-org/example-dna");
  });
  it("정해진 키의 수 묶음은 `칸_키`로 펴서 맨 위에 둔다(tracer는 맨 위 키만 읽는다). 이름이 자유로운 묶음(grew)은 그대로 둔다", () => {
    expect(COUNT_FIELDS).toEqual(expect.arrayContaining(["tokens", "unread", "context"]));
    expect(COUNT_FIELDS).not.toContain("grew");
    const p = tracerBatchOf([ev("agent.turn", { tokens: { input: 3, output: 4 }, unread: { auth: 1 }, grew: { "CLAUDE.md": 10 }, ms: 7 })], COUNT_FIELDS).batch[0]!.properties as Record<string, unknown>;
    expect(p).toMatchObject({ tokens_input: 3, tokens_output: 4, unread_auth: 1, grew: { "CLAUDE.md": 10 }, ms: 7 });
    expect(p).not.toHaveProperty("tokens");
    expect(p).not.toHaveProperty("unread");
  });
  it("한 번에 받는 수(1000)씩 나눈다: 2,500건은 1000·1000·500", () => {
    const many = Array.from({ length: 2500 }, () => ev("command.ran"));
    expect(tracerBatchesOf(many, TRACER_WIRE.batchMax).map((b: { batch: unknown[] }) => b.batch.length)).toEqual([1000, 1000, 500]);
    expect(tracerBatchesOf([], TRACER_WIRE.batchMax)).toEqual([]);
  });
  it("wireSink(TRACER_WIRE): /v1/ingest.events에 Bearer 키로, 1000건씩 나눠 보내고 수 묶음을 편다", async () => {
    const { calls, f } = fakeFetch();
    const many = Array.from({ length: 2500 }, () => ev("agent.turn", { tokens: { input: 3 } }));
    expect(await wireSink(TRACER_WIRE, "https://tracer.example/", "tk", f).send(many)).toEqual({ ok: true });
    expect(calls.map((c) => c.body.batch.length)).toEqual([1000, 1000, 500]);
    expect(calls[0]).toMatchObject({ url: "https://tracer.example/v1/ingest.events", auth: "Bearer tk" });
    expect(calls[0]!.body.batch[0]!.properties).toMatchObject({ tokens_input: 3 });
  });
  it("wireSink(TRACER_WIRE): 한 묶음이라도 못 보내면 실패로 돌려 모두 쌓게 한다", async () => {
    const { calls, f } = fakeFetch(200, 1);
    const many = Array.from({ length: 2500 }, () => ev("command.ran"));
    expect(await wireSink(TRACER_WIRE, "https://tracer.example", "tk", f).send(many)).toEqual({ ok: false, error: "재기 싱크 503" });
    expect(calls).toHaveLength(2);
  });
});
