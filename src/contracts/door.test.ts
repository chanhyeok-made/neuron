/**
 * 문 고르기: 층 표가 하나도 없을 때만 보기 문이고, 층 표가 있는데 못 읽거나 door 칸이 깨졌거나 문이 없거나 둘이면 보기 문으로 떨어지지 않고 멈춘다(조정 대화 9bfa0aa64abdf131cf86 차례 7)
 * @intent principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { doorLine, EXAMPLE_DOOR, pickDoor } from "./door";

const table = (door?: unknown) => JSON.stringify({ parts: [], ...(door === undefined ? {} : { door }) });
const A = { path: "src/a/frame.json", text: table({ entry: "src/a/entry.ts", config: "src/a/index.ts" }) };

describe("pickDoor", () => {
  it("층 표가 하나도 없으면 보기 문", () => {
    const p = pickDoor([]);
    expect(p).toEqual({ ok: true, from: null, door: EXAMPLE_DOOR });
    expect(p.ok && doorLine(p)).toBe("neuron 문: 보기 문(src/example/entry.ts, 층 표가 하나도 없어요)");
  });
  it("문을 둔 층 표 하나면 그 문(문이 없는 다른 층 표는 그대로 둔다)", () => {
    const p = pickDoor([A, { path: "src/b/frame.json", text: table() }]);
    expect(p).toEqual({ ok: true, from: "src/a/frame.json", door: { entry: "src/a/entry.ts", config: "src/a/index.ts" } });
    expect(p.ok && doorLine(p)).toBe("neuron 문: src/a/frame.json가 둔 문(src/a/entry.ts)");
  });
  it.each([
    ["못 읽은 표", [A, { path: "src/b/frame.json", error: "EACCES" }], "src/b/frame.json: 읽지 못했어요(EACCES)"],
    ["JSON이 아닌 표", [{ path: "src/a/frame.json", text: "{ 깨진" }], "src/a/frame.json: JSON으로 읽지 못했어요"],
    ["door 칸에 config가 없음", [{ path: "src/a/frame.json", text: table({ entry: "src/a/entry.ts" }) }], "src/a/frame.json: door 칸이 깨졌어요"],
    ["door 칸이 제 층 밖을 가리킴", [{ path: "src/a/frame.json", text: table({ entry: "src/b/entry.ts", config: "src/a/index.ts" }) }], "door 칸이 깨졌어요"],
    ["door 칸이 ..로 나감", [{ path: "src/a/frame.json", text: table({ entry: "src/a/../b/entry.ts", config: "src/a/index.ts" }) }], "door 칸이 깨졌어요"],
    ["층 표는 있는데 문이 없음", [{ path: "src/a/frame.json", text: table() }], "층 표(src/a/frame.json)가 있는데 문(door 칸)을 둔 표가 없어요"],
    ["문이 둘", [A, { path: "src/b/frame.json", text: table({ entry: "src/b/entry.ts", config: "src/b/index.ts" }) }], "문(door 칸)을 둔 층 표가 둘 넘게 있어요(src/a/frame.json, src/b/frame.json)"],
  ] as const)("%s면 보기 문으로 가지 않고 멈춘다", (_name, reads, why) => {
    const p = pickDoor(reads);
    expect(p.ok).toBe(false);
    expect(!p.ok && p.message).toContain(why);
    expect(!p.ok && p.message).toContain("보기 문으로 돌지 않아요");
  });
});
