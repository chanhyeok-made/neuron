/** 켠 묶음을 지시 글 절로: 전문은 작은 묶음부터 상한까지, 넘친 묶음은 통째로 제목만, 이미 실린 의도는 겹치지 않는다 */
import { describe, expect, it } from "vitest";
import { NEURON_CLI } from "../../contracts/cli";
import { PACKS_FULL_MAX } from "../../contracts/pack-load";
import type { IntentPack } from "./config";
import { PACKS_LIST_MAX, packSection, packView } from "./pack-section";

const item = (id: string, text = "글", sort: "principle" | "guide" | "memory" = "guide") => ({ id, sort, line: `제목 ${id}`, text });
const pack = (id: string, items: IntentPack["items"], more: Partial<IntentPack> = {}): IntentPack => ({ id, line: `묶음 ${id}`, read: "always", version: 3, items, ...more });
const draw = (packs: IntentPack[], already: string[] = []) => packSection({ packs, already: new Set(already) });

describe("packSection", () => {
  it("묶음마다 이름·버전 아래 전문을 싣고, 글이 없는 기억은 한 줄로 싣는다", () => {
    const r = draw([pack("a", [item("rule:x"), { ...item("0123456789abcdef", "", "memory"), line: "한 줄 기억" }])]);
    expect(r.body).toContain("### 묶음 a (버전 3)\n\n#### 제목 rule:x\n`rule:x`\n\n글\n\n- 한 줄 기억 `01234567`");
    expect(r.loads).toEqual([{ id: "a", line: "묶음 a", version: 3, how: "full", items: 2, same: 0 }]);
  });
  it("읽는 법을 모르는 묶음은 짧아도 까닭과 제목만 싣고, 다른 묶음의 전문은 남는다", () => {
    const r = draw([pack("new", [item("rule:n", "숨은 글")], { read: "unknown" }), pack("a", [item("rule:a", "보일 글")])]);
    expect(r.loads.map((l) => [l.id, l.how])).toEqual([["a", "full"], ["new", "index"]]);
    expect(r.body).toContain("읽는 법을 이 판의 neuron이 몰라 제목만 실었어요");
    expect(r.body).not.toContain("숨은 글");
    expect(r.body).toContain("보일 글");
  });
  it("상한을 넘으면 큰 묶음을 통째로 제목만 싣고, 작은 묶음의 전문은 남는다", () => {
    const big = "가".repeat(PACKS_FULL_MAX);
    const r = draw([pack("big", [item("rule:big", big), item("rule:tail", "꼬리글")]), pack("small", [item("rule:s", "작은 글")])]);
    expect(r.loads.map((l) => [l.id, l.how])).toEqual([["small", "full"], ["big", "index"]]);
    expect(r.body).toContain("작은 글");
    expect(r.body).not.toContain("꼬리글");
    expect(r.body).toContain("- 제목 rule:tail `rule:tail`");
    expect(r.body).toContain("neuron.mjs pack show big <항목 id>`");
  });
  it("필요할 때 찾기로 고른 묶음은 짧아도 제목만 싣고, 늘 읽기와 겹친 의도는 전문 쪽에 남는다", () => {
    const r = draw([pack("f", [item("rule:f", "찾을 글"), item("rule:both", "둘 다 든 글")], { read: "find" }), pack("a", [item("rule:both", "둘 다 든 글")])]);
    expect(r.loads.map((l) => [l.id, l.how, l.items, l.same])).toEqual([["a", "full", 1, 0], ["f", "find", 1, 1]]);
    expect(r.body).toContain("둘 다 든 글");
    expect(r.body).not.toContain("찾을 글");
    expect(r.body).toContain("- 제목 rule:f `rule:f`");
    expect(r.body).toContain("필요할 때 찾아 읽는 묶음이라 제목만 실었어요");
  });
  it("필요할 때 찾기 묶음은 전문 상한을 쓰지 않는다", () => {
    const r = draw([pack("f", [item("rule:f", "가".repeat(100))], { read: "find" }), pack("a", [item("rule:a", "나".repeat(PACKS_FULL_MAX - 100))])]);
    expect(r.loads.map((l) => [l.id, l.how])).toEqual([["a", "full"], ["f", "find"]]);
  });
  it("제목 목록도 상한이 있고, 싣지 못한 수와 보는 명령을 적는다", () => {
    const many = Array.from({ length: 400 }, (_, i) => item(`rule:${i}`, "글".repeat(50)));
    const r = draw([pack("m", many)]);
    expect(r.body.length).toBeLessThan(PACKS_LIST_MAX + 800);
    const listed = r.body.split("\n").filter((l) => l.startsWith("- ")).length;
    expect(listed).toBeGreaterThan(0);
    expect(r.body).toContain(`${400 - listed}개 더 있어요: \`${NEURON_CLI} pack show m\``);
  });
  it("다른 절이 전문으로 실은 의도와 앞 묶음이 실은 의도는 다시 싣지 않고 수만 적는다", () => {
    const r = draw([pack("a", [item("rule:in"), item("rule:x", "한 번만")]), pack("b", [item("rule:x", "한 번만"), item("rule:y"), item("rule:z")])], ["rule:in"]);
    expect(r.body).not.toContain("rule:in");
    expect(r.body.split("한 번만")).toHaveLength(2);
    expect(r.loads.map((l) => [l.items, l.same])).toEqual([[1, 1], [2, 1]]);
  });
  it("못 읽은 묶음은 빠지지 않고 못 읽었다고 말한다", () => {
    const r = draw([pack("a", [], { missed: "503" })]);
    expect(r.body).toContain("이번에 글을 읽지 못해 싣지 않았어요(503)");
    expect(r.loads[0]!.how).toBe("missed");
  });
});

describe("packView", () => {
  const packs = [pack("a", [item("rule:one", "하나 글"), item("rule:only", "둘 글")])];
  it("id나 이름으로 묶음을, 앞자리로 항목 하나를 보인다", () => {
    expect(packView(packs, "묶음 a")).toMatchObject({ ok: true, text: expect.stringContaining("둘 글") });
    const r = packView(packs, "a", "rule:one");
    expect(r).toMatchObject({ ok: true, text: expect.stringContaining("하나 글") });
    expect(r).not.toMatchObject({ text: expect.stringContaining("둘 글") });
  });
  it("없거나 여럿이면 까닭을 준다", () => {
    expect(packView(packs, "z")).toMatchObject({ ok: false, error: expect.stringContaining("묶음 a a") });
    expect(packView(packs, "a", "rule:on")).toMatchObject({ ok: false, error: expect.stringContaining("rule:one, rule:only") });
    expect(packView(packs, "a", "rule:q")).toMatchObject({ ok: false });
  });
});
