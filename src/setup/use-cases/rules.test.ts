/** @intent principle:data.fail-loudly@1 rule:neuron.key-no-fallback@1 */
import { describe, expect, it } from "vitest";
import type { ProjectRecord, ProjectStore } from "../../contracts/project";
import type { SeenDoc } from "../domain/shared-rules";
import { readerGaps } from "../domain/shared-rules";
import { NEURON_PRODUCT_TABLE } from "../../contracts/products";
import { NEURON_SHARED_DOCS } from "./init";
import { changeGrants, emptySay, readerState, readRules, renderRead, type GrantsLog, type RulesPorts } from "./rules";

const mailbox: ProjectRecord = { id: "PM", name: "post-box", home: "HM" };
const review: ProjectRecord = { id: "PR", name: "review", home: "HR", reads: ["PM"] };
const store = (ps: ProjectRecord[]): ProjectStore => ({
  get: async (id) => { const p = ps.find((x) => x.id === id); return p ? { ok: true, project: p } : { ok: false, error: "없음" }; },
  byHome: async () => ({ ok: true }),
  all: async () => ({ ok: true, projects: ps }),
});
const seen: SeenDoc[] = [{ id: "m-rules", title: "규칙 · post-box", access: "read", parent: "HM", part: "rules" }, { id: "m-context", title: "맥락 · post-box", access: "read", parent: "HM", part: "context" }];
const row = (id: string, title: string, body: string) => ({ id: `row-${id}`, title, body, revision: 1, values: { id, 종류: "규칙", 판: 2 } });

function ports(over: Partial<RulesPorts> = {}) {
  const calls: string[] = [];
  const p: RulesPorts = {
    projects: store([review, mailbox]),
    seen: async (homes) => { calls.push(`seen ${homes.join(",")}`); return { ok: true, docs: seen }; },
    rows: async (ref) => { calls.push(`rows ${ref}`); return { ok: true, rows: ref === "m-rules" ? [row("rule:mb.compat", "옛 판 견디기", "새 칸 없음을 견뎌요.")] : [] }; },
    ...over,
  };
  return { p, calls };
}

describe("dna rules(쓰임새)", () => {
  it("칸에 있는 프로젝트의 규칙 쪽 부분만 지시 글 모양으로 낸다", async () => {
    const { p, calls } = ports();
    const r = await readRules(p, "PR", "post-box");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(calls).toEqual(["seen HM", "rows m-rules", "rows m-context"]);
    const text = renderRead(r.project, r.parts);
    expect(text).toContain("# post-box의 규칙(읽기만, node .neuron/neuron.mjs rules)");
    expect(text).toContain("### 옛 판 견디기\n`rule:mb.compat` · 판 2");
  });
  it("칸에 없는 프로젝트는 원천에 묻지 않고 실패한다", async () => {
    const other: ProjectRecord = { id: "PS", name: "orchard", home: "HS" };
    const { p, calls } = ports({ projects: store([review, mailbox, other]) });
    expect(await readRules(p, "PR", "orchard")).toMatchObject({ ok: false, error: expect.stringContaining("\"읽는 프로젝트\"에 orchard가 없어요") });
    expect(calls).toEqual([]);
  });
  it("키가 규칙을 못 읽으면(칸을 바꾸고 키를 아직 다시 받지 않음) 반쯤 내지 않고 실패한다", async () => {
    const { p } = ports({ seen: async () => ({ ok: true, docs: seen.slice(1) }) });
    expect(await readRules(p, "PR", "post-box")).toMatchObject({ ok: false, error: expect.stringContaining("post-box의 rules 읽기") });
  });
  it("맥락이 없는 대상도 규칙을 읽으면 읽은 것만 낸다(대상의 맥락은 그 저장소 check가 본다)", async () => {
    const { p, calls } = ports({ seen: async () => ({ ok: true, docs: seen.slice(0, 1) }) });
    expect(await readRules(p, "PR", "post-box")).toMatchObject({ ok: true, parts: [{ part: "rules" }] });
    expect(calls).toEqual(["rows m-rules"]);
  });
  it("의도가 없는 부분은 실제로 비었는지, 행 아닌 하위 페이지만 있는지, 글 문서인지, 행을 못 읽었는지 가른다", async () => {
    const { p } = ports();
    const r = await readRules(p, "PR", "post-box");
    expect(r.ok && r.parts[1]).toMatchObject({ part: "context", text: "", rows: 0, pages: 0 });
    expect(r.ok && renderRead(r.project, r.parts)).toContain("# 맥락 · post-box\n\n(행 없음: 원천에서 읽었고 행이 0개예요. 실제로 비었어요)");
    expect(emptySay({ rows: 0, pages: 2 })).toContain("하위 페이지 2개가 있지만 이 데이터베이스의 행이 아니라");
    expect(emptySay({ rows: 0, pages: 0, notDatabase: true })).toContain("데이터베이스가 아니라 글 문서예요");
    expect(emptySay({ rows: 3, pages: 0 })).toContain("행 3개를 읽었지만 의도로 읽히는 행이 없어요");
  });
  it("키가 막히면 다른 길 없이 그 까닭으로 실패한다", async () => {
    const { p } = ports({ rows: async () => ({ ok: false, error: "HTTP 403" }) });
    expect(await readRules(p, "PR", "post-box")).toMatchObject({ ok: false, error: expect.stringContaining("HTTP 403") });
  });
  it("지금 모습: 칸과 키의 어긋남을 같은 판정으로", async () => {
    const { p } = ports({ projects: store([{ ...review, reads: [] }, mailbox]) });
    const s = await readerState(p, "PR");
    expect(s).toMatchObject({ ok: true, missing: [], extra: ["post-box의 규칙 · post-box(read): \"읽는 프로젝트\"에 없어요", "post-box의 맥락 · post-box(read): \"읽는 프로젝트\"에 없어요"] });
  });
});

describe("dna 몫의 공용 자리(NEURON_SHARED_DOCS)", () => {
  // 2026-11-13: 제품 표 쓰기를 가진 키가 "칸에 없는 읽기"로 떠 자리 준비가 막힘으로 보였다(전화 대화 c31a4ac1a93baab55221)
  it("제품 표·제보함·목록은 읽는 프로젝트 판정에서 빠진다", () => {
    const dna: ProjectRecord = { id: "PD", name: "acme-dna", home: "HD" };
    const coord: ProjectRecord = { id: "PC", name: "pat", home: "HC" };
    const held: SeenDoc[] = [{ id: NEURON_PRODUCT_TABLE, title: "제품 표 · acme-dna", access: "write", parent: "HD" }];
    expect(readerGaps(coord, [dna, coord], held).extra).toEqual(['acme-dna의 제품 표 · acme-dna(write): "읽는 프로젝트"에 없어요']);
    expect(readerGaps(coord, [dna, coord], held.filter((d) => !NEURON_SHARED_DOCS.includes(d.id)))).toEqual({ missing: [], extra: [] });
  });
});

describe("받는 문서 칸 바꾸기(dna project-docs)", () => {
  const A = "bcaae1db-8261-494f-8c9a-d3bcc3fc3a37";
  const helper: ProjectRecord = { id: "S", name: "helper", home: "HS", grants: [{ id: A, access: "read" }] };
  const setup = (rows: { title: string; values: Record<string, unknown> }[] = []) => {
    const set: unknown[] = [], added: { title: string; values: Record<string, unknown> }[] = [];
    const projects = { ...store([helper]), setGrants: async (id: string, g: unknown) => { set.push([id, g]); return { ok: true as const }; } } as ProjectStore;
    // 허락 대화 751d…: 차례 21은 허락 부탁 카드, 22는 사람이 누른 허락. 다른 대화는 이 번호가 끼지 않아 읽지 못한다
    const approvals: GrantsLog["approvals"] = { read: async (conv) => conv === "751d164e83e37c0be961"
      ? { ok: true, labels: { "01d7": "가람" }, messages: [{ seq: 21, from: "28be", kind: "ask", body: "[허락 부탁]\n무엇을: helper에 공간 문서 쓰기", at: "2026-11-22T00:20:00Z" }, { seq: 22, from: "01d7", kind: "approval", body: "허락해요(허락 부탁 21)", at: "2026-11-22T00:25:00Z" }] }
      : { ok: false, error: `대화 ${conv}를 읽지 못했어요(HTTP 404 no_conversation)` } };
    const log = (meta: GrantsLog["meta"], fail = false): GrantsLog => ({ list: "L", meta, approvals, rows: async () => ({ ok: true, rows: rows as never }), add: async (row) => { if (fail) return { ok: false, error: "HTTP 500" }; added.push(row); return { ok: true }; } });
    return { set, added, projects, log };
  };
  const line = `${A}:docs; 자리=공간; 왜=사람이 남김; 허락=751d164e83e37c0be961#22`;
  it("칸을 쓰고 바뀐 기록에 행 하나(판·바뀜·까닭·허락)를 남긴다. 그 칸의 앞 기록이 있으면 판을 잇는다", async () => {
    const t = setup([{ title: "앞", values: { 의도: "목록:S/받는 문서", 바뀜: "더하기", 판: 1, 지문: "p", 원천: "L", 까닭: "x" } }]);
    const r = await changeGrants({ projects: t.projects }, "D", "helper", [line], t.log({ why: "사람이 남김", approval: "751d164e83e37c0be961#22", by: "dna" }));
    expect(r).toMatchObject({ ok: true, same: false, logged: "고치기 목록:S/받는 문서 판 1→2" });
    expect(t.set).toEqual([["S", [{ id: A, access: "docs", at: "space", why: "사람이 남김", approval: "751d164e83e37c0be961#22" }]]]);
    expect(t.added).toMatchObject([{ values: { 의도: "목록:S/받는 문서", 판: 2, 허락: "751d164e83e37c0be961#22", 누가: "dna" } }]);
    // 허락은 주소만이 아니라 누가·언제·부탁 원문까지 기록 본문에 베낀다(전화망이 글을 30일만 쥔다)
    expect((t.added[0] as unknown as { body: string }).body).toContain("## 허락\n가람이 2026-11-22T00:25:00Z에 허락했어요(전화 대화 751d164e83e37c0be961 차례 22). 허락한 부탁:\n\n> 무엇을: helper에 공간 문서 쓰기");
  });
  it("새로 단 허락 글을 읽지 못하면 주소만 남기지 않고 칸도 기록도 쓰지 않는다", async () => {
    const t = setup();
    const other = `${A}:docs; 자리=공간; 왜=x; 허락=aaaaaaaaaaaaaaaaaaaa#3`;
    expect(await changeGrants({ projects: t.projects }, "D", "helper", [other], t.log({ why: "x" }))).toMatchObject({ ok: false, error: expect.stringContaining("no_conversation") });
    expect(t.set).toEqual([]);
    expect(t.added).toEqual([]);
  });
  it("까닭이 없으면 칸도 기록도 쓰지 않고, 제 칸은 고치지 못하며, 기록을 못 쓰면 쓰려던 기록을 보여 준다", async () => {
    const t = setup();
    expect(await changeGrants({ projects: t.projects }, "D", "helper", [line], t.log({ why: "" }))).toMatchObject({ ok: false, error: expect.stringContaining("칸은 그대로") });
    expect(await changeGrants({ projects: t.projects }, "S", "helper", [line], t.log({ why: "x" }))).toMatchObject({ ok: false, error: expect.stringContaining("스스로") });
    expect(t.set).toEqual([]);
    expect(t.added).toEqual([]);
    const lost = await changeGrants({ projects: t.projects }, "D", "helper", [line], t.log({ why: "x" }, true));
    expect(lost).toMatchObject({ ok: false, error: expect.stringContaining("더하기 목록:S/받는 문서 판 1") });
  });
});
