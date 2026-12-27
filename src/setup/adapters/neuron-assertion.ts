/**
 * 전화망 확인표로 neuron에 드는 길(걸음 2 자리마다): 자리는 서비스 열쇠 없이 자기 번호의 확인표(전화망이 내주는 5분짜리 서명 글, 받는 곳·열쇠 이름은 조립의 전화기 env)를 내고,
 * neuron은 그 번호를 구성원으로 읽는다. 그래서 쓰기 기록(item_changes.by)이 자리마다 남고 자리마다 나눈 권한이 그대로 선다(rule:dna.key-no-fallback).
 * 받은 표는 기한 30초 전까지 다시 쓰고, 그 뒤 부르면 새로 받는다. 못 받으면 까닭(상태·본문)을 달아 던진다(조용히 다른 열쇠로 가지 않는다)
 * @intent rule:dna.key-no-fallback@1 rule:dna.abstract-first@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import type { NeuronBearer } from "./neuron-source";

/** 확인표를 받을 곳과 그 열쇠, 받는 쪽 이름(aud), 범위(read·write 하나: 전화망은 하나만 받는다) */
export type AssertionAsk = { url: string; key: string; aud: string; scope: "read" | "write" };

/**
 * 확인표 하나를 받는다(던진다: 못 받으면 까닭). 입구 스크립트에 이름으로 옮겨 실리니 스스로 완결되고 가져온 이름을 부르지 않는다.
 * assertionBearer가 같은 함수로 받는다(구현 하나).
 * reuse: neuron 서버는 같은 표를 여러 번 받으니, 자리의 창구가 쥔 산 표를 다시 줘도 된다고 밝힌다(프로세스마다 새 표를 기다리지 않게. 칸을 모르는 창구는 새 표를 준다)
 */
export async function assertionTokenOf(ask: AssertionAsk, fetcher: typeof fetch): Promise<{ token: string; exp: number }> {
  const r = await fetcher(ask.url, { method: "POST", headers: { authorization: "Bearer " + ask.key, "content-type": "application/json" }, body: JSON.stringify({ aud: ask.aud, scope: ask.scope, reuse: true }) });
  if (!r.ok) throw new Error("전화망 확인표(" + ask.aud + " " + ask.scope + ")를 받지 못했어요 " + r.status + ": " + (await r.text()));
  const j = (await r.json()) as { token?: unknown; exp?: unknown };
  const exp = typeof j.exp === "string" ? Date.parse(j.exp) : NaN;
  if (typeof j.token !== "string" || Number.isNaN(exp)) throw new Error("전화망 확인표 답의 모양이 틀렸어요(token 글과 exp 시각 글이 있어야 해요)");
  return { token: j.token, exp };
}

/** 확인표 하나를 기한 30초 전까지 나눠 쓰는 길. 입구 스크립트에도 같은 함수가 실린다(domain/neuron-draw): 가져온 이름은 함께 싣는 assertionTokenOf만 부른다 */
export function assertionBearer(ask: AssertionAsk, fetcher: typeof fetch = fetch, now: () => number = Date.now): NeuronBearer {
  const early = 30_000;
  let held: { token: string; exp: number } | undefined;
  let pending: Promise<string> | undefined;
  const fetchOne = async () => {
    held = await assertionTokenOf(ask, fetcher);
    return held.token;
  };
  return async () => {
    if (held && now() < held.exp - early) return held.token;
    // 같이 부른 길들은 받는 중인 하나를 기다린다(표를 여럿 받지 않게)
    return (pending ??= fetchOne().finally(() => { pending = undefined; }));
  };
}
