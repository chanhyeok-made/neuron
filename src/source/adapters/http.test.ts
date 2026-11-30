/** 원천 어댑터가 함께 쓰는 HTTP 도구(source/adapters/http): 못 읽은 까닭, 동시 상한, 다시 묻기, 막힌 답의 머리글 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { blockedSay, causeOf, getRetry, limiter } from "./http";

afterEach(() => vi.unstubAllGlobals());

describe("못 읽은 까닭(causeOf)", () => {
  it("401·403은 키, 408·429·5xx는 네트워크, 나머지는 모른다", () => {
    expect([401, 403].map(causeOf)).toEqual([{ cause: "auth" }, { cause: "auth" }]);
    expect([408, 429, 500, 503].map(causeOf)).toEqual(Array(4).fill({ cause: "network" }));
    expect([404, 400].map(causeOf)).toEqual([{}, {}]);
  });
});

describe("limiter", () => {
  it("동시에 n개까지만 돌리고, 던져도 다음 일을 잇는다", async () => {
    const limit = limiter(2);
    let now = 0, peak = 0;
    const job = (fail: boolean) => limit(async () => { now++; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 5)); now--; if (fail) throw new Error("x"); return 1; });
    const out = await Promise.allSettled([job(false), job(true), job(false), job(false), job(true)]);
    expect(out.map((o) => o.status)).toEqual(["fulfilled", "rejected", "fulfilled", "fulfilled", "rejected"]);
    expect(peak).toBe(2);
  });
});

describe("getRetry", () => {
  it("끊김·401·5xx는 두 번 더 묻고, 그래도 막히면 마지막 답을 그대로 돌려준다(404는 다시 묻지 않는다)", async () => {
    const answers = [new Error("끊김"), new Response("", { status: 401 }), new Response("ok")];
    let n = 0;
    vi.stubGlobal("fetch", async () => { const a = answers[n++]!; if (a instanceof Error) throw a; return a; });
    const r = await getRetry("https://x/a", {}, [0, 0]);
    expect(r instanceof Response && r.status).toBe(200);
    expect(n).toBe(3);
    n = 0;
    vi.stubGlobal("fetch", async () => { n++; return new Response("", { status: 401 }); });
    const no = await getRetry("https://x/a", {}, [0, 0]);
    expect(no instanceof Response && no.status).toBe(401);
    expect(n).toBe(3);
    n = 0;
    vi.stubGlobal("fetch", async () => { n++; return new Response("", { status: 404 }); });
    expect(((await getRetry("https://x/a", {}, [0, 0])) as Response).status).toBe(404);
    expect(n).toBe(1);
  });
});

describe("막힌 답의 머리글(blockedSay)", () => {
  it("한도·앞단을 가릴 머리글과 본문 앞부분만 싣는다", async () => {
    const r = new Response("Too Many\n Requests", { status: 429, headers: { "x-vercel-id": "icn1::abc", "x-vercel-mitigated": "deny", "retry-after": "10", "set-cookie": "s=1", server: "Vercel" } });
    const say = await blockedSay(r);
    expect(say).toContain("x-vercel-mitigated: deny");
    expect(say).toContain("retry-after: 10");
    expect(say).toContain("server: Vercel");
    expect(say).not.toContain("set-cookie");
    expect(say).toContain("본문 Too Many Requests");
  });
});
