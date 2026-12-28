/** 재기: 계약 검사, 막은 것 모으기, 보내기(실패해도 일을 막지 않는다), 선언 모듈 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CORRECTION_FILE, metricsModule } from "../setup/modules/metrics";
import { blockedOf, eventProblems, type RuleEvent } from "./domain/event";
import type { MetricSink, Stamp } from "./ports";
import { record, recordLine } from "./use-cases";
import { askedDrafts, renderReview, reviewOf, WORK_DIR, workFileOf, workLinesOf } from "./domain/work";
import { metricsFor } from "../app";
import { ORG } from "../contracts/org";

const stamp = (): Stamp => { let n = 0; return { next: () => ({ id: `id-${++n}`, at: "2026-11-01T00:00:00.000Z" }), repo: "o/r", session: "s1" }; };
const memory = () => { const got: RuleEvent[] = []; const sink: MetricSink = { send: async (es) => { got.push(...es); return { ok: true }; } }; return { got, sink }; };

describe("계약", () => {
  it("샌 것에는 까닭이 있어야 하고, 막은 것에는 없다", () => {
    expect(eventProblems({ kind: "rule.leaked", rule: "rule:neuron.merge-own", source: "agent" })).toHaveLength(1);
    expect(eventProblems({ kind: "rule.leaked", rule: "rule:neuron.merge-own", source: "agent", cause: "ignored" })).toEqual([]);
    expect(eventProblems({ kind: "rule.blocked", rule: "unknown", source: "dna-check", cause: "missing" })).toHaveLength(1);
  });
  it("규칙 id와 판의 모양을 본다", () => {
    expect(eventProblems({ kind: "rule.blocked", rule: "그거 아니야", source: "dna-check" })).toHaveLength(1);
    expect(eventProblems({ kind: "rule.blocked", rule: "principle:meta.one-source", rev: 0, source: "dna-check" })).toHaveLength(1);
  });
  it("검사의 오류 줄을 규칙마다 한 번씩 막은 것으로 센다(알림 줄은 빼고, id가 없거나 모양이 아닌 것은 unknown)", () => {
    const d = blockedOf([{ level: "error", rule: "principle:meta.one-channel" }, { level: "error", rule: "principle:meta.one-channel" }, { level: "note", rule: "principle:meta.versioned" }, { level: "error" }, { level: "error", rule: "check:Bad Name" }], "dna-check", (r) => (r === "principle:meta.one-channel" ? 1 : undefined));
    expect(d).toEqual([{ kind: "rule.blocked", rule: "principle:meta.one-channel", rev: 1, source: "dna-check" }, { kind: "rule.blocked", rule: "unknown", rev: undefined, source: "dna-check" }]);
  });
});

describe("보내기", () => {
  it("도장(id·시각·저장소·세션)을 찍어 보낸다", async () => {
    const m = memory();
    const r = await record(m.sink, stamp(), [{ kind: "rule.leaked", rule: "rule:neuron.merge-own", rev: 1, source: "agent", cause: "misread" }]);
    expect(r).toEqual({ sent: 1, problems: [] });
    expect(m.got[0]).toMatchObject({ schema: 3, id: "id-1", repo: "o/r", session: "s1", cause: "misread" });
    expect(recordLine(r)).toContain("1개");
  });
  it("dna 프로젝트 이름을 도장으로 찍고, 모양이 아니면(한글 이름 등) 빼고 보낸다", async () => {
    const m = memory();
    await record(m.sink, { ...stamp(), project: "acme-dna" }, [{ kind: "correction.asked", source: "agent" }]);
    await record(m.sink, { ...stamp(), project: "육아 앱" }, [{ kind: "correction.asked", source: "agent" }]);
    expect(m.got.map((e) => e.project)).toEqual(["acme-dna", undefined]);
  });
  it("틀린 초안은 보내지 않는다", async () => {
    const m = memory();
    const r = await record(m.sink, stamp(), [{ kind: "rule.leaked", rule: "rule:neuron.merge-own", source: "agent" }]);
    expect(r.problems).toHaveLength(1);
    expect(m.got).toEqual([]);
  });
  it("보내기가 실패해도 던지지 않고 까닭을 돌려준다", async () => {
    const r = await record({ send: async () => { throw new Error("네트워크"); } }, stamp(), [{ kind: "rule.blocked", rule: "unknown", source: "dna-check" }]);
    expect(r.error).toBe("네트워크");
    expect(recordLine(r)).toContain("보내지 못했어요");
  });
});

describe("선언 모듈", () => {
  const c = { project: { name: "x" }, metrics: {} };
  it("켜면 비밀 없이 재기 싱크로 보낸다: 클라우드에서 싱크 주소(조직 값 metrics.host)만 열어 둔다", () => {
    expect(metricsModule.requires!(c)).toEqual([{ feature: "측정", kind: "host", host: new URL(ORG.metrics!.host).host, places: ["cloud"] }]);
    expect(metricsModule.wants!(c)).toEqual({ secrets: [] });
    expect(metricsModule.problems!(c, [])).toEqual([]);
    expect(metricsModule.contribute(c, { secrets: {} } as never).needs).toEqual([]);
    expect(metricsFor(c, "/nowhere", {})).not.toBeNull();
    expect(metricsFor({ project: { name: "x" } }, "/nowhere", {})).toBeNull();
  });
  it("옛 칸 metrics.posthog는 막지 않고 켬으로 읽되(옛 판과 같이 도는 동안), 지우라고 에이전트 할 일로 알린다", () => {
    const legacy = { project: { name: "x" }, metrics: { posthog: { key: "phc_abc123", host: "http://x" } } };
    expect(metricsModule.problems!(legacy, [])).toEqual([]);
    expect(metricsModule.contribute(legacy, { secrets: {} } as never).needs).toEqual([expect.objectContaining({ by: "metrics", who: "agent" })]);
    expect(metricsFor(legacy, "/nowhere", {})).not.toBeNull();
  });
});

describe("교정 묻기 훅(없앰)", () => {
  it("훅을 달지 않고, 예전 판이 깐 훅 파일은 지운다", () => {
    const c = { project: { name: "x" }, metrics: {} };
    const contributed = metricsModule.contribute(c, { secrets: {} } as never);
    expect(contributed.setup).toBeUndefined();
    expect(contributed.edits).toEqual([expect.objectContaining({ path: CORRECTION_FILE, remove: true })]);
  });
});
