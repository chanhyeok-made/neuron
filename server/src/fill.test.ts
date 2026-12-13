/** 그리기 사본 파일 채우기(공개 묶음 3): 옛 길과 받은 묶음 길을 나란히 돌려 세고, 모드대로 줄 그림을 고른다 @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 */
import { expect, it } from "vitest";
import type { RenderResponse } from "../../src/contracts/render";
import { type Bundled, fillDraw, fillModeOf, filesBundled } from "./fill";

const pkg: Bundled = {
  read: (p) => ({ "package.json": "{\"version\":\"1.0.0\"}", "intents/meta.md": "옛 원칙" } as Record<string, string>)[p] ?? null,
  list: (d) => (d === "intents" ? ["intents/meta.md"] : []),
};
// 사본 파일 하나와 판을 그대로 그림에 싣는 그리기
const draw = (b: Bundled): RenderResponse => ({ ok: true, id: "x", version: b.read("package.json")!, files: { "out.md": b.read("intents/meta.md") ?? "(없음)" }, judges: {} }) as RenderResponse;
const files = (f: Record<string, string>, unread: string[] = []) => ({ files: f, unread, sources: 1 });

it("받은 묶음 길이 없는 조직은 옛 길로 그리고 package로 센다", () => {
  expect(fillDraw("bundles", { files: {}, unread: [], sources: 0 }, pkg, draw)).toEqual({ response: draw(pkg), fill: "package" });
});

it("두 길이 같으면 same, 다르면 differs: package 모드는 늘 옛 길 그림을, bundles 모드는 묶음 길 그림을 준다", () => {
  expect(fillDraw("package", files({ "intents/meta.md": "옛 원칙" }), pkg, draw).fill).toBe("same");
  const differ = fillDraw("package", files({ "intents/meta.md": "새 원칙" }), pkg, draw);
  expect(differ).toMatchObject({ fill: "differs", response: { files: { "out.md": "옛 원칙" } } });
  expect(fillDraw("bundles", files({ "intents/meta.md": "새 원칙" }), pkg, draw)).toMatchObject({ fill: "differs", response: { version: "{\"version\":\"1.0.0\"}", files: { "out.md": "새 원칙" } } });
});

it("묶음 길에 못 읽은 것이 있으면 unread: bundles 모드는 짐작해 그리지 않고 지금 꼴(unread)로 그리지 않는다", () => {
  expect(fillDraw("package", files({}, ["묶음 o/frame: 고정한 판 4이 없어요"]), pkg, draw)).toEqual({ response: draw(pkg), fill: "unread" });
  expect(fillDraw("bundles", files({}, ["묶음 o/frame: 고정한 판 4이 없어요"]), pkg, draw)).toEqual({ response: { ok: false, unread: ["묶음 o/frame: 고정한 판 4이 없어요"] }, fill: "unread" });
});

it("묶음 파일 포트: 사본 폴더는 묶음에서만(꾸러미로 메우지 않는다), 꾸러미 자신의 파일은 서버 꾸러미에서", () => {
  const b = filesBundled({ "skills/a/SKILL.md": "가", "skills/b/SKILL.md": "나" }, pkg);
  expect(b.read("intents/meta.md")).toBeNull();
  expect(b.read("package.json")).toBe("{\"version\":\"1.0.0\"}");
  expect(b.list!("skills")).toEqual(["skills/a/SKILL.md", "skills/b/SKILL.md"]);
  expect(b.list!("intents")).toEqual([]);
});

it("모드 값: 비우면 package, 모르는 값은 멈춘다", () => {
  expect(fillModeOf(undefined)).toBe("package");
  expect(fillModeOf("bundles")).toBe("bundles");
  expect(() => fillModeOf("both")).toThrow("package·bundles");
});
