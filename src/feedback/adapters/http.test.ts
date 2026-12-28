/** 제보 어댑터: 넣기 길(POST /api/v1/docs/{함}/children)로 행 하나를 넣는다. 넣기는 남의 함(neuron 제보함)에도 문서 하나 단위로 줄 수 있는 권한이다 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { httpFeedbackInbox } from "./http";

afterEach(() => vi.unstubAllGlobals());

describe("제보 어댑터", () => {
  it("함의 넣기 길에 행(제목·본문·칸 값)을 Bearer 키로 보낸다", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
      seen.push([init.method, url, init.headers.authorization, JSON.parse(init.body)]);
      return new Response(JSON.stringify({ id: "row" }));
    });
    const row = { title: "t", body: "b", values: { 상태: "새로" } };
    expect(await httpFeedbackInbox("https://ikie.test", "k").add("box", row)).toEqual({ ok: true, id: "row" });
    expect(seen).toEqual([["POST", "https://ikie.test/api/v1/docs/box/children", "Bearer k", row]]);
  });
  it("본문 덧붙이기는 행 문서의 append 길에 글을 Bearer 키로 보낸다", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
      seen.push([init.method, url, init.headers.authorization, JSON.parse(init.body)]);
      return new Response("{}");
    });
    expect(await httpFeedbackInbox("https://ikie.test", "k").appendBody!("row", "2026-11-16 고침: https://x/1")).toEqual({ ok: true });
    expect(seen).toEqual([["POST", "https://ikie.test/api/v1/docs/row/append", "Bearer k", { text: "2026-11-16 고침: https://x/1" }]]);
  });
  it("막히면 상태와 답을 돌려준다(403이면 쓰임새가 무엇을 고칠지 붙인다)", async () => {
    vi.stubGlobal("fetch", async () => new Response('{"error":"key_scope"}', { status: 403 }));
    expect(await httpFeedbackInbox("https://ikie.test", "k").add("box", { title: "t", body: "", values: {} })).toEqual({ ok: false, error: 'HTTP 403 {"error":"key_scope"}' });
  });
});
