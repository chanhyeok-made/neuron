/** 그리기 길: neuron에서만 읽고, 못 읽으면 지금 원천으로 돌아가지 않고 사본 층이 받게 network로 바꾸며 까닭을 남긴다 @intent principle:data.fail-loudly@1 principle:code.contain-failure@1 */
import { describe, expect, it } from "vitest";
import type { DocSource } from "../ports";
import { type DrawTrace, drawSay, neuronTraced } from "./draw-switch";

/** 읽은 id를 적는 문서 포트 */
const docs = (body: string, seen: string[], fail?: { error: string; cause?: "network" }): DocSource => ({
  read: async (id) => { seen.push(id); return fail ? { ok: false, ...fail } : { ok: true, body: `${body}:${id}`, revision: 1 }; },
  stamps: async () => ({ ok: true, stamps: [] }) as never,
});
const fresh = (): DrawTrace => ({ via: "neuron", fellBack: 0 });

describe("neuronTraced", () => {
  it("neuron이 읽으면 그 답 그대로, 까닭 없음(다른 칸은 그대로 지난다)", async () => {
    const seen: string[] = [], t = fresh();
    const d = neuronTraced(docs("neuron", seen), t);
    expect(await d.read("a")).toMatchObject({ ok: true, body: "neuron:a" });
    expect(typeof d.stamps).toBe("function");
    expect([seen, t]).toEqual([["a"], { via: "neuron", fellBack: 0 }]);
  });
  it("neuron에 없는 문서면 그 실패를 그대로 내고(돌아갈 원천이 없다) 못 읽은 수를 세며 첫 까닭만 남긴다", async () => {
    const t = fresh();
    const d = neuronTraced(docs("neuron", [], { error: "없어요" }), t);
    expect(await d.read("a")).toEqual({ ok: false, error: "없어요" });
    expect(await d.read("b")).toEqual({ ok: false, error: "없어요" });
    expect(t).toEqual({ via: "neuron", fallback: "unread", detail: "a: 없어요", status: 0, fellBack: 2 });
  });
  it("못 닿거나 예외면 network 실패(사본 층이 지난 사본으로 답한다), 까닭 unreachable", async () => {
    const t = fresh();
    expect(await neuronTraced({ read: async () => { throw new Error("터짐"); } }, t).read("a")).toEqual({ ok: false, error: "터짐", cause: "network" });
    expect(t).toMatchObject({ fallback: "unreachable", detail: "a: 터짐", fellBack: 1 });
  });
  it("문이 낸 5xx는 그 상태를 재기에 남긴다(배포 중 끊김과 연결 실패를 가른다)", async () => {
    const t = fresh();
    await neuronTraced(docs("neuron", [], { error: "neuron GET /v1/items 502: <html>Bad Gateway</html>", cause: "network" }), t).read("a");
    expect(t).toMatchObject({ fallback: "unreachable", status: 502 });
  });
  it("상한을 넘기면 기다리지 않고 network 실패로(까닭 timeout)", async () => {
    const t = fresh();
    expect(await neuronTraced({ read: () => new Promise(() => {}) }, t, 20).read("a")).toEqual({ ok: false, error: "neuron이 20ms 안에 답하지 않았어요", cause: "network" });
    expect(t).toMatchObject({ fallback: "timeout", detail: "neuron이 20ms 안에 답하지 않았어요", fellBack: 1 });
  });
});

describe("drawSay", () => {
  it("다 읽었으면 말이 없고, 못 읽었거나 지금 원천으로 그렸으면 길·까닭·수를 한 줄로", () => {
    expect(drawSay({ via: "neuron", fellBack: 0 })).toBe("");
    expect(drawSay({ via: "neuron", fallback: "timeout", detail: "늦음", fellBack: 4 })).toBe("그리기: neuron에서 못 읽은 문서가 있어요(지난 사본으로 열었거나 못 세웠어요)(timeout: 늦음, 문서 4개)");
    expect(drawSay({ via: "now", fallback: "no-access", detail: "확인표 없음", fellBack: 0 })).toBe("그리기: neuron 길이 없어 지금 원천으로 그렸어요(no-access: 확인표 없음)");
  });
});
