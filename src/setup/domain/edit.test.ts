/** 만든 구간·JSON 고치기·계획(순수) */
import { describe, expect, it } from "vitest";
import { changedLines, declarationEdit, planEdits } from "./edit";
import { dropBlock, editJson, setBlock } from "./text";

describe("만든 구간", () => {
  it("없는 파일은 머리 다음에 구간만, 있는 구간은 그 자리만 바꾸고 손으로 쓴 글은 둔다", () => {
    const a = setBlock(null, "x", "하나", "# 제목");
    expect(a.startsWith("# 제목\n\n<!-- dna:x:start")).toBe(true);
    const hand = `${a}\n손으로 쓴 줄\n`;
    const b = setBlock(hand, "x", "둘");
    expect(b).toContain("둘");
    expect(b).not.toContain("하나");
    expect(b).toContain("손으로 쓴 줄");
    expect(setBlock(b, "x", "둘")).toBe(b);
  });
  it("구간이 없는 파일은 끝에 더한다", () => expect(setBlock("앞 글\n", "y", "몸")).toMatch(/^앞 글\n\n<!-- dna:y:start/));
  it("표시가 neuron인 구간도 제 구간으로 알아본다: 바꿀 때 하나 더 만들지 않고, 걷을 때 사람 글만 남긴다", () => {
    const next = "앞\n\n<!-- neuron:x:start (y) -->\n옛 몸\n<!-- neuron:x:end -->\n\n뒤\n";
    const b = setBlock(next, "x", "새 몸");
    expect(b).not.toContain("옛 몸");
    expect(b.match(/:x:start/g)).toHaveLength(1);
    expect(dropBlock(next, "x")).toBe("앞\n\n뒤\n");
  });
  it("JSON은 다른 칸을 두고 고친다", () => expect(JSON.parse(editJson('{"a":1}', (j) => ({ ...j, b: 2 })))).toEqual({ a: 1, b: 2 }));
});

describe("계획", () => {
  const files: Record<string, string> = { "a.md": "옛 글" };
  const read = (p: string) => files[p] ?? null;
  it("같은 파일에 같은 까닭으로 여러 장치가 고치면 까닭은 한 번만 적는다", () => {
    const cs = planEdits([
      { path: "a.md", by: "m1", what: "같은 까닭", next: (c) => `${c}+1` },
      { path: "a.md", by: "m2", what: "같은 까닭", next: (c) => `${c}+2` },
      { path: "a.md", by: "m1", what: "다른 까닭", next: (c) => `${c}+3` },
    ], read);
    expect(cs[0]).toMatchObject({ by: ["m1", "m2"], what: ["같은 까닭", "다른 까닭"] });
  });
  it("같은 파일을 차례로 고치고, 바뀐 파일만 한 건씩 낸다", () => {
    const cs = planEdits([
      { path: "a.md", by: "m1", what: "1", next: (c) => `${c}+1` },
      { path: "a.md", by: "m2", what: "2", next: (c) => `${c}+2` },
      { path: "b.md", by: "m1", what: "새", drift: "warn", next: () => "새 글" },
      { path: "c.md", by: "m1", what: "그대로", next: (c) => c ?? "" },
    ], read);
    expect(cs.map((c) => [c.path, c.kind, c.text, c.by.join(","), c.drift])).toEqual([["a.md", "update", "옛 글+1+2", "m1,m2", "error"], ["b.md", "create", "새 글", "m1", "warn"], ["c.md", "create", "", "m1", "error"]]);
  });
  it("여러 번 돌려도 같다: 적용한 뒤에는 바꿀 것이 없다", () => {
    const edits = [{ path: "a.md", by: "m", what: "구간", next: (c: string | null) => setBlock(c, "z", "몸") }];
    const [c] = planEdits(edits, read);
    expect(planEdits(edits, () => c!.text)).toEqual([]);
  });
  it("remove는 있는 파일만 지우고(없으면 할 것 없음) renderChanges에 -로 보인다", async () => {
    const { renderChanges } = await import("./edit");
    const cs = planEdits([{ path: "a.md", by: "m", what: "지움", remove: true, next: () => "x" }, { path: "z.md", by: "m", what: "지움", remove: true, next: () => "x" }], read);
    expect(cs.map((c) => [c.path, c.kind])).toEqual([["a.md", "delete"]]);
    expect(renderChanges(cs)).toBe("- a.md  (m) 지움");
  });
});

describe("선언 옮겨 고치기", () => {
  it("이 자리에 있는 선언 파일(.ts → .mts 차례)만 고치고, 없으면 만들지 않는다", () => {
    const up = (files: Record<string, string | null>) => planEdits(declarationEdit(files, "t", "옮기기", (t) => t.replace("옛", "새")), (p) => files[p] ?? null).map((c) => [c.kind, c.path, c.text]);
    expect([up({ "neuron.config.mts": "옛" }), up({ "neuron.config.ts": "옛", "neuron.config.mts": null }), up({}), up({ "neuron.config.ts": null })]).toEqual([
      [["update", "neuron.config.mts", "새"]],
      [["update", "neuron.config.ts", "새"]],
      [],
      [],
    ]);
    // 사실과 지금 글이 어긋나도(계획을 다른 눈으로 볼 때) 없는 파일은 만들지 않는다
    expect(planEdits(declarationEdit({ "neuron.config.mts": "옛" }, "t", "옮기기", (t) => t + "!"), () => null)).toEqual([]);
  });
});

describe("다른 줄", () => {
  it("지금 글에만 있는 줄은 -, 새 글에만 있는 줄은 +로 낸다(줄 차례는 보지 않는다). 새로 만들거나 지우는 파일은 내지 않는다", () => {
    expect(changedLines({ kind: "update", before: '{\n  "a",\n  "b"\n}', text: '{\n  "b",\n  "c"\n}' })).toEqual(['- "a",', '- "b"', '+ "b",', '+ "c"']);
    expect(changedLines({ kind: "update", before: "x\ny", text: "y\nx" })).toEqual(["(줄 차례만 달라요)"]);
    expect(changedLines({ kind: "create", before: null, text: "x" })).toEqual([]);
    expect(changedLines({ kind: "update", before: "", text: "1\n2\n3" }, 2)).toEqual(["- ", "+ 1", "…그 밖 2줄"]);
  });
});
