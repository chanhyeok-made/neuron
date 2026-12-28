/** 조직 원천을 받는 저장소의 읽기·쓰기 경계. @intent principle:meta.layers@4 principle:meta.one-source@3 */
import { describe, expect, it, vi } from "vitest";
import type { NeuronConfig } from "../domain/config";
import { snapshotOf } from "../../intent/format";
import { checkIntents } from "../use-cases/intent";
import { keyWants } from "../domain/key-shape";
import { neuronPlacesOf, docsOf, editableOf, intentModule, isGlobalPrinciple, layerOfTopic, META_DOC } from "./intent";
import { propose, proposalsReadGate } from "../use-cases/propose";

vi.mock("../../contracts/org", async (original) => {
  const m = await original<typeof import("../../contracts/org")>();
  return { ...m, ORG: m.orgOf({ ...m.ORG, home: { ...m.ORG.home, rules: [{ topic: "team-rules", doc: "team-source", owner: "team-owner" }] } }) };
});

const config = (): NeuronConfig => ({ project: { name: "consumer" }, intent: { source: { origin: "https://source.example", docPath: "/docs/{id}", header: "key", keyEnv: "KEY" }, dir: ".dna/intents", docs: [], code: { roots: ["src"], test: "test" } } });
const body = "## 공용 작업 규칙\n`rule:team.review` · 판 1\n\n결과와 근거를 함께 남겨요.\n";

describe("조직 규칙", () => {
  // 걸음 4.5 빼기 줄: 한 자리만 조직 규칙 하나를 판을 올리지 않고 뺀다(대화 63f5be317c5ed412f6fe 차례 125)
  it("빼기 줄의 조직 규칙은 그 자리의 조직 규칙 절에서 빠지고 까닭이 한 줄 남으며, 없는 id는 알리고, 빼기가 없으면 글이 그대로다", () => {
    const two = `## 규칙\n\n### 공용 작업 규칙\n\`rule:team.review\` · 판 1\n\n결과와 근거를 함께 남겨요.\n\n### 둘째 규칙\n\`rule:team.effort\` · 판 1\n\nhigh를 쓰지 않아요.\n`;
    const facts = { secrets: {}, docs: {}, docErrors: {}, bundled: { "intents/team-rules.md": snapshotOf("team-source", 1, two) }, files: {} } as never;
    const org = (c: NeuronConfig) => { const r = intentModule.contribute(c, facts); return { body: r.setup!.sections!.find((x) => x.id === "org-rules-team-rules")!.body, needs: (r.needs ?? []).map((n) => n.say) }; };
    const plain = org(config());
    expect(plain.body).toContain("high를 쓰지 않아요.");
    const c = config();
    c.intent!.excludes = [{ id: "rule:team.effort", why: "깊은 분석만 하는 자리" }, { id: "rule:team.none", why: "x" }];
    const out = org(c);
    expect(out.body).not.toContain("high를 쓰지 않아요.");
    expect(out.body).not.toContain("rule:team.effort` · 판");
    expect(out.body).toContain("결과와 근거를 함께 남겨요.");
    expect(out.body).toContain("- 이 자리에서 뺀 조직 규칙: `rule:team.effort` (깊은 분석만 하는 자리)");
    expect(out.needs).toContainEqual(expect.stringContaining("rule:team.none는 이 자리의 조직 규칙에 없어요"));
    expect(plain.needs.join()).not.toContain("빼기");
  });

  it("조직 규칙 문서의 머리말은 사본에만 남기고, 지시 글에는 고치는 길 한 줄(주인이면 명령, 아니면 부탁할 주인)을 싣는다", () => {
    const facts = { secrets: {}, docs: {}, docErrors: {}, bundled: { "intents/team-rules.md": snapshotOf("team-source", 1, `이 문서를 두는 까닭이에요.\n\n${body}`) }, files: {} } as never;
    const bodyOf = (r: ReturnType<typeof intentModule.contribute>) => r.setup!.sections!.find((x) => x.id === "org-rules-team-rules")!.body;
    const rule = "### 공용 작업 규칙\n`rule:team.review` · 판 1\n\n결과와 근거를 함께 남겨요.";
    const r = intentModule.contribute(config(), facts);
    expect(bodyOf(r)).toBe(`조직 규칙은 이 저장소에서 바꾸지 않고 주인(team-owner)에게 부탁해요.\n\n${rule}`);
    expect(r.edits!.find((e) => e.path === ".dna/intents/team-rules.md")!.next(null)).toContain("이 문서를 두는 까닭이에요.");
    const owner = config();
    owner.project.name = "team-owner";
    owner.intent!.owns = ["team-rules"];
    expect(bodyOf(intentModule.contribute(owner, facts))).toBe(`조직 규칙은 이 저장소가 주인이에요. \`node .neuron/neuron.mjs intent edit <id>\`로만 바꿔요.\n\n${rule}`);
  });

  it("선언 없는 소비 저장소도 꾸러미 사본을 조직 규칙으로 싣고, 코드 구현을 요구하지 않는다", () => {
    const c = config();
    const snapshot = snapshotOf("team-source", 1, body);
    const f = { secrets: {}, docs: {}, docErrors: {}, bundled: { "intents/team-rules.md": snapshot }, files: {} } as never;
    const result = intentModule.contribute(c, f);
    expect(docsOf(c.intent!)).toContainEqual({ topic: "team-rules", doc: "team-source" });
    expect(layerOfTopic(c.intent!, "team-rules")).toBe("org-rule");
    expect(result.setup!.sections).toContainEqual(expect.objectContaining({ title: "조직 규칙: team-rules (판 1)", body: expect.stringContaining("결과와 근거를 함께 남겨요."), scope: "global" }));
    const copy = result.edits!.find((e) => e.path === ".dna/intents/team-rules.md")!;
    const files = { read: (path: string) => path === copy.path ? copy.next(null) : null, list: (dir: string) => dir === ".dna/intents" ? [copy.path] : [], write() {}, remove() {} };
    expect(checkIntents(c.intent!, files).findings.filter((f) => f.code === "no-impl" || f.code === "no-test")).toEqual([]);
  });

  it("소비자는 조직 원천을 고치지 못하고, 조직 값이 정한 주인만 소유 선언으로 기존 변경 경로를 쓴다", () => {
    const c = config();
    expect(editableOf(c.intent!)).toEqual([]);
    c.intent!.owns = ["team-rules"];
    expect(intentModule.problems!(c, {} as never)).toEqual(["intent.owns team-rules: 조직 규칙의 주인은 team-owner예요(조직 값 home.rules). 다른 프로젝트는 읽기만 하고 바꿀 일은 주인에게 부탁해요"]);
    c.project.name = "team-owner";
    expect(intentModule.problems!(c, {} as never)).toEqual([]);
    expect(editableOf(c.intent!)).toEqual([{ topic: "team-rules", doc: "team-source" }]);
    expect(isGlobalPrinciple("team-source")).toBe(false);
  });

  // @intent principle:meta.one-project@3
  it("소비 키는 조직 원천 문서를 문서 하나 읽기로만 바라고, 소유 선언이 있어도 그 문서 쓰기를 바라지 않는다", () => {
    const places = neuronPlacesOf(undefined);
    expect(places.orgRules).toEqual(["team-source"]);
    expect(places.globals).not.toContain("team-source");
    for (const space of ["consumer-space", "owner-space"]) {
      expect(keyWants({ space, dna: places }).filter((w) => w.ref === "team-source")).toEqual([{ ref: "team-source", name: "조직 규칙", can: ["read"], doc: true, within: places.space }]);
    }
  });

  // 조직 규칙의 주인은 메타·전역 원칙의 주인이 아니다: 제안을 내고, 제안함은 못 읽는다(검토 대화 efaf4f63d028aebc423a 차례 12)
  it("조직 규칙만 가진 주인은 제안을 낼 수 있고 제안함 읽기 문에서는 막힌다", async () => {
    const c = config();
    c.project.name = "team-owner";
    c.intent!.owns = ["team-rules"];
    const sent: unknown[] = [];
    const r = await propose({ send: async (_, p) => { sent.push(p); return { ok: true, id: "new" }; } }, { title: "t", repo: "acme/team", link: "https://example.com/1" }, c.intent!);
    expect(r).toMatchObject({ ok: true, id: "new" });
    expect(r.held).toBeUndefined();
    expect(sent.length).toBe(1);
    expect(proposalsReadGate(c.intent!)).toContain("주인(neuron)만");
    const sections = intentModule.contribute(c, { secrets: {}, docs: {}, docErrors: {}, bundled: { "intents/team-rules.md": snapshotOf("team-source", 1, body) }, files: {} } as never).setup!.sections;
    expect(sections!.find((x) => x.id === "intent")!.body).toContain("propose");
  });

  it("꾸러미(메타의 주인)가 조직 규칙 사본을 싣고, dna가 아닌 주인 저장소에는 꾸러미 사본을 쓰지 않는다", () => {
    const facts = { secrets: {}, docs: { "team-source": { revision: 2, body } }, docErrors: {}, bundled: {}, files: {} } as never;
    const copies = (c: NeuronConfig) => intentModule.contribute(c, facts).edits!.filter((e) => e.what.startsWith("꾸러미 사본")).map((e) => e.path);
    const owner = config();
    owner.project.name = "team-owner";
    owner.intent!.owns = ["team-rules"];
    expect(copies(owner)).toEqual([]);
    const pkg = config();
    pkg.project.name = "dna";
    pkg.intent!.owns = [META_DOC.topic];
    expect(copies(pkg)).toContain("intents/team-rules.md");
  });

  it("프로젝트가 조직 주제나 문서를 덮어쓰는 선언은 거절한다", () => {
    const c = config();
    c.intent!.docs = [{ topic: "team-rules", doc: "project-source", layer: "rule" }];
    expect(intentModule.problems!(c, {} as never)).toContain("intent.docs team-rules: 조직 규칙은 조직 값 home.rules에서 한 번 선언해요");
  });
});
