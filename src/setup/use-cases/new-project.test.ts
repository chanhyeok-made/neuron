/** @intent rule:neuron.one-click@1 principle:data.fixed-ids@1 principle:data.fail-loudly@1 */
import { describe, expect, it } from "vitest";
import type { ProjectRecord } from "../../contracts/project";
import { memorySource } from "../adapters/memory-source";
import type { SourceStore } from "../domain/source-schema";
import { REQUIRED_PARTS } from "./init";
import { newProject, newProjectSay, newProjectStep, type NewProjectPorts } from "./new-project";

const N = "0123456789abcdef";

describe("새 에이전트의 프로젝트 판정(번호가 열쇠)", () => {
  const rows: ProjectRecord[] = [{ id: "P1", name: "helper", home: "H1" }, { id: "P2", name: "finder", home: "H2", number: "aaaaaaaaaaaaaaaa" }];
  it("그 번호의 행이 있으면 그것(이름이 바뀌었어도), 없으면 만든다", () => {
    expect(newProjectStep(rows, "finder-2", "aaaaaaaaaaaaaaaa")).toEqual({ kind: "exists", project: rows[1] });
    expect(newProjectStep(rows, "financer", N)).toEqual({ kind: "make" });
  });
  it("이름만 같은 행(번호가 비었거나 다름)은 잇지 않고 멈춘다", () => {
    const r = newProjectStep(rows, "helper", N);
    expect(r.kind === "taken" && r.error).toContain("P1");
  });
  it("이름이 겹치면 고를 행을 데이터로 준다(번호 없는 행은 number null, 선반은 빼고) 아무것도 만들지 않는다", async () => {
    const w = world({ keyless: true });
    w.projects.push(...rows, { id: "P3", name: "Finder", home: "H3", kind: "shelf" });
    const taken = await newProject(w.ports, "helper", N);
    expect(taken).toMatchObject({ ok: false, code: "name_taken", rows: [{ id: "P1", name: "helper", number: null }] });
    expect(await newProject(w.ports, "finder", N)).toMatchObject({ code: "name_taken", rows: [{ id: "P2", name: "finder", number: "aaaaaaaaaaaaaaaa" }] });
    expect(w.count.homes).toBe(0);
    // 고를 것이 없는 실패에는 code가 없다
    expect(await newProject(w.ports, "Helper", N)).toEqual({ ok: false, error: expect.any(String) });
  });
  it("번호 모양·이름 모양이 틀리거나 같은 번호 행이 여럿이면 멈춘다", () => {
    for (const [name, num] of [["financer", "0123"], ["financer", N.toUpperCase()], [" financer", N], ["재무", N], ["Financer", N], ["fin_ancer", N], ["-financer", N]] as const) expect(newProjectStep(rows, name, num).kind).toBe("bad");
    const twice = [...rows, { id: "P3", name: "r3", home: "H3", number: "aaaaaaaaaaaaaaaa" }];
    expect(newProjectStep(twice, "x", "aaaaaaaaaaaaaaaa").kind).toBe("bad");
  });
});

/** 메모리 목록·원천: 만든 것을 센다. fresh로 읽었는지도 적는다(사본 목록은 늦어 둘을 만든다) */
function world(opts: { failPartsAfter?: number; failRow?: boolean; sink?: "none" | "taken"; keyless?: boolean } = {}) {
  const projects: ProjectRecord[] = [];
  const sources = new Map<string, SourceStore>();
  const count = { mint: 0, held: [] as string[], homes: 0, freshReads: 0, staleReads: 0, keys: [] as string[] };
  let provisions = 0;
  const ports: NewProjectPorts = {
    projects: {
      all: async (o) => { if (o?.fresh) count.freshReads++; else count.staleReads++; return { ok: true, projects: [...projects] }; },
      add: async (p) => { if (opts.failRow) return { ok: false, error: "HTTP 500" }; const id = `row-${projects.length + 1}`; projects.push({ id, ...p }); return { ok: true, id }; },
    },
    ...(opts.keyless ? {} : {
      keys: {
        mint: async () => { count.mint++; return { ok: true as const, secret: `secret-${count.mint}`, space: { id: `space-${count.mint}`, name: "financer" } }; },
        hold: opts.sink === "none" ? { missing: "없는 환경 변수 KEY_SINK" } : (s: string) => { count.held.push(s); return opts.sink === "taken" ? { ok: false as const, error: "받는 명령이 받지 않았어요(종료 1): 409" } : { ok: true as const, keyRef: "orchard:sink-dna-source-financer" }; },
      },
    }),
    home: async (space, key) => { count.homes++; count.keys.push(String(key)); return { ok: true, space: space ?? { id: `made-${count.homes}`, name: "financer" }, home: `home-${count.homes}` }; },
    sourceAt: (home, key) => {
      count.keys.push(String(key));
      if (!sources.has(home)) {
        const m = memorySource();
        // 부분 몇 개를 만든 뒤 멈추는 원천(만들다 끊긴 것)
        sources.set(home, { ...m, provision: async (...a) => (opts.failPartsAfter !== undefined && ++provisions > opts.failPartsAfter ? { ok: false, error: "HTTP 503" } : m.provision(...a)) } as SourceStore);
      }
      return sources.get(home)!;
    },
  };
  return { ports, projects, count, sources };
}

describe("dna project new: 대화 없이, 같은 번호로 두 번 불러도 하나", () => {
  it("처음엔 키·공간·.dna·목록 행(번호)·필수 부분을 만들고, 다시 부르면 아무것도 만들지 않고 같은 id를 준다", async () => {
    const w = world();
    const a = await newProject(w.ports, "financer", N);
    expect(a).toMatchObject({ ok: true, created: true, projectId: "row-1", name: "financer", number: N, space: { id: "space-1" }, home: "home-1", key: { keyRef: "orchard:sink-dna-source-financer" }, parts: { added: [...REQUIRED_PARTS] } });
    expect(w.projects).toEqual([{ id: "row-1", name: "financer", home: "home-1", number: N }]);
    const b = await newProject(w.ports, "financer", N);
    expect(b).toEqual({ ok: true, created: false, projectId: "row-1", name: "financer", number: N, space: null, home: "home-1", key: null, parts: { added: [] } });
    expect(w.count).toMatchObject({ mint: 1, homes: 1, held: ["secret-1"], staleReads: 0, freshReads: 2 });
    // .dna와 부분은 init처럼 방금 만든 키로(설정 키는 새 공간을 읽지 못한다)
    expect(new Set(w.count.keys)).toEqual(new Set(["secret-1"]));
    expect(w.projects).toHaveLength(1);
  });
  it("부분을 만들다 멈추면 목록에 행을 더하지 않고, 치울 공간·키·받는 곳 이름을 알린다(목록의 행은 늘 다 만든 프로젝트)", async () => {
    const w = world({ failPartsAfter: 3 });
    const a = await newProject(w.ports, "financer", N);
    expect(a.ok).toBe(false);
    for (const word of ["space-1", "dna-source-financer", "orchard:sink-dna-source-financer"]) expect(a.ok === false && a.error).toContain(word);
    expect(w.projects).toHaveLength(0);
  });
  it("목록에 행을 더하지 못하면 만든 공간·키를 이름으로 알리고 멈춘다(키는 이미 받는 곳에 있다)", async () => {
    const w = world({ failRow: true });
    const a = await newProject(w.ports, "financer", N);
    expect(a.ok === false && a.error).toContain("space-1");
    expect(w.count.held).toEqual(["secret-1"]);
    const got = await w.sources.get("home-1")!.parts();
    expect(got.ok && got.parts.map((p) => p.part).sort()).toEqual([...REQUIRED_PARTS].sort());
  });
  it("받는 곳이 없는 환경이면 아무것도 만들지 않고 실패한다(키 파일로 돌아가지 않는다)", async () => {
    const w = world({ sink: "none" });
    const a = await newProject(w.ports, "financer", N);
    expect(a.ok === false && a.error).toContain("키 받는 곳이 없어(없는 환경 변수 KEY_SINK)");
    expect(w.count).toMatchObject({ mint: 0, homes: 0 });
  });
  it("받는 곳이 못 받으면(그 이름에 값이 있어 409) created·key null로 내지 않고 실패하며, 목록에 행을 더하지 않는다", async () => {
    const w = world({ sink: "taken" });
    const a = await newProject(w.ports, "financer", N);
    expect(a.ok).toBe(false);
    expect(a.ok === false && a.error).toContain("space-1");
    expect(a.ok === false && a.error).toContain("dna-source-financer");
    expect(w.count.homes).toBe(0);
    expect(w.projects).toHaveLength(0);
  });
  it("판정이 멈추면 아무것도 만들지 않는다", async () => {
    const w = world();
    w.projects.push({ id: "P1", name: "financer", home: "H" });
    expect((await newProject(w.ports, "financer", N)).ok).toBe(false);
    expect(w.count.mint).toBe(0);
  });
  it("사람이 읽는 답에 프로젝트 id와 키 자리를 싣고 키 값은 싣지 않는다", async () => {
    const w = world();
    const a = await newProject(w.ports, "financer", N);
    if (!a.ok) throw new Error(a.error);
    const say = newProjectSay(a);
    expect(say).toContain("row-1");
    expect(say).toContain("orchard:sink-dna-source-financer");
    expect(say).not.toContain("secret-1");
    expect(JSON.stringify(a)).not.toContain("secret-1");
  });
  it("원천 키가 없는 원천(정본이 확인표로 닿는 곳)이면 키를 만들지 않고 집·부분·행을 짓고, 다시 부르면 그 행을 준다", async () => {
    const w = world({ keyless: true });
    const a = await newProject(w.ports, "financer", N);
    expect(a).toMatchObject({ ok: true, created: true, projectId: "row-1", space: { id: "made-1" }, home: "home-1", key: null, parts: { added: [...REQUIRED_PARTS] } });
    expect(w.count).toMatchObject({ mint: 0, held: [], homes: 1 });
    expect(new Set(w.count.keys)).toEqual(new Set(["undefined"]));
    if (!a.ok) throw new Error(a.error);
    expect(newProjectSay(a)).toContain("원천 키 없이 세웠어요");
    expect(await newProject(w.ports, "financer", N)).toMatchObject({ ok: true, created: false, projectId: "row-1" });
    expect(w.count.homes).toBe(1);
  });
  it("원천 키 없이 짓다 부분에서 멈추면 목록에 행이 없고 만든 공간을 알린다", async () => {
    const w = world({ keyless: true, failPartsAfter: 3 });
    const a = await newProject(w.ports, "financer", N);
    expect(a.ok === false && a.error).toContain("made-1");
    expect(w.projects).toHaveLength(0);
  });
});

describe("주제 묶음으로 시작하기(--group)", () => {
  const bundle = { id: "2c6bb829-0b7e-4c1a-9a51-6f2f1a0c9d11", name: "iOS 앱", receives: [], excludes: [] };
  const grouped = (fail = false) => {
    const w = world({ keyless: true });
    const set: unknown[] = [];
    const ports: NewProjectPorts = { ...w.ports, projects: { ...w.ports.projects, all: async () => ({ ok: true, projects: [...w.projects], bundles: [bundle] }), setReceives: async (...a) => { set.push(a); return fail ? { ok: false, error: "HTTP 500" } : { ok: true }; } } };
    return { w, set, ports };
  };
  it("이름으로 고른 묶음을 새 행에 붙인다", async () => {
    const g = grouped();
    expect(await newProject(g.ports, "financer", N, "iOS 앱")).toMatchObject({ ok: true, created: true });
    expect(g.set).toEqual([["row-1", [], [], [{ bundle: bundle.id }]]]);
  });
  it("없는 묶음이면 아무것도 만들지 않고, 붙이지 못하면 프로젝트는 지우지 말고 붙일 명령을 준다", async () => {
    const none = grouped();
    const r = await newProject(none.ports, "financer", N, "안드로이드");
    expect(r.ok ? "" : r.error).toContain("iOS 앱");
    expect(none.w.count.homes).toBe(0);
    const f = await newProject(grouped(true).ports, "financer", N, "iOS 앱");
    expect(f.ok ? "" : f.error).toContain(`receive financer "묶음:${bundle.id}"`);
  });
});
