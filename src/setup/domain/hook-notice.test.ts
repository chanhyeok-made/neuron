/** 처음 켜기 승인 바람 알리기(걸음 6d): 부탁할 항목 고르기와, 부탁·기록 쓰기 @intent principle:code.policy-as-data@1 principle:code.contain-failure@1 */
import { describe, expect, it } from "vitest";
import { checkHookItem, drawHookItems } from "./hook-items";
import { approvalsWanted, askRecordId, NOTICE_ITEMS } from "./hook-notice";
import { noticeHookApprovals } from "../use-cases/hook-notice";
import type { NeuronConfig } from "./config";

const SHA = "a".repeat(64);
const cmd = (id: string) => ({ id, kind: "hook", body: { moment: "stop", call: { command: "x.sh" }, pin: { "x.sh": SHA }, onFail: "open", mayBlock: true } });
const notice = { id: NOTICE_ITEMS[0]!.id, kind: "hook", body: (({ id: _, ...b }) => b)(NOTICE_ITEMS[0]!) };
const approval = (item: string, as: "person" | "owner") => ({ id: `hook-approval:${item}.${as}`, kind: "hook-approval", body: { item, pin: { "x.sh": SHA }, by: { number: "0123456789abcdef", as } } });
const asked = (item: string) => ({ id: askRecordId(item), kind: "hook-approval-ask", body: { item, conv: "c".repeat(20), at: "2026-12-13T00:00:00Z" } });

describe("부탁할 항목", () => {
  it("실행 훅 가운데 사람 승인도 부탁 기록도 없는 것만, 알림 항목이 있을 때만", () => {
    const items = [notice, cmd("hook:a"), cmd("hook:b"), cmd("hook:c"), cmd("hook:d"), approval("hook:b", "person"), approval("hook:c", "owner"), asked("hook:d")];
    // 주인 에이전트 승인만으로는 처음 켜기가 아니라 c도 부탁한다
    expect(approvalsWanted(items)).toEqual(["hook:a", "hook:c"]);
    expect(approvalsWanted(items.filter((x) => x !== notice))).toEqual([]);
  });

  it("사건 훅은 builtin만, when 없이 받고, 하네스 훅 표에는 싣지 않는다", () => {
    expect(checkHookItem("n", { ...notice.body, call: { command: "x.sh" }, pin: { "x.sh": SHA } })).toMatchObject({ ok: false, errors: ["사건 훅은 꾸러미 안 동작(builtin)만 불러요"] });
    expect(checkHookItem("n", { ...notice.body, when: "intent" })).toMatchObject({ ok: false });
    const r = checkHookItem(notice.id, notice.body);
    expect(r.ok).toBe(true);
    expect(drawHookItems([...NOTICE_ITEMS], {} as NeuronConfig, { pathRules: 0, workTool: false, phone: true }, []).drawn).toEqual([]);
  });
});

describe("부탁하고 기록하기", () => {
  it("한 번 부탁해 항목마다 기록을 쓰고, 부탁이 실패하면 아무것도 쓰지 않는다", async () => {
    const put: { id: string; body: unknown }[] = [];
    const store = { putItem: async (it: { id: string; body?: unknown }) => { put.push({ id: it.id, body: it.body }); } };
    const asks: unknown[] = [];
    const ok = await noticeHookApprovals([notice, cmd("hook:a"), cmd("hook:b")], { ask: async (a) => { asks.push(a); return { ok: true, conv: "c".repeat(20) }; } }, store, "dna", () => "2026-12-13T00:00:00Z");
    expect(ok).toEqual({ asked: ["hook:a", "hook:b"], conv: "c".repeat(20) });
    expect(asks).toHaveLength(1);
    expect((asks[0] as { what: string }).what).toBe("훅 항목 처음 켜기: hook:a, hook:b");
    expect(put).toEqual([
      { id: "hook-approval-ask:hook:a", body: { item: "hook:a", conv: "c".repeat(20), at: "2026-12-13T00:00:00Z" } },
      { id: "hook-approval-ask:hook:b", body: { item: "hook:b", conv: "c".repeat(20), at: "2026-12-13T00:00:00Z" } },
    ]);
    put.length = 0;
    expect(await noticeHookApprovals([notice, cmd("hook:a")], { ask: async () => ({ ok: false, error: "망 닿지 않음" }) }, store, "dna")).toEqual({ asked: [], error: "망 닿지 않음" });
    expect(put).toEqual([]);
  });
});
