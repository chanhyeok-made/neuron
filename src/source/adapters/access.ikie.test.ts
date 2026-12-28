/**
 * 원천 키 포트(SourceAccess) 계약 시험(ikie 구현): 같은 시나리오(__fixtures__/access-contract)를 ikie HTTP 어댑터로 돌린다. 바라는 권한(keyWants)은 neuron 부분 이름이고 원천 종류를 모른다.
 * 옛 판정 사본과 나란히 돌린 시험은 2026-12-08에 걷었다(0.347.0부터 어긋남 없음).
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SourceAccess } from "../../contracts/source";
import { ikieKeyInfo } from "../../setup/adapters/ikie-http";
import { keyShapeGaps, keyWants } from "../../setup/domain/key-shape";
import { ikieKeyView } from "./ikie-key";
import { accessContract, EXPECTS } from "./__fixtures__/access-contract";

const W = (p: Partial<Record<"items" | "docs" | "propose", string>> = {}) => ({ items: "write", docs: "write", propose: "none", ...p });

/** ikie agent/key의 access 모양으로 적은 키들(이름 → access) */
const ANSWERS: Record<string, Record<string, unknown>> = {
  맞는키: { picked: [{ id: "work", name: "일", ...W() }, { id: "dna-cal", name: "DNA", items: "none", docs: "none", propose: "write" }], spaces: [{ id: "sp", name: "제품", ...W() }], docs: [{ id: "inbox", title: "제보함", access: "append" }, { id: "projects", access: "read" }] },
  공간반쓰기: { picked: [{ id: "work", name: "일", ...W() }, { id: "dna-cal", name: "DNA", items: "none", docs: "none", propose: "write" }], spaces: [{ id: "sp", name: "제품", ...W({ items: "read" }) }], docs: [{ id: "inbox", access: "write" }, { id: "projects", access: "read" }] },
  모든캘린더: { all: W(), picked: [], spaces: [{ id: "sp", name: "제품", ...W() }, { id: "other", name: "남", ...W({ docs: "read" }) }], madeSpace: { id: "sp", name: "제품" }, docs: [] },
  남의키: { picked: [{ id: "x-cal", name: "남 캘린더", ...W() }], spaces: [{ id: "other", name: "남", ...W() }], docs: [] },
  빈키: { picked: [], spaces: [], docs: [] },
};

/** ikie 공개 API 흉내: GET /api/v1/agent/key만 */
function ikieAccess(access: Record<string, unknown>): SourceAccess {
  vi.stubGlobal("fetch", async (input: string | URL) => (new URL(String(input)).pathname === "/api/v1/agent/key" ? new Response(JSON.stringify({ name: "키", access }), { status: 200 }) : new Response("{}", { status: 404 })));
  return ikieKeyInfo("https://ikie.test", "k") as SourceAccess;
}
afterEach(() => vi.unstubAllGlobals());

describe("원천 키 포트 계약", () => {
  accessContract("ikie", (s) => ikieAccess(ANSWERS[s]!));
});

describe("키 모양 판정", () => {
  it("목록을 넣기만 하거나 권한 없음으로 가진 키는 목록 읽기가 빠졌다고 한다(옛 판정은 목록이 있다고만 보고 읽기로 쳤다)", () => {
    for (const access of ["append", "none"]) {
      const a = { ...ANSWERS.맞는키!, docs: [{ id: "inbox", access: "append" }, { id: "projects", access }] };
      const v = ikieKeyView("키", a);
      expect(v?.ok && keyShapeGaps(keyWants(EXPECTS[0]!), v.key).missing).toEqual(["프로젝트 목록(projects) 읽기"]);
    }
  });
});
