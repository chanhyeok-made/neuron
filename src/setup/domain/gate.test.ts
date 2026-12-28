/** 검사 문 하나: 받은 지적을 같은 차례로 오늘로 거르고(엄격해진 검사는 유예 동안 알림), 오류가 있으면 막는다 @intent principle:code.one-implementation@1 rule:neuron.checks-guard@1 principle:data.facts-only@3 */
import { describe, expect, it } from "vitest";
import type { Finding } from "../../contracts/layer";
import { verdictFindings } from "../../selftest/domain/judge";
import { GRACE_DAYS, STRICTER, blocksFrom, gate, stricterSince } from "./gate";
import { needFindings } from "./module";

const big: Finding = { layer: "context", level: "error", rule: "rule:neuron.context-size", say: "지시 글이 길어요", key: "context.size:claude", value: 90 };
const note: Finding = { layer: "parts", level: "note", say: "제보함이 없어요" };
const table = { "context.": "2026-11-01", "context.size:": "2026-11-03" };

describe("검사 문(gate)", () => {
  it("엄격해진 날부터 유예 동안은 알리기만 하고(남은 날을 적어), 지나면 막는다. 차례는 그대로", () => {
    const g = gate([note, big], "2026-11-05", table);
    expect(g.blocks).toBe(false);
    expect(g.findings.map((f) => [f.layer, f.level])).toEqual([["parts", "note"], ["context", "note"]]);
    // 가장 긴 앞말의 날(11-03)로 센다
    expect(g.findings[1]!.say).toBe("새 검사(neuron이 2026-11-03에 더한 검사라 2026-11-18부터 막고, 그 전까지는 알리기만 해요): 지시 글이 길어요");
    expect(gate([big], "2026-11-17", table).blocks).toBe(false);
    expect(gate([big], "2026-11-18", table).blocks).toBe(true);
    // 적은 막는 날이 실제로 막기 시작하는 날이다
    expect(blocksFrom("2026-11-03")).toBe("2026-11-18");
    // 달·해·윤날을 넘는 날도 같은 날(유예 14일 + 1)
    expect(["2026-12-20", "2028-02-20", "2027-02-20"].map(blocksFrom)).toEqual(["2027-01-04", "2028-03-06", "2027-03-07"]);
  });
  it("엄격해진 날이 없는 검사·key 없는 오류는 바로 막는다", () => {
    expect(gate([big], "2026-11-05", {}).blocks).toBe(true);
    expect(gate([{ ...big, key: undefined }], "2026-11-05", table).blocks).toBe(true);
    expect(stricterSince("guard:x", table)).toBeUndefined();
  });
  it("엄격해진 날 표: 날 모양이고 앞날이 아니다", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const [prefix, day] of Object.entries(STRICTER)) {
      expect(prefix).toMatch(/[:.]$/);
      expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(day <= today).toBe(true);
    }
  });
  it("할 것과 스스로 시험도 같은 모양: 막는 할 것·빨강은 오류, 나머지는 알림, 고치는 명령은 고칠 길", () => {
    expect(needFindings([{ by: "session", who: "agent", say: "메모리를 고쳐요", run: "npx dna fields" }, { by: "keys", who: "human", say: "키에 권한이 없어요", blocks: true }])).toEqual([
      { level: "note", say: "[에이전트] 메모리를 고쳐요 (session)", fix: "npx dna fields" },
      // 막는 할 것은 낸 모듈을 규칙 자리에 단다: 재기가 unknown에 쌓지 않는다
      { level: "error", rule: "check:keys", say: "[사람] 키에 권한이 없어요 (keys)" },
    ]);
    const v = verdictFindings([{ id: "a", title: "가", state: "ok", why: "" }, { id: "b", title: "나", state: "fail", why: "없어요", harness: "claude" }, { id: "c", title: "다", state: "skip", why: "안 봄" }]);
    expect(v.map((f) => [f.layer, f.level, f.key, f.rule])).toEqual([["boundary", "error", "selftest:b:claude", "check:selftest"], ["boundary", "note", "selftest:c", undefined]]);
  });
});
