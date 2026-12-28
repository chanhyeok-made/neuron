/**
 * 원천을 세우는 포트(SourceAdmin) 계약 시험의 ikie 구현 몫: 계약 본문(__fixtures__/admin-contract.ts)을 ikie 어댑터로 돌린다.
 * ikie는 바깥 없이 그 API(키 자신의 답·공간·공간 맨 위 문서·키 만들기)를 흉내 낸 가짜 위에서 돌린다
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1 rule:neuron.abstract-first@1
 */
import type { SourceAdmin } from "../domain/source-schema";
import { dna, sourceAdminContract, WORK } from "./__fixtures__/admin-contract";
import { ikieAdmin, type IkieApi, type IssuerAccess } from "./ikie-setup";

/** ikie 흉내: 공간을 만들면 그 공간에만 맨 위 문서를 둔다. 키를 만들면 그 이름의 공간을 함께 */
function ikie(full: boolean): SourceAdmin {
  const W = { items: "write", docs: "write", propose: "write" };
  const issuer: IssuerAccess = full
    ? { all: W, picked: [{ id: WORK.id, ...W }], docs: [{ id: dna.inbox, access: "write" }, { id: dna.projects, access: "write" }], makeSpace: W, makeKeys: true }
    : { all: null, picked: [{ id: WORK.id, ...W }], docs: [], makeSpace: null, makeKeys: true };
  const spaces = new Set<string>();
  let n = 0;
  const api: IkieApi = {
    calendars: async () => ({ ok: true, calendars: [{ ...WORK, items: "write", docs: "write" }], space: { can: true, made: null }, proposeTo: [dna.proposals], issuer }),
    createSpace: async () => { const id = `sp${++n}`; spaces.add(id); return { ok: true, id }; },
    createDoc: async (d) => (d.spaceId && spaces.has(d.spaceId) ? { ok: true, id: `doc${++n}` } : { ok: false, error: "HTTP 404 space not_found" }),
    saveFields: async () => ({ ok: true }),
    addOptions: async () => ({ ok: true }),
    setValues: async () => ({ ok: true }),
    mintKey: async (m) => { const id = `sp${++n}`; spaces.add(id); return { ok: true, secret: "ikie_hk_x", space: { id, name: m.spaceName } }; },
  };
  return ikieAdmin(api);
}

sourceAdminContract([["ikie", ikie]]);
