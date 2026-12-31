/** check의 사본 손 고침·지울 날 막기 @intent principle:meta.check-over-memory@2 principle:meta.one-source@3 */
import { describe, expect, it } from "vitest";
import type { NeuronConfig } from "../domain/config";
import type { Ports } from "../ports";
import { CHECKS } from "./verify";
import { snapshotOf } from "../../intent/format";

const ports = (files: Record<string, string>) => ({ files: { read: (p: string) => files[p] ?? null, list: () => Object.keys(files) } }) as unknown as Ports;
const c = { project: { name: "t" } } as NeuronConfig;

describe("check의 사본 손 고침 막기", () => {
  const copies = CHECKS.find((v) => v.id === "copies")!;
  it("지문과 다른 사본은 막고, 맞는 사본·옛 사본·그냥 글은 지나간다", () => {
    const good = snapshotOf("d1", 2, "## 규칙\n\n글");
    const r = copies.run(c, ports({ "intents/a.md": good, "intents/b.md": good.replace("글", "고친 글"), "intents/old.md": "<!-- 원천 문서 d · 판 1. 손으로 고치지 않아요: 원천에서 고치고 가져와요 -->\n\n아무 글\n", "README.md": "# 글" }), {});
    expect(r.summary).toBe("손으로 고친 사본 1개");
    expect(r.findings).toMatchObject([{ level: "error", key: "copies:intents/b.md", rule: "principle:meta.one-source" }]);
  });
});

describe("check의 지울 날 막기", () => {
  const until = CHECKS.find((v) => v.id === "until")!;
  const T = "@" + "until";
  it("오늘(seen.today)을 넘긴 표시만 막는다", () => {
    const files = { "src/a.ts": `// ${T} 2026-12-15 걷기` };
    expect(until.run(c, ports(files), { today: "2026-12-15" }).findings.map((f) => f.level)).toEqual(["note"]);
    expect(until.run(c, ports(files), { today: "2026-12-16" }).findings.map((f) => f.level)).toEqual(["error"]);
  });
});

describe("check의 꾸러미 사본(copy)", () => {
  const until = CHECKS.find((v) => v.id === "until")!;
  const left = CHECKS.find((v) => v.id === "copy-left")!;
  const T = "@" + "until";
  const list = JSON.stringify({ files: ["lib/dna/contracts/a.ts"] });
  it("dna-copy.json에 적힌 사본의 지울 날은 이 저장소에서 막지 않는다(dna의 날이다)", () => {
    const files = { "lib/dna/dna-copy.json": list, "lib/dna/contracts/a.ts": `// ${T} 2026-01-01 걷기`, "src/b.ts": `// ${T} 2026-01-01 걷기` };
    const r = until.run(c, ports(files), { today: "2026-11-19" });
    expect(r.findings.map((f) => f.say).join("\n")).not.toContain("lib/dna");
    expect(r.findings.some((f) => f.level === "error" && f.say.includes("src/b.ts"))).toBe(true);
  });
  it("copy가 가리키지 않는 사본 목록이 남으면 알린다(copy를 걷었거나 dir을 바꿨다)", () => {
    const files = { "lib/dna/dna-copy.json": list, "vendor/dna/dna-copy.json": list };
    expect(left.run(c, ports(files), {}).findings.map((f) => f.key)).toEqual(["copy-left:lib/dna/dna-copy.json", "copy-left:vendor/dna/dna-copy.json"]);
    const now = { ...c, copy: { dir: "vendor/dna/", paths: ["neuron-tools/tools/asc"] } } as NeuronConfig;
    expect(left.run(now, ports(files), {}).findings).toMatchObject([{ level: "warn", key: "copy-left:lib/dna/dna-copy.json" }]);
  });
});
