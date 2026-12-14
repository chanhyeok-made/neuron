/** 훅 항목 처음 켜기 승인: 허락하는 사람의 허락 글이고 부탁 글에 항목 id가 있어야 쓰고, 하나라도 틀리면 아무것도 쓰지 않는다 @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 */
import { describe, expect, it } from "vitest";
import { checkHookApproval } from "../domain/hook-items";
import type { ItemOut } from "../domain/neuron-rows";
import { approveHooks } from "./hook-approve";

const SHA = "a".repeat(64), PERSON = "0123456789abcdef", AGENT = "fedcba9876543210", CONV = "a".repeat(20);
const hook = (id: string): ItemOut => ({ id, kind: "hook", line: id, body: { moment: "stop", call: { command: "t.sh", args: ["stop"] }, pin: { "t.sh": SHA }, onFail: "open", mayBlock: true } });
const phone = (from = PERSON, ask = "[허락 부탁]\nhook:tool.stop 과 hook:tool.docs 를 처음 켜요") => ({
  read: async () => ({ ok: true as const, labels: { [PERSON]: "사람" }, messages: [{ seq: 1, from: AGENT, kind: "ask", body: ask, at: "t0" }, { seq: 2, from, kind: "approval", body: "허락해요(허락 부탁 1)", at: "t1" }] }),
});
const store = (items: ItemOut[]) => { const put: ItemOut[] = []; return { put, s: { items: async (kinds: readonly string[]) => items.filter((i) => kinds.includes(i.kind)), putItem: async (it: ItemOut) => { put.push(it); } } }; };

describe("훅 항목 처음 켜기 승인", () => {
  it("부탁 글에 든 항목마다 지금 pin으로 사람 승인을 쓴다(경계 확인을 통과하는 모양)", async () => {
    const { put, s } = store([hook("hook:tool.stop"), hook("hook:tool.docs")]);
    const r = await approveHooks(s, phone(), ["hook:tool.stop", "hook:tool.docs"], `${CONV}#2`, [PERSON]);
    expect(r.ok).toBe(true);
    expect(put.map((i) => [i.kind, (i.body as { item: string }).item])).toEqual([["hook-approval", "hook:tool.stop"], ["hook-approval", "hook:tool.docs"]]);
    expect(checkHookApproval(put[0]!.body)).toEqual({ ok: true, approval: { item: "hook:tool.stop", pin: { "t.sh": SHA }, by: { number: PERSON, as: "person" } } });
  });
  it("허락하는 사람이 아니거나 부탁 글에 없는 항목이면 하나도 쓰지 않는다", async () => {
    const a = store([hook("hook:tool.stop")]);
    expect((await approveHooks(a.s, phone(AGENT), ["hook:tool.stop"], `${CONV}#2`, [PERSON])).ok).toBe(false);
    const b = store([hook("hook:tool.stop"), hook("hook:tool.stopper")]);
    const r = await approveHooks(b.s, phone(), ["hook:tool.stop", "hook:tool.stopper"], `${CONV}#2`, [PERSON]);
    expect(r).toEqual({ ok: false, problems: ["허락 부탁(차례 1)에 hook:tool.stopper가 없어요: 이 의도를 바꾸는 허락이 아니에요"] });
    expect([...a.put, ...b.put]).toEqual([]);
  });
});
