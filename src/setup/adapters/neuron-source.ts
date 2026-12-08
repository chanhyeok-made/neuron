/**
 * neuron 원천 어댑터(걸음 2 새 그리기 나란히): 원천 포트(Source)를 neuron의 항목·관계 줄로 구현한다. 문서는 머리 항목과 행 항목에서 되읽어
 * 원천이 준 모양(SourceDoc) 그대로 돌려주므로, 모으기·모듈 17개는 바꾸지 않고 같은 코드로 돈다(rule:dna.abstract-first: 추상은 그대로, 구현만 더함).
 * 나란히 도는 동안은 읽기만 한다: 쓰기는 지금 길(원천)이 정본이라 여기서 쓰면 정본이 둘이 된다(principle:meta.one-source). 쓰기를 부르면 분명히 실패한다.
 * 항목·관계 줄은 어댑터 하나에 한 번 읽는다(세션 하나의 모으기 동안). HTTP는 포트로 받는다(시험은 가짜)
 * @intent rule:dna.abstract-first@1 principle:code.ports-adapters@1 principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
import type { ReadFailure, Source, SourceDoc } from "../../contracts/source";
import { docOfNeuron, type ItemOut, type LinkOut } from "../domain/neuron-rows";

/** neuron에 GET 하나(경로 → JSON). 실패는 던진다 */
export type NeuronGet = (path: string) => Promise<unknown>;

/** neuron 서비스 주소와 열쇠(또는 전화망 확인표)로 GET 하는 길 */
export const neuronGet = (url: string, bearer: string, fetcher: typeof fetch = fetch): NeuronGet => async (path) => {
  const r = await fetcher(`${url.replace(/\/$/, "")}${path}`, { headers: { authorization: `Bearer ${bearer}` } });
  if (!r.ok) throw new Error(`neuron GET ${path} ${r.status}: ${await r.text()}`);
  return r.json();
};

const READ_ONLY = "neuron 원천은 나란히 도는 동안 읽기만 해요(쓰기는 지금 원천이 정본)";

export function neuronSource(get: NeuronGet): Source {
  let loaded: Promise<{ items: ItemOut[]; links: LinkOut[] }> | undefined;
  const load = () => (loaded ??= Promise.all([get("/v1/items"), get("/v1/links")]).then(([i, l]) => ({
    items: (i as { items: ItemOut[] }).items, links: (l as { links: LinkOut[] }).links,
  })));
  // 가져오지 못하면 원천에 닿지 못한 것(network)으로, neuron이 모르는 문서는 까닭 없이(모으기가 키 실패처럼 막는다: 조용히 빈 문서로 두지 않는다)
  const read = async (ref: string): Promise<({ ok: true } & SourceDoc) | ({ ok: false } & ReadFailure)> => {
    let got: Awaited<ReturnType<typeof load>>;
    try { got = await load(); } catch (e) { loaded = undefined; return { ok: false, error: (e as Error).message, cause: "network" }; }
    const doc = docOfNeuron(ref, got.items, got.links);
    return doc ? { ok: true, ...doc } : { ok: false, error: `neuron에 ${ref} 문서가 없어요(들이지 않은 문서)` };
  };
  const no = async () => ({ ok: false as const, error: READ_ONLY });
  return {
    read,
    async rows(ref) {
      const d = await read(ref);
      if (!d.ok) return { ok: false, error: d.error };
      if (!d.rows) return { ok: false, error: `${ref}는 데이터베이스가 아니에요` };
      return { ok: true, rows: d.rows.map((r) => ({ id: r.id, title: r.title, body: r.body, revision: r.revision, values: r.values })) };
    },
    add: no, set: no, setText: no, append: no, addFields: no, addDoc: no,
  };
}
