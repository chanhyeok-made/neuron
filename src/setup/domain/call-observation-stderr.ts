/**
 * 활성 v1 호출의 stderr 바이트 분리. JSON/HTTP/시계/정책 판정은 모른다.
 * 계약: 0841b84d-e4c9-425c-92e7-8e891fc4faa6 판5 §3–4.
 * 정확한 예약 접두사가 있으면 무효·초과·예산 소진에도 정책 채널에서 제거한다.
 * 실행 어댑터는 정책 maxBuffer에 세기 전에 이 분리를 수행해야 한다.
 * @intent principle:code.ports-adapters@1 principle:code.checked-at-boundary@1
 */
export type ObservationFrame =
  | { kind: "frame"; bytes: Uint8Array; endedByLf: boolean }
  | { kind: "oversize" };

export type SplitStderr = { policy: Uint8Array[]; frames: ObservationFrame[] };

/**
 * 활성화 지원을 확인한 호출에만 생성한다. 비활성 stderr에는 적용하지 않는다.
 * policy 조각은 입력의 view일 수 있으므로 다음 읽기 전에 소비하거나 복사한다.
 * frames는 아직 신뢰할 수 없는 바이트다. UTF-8/JSON/schema/parent 검증은 다음 경계 몫.
 * capture=false는 선택 관측 중단이다. 필수 분리는 그대로 하며 중간에 중단한 줄은 복구하지 않는다.
 */
export function observationStderrSplitter(): {
  write(chunk: Uint8Array, capture: boolean): SplitStderr;
  end(capture: boolean): SplitStderr;
} {
  const prefix = new TextEncoder().encode("call-observation:");
  // JSON 상한 4096 + LF 바로 앞 CR 하나. 초과 원문은 더 쌓지 않는다.
  const frame = new Uint8Array(4097);
  let mode: "prefix" | "policy" | "reserved" = "prefix";
  let matched = 0, size = 0;
  let oversized = false, capturing = true, ended = false;

  function finishLine(out: SplitStderr, endedByLf: boolean): void {
    if (capturing) {
      const length = size - (endedByLf && size > 0 && frame[size - 1] === 13 ? 1 : 0);
      out.frames.push(oversized || length > 4096
        ? { kind: "oversize" }
        : { kind: "frame", bytes: frame.slice(0, length), endedByLf });
    }
    mode = "prefix";
    matched = size = 0;
    oversized = false;
    capturing = true;
  }

  return {
    write(chunk, capture) {
      if (ended) throw new Error("stderr already ended");
      const out: SplitStderr = { policy: [], frames: [] };
      if (!capture) capturing = false;
      let i = 0;
      while (i < chunk.length) {
        if (mode === "policy") {
          const lf = chunk.indexOf(10, i);
          const stop = lf < 0 ? chunk.length : lf + 1;
          out.policy.push(chunk.subarray(i, stop));
          i = stop;
          if (lf >= 0) { mode = "prefix"; capturing = capture; }
        } else if (mode === "prefix") {
          if (chunk[i] === prefix[matched]) {
            matched++;
            i++;
            if (matched === prefix.length) mode = "reserved";
          } else {
            if (matched) out.policy.push(prefix.slice(0, matched));
            matched = 0;
            mode = "policy";
          }
        } else {
          const lf = chunk.indexOf(10, i);
          const stop = lf < 0 ? chunk.length : lf;
          if (capturing && !oversized) {
            const count = stop - i;
            const room = frame.length - size;
            frame.set(chunk.subarray(i, i + Math.min(count, room)), size);
            size += Math.min(count, room);
            oversized = count > room;
          }
          i = stop;
          if (lf >= 0) {
            finishLine(out, true);
            capturing = capture;
            i++;
          }
        }
      }
      return out;
    },
    end(capture) {
      if (ended) throw new Error("stderr already ended");
      ended = true;
      const out: SplitStderr = { policy: [], frames: [] };
      if (!capture) capturing = false;
      if (mode === "reserved") finishLine(out, false);
      else if (mode === "prefix" && matched) out.policy.push(prefix.slice(0, matched));
      return out;
    },
  };
}
