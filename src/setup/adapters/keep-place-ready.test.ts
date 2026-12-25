import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keepPlaceReadyAt } from "./keep-place-ready";

const MARKED = "#!/usr/bin/env node\n// dna-keep-place: 일터 아래에 아무것도 쓰지 않는다\n";
const OLD = "#!/usr/bin/env node\n// dna-place-hooks: …\n";

function place(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "keep-place-"));
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(dir, f, ".."), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  return dir;
}

// @intent rule:dna.abstract-first@1
describe("keepPlaceReadyAt", () => {
  it("표시가 있는 입구면 yes, 표시 없는 옛 입구·입구 없음은 unknown", () => {
    expect(keepPlaceReadyAt(place({ ".neuron/agent.mjs": MARKED }))).toBe("yes");
    expect(keepPlaceReadyAt(place({ ".neuron/agent.mjs": OLD }))).toBe("unknown");
    expect(keepPlaceReadyAt(place({}))).toBe("unknown");
  });

  it("디스패처처럼 .neuron 입구를 .dna 입구보다 먼저 본다", () => {
    expect(keepPlaceReadyAt(place({ ".neuron/agent.mjs": OLD, ".dna/agent.mjs": MARKED }))).toBe("unknown");
    expect(keepPlaceReadyAt(place({ ".dna/agent.mjs": MARKED }))).toBe("yes");
  });
});
