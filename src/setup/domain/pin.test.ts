/** neuron 판: 고정한 판(NEURON_VERSION) 읽기와 의존성 판 @intent principle:data.fail-loudly@1 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILT_COMMIT_FIELD, builtCommitOf, exactVersionOf, launchPackageOf, manifestVersion, readVersion, UNKNOWN_COMMIT } from "./pin";

describe("고정한 판(NEURON_VERSION)", () => {
  it("받을 이름: 이름을 바꾸기 전 판이면 옛 이름, 바꾼 판부터와 최신 판은 지금 이름, 바꾼 적이 없으면 늘 지금 이름", () => {
    const before = [{ version: "0.430.0", name: "@o/old" }];
    const of = (v: string | undefined) => launchPackageOf(v, "@o/new", before);
    expect([of("0.416.0"), of("0.429.99"), of("0.99.0"), of("0.430.0"), of("0.430.0-rc.1"), of("0.430.1"), of("1.0.0"), of(undefined)])
      .toEqual(["@o/old", "@o/old", "@o/old", "@o/new", "@o/new", "@o/new", "@o/new", "@o/new"]);
    expect(launchPackageOf("0.1.0", "@o/new", [])).toBe("@o/new");
  });
  it("받을 이름: 이름을 두 번 바꿨으면 판마다 그때 이름(제품 이름 바꾸기 뒤 받는 이름 떼기)", () => {
    const before = [{ version: "0.430.0", name: "@o/dna" }, { version: "0.475.0", name: "@o/neuron" }];
    const of = (v: string | undefined) => launchPackageOf(v, "@o/neuron-o", before);
    expect([of("0.416.0"), of("0.430.0"), of("0.474.1"), of("0.475.0"), of("0.476.0"), of(undefined)])
      .toEqual(["@o/dna", "@o/neuron", "@o/neuron", "@o/neuron-o", "@o/neuron-o", "@o/neuron-o"]);
  });
  it("없으면 최신 판, 판이면 그 판", () => {
    expect(readVersion(undefined)).toEqual({});
    expect(readVersion(" ")).toEqual({});
    expect(readVersion("0.124.0")).toEqual({ version: "0.124.0" });
    expect(readVersion("1.0.0-rc.1")).toEqual({ version: "1.0.0-rc.1" });
  });
  it("판 모양이 아니면 짐작하지 않고 까닭을 준다", () => {
    for (const v of ["latest", "^0.1.0", "0.1"]) expect(readVersion(v)).toMatchObject({ error: expect.stringContaining("판(X.Y.Z)") });
  });
  it("꾸러미 자신의 판", () => {
    expect(manifestVersion(JSON.stringify({ version: "0.124.0" }))).toBe("0.124.0");
    expect(manifestVersion(null)).toBeNull();
    expect(manifestVersion("{}")).toBeNull();
  });
  it("꾸러미가 지어진 커밋: sha 40자만, 없거나 다르면 짐작하지 않고 unknown", () => {
    const sha = "dc1a59e".padEnd(40, "0");
    expect(builtCommitOf(JSON.stringify({ version: "0.336.0", [BUILT_COMMIT_FIELD]: sha }))).toBe(sha);
    for (const t of [null, "{}", "not json", JSON.stringify({ [BUILT_COMMIT_FIELD]: "dc1a59e" }), JSON.stringify({ [BUILT_COMMIT_FIELD]: 1 })]) expect(builtCommitOf(t)).toBe(UNKNOWN_COMMIT);
  });
});

describe("의존성 판", () => {
  it("정확히 고정한 모양만 판으로 읽는다", () => {
    expect(exactVersionOf("npm:@acme/dna@0.124.0")).toBe("0.124.0");
    expect(exactVersionOf("npm:acme-dna@0.124.0")).toBe("0.124.0");
    expect(exactVersionOf("0.124.0")).toBe("0.124.0");
    for (const s of ["^0.124.0", "~0.124.0", "npm:@acme/dna@^0.124.0", "latest", "github:acme-org/acme-dna#v0.40.0"]) expect(exactVersionOf(s)).toBeNull();
  });
});
