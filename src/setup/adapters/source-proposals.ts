/**
 * 부분 제안함(Proposals)을 원천 포트(Source) 위에: 제안함은 neuron 집의 데이터베이스 하나이고 제안 하나가 행 하나다(칸은 domain/source-config PROPOSAL_SCHEMA).
 * 원천 종류를 모른다: 원천 어댑터가 Source만 주면 같은 구현이 돈다(두 번째 원천이 와도 이 코드를 고치지 않는다).
 * 내기는 넣기만(appendOnly, 이식한 저장소 키는 제안함에 읽기·넣기만 있다), 열기는 열린 행(OPEN_PROPOSAL, 세션 시작 훅과 같은 뜻), 읽기는 행의 글과 링크, 끝내기는 결과 한 줄을 글 끝에 붙이고 상태를 끝남으로.
 * 끝낸 결과는 글에 남아 읽기(read)가 그대로 돌려준다. 결과를 먼저 붙인다: 상태만 바뀌고 결과가 빠진 제안이 남지 않게(붙이고 상태를 못 바꾸면 다시 끝내면 된다)
 * 설계 9611e4f1 6차례, 조정 결정 전화 대화 46bb7a577d098631af8f 차례 27
 * @intent rule:neuron.abstract-first@1 principle:code.one-implementation@1 principle:code.ports-adapters@1
 */
import { isOpenProposal, PROPOSAL_FIELDS as F, PROPOSAL_STATES } from "../domain/source-config";
import type { Source } from "../domain/source-schema";
import type { Proposals } from "../ports";

export function sourceProposals(src: Pick<Source, "add" | "rows" | "read" | "set" | "append">): Proposals {
  return {
    async send(box, p) {
      const r = await src.add(box, { title: p.title, body: p.notes ?? "", values: { ...(p.repo ? { [F.repo]: p.repo } : {}), ...(p.link ? { [F.link]: p.link } : {}), [F.state]: PROPOSAL_STATES.open } }, { appendOnly: true });
      return r.ok ? { ok: true, id: r.id } : { ok: false, error: r.error };
    },
    async open(box) {
      const r = await src.rows(box);
      if (!r.ok) return { ok: false, error: r.error };
      return { ok: true, items: r.rows.filter((x) => isOpenProposal(x.values)).map((x) => ({ id: x.id, title: x.title })) };
    },
    async read(id) {
      const d = await src.read(id);
      if (!d.ok) return { ok: false, error: d.error };
      const link = d.row?.[F.link], repo = d.row?.[F.repo];
      return { ok: true, notes: d.body, links: typeof link === "string" && link ? [{ url: link, title: String(repo ?? "") }] : [] };
    },
    async close(id, note) {
      const a = await src.append(id, note);
      if (!a.ok) return { ok: false, error: a.error };
      const s = await src.set(id, { [F.state]: PROPOSAL_STATES.done });
      return s.ok ? { ok: true } : { ok: false, error: s.error };
    },
  };
}
