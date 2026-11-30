import { describe, expect, it } from "vitest";
import { factsOfJson, HARNESS_ID, harnessOf, mergeResults, NONE } from "./harness";
import { assembly, harnessIds, harnessTable } from "../assembly";

describe("하네스 계약", () => {
  it("하네스 id는 깐 하네스 표 한 곳: 표의 열쇠가 줄의 id이고 모양(HARNESS_ID)에 맞으며, 깐 하네스마다 섬기는 어댑터가 있다(어댑터는 깔지 않은 하네스도 섬길 수 있다)", () => {
    const table = harnessTable(), ids = harnessIds();
    expect(ids.length).toBeGreaterThan(0);
    for (const h of ids) {
      expect(table[h]!.id).toBe(h);
      expect(h).toMatch(new RegExp(HARNESS_ID));
      expect(harnessOf(h, undefined, ids)).toBe(h);
    }
    const served = new Set(Object.values(assembly().harnesses.agents).flatMap((a) => a.serves));
    expect(ids.filter((h) => !served.has(h))).toEqual([]);
  });
  it("지금 하네스: 하네스가 밝힌 것 → 세션 설정 → 표의 첫 줄. 표에 없는 이름은 짐작해 쓰지 않는다", () => {
    const known = ["claude-code", "codex"];
    expect(harnessOf("codex", "claude-code", known)).toBe("codex");
    expect(harnessOf(undefined, "codex", known)).toBe("codex");
    expect(harnessOf("cursor", undefined, known)).toBe("claude-code");
    expect(harnessOf("toString", "constructor", known)).toBe("claude-code");
    expect(harnessOf(undefined, undefined, known)).toBe("claude-code");
    expect(harnessOf("codex", undefined, [])).toBe("");
  });
  it("결과 합치기: 막기가 하나라도 있으면 까닭을 모아 막고, 아니면 덧붙일 글을 모은다", () => {
    expect(mergeResults([{ kind: "context", text: "a" }, { kind: "block", reason: "x" }, { kind: "block", reason: "y" }])).toEqual({ kind: "block", reason: "x\n\ny" });
    expect(mergeResults([{ kind: "context", text: "a" }, NONE, { kind: "context", text: "b" }])).toEqual({ kind: "context", text: "a\n\nb" });
    expect(mergeResults([NONE, { kind: "context", text: "" }])).toEqual(NONE);
  });

  it("받은 사실 읽기: 계약 모양이면 그대로, 때가 없거나 칸 모양이 틀리면 null", () => {
    const ok = { moment: "before-edit", root: "/r", session: "s", cwd: "/r", edits: ["a.ts"], again: false, loaded: { file: "x.md", reason: "path" } };
    expect(factsOfJson(ok)).toEqual(ok);
    expect(factsOfJson({ moment: "stop", root: "/r" })).toEqual({ moment: "stop", root: "/r" });
    for (const bad of [null, [], "x", { root: "/r" }, { moment: "nope", root: "/r" }, { moment: "stop" }, { moment: "stop", root: "/r", edits: "a.ts" }, { moment: "stop", root: "/r", edits: [1] }, { moment: "stop", root: "/r", session: 1 }, { moment: "stop", root: "/r", again: "yes" }, { moment: "stop", root: "/r", loaded: { file: "x" } }])
      expect(factsOfJson(bad), JSON.stringify(bad)).toBeNull();
  });
});
