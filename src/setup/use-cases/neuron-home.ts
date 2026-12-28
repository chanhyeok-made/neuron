/**
 * 쓰임새: 빈 곳에 neuron 집을 세운다(`dna home new`). 키의 공간(이미 만든 것이 있으면 그것, 없으면 새로) 맨 위에 집의 부분(메타·전역 원칙·제안함·제보함·제품 표·프로젝트 목록)을
 * 문서로 두고 칸을 더한 뒤, 조직 값 home(contracts/org.json에 옮길 칸)을 돌려준다. 메타·전역 원칙은 빈 데이터베이스로 세운다(첫 행을 무엇으로 채울지는 사람의 결정).
 * 원천을 모른다: 세우기 포트(SourceAdmin)와 그 공간의 칸 더하기(SourceStore.addFields)만 부른다. 같은 시나리오를 메모리 원천과 기본 원천 흉내 위에서 돌린다
 * @intent rule:neuron.one-click@1 rule:neuron.abstract-first@1 principle:data.fail-loudly@1
 */
import type { Org } from "../../contracts/org";
import type { Result, SourceAdmin, SourceStore } from "../domain/source-schema";
import { neuronHomeParts, homeBlockOf, type HomePart } from "../domain/neuron-home";

export async function newNeuronHome(admin: SourceAdmin, shapeAt: (space: string) => Pick<SourceStore, "addFields">, name: string, topics: readonly string[]): Promise<Result<{ home: Org["home"]; made: boolean }>> {
  if (!name.trim()) return { ok: false, error: "neuron 집 이름이 비었어요" };
  if (!topics.length) return { ok: false, error: "전역 원칙 주제가 없어요(principles-data 같은 이름을 하나 이상)" };
  const st = await admin.standing();
  if (!st.ok) return st;
  const h = st.view.home;
  // 이미 만든 공간, 또는 사람이 앱에서 공간을 먼저 만들고 그 하나에 쓰기를 준 키: 그 공간에 세운다. 아니면 키가 공간을 만든다
  const given = h.made ?? (h.writable?.length === 1 ? h.writable[0] : undefined);
  if (!given && !(h.can && admin.makeHome)) return { ok: false, error: "키가 neuron 집 공간을 만들 수 없어요: 공간 만들기를 켠 키로, 또는 빈 공간 하나에 쓰기를 준 키로 다시 불러요" };
  let space: string;
  if (given) space = given.id;
  else {
    const m = await admin.makeHome!(name);
    if (!m.ok) return m;
    space = m.id;
  }
  const made: { part: HomePart; id: string }[] = [];
  const say = (what: string, error: string) => ({ ok: false as const, error: `${what}: ${error}${made.length ? ` (공간 ${space}에 만든 것: ${made.map((m) => `${m.part.title} ${m.id}`).join(", ")})` : ""}` });
  for (const part of neuronHomeParts(name, topics)) {
    const doc = await admin.addTop(space, part.title, part.body);
    if (!doc.ok) return say(`${part.title}을 만들지 못했어요`, doc.error);
    made.push({ part, id: doc.id });
  }
  const shape = shapeAt(space);
  for (const m of made) {
    const r = await shape.addFields(m.id, m.part.fields, m.part.rows);
    if (!r.ok) return say(`${m.part.title}(${m.id})에 칸을 두지 못했어요`, r.error);
  }
  return { ok: true, home: homeBlockOf(space, made), made: !given };
}
