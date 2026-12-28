/** 제안함(propose.ts) @intent rule:neuron.propose-inbox@1 */
import { expect, test } from "vitest";
import { NEURON_INBOX, GLOBAL_DOCS } from "../modules/intent";
import type { Proposal, Proposals } from "../ports";
import { BARE_PROPOSE, propose, proposalProblems, proposalsReadGate, renderProposals } from "./propose";

const ok = { title: "check가 키 만료를 알렸으면", repo: "acme-org/acme-vault", link: "https://github.com/acme-org/acme-vault/pull/1" };

test("제목·출처 저장소·https 링크가 있어야 낸다", () => {
  expect(proposalProblems(ok)).toEqual([]);
  expect(proposalProblems({ ...ok, link: "http://x" }).length).toEqual(1);
  expect(proposalProblems({ ...ok, repo: "vaultly" }).length).toEqual(1);
  expect(proposalProblems({ repo: ok.repo, link: ok.link }).length).toEqual(1);
});

test("출처 저장소는 서버 제안함만 꼭 받는다: 원천 안의 제안함은 원격 없는 저장소에서 비운 채 내고, 몸이 틀리면 보내기 전에 멈춘다(held, 키 안내를 덧붙이지 않는다)", async () => {
  const { repo: _r, ...noRepo } = ok;
  expect(proposalProblems(noRepo, false)).toEqual([]);
  expect(proposalProblems(noRepo).length).toEqual(1);
  expect(proposalProblems({ ...ok, repo: "vaultly" }, false).length).toEqual(1);
  const sent: Proposal[] = [];
  const inSource: Proposals = { send: async (_, p) => { sent.push(p); return { ok: true, id: "new" }; } };
  expect((await propose(inSource, noRepo)).ok).toEqual(true);
  expect(sent).toEqual([noRepo]);
  const server: Proposals = { ...inSource, repoRequired: true };
  expect(await propose(server, noRepo)).toEqual({ ok: false, held: true, lines: ["출처 저장소(owner/name)를 알 수 없어요: --repo로 줘요"] });
  expect(sent.length).toEqual(1);
});

test("dna 제안함에 그대로 낸다, 키가 없거나 몸이 틀리면 보내지 않는다", async () => {
  const sent: [string, Proposal][] = [];
  const port: Proposals = { send: async (inbox, p) => { sent.push([inbox, p]); return { ok: true, id: "new" }; } };
  expect((await propose(port, ok)).ok).toEqual(true);
  expect(sent).toEqual([[NEURON_INBOX, ok]]);
  expect((await propose(port, { ...ok, link: undefined })).ok).toEqual(false);
  expect((await propose(null, ok)).ok).toEqual(false);
  expect(sent.length).toEqual(1);
});

test("전역 문서의 주인(owns)이면 보내지 않고 원천을 직접 고치라고 한다", async () => {
  const sent: Proposal[] = [];
  const r = await propose({ send: async (_, p) => { sent.push(p); return { ok: true, id: "new" }; } }, ok, { docs: [{ topic: "principles-data", doc: GLOBAL_DOCS[1]!.doc }, { topic: "rules", doc: "11111111-1111-4111-8111-111111111111" }], owns: ["meta", "principles-data", "rules"] } as never);
  expect(r.ok).toEqual(false);
  expect(r.lines[0]!).toContain("주인");
  expect(r.lines[0]!).toContain("meta·principles-data)");
  expect(sent).toEqual([]);
  // 자기 문서(전역이 아닌 것)만 가진 이식한 저장소는 그대로 낸다
  expect((await propose({ send: async () => ({ ok: true, id: "new" }) }, ok, { docs: [{ topic: "rules", doc: "11111111-1111-4111-8111-111111111111" }], owns: ["rules"] } as never)).ok).toEqual(true);
});

test("서버가 막으면(권한 없음) 실패로 알린다", async () => {
  const r = await propose({ send: async () => ({ ok: false, error: "HTTP 403 connection_denied" }) }, ok);
  expect(r.ok).toEqual(false);
  expect(r.lines[0]!).toMatch(/403/);
});

test("남은 제안은 한 줄씩, 닫는 법을 끝에. 없으면 빈 목록", () => {
  expect(renderProposals([{ id: "p1", title: "훅이 안 돎" }])).toEqual(["- [제안함] 훅이 안 돎 할 일 p1", "제안 본문: node .neuron/neuron.mjs propose show <할 일 id>", '제안 닫기: node .neuron/neuron.mjs propose close <할 일 id> --notes "<한 일·PR>"']);
  expect(renderProposals([])).toEqual([]);
});

test("저장소 없는 자리는 출처 저장소가 없으면 보내지 않고 dna에게 전화로 부탁하라고 한다(2026-11-16 조정 자리)", async () => {
  const sent: Proposal[] = [];
  const port: Proposals = { send: async (_, p) => { sent.push(p); return { ok: true, id: "new" }; } };
  const r = await propose(port, { ...ok, repo: undefined }, undefined, true);
  expect(r).toEqual({ ok: false, held: true, lines: [BARE_PROPOSE] });
  expect(BARE_PROPOSE).toContain("owner neuron");
  expect(sent).toEqual([]);
  // --repo를 주면 저장소 없는 자리도 그대로 낸다
  expect((await propose(port, ok, undefined, true)).ok).toEqual(true);
});

test("제안함 읽기·닫기는 전역 문서의 주인만: 주인이 아니면 부르기 전에 까닭을 알린다", () => {
  expect(proposalsReadGate({ docs: [{ topic: "rules", doc: "11111111-1111-4111-8111-111111111111" }], owns: ["rules"] } as never)).toContain("주인(neuron)만");
  expect(proposalsReadGate({ docs: [{ topic: "principles-data", doc: GLOBAL_DOCS[1]!.doc }], owns: ["meta", "principles-data"] } as never)).toBeUndefined();
});
