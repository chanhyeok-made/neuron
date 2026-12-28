/**
 * 시험이 끼운 하네스만 남긴 조립을 둔다: 깐 조립(우리 것이든 다른 조립이든)에서 이 id의 하네스와 그 하네스를 섬기는 어댑터만 고른다(어댑터의 serves도 고른 하네스로 줄인다).
 * 하네스 구현을 이름으로 가져오지 않으니, 조립에 하네스를 더하거나 빼도 이 시험의 기대는 그대로다(pi를 빼고 다시 끼운 시험, 조정 전화 대화 efd9925c32c1a7ef9414 차례 3).
 * 조립에 없는 id를 달라면 멈춘다: 그 시험은 그 하네스 없이는 뜻이 없다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */
import { assembly, installAssembly } from "../assembly";

export function onlyHarnesses(ids: readonly string[]): void {
  const a = assembly(), h = a.harnesses;
  const missing = ids.filter((id) => !h.scripts.some((s) => s.harness.id === id));
  if (missing.length) throw new Error(`이 조립에 없는 하네스예요: ${missing.join(", ")}`);
  const keep = (id: string) => ids.includes(id);
  installAssembly({
    ...a,
    harnesses: {
      probes: h.probes.filter((p) => keep(p.id)),
      scripts: h.scripts.filter((s) => keep(s.harness.id)),
      agents: Object.fromEntries(Object.entries(h.agents).flatMap(([id, ad]) => (ad.serves.some(keep) ? [[id, { ...ad, serves: ad.serves.filter(keep) }]] : []))),
    },
  });
}
