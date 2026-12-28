/** check의 옛 모양 막기(도식 7d-3) @intent rule:neuron.checks-guard@1 */
import { describe, expect, it } from "vitest";
import type { NeuronConfig } from "../domain/config";
import type { Ports } from "../ports";
import { CHECKS } from "./verify";
import { LEGACY_PACKAGE as D } from "../domain/legacy";
import { ORG } from "../../contracts/org";
import { PRODUCT } from "../../contracts/neuron-package";

describe("check의 옛 모양 막기", () => {
  const legacy = CHECKS.find((v) => v.id === "legacy")!;
  const run = (files: Record<string, string>) => legacy.run({ project: { name: "t" } } as NeuronConfig, { files: { read: (p: string) => files[p] ?? null, list: () => Object.keys(files) } } as unknown as Ports, {});
  it("세어 막는다: 옛 길은 지웠다고 알린다", () => {
    const r = run({ "neuron.config.ts": `import { defineConfig } from "${D}";`, "lib/a.ts": `import { x } from "${D}/intent";`, "next.config.ts": `transpilePackages: ["${D}"]` });
    expect(r.findings.some((l) => l.level === "error")).toBe(true);
    expect(r.summary).toBe("옛 모양 2곳");
    expect(r.findings.every((l) => l.level === "error" && l.say.startsWith("옮길 것(옛 길은 v0.133.0에서 지웠어요): "))).toBe(true);
  });
  it("옛 모양이 없으면 빈 알림", () => {
    expect(run({ "lib/a.ts": `import { x } from "${ORG.registry!.scope}/${PRODUCT}-core/intent";` })).toMatchObject({ summary: "옛 모양 0곳", findings: [] });
  });
});
