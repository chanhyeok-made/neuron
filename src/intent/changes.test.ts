/** @intent rule:neuron.intent-changes@1 */
import { describe, expect, it } from "vitest";
import { approvalCopyOf, approvalOf, approvalRef, changeDrift, changeRow, entriesOfRows, intentPrint, planChange, seedEntries, type ChangeEntry, type SourceIntent } from "./changes";
import type { RowIntent } from "./rows";

const P = (over: Partial<RowIntent> = {}): RowIntent => ({ id: "principle:data.no-loss", kind: "principle", title: "데이터를 잃지 않는다", rev: 1, text: "다 쌓는다", links: [], ...over });
const R = (over: Partial<RowIntent> = {}): RowIntent => ({ id: "rule:dna.x", kind: "rule", title: "규칙 x", rev: 2, text: "글", links: [], ...over });
const at = (x: RowIntent, doc = "rules"): SourceIntent => ({ ...x, doc, topic: doc === "global" ? "principles-data" : "dna", rowId: `row-${x.id}`, revision: 5 });
const logged = (x: RowIntent, doc = "rules", op: ChangeEntry["op"] = "seed"): ChangeEntry => ({ intent: x.id, op, rev: x.rev, print: intentPrint(x), doc, why: "처음" });
const isGlobal = (d: string) => d === "global";
const approved = { ref: "039eba465bc1e0b9b98b#12", ask: "무엇을: principle:data.no-loss 판 올리기", by: "가람", at: "2026-11-13T00:00:00Z" };

describe("지문", () => {
  it("뜻을 이루는 칸이 바뀌면 달라지고, 관계·속성 차례로는 달라지지 않는다", () => {
    expect(intentPrint(P())).toBe(intentPrint(P()));
    expect(intentPrint(P({ text: "다 쌓는다." }))).not.toBe(intentPrint(P()));
    expect(intentPrint(P({ rev: 2 }))).not.toBe(intentPrint(P()));
    expect(intentPrint(P({ attrs: { "상태": "쓰는 중" } }))).not.toBe(intentPrint(P()));
    const links = [{ relation: "걸리는 개념" as const, to: "concept:a" }, { relation: "구체화하는 원칙" as const, to: "principle:b" }];
    expect(intentPrint(R({ links }))).toBe(intentPrint(R({ links: [...links].reverse() })));
  });
});

describe("계획", () => {
  it("더하기: 판 1, 까닭과 원천이 기록에 남는다", () => {
    const r = planChange({ op: "add", id: "rule:dna.y", doc: "rules", topic: "dna", title: "규칙 y", text: "글" }, [], [], { why: "가람이 정함", link: "https://x.y/1" }, isGlobal);
    expect(r.ok && r.plan.after).toMatchObject({ id: "rule:dna.y", kind: "rule", rev: 1, title: "규칙 y" });
    expect(r.ok && r.plan.entry).toMatchObject({ op: "add", rev: 1, doc: "rules", why: "가람이 정함", link: "https://x.y/1" });
  });
  it("더하기: 있는 id나 지운 id는 막고, 까닭이 없으면 막는다", () => {
    const x = R();
    expect(planChange({ op: "add", id: x.id, doc: "rules", topic: "dna", title: "t" }, [at(x)], [logged(x)], { why: "w" }, isGlobal).ok).toBe(false);
    expect(planChange({ op: "add", id: x.id, doc: "rules", topic: "dna", title: "t" }, [], [logged(x)], { why: "w" }, isGlobal).ok).toBe(false);
    const r = planChange({ op: "add", id: "rule:dna.z", doc: "rules", topic: "dna", title: "t" }, [], [], { why: " " }, isGlobal);
    expect(!r.ok && r.problems.join()).toMatch(/까닭/);
  });
  it("고치기: 종류가 쓰지 않는 관계 칸만 남았으면 그 칸을 비우는 계획이고, 뜻이 그대로라 판을 올리지 않는다", () => {
    const x = P();
    const r = planChange({ op: "edit", id: x.id }, [{ ...at(x), stray: ["구체화하는 원칙"] }], [logged(x)], { why: "w" }, isGlobal);
    expect(r.ok && [r.plan.clear, r.plan.after?.rev, r.plan.entry.print]).toEqual([["구체화하는 원칙"], 1, intentPrint(x)]);
    expect(planChange({ op: "edit", id: x.id }, [at(x)], [logged(x)], { why: "w" }, isGlobal).ok).toBe(false);
    const both = planChange({ op: "edit", id: x.id, text: "새 글" }, [{ ...at(x), stray: ["구체화하는 원칙"] }], [logged(x)], { why: "w" }, isGlobal);
    expect(both.ok && [both.plan.clear, both.plan.after?.rev]).toEqual([["구체화하는 원칙"], 2]);
  });
  it("전역 문서는 허락 없이 막고, 허락이 있으면 기록에 허락 자리가 남는다", () => {
    const x = P();
    const no = planChange({ op: "edit", id: x.id, text: "새 글" }, [at(x, "global")], [logged(x, "global")], { why: "w" }, isGlobal);
    expect(!no.ok && no.problems.join()).toMatch(/허락/);
    const yes = planChange({ op: "edit", id: x.id, text: "새 글" }, [at(x, "global")], [logged(x, "global")], { why: "w", approved }, isGlobal);
    expect(yes.ok && yes.plan.entry).toMatchObject({ op: "edit", rev: 2, approval: "039eba465bc1e0b9b98b#12" });
    expect(yes.ok && yes.plan.before?.text).toBe("다 쌓는다");
  });
  it("고치기: 판을 올리고, 바뀐 것이 없으면 막는다", () => {
    const x = R();
    const r = planChange({ op: "edit", id: x.id, attrs: { "한 줄": "짧게" } }, [at(x)], [logged(x)], { why: "w" }, isGlobal);
    expect(r.ok && r.plan.after).toMatchObject({ rev: 3, attrs: { "한 줄": "짧게" } });
    expect(planChange({ op: "edit", id: x.id, text: "글" }, [at(x)], [logged(x)], { why: "w" }, isGlobal).ok).toBe(false);
  });
  it("기록 없이 바뀐 의도는 먼저 뒤에 적으라고 막는다", () => {
    const x = R();
    const r = planChange({ op: "edit", id: x.id, text: "또" }, [at(R({ text: "손으로 고침" }))], [logged(x)], { why: "w" }, isGlobal);
    expect(!r.ok && r.problems.join()).toMatch(/intent record/);
  });
  it("지우기: 행을 남기고 상태 안 씀·판 +1, 옮긴 곳은 원천에 있어야 한다", () => {
    const x = R(), y = R({ id: "rule:dna.y" });
    const r = planChange({ op: "retire", id: x.id, movedTo: y.id }, [at(x), at(y)], [logged(x), logged(y)], { why: "합침" }, isGlobal);
    expect(r.ok && r.plan).toMatchObject({ op: "retire", write: true, after: { rev: 3, attrs: { "상태": "안 씀", "옮긴 곳": "`rule:dna.y`" } } });
    expect(planChange({ op: "retire", id: x.id, movedTo: "rule:dna.none" }, [at(x)], [logged(x)], { why: "w" }, isGlobal).ok).toBe(false);
  });
  it("뒤에 적기: 원천의 지금 모양을 남기고, 원천에서 사라졌으면 지우기로", () => {
    const x = R();
    const edited = planChange({ op: "record", id: x.id }, [at(R({ text: "앱에서 고침" }))], [logged(x)], { why: "가람이 앱에서" }, isGlobal);
    expect(edited.ok && edited.plan).toMatchObject({ op: "edit", write: false, after: { text: "앱에서 고침" } });
    const gone = planChange({ op: "record", id: x.id }, [], [logged(x)], { why: "w" }, isGlobal);
    expect(gone.ok && gone.plan).toMatchObject({ op: "retire", write: false, after: null, entry: { rev: 2 } });
    expect(planChange({ op: "record", id: x.id }, [at(x)], [logged(x)], { why: "w" }, isGlobal).ok).toBe(false);
  });
});

describe("어긋남", () => {
  it("기록 없이 생긴·바뀐 의도와 원천에서 지워진 의도를 찾고, 읽지 않은 문서는 보지 않는다", () => {
    const a = R({ id: "rule:dna.a" }), b = R({ id: "rule:dna.b" }), c = R({ id: "rule:dna.c" }), g = P();
    const log = [logged(a), logged(b), logged(c), logged(g, "global")];
    const d = changeDrift([{ doc: "rules", topic: "dna", intents: [a, R({ id: "rule:dna.b", text: "바뀜" }), R({ id: "rule:dna.new" })] }], log);
    expect(d.unlogged.map((u) => [u.id, u.known])).toEqual([["rule:dna.b", true], ["rule:dna.new", false]]);
    expect(d.removed.map((r) => r.id)).toEqual(["rule:dna.c"]);
  });
  it("처음 기록은 바뀐 기록이 없는 문서에만, 이미 처음 기록한 의도는 건너 이어 간다", () => {
    const a = R(), b = R({ id: "rule:dna.b" });
    const s = seedEntries([{ doc: "rules", topic: "dna", intents: [a, b] }, { doc: "global", topic: "principles-data", intents: [P()] }], [logged(a), logged(P(), "global", "edit")], { why: "시작" });
    expect(s.entries.map((e) => e.entry.intent)).toEqual([b.id]);
    expect(s.skipped).toEqual(["principles-data"]);
  });
});

describe("기록 행", () => {
  it("전·뒤 글과 허락을 싣고, 칸으로 되읽힌다", () => {
    const x = P(), y = P({ rev: 2, text: "새 글" });
    const e: ChangeEntry = { intent: x.id, op: "edit", rev: 2, print: intentPrint(y), doc: "global", why: "가람 말", link: "https://a.b/c", approval: approved.ref, by: "dna" };
    const row = changeRow(e, x, y, approved);
    expect(row.title).toBe("고치기 principle:data.no-loss 판 1→2");
    expect(row.body).toContain("## 전 (판 1)");
    expect(row.body).toContain("## 뒤 (판 2)");
    expect(row.body).toContain("> 무엇을: principle:data.no-loss 판 올리기");
    expect(entriesOfRows([{ title: row.title, body: row.body, values: row.values }]).entries).toEqual([e]);
  });
  it("이 바꿈을 낳은 사람 글(--said)의 원문을 싣는다: 전화망이 글을 지워도 근거가 남는다", () => {
    const x = P(), y = P({ rev: 2, text: "새 글" });
    const e: ChangeEntry = { intent: x.id, op: "edit", rev: 2, print: intentPrint(y), doc: "global", why: "가람 말" };
    const row = changeRow(e, x, y, null, undefined, { ref: "039eba465bc1e0b9b98b#7", body: "잃지 마\n절대", at: "2026-11-22T12:00:00Z", by: "가람" });
    expect(row.body).toContain("## 사람 말\n가람이 2026-11-22T12:00:00Z에 한 말(전화 대화 039eba465bc1e0b9b98b 차례 7):\n\n> 잃지 마\n> 절대");
    expect(entriesOfRows([{ title: row.title, body: row.body, values: row.values }]).entries).toEqual([e]);
  });
});

describe("허락", () => {
  const A = ["01d7"];
  const msgs = [
    { seq: 11, from: "dna", kind: "ask", body: "[허락 부탁]\n무엇을: principle:data.no-loss 판 2\n왜: w\n바뀌는 것: c", at: "t1" },
    { seq: 12, from: "01d7", kind: "approval", body: "허락해요(허락 부탁 11)", at: "t2" },
    { seq: 13, from: "01d7", kind: "say", body: "좋아", at: "t3" },
  ];
  it("사람이 그 의도의 허락 부탁에 허락한 글만 허락이다", () => {
    expect(approvalRef("039eba465bc1e0b9b98b#12")).toEqual({ conv: "039eba465bc1e0b9b98b", seq: 12 });
    expect(approvalRef("12")).toBeNull();
    const ref = { conv: "039eba465bc1e0b9b98b", seq: 12 };
    expect(approvalOf(ref, msgs, "principle:data.no-loss", A, { "01d7": "가람" })).toMatchObject({ ok: true, approved: { by: "가람", ask: "무엇을: principle:data.no-loss 판 2\n왜: w\n바뀌는 것: c" } });
    expect(approvalOf(ref, msgs, "principle:code.other", A).ok).toBe(false);
    expect(approvalOf({ ...ref, seq: 13 }, msgs, "principle:data.no-loss", A).ok).toBe(false);
    // 전화망이 지운 차례(gone 안)는 지웠다고 말한다: 허락 글 자체, 허락 글이 가리킨 부탁
    expect(approvalOf({ ...ref, seq: 5 }, msgs, "principle:data.no-loss", A, {}, 9)).toEqual({ ok: false, problem: "대화 039eba465bc1e0b9b98b 차례 5는 전화망이 지웠어요(차례 9까지 지움, 글을 쥐는 기한이 지났어요)" });
    expect(approvalOf(ref, msgs.slice(1), "principle:data.no-loss", A, {}, 11)).toEqual({ ok: false, problem: "허락 글이 가리킨 허락 부탁: 대화 039eba465bc1e0b9b98b 차례 11는 전화망이 지웠어요(차례 11까지 지움, 글을 쥐는 기한이 지났어요)" });
    // id 하나로 맞춘다: 앞이 같은 다른 id(no-l·no·data.no-loss.x)의 허락이 아니다(review F19). 판 표시·끝 마침표는 된다
    for (const other of ["principle:data.no-l", "principle:data.no", "principle:data"]) expect(approvalOf(ref, msgs, other, A).ok, other).toBe(false);
    const ask2 = (body: string) => [{ ...msgs[0]!, body: `[허락 부탁]\n${body}` }, msgs[1]!];
    expect(approvalOf(ref, ask2("무엇을: principle:data.no-loss.x 판 1"), "principle:data.no-loss", A).ok).toBe(false);
    expect(approvalOf(ref, ask2("무엇을: xprinciple:data.no-loss"), "principle:data.no-loss", A).ok).toBe(false);
    expect(approvalOf(ref, ask2("무엇을: principle:data.no-loss@2."), "principle:data.no-loss", A).ok).toBe(true);
    expect(approvalOf(ref, ask2("무엇을: `principle:data.no-loss`, rule:a.b"), "principle:data.no-loss", A).ok).toBe(true);
    expect(approvalOf(ref, msgs.map((m) => ({ ...m, from: "constructor" })), "principle:data.no-loss", ["constructor"])).toMatchObject({ ok: true, approved: { by: "constructor" } });
  });
  it("허락하는 사람이 쓴 허락 글만 받는다(다른 사람 번호의 approval은 막는다)", () => {
    const ref = { conv: "039eba465bc1e0b9b98b", seq: 12 };
    const other = msgs.map((m) => (m.seq === 12 ? { ...m, from: "02ab" } : m));
    const r = approvalOf(ref, other, "principle:data.no-loss", A, { "02ab": "누군가", "01d7": "가람" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problem).toContain("누군가(02ab)");
    expect(!r.ok && r.problem).toContain("가람(01d7)");
    expect(approvalOf(ref, other, "principle:data.no-loss", ["01d7", "02ab"]).ok).toBe(true);
    expect(approvalOf(ref, msgs, "principle:data.no-loss", []).ok).toBe(false);
  });
});

describe("허락 글 베끼기(approvalCopyOf)", () => {
  it("카드에 누른 허락이면 부탁 원문을, 글로 한 허락이면(또는 카드가 지워졌으면) 그 글을 베끼고, 없는 차례는 지웠는지 가려 실패한다", () => {
    const msgs = [
      { seq: 3, from: "a1", kind: "ask", body: "[허락 부탁]\n무엇을: x", at: "t3" },
      { seq: 4, from: "p1", kind: "approval", body: "허락해요(허락 부탁 3)", at: "t4" },
      { seq: 9, from: "c1", kind: "say", body: "조정: 그 자리만 빼도 돼요", at: "t9" },
      { seq: 12, from: "p1", kind: "approval", body: "허락해요(허락 부탁 2)", at: "t12" },
    ];
    expect(approvalCopyOf({ conv: "C", seq: 4 }, msgs, { p1: "가람" })).toEqual({ ok: true, approved: { ref: "C#4", by: "가람", at: "t4", ask: "무엇을: x" } });
    expect(approvalCopyOf({ conv: "C", seq: 9 }, msgs)).toEqual({ ok: true, approved: { ref: "C#9", by: "c1", at: "t9", ask: "조정: 그 자리만 빼도 돼요", card: false } });
    expect(approvalCopyOf({ conv: "C", seq: 12 }, msgs)).toMatchObject({ ok: true, approved: { ask: "허락해요(허락 부탁 2)", card: false } });
    expect(approvalCopyOf({ conv: "C", seq: 2 }, msgs, {}, 2)).toMatchObject({ ok: false, problem: expect.stringContaining("전화망이 지웠어요") });
  });
});

