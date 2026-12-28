/**
 * 원천을 세우는 포트(SourceAdmin) 계약 시험의 본문: 같은 시나리오를 어댑터마다 돌린다. 틀 시험(admin.test.ts)이 메모리 안 어댑터로, 구현 시험(admin.<구현>.test.ts)이 그 구현으로 부른다.
 * 새 원천은 자기 시험에서 이 함수를 불러 같은 계약을 지킨다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 rule:neuron.abstract-first@1
 */
import { describe, expect, it } from "vitest";
import { repoKeyOrder, type NeuronPlaces } from "../../domain/key-shape";
import type { SourceAdmin } from "../../domain/source-schema";

export const dna: NeuronPlaces = { proposals: "dna-cal", proposalsPart: false, inbox: "dna-inbox", projects: "dna-projects" };
export const WORK = { id: "work", name: "work-space" };

export function sourceAdminContract(adapters: [string, (full: boolean) => SourceAdmin][]): void {
  describe.each(adapters)("SourceAdmin 계약: %s", (_, make) => {
    it("서 있는 모습: 작업 기록 자리, 집을 만들 수 있나, 더하기 자리, 키 만들기", async () => {
      const r = await make(true).standing();
      if (!r.ok) throw new Error(r.error);
      expect(r.view.work).toEqual([WORK]);
      expect(r.view.home).toMatchObject({ made: null, can: true });
      expect(r.view.adds).toEqual([dna.proposals]);
      expect(typeof r.view.mint?.fix).toBe("string");
    });
    it("집을 만들고 맨 위에 문서 둘을 두면 서로 다른 id, 없는 집에는 두지 못한다", async () => {
      const a = make(true);
      const h = await a.makeHome!("fresh");
      if (!h.ok) throw new Error(h.error);
      const one = await a.addTop(h.id, "fresh", "글");
      const two = await a.addTop(h.id, ".dna", "글");
      expect(one.ok && two.ok && one.id !== two.id).toBe(true);
      expect((await a.addTop("없는 집", "x", "")).ok).toBe(false);
    });
    it("키 주문이 키 자신의 권한 안이면 빠짐이 없고, 모자라면 무엇이 빠졌는지", async () => {
      const order = repoKeyOrder("fresh 원천 키", "fresh", 365, WORK.id, dna);
      const full = await make(true).standing();
      const lack = await make(false).standing();
      expect(full.ok && full.view.mint!.gaps(order)).toEqual([]);
      expect(lack.ok && lack.view.mint!.gaps(order).length).toBeGreaterThan(0);
    });
    it("키를 만들면 비밀과 그 키의 집(이름은 주문한 집 이름)을 돌려준다", async () => {
      const a = make(true);
      const m = await a.mintKey!(repoKeyOrder("fresh 원천 키", "fresh", 365, WORK.id, dna));
      if (!m.ok) throw new Error(m.error);
      expect(m.secret).toBeTruthy();
      expect(m.home.name).toBe("fresh");
      expect((await a.addTop(m.home.id, "fresh", "글")).ok).toBe(true);
    });
  });
}
