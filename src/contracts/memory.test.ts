/**
 * 메모리 행 읽기의 경계 판정(순수): 원천 답의 칸 정의·행 쪽에서 읽을 수 있는 것만 남기고, 못 읽은 행은 센다
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { dayAfter, memoryExpired, memoryFieldsOf, memoryRowsOf, sharePointers } from "./memory";

describe("메모리 행 경계 판정", () => {
  it("칸 정의: id·이름이 글자인 칸만, 보기도 같은 판정", () => {
    expect(memoryFieldsOf(undefined)).toEqual([]);
    expect(memoryFieldsOf({ id: "f" })).toEqual([]);
    expect(memoryFieldsOf([null, { id: 1, name: "x" }, { id: "s", name: "상태", type: "select", options: [{ id: "o", name: "쓰는 중" }, null, { id: "p" }] }, { id: "d", name: "날짜" }])).toEqual([
      { id: "s", name: "상태", type: "select", options: [{ id: "o", name: "쓰는 중" }] },
      { id: "d", name: "날짜", options: [] },
    ]);
  });
  it("행 쪽: id가 빈 글자가 아닌 객체만 행이고, 나머지는 센다. 값은 칸 이름으로, select는 보기 이름으로", () => {
    const fields = memoryFieldsOf([{ id: "s", name: "상태", type: "select", options: [{ id: "o", name: "쓰는 중" }] }, { id: "d", name: "날짜" }]);
    const r = memoryRowsOf(fields, [null, "x", { id: "" }, { id: 3 }, { id: "a", title: "사실", values: { s: "o", d: "2026-11-16", z: "모르는 칸" } }, { id: "b", title: { x: 1 }, values: [1] }, { id: "c", title: 7 }]);
    expect(r.dropped).toBe(4);
    expect(r.rows).toEqual([
      { id: "a", title: "사실", values: { 상태: "쓰는 중", 날짜: "2026-11-16" } },
      { id: "b", title: "", values: {} },
      { id: "c", title: "7", values: {} },
    ]);
  });
});

describe("수명: 기한 지난 사실", () => {
  const row = (id: string, values: Record<string, unknown>) => ({ id, title: id, values });
  const rows = [
    row("old", { 날짜: "2026-01-01" }),
    row("rechecked", { 날짜: "2026-01-01", 확인: "확인함", "확인한 날": "2026-12-01" }),
    row("guess-date", { 날짜: "2026-01-01", 확인: "짐작", "확인한 날": "2026-12-01" }),
    row("gone", { 날짜: "2026-01-01", 상태: "대체됨" }),
    row("bundle", { 날짜: "2026-01-01", 종류: "묶음", "묶는 것": ["old"] }),
    row("fresh", { 날짜: "2026-12-10" }),
    row("pinned", { 날짜: "2026-12-10" }),
  ];
  it("확인함의 확인한 날이 기한을 다시 시작하고, 묶음·대체됨은 후보가 아니며, 사람이 적은 기한이 이긴다", () => {
    const out = memoryExpired(rows, 30, "2026-12-13", new Map([["pinned", "2026-12-12"]]));
    expect(out.map((x) => [x.row.id, x.due])).toEqual([["guess-date", "2026-01-31"], ["old", "2026-01-31"], ["pinned", "2026-12-12"]]);
  });
  it("수명 일수가 1 이상의 정수가 아니면 짐작하지 않고 던진다", () => {
    expect(() => memoryExpired(rows, 0, "2026-12-13")).toThrow("수명 일수");
  });
});

describe("달력 날 더하기", () => {
  it("달·해·윤날을 넘는다", () => {
    expect([dayAfter("2026-01-01", 30), dayAfter("2024-02-28", 1), dayAfter("2023-02-28", 1), dayAfter("2026-12-13", 90), dayAfter("2000-01-01", 90), dayAfter("1999-12-31", 1)])
      .toEqual(["2026-01-31", "2024-02-29", "2023-03-01", "2027-03-13", "2000-03-31", "2000-01-01"]);
  });
});

describe("선반 가리킴 줄 그리기", () => {
  const line = (say: string, id: string) => `- 열 때: ${say} → \`node n.mjs shelf show "자리 배움" ${id}\` (2026-12-08, e044ffd0)`;
  it("같은 여는 명령이 둘 이상이면 줄에는 id만 남기고 명령은 끝에 한 번만 적는다", () => {
    expect(sharePointers([line("가", "29296f44"), "- 다른 사실 (2026-12-28, 4815fc86)", line("나", "11112222")].join("\n"))).toBe(
      '- 열 때: 가 → 배움 29296f44 (2026-12-08, e044ffd0)\n- 다른 사실 (2026-12-28, 4815fc86)\n- 열 때: 나 → 배움 11112222 (2026-12-08, e044ffd0)\n- "열 때" 줄의 증상이나 일을 만나면 먼저 `node n.mjs shelf show "자리 배움" <배움 id>`로 열어요',
    );
  });
  it("한 번뿐인 명령은 그대로 둔다", () => {
    expect(sharePointers(line("가", "29296f44"))).toBe(line("가", "29296f44"));
  });
});
