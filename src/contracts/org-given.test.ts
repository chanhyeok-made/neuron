/**
 * 조직 값 고르기(contracts/org): 문이 전역 자리에 둔 값이 있으면 그 값, 없으면 꾸러미 값. 받은 값이면 apply가 .neuron/org.json 사본을 만든다
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import raw from "../__fixtures__/example-org.json" with { type: "json" };
import { ORG_SLOT } from "./org-shape";
import { PRODUCT } from "./neuron-package";

const slot = Symbol.for(ORG_SLOT);
const g = globalThis as Record<symbol, unknown>;
afterEach(() => { delete g[slot]; vi.resetModules(); });

describe("ORG", () => {
  it("자리가 비면 꾸러미 값이고 사본을 만들지 않는다", async () => {
    vi.resetModules();
    const { ORG, ORG_FROM, PACKAGE_ORG } = await import("./org");
    expect(ORG).toBe(PACKAGE_ORG);
    expect(ORG_FROM).toBeNull();
    const { neuronModule } = await import("../setup/modules/neuron");
    const edits = neuronModule.contribute!({ project: { name: "t" } } as never, {} as never).edits ?? [];
    expect(edits.map((e) => e.path)).not.toContain(".neuron/org.json");
  });
  it("자리에 준 값이 있으면 그 값 통째로, apply는 .neuron/org.json 사본을 만든다", async () => {
    const value = { ...JSON.parse(JSON.stringify(raw)), name: "acme", registry: { ...raw.registry, scope: "@acme", url: "https://npm.acme.test/" } };
    g[slot] = { value, from: "NEURON_ORG(acme.json)" };
    vi.resetModules();
    const { ORG, ORG_FROM } = await import("./org");
    expect(ORG.name).toBe("acme");
    expect(ORG_FROM).toBe("NEURON_ORG(acme.json)");
    const { NEURON_REGISTRY, npmrcBlock } = await import("../setup/domain/update");
    expect(NEURON_REGISTRY!.name).toBe(`@acme/${PRODUCT}`);
    expect(npmrcBlock()).toContain("@acme:registry=https://npm.acme.test/");
    const { neuronModule } = await import("../setup/modules/neuron");
    const edit = (neuronModule.contribute!({ project: { name: "t" } } as never, {} as never).edits ?? []).find((e) => e.path === ".neuron/org.json");
    expect(edit).toBeDefined();
    expect(JSON.parse(edit!.next(null)!)).toEqual(value);
    const bare = (neuronModule.contribute!({ project: { name: "t" }, bare: true } as never, {} as never).edits ?? []).find((e) => e.path === ".neuron/org.json");
    expect(bare?.at).toBe("session");
  });
});
