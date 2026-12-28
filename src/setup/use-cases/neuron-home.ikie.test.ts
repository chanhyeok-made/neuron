/**
 * neuron 집 세우기 계약(__fixtures__/neuron-home-contract)을 ikie 흉내 원천으로 돌린다(관계 칸의 대상까지 본다)
 * @intent rule:neuron.one-click@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import { ikieAdmin, type IkieApi, type IkieFieldInput } from "../adapters/ikie-setup";
import { ikieSource } from "../adapters/ikie-source";
import type { DocSource } from "../ports";
import { neuronHomeContract, type Rig } from "./__fixtures__/neuron-home-contract";

function ikie(): Rig {
  const spaces = new Set<string>(), saved = new Map<string, IkieFieldInput[]>();
  let n = 0;
  const api: IkieApi = {
    calendars: async () => ({ ok: true, calendars: [], space: { can: true, made: null } }),
    createSpace: async () => { const id = `sp${++n}`; spaces.add(id); return { ok: true, id }; },
    createDoc: async (d) => (d.spaceId && spaces.has(d.spaceId) ? { ok: true, id: `doc${++n}` } : { ok: false, error: "HTTP 404 space not_found" }),
    saveFields: async (id, f) => { saved.set(id, [...(saved.get(id) ?? []), ...f]); return { ok: true }; },
    addOptions: async () => ({ ok: true }),
    setValues: async () => ({ ok: true }),
  };
  const read = { read: async (id: string) => ({ ok: true, revision: 1, body: "", fields: (saved.get(id) ?? []).map((f) => ({ name: f.name, type: f.type, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease })) }) } as unknown as DocSource;
  return { admin: ikieAdmin(api), shapeAt: (space) => ikieSource({ home: space }, api, read), fieldsOf: (id) => saved.get(id) ?? [], kind: "ikie", targets: true };
}

neuronHomeContract([["ikie", ikie]]);
