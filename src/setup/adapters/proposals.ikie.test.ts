/**
 * ikie 종류 줄의 제안함 모습: 집의 부분이고, 부분 제안함(원천 포트 위)이 원천에 쓴다. 제안함 포트 계약은 proposals.test.ts
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { memorySource } from "./memory-source";
import { PROPOSAL_FIELDS, PROPOSAL_STATES } from "../domain/source-config";
import { proposalBoxOf, proposalsOf } from "../../__fixtures__/example-assembly";
import { ORG } from "../../contracts/org";
import { neuronPlacesOf } from "../modules/intent";
import { INBOX } from "./__fixtures__/proposals-contract";

describe("제안함 종류 표", () => {
  const at = { origin: "https://ikie.test", key: "k" };
  it("ikie 줄: 제안함은 집의 부분이고 키 권한도 그 자리다. 제안함 자리가 빈 집은 멈춘다", () => {
    expect(proposalBoxOf("ikie", { proposals: "p" })).toEqual({ ref: "p", keyRef: "p", part: true });
    expect(() => proposalBoxOf("ikie", { proposals: "" })).toThrow(/제안함 자리\(home.proposals\)가 없어요/);
    expect(neuronPlacesOf("ikie").proposals).toBe(ORG.home.proposals);
  });
  it("부분 제안함이 원천 포트에 행으로 쓴다", async () => {
    const src = memorySource([INBOX]);
    const r = await proposalsOf("ikie", at, proposalBoxOf("ikie", { proposals: INBOX }), src).send(INBOX, { title: "t", repo: "r", link: "https://x.test" });
    expect(r.ok).toBe(true);
    expect(src.store.get(INBOX)!.rows.map((x) => x.values)).toEqual([{ [PROPOSAL_FIELDS.repo]: "r", [PROPOSAL_FIELDS.link]: "https://x.test", [PROPOSAL_FIELDS.state]: PROPOSAL_STATES.open }]);
  });
});
