/**
 * 시작 훅 증거 계약: 판정(끝 코드만), 파일 자리(절대 경로만), 글과 읽기가 서로 맞는다
 * @intent principle:code.decisive-checks@1
 */
import { describe, expect, it } from "vitest";
import { START_FAIL_MAX, START_PROOF_FORMAT, startedToEnd, startFailOf, startFailPath, startFailRead, START_OPEN_ENV, START_OPEN_WAIT_MS, startProofFor, startProofOf, startProofPath, startProofRead } from "./start-proof";

describe("시작 훅 증거", () => {
  it("끝까지 돌았다: 돈 훅이 모두 끝 코드 0일 때만(돈 훅이 없으면 참: 훅 표를 못 읽은 것은 어댑터가 실패 한 줄로 센다)", () => {
    expect(startedToEnd([{ code: 0 }, { code: 0 }])).toBe(true);
    expect(startedToEnd([])).toBe(true);
    for (const code of [1, 2, 126, 127, null]) expect(startedToEnd([{ code: 0 }, { code }]), String(code)).toBe(false);
  });
  it("파일 자리는 절대 경로만: 비었거나 상대 경로면 쓰지 않는다", () => {
    expect(startProofPath("/x/start.json")).toBe("/x/start.json");
    expect(startProofPath(" /x/start.json\n")).toBe("/x/start.json");
    for (const v of [undefined, "", "  ", "start.json", "./a"]) expect(startProofPath(v)).toBeNull();
  });
  it("쓴 글을 그대로 읽고, 판(format)은 입구에 실린 글과 같다. 모양이 틀리면 읽지 않는다", () => {
    const text = startProofOf({ at: "2026-11-13T00:00:00.000Z", place: "/p", harness: "codex", source: "startup", session: 7, hooks: 3 });
    expect(text.endsWith("}\n")).toBe(true);
    expect(startProofRead(text)).toEqual({ format: START_PROOF_FORMAT, at: "2026-11-13T00:00:00.000Z", place: "/p", harness: "codex", source: "startup", hooks: 3 });
    for (const bad of [null, "", "{", "[]", JSON.stringify({ format: 2, at: "a", place: "/p", harness: "h", hooks: 1 }), JSON.stringify({ format: 1, at: "a", place: "/p", harness: "h", hooks: -1 }), JSON.stringify({ format: 1, at: "a", place: "/p", harness: "h", hooks: 1.5 })]) expect(startProofRead(bad)).toBeNull();
  });
  it("증거를 내는 하네스: 깐 하네스 표의 줄이 밝힌 것(startProof)만. 표에 없는 이름(객체 바탕의 이름도)은 내지 않는다", () => {
    const table = { "a-one": { startProof: true }, "b-two": { startProof: false } };
    expect(["a-one", "b-two", "other", "toString", "constructor"].filter((h) => startProofFor(h, table))).toEqual(["a-one"]);
  });
  it("못 낸 까닭(.fail): 증거 자리 옆에, 끝 코드가 0이 아닌 훅만 이름과 끝 코드로 싣고(끊김은 null) 훅 글은 싣지 않는다", () => {
    expect(startFailPath("/x/start.json")).toBe("/x/start.json.fail");
    const text = startFailOf({ at: "a", harness: "claude-code", source: "resume", ends: [{ code: 0, hook: "dna.prepare" }, { code: null, hook: "session.start" }, { code: 1 }] });
    expect(text.endsWith("}\n")).toBe(true);
    expect(startFailRead(text)).toEqual({ format: START_PROOF_FORMAT, at: "a", harness: "claude-code", source: "resume", failed: [{ hook: "session.start", code: null }, { hook: "other", code: 1 }] });
    expect(startProofRead(text), "까닭 글은 증거로 읽히지 않는다").toBeNull();
    for (const bad of [null, "", "{", JSON.stringify({ format: 1, at: "a", harness: "h", failed: [{ hook: 1, code: 1 }] }), JSON.stringify({ format: 1, at: "a", harness: "h", failed: [{ hook: "x", code: 1.5 }] })]) expect(startFailRead(bad)).toBeNull();
  });
  it("못 낸 까닭의 stderr 끝: 못 돈 훅마다 그 훅의 stderr 끝을 싣고, 여럿이 길게 내도 파일 전체가 상한(2000자)을 넘지 않는다", () => {
    const one = startFailRead(startFailOf({ at: "a", harness: "claude-code", ends: [{ code: 0, hook: "dna.prepare", err: "ok 줄" }, { code: 1, hook: "dna.memory", err: "앞 줄\nError: 원천 키가 없어요\n" }, { code: null, hook: "x", err: "" }] }));
    expect(one?.failed).toEqual([{ hook: "dna.memory", code: 1, stderrTail: "앞 줄\nError: 원천 키가 없어요" }, { hook: "x", code: null }]);
    const long = (c: string) => "처음" + c.repeat(5000) + "\"\n끝";
    const text = startFailOf({ at: "2026-12-19T00:00:00.000Z", harness: "claude-code", source: "startup", ends: [{ code: 1, hook: "dna.memory", err: long("a") }, { code: 2, hook: "dna.prepare", err: long("\n") }, { code: null, hook: "session.start", err: long("나") }] });
    expect(START_FAIL_MAX).toBe(2000);
    expect(text.length <= 2000 && text.length > 1800).toBe(true);
    const got = startFailRead(text);
    expect(got?.failed.map((f) => f.hook)).toEqual(["dna.memory", "dna.prepare", "session.start"]);
    for (const f of got!.failed) expect(f.stderrTail?.endsWith("\"\n끝") && !f.stderrTail.startsWith("처음")).toBe(true);
  });
  it("열쇠를 열었다는 답(.open): 띄운 쪽이 답 자리를 env로 밝히고, 입구는 열쇠 열기(1.7~2.4초)보다 넉넉히, 하네스 한도 안에서 기다린다", () => {
    expect(START_OPEN_ENV).toBe("NEURON_START_PROOF_OPEN");
    expect(START_OPEN_WAIT_MS >= 5_000 && START_OPEN_WAIT_MS <= 30_000).toBe(true);
  });
  it("훅이 없는 자리의 증거(hooks 0)도 읽는다", () => {
    expect(startProofRead(startProofOf({ at: "a", place: "/p", harness: "claude-code", hooks: 0 }))?.hooks).toBe(0);
  });
});
