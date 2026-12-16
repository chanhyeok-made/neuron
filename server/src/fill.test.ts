/** 그리기 사본 파일 채우기(공개 묶음 3): 받은 묶음에서만 채우고, 없거나 못 읽으면 짐작하지 않는다 @intent principle:data.fail-loudly@1 */
import { expect, it } from "vitest";
import type { RenderResponse } from "../../src/contracts/render";
import { type Bundled, fillDraw, filesBundled, NO_BUNDLE } from "./fill";

const pkg: Bundled = {
  read: (p) => ({ "package.json": "{\"version\":\"1.0.0\"}", "intents/meta.md": "꾸러미 원칙" } as Record<string, string>)[p] ?? null,
  list: (d) => (d === "intents" ? ["intents/meta.md"] : []),
};
// 사본 파일 하나와 판을 그대로 그림에 싣는 그리기
const draw = (b: Bundled): RenderResponse => ({ ok: true, id: "x", version: b.read("package.json")!, files: { "out.md": b.read("intents/meta.md") ?? "(없음)" }, judges: {} }) as RenderResponse;
const files = (f: Record<string, string>, unread: string[] = []) => ({ files: f, unread, sources: 1 });

it("받은 묶음이 없는 조직은 꾸러미로 그리지 않고 unread로 알린다", () => {
  expect(fillDraw({ files: {}, unread: [], sources: 0 }, pkg, draw)).toEqual({ response: { ok: false, unread: [NO_BUNDLE] }, fill: "unread" });
});

it("받은 묶음이 있으면 사본은 묶음에서, 판은 꾸러미에서 그리고 세지 않는다", () => {
  expect(fillDraw(files({ "intents/meta.md": "묶음 원칙" }), pkg, draw)).toEqual({ response: { ok: true, id: "x", version: "{\"version\":\"1.0.0\"}", files: { "out.md": "묶음 원칙" }, judges: {} }, fill: null });
});

it("묶음에 못 읽은 것이 있으면 그리지 않고 unread로 알린다", () => {
  expect(fillDraw(files({}, ["묶음 o/frame: 고정한 판 4이 없어요"]), pkg, draw)).toEqual({ response: { ok: false, unread: ["묶음 o/frame: 고정한 판 4이 없어요"] }, fill: "unread" });
});

it("묶음 파일 포트: 사본 폴더는 묶음에서만(꾸러미로 메우지 않는다), 꾸러미 자신의 파일은 서버 꾸러미에서", () => {
  const b = filesBundled({ "skills/a/SKILL.md": "가", "skills/b/SKILL.md": "나" }, pkg);
  expect(b.read("intents/meta.md")).toBeNull();
  expect(b.read("package.json")).toBe("{\"version\":\"1.0.0\"}");
  expect(b.list!("skills")).toEqual(["skills/a/SKILL.md", "skills/b/SKILL.md"]);
  expect(b.list!("intents")).toEqual([]);
});
