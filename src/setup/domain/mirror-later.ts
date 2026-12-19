/**
 * 원천에 바로 쓰는 입구 스크립트(session.mjs·agent.mjs)의 나란히 쓰기(설계 95cb1896 9절 가, 대화 e2d87d4b7d9755ca36b7).
 * 스크립트는 정본에 쓴 요청마다 같은 쓰기의 그림자 요청(storeCallOfWrite)을 모아 두었다가, 끝날 때 dna 명령(source-mirror)을 떼어 띄운다.
 * 그 명령이 문(cli)의 나란히 쓰기와 같은 함수(mirrorFollow)로 neuron에 따라 쓰고 되읽어 견주고 재기 source.mirrored를 남긴다: 견줌·확인표·재기는 꾸러미에 하나만 있다(principle:code.one-implementation).
 * 쓰기 넘김 2단계(0.617.0)부터 이 판이 만드는 스크립트는 neuron에 바로 써서 따라 쓰기를 넘기지 않는다. 남은 것은 옛 판 스크립트가 넘긴 파일을 읽는 쪽뿐이다
 * @until 2027-02-28 자리들의 스크립트가 0.617.0 위로 다시 만들어지면 source-mirror 명령과 이 파일을 걷는다
 * @intent principle:code.side-by-side@1 principle:code.one-implementation@1 principle:code.contain-failure@1
 */
/** 따라 쓰기 하나(스크립트가 파일로 넘기고 명령이 읽는 모양): 그림자 요청, 되읽어 견줄 문서 id(없으면 쓰기가 됐나만), 되읽나 */
export type MirrorLater = { call: { op: string; [k: string]: unknown }; id: string | null; reread: boolean };

/** 넘긴 파일의 글 → 따라 쓰기들(들어오는 경계에서 한 번 모양을 본다). 모양이 틀리면 까닭 */
export function mirrorLaterOf(text: string): MirrorLater[] | { error: string } {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { error: "따라 쓰기 파일이 JSON이 아니에요" }; }
  if (!Array.isArray(v)) return { error: "따라 쓰기 파일은 목록이어야 해요" };
  const ok = (x: unknown): x is MirrorLater => {
    const o = x as Record<string, unknown> | null;
    return !!o && typeof o === "object" && !!o.call && typeof o.call === "object" && typeof (o.call as { op?: unknown }).op === "string" && (o.id === null || typeof o.id === "string") && typeof o.reread === "boolean";
  };
  const bad = v.findIndex((x) => !ok(x));
  return bad >= 0 ? { error: `따라 쓰기 ${bad + 1}째 줄의 모양이 틀렸어요({ call: { op }, id, reread })` } : (v as MirrorLater[]);
}
