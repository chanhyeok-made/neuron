/** @intent principle:code.tests-earn-place@1 */
import { describe, expect, it } from "vitest";
import { observationStderrSplitter, type ObservationFrame, type SplitStderr } from "./call-observation-stderr";

const bytes = (text: string) => new TextEncoder().encode(text);
function collect(parts: SplitStderr[]) {
  return {
    policy: Buffer.concat(parts.flatMap((p) => p.policy)),
    frames: parts.flatMap((p) => p.frames).map((f: ObservationFrame) => f.kind === "oversize" ? f : { ...f, bytes: Buffer.from(f.bytes) }),
  };
}

describe("활성 호출의 예약 stderr 바이트 분리", () => {
  it("모든 두 chunk 경계에서 일반 바이트·줄끝을 그대로 내고 예약 CRLF/EOF를 분리한다", () => {
    const raw = bytes('이유\r\ncall-observation:{"n":1}\r\n뒤\ncall-observation:{}');
    for (let cut = 0; cut <= raw.length; cut++) {
      const s = observationStderrSplitter();
      expect(collect([s.write(raw.slice(0, cut), true), s.write(raw.slice(cut), true), s.end(true)])).toEqual({
        policy: Buffer.from("이유\r\n뒤\n"),
        frames: [
          { kind: "frame", bytes: Buffer.from('{"n":1}'), endedByLf: true },
          { kind: "frame", bytes: Buffer.from("{}"), endedByLf: false },
        ],
      });
    }
  });

  it("W=0에도 무효·잘린 예약 줄을 제거하고 원래 차단 이유만 전달한다", () => {
    const s = observationStderrSplitter();
    expect(collect([
      s.write(bytes("call-observ"), false),
      s.write(bytes("ation:{bad\n실제 이유\ncall-observation:{"), false), s.end(false),
    ])).toEqual({ policy: Buffer.from("실제 이유\n"), frames: [] });
  });

  it("프레임 도중 관측이 중단되면 일부를 영수증으로 내지 않고 다음 정책 줄을 보존한다", () => {
    const s = observationStderrSplitter();
    expect(collect([
      s.write(bytes('call-observation:{"a":'), true),
      s.write(bytes("1"), false),
      s.write(bytes("}\n차단"), true), s.end(true),
    ])).toEqual({ policy: Buffer.from("차단"), frames: [] });
  });

  it("정확한 접두사만 예약하고 일부 접두사·공백·대소문자·잘못된 UTF-8은 일반 바이트 그대로 남긴다", () => {
    const raw = Buffer.concat([Buffer.from(" call-observation:{}\nCall-observation:{}\ncall-observX\n"), Buffer.from([255, 0, 10]), Buffer.from("call-observ")]);
    const s = observationStderrSplitter();
    const parts = [...raw].map((b) => s.write(Uint8Array.of(b), true));
    expect(collect([...parts, s.end(true)])).toEqual({ policy: raw, frames: [] });
  });

  it("예약 초과 줄은 배수하고 다음 줄을 복구하며 CRLF는 JSON 상한을 소비하지 않는다", () => {
    const s = observationStderrSplitter();
    const parts = [s.write(bytes("call-observation:" + "x".repeat(4096) + "\r"), true), s.write(bytes("\ncall-observation:"), true)];
    for (let i = 0; i < 16; i++) parts.push(s.write(bytes("z".repeat(4096)), true));
    parts.push(s.write(bytes("\n이유\ncall-observation:{}\n"), true), s.end(true));
    expect(collect(parts)).toEqual({
      policy: Buffer.from("이유\n"),
      frames: [
        { kind: "frame", bytes: Buffer.from("x".repeat(4096)), endedByLf: true },
        { kind: "oversize" },
        { kind: "frame", bytes: Buffer.from("{}"), endedByLf: true },
      ],
    });
  });

  it("EOF 프레임의 완전성 판단은 검증기로 넘기고 LF 없는 초과도 구별한다", () => {
    const s = observationStderrSplitter();
    expect(collect([s.write(bytes("call-observation:{"), true), s.end(true)])).toEqual({ policy: Buffer.alloc(0), frames: [{ kind: "frame", bytes: Buffer.from("{"), endedByLf: false }] });
    const big = observationStderrSplitter();
    expect(collect([big.write(bytes("call-observation:" + "x".repeat(4097)), true), big.end(true)])).toEqual({ policy: Buffer.alloc(0), frames: [{ kind: "oversize" }] });
  });
});
