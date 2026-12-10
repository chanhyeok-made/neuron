/** @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1 principle:code.same-check@1 */
import { describe, expect, it } from "vitest";
import type { ProjectRecord } from "../../contracts/project";
import { changedReceives, depthOf, receivedHomes, receivesFieldText, receivesOf, receivesText, sessionExcludes, sessionReceives, withShelfReads } from "./receives";

const S = "bcaae1db-8261-494f-8c9a-d3bcc3fc3a37";
const T = "f5fcd79a-bac5-4656-87e4-97ab3c0f147c";
const N = "0123456789abcdef";

describe("받는 선반 칸(목록 → 줄)", () => {
  it("줄마다 <선반>:<깊이>와 번호·태그·왜를 읽고, 왜는 글 끝까지이며, 글로 되돌리면 같다", () => {
    const r = receivesOf(`${S}:line; 태그=배포, 키; 왜=운영 배움; 둘째 까닭\n${T}:full; 번호=${N}`);
    expect(r).toEqual({ ok: true, receives: [{ shelf: S, depth: "line", tags: ["배포", "키"], why: "운영 배움; 둘째 까닭" }, { shelf: T, depth: "full", number: N }] });
    expect(receivesOf(receivesText(r.ok ? r.receives : []))).toEqual(r);
    expect(receivesOf(" \n")).toEqual({ ok: true, receives: [] });
  });
  it("모르는 깊이·칸, 틀린 번호, 같은 선반·번호·태그의 두 줄은 짐작하지 않고 실패한다", () => {
    expect(receivesOf(`${S}:deep`)).toMatchObject({ ok: false, error: expect.stringContaining("deep") });
    expect(receivesOf(`${S}:line; 누구=나`)).toMatchObject({ ok: false, error: expect.stringContaining("누구") });
    expect(receivesOf(`${S}:line; 번호=12`)).toMatchObject({ ok: false, error: expect.stringContaining("16자리") });
    expect(receivesOf(`${S}:line; 태그=a, b\n${S}:full; 태그=b, a`)).toMatchObject({ ok: false, error: expect.stringContaining("두 번") });
    expect(receivesOf("선반:line")).toMatchObject({ ok: false });
  });
});

describe("빼기 줄(조직 규칙을 한 자리에서 빼기)", () => {
  it("빼기:<id>와 번호·왜를 읽고, 받는 줄과 같은 칸에 두며, 글로 되돌리면 같다", () => {
    const text = `${S}:line\n빼기:rule:org.reasoning-effort; 번호=${N}; 왜=이 자리는 깊은 분석만 해요; 둘째\n빼기:rule:org.a; 왜=안 씀`;
    const r = receivesOf(text);
    expect(r).toEqual({ ok: true, receives: [{ shelf: S, depth: "line" }], excludes: [{ id: "rule:org.reasoning-effort", number: N, why: "이 자리는 깊은 분석만 해요; 둘째" }, { id: "rule:org.a", why: "안 씀" }] });
    expect(r.ok && receivesFieldText(r.receives, r.excludes)).toBe(text);
    expect(receivesOf("빼기:rule:org.a; 왜=x")).toEqual({ ok: true, receives: [], excludes: [{ id: "rule:org.a", why: "x" }] });
  });
  it("까닭 없음, 메타 원칙, id 아닌 것, 모르는 칸, 틀린 번호, 같은 번호의 두 줄은 짐작하지 않고 실패한다", () => {
    expect(receivesOf("빼기:rule:org.a")).toMatchObject({ ok: false, error: expect.stringContaining("까닭") });
    expect(receivesOf("빼기:rule:org.a; 왜=")).toMatchObject({ ok: false, error: expect.stringContaining("까닭") });
    expect(receivesOf("빼기:principle:meta.one-source; 왜=x")).toMatchObject({ ok: false, error: expect.stringContaining("메타") });
    expect(receivesOf("빼기:effort; 왜=x")).toMatchObject({ ok: false, error: expect.stringContaining("의도 id") });
    expect(receivesOf("빼기:rule:org.a; 깊이=full; 왜=x")).toMatchObject({ ok: false, error: expect.stringContaining("깊이") });
    expect(receivesOf("빼기:rule:org.a; 번호=12; 왜=x")).toMatchObject({ ok: false, error: expect.stringContaining("16자리") });
    expect(receivesOf("빼기:rule:org.a; 왜=x\n빼기:rule:org.a; 왜=y")).toMatchObject({ ok: false, error: expect.stringContaining("두 번") });
  });
  it("번호 줄은 그 번호의 세션에만", () => {
    const all = { id: "rule:org.a", why: "x" }, mine = { id: "rule:org.b", number: N, why: "y" };
    expect(sessionExcludes([all, mine], N)).toEqual([all, mine]);
    expect(sessionExcludes([all, mine], undefined)).toEqual([all]);
  });
});

describe("항목의 깊이(가장 좁은 줄이 이긴다)", () => {
  const all = { shelf: S, depth: "index" as const };
  const tagged = { shelf: S, depth: "full" as const, tags: ["배포"] };
  const mine = { shelf: S, depth: "none" as const, number: N };
  it("태그 줄은 항목 적용 조건과 겹칠 때만, 번호 줄은 태그 줄보다 좁다", () => {
    expect(depthOf([all, tagged], ["배포"])).toMatchObject({ ok: true, depth: "full" });
    expect(depthOf([all, tagged], ["키"])).toMatchObject({ ok: true, depth: "index" });
    expect(depthOf([all, tagged], [])).toMatchObject({ ok: true, depth: "index" });
    expect(depthOf([all, tagged, mine], ["배포"])).toMatchObject({ ok: true, depth: "none" });
    expect(depthOf([tagged], ["키"])).toEqual({ ok: true, depth: "none" });
  });
  it("태그 없는 줄은 세션 적용 조건이 있으면 조건 붙은 항목 가운데 겹치는 것만 싣는다", () => {
    expect(depthOf([all], ["서버"], new Set(["클라이언트 앱"]))).toEqual({ ok: true, depth: "none" });
    expect(depthOf([all], ["서버"], new Set(["서버"]))).toMatchObject({ ok: true, depth: "index" });
    expect(depthOf([all], [], new Set(["서버"]))).toMatchObject({ ok: true, depth: "index" });
  });
  it("같은 좁기의 맞는 줄이 다른 깊이를 주면 막는다", () => {
    expect(depthOf([tagged, { shelf: S, depth: "line", tags: ["키"] }], ["배포", "키"])).toMatchObject({ ok: false, error: expect.stringContaining("같은 좁기") });
  });
  it("번호 줄은 그 번호의 세션에만, 번호를 모르면 번호 없는 줄만", () => {
    expect(sessionReceives([all, mine], N)).toEqual([all, mine]);
    expect(sessionReceives([all, mine], "0000000000000000")).toEqual([all]);
    expect(sessionReceives([all, mine], undefined)).toEqual([all]);
  });
});

const shelf: ProjectRecord = { id: S, name: "운영 배움", home: "H-S", kind: "shelf" };
const proj: ProjectRecord = { id: "P", name: "helper", home: "H-P" };
const other: ProjectRecord = { id: T, name: "peer", home: "H-T" };

describe("칸 바꾸기와 키 몸", () => {
  it("받는 쪽 자리·선반 행·틀린 칸·선반 아닌 줄은 막고, 같으면 same", () => {
    expect(changedReceives("P", proj, [shelf, proj], [`${S}:line`])).toMatchObject({ ok: false, error: expect.stringContaining("스스로") });
    expect(changedReceives("D", shelf, [shelf], [`${S}:line`])).toMatchObject({ ok: false, error: expect.stringContaining("선반은 받지") });
    expect(changedReceives("D", { ...proj, receivesError: "x" }, [shelf], [`${S}:line`])).toMatchObject({ ok: false });
    expect(changedReceives("D", proj, [shelf, other], [`${T}:full`])).toMatchObject({ ok: false, error: expect.stringContaining("선반이 아니에요") });
    expect(changedReceives("D", proj, [shelf], ["0a58f3b9-7bc7-4709-b753-a403a3029033:full"])).toMatchObject({ ok: false, error: expect.stringContaining("없어요") });
    expect(changedReceives("D", { ...proj, receives: [{ shelf: S, depth: "line" }] }, [shelf], [`${S}:line`])).toEqual({ ok: true, receives: [{ shelf: S, depth: "line" }], excludes: [], same: true });
    expect(changedReceives("D", proj, [shelf], [])).toEqual({ ok: true, receives: [], excludes: [], same: true });
    // 빼기 줄만 바꿔도 same이 아니다(칸 글 전체로 견준다)
    expect(changedReceives("D", proj, [shelf], ["빼기:rule:org.x; 왜=안 맞음"])).toEqual({ ok: true, receives: [], excludes: [{ id: "rule:org.x", why: "안 맞음" }], same: false });
  });
  it("받는 선반마다 그 .dna 읽기 하나(줄이 여럿이어도), 몸에 이미 있는 문서면 실패", () => {
    const p = { ...proj, receives: [{ shelf: S, depth: "line" as const }, { shelf: S, depth: "full" as const, number: N }] };
    expect(receivedHomes(p, [shelf, p])).toEqual({ ok: true, homes: ["H-S"] });
    expect(receivedHomes({ ...p, receives: [{ shelf: T, depth: "line" }] }, [shelf, other])).toMatchObject({ ok: false, error: expect.stringContaining("선반이 아니에요") });
    expect(receivedHomes({ ...p, receivesError: "x" }, [shelf])).toMatchObject({ ok: false });
    const wants = [{ ref: "F", name: "제보함", can: ["add"] as const, doc: true as const }];
    expect(withShelfReads(wants, ["H-S"])).toEqual({ ok: true, wants: [...wants, { ref: "H-S", name: "받는 선반", can: ["read"], doc: true }] });
    expect(withShelfReads(wants, ["F"])).toMatchObject({ ok: false, error: expect.stringContaining("F") });
  });
});
