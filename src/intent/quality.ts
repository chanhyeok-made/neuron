/**
 * 원천 데이터베이스의 내용 품질(순수): 모양(칸·id·판)은 rows.ts·lint.ts가 보고, 여기는 원칙 위반을 정확히 가를 수 있는 것만 본다.
 * 숫자를 지어낸 상한(긴 행), 원칙이 아닌 정리(빈 칸·같은 층 여럿), 글을 어림으로 읽는 검사는 두지 않는다(2026-11-03·2026-11-05 결정: 판정이 딱 갈리는 검사만 두고, 애매한 검사를 덧바르지 않는다)
 * @intent rule:neuron.nodes@1 rule:neuron.checks-guard@1
 */
import { PARENT_RELATIONS } from "./vocabulary";

export type QualityRow = { title: string; body: string; values: Readonly<Record<string, unknown>> };
export type QualityDoc = { topic: string; rows: readonly QualityRow[] };

const empty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
/** 행이 가리킨 부모 id들(속한 관계): 관계 칸은 가리킨 행 목록, 글 칸이면 `id` */
const parentsOf = (r: QualityRow): string[] => [...PARENT_RELATIONS].flatMap((rel) => {
  const v = r.values[rel];
  if (typeof v === "string") return [...v.matchAll(/`([^`@]+)(?:@\d+)?`/g)].map((m) => m[1]!);
  return Array.isArray(v) ? v.flatMap((t) => (typeof t?.values?.id === "string" ? [t.values.id as string] : [])) : [];
});
const idOf = (r: QualityRow) => (typeof r.values.id === "string" ? r.values.id : r.title);

/** 원천 데이터베이스들의 내용 품질 알림: 세 겹을 넘는 마디(meta.progressive), 옮긴 곳 없는 안 씀 행(이은 의도를 따라갈 수 없다) */
export function qualityFindings(docs: readonly QualityDoc[]): string[] {
  const out: string[] = [];
  // 깊이: 층 → 행 → 아래 행까지. 아래 행의 아래 행은 한 번에 한 단계씩 부르더라도 여러 번 따라가야 닿아 덜 읽힌다(Skills: 참조는 한 단계)
  const parents = new Map(docs.flatMap((d) => d.rows.map((r) => [idOf(r), parentsOf(r)] as const)));
  for (const d of docs) for (const r of d.rows) for (const p of parentsOf(r)) if (parents.get(p)?.length) out.push(`원천 ${d.topic}의 ${idOf(r)}: ${p}의 아래 마디인데 ${p}도 아래 마디예요: 층 → 행 → 아래 행, 세 겹까지만 둬요(부모의 부모 아래로 올려요)`);
  for (const d of docs) for (const r of d.rows) if (r.values["상태"] === "안 씀" && empty(r.values["옮긴 곳"])) out.push(`원천 ${d.topic}의 ${idOf(r)}: 안 씀인데 옮긴 곳이 없어요: 이은 의도를 옮긴 곳에 적거나 행을 지워요`);
  return out;
}
