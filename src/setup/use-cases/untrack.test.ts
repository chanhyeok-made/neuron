/** 예전에 커밋한 세션 파일을 git에서만 뺀다 @intent rule:neuron.fix-generator@1 */
import { describe, expect, it } from "vitest";
import type { Shell } from "../ports";
import { untrackSessionFiles } from "./untrack";

const shell = (tracked: string[], rmOk = true) => {
  const calls: string[][] = [];
  const s: Shell = { run: async (cmd, args) => { calls.push([cmd, ...args]); return args[0] === "ls-files" ? { ok: true, out: tracked.map((f) => `${f}\0`).join("") } : { ok: rmOk, out: rmOk ? "" : "fatal: 막혔어요" }; } };
  return { s, calls };
};

describe("세션 파일 git에서 빼기", () => {
  it("세션 자리 안의 커밋한 파일만 뺀다(rm --cached: 파일은 그대로)", async () => {
    const { s, calls } = shell([".dna/agent.mjs", ".dna/intents/meta.md"]);
    expect(await untrackSessionFiles(s, [".dna/agent.mjs", ".dna/intents/"])).toEqual({ ok: true, files: [".dna/agent.mjs", ".dna/intents/meta.md"] });
    expect(calls).toEqual([["git", "ls-files", "-z", "--", ".dna/agent.mjs", ".dna/intents/"], ["git", "rm", "--cached", "-q", "--", ".dna/agent.mjs", ".dna/intents/meta.md"]]);
  });
  it("커밋한 것이 없거나 자리가 없으면 아무것도 하지 않고, 빼지 못하면 까닭을 돌려준다", async () => {
    const none = shell([]);
    expect(await untrackSessionFiles(none.s, [".dna/agent.mjs"])).toEqual({ ok: true, files: [] });
    expect(none.calls).toHaveLength(1);
    expect(await untrackSessionFiles(shell([]).s, [])).toEqual({ ok: true, files: [] });
    expect(await untrackSessionFiles(shell([".dna/agent.mjs"], false).s, [".dna/agent.mjs"])).toEqual({ ok: false, error: "fatal: 막혔어요" });
  });
});
