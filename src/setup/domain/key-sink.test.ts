import { describe, expect, it } from "vitest";
import { sinkAnswerOf, sinkNameOf } from "./key-sink";

describe("sinkNameOf", () => {
  it("프로젝트 이름을 받는 곳의 이름 모양으로", () => {
    expect(sinkNameOf("logoer")).toBe("dna-source-logoer");
    expect(sinkNameOf("Screen Review")).toBe("dna-source-screen-review");
  });
  it("모양에 맞출 수 없으면 짐작하지 않고 null", () => {
    expect(sinkNameOf("로고 앱")).toBeNull();
    expect(sinkNameOf("a".repeat(60))).toBeNull();
  });
});

describe("sinkAnswerOf", () => {
  it("종료 0과 ok·keyRef가 있을 때만 받았다", () => {
    expect(sinkAnswerOf(0, '{"ok":true,"keyRef":"orchard:sink-dna-source-logoer"}\n')).toEqual({ ok: true, keyRef: "orchard:sink-dna-source-logoer" });
  });
  it("나머지는 까닭과 함께 못 받았다", () => {
    expect(sinkAnswerOf(1, '{"ok":false,"why":"이미 있어요"}')).toEqual({ ok: false, error: expect.stringContaining("이미 있어요") });
    expect(sinkAnswerOf(0, '{"ok":true}').ok).toBe(false);
    expect(sinkAnswerOf(0, "그냥 글").ok).toBe(false);
    expect(sinkAnswerOf(0, "null").ok).toBe(false);
    expect(sinkAnswerOf(null, "", "ENOENT")).toEqual({ ok: false, error: expect.stringContaining("ENOENT") });
  });
});
