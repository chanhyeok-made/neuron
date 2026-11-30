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
