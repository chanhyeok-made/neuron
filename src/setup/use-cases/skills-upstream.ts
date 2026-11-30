/**
 * 쓰임새: 선반의 바깥 스킬마다 원본이 고정 커밋 뒤로 바뀌었나(contracts/skills). 같은 저장소·커밋은 한 번만 묻는다.
 * 판정이 딱 갈리는 계산이라 저장하지 않고 부를 때마다 센다(principle:data.facts-only). 선반 돌보기 루틴이 돌 때마다 부른다
 * @intent principle:meta.versioned@2 principle:data.facts-only@3 principle:code.decisive-checks@1
 */
import { filesUnder, type ShelfIndex, type UpstreamResult } from "../../contracts/skills";
import type { ShelfUpstream } from "../ports";

export async function shelfUpstream(index: ShelfIndex, up: ShelfUpstream): Promise<UpstreamResult[]> {
  const outside = Object.entries(index.skills).flatMap(([name, e]) => (e.source ? [{ name, ...e.source }] : [])).sort((a, b) => a.name.localeCompare(b.name));
  const asked = new Map<string, ReturnType<ShelfUpstream["changes"]>>();
  for (const s of outside) { const k = `${s.repo}@${s.commit}`; if (!asked.has(k)) asked.set(k, up.changes(s.repo, s.commit)); }
  return Promise.all(outside.map(async (s): Promise<UpstreamResult> => {
    const r = await asked.get(`${s.repo}@${s.commit}`)!;
    const base = { name: s.name, repo: s.repo, commit: s.commit };
    return r.ok ? { ...base, ok: true, head: r.head, changed: filesUnder(s.path, r.files), truncated: r.truncated } : { ...base, ok: false, error: r.error };
  }));
}
