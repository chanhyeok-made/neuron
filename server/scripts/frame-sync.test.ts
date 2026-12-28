import { expect, test } from "vitest";
import { newHookItems, PACKAGE_HOOK_ITEMS } from "../../src/setup/domain/hook-rows";
import { fileItemId, frameCurrent, inFrame, planSync, printOf, retiredOf } from "./frame-sync";

const item = (path: string, text: string, kind = "file", rev = 1) => ({ id: fileItemId(path)!, kind, line: path, print: printOf(text), rev });

test("경로를 항목 id로: 소문자, / → :, _ → -", () => {
  expect(fileItemId("skills/hallmark/references/Gates_x.md")).toBe("file:skills:hallmark:references:gates-x.md");
  expect(fileItemId("skills/.hidden")).toBeNull();
});

test("틀 묶음은 조직 값 파일과 remotion 스킬을 넣지 않는다", () => {
  expect(["intents/meta.md", "intents/products.json", "intents/rules-org.md", "skills/shelf.json", "skills/remotion-render/SKILL.md", "skills/hallmark/SKILL.md"].filter(inFrame))
    .toEqual(["intents/meta.md", "skills/hallmark/SKILL.md"]);
});

test("같은 것은 쓰지 않고, 바뀐 것·새 것은 쓰고, main에서 지워진 것은 file-retired로 남기고, 돌아온 것은 file로", () => {
  const plan = planSync(
    [{ path: "intents/meta.md", text: "a" }, { path: "intents/code.md", text: "new" }, { path: "skills/x/SKILL.md", text: "x" }, { path: "skills/back.md", text: "b" }],
    [item("intents/meta.md", "a"), item("intents/code.md", "old"), item("skills/gone.md", "g"), item("skills/back.md", "b", "file-retired"), item("skills/gone2.md", "g2", "file-retired")],
  );
  expect(plan.same).toBe(1);
  expect(plan.puts.map((p) => [p.id, p.kind])).toEqual([["file:intents:code.md", "file"], ["file:skills:x:skill.md", "file"], ["file:skills:back.md", "file"]]);
  expect(plan.retires).toEqual(["file:skills:gone.md"]);
  expect(retiredOf({ id: "file:skills:gone.md", line: "skills/gone.md", body: { path: "skills/gone.md", text: "g" } })).toEqual({ id: "file:skills:gone.md", kind: "file-retired", line: "skills/gone.md", body: { path: "skills/gone.md", text: "g" } });
  expect(plan.frame).toEqual(["file:intents:code.md", "file:intents:meta.md", "file:skills:back.md", "file:skills:x:skill.md"]);
});

test("두 경로가 한 id가 되면 짐작하지 않고 멈춘다", () => {
  expect(() => planSync([{ path: "skills/a_b.md", text: "" }, { path: "skills/a-b.md", text: "" }], [])).toThrow("같은 항목 id");
});

test("틀 묶음은 최신 판의 id·rev가 지금과 같을 때만 그대로 둔다", () => {
  const revs = new Map([["a", 2], ["b", 1]]);
  expect(frameCurrent([{ id: "a", rev: 2 }, { id: "b", rev: 1 }], ["a", "b"], revs)).toBe(true);
  expect(frameCurrent([{ id: "a", rev: 1 }, { id: "b", rev: 1 }], ["a", "b"], revs)).toBe(false);
  expect(frameCurrent([{ id: "a", rev: 2 }], ["a", "b"], revs)).toBe(false);
  expect(frameCurrent(null, ["a"], revs)).toBe(false);
});

test("훅 항목: 없는 것·글이 다른 것만 쓰고, 같은 것은 쓰지 않는다", () => {
  expect(newHookItems([]).length).toBe(PACKAGE_HOOK_ITEMS.length);
  expect(newHookItems(PACKAGE_HOOK_ITEMS)).toEqual([]);
  const [first, ...rest] = PACKAGE_HOOK_ITEMS;
  expect(newHookItems([{ ...first!, line: "옛 글" }, ...rest]).map((i) => i.id)).toEqual([first!.id]);
});
