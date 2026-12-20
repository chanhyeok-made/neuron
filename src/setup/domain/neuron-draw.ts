/**
 * 입구 스크립트(session.mjs·agent.mjs)가 원천을 neuron에서 읽는 길(걸음 8, 대화 e2d87d4b7d9755ca36b7). 두 스크립트가 같은 글을 싣는다(한 구현).
 * 지금 원천 길을 걷을 때 neuron 길만 남긴다
 * @intent principle:code.side-by-side@1 principle:code.one-implementation@1
 */

/** 스크립트에 싣는 neuron 함수의 이름(adapters/sources neuronRead): 읽기(wire)와 쓰기(write, 쓰기 넘김 2단계) */
export type NeuronReadNames = {
  readonly token: string;
  readonly wire: Readonly<Record<"send" | "docCall" | "docOf" | "pageCall" | "pageOf" | "rowsCall" | "rowsOf", string>>;
  readonly write: Readonly<Record<"addCall" | "setCall" | "setTextCall" | "appendCall" | "addFieldsCall" | "addedOf", string>>;
};

/**
 * 확인표가 없는 문(CI·사람 손)이 neuron에 드는 서비스 열쇠의 환경 이름. 자리는 확인표로, CI는 저장소 비밀 NEURON_KEY(읽기 구성원 dna-ci의 열쇠)로 든다.
 * 둘 다 없으면 원천을 읽지 못했다고 멈춘다(다른 원천으로 돌아가지 않는다, rule:dna.key-no-fallback)
 */
export const NEURON_KEY_ENV = "NEURON_KEY";
/** 원천을 읽는 데 바라는 비밀: 조직에 neuron이 있으면 NEURON_KEY(자리는 확인표가 대신한다), 없으면 선언의 원천 키 */
export const sourceSecretOf = (neuron: unknown, keyEnv: string | undefined): string | undefined => (neuron ? NEURON_KEY_ENV : keyEnv);

/** 조직에 neuron이 있으면 주소·aud와 확인표 자리(환경 이름)·서비스 열쇠 자리, 없으면 null(지금 원천만) */
export const neuronDrawConf = (neuron: { url: string; aud: string } | undefined, env: { assertionUrl: string; assertionKey: string }): { url: string; aud: string; urlEnv: string; keyEnv: string; serviceKeyEnv: string } | null =>
  neuron ? { url: neuron.url, aud: neuron.aud, urlEnv: env.assertionUrl, keyEnv: env.assertionKey, serviceKeyEnv: NEURON_KEY_ENV } : null;

/**
 * neuron 읽기 길을 스크립트에 싣는 글: drawRead(보내기와 요청 짓기·답 읽기, 확인표는 자리의 번호로 받아 끝나기 30초 전까지 다시 쓴다)와 draw(이 부름의 상태).
 * 스크립트에 C.draw(neuronDrawConf)·env·Clock이 있어야 한다. 길이 없으면(r null) drawRead는 null. r의 함수들을 스크립트에 옮겨 실어야 한다
 */
export function drawRuntime(r: NeuronReadNames | null): string {
  const sendWith = (scope: "read" | "write", slot: string) => `async (q, wait) => {
  const end = Clock.now() + wait;
  if (!draw.${slot} || Clock.now() > draw.${slot}.exp - 30000) {
    if (!(env[C.draw.urlEnv] && env[C.draw.keyEnv])) draw.${slot} = { token: env[C.draw.serviceKeyEnv], exp: Infinity };
    else try { draw.${slot} = await ${r!.token}({ url: env[C.draw.urlEnv], key: env[C.draw.keyEnv], aud: C.draw.aud, scope: "${scope}" }, (u, o) => globalThis['fetch'](u, { ...o, signal: AbortSignal.timeout(wait) })); }
    catch (e) { return { error: "neuron 확인표: " + e.message, noAccess: true }; }
  }
  return ${r!.wire.send}({ where: C.draw.url, key: draw.${slot}.token, conf: {} }, q, Math.max(1, end - Clock.now()));
}`;
  return `// 원천의 neuron 길(걸음 8·쓰기 넘김): 확인표가 있으면 neuron이 정본이라 읽기·쓰기 모두 neuron으로 간다. 읽기만 못 읽으면 지금 원천으로 돌아가 까닭을 남긴다
const draw = { wrote: false, fell: null, token: null, wtoken: null };
const drawRead = ${r ? `C.draw ? { ready: Boolean((env[C.draw.urlEnv] && env[C.draw.keyEnv]) || env[C.draw.serviceKeyEnv]), docCall: ${r.wire.docCall}, docOf: ${r.wire.docOf}, pageCall: ${r.wire.pageCall}, pageOf: ${r.wire.pageOf}, rowsCall: ${r.wire.rowsCall}, rowsOf: ${r.wire.rowsOf}, send: ${sendWith("read", "token")} } : null` : "null"};
// neuron 쓰기(쓰기 넘김 2단계): 확인표나 서비스 열쇠(NEURON_KEY)가 있을 때만. 정본이 neuron이라 지금 원천으로 돌아가 쓰지 않는다(새 행의 id를 neuron이 정한다, principle:data.fixed-ids)
const drawWrite = ${r ? `C.draw && ((env[C.draw.urlEnv] && env[C.draw.keyEnv]) || env[C.draw.serviceKeyEnv]) ? { addCall: ${r.write.addCall}, setCall: ${r.write.setCall}, setTextCall: ${r.write.setTextCall}, appendCall: ${r.write.appendCall}, addFieldsCall: ${r.write.addFieldsCall}, addedOf: ${r.write.addedOf}, send: ${sendWith("write", "wtoken")} } : null` : "null"};`;
}
