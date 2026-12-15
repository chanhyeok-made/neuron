import { afterEach, expect, it, vi } from "vitest";
import { phoneSaid } from "./phone-approvals";

// @intent principle:code.checked-at-boundary@1 principle:code.tests-earn-place@1
const access = { url: "https://phone.invalid", number: "agent", key: "test", phone: "test" };
const cite = { conv: "feb30c2f60eed0ab2efa", seq: 55, from: "owner", fromLabel: "가람", at: "2026-11-14T05:08:00.000Z", body: "원문", kind: "say", key: "device" };
afterEach(() => vi.unstubAllGlobals());

it("서버 인용의 원문 식별 칸을 읽기 포트에 보존한다", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ messages: [{ seq: 4, from: "agent", body: "전달", kind: "task", at: "2026-11-14T05:09:00.000Z", cites: [cite] }] })));
  const r = await phoneSaid(access).read("0123456789abcdef0123");
  expect(r).toMatchObject({ ok: true, messages: [{ seq: 4, cites: [{ conv: "feb30c2f60eed0ab2efa", seq: 55, from: "owner", fromLabel: "가람", at: "2026-11-14T05:08:00.000Z", body: "원문", kind: "say" }] }] });
});

it("불완전한 서버 인용은 메우거나 버리지 않고 그 글에만 실패를 가두고, 다른 차례는 그대로 읽는다", async () => {
  for (const cites of ["invalid", [null], [{ ...cite, seq: "55" }], [{ ...cite, at: "unknown" }], [{ ...cite, body: "" }]]) {
    const ok = { seq: 3, from: "owner", body: "허락해요", kind: "approval", at: "2026-11-14T05:07:00.000Z" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ messages: [ok, { seq: 4, from: "agent", body: "", kind: "say", at: "2026-11-14T05:09:00.000Z", cites }] })));
    const r = await phoneSaid(access).read("0123456789abcdef0123");
    if (!r.ok) throw new Error(r.error);
    expect(r.messages[0]).toEqual(ok);
    expect(r.messages[1]).toMatchObject({ seq: 4, citesError: expect.stringContaining("차례 4") });
    expect(r.messages[1]!.cites).toBeUndefined();
  }
});

// @intent principle:code.tests-earn-place@1
it("사람이 든 대화의 판정 글은 알리기만 하는 글(need=none)로 보내고, 에이전트끼리 대화에는 need를 달지 않는다", async () => {
  const f = vi.fn().mockImplementation(async () => Response.json({ seq: 3 }));
  vi.stubGlobal("fetch", f);
  expect(await phoneSaid(access).mark("407222d0a76323baad35", "판정", ["said:407222d0a76323baad35#2"], "said-x", true)).toEqual({ ok: true, seq: 3 });
  await phoneSaid(access).mark("0123456789abcdef0123", "판정", ["said:feb30c2f60eed0ab2efa#55"], "said-y", false);
  const sent = f.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string) as Record<string, unknown>);
  expect(sent[0]).toMatchObject({ conv: "407222d0a76323baad35", kind: "say", need: "none" });
  expect(sent[1]).not.toHaveProperty("need");
});
