/** 재기 읽기의 구현 예(tracer 읽기): 읽기 키로 묻는 모양, 거절·모양이 다른 답, 원본 줄 이어 읽기 */
import { describe, expect, it } from "vitest";
import { EVENTS_PAGE, tracerQuery } from "./adapters/tracer-query";
import { ask } from "./use-cases";

describe("묻기", () => {
  it("tracer에는 읽기 키로, 기간 전체 한 칸(interval all)을 나눠 묻고 규칙은 거르기로 보낸다", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const b = JSON.parse(String(init.body));
      return Response.json({ interval: "all", series: [{ label: "1", points: [{ bucket: b.from, value: b.event === "rule.blocked" ? 2 : 1 }] }, { label: "3", points: [{ bucket: b.from, value: 5 }] }] });
    }) as unknown as typeof fetch;
    const r = await ask(tracerQuery("https://t.example/", "trc_read_k", fake, () => new Date("2026-11-15T00:00:00Z")), "by-rev", { days: 30, rule: "rule:neuron.merge-own" });
    expect(r).toMatchObject({ ok: true, answer: { columns: ["rev", "blocked", "leaked"], rows: [[1, 2, 1], [3, 5, 5]] } });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe("https://t.example/v1/query.trends");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer trc_read_k");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ event: "rule.blocked", from: "2026-10-16T00:00:00.000Z", to: "2026-11-15T00:00:00.000Z", interval: "all", measure: "total", breakdown: "rev", filters: [{ key: "rule", operator: "eq", value: "rule:neuron.merge-own" }] });
  });
  it("질문 하나는 질의를 한 번에 둘까지만 함께 보낸다", async () => {
    let busy = 0, most = 0, sent = 0;
    const fake = (async () => {
      sent++; busy++; most = Math.max(most, busy);
      await new Promise((done) => setTimeout(done, 1));
      busy--;
      return Response.json({ series: [{ label: "stop", points: [{ value: 1 }] }] });
    }) as unknown as typeof fetch;
    expect((await ask(tracerQuery("https://t.example", "k", fake), "hooks", { days: 7 })).ok).toBe(true);
    expect([sent, most]).toEqual([6, 2]);
  });
  it("tracer가 거절하거나 답 모양이 다르면 실패로 알린다(조용히 빈 표를 내지 않는다)", async () => {
    const refused = (async () => Response.json({ error: "forbidden", message: "read scope" }, { status: 403 })) as unknown as typeof fetch;
    expect(await ask(tracerQuery("https://t.example", "k", refused), "by-rule", { days: 7 })).toEqual({ ok: false, error: "tracer query.trends 403: read scope" });
    const twoBuckets = (async () => Response.json({ series: [{ label: "a", points: [{ value: 1 }, { value: 2 }] }] })) as unknown as typeof fetch;
    expect((await ask(tracerQuery("https://t.example", "k", twoBuckets), "by-rule", { days: 7 })).ok).toBe(false);
    const text = (async () => Response.json({ series: [{ label: "a", points: [{ value: "1" }] }] })) as unknown as typeof fetch;
    expect((await ask(tracerQuery("https://t.example", "k", text), "by-rule", { days: 7 })).ok).toBe(false);
  });
  it("두 속성 묶기는 열마다 breakdowns 질의 하나로 묻고 짝을 labels로 가른다", async () => {
    const bodies: Record<string, unknown>[] = [];
    const fake = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json({ interval: "all", series: [{ label: "x", labels: ["o/a", "check"], points: [{ value: 3 }] }, { label: "x", labels: ["o/b", ""], points: [{ value: 2 }] }] });
    }) as unknown as typeof fetch;
    const r = await ask(tracerQuery("https://t.example", "k", fake, () => new Date("2026-11-15T00:00:00Z")), "ci", { days: 30 });
    expect(r).toMatchObject({ ok: true, answer: { rows: [["o/a", "check", 3, 3, 3, 3], ["o/b", null, 2, 2, 2, 2]] } });
    expect(bodies).toHaveLength(4);
    expect(bodies[0]).toEqual({ event: "ci.ran", from: "2026-10-16T00:00:00.000Z", to: "2026-11-15T00:00:00.000Z", interval: "all", measure: "total", breakdowns: ["repo", "job"] });
  });
  it("labels가 없거나 짝이 상한을 넘으면 실패로 알린다", async () => {
    const old = (async () => Response.json({ series: [{ label: "a", points: [{ value: 1 }] }] })) as unknown as typeof fetch;
    expect(await ask(tracerQuery("https://t.example", "k", old), "ci", { days: 7 })).toMatchObject({ ok: false, error: expect.stringContaining("labels") });
    const many = (async () => Response.json({ error: "result_too_large", series: 53894, points: 53894, limit: 10000 }, { status: 400 })) as unknown as typeof fetch;
    expect(await ask(tracerQuery("https://t.example", "k", many), "context", { days: 7 })).toEqual({ ok: false, error: "tracer query.trends 400: 나눈 값이 53894개라 상한 10000개를 넘어요. 기간(days)을 줄여요" });
  });
  it("원본 줄은 쪽마다 마지막 시각부터 이어 읽고 겹친 줄은 uuid로 거른다", async () => {
    const all = Array.from({ length: EVENTS_PAGE + 5 }, (_, i) => ({ uuid: `u${i}`, event: "session.started", timestamp: new Date(Date.UTC(2026, 10, 1) + Math.floor(i / 2) * 1000).toISOString(), properties: { index: ["rule:a.b@1"] } }));
    const froms: string[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      if (url.endsWith("query.trends")) return Response.json({ series: [{ label: "rule:a.b", points: [{ value: 4 }] }] });
      froms.push(b.from);
      expect(b).toMatchObject({ order: "asc", limit: EVENTS_PAGE });
      return Response.json({ events: all.filter((e) => e.timestamp >= b.from).slice(0, b.limit) });
    }) as unknown as typeof fetch;
    const r = await ask(tracerQuery("https://t.example", "k", fake, () => new Date("2026-11-15T00:00:00Z")), "opened", { days: 30 });
    expect(r).toMatchObject({ ok: true, answer: { columns: ["rule", "exposed", "opened"], rows: [["rule:a.b", EVENTS_PAGE + 5, 4]] } });
    expect(froms).toEqual(["2026-10-16T00:00:00.000Z", all[EVENTS_PAGE - 1]!.timestamp]);
  });
  it("색인이 실린 세션은 세션 id마다 한 번 센다(이어 열기·압축으로 시작 줄이 다시 와도)", async () => {
    const rows = [["s1", "u1"], ["s1", "u2"], ["s2", "u3"]].map(([session, uuid]) => ({ uuid, timestamp: "2026-11-10T00:00:00.000Z", properties: { session, index: ["rule:a.b@1"] } }));
    const fake = (async (url: string) => url.endsWith("query.trends") ? Response.json({ series: [] }) : Response.json({ events: rows })) as unknown as typeof fetch;
    const r = await ask(tracerQuery("https://t.example", "k", fake, () => new Date("2026-11-15T00:00:00Z")), "opened", { days: 30 });
    expect(r).toMatchObject({ ok: true, answer: { rows: [["rule:a.b", 2, 0]] } });
  });
});
