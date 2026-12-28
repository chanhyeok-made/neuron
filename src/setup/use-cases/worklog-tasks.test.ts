/**
 * 작업 기록 행에 적기: 할 일 줄·뺀 까닭(쓰임새, 메모리 원천으로)
 * @intent rule:neuron.worklog-bundle@1 principle:meta.worklog@3
 */
import { describe, expect, it } from "vitest";
import { memorySource } from "../adapters/memory-source";
import { PART_SCHEMAS } from "../domain/source-schema";
import { projectFromParts } from "../domain/project-pack";
import { setWorklogWaived } from "./worklog-tasks";
import type { Approvals } from "../ports";

/** 허락 대화 하나: 차례 20은 허락 부탁 카드, 21은 사람이 누른 허락 */
const phone: Approvals = {
  read: async (conv) => conv === "e3644830e1f9efd4d5f3"
    ? { ok: true, labels: { "01d7": "가람" }, messages: [{ seq: 20, from: "28be", kind: "ask", body: "[허락 부탁]\n무엇을: 시험 자리에서 작업 기록 빼기", at: "2026-11-17T01:00:00Z" }, { seq: 21, from: "01d7", kind: "approval", body: "허락해요(허락 부탁 20)", at: "2026-11-17T01:05:00Z" }] }
    : { ok: false, error: `대화 ${conv}를 읽지 못했어요: 전화망 read이 실패했어요(HTTP 404 no_conversation)` },
};

describe("작업 기록 부분 빼기·되살리기", () => {
  it("까닭과 허락 글(누가·언제·부탁 원문까지 베낀 것)을 작업 기록 행에 적어 그 프로젝트가 작업 기록을 걸지 않고, --off로 지우면 다시 건다", async () => {
    const s = memorySource();
    await s.provision(PART_SCHEMAS.worklog, "demo", "worklog");
    const r = await setWorklogWaived(s, { why: "가둔 자리라 도구를 꽂지 않아요", approval: "e3644830e1f9efd4d5f3#21" }, phone);
    expect(r.ok && r.say).toContain("뺐어요");
    const got = await s.parts();
    if (!got.ok) throw new Error(got.error);
    expect(got.parts[0]!.waived).toBe('가둔 자리라 도구를 꽂지 않아요 (허락: e3644830e1f9efd4d5f3#21, 부탁 "무엇을: 시험 자리에서 작업 기록 빼기", 가람 2026-11-17T01:05:00Z)');
    expect(projectFromParts(got.parts).worklog).toBeUndefined();
    expect((await setWorklogWaived(s, null, phone)).ok).toBe(true);
    const back = await s.parts();
    expect(back.ok && projectFromParts(back.parts).worklog?.docs.id).toBe(got.parts[0]!.ref);
  });

  it("까닭이 비었거나 허락 글이 <대화>#<차례>가 아니면 적지 않는다", async () => {
    const s = memorySource();
    await s.provision(PART_SCHEMAS.worklog, "demo", "worklog");
    expect((await setWorklogWaived(s, { why: " ", approval: "e3644830e1f9efd4d5f3#21" }, phone)).ok).toBe(false);
    expect((await setWorklogWaived(s, { why: "x", approval: "조정이 허락함" }, phone)).ok).toBe(false);
    const got = await s.parts();
    expect(got.ok && got.parts[0]!.waived).toBeUndefined();
  });

  it("허락 글을 읽지 못하면(이 번호가 끼지 않은 대화·지운 차례·전화기 없음) 주소만 적지 않고 아무것도 바꾸지 않는다", async () => {
    const s = memorySource();
    await s.provision(PART_SCHEMAS.worklog, "demo", "worklog");
    expect(await setWorklogWaived(s, { why: "x", approval: "751d164e83e37c0be961#22" }, phone)).toMatchObject({ ok: false, error: expect.stringContaining("no_conversation") });
    expect(await setWorklogWaived(s, { why: "x", approval: "e3644830e1f9efd4d5f3#30" }, phone)).toMatchObject({ ok: false, error: expect.stringContaining("차례 30가 없어요") });
    expect(await setWorklogWaived(s, { why: "x", approval: "e3644830e1f9efd4d5f3#21" }, { missing: "전화기 열쇠" })).toMatchObject({ ok: false, error: expect.stringContaining("전화기 열쇠") });
    const got = await s.parts();
    expect(got.ok && got.parts[0]!.waived).toBeUndefined();
  });

  it("작업 기록 행이 없으면 지어내지 않고 분명히 실패한다", async () => {
    const r = await setWorklogWaived(memorySource(), { why: "x", approval: "e3644830e1f9efd4d5f3#21" }, phone);
    expect(r.ok ? "" : r.error).toContain("없어요");
  });
});
