/** ikie 키 자신의 답(GET /api/v1/agent/key) → 키 모습(KeyView)과 키의 공간 */
// @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
import { describe, expect, it } from "vitest";
import { ikieKeyHome, ikieKeyHomeOfAnswer, ikieKeyView } from "./ikie-key";
import { ikieAnswerOf } from "./ikie-wire";

describe("ikie 키 답", () => {
  it("키 → 공간: 원천이 키로 만든 공간이 먼저, 없으면 쓰는 공간이 하나일 때만", () => {
    expect(ikieKeyHome({ id: "m", name: "ikie" }, [{ id: "a", docs: "write" }, { id: "b", docs: "write" }])).toEqual({ id: "m", name: "ikie" });
    expect(ikieKeyHome(null, [{ id: "a", name: "DNA", docs: "write" }, { id: "b", docs: "read" }])).toEqual({ id: "a", name: "DNA" });
    expect(ikieKeyHome(null, [{ id: "a", docs: "write" }, { id: "b", docs: "write" }])).toBeUndefined();
    expect(ikieKeyHomeOfAnswer(ikieAnswerOf(200, JSON.stringify({ access: { madeSpace: { id: "m", name: "w" }, spaces: [] } })))).toEqual({ kind: "ok", space: { id: "m", name: "w" } });
    expect(ikieKeyHomeOfAnswer(ikieAnswerOf(401, "")).kind).toBe("bad");
    expect(ikieKeyHomeOfAnswer(ikieAnswerOf(200, JSON.stringify({ access: { spaces: [] } }))).kind).toBe("bad");
    expect(ikieKeyHomeOfAnswer(ikieAnswerOf(200, "깨짐"))).toEqual({ kind: "bad", reason: expect.stringContaining("JSON") });
    expect(ikieKeyHomeOfAnswer({ error: "연결 안 됨: x", unreached: true })).toEqual({ kind: "bad", reason: "연결 안 됨: x" });
  });

  it("권한 → 키 모습: 글을 보면 읽기, 항목·글 가운데 쓰면 쓰기(둘 다가 아니면 part), 제안 쓰기는 더하기. 모든 캘린더는 *, 문서는 하나씩, 문서 none은 자리 없음", () => {
    const access = {
      all: { items: "write", docs: "write", propose: "none" },
      picked: [
        { id: "work", name: "aikie", items: "write", docs: "write", propose: "none" },
        { id: "dna-cal", name: "DNA", items: "none", docs: "read", propose: "write" },
        { id: "half", name: "반", items: "read", docs: "write" },
        { id: "nothing", name: "없음", items: "none", docs: "none", propose: "none" },
        { name: "id 없음", items: "write", docs: "write" },
      ],
      spaces: [{ id: "x", name: "X", items: "write", docs: "write", propose: "none" }],
      docs: [{ id: "inbox", title: "제보함", access: "append" }, { id: "projects", access: "read" }, { id: "w", access: "write" }],
    };
    expect(ikieKeyView("키", { ...access, docs: [...access.docs, { id: "gone", access: "none" }] })).toEqual({
      ok: true,
      key: {
        name: "키",
        home: { id: "x", name: "X" },
        grants: [
          { ref: "*", name: "모든 캘린더", can: ["read", "write"] },
          { ref: "work", name: "aikie", can: ["read", "write"] },
          { ref: "dna-cal", name: "DNA", can: ["read", "add"] },
          { ref: "half", name: "반", can: ["read", "write"], part: true },
          { ref: "nothing", name: "없음", can: [] },
          { ref: "x", name: "X", can: ["read", "write"] },
          { ref: "inbox", name: "제보함", can: ["add"], doc: true },
          { ref: "projects", can: ["read"], doc: true },
          { ref: "w", can: ["read", "add", "write"], doc: true },
        ],
      },
    });
  });

  it("모르는 권한 값은 버리지 않고 실패한다(빠진 것·넘치는 것 판정이 조용히 바뀌지 않게)", () => {
    const r = ikieKeyView("키", { all: { items: "admin" }, picked: [], spaces: [], docs: [{ id: "d", access: "owner" }] });
    expect(r).toEqual({ ok: false, error: expect.stringContaining('all.items = "admin"') });
    expect(r && !r.ok && r.error).toContain('docs[0].access = "owner"');
  });

  it("만든 공간이 있으면 그것이 키의 공간이고, 답 모양이 다르면 모름", () => {
    expect(ikieKeyView(undefined, { madeSpace: { id: "m", name: "w" }, spaces: [] })).toEqual({ ok: true, key: { home: { id: "m", name: "w" }, grants: [] } });
    expect(ikieKeyView("k", null)).toBeUndefined();
    expect(ikieKeyView("k", "x")).toBeUndefined();
  });
});
