/** 출처 표: 자리로 자르면 제 글이 나오고, 만든 글과 다르면 내지 않는다 @intent principle:data.fail-loudly@1 */
import { expect, it } from "vitest";
import { blockParts, FRAME, type Origin, wholeParts } from "./origins";
import { dropBlock, setBlock } from "./text";

const doc: Origin = { id: "doc:d1", kind: "project", name: "프로젝트 규칙: a" }, pack: Origin = { id: "pack:p", kind: "pack", name: "운영", rev: 2 };
const pieces = [{ text: "## 규칙\n\n한글 🙂", from: doc }, { text: "### 운영", from: pack }];
const body = "## 규칙\n\n한글 🙂\n\n### 운영";
const cut = (t: string, ps: readonly { id: string; start: number; end: number }[] | null) => ps?.map((p) => [p.id, Buffer.from(t).subarray(p.start, p.end).toString()]);

it("바이트 자리로 자르면 조각마다 제 글이 나온다(한글·이모지가 있어도)", () => {
  const t = setBlock(null, "x", body, "# demo"), [open, close] = t.split("\n").filter((l) => l.startsWith("<!--"));
  const parts = blockParts("x", pieces, [{ text: "# demo", from: FRAME }])(t);
  expect(cut(t, parts)).toEqual([["neuron:frame", "# demo"], ["neuron:frame", open], ["doc:d1", "## 규칙\n\n한글 🙂"], ["pack:p", "### 운영"], ["neuron:frame", close]]);
  expect(parts![3]).toMatchObject({ kind: "pack", name: "운영", rev: 2 });
  expect(cut(`${body}\n`, wholeParts(pieces)(`${body}\n`))).toEqual([["doc:d1", "## 규칙\n\n한글 🙂"], ["pack:p", "### 운영"]]);
});
it("구간 밖의 모르는 글은 표에서 빼고, 구간 안이 만든 글과 다르거나 구간이 없으면 표가 없다", () => {
  const mine = setBlock("# demo\n\n내가 쓴 글\n", "x", body, "# demo"), of = blockParts("x", pieces, [{ text: "# demo", from: FRAME }]);
  expect(cut(mine, of(mine))!.some(([, t]) => t!.includes("내가 쓴 글"))).toBe(false);
  expect(of(mine)).toHaveLength(4);
  expect(of(mine.replace("한글", "고침"))).toBeNull();
  expect(of(dropBlock(mine, "x") ?? "")).toBeNull();
  expect(wholeParts(pieces)("딴 글\n")).toBeNull();
});
