import { describe, expect, it } from "vitest";
import { confirmRechecks, nextRechecks, readRechecks, recheckFindings, renderRechecks } from "./recheck";

const x = (id: string, rev: number, ...to: string[]) => ({ id, rev, links: to.map((t) => ({ relation: "구체화하는 원칙", to: t })) });

describe("다시 볼 것", () => {
  it("판이 오른 의도를 가리키는 의도마다 하나씩 쌓는다(새로 생긴 의도는 아니다)", () => {
    const before = [x("principle:a", 1), x("rule:b", 1, "principle:a"), x("rule:c", 1)];
    const after = [x("principle:a", 2), x("rule:b", 1, "principle:a"), x("rule:c", 1, "principle:a"), x("principle:new", 3), x("rule:d", 1, "principle:new")];
    const r = nextRechecks({}, before, after, "2026-11-03");
    expect(r.added.map((a) => a.key)).toEqual(["rule:b → principle:a", "rule:c → principle:a"]);
    expect(r.next["rule:b → principle:a"]).toEqual({ from: "rule:b", to: "principle:a", relation: "구체화하는 원칙", was: 1, rev: 2, since: "2026-11-03" });
    expect(r.closed).toEqual([]);
  });

  it("또 오르면 같은 것을 새 판으로 고치고(처음 날은 그대로), 가리키는 쪽 판을 올리거나 관계를 빼면 닫는다", () => {
    const open = nextRechecks({}, [x("principle:a", 1), x("rule:b", 1, "principle:a"), x("rule:c", 1, "principle:a")], [x("principle:a", 2), x("rule:b", 1, "principle:a"), x("rule:c", 1, "principle:a")], "2026-11-01").next;
    const again = nextRechecks(open, [x("principle:a", 2), x("rule:b", 1, "principle:a"), x("rule:c", 1, "principle:a")], [x("principle:a", 3), x("rule:b", 1, "principle:a"), x("rule:c", 1, "principle:a")], "2026-11-02");
    expect(again.added).toEqual([]);
    expect(again.next["rule:b → principle:a"]).toMatchObject({ was: 1, rev: 3, since: "2026-11-01" });
    const done = nextRechecks(again.next, [x("principle:a", 3), x("rule:b", 1, "principle:a"), x("rule:c", 1, "principle:a")], [x("principle:a", 3), x("rule:b", 2, "principle:a"), x("rule:c", 1)], "2026-11-03");
    expect(done.closed.map((c) => [c.key, c.why])).toEqual([["rule:b → principle:a", "rule:b의 판을 올렸어요"], ["rule:c → principle:a", "관계가 없어졌어요"]]);
    expect(done.next).toEqual({});
  });

  it("확인 명령은 맞는 것만 닫고, 파일은 되읽힌다", () => {
    const open = nextRechecks({}, [x("principle:a", 1), x("principle:z", 1), x("rule:b", 1, "principle:a", "principle:z")], [x("principle:a", 2), x("principle:z", 2), x("rule:b", 1, "principle:a", "principle:z")], "2026-11-03").next;
    const one = confirmRechecks(open, "rule:b", "principle:a");
    expect(Object.keys(one.next)).toEqual(["rule:b → principle:z"]);
    expect(confirmRechecks(open, "rule:b").closed).toHaveLength(2);
    expect(readRechecks(renderRechecks({ ...open, k: { ...open["rule:b → principle:a"]!, report: "r1" } }))).toEqual({ ...open, k: { ...open["rule:b → principle:a"]!, report: "r1" } });
    expect(readRechecks("{")).toEqual({});
  });

  it("check는 열린 것을 알리고, 기한을 넘긴 것은 막는다", () => {
    const open = nextRechecks({}, [x("principle:a", 1), x("rule:b", 1, "principle:a")], [x("principle:a", 2), x("rule:b", 1, "principle:a")], "2026-11-01").next;
    expect(recheckFindings(open, "2026-11-08").map((f) => f.level)).toEqual(["note"]);
    expect(recheckFindings(open, "2026-11-09").map((f) => f.level)).toEqual(["error"]);
  });
});
