/**
 * 제안함 포트(Proposals) 계약 시험: 같은 시나리오(__fixtures__/proposals-contract)를 어댑터마다 돌린다(메모리 안, 부분 제안함). 원천 구현은 자기 구현 시험에서 같은 계약을 부른다.
 * 부분 제안함(원천 포트 위)은 메모리 원천 위에서 돈다.
 * 제안함 모습(어느 쪽인가, 키가 권한을 받는 자리)은 종류의 줄이 가르고, 이식한 저장소 키(제안함 읽기·넣기)로 부분 제안함에 내고 끝내지는 못한다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { memoryProposals } from "./memory-source";
import { memoryKeyed, memorySource } from "./memory-source";
import { sourceProposals } from "./source-proposals";
import { isOpenProposal, OPEN_PROPOSAL, PROPOSAL_FIELDS, PROPOSAL_SCHEMA, PROPOSAL_STATES } from "../domain/source-config";
import { proposalBoxOf, proposalsOf } from "../../__fixtures__/example-assembly";
import { proposalsAsk } from "../modules/session";
import { repoKeyWants } from "../domain/key-shape";
import { INBOX, proposalsContract } from "./__fixtures__/proposals-contract";

proposalsContract([["메모리", () => memoryProposals([INBOX])], ["부분(원천 포트 위)", () => sourceProposals(memorySource([INBOX]))]]);

describe("제안함 종류 표", () => {
  const at = { origin: "https://docs.example", key: "k" };
  it("종류를 비우면 기본 종류의 제안함, 모르는 종류는 멈춘다", () => {
    const box = proposalBoxOf(undefined, { proposals: INBOX });
    expect(typeof proposalsOf(undefined, at, box, memorySource([INBOX])).send).toBe("function");
    expect(() => proposalsOf("mysql", at, box, memorySource())).toThrow(/원천 종류 mysql의 제안함 어댑터가 이 판에 없어요/);
    expect(() => proposalBoxOf("mysql", { proposals: INBOX })).toThrow(/원천 종류 mysql의 선언 쪽이 이 판에 없어요/);
  });
});

describe("부분 제안함과 키 권한", () => {
  it("이식한 저장소 키(부분 제안함에 넣기만, repoKeyWants)는 내기만 하고 열거나 끝내거나 남의 제안을 고치지 못하고, 주인이 끝낸 결과는 읽기에 남는다", async () => {
    const src = memorySource([INBOX]);
    await src.addFields(INBOX, PROPOSAL_SCHEMA);
    const want = repoKeyWants(undefined, { proposals: INBOX, proposalsPart: true, inbox: "i", projects: "l" }).find((w) => w.ref === INBOX)!;
    expect(want.can).toEqual(["add"]);
    expect(want.doc).toBe(true);
    const repo = sourceProposals(memoryKeyed(src, [{ ref: INBOX, can: want.can }]));
    const sent = await repo.send(INBOX, { title: "메타 고침", notes: "무엇: …", repo: "acme", link: "https://x.test/1" });
    if (!sent.ok) throw new Error(sent.error);
    expect(await repo.open!(INBOX)).toMatchObject({ ok: false, error: expect.stringContaining("read") });
    expect(await repo.close!(sent.id, "합침")).toMatchObject({ ok: false, error: expect.stringContaining("write") });
    const keyed = memoryKeyed(src, [{ ref: INBOX, can: want.can }]);
    expect((await keyed.set(sent.id, { [PROPOSAL_FIELDS.state]: PROPOSAL_STATES.done })).ok).toBe(false);
    expect((await keyed.setText(sent.id, { body: "남이 고침", revision: 1 })).ok).toBe(false);
    // 읽기만 있는 키는 내지 못한다(넣기가 없다)
    expect((await sourceProposals(memoryKeyed(src, [{ ref: INBOX, can: ["read"] }])).send(INBOX, { title: "x", repo: "r", link: "https://x.test" })).ok).toBe(false);
    const owner = sourceProposals(memoryKeyed(src, [{ ref: INBOX, can: ["read", "write"] }]));
    expect((await owner.close!(sent.id, "합침: v0.351.0")).ok).toBe(true);
    const read = await owner.read!(sent.id);
    expect(read.ok && read.notes).toBe("무엇: …\n\n합침: v0.351.0");
    expect(read.ok && read.links).toEqual([{ url: "https://x.test/1", title: "acme" }]);
    const after = await owner.open!(INBOX);
    expect(after.ok && after.items).toEqual([]);
  });
});

describe("열린 제안의 뜻은 한 곳(OPEN_PROPOSAL)", () => {
  it("부분 제안함의 열기와 세션 시작 훅의 행 찾기가 같은 조건이다: 열림도 끝남도 아닌 상태는 둘 다 열린 것으로 보지 않는다", async () => {
    const src = memorySource([INBOX]);
    await src.addFields(INBOX, [...PROPOSAL_SCHEMA.filter((f) => f.name !== PROPOSAL_FIELDS.state), { name: PROPOSAL_FIELDS.state, type: "select", required: true, options: [...Object.values(PROPOSAL_STATES), "보류"] }]);
    const box = sourceProposals(src);
    const a = await box.send(INBOX, { title: "열린 것", repo: "r", link: "https://x.test/a" });
    const b = await box.send(INBOX, { title: "보류한 것", repo: "r", link: "https://x.test/b" });
    if (!a.ok || !b.ok) throw new Error("내지 못했어요");
    await src.set(b.id, { [PROPOSAL_FIELDS.state]: "보류" });
    const open = await box.open!(INBOX);
    expect(open.ok && open.items.map((x) => x.title)).toEqual(["열린 것"]);
    expect(proposalsAsk(undefined, { proposals: INBOX }).open).toEqual(OPEN_PROPOSAL);
    const rows = await src.rows(INBOX);
    expect(rows.ok && rows.rows.filter((r) => isOpenProposal(r.values)).map((r) => r.title)).toEqual(["열린 것"]);
  });
});
