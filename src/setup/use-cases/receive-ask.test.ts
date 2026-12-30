/** @intent principle:code.same-check@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { Bundle, ProjectRecord, ProjectStore } from "../../contracts/project";
import type { Proposals } from "../ports";
import { askReceives, bundleList, grantReceives } from "./receive-ask";

const S = "bcaae1db-1111-4111-8111-111111111111", T = "bcaae1db-2222-4222-8222-222222222222", B = "2c6bb829-0b7e-4c1a-9a51-6f2f1a0c9d11";
const bundle: Bundle = { id: B, name: "iOS 앱", receives: [{ shelf: S, depth: "line", tags: ["ios"] }], excludes: [] };
function world() {
  const me: ProjectRecord = { id: "P", name: "helper", home: "H", number: "0123456789abcdef", receives: [{ shelf: S, depth: "index", why: "처음" }, { shelf: T, depth: "line" }] };
  const projects: ProjectRecord[] = [me, { id: "N", name: "owner", home: "HN" }, { id: S, name: "배움", home: "HS", kind: "shelf" }, { id: T, name: "운영", home: "HT", kind: "shelf" }];
  const box: { id: string; notes: string; closed?: string }[] = [];
  const store = {
    all: async () => ({ ok: true, projects, bundles: [bundle] }),
    setReceives: async (id: string, receives: ProjectRecord["receives"], excludes: ProjectRecord["excludes"], bundles: ProjectRecord["bundles"]) => { Object.assign(projects.find((p) => p.id === id)!, { receives, excludes, bundles }); return { ok: true }; },
  } as unknown as ProjectStore;
  const proposals = {
    send: async (_d: string, p: { notes?: string }) => { box.push({ id: `A${box.length + 1}`, notes: p.notes ?? "" }); return { ok: true, id: `A${box.length}` }; },
    read: async (id: string) => ({ ok: true, title: "", notes: box.find((b) => b.id === id)!.notes, links: [] }),
    close: async (id: string, n: string) => { box.find((b) => b.id === id)!.closed = n; return { ok: true }; },
  } as unknown as Proposals;
  return { me, box, p: { projects: store, proposals } };
}

describe("받는 선반 신청과 허락", () => {
  it("신청은 칸을 바꾸지 않고, 허락이 같은 선반 줄만 바꾸고 나머지는 두고 신청을 닫는다", async () => {
    const w = world();
    expect(await askReceives(w.p, "P", [`${S}:full; 왜=자주 써요`, `묶음:${B}`], { why: "앱을 지어요" })).toEqual({ ok: true, id: "A1", project: "helper" });
    expect(w.me.receives).toHaveLength(2);
    expect(w.box[0]!.notes).toContain("왜: 앱을 지어요");
    const g = await grantReceives(w.p, "N", "A1");
    expect(g).toMatchObject({ ok: true, project: { id: "P", number: "0123456789abcdef" }, why: "앱을 지어요" });
    expect(w.me.receives).toEqual([{ shelf: T, depth: "line" }, { shelf: S, depth: "full", why: "자주 써요" }]);
    expect(w.me.bundles).toEqual([{ bundle: B }]);
    expect(w.box[0]!.closed).toContain("허락함");
  });
  it("허락에서 막힐 줄은 신청할 때 막는다: 선반 아닌 것, 메타 빼기, 까닭 없음, 이미 받는 것", async () => {
    const w = world();
    for (const [lines, why] of [[["N0000000-1111-4111-8111-111111111111:line"], "x"], [["빼기:principle:meta.layers; 왜=x"], "x"], [[`묶음:${B}`], undefined], [[`${T}:line`], "x"]] as const) expect((await askReceives(w.p, "P", lines, why ? { why } : {})).ok).toBe(false);
    expect(w.box).toEqual([]);
  });
  it("받는 쪽은 제 신청을 스스로 허락하지 못한다", async () => {
    const w = world();
    await askReceives(w.p, "P", [`묶음:${B}`], { why: "x" });
    expect((await grantReceives(w.p, "P", "A1")).ok).toBe(false);
    expect(w.me.bundles).toBeUndefined();
    expect(w.box[0]!.closed).toBeUndefined();
  });
  it("묶음 목록은 든 줄의 선반 이름과 받는 자리를 보인다", () => {
    const t = bundleList([bundle], [{ id: S, name: "배움", home: "HS" }, { id: "P", name: "helper", home: "H", bundles: [{ bundle: B }] }]);
    expect(t).toContain("iOS 앱");
    expect(t).toContain("받는 자리 helper");
    expect(t).toContain("(배움)");
  });
});
