/** 걸음 4 그리기 길: 칸이 길을 고르고, neuron에서 못 읽으면 지금 원천으로 돌아가 까닭을 남긴다 @intent principle:data.fail-loudly@1 principle:code.side-by-side@1 */
import { describe, expect, it } from "vitest";
import type { DocSource } from "../ports";
import { drawChoice, drawSay, neuronFirst } from "./draw-switch";

/** 읽은 id를 적는 문서 포트 */
const docs = (body: string, seen: string[], fail?: { error: string; cause?: "network" }): DocSource => ({
  read: async (id) => { seen.push(id); return fail ? { ok: false, ...fail } : { ok: true, body: `${body}:${id}`, revision: 1 }; },
  whoami: async () => ({ ok: true, name: "지금 키" }) as never,
});

describe("drawChoice", () => {
  it("행이 없거나 칸이 비면 지금 길, neuron이면 neuron, 모르는 값·못 읽은 칸은 지금 길과 까닭", () => {
    expect(drawChoice(undefined)).toEqual({ via: "now", fellBack: 0 });
    expect(drawChoice({})).toEqual({ via: "now", fellBack: 0 });
    expect(drawChoice({ draw: "neuron" })).toEqual({ via: "neuron", fellBack: 0 });
    expect(drawChoice({ drawError: "그리기 \"서버\"를 몰라요" })).toEqual({ via: "now", fallback: "bad-switch", detail: "그리기 \"서버\"를 몰라요", fellBack: 0 });
    expect(drawChoice(null, "막힘")).toEqual({ via: "now", fallback: "no-switch", detail: "그리기 칸을 못 읽었어요: 막힘", fellBack: 0 });
  });
});

describe("neuronFirst", () => {
  it("neuron이 읽으면 neuron 글을 쓰고 지금 원천은 읽지 않는다(키 사실은 지금 원천)", async () => {
    const nowSeen: string[] = [], neuSeen: string[] = [];
    const t = drawChoice({ draw: "neuron" });
    const d = neuronFirst(docs("now", nowSeen), docs("neuron", neuSeen), t);
    expect(await d.read("a")).toMatchObject({ ok: true, body: "neuron:a" });
    expect(await d.whoami!()).toMatchObject({ name: "지금 키" });
    expect([nowSeen, neuSeen, t]).toEqual([[], ["a"], { via: "neuron", fellBack: 0 }]);
  });
  it("neuron에 없는 문서면 끊개를 열고 그 읽기와 뒤 읽기를 모두 지금 원천으로(까닭 unread, 첫 까닭만)", async () => {
    const nowSeen: string[] = [], neuSeen: string[] = [];
    const t = drawChoice({ draw: "neuron" });
    const d = neuronFirst(docs("now", nowSeen), docs("neuron", neuSeen, { error: "없어요" }), t);
    expect(await d.read("a")).toMatchObject({ ok: true, body: "now:a" });
    expect(await d.read("b")).toMatchObject({ ok: true, body: "now:b" });
    expect([nowSeen, neuSeen]).toEqual([["a", "b"], ["a"]]);
    expect(t).toEqual({ via: "neuron", fallback: "unread", detail: "a: 없어요", status: 0, fellBack: 2 });
  });
  it("neuron에 못 닿으면(네트워크·예외) 까닭 unreachable", async () => {
    const t = drawChoice({ draw: "neuron" });
    await neuronFirst(docs("now", []), docs("neuron", [], { error: "ECONNREFUSED", cause: "network" }), t).read("a");
    expect(t).toMatchObject({ fallback: "unreachable", status: 0, fellBack: 1 });
    const t2 = drawChoice({ draw: "neuron" });
    expect(await neuronFirst(docs("now", []), { read: async () => { throw new Error("터짐"); } }, t2).read("a")).toMatchObject({ ok: true, body: "now:a" });
    expect(t2).toMatchObject({ fallback: "unreachable", detail: "a: 터짐" });
  });
  it("문이 낸 5xx는 그 상태를 재기에 남긴다(배포 중 끊김과 연결 실패를 가른다)", async () => {
    const t = drawChoice({ draw: "neuron" });
    await neuronFirst(docs("now", []), docs("neuron", [], { error: "neuron GET /v1/items 502: <html>Bad Gateway</html>", cause: "network" }), t).read("a");
    expect(t).toMatchObject({ fallback: "unreachable", status: 502 });
  });
  it("상한을 넘기면 기다리지 않고 지금 원천으로(까닭 timeout)", async () => {
    const t = drawChoice({ draw: "neuron" });
    const d = neuronFirst(docs("now", []), { read: () => new Promise(() => {}) }, t, 20);
    expect(await d.read("a")).toMatchObject({ ok: true, body: "now:a" });
    expect(t).toMatchObject({ fallback: "timeout", detail: "neuron이 20ms 안에 답하지 않았어요", fellBack: 1 });
  });
});

describe("drawSay", () => {
  it("돌아가지 않았으면 말이 없고, 돌아갔으면 길·까닭·수를 한 줄로", () => {
    expect(drawSay({ via: "neuron", fellBack: 0 })).toBe("");
    expect(drawSay({ via: "neuron", fallback: "timeout", detail: "늦음", fellBack: 4 })).toBe("그리기: neuron에서 읽다가 지금 원천으로 돌아갔어요(timeout: 늦음, 문서 4개)");
    expect(drawSay({ via: "now", fallback: "bad-switch", detail: "모름", fellBack: 0 })).toBe("그리기: 지금 원천으로 그렸어요(bad-switch: 모름)");
  });
});
