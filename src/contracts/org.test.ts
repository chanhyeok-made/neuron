/** 조직 값의 모양 검사: 꾸러미의 값은 맞고, 칸이 빠지거나 모양이 틀리면 그 칸을 짚어 멈춘다 @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 */
import { describe, expect, it } from "vitest";
import raw from "../__fixtures__/example-org.json" with { type: "json" };
import { ORG, orgOf, orgProblems } from "./org";

type Loose = Record<string, any>;
const clone = () => JSON.parse(JSON.stringify(raw)) as Loose;

describe("조직 값", () => {
  it("조직 값 예는 모양이 맞고, 깐 값은 범위를 갖는다", () => {
    expect(orgProblems(raw)).toEqual([]);
    expect(ORG.registry!.scope).toMatch(/^@/);
  });
  it("객체가 아니면 한 줄로 멈춘다", () => {
    expect(orgProblems(null)).toEqual(["조직 값이 객체가 아니에요"]);
    expect(orgProblems([])).toEqual(["조직 값이 객체가 아니에요"]);
  });
  it.each([
    ["registry", (o: Loose) => { o.registry.scope = "acme"; }],
    ["registry", (o: Loose) => { o.registry.url = "npm.example"; }],
    ["registry", (o: Loose) => { o.registry.launch = { name: "@other/neuron-x", since: "0.1.0" }; }],
    ["registry", (o: Loose) => { o.registry.launch = { name: `${o.registry.scope}/neuron-x`, since: "latest" }; }],
    ["repo", (o: Loose) => { o.repo = "no-slash"; }],
    ["app", (o: Loose) => { o.app.actor = "350840059"; }],
    ["people", (o: Loose) => { delete o.people.approver; }],
    ["phone", (o: Loose) => { o.phone.owner = "짧은번호"; }],
    ["metrics", (o: Loose) => { o.metrics.key = ""; }],
    ["neuron", (o: Loose) => { o.neuron.url = "neuron.example"; }],
    ["neuron", (o: Loose) => { delete o.neuron.aud; }],
    ["home", (o: Loose) => { o.home.meta.doc = 1; }],
    ["home", (o: Loose) => { o.home.principles[0].topic = 1; }],
    ["home", (o: Loose) => { delete o.home.projects; }],
    ["home.rules", (o: Loose) => { o.home.rules = [{ topic: "../outside", doc: "rules", owner: "o" }]; }],
    ["home.rules", (o: Loose) => { o.home.rules = [{ topic: "team-rules", doc: "rules" }]; }],
  ])("%s 칸이 틀리면 그 칸만 짚는다", (field, spoil) => {
    const o = clone();
    spoil(o);
    expect(orgProblems(o)).toEqual([`${field}가 없거나 모양이 틀렸어요`]);
  });
  it("걷은 phone.url이 남은 옛 조직 값은 칸을 빼라고 짚는다(전화망 주소는 실행 곳의 설정에서)", () => {
    const o = clone();
    o.phone.url = "https://phone.example";
    expect(orgProblems(o)).toEqual([expect.stringContaining("phone.url은 걷은 칸이에요")]);
  });
  // @intent principle:code.checked-at-boundary@1
  it.each([
    ["topic", { topic: "existing", doc: "rules-now" }],
    ["doc", { topic: "team-rules", doc: "source-now" }],
  ])("조직 원천의 %s가 다른 원천과 겹치면 경계에서 거절한다", (_case, rule) => {
    for (const layer of ["meta", "principles", "rules"] as const) {
      const o = clone();
      const source = { topic: "existing", doc: "source-now", owner: "team-owner" };
      o.home.rules = [{ owner: "team-owner", ...rule }];
      if (layer === "meta") o.home.meta = source;
      else o.home[layer].unshift(source);
      expect(orgProblems(o), layer).toEqual([`home.rules ${rule.topic}: 조직 원천의 주제나 문서가 겹쳐요`]);
    }
  });
  it("핵심만 쓰는 조직은 app·phone·metrics를 비운다(없는 칸): 모양이 맞다. 있으면 모양을 본다", () => {
    const o = clone();
    delete o.app; delete o.phone; delete o.metrics;
    expect(orgProblems(o)).toEqual([]);
    o.metrics = null;
    expect(orgProblems(o)).toEqual(["metrics가 없거나 모양이 틀렸어요"]);
  });
  it("옛 재기 칸 이름(0.383.0 앞)만 준 값은 같은 뜻으로 받아 metrics로 읽는다. 둘 다 있으면 하나만 두라고 멈춘다", () => {
    // @until 2026-12-31 옛 칸 이름 받기를 걷을 때 이 시험도 걷는다
    const o = clone();
    const sink = o.metrics;
    delete o.metrics;
    o.tracer = sink;
    expect(orgProblems(o)).toEqual([]);
    expect(orgOf(o).metrics).toEqual(sink);
    expect(orgOf(o)).not.toHaveProperty("tracer");
    o.metrics = sink;
    expect(orgProblems(o)).toEqual([expect.stringContaining("metrics와 옛 칸 tracer가 같이 있어요")]);
    o.tracer = { host: "x" };
    expect(orgProblems(o)).toContain("tracer가 없거나 모양이 틀렸어요");
  });
  it("옛 일하는 법 칸 tools(한 줄, 0.400.0 앞)만 준 값은 한 줄짜리 ways로 읽는다. 둘 다 있으면 하나만 두라고 멈춘다", () => {
    // @until 2027-01-31 옛 칸 이름 받기를 걷을 때 이 시험도 걷는다
    const o = clone();
    delete o.ways;
    o.tools = "도구 한 줄";
    expect(orgProblems(o)).toEqual([]);
    expect(orgOf(o).ways).toEqual(["도구 한 줄"]);
    expect(orgOf(o)).not.toHaveProperty("tools");
    o.ways = ["둘째 줄"];
    expect(orgProblems(o)).toEqual([expect.stringContaining("ways와 옛 칸 tools가 같이 있어요")]);
    delete o.tools;
    o.ways = ["", "x"];
    expect(orgProblems(o)).toEqual(["ways가 없거나 모양이 틀렸어요"]);
  });
  it("무거운 일 문(macDesk)은 비울 수 있고, 있으면 셸에 그대로 실려도 되는 글자만 받는다", () => {
    const o = clone();
    delete o.macDesk;
    expect(orgProblems(o)).toEqual([]);
    for (const macDesk of [{ dir: "/a/$(id)", held: "HELD" }, { dir: "desk", held: "HELD" }, { dir: "/a", held: "held; id" }]) expect(orgProblems({ ...o, macDesk })).toEqual(["macDesk가 없거나 모양이 틀렸어요"]);
  });
  it("세션 표 모양(standIn)은 비울 수 있고, 있으면 정규식으로 읽혀야 한다", () => {
    const o = clone();
    delete o.standIn;
    expect(orgProblems(o)).toEqual([]);
    o.standIn = "mbd_[";
    expect(orgProblems(o)).toEqual(["standIn가 없거나 모양이 틀렸어요"]);
  });
  it("틀린 값은 짐작하지 않고 값이 온 곳을 가리켜 멈춘다", () => {
    const o = clone();
    delete (o as { people?: unknown }).people;
    expect(() => orgOf(o, "DNA_ORG(acme.json)")).toThrow(/DNA_ORG\(acme\.json\).*people/);
    expect(() => orgOf(o)).toThrow(/입구가 준 기본값.*people/);
  });
  it("레지스트리·저장소가 없는 조직(받은 꾸러미 폴더로만 돈다)도 맞는 값이다: 있으면 모양을 본다(조정 대화 6480ba3499862d705631 차례 1의 16)", () => {
    const o = clone();
    delete o.registry;
    delete o.repo;
    expect(orgProblems(o)).toEqual([]);
    o.registry = { scope: "no-at" } as never;
    expect(orgProblems(o)).toEqual(["registry가 없거나 모양이 틀렸어요"]);
  });
});
