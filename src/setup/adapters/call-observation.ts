/** Node HTTP 어댑터의 공통 입력 문. 원본 UTF-8 검사·정규화 뒤에만 해시한다.
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1
 */
import { createHash } from "node:crypto";
import { parseCallObservation, type CallObservationEvent, type CallObservationProblem } from "../../contracts/call-observation";

export type CallObservationRead =
  | { ok: true; event: CallObservationEvent; canonicalJson: string; canonicalPayloadSha256: string }
  | { ok: false; reason: CallObservationProblem };

/** raw는 body parser 앞에서 얻은 원본 bytes다. 인증 scope·서버 수신 사실은 포함하지 않는다. */
export function readCallObservation(raw: Uint8Array): CallObservationRead {
  const parsed = parseCallObservation(raw);
  if (!parsed.ok) return parsed;
  return { ...parsed, canonicalPayloadSha256: createHash("sha256").update(parsed.canonicalJson, "utf8").digest("hex") };
}
