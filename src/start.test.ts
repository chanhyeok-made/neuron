/**
 * start의 레지스트리 판정: npx @<범위>/<제품>으로 돌면 조직 값에 공개 npm을 넣는다(넣지 않으면 세운 자리의 실행기가 NEURON_PACKAGE_DIR을 달라고 멈춘다).
 * 받은 폴더 길은 공개 README 시험(src/our/readme-path.e2e.test.ts)이 덮는다
 * @intent rule:neuron.one-click@1
 */
import { describe, expect, it } from "vitest";
import { startAnswerOf, startArgsOf, startRegistryOf } from "./start";

describe("start", () => {
  it("범위 있는 꾸러미로 돌면 공개 npm, 받은 폴더나 범위 없는 이름이면 없음", () => {
    expect(startRegistryOf("@acme/neuron", undefined)).toEqual({ scope: "@acme", url: "https://registry.npmjs.org/", downloadHost: "registry.npmjs.org", tokenEnv: "NEURON_NPM_TOKEN", readVault: "none" });
    expect(startRegistryOf("@acme/neuron", "/x/dna")).toBeUndefined();
    expect(startRegistryOf("neuron", undefined)).toBeUndefined();
  });
  it("--json 한 줄의 칸 이름은 붙여 넣어 칸을 채우는 쪽의 계약이다", () => {
    const source = { kind: "file", origin: "/h/.neuron/acme/home" };
    expect(startAnswerOf("/h/.neuron/acme/org.json", source, { dir: "/h/.neuron/acme/work", id: "p1" }, "@acme/neuron", "https://registry.npmjs.org/"))
      .toEqual({ ok: true, org: "/h/.neuron/acme/org.json", source: { kind: "file", origin: "/h/.neuron/acme/home" }, project: { dir: "/h/.neuron/acme/work", id: "p1" }, package: "@acme/neuron", registry: "https://registry.npmjs.org/" });
    expect(startAnswerOf("/o.json", source, { dir: "/w", id: "p1" }, "@acme/neuron", undefined)).toEqual({ ok: true, org: "/o.json", source, project: { dir: "/w", id: "p1" } });
  });
  it("값을 받는 옵션의 값은 이름이 아니다", () => {
    expect(startArgsOf(["start", "--notion", "https://notion.so/x", "acme", "--json"])).toEqual({ name: "acme", json: true, notion: "https://notion.so/x", at: undefined });
  });
});
