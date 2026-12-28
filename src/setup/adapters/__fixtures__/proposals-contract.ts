/**
 * 제안함 포트(Proposals) 계약 시험의 본문: 같은 시나리오를 어댑터마다 돌린다. 틀 시험(proposals.test.ts)이 틀의 어댑터로, 원천 구현의 시험 파일이 그 구현으로 부른다.
 * 새 원천은 자기 시험에서 이 함수를 불러 같은 계약을 지킨다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 rule:neuron.abstract-first@1
 */
import { describe, expect, it } from "vitest";
import type { Proposals } from "../../ports";

export const INBOX = "dna-cal";

export function proposalsContract(adapters: [string, () => Proposals][]): void {
  describe.each(adapters)("Proposals 계약: %s", (_, make) => {
    it("낸 제안은 열린 목록에 오고, 본문과 링크를 읽고, 끝내면 목록에서 빠진다", async () => {
      const p = make();
      const a = await p.send(INBOX, { title: "메타 고침", notes: "무엇: …", repo: "acme", link: "https://x.test/1" });
      const b = await p.send(INBOX, { title: "원칙 고침", repo: "acme", link: "https://x.test/2" });
      if (!a.ok || !b.ok) throw new Error("내지 못했어요");
      expect(a.id).not.toBe(b.id);
      const open = await p.open!(INBOX);
      expect(open.ok && open.items.map((i) => i.title)).toEqual(["메타 고침", "원칙 고침"]);
      const r = await p.read!(a.id);
      expect(r.ok && r.notes).toBe("무엇: …");
      expect(r.ok && r.links.map((l) => l.url)).toEqual(["https://x.test/1"]);
      expect((await p.close!(a.id, "합침")).ok).toBe(true);
      const after = await p.open!(INBOX);
      expect(after.ok && after.items.map((i) => i.id)).toEqual([b.id]);
    });
    it("없는 제안함에는 내지 못하고, 없는 제안은 읽지 못한다", async () => {
      const p = make();
      expect((await p.send("없는 곳", { title: "x", repo: "r", link: "https://x.test" })).ok).toBe(false);
      expect((await p.read!("없는 제안")).ok).toBe(false);
    });
  });
}
