/**
 * neuron의 읽기 길(경로)을 원천 읽기 포트 모양으로: 경로가 문서 id이고 답 JSON이 글이다. 기기 사본 층(snapshotDocs)을 그대로 씌우려고 둔다.
 * 닿지 못한 것(연결 끊김·408·429·5xx)만 network라 사본으로 답할 수 있다. 권한(401·403)과 그 밖은 까닭 없이 실패한다: 옛 사본으로 돌아가지 않는다
 * @intent principle:code.ports-adapters@1 principle:code.one-implementation@1 rule:neuron.key-no-fallback@1
 */
import type { DocSource } from "../ports";
import type { NeuronGet } from "./neuron-source";

const REACH = / (408|429|5\d\d): /;
/** fetch가 답을 받지 못하면 TypeError, 시간이 넘으면 TimeoutError를 던진다 */
const unreached = (e: Error) => e instanceof TypeError || e.name === "TimeoutError" || REACH.test(e.message);

export const jsonDocs = (get: NeuronGet): Pick<DocSource, "read"> => ({
  read: async (path) => {
    try { return { ok: true, revision: 0, body: JSON.stringify(await get(path)) }; } catch (e) {
      const err = e as Error;
      return { ok: false, error: err.message, ...(unreached(err) ? { cause: "network" as const } : {}) };
    }
  },
});
