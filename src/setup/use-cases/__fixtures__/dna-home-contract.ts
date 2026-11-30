/**
 * dna 집 세우기(`dna home new`) 계약 시험의 본문: 같은 시나리오를 원천마다 돌린다. 틀 시험(dna-home.test.ts)이 메모리 원천으로, 원천 구현의 구현 시험이 그 구현으로 부른다.
 * 빈 곳에 집의 부분을 모두 세우고, 돌려준 home을 조직 값에 옮기면 모양 검사를 지나고 제안함은 집의 부분이며, 이식한 저장소 키는 그 제안함에 넣기를 바란다
 * @intent rule:dna.one-click@3 rule:dna.abstract-first@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { ORG, orgProblems } from "../../../contracts/org";
import { repoKeyWants } from "../../domain/key-shape";
import { PROPOSAL_FIELDS } from "../../domain/source-config";
import { proposalBoxOf } from "../../../__fixtures__/example-assembly";
import { PROJECT_LIST_FIELDS, type SourceAdmin, type SourceStore } from "../../domain/source-schema";
import { INTENT_FIELDS } from "../../../intent/rows";
import { newDnaHome } from "../dna-home";

export const TOPICS = ["principles-data", "principles-code"] as const;

/** 원천 하나: 세우기 포트, 그 공간의 칸 더하기, 문서 id → 둔 칸(이름·관계 대상), 제안함 모습을 정하는 원천 종류, 관계 칸의 대상을 적는지 */
export type Rig = { admin: SourceAdmin; shapeAt: (space: string) => Pick<SourceStore, "addFields">; fieldsOf: (id: string) => { name: string; target?: string | null; unique?: boolean; noDecrease?: boolean }[]; kind: string; targets?: boolean };

export function dnaHomeContract(rigs: [string, () => Rig][]): void {
  describe.each(rigs)("dna 집 세우기(%s)", (_, rig) => {
    it("빈 곳에 공간과 집의 부분을 모두 세우고, 돌려준 home은 조직 값 모양을 지나며 제안함은 집의 부분이다", async () => {
      const r0 = rig();
      const r = await newDnaHome(r0.admin, r0.shapeAt, "회사 dna", TOPICS);
      if (!r.ok) throw new Error(r.error);
      expect(r.made).toBe(true);
      const home = r.home;
      expect(orgProblems({ ...ORG, home })).toEqual([]);
      expect(home.calendar).toBeUndefined();
      expect(home.principles.map((p) => p.topic)).toEqual([...TOPICS]);
      const ids = [home.meta.doc, ...home.principles.map((p) => p.doc), home.proposals, home.feedback, home.products, home.projects];
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).not.toContain(home.space);
      // 칸: 의도(id 고유·판 줄지 않음), 제안함, 프로젝트 목록(읽는 프로젝트는 목록 자신을 가리킨다)
      const meta = r0.fieldsOf(home.meta.doc);
      expect(meta.find((f) => f.name === INTENT_FIELDS.id)).toMatchObject({ unique: true });
      expect(meta.find((f) => f.name === INTENT_FIELDS.rev)).toMatchObject({ noDecrease: true });
      expect(r0.fieldsOf(home.proposals).map((f) => f.name)).toEqual(Object.values(PROPOSAL_FIELDS));
      expect(r0.fieldsOf(home.projects).map((f) => f.name).sort()).toEqual(Object.values(PROJECT_LIST_FIELDS).sort());
      if (r0.targets) expect(r0.fieldsOf(home.projects).find((f) => f.name === PROJECT_LIST_FIELDS.reads)?.target).toBe(home.projects);
      for (const id of ids) expect(r0.fieldsOf(id).length).toBeGreaterThan(0);
      // 이 집을 쓰는 저장소: 제안함은 부분, 키는 그 부분에 넣기만 바란다(읽고 닫는 것은 주인만)
      const box = proposalBoxOf(r0.kind, home);
      expect(box).toEqual({ ref: home.proposals, keyRef: home.proposals, part: true });
      expect(repoKeyWants(undefined, { proposals: box.keyRef, proposalsPart: box.part, inbox: home.feedback, projects: home.projects }).find((w) => w.ref === home.proposals)).toMatchObject({ can: ["add"], doc: true });
    });
  });
}
