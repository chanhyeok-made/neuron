/**
 * 입구 스크립트(session.mjs·agent.mjs)가 원천을 neuron에서 읽는 길(걸음 8, 대화 e2d87d4b7d9755ca36b7). 두 스크립트가 같은 글을 싣는다(한 구현).
 * 조직에 neuron이 있으면 neuron 길만 쓴다(선언의 원천 길은 걷었다, 대화 e2d87d4b7d9755ca36b7 차례 152)
 * @intent principle:code.side-by-side@1 principle:code.one-implementation@1
 */

/** 스크립트에 싣는 neuron 함수의 이름(adapters/sources neuronRead): 읽기(wire)와 쓰기(write, 쓰기 넘김 2단계) */
export type NeuronReadNames = {
  /** 확인표 하나를 기한까지 나눠 쓰는 길을 짓는 함수(adapters/neuron-assertion assertionBearer) */
  readonly bearer: string;
  readonly wire: Readonly<Record<"send" | "docCall" | "docOf" | "pageCall" | "pageOf" | "rowsCall" | "rowsOf", string>>;
  readonly write: Readonly<Record<"addCall" | "setCall" | "setTextCall" | "appendCall" | "addFieldsCall" | "addedOf", string>>;
};

/**
 * 확인표가 없는 문(CI·사람 손)이 neuron에 드는 서비스 열쇠의 환경 이름. 자리는 확인표로, CI는 저장소 비밀 NEURON_KEY(읽기 구성원 dna-ci의 열쇠)로 든다.
 * 둘 다 없으면 원천을 읽지 못했다고 멈춘다(다른 원천으로 돌아가지 않는다, rule:neuron.key-no-fallback)
 */
export const NEURON_KEY_ENV = "NEURON_KEY";
/** 원천을 읽는 데 바라는 비밀: 조직에 neuron이 있으면 NEURON_KEY(자리는 확인표가 대신한다), 없으면 선언의 원천 키 */
export const sourceSecretOf = (neuron: unknown, keyEnv: string | undefined): string | undefined => (neuron ? NEURON_KEY_ENV : keyEnv);

/** 조직에 neuron이 있는데 이 문에 neuron 길(확인표·NEURON_KEY)이 없을 때 스크립트가 내는 까닭: 선언의 원천으로 돌아가지 않는다(rule:org.source-in-neuron, rule:neuron.key-no-fallback) */
export const NO_DRAW = `원천 정본은 neuron인데 이 문엔 neuron에 닿을 길이 없어요: 자리는 전화망 확인표 열쇠를 세션에 주고, CI·손은 neuron 읽기 열쇠를 ${NEURON_KEY_ENV}로 줘요. 선언의 원천으로 돌아가지 않아요`;
/** 조직에 neuron이 있으면 주소·aud와 확인표 자리(환경 이름)·서비스 열쇠 자리, 없으면 null(지금 원천만) */
export const neuronDrawConf = (neuron: { url: string; aud: string; org?: string } | undefined, env: { assertionUrl: string; assertionKey: string }): { url: string; aud: string; org?: string; urlEnv: string; keyEnv: string; serviceKeyEnv: string } | null =>
  neuron ? { url: neuron.url, aud: neuron.aud, ...(neuron.org ? { org: neuron.org } : {}), urlEnv: env.assertionUrl, keyEnv: env.assertionKey, serviceKeyEnv: NEURON_KEY_ENV } : null;

/**
 * neuron 읽기 길을 스크립트에 싣는 글: drawRead(보내기와 요청 짓기·답 읽기, 확인표는 자리의 번호로 범위마다 하나 받아 나눠 쓴다: 함께 나간 읽기 셋이 표를 셋 받던 것을 하나로 줄였다. 표 받기의 한도는 표를 받으러 나선 부름의 것이라, 한도 뒤에 남은 요청이 프로세스를 붙들지 않는다)와 draw(이 부름의 상태).
 * 스크립트에 C.draw(neuronDrawConf)·env·Clock이 있어야 한다. 길이 없으면(r null) drawRead는 null. r의 함수들을 스크립트에 옮겨 실어야 한다
 */
export function drawRuntime(r: NeuronReadNames | null): string {
  const sendWith = (scope: "read" | "write") => `async (q, wait) => {
  const end = Clock.now() + wait;
  let key = env[C.draw.serviceKeyEnv];
  if (env[C.draw.urlEnv] && env[C.draw.keyEnv]) try {
    draw.${scope} ??= ${r!.bearer}({ url: env[C.draw.urlEnv], key: env[C.draw.keyEnv], aud: C.draw.aud, scope: "${scope}" }, (u, o) => globalThis['fetch'](u, { ...o, signal: AbortSignal.timeout(draw.wait) }), () => Clock.now());
    draw.wait = wait;
    key = await draw.${scope}();
  } catch (e) { return { error: "neuron 확인표: " + e.message, noAccess: true }; }
  return ${r!.wire.send}({ where: C.draw.url, key, conf: C.draw.org ? { org: C.draw.org } : {} }, q, Math.max(1, end - Clock.now()));
}`;
  return `// 원천의 neuron 길(걸음 8·쓰기 넘김): 조직에 neuron이 있으면(C.draw) neuron이 정본이라 읽기·쓰기 모두 neuron으로만 간다. 그 길이 없으면 선언의 원천으로 돌아가지 않고 NO_DRAW로 실패한다
const NO_DRAW = ${JSON.stringify(NO_DRAW)};
const draw = { wrote: false, fell: null, read: null, write: null, wait: 0 };
const drawRead = ${r ? `C.draw ? { ready: Boolean((env[C.draw.urlEnv] && env[C.draw.keyEnv]) || env[C.draw.serviceKeyEnv]), docCall: ${r.wire.docCall}, docOf: ${r.wire.docOf}, pageCall: ${r.wire.pageCall}, pageOf: ${r.wire.pageOf}, rowsCall: ${r.wire.rowsCall}, rowsOf: ${r.wire.rowsOf}, send: ${sendWith("read")} } : null` : "null"};
// neuron 쓰기(쓰기 넘김 2단계): 확인표나 서비스 열쇠(NEURON_KEY)가 있을 때만. 정본이 neuron이라 지금 원천으로 돌아가 쓰지 않는다(새 행의 id를 neuron이 정한다, principle:data.fixed-ids)
const drawWrite = ${r ? `C.draw && ((env[C.draw.urlEnv] && env[C.draw.keyEnv]) || env[C.draw.serviceKeyEnv]) ? { addCall: ${r.write.addCall}, setCall: ${r.write.setCall}, setTextCall: ${r.write.setTextCall}, appendCall: ${r.write.appendCall}, addFieldsCall: ${r.write.addFieldsCall}, addedOf: ${r.write.addedOf}, send: ${sendWith("write")} } : null` : "null"};`;
}
