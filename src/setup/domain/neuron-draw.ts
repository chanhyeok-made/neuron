/**
 * 입구 스크립트(session.mjs·agent.mjs)가 원천을 neuron에서 읽는 길(걸음 8, 대화 e2d87d4b7d9755ca36b7). 두 스크립트가 같은 글을 싣는다(한 구현).
 * 지금 원천 길을 걷을 때 neuron 길만 남긴다
 * @intent principle:code.side-by-side@1 principle:code.one-implementation@1
 */

/** 스크립트에 싣는 neuron 읽기 함수의 이름(adapters/sources neuronRead.wire) */
export type NeuronReadNames = { readonly token: string; readonly wire: Readonly<Record<"send" | "docCall" | "docOf" | "pageCall" | "pageOf" | "rowsCall" | "rowsOf", string>> };

/** 조직에 neuron이 있으면 주소·aud와 확인표 자리(환경 이름), 없으면 null(지금 원천만) */
export const neuronDrawConf = (neuron: { url: string; aud: string } | undefined, env: { assertionUrl: string; assertionKey: string }): { url: string; aud: string; urlEnv: string; keyEnv: string } | null =>
  neuron ? { url: neuron.url, aud: neuron.aud, urlEnv: env.assertionUrl, keyEnv: env.assertionKey } : null;

/**
 * neuron 읽기 길을 스크립트에 싣는 글: drawRead(보내기와 요청 짓기·답 읽기, 확인표는 자리의 번호로 받아 끝나기 30초 전까지 다시 쓴다)와 draw(이 부름의 상태).
 * 스크립트에 C.draw(neuronDrawConf)·env·Clock이 있어야 한다. 길이 없으면(r null) drawRead는 null. r의 함수들을 스크립트에 옮겨 실어야 한다
 */
export function drawRuntime(r: NeuronReadNames | null): string {
  return `// 원천 읽기의 neuron 길(걸음 8): neuron 먼저 읽고, 못 읽으면 지금 원천으로 돌아가 까닭을 남긴다
const draw = { wrote: false, fell: null, token: null };
const drawRead = ${r ? `C.draw ? { ready: Boolean(env[C.draw.urlEnv] && env[C.draw.keyEnv]), docCall: ${r.wire.docCall}, docOf: ${r.wire.docOf}, pageCall: ${r.wire.pageCall}, pageOf: ${r.wire.pageOf}, rowsCall: ${r.wire.rowsCall}, rowsOf: ${r.wire.rowsOf}, send: async (q, wait) => {
  const end = Clock.now() + wait;
  if (!draw.token || Clock.now() > draw.token.exp - 30000) {
    try { draw.token = await ${r.token}({ url: env[C.draw.urlEnv], key: env[C.draw.keyEnv], aud: C.draw.aud, scope: "read" }, (u, o) => globalThis['fetch'](u, { ...o, signal: AbortSignal.timeout(wait) })); }
    catch (e) { return { error: "neuron 확인표: " + e.message, noAccess: true }; }
  }
  return ${r.wire.send}({ where: C.draw.url, key: draw.token.token, conf: {} }, q, Math.max(1, end - Clock.now()));
} } : null` : "null"};`;
}
