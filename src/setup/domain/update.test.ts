import { describe, expect, it } from "vitest";
import { DNA_PACKAGE, FORMER_PRODUCT, PRODUCT } from "../../contracts/dna-package";
import { ORG } from "../../contracts/org";
import { installsOf, NPMRC_END, npmrcBlock, missingDna, saveFlag, specOf, staleDna, withNpmrc } from "./update";

const pkg = (field: string, spec: string) => JSON.stringify({ [field]: { [DNA_PACKAGE]: spec } });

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
    expect(once.split("\n").filter((l) => l === NPMRC_END)).toHaveLength(1);
  });
});

describe("staleDna", () => {
  const pin = (spec: string, field = "devDependencies") => JSON.stringify({ [field]: { [DNA_PACKAGE]: spec } });
  it("깔린 판이 기본 가지가 건 판보다 낮으면 둘을 돌려준다", () => {
    expect(staleDna("0.74.0", pin("npm:@acme/dna@0.97.0"))).toEqual({ have: "0.74.0", want: "0.97.0" });
    expect(staleDna("0.9.9", pin("github:acme-org/acme-dna#v0.10.0", "dependencies"))).toEqual({ have: "0.9.9", want: "0.10.0" });
  });
  it("같거나 높거나 판으로 못 읽으면 null", () => {
    expect(staleDna("0.97.0", pin("npm:@acme/dna@^0.97.0"))).toBeNull();
    expect(staleDna("1.0.0", pin("npm:@acme/dna@0.97.0"))).toBeNull();
    expect(staleDna(null, pin("npm:@acme/dna@0.97.0"))).toBeNull();
    expect(staleDna("0.74.0", pin("file:"))).toBeNull();
    expect(staleDna("0.74.0", "{}")).toBeNull();
    expect(staleDna("0.74.0", null)).toBeNull();
  });
});

describe("missingDna", () => {
  const pkg = (spec?: string) => JSON.stringify({ devDependencies: spec ? { [DNA_PACKAGE]: spec } : { vitest: "1" } });
  it("걸었는데 깔리지 않았으면 건 판(2026-11-06 클라우드 스레드: node_modules가 없어 npx dna가 안 돌았다)", () => {
    expect(missingDna(null, pkg("npm:@acme/dna@0.99.0"))).toBe("0.99.0");
  });
  it("깔렸거나, 걸지 않았거나(dna 자신), package.json이 없으면 null", () => {
    expect(missingDna("0.99.0", pkg("npm:@acme/dna@0.99.0"))).toBeNull();
    expect(missingDna(null, pkg())).toBeNull();
    expect(missingDna(null, null)).toBeNull();
  });
});

describe("installsOf: 맞출 때 올리는 꾸러미(옛 제품 이름은 새 이름의 별칭으로)", () => {
  const S = ORG.registry!.scope;
  it("옛 이름으로 건 의존성은 같은 이름에 새 꾸러미를 별칭으로 걸고, 선언이 가져오는 지금 이름을 같은 칸에 더한다: 손으로 쓴 가져오기는 그대로 돌고 받는 꾸러미는 새 이름이다", () => {
    const old = JSON.stringify({ dependencies: { [DNA_PACKAGE]: `npm:${S}/${FORMER_PRODUCT}@0.3.3`, [`${S}/${FORMER_PRODUCT}-core`]: "0.3.3", react: "19.0.0" }, devDependencies: { [`${S}/${FORMER_PRODUCT}-tools`]: "0.3.3" } });
    expect(installsOf(old, "v0.4.0")).toEqual([
      ["--save-prod", "--save-exact", `${DNA_PACKAGE}@npm:${S}/${PRODUCT}@0.4.0`, `${S}/${FORMER_PRODUCT}-core@npm:${S}/${PRODUCT}-core@0.4.0`, `${S}/${PRODUCT}@0.4.0`],
      ["--save-dev", "--save-exact", `${S}/${FORMER_PRODUCT}-tools@npm:${S}/${PRODUCT}-tools@0.4.0`],
    ]);
  });
  it("지금 이름을 이미 건 자리, 옛 이름이 자리 원본(file:)뿐인 자리는 더하지 않는다", () => {
    const both = JSON.stringify({ devDependencies: { [DNA_PACKAGE]: `npm:${S}/${PRODUCT}@0.3.3`, [`${S}/${PRODUCT}`]: "0.3.3" } });
    expect(installsOf(both, "v0.4.0")).toEqual([["--save-dev", "--save-exact", `${DNA_PACKAGE}@npm:${S}/${PRODUCT}@0.4.0`, `${S}/${PRODUCT}@0.4.0`]]);
    expect(installsOf(JSON.stringify({ devDependencies: { [DNA_PACKAGE]: "file:" } }), "v0.4.0")).toEqual([]);
  });
  it("새 이름으로 건 것은 제 이름 그대로, 자리의 원본(file:)은 건드리지 않는다", () => {
    const now = JSON.stringify({ dependencies: { [`${S}/${PRODUCT}-core`]: "0.3.3", [`${S}/${PRODUCT}-tools`]: "file:../tools" } });
    expect(installsOf(now, "v0.4.0")).toEqual([["--save-prod", "--save-exact", `${S}/${PRODUCT}-core@0.4.0`]]);
  });
});
