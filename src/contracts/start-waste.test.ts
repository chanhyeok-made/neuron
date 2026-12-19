/**
 * 시작 글의 낭비 재기(순수): 시작 글과 기록 줄에서 숫자만 센다
 * @intent principle:meta.measure@3 principle:code.decisive-checks@1
 */
import { describe, expect, it } from "vitest";
import { afterStartEnv, START_LEDGER_ENV, startWasteOf } from "./start-waste";

const MEM = "afafe092";
const line = (x: object) => JSON.stringify(x);

describe("startWasteOf", () => {
  it("낭비 없는 시작: 메모리를 한 번 받고, 대체된 행이 없고, 겹친 줄이 없다", () => {
    const text = "## 프로젝트 메모리\n\n- 사실 하나\n- 사실 둘\n\n작업 기록 안내";
    const ledger = [line({ doc: MEM, superseded: 0 }), line({ index: 120 }), line({ memory: 40 })].join("\n") + "\n";
    expect(startWasteOf(text, ledger, MEM)).toEqual({ bytes_total: new TextEncoder().encode(text).length, bytes_memory: 40, memory_reads: 1, superseded_rows: 0, duplicate_lines: 0, index_chars: 120 });
  });

  it("2026-11-15 꼴: 메모리를 두 번 받고(prepare와 세션 잇기) 대체된 행까지 받고, 같은 줄이 두 번 실리면 셋 다 드러난다", () => {
    const text = "- 같은 사실\n\n안내\n  - 같은 사실  \n안내";
    const ledger = [line({ doc: MEM }), line({ doc: "rules" }), line({ doc: MEM, superseded: 53 })].join("\n");
    const w = startWasteOf(text, ledger, MEM);
    expect([w.memory_reads, w.superseded_rows, w.duplicate_lines]).toEqual([2, 53, 2]);
  });

  it("메모리를 두 번 받으면 dna 명령(문서 포트)이 받은 몫을 따로 센다: 명령이 받지 않았으면 칸이 없다", () => {
    const twice = [line({ doc: MEM, via: "neuron", superseded: 0 }), line({ doc: MEM, by: "command" }), line({ doc: "rules", by: "command" })].join("\n");
    expect(startWasteOf("", twice, MEM)).toMatchObject({ memory_reads: 2, memory_reads_cmd: 1 });
    expect(startWasteOf("", line({ doc: MEM, via: "neuron" }), MEM)).not.toHaveProperty("memory_reads_cmd");
  });

  it("빈 줄은 겹친 줄로 세지 않고, 바이트는 UTF-8로 센다", () => {
    expect(startWasteOf("가\n\n\n나", "", null)).toMatchObject({ bytes_total: 9, duplicate_lines: 0 });
  });

  it("메모리를 켜지 않은 자리(memoryDoc 없음)는 받은 횟수가 0이다", () => {
    expect(startWasteOf("", line({ doc: MEM }), null).memory_reads).toBe(0);
  });

  it("읽지 못한 줄·숫자가 아닌 칸·음수·소수는 버린다(숫자 칸만 센다)", () => {
    const ledger = ["{", "[1]", "null", line({ superseded: "3" }), line({ superseded: -1 }), line({ index: 1.5 }), line({ superseded: 2 })].join("\n");
    expect(startWasteOf("", ledger, MEM)).toMatchObject({ superseded_rows: 2, index_chars: 0, memory_reads: 0 });
  });
});

describe("afterStartEnv", () => {
  it("시작 훅이 떼어 띄우는 뒤 일에는 기록 파일 자리를 넘기지 않고 나머지는 그대로 넘긴다(2026-12-19 render compare --hook의 메모리 읽기가 느린 시작에 섞였다)", () => {
    expect(afterStartEnv({ [START_LEDGER_ENV]: "/tmp/start-ledger-1.jsonl", HOME: "/home/a" })).toEqual({ HOME: "/home/a" });
  });
});
