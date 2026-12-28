/** 지울 날 표시(@until) @intent principle:meta.check-over-memory@2 principle:code.decisive-checks@1 */
import { describe, expect, it } from "vitest";
import { untilFindings, untilIn, untilMarks } from "./until";

/** 이 시험 파일이 표시로 읽히지 않게 나눠 쓴다 */
const T = "@" + "until";

describe("지울 날 표시", () => {
  it("주석의 표시를 날짜·걷을 것과 함께 읽는다(주석 닫기는 뺀다)", () => {
    expect(untilIn("a.ts", `const x = 1;\n/** ${T} 2026-12-15 옛 길을 걷는다 */`)).toEqual({ marks: [{ path: "a.ts", line: 2, date: "2026-12-15", why: "옛 길을 걷는다" }], problems: [] });
  });
  it("숫자로 시작하지 않는 낱말은 표시가 아니다(설명 글)", () => {
    expect(untilIn("a.ts", `// 모양: ${T} <YYYY-MM-DD> <걷을 것>, \`${T}\`만 써도`)).toEqual({ marks: [], problems: [] });
  });
  it("날짜 모양이 틀리거나 없는 날, 걷을 것이 없으면 모양 오류", () => {
    const r = untilIn("a.ts", [`// ${T} 2026-1-5 x`, `// ${T} 2026-02-30 x`, `// ${T} 2026-12-15`].join("\n"));
    expect(r.marks).toEqual([]);
    expect(r.problems.map((p) => [p.line, p.say])).toEqual([[1, `${T} 뒤 "2026-1-5"가 날짜(YYYY-MM-DD)가 아니에요`], [2, `${T} 뒤 "2026-02-30"가 날짜(YYYY-MM-DD)가 아니에요`], [3, `${T} 2026-12-15 뒤에 걷을 것(까닭)이 없어요`]]);
  });
  it("그날까지는 지나가고(남은 날이 적으면 알림), 다음 날부터 막는다", () => {
    const marks = [{ path: "a.ts", line: 1, date: "2026-12-15", why: "걷기" }];
    const at = (today: string) => untilFindings({ marks, problems: [] }, today).map((f) => f.level);
    expect([at("2026-11-01"), at("2026-12-01"), at("2026-12-15"), at("2026-12-16")]).toEqual([[], ["note"], ["note"], ["error"]]);
    expect(untilFindings({ marks, problems: [] }, "2026-12-16")[0]).toMatchObject({ say: "a.ts:1: 지울 날(2026-12-15)이 지났어요: 걷기", key: "until:a.ts:1" });
  });
  it("모양 오류는 막는다", () => {
    expect(untilFindings({ marks: [], problems: [{ path: "a.ts", line: 3, say: "틀림" }] }, "2026-11-17")).toMatchObject([{ level: "error", say: "a.ts:3: 틀림" }]);
  });
  it("코드·설정 글만 보고 설명 문서·dna 자리·꾸러미는 보지 않는다", () => {
    const files: Record<string, string> = { "src/a.ts": `// ${T} 2026-12-15 a`, "ios/B.swift": `// ${T} 2026-12-16 b`, ".github/workflows/ci.yml": `# ${T} 2026-12-17 c`, "README.md": `${T} 2020-01-01 예`, ".neuron/x.mjs": `// ${T} 2020-01-01 x`, "node_modules/p/a.js": `// ${T} 2020-01-01 x` };
    expect(untilMarks(Object.keys(files), (p) => files[p] ?? null).marks.map((m) => m.path)).toEqual(["src/a.ts", "ios/B.swift", ".github/workflows/ci.yml"]);
  });
});
