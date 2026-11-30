/**
 * 제안함 포트(Proposals) 계약을 ikie 어댑터로 돌린다(계약 본문은 __fixtures__/proposals-contract). ikie 종류 줄의 제안함 모습도 본다.
 * ikie는 바깥 없이 그 API(캘린더 안 제안 항목: proposals·inside·items·done)를 흉내 낸 fetch 위에서 돌린다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 rule:dna.abstract-first@1 principle:data.fail-loudly@1
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Proposals } from "../ports";
import { httpProposals } from "./ikie-http";
import { memorySource } from "./memory-source";
import { PROPOSAL_FIELDS, PROPOSAL_STATES } from "../domain/source-config";
import { proposalBoxOf, proposalsOf } from "../../__fixtures__/example-assembly";
import { ORG } from "../../contracts/org";
import { dnaPlacesOf } from "../modules/intent";
import { INBOX, proposalsContract } from "./__fixtures__/proposals-contract";

afterEach(() => vi.unstubAllGlobals());

/** ikie 흉내: 제안함 캘린더 하나, 그 안의 제안 항목(글은 notes, 저장소·링크는 링크 하나로) */
function ikie(): Proposals {
  const items = new Map<string, { inbox: string; title: string; notes: string; link: { url: string; title: string }; status: string }>();
  let n = 0;
  const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });
  vi.stubGlobal("fetch", async (url: string, init?: { method?: string; body?: string }) => {
    const path = new URL(url).pathname.split("/").map(decodeURIComponent);
    const [, , , , id, what] = path; // /api/v1/items/{id}/{what}
    if (what === "proposals" && init?.method === "POST") {
      if (id !== INBOX) return json({ error: "not_found" }, 404);
      const p = JSON.parse(init.body!) as { title: string; notes?: string; repo: string; link: string };
      const x = `item-${++n}`;
      items.set(x, { inbox: id!, title: p.title, notes: p.notes ?? "", link: { url: p.link, title: p.repo }, status: "todo" });
      return json({ id: x }, 201);
    }
    if (what === "inside") return id === INBOX ? json({ children: [...items].filter(([, i]) => i.inbox === id).map(([cid, i]) => ({ id: cid, title: i.title, status: i.status })) }) : json({ error: "not_found" }, 404);
    if (what === "done" && init?.method === "POST") { const i = items.get(id!); if (!i) return json({}, 404); i.status = "done"; return json({ ok: true }); }
    if (what === undefined) { const i = items.get(id!); return i ? json({ details: { notes: i.notes }, links: [i.link] }) : json({}, 404); }
    return json({}, 400);
  });
  return httpProposals("https://ikie.test", "k");
}

proposalsContract([["ikie", ikie]]);

describe("제안함 종류 표", () => {
  const at = { origin: "https://ikie.test", key: "k" };
  it("ikie 줄: 집에 캘린더(옛 칸)가 있으면 캘린더 안 항목, 없으면 집의 부분. 제안함 자리가 빈 집은 멈춘다", () => {
    expect(proposalBoxOf("ikie", { proposals: "p", calendar: "c" })).toEqual({ ref: "p", keyRef: "c", part: false });
    expect(proposalBoxOf("ikie", { proposals: "p" })).toEqual({ ref: "p", keyRef: "p", part: true });
    expect(() => proposalBoxOf("ikie", { proposals: "" })).toThrow(/제안함 자리\(home.proposals\)가 없어요/);
  });
  it("swdid 집(캘린더가 있다)은 그대로: 제안함은 캘린더 안 항목, 키 권한은 그 캘린더", () => {
    expect(proposalBoxOf("ikie", ORG.home)).toEqual({ ref: ORG.home.proposals, keyRef: ORG.home.calendar, part: false });
    expect(dnaPlacesOf("ikie").proposals).toBe(ORG.home.calendar);
  });
  it("부분 집이면 부분 제안함이 원천 포트에 쓰고, 캘린더 집이면 ikie 캘린더 길로 간다", async () => {
    const src = memorySource([INBOX]);
    const r = await proposalsOf("ikie", at, proposalBoxOf("ikie", { proposals: INBOX }), src).send(INBOX, { title: "t", repo: "r", link: "https://x.test" });
    expect(r.ok).toBe(true);
    expect(src.store.get(INBOX)!.rows.map((x) => x.values)).toEqual([{ [PROPOSAL_FIELDS.repo]: "r", [PROPOSAL_FIELDS.link]: "https://x.test", [PROPOSAL_FIELDS.state]: PROPOSAL_STATES.open }]);
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { asked.push(url); return new Response(JSON.stringify({ id: "i" }), { status: 201 }); });
    await proposalsOf("ikie", at, proposalBoxOf("ikie", { proposals: "item", calendar: "cal" }), memorySource()).send("item", { title: "t", repo: "r", link: "https://x.test" });
    expect(asked).toEqual(["https://ikie.test/api/v1/items/item/proposals"]);
  });
});
