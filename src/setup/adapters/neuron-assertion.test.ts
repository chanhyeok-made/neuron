/** 전화망 확인표 Bearer: 기한 전에는 받은 표를 다시 쓰고, 기한 30초 앞부터 새로 받고, 못 받으면 까닭을 달아 던진다 */
import { describe, expect, it } from "vitest";
import { assertionBearer } from "./neuron-assertion";

const ASK = { url: "https://phone.example/assert", key: "seat-key", aud: "neuron-test", scope: "write" as const };
const T0 = Date.parse("2026-12-09T01:00:00.000Z");

function fakePhone(answers: { status: number; body: unknown }[]) {
  const asked: { auth: string; body: unknown }[] = [];
  const fetcher = (async (_u: string, init: RequestInit) => {
    asked.push({ auth: (init.headers as Record<string, string>).authorization!, body: JSON.parse(init.body as string) });
    const a = answers.shift()!;
    return new Response(JSON.stringify(a.body), { status: a.status });
  }) as unknown as typeof fetch;
  return { fetcher, asked };
}

describe("assertionBearer", () => {
  it("받는 쪽·범위를 자리 열쇠로 묻고, 기한 30초 앞까지는 받은 표를 다시 쓰고 그 뒤 새로 받는다", async () => {
    const { fetcher, asked } = fakePhone([
      { status: 201, body: { token: "t1", exp: "2026-12-09T01:05:00.000Z" } },
      { status: 201, body: { token: "t2", exp: "2026-12-09T01:10:00.000Z" } },
    ]);
    let now = T0;
    const bearer = assertionBearer(ASK, fetcher, () => now);
    expect(await bearer()).toBe("t1");
    now = T0 + 4 * 60_000 + 29_000; // 기한 31초 전
    expect(await bearer()).toBe("t1");
    now = T0 + 4 * 60_000 + 31_000; // 기한 29초 전
    expect(await bearer()).toBe("t2");
    expect(asked).toEqual([
      { auth: "Bearer seat-key", body: { aud: "neuron-test", scope: "write", reuse: true } },
      { auth: "Bearer seat-key", body: { aud: "neuron-test", scope: "write", reuse: true } },
    ]);
  });

  it("같이 부른 길들은 표 하나를 나눠 받는다", async () => {
    const { fetcher, asked } = fakePhone([{ status: 201, body: { token: "t1", exp: "2026-12-09T01:05:00.000Z" } }]);
    const bearer = assertionBearer(ASK, fetcher, () => T0);
    expect(await Promise.all([bearer(), bearer(), bearer()])).toEqual(["t1", "t1", "t1"]);
    expect(asked).toHaveLength(1);
  });

  it("못 받으면 상태·본문을 달아 던지고, 답 모양이 틀려도 던진다", async () => {
    const refused = assertionBearer(ASK, fakePhone([{ status: 403, body: { error: "aud_not_allowed" } }]).fetcher, () => T0);
    await expect(refused()).rejects.toThrow(/neuron-test write.*403.*aud_not_allowed/);
    const odd = assertionBearer(ASK, fakePhone([{ status: 201, body: { token: "t1", exp: 1765242300 } }]).fetcher, () => T0);
    await expect(odd()).rejects.toThrow(/모양이 틀렸어요/);
  });
});
