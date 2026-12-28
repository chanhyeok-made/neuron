import { describe, expect, it } from "vitest";
import { PRODUCT } from "../../contracts/neuron-package";
import { ORG } from "../../contracts/org";
import { DECLARATION_IMPORT, LAUNCH_PACKAGE } from "./pin";
import { installsOf, NPMRC_END, npmrcBlock, missingNeuron, saveFlag, specOf, staleNeuron, withNpmrc } from "./update";

const pkg = (field: string, spec: string) => JSON.stringify({ [field]: { [DECLARATION_IMPORT]: spec } });

describe("dna 판 올리기(pull)", () => {
  it(".npmrc의 dna 구간: 레지스트리 주소와 토큰 환경 변수(npm 10이 푸는 ${…} 모양), 다른 줄은 그대로 두고 여러 번 세워도 같다", () => {
    const block = npmrcBlock();
    expect(block).toContain(`${ORG.registry!.scope}:registry=${ORG.registry!.url}`);
    expect(block).toContain(`${ORG.registry!.url.replace(/^https?:/, "")}:_authToken=\${${ORG.registry!.tokenEnv}}`);
    expect(block).not.toContain("?}");
    expect(withNpmrc(null)).toBe(`${block}\n`);
    const mine = "engine-strict=true\n";
    const once = withNpmrc(mine);
    expect(once).toBe(`engine-strict=true\n${block}\n`);
    expect(withNpmrc(once)).toBe(once);
    const stale = once.replace(new URL(ORG.registry!.url).host, "old.example");
    expect(withNpmrc(stale)).toBe(once);
    expect(withNpmrc(stale.replaceAll("# dna:registry", "# neuron:registry"))).toBe(once);
    expect(once.split("\n").filter((l) => l === NPMRC_END)).toHaveLength(1);
  });
});

describe("staleNeuron", () => {
  const pin = (spec: string, field = "devDependencies") => JSON.stringify({ [field]: { [DECLARATION_IMPORT]: spec } });
  it("깔린 판이 기본 가지가 건 판보다 낮으면 둘을 돌려준다", () => {
    expect(staleNeuron("0.74.0", pin("npm:@acme/dna@0.97.0"))).toEqual({ have: "0.74.0", want: "0.97.0" });
    expect(staleNeuron("0.9.9", pin("github:acme-org/acme-dna#v0.10.0", "dependencies"))).toEqual({ have: "0.9.9", want: "0.10.0" });
  });
  it("같거나 높거나 판으로 못 읽으면 null", () => {
    expect(staleNeuron("0.97.0", pin("npm:@acme/dna@^0.97.0"))).toBeNull();
    expect(staleNeuron("1.0.0", pin("npm:@acme/dna@0.97.0"))).toBeNull();
    expect(staleNeuron(null, pin("npm:@acme/dna@0.97.0"))).toBeNull();
    expect(staleNeuron("0.74.0", pin("file:"))).toBeNull();
    expect(staleNeuron("0.74.0", "{}")).toBeNull();
    expect(staleNeuron("0.74.0", null)).toBeNull();
  });
});

describe("missingNeuron", () => {
  const pkg = (spec?: string) => JSON.stringify({ devDependencies: spec ? { [DECLARATION_IMPORT]: spec } : { vitest: "1" } });
  it("걸었는데 깔리지 않았으면 건 판(2026-11-06 클라우드 스레드: node_modules가 없어 npx dna가 안 돌았다)", () => {
    expect(missingNeuron(null, pkg("npm:@acme/dna@0.99.0"))).toBe("0.99.0");
  });
  it("깔렸거나, 걸지 않았거나(dna 자신), package.json이 없으면 null", () => {
    expect(missingNeuron("0.99.0", pkg("npm:@acme/dna@0.99.0"))).toBeNull();
    expect(missingNeuron(null, pkg())).toBeNull();
    expect(missingNeuron(null, null)).toBeNull();
  });
});

describe("installsOf: 맞출 때 올리는 꾸러미", () => {
  const S = ORG.registry!.scope;
  it("선언이 가져오는 이름이 받는 꾸러미 이름과 같으면 별칭 없이 걸고, 모르는 이름은 건드리지 않는다", () => {
    const held = JSON.stringify({ dependencies: { react: "19.0.0", [`${S}/other`]: "0.3.3" }, devDependencies: { [DECLARATION_IMPORT]: "0.3.3" } });
    expect(installsOf(held, "v0.4.0")).toEqual([["--save-dev", "--save-exact", `${DECLARATION_IMPORT}@0.4.0`]]);
  });
  it("따로 내는 꾸러미는 제 이름 그대로, 자리의 원본(file:)은 건드리지 않는다", () => {
    const now = JSON.stringify({ dependencies: { [`${S}/${PRODUCT}-core`]: "0.3.3", [`${S}/${PRODUCT}-tools`]: "file:../tools" } });
    expect(installsOf(now, "v0.4.0")).toEqual([["--save-prod", "--save-exact", `${S}/${PRODUCT}-core@0.4.0`]]);
  });
});
