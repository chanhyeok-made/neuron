import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shellCommandOf } from "./shell";

describe("셸 명령 글", () => {
  it("값은 셸에서 글자 그대로: $(…)·`…`·따옴표·빈칸이 돌지 않고 이름 그대로 넘어간다(review F25)", () => {
    const dir = mkdtempSync(join(tmpdir(), "shell-cmd-"));
    try {
      const names = ["$(touch pwned).test.ts", "`touch pwned2`.test.ts", `it's "x".test.ts`, "a b.test.ts", "$HOME.test.ts"];
      const r = spawnSync(shellCommandOf("printf '%s\\n'", names), { cwd: dir, shell: true, encoding: "utf8" });
      expect(r.stdout.split("\n").filter(Boolean)).toEqual(names);
      expect(existsSync(join(dir, "pwned")) || existsSync(join(dir, "pwned2"))).toBe(false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
