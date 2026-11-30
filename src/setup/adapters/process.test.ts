import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commandKeySink } from "./process";

describe("commandKeySink", () => {
  it("이름은 인자로, 값은 표준 입력으로(끝 줄바꿈 없이) 넘기고 답의 keyRef를 읽는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "sink-"));
    try {
      const got = join(dir, "got");
      const bin = join(dir, "sink");
      writeFileSync(bin, `#!/bin/sh\ncat > "${got}"\necho "$1" >> "${got}.name"\nprintf '{"ok":true,"keyRef":"orchard:sink-%s"}\\n' "$1"\n`);
      chmodSync(bin, 0o755);
      expect(commandKeySink(bin).put("dna-source-logoer", "비밀\n")).toEqual({ ok: true, keyRef: "orchard:sink-dna-source-logoer" });
      expect(readFileSync(got, "utf8")).toBe("비밀");
      expect(readFileSync(`${got}.name`, "utf8").trim()).toBe("dna-source-logoer");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("명령이 없거나 거절하면 못 받았다", () => {
    expect(commandKeySink("/없는/명령").put("x", "s").ok).toBe(false);
    const dir = mkdtempSync(join(tmpdir(), "sink-"));
    try {
      const bin = join(dir, "sink");
      writeFileSync(bin, `#!/bin/sh\necho '{"ok":false,"why":"이미 있어요"}'\nexit 3\n`);
      chmodSync(bin, 0o755);
      expect(commandKeySink(bin).put("x", "s")).toEqual({ ok: false, error: expect.stringContaining("이미 있어요") });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("값을 읽기 전에 끝난 명령(EPIPE)도 그 답을 쓰고, 값을 안 읽은 받음은 받지 않는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "sink-"));
    try {
      const big = "s".repeat(4 * 1024 * 1024); // 파이프 버퍼보다 커서 읽지 않는 명령에는 늘 EPIPE가 난다
      const refuse = join(dir, "refuse");
      writeFileSync(refuse, `#!/bin/sh\necho '{"ok":false,"why":"이미 있어요"}'\nexit 3\n`);
      chmodSync(refuse, 0o755);
      expect(commandKeySink(refuse).put("x", big)).toEqual({ ok: false, error: expect.stringContaining("이미 있어요") });
      const lie = join(dir, "lie");
      writeFileSync(lie, `#!/bin/sh\necho '{"ok":true,"keyRef":"orchard:x"}'\n`);
      chmodSync(lie, 0o755);
      expect(commandKeySink(lie).put("x", big)).toEqual({ ok: false, error: expect.stringContaining("다 읽지 않고") });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
