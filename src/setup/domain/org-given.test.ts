/**
 * 조직 값 받기: 준 값(NEURON_ORG 경로·JSON 글, 루트의 .neuron/org.json)을 차례대로 고르고 통째로 쓴다. 틀리면 어디서 온 값의 어느 칸인지 사람이 읽을 글로 멈추고,
 * 주지 않으면 꾸러미 값 그대로다(꾸러미 값도 같은 검사를 지난다)
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import raw from "../../__fixtures__/example-org.json" with { type: "json" };
import { orgBoot, orgNote, orgSourceBad, orgValueProblems, PACKAGED_FROM } from "./org-given";
import { SOURCE_KINDS as K } from "../../__fixtures__/example-assembly";

type Loose = Record<string, any>;
const other = (): Loose => { const o = JSON.parse(JSON.stringify(raw)) as Loose; o.name = "acme"; o.registry.scope = "@acme"; o.registry.url = "https://npm.acme.test/"; return o; };
const none = () => null;

describe("orgBoot", () => {
  it("주지 않으면 꾸러미 값(none)", () => {
    expect(orgBoot({}, none, none, raw)).toEqual({ kind: "none" });
    expect(orgBoot({ NEURON_ORG: "  " }, none, none, raw)).toEqual({ kind: "none" });
  });
  it("NEURON_ORG의 JSON 글을 통째로 쓴다", () => {
    const r = orgBoot({ NEURON_ORG: JSON.stringify(other()) }, none, none, raw);
    expect(r).toMatchObject({ kind: "given", given: { from: "NEURON_ORG(JSON 글)", value: { name: "acme", registry: { scope: "@acme" } } } });
  });
  it("NEURON_ORG의 경로는 그 파일을 읽고, .neuron/org.json보다 먼저다", () => {
    const seen: string[] = [];
    const r = orgBoot({ NEURON_ORG: "org/acme.json" }, (p) => { seen.push(p); return JSON.stringify(other()); }, () => JSON.stringify(other()), raw);
    expect(seen).toEqual(["org/acme.json"]);
    expect(r).toMatchObject({ kind: "given", given: { from: "NEURON_ORG(org/acme.json)" } });
  });
  it("NEURON_ORG가 없으면 루트의 .neuron/org.json", () => {
    expect(orgBoot({}, none, () => JSON.stringify(other()), raw)).toMatchObject({ kind: "given", given: { from: ".neuron/org.json", value: { name: "acme" } } });
  });
  it("가리킨 파일이 없으면 꾸러미 값으로 돌아가지 않고 멈춘다", () => {
    const r = orgBoot({ NEURON_ORG: "nope.json" }, none, none, raw);
    expect(r.kind).toBe("bad");
    expect(r.kind === "bad" && r.message).toContain("nope.json 파일이 없어요");
  });
  it("JSON이 아니면 멈춘다", () => {
    const r = orgBoot({}, none, () => "{ 깨진", raw);
    expect(r.kind === "bad" && r.message).toMatch(/^neuron 조직 값\(\.neuron\/org\.json\)이 틀렸어요:\n- JSON으로 읽지 못했어요/);
  });
  it("꾸러미 값과 섞지 않는다: 빠진 칸은 그 칸을 짚어 멈춘다", () => {
    const o = other();
    delete o.people;
    const r = orgBoot({ NEURON_ORG: JSON.stringify(o) }, none, none, raw);
    expect(r.kind === "bad" && r.message).toContain("- people가 없거나 모양이 틀렸어요");
  });
  it("집 원천 선언(home.source)은 고르기에서 보지 않고, 문이 조립을 읽은 뒤 그 종류 표로 본다(orgSourceBad)", () => {
    const o = other();
    o.home.source = { kind: "없는종류", keyEnv: "K" };
    expect(orgBoot({ NEURON_ORG: JSON.stringify(o) }, none, none, raw).kind).toBe("given");
    expect(orgSourceBad(o, "NEURON_ORG(JSON 글)", K)).toContain("- home.source: ");
    expect(orgSourceBad(other(), "NEURON_ORG(JSON 글)", K)).toBeNull();
    expect(orgValueProblems({ ...other(), home: { ...other().home, source: { origin: "https://docs.example" } } }, K)).toEqual([]);
  });
  it("입구의 기본값이 null이면(틀만 받은 설치) 주지 않음은 unset이고, 준 값은 그대로 쓴다(선 자리여도 비교할 기본 조직이 없다)", () => {
    expect(orgBoot({}, none, none, null)).toEqual({ kind: "unset" });
    expect(orgBoot({}, none, none, null, () => true)).toEqual({ kind: "unset" });
    expect(orgBoot({ NEURON_ORG: JSON.stringify(other()) }, none, none, null, () => true)).toMatchObject({ kind: "given", given: { value: { name: "acme" } } });
    expect(orgBoot({}, none, () => JSON.stringify(other()), null)).toMatchObject({ kind: "given", given: { from: ".neuron/org.json" } });
  });
  it("꾸러미 값이 틀려도 쌓임 글 대신 꾸러미 파일을 짚어 멈춘다", () => {
    const r = orgBoot({}, none, none, { name: "x" });
    expect(r.kind === "bad" && r.message).toContain(PACKAGED_FROM);
  });
  describe("한 기기에서 두 조직: 셸에 남은 NEURON_ORG가 서 있는 조직을 조용히 바꾸지 않는다", () => {
    const acme = JSON.stringify(other());
    it("사본 없이 선 자리(꾸러미 값의 조직)에 다른 NEURON_ORG면 멈춘다", () => {
      const r = orgBoot({ NEURON_ORG: acme }, none, none, raw, () => true);
      expect(r.kind).toBe("bad");
      expect(r.kind === "bad" && r.message).toContain(`이 자리의 조직 값과 NEURON_ORG가 달라요(다른 칸: name, registry).\n- 이 자리: ${raw.name}(neuron 꾸러미 값)\n- 받은 값: acme(NEURON_ORG(JSON 글))`);
      expect(r.kind === "bad" && r.message).toContain("NEURON_ORG_CHANGE=1");
    });
    it("사본과 다른 NEURON_ORG면 멈추고, 같으면 돈다(칸 차례는 따지지 않는다)", () => {
      const ours = JSON.stringify(raw);
      expect(orgBoot({ NEURON_ORG: acme }, none, () => ours, raw).kind).toBe("bad");
      const shuffled = JSON.stringify(Object.fromEntries(Object.entries(other()).reverse()));
      expect(orgBoot({ NEURON_ORG: shuffled }, none, () => acme, raw).kind).toBe("given");
    });
    it("NEURON_ORG_CHANGE=1이면 바꾼다", () => {
      expect(orgBoot({ NEURON_ORG: acme, NEURON_ORG_CHANGE: "1" }, none, none, raw, () => true)).toMatchObject({ kind: "given", given: { value: { name: "acme" } } });
      expect(orgBoot({ NEURON_ORG: acme, NEURON_ORG_CHANGE: "1" }, none, () => JSON.stringify(raw), raw).kind).toBe("given");
    });
    it("아직 서지 않은 곳(init 전)이나 꾸러미 값과 같은 NEURON_ORG는 그대로 돈다", () => {
      expect(orgBoot({ NEURON_ORG: acme }, none, none, raw, () => false).kind).toBe("given");
      expect(orgBoot({ NEURON_ORG: JSON.stringify(raw) }, none, none, raw, () => true).kind).toBe("given");
    });
    it("어느 조직으로 도는지 한 줄", () => {
      expect(orgNote({ value: other() as never, from: ".neuron/org.json" })).toBe("neuron 조직 값: acme(.neuron/org.json)");
    });
  });
});
