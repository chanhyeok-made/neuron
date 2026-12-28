/** @intent rule:neuron.source-copy@1 */
import { describe, expect, it } from "vitest";
import { memorySource } from "../adapters/memory-source";
import type { NeuronConfig } from "../domain/config";
import { PART_SCHEMAS } from "../domain/source-schema";
import { bundlesOfRows, sourceProjects, projectsOfRows } from "../adapters/source-projects";
import type { DocSource } from "../ports";
import { adoptLoose, bareDeclaration, trackedCodeRoots, changeNames, fillParts, ownedBy, skillNamesProblem, withProjectId, withSourceProject } from "./project";

const config = {
  project: { name: "demo" },
  intent: { source: { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" }, dir: ".dna/intent", code: { roots: ["src"] }, docs: [{ topic: "series", doc: "s1", layer: "spec" }, { topic: "rules", doc: "r1", layer: "rule" }] },
  feedback: { inbox: "f1" },
} as unknown as NeuronConfig;

describe("옛 .dna를 프로젝트 DB로 옮기기", () => {
  it("선언이 건 자리는 종류·사본 이름을 적고, 모르는 자리는 남기며, 다시 돌리면 할 것이 없다", async () => {
    const s = memorySource(["s1", "r1", "f1", "zz"]);
    const r = await adoptLoose(s, config);
    expect(r).toEqual({ ok: true, claimed: ["series(s1)", "rules(r1)", "feedback(f1)"], unknown: ["zz"], failed: [] });
    const got = await s.parts();
    expect(got.ok && got.parts.map((p) => [p.part, p.topic])).toEqual([["spec", "series"], ["rules", "rules"], ["feedback", "feedback"]]);
    expect(got.ok && got.loose).toEqual(["zz"]);
    expect(await adoptLoose(s, config)).toEqual({ ok: true, claimed: [], unknown: ["zz"], failed: [] });
  });
});

describe("원천의 프로젝트 + 저장소 선언", () => {
  it("프로젝트 DB에 새로 더한 부분은 선언을 고치지 않아도 실린다", async () => {
    const s = memorySource(["s1", "r1", "f1"]);
    await adoptLoose(s, config);
    const ctx = await s.provision({ part: "context", rows: "row", fields: [] }, "demo", "context");
    const { config: merged, problems } = await withSourceProject(s, config);
    expect(problems).toEqual([]);
    expect(merged.intent!.docs).toContainEqual({ topic: "context", doc: (ctx as { ref: string }).ref, layer: "context" });
    expect(merged.intent!.docs.map((d) => d.topic).sort()).toEqual(["context", "rules", "series"]);
    expect(merged.feedback).toEqual({ inbox: "f1" });
  });

  it("세션 설정의 waive가 뺀 작업 기록은 걸지 않는다(선언에 worklog가 있어도)", async () => {
    const s = memorySource();
    await s.provision({ part: "worklog", rows: "row", fields: [] }, "작업 기록", "worklog");
    const withWork = { ...config, worklog: { docs: { name: "w", id: "x" } } } as NeuronConfig;
    expect((await withSourceProject(s, withWork)).config.worklog?.docs?.id).toBe("worklog-1");
    const { config: merged, problems } = await withSourceProject(s, withWork, [{ part: "worklog", why: "가둔 자리", approval: "e3644830e1f9efd4d5f3#21" }]);
    expect(problems).toEqual([]);
    expect(merged.worklog).toBeUndefined();
  });

  it("원천이 없거나 프로젝트 DB가 비었으면 선언 그대로다", async () => {
    expect((await withSourceProject(null, config)).config).toBe(config);
    expect((await withSourceProject(memorySource(["s1"]), config)).config).toBe(config);
  });
});

/** 프로젝트 목록 가짜 원천: 목록 문서 하나(행 제목 = 이름, 칸 .dna·저장소) */
const listSource = (rows: { id: string; title: string; values: Record<string, string> }[], fail?: string): DocSource => ({
  read: async () => (fail ? { ok: false as const, error: fail } : { ok: true as const, revision: 1, body: "", title: "프로젝트", fields: [], rows: rows.map((r) => ({ ...r, body: "", revision: 1 })), children: rows.map((r) => r.id), parent: null }),
});
const listed: { id: string; title: string; values: Record<string, string> }[] = [
  { id: "P1", title: "demo", values: { ".dna": "H1", 저장소: "o/demo" } },
  { id: "P2", title: "other", values: { ".dna": "H2" } },
  { id: "P3", title: "빈 행", values: {} },
];

describe("프로젝트 목록(행 하나 = 프로젝트, 행 id = 프로젝트 id)", () => {
  it("걷은 행은 목록·.dna로 찾기에 없고, 그 id로 찾으면 걷었다고 분명히 실패한다", async () => {
    const rows = [{ id: "P1", title: "demo", values: { ".dna": "H1" } }, { id: "P9", title: "trial", values: { ".dna": "H9" }, retired: true as const }];
    const read: DocSource = { read: async () => ({ ok: true as const, revision: 1, body: "", title: "프로젝트", fields: [], rows: rows.map((r) => ({ ...r, body: "", revision: 1 })), children: [], parent: null }) };
    const store = sourceProjects(read, "L");
    expect(await store.all!()).toEqual({ ok: true, projects: [{ id: "P1", name: "demo", home: "H1" }] });
    expect(await store.byHome!("H9")).toEqual({ ok: true });
    expect(await store.get("P9")).toEqual({ ok: false, error: "프로젝트 P9는 프로젝트 목록에서 걷은(retired) 프로젝트예요: 세션 설정의 projectId를 살아 있는 프로젝트로 바꾸거나 자리 줄을 걷어요" });
    expect(await store.get("P0")).toEqual({ ok: false, error: "프로젝트 목록에 P0가 없어요: 세션 설정의 projectId를 봐요" });
  });
  it("쓸 수 있는 키로 연 목록만 행을 더하고, 쓸 때와 읽을 때 같은 칸을 쓴다", async () => {
    const seen: unknown[] = [];
    const read: DocSource = { read: async () => ({ ok: false, error: "x" }) } as unknown as DocSource;
    expect(sourceProjects(read, "L").add).toBeUndefined();
    const store = sourceProjects(read, "L", { add: async (ref, row) => { seen.push({ ...row, parentId: ref }); return { ok: true, id: "row1" }; } });
    expect(await store.add!({ name: "pat", home: "h1" })).toEqual({ ok: true, id: "row1" });
    expect(seen).toEqual([{ title: "pat", body: "", parentId: "L", values: { ".dna": "h1" } }]);
    expect(projectsOfRows([{ id: "row1", title: "pat", values: (seen[0] as { values: Record<string, unknown> }).values }])).toEqual([{ id: "row1", name: "pat", home: "h1" }]);
    expect(await sourceProjects(read, "L", { add: async () => ({ ok: false, error: "403" }) }).add!({ name: "x", home: "h" })).toMatchObject({ ok: false, error: expect.stringContaining("403") });
  });
  it("번호를 주면 칸 \"번호\"에 적고(칸이 없으면 먼저 더한다) 읽을 때 number로 돌려준다. fresh 읽기는 사본 말고 원천을 본다", async () => {
    const added: unknown[] = [];
    const seen: unknown[] = [];
    const reads: unknown[] = [];
    const read: DocSource = { read: async (_id: string, o?: unknown) => { reads.push(o); return { ok: true as const, revision: 1, body: "", title: "프로젝트", fields: [], rows: [], children: [], parent: null }; } } as unknown as DocSource;
    const store = sourceProjects(read, "L", { add: async (ref, row) => { seen.push({ ...row, parentId: ref }); return { ok: true, id: "row1" }; } }, { addFields: async (db: string, f: unknown) => { added.push([db, f]); return { ok: true }; }, set: async () => ({ ok: true }) } as never);
    expect(await store.add!({ name: "financer", home: "h1", number: "0123456789abcdef" })).toEqual({ ok: true, id: "row1" });
    expect(added).toEqual([["L", [{ name: "번호", type: "text" }]]]);
    expect(projectsOfRows([{ id: "row1", title: "financer", values: (seen[0] as { values: Record<string, unknown> }).values }])).toEqual([{ id: "row1", name: "financer", home: "h1", number: "0123456789abcdef" }]);
    reads.length = 0;
    await store.all!({ fresh: true });
    expect(reads).toEqual([{ fresh: true }]);
    // 번호 없는 행(init이 더한 저장소 행)은 칸을 건드리지 않는다
    added.length = 0;
    await store.add!({ name: "repo", home: "h2" });
    expect(added).toEqual([]);
  });
  it("읽는 프로젝트(관계 칸)는 가리킨 행 id들로 읽고, 비면 싣지 않는다", () => {
    const rows = [{ id: "R", title: "review", values: { ".dna": "HR", "읽는 프로젝트": [{ id: "P1", title: "demo", values: {} }, "P2"] } }, { id: "P1", title: "demo", values: { ".dna": "H1", "읽는 프로젝트": [] } }];
    expect(projectsOfRows(rows)).toEqual([{ id: "R", name: "review", home: "HR", reads: ["P1", "P2"] }, { id: "P1", name: "demo", home: "H1" }]);
  });
  it("묶음 행(종류 묶음)은 프로젝트가 아니고 묶음으로만 오며(.dna가 있어도), 자리의 묶음 줄은 bundles로 싣는다", () => {
    const B = "2c6bb829-0b7e-4c1a-9a51-6f2f1a0c9d11";
    const rows = [
      { id: B, title: "가벼운 자리 ", values: { 종류: "묶음", "받는 선반": "빼기:rule:org.a; 왜=x" } },
      { id: "Z", title: "z", values: { 종류: "묶음", ".dna": "HZ", "받는 선반": "묶음:" + B } },
      { id: "P", title: "p", values: { ".dna": "HP", "받는 선반": "묶음:" + B } },
    ];
    expect(projectsOfRows(rows)).toEqual([{ id: "P", name: "p", home: "HP", bundles: [{ bundle: B }] }]);
    expect(bundlesOfRows(rows)).toEqual([
      { id: B, name: "가벼운 자리", receives: [], excludes: [{ id: "rule:org.a", why: "x" }] },
      { id: "Z", name: "z", receives: [], excludes: [], error: expect.stringContaining("한 단계") },
    ]);
  });
  it("받는 문서(글 칸)를 읽고, 틀린 칸은 그 행에 까닭만 싣는다(다른 행은 그대로)", () => {
    const rows = [{ id: "S", title: "helper", values: { ".dna": "HS", "받는 문서": "doc-aaaa-1:read\ndoc-bbbb-2:tail" } }, { id: "X", title: "x", values: { ".dna": "HX", "받는 문서": "doc-aaaa-1:own" } }, { id: "P", title: "p", values: { ".dna": "HP", "받는 문서": "" } }];
    const got = projectsOfRows(rows);
    expect(got[0]).toEqual({ id: "S", name: "helper", home: "HS", grants: [{ id: "doc-aaaa-1", access: "read" }, { id: "doc-bbbb-2", access: "tail" }] });
    expect(got[1]).toMatchObject({ id: "X", grantsError: expect.stringContaining("own") });
    expect(got[2]).toEqual({ id: "P", name: "p", home: "HP" });
  });
  it("받는 문서 쓰기: 칸이 없으면 글 칸을 먼저 더하고 한 줄에 하나로 쓴다. 칸이 있으면 더하지 않는다", async () => {
    for (const has of [false, true]) {
      const added: unknown[] = [];
      const set: unknown[] = [];
      const read: DocSource = { read: async () => ({ ok: true as const, revision: 1, body: "", title: "프로젝트", fields: has ? [{ name: "받는 문서", type: "text" }] : [], children: [], parent: null }) } as unknown as DocSource;
      const store = sourceProjects(read, "L", undefined, { addFields: async (db: string, f: unknown) => { added.push([db, f]); return { ok: true }; }, set: async (id: string, v: unknown) => { set.push([id, v]); return { ok: true }; } } as never);
      expect(await store.setGrants!("S", [{ id: "doc-aaaa-1", access: "read" }, { id: "doc-bbbb-2", access: "tail" }])).toEqual({ ok: true });
      expect(added).toEqual(has ? [] : [["L", [{ name: "받는 문서", type: "text" }]]]);
      expect(set).toEqual([["S", { "받는 문서": "doc-aaaa-1:read\ndoc-bbbb-2:tail" }]]);
    }
  });
  it("목록 행을 프로젝트로 읽고, .dna가 빈 행은 건너뛴다", () => {
    expect(projectsOfRows(listed)).toEqual([{ id: "P1", name: "demo", home: "H1", repo: "o/demo" }, { id: "P2", name: "other", home: "H2" }]);
  });
  it("id로 읽고 .dna로 찾는다. 없는 id는 짐작하지 않고 실패, 목록을 못 읽으면 그 까닭", async () => {
    const store = sourceProjects(listSource(listed), "L");
    expect(await store.get("P2")).toEqual({ ok: true, project: { id: "P2", name: "other", home: "H2" } });
    expect((await store.get("P9")).ok).toBe(false);
    expect(await store.byHome("H1")).toMatchObject({ ok: true, project: { id: "P1" } });
    expect(await store.byHome!("H9")).toEqual({ ok: true });
    const down = await sourceProjects(listSource([], "HTTP 403"), "L").get("P1");
    expect(down.ok === false && down.error).toContain("HTTP 403");
  });
  it("선언 없는 자리: 목록 행 하나로 프로젝트 층을 세우고, 부분은 프로젝트 DB에서 채운다", async () => {
    const source = { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" };
    const bare = bareDeclaration({ id: "P1", name: "demo", home: "H1" }, source);
    expect(bare.project).toEqual({ name: "demo", id: "P1" });
    expect(bare.bare).toBe(true);
    // 재기: 조직 값에 보낼 곳이 있으면 켜고(init과 같다), 없으면 끈다
    expect(bareDeclaration({ id: "P1", name: "demo", home: "H1" }, source, { metrics: { host: "https://m.test", key: "k" } }).metrics).toEqual({});
    expect(bareDeclaration({ id: "P1", name: "demo", home: "H1" }, source, {}).metrics).toBeUndefined();
    // 전역 문서와 제품 표는 조직 값이 정한 주인의 자리에서만 고치고 싣는다
    const home = { owner: "keeper", meta: { doc: "m" }, principles: [{ topic: "principles-data", doc: "p" }], rules: [{ topic: "rules-org", doc: "r", owner: "demo" }], proposals: "a", space: "s", feedback: "f", products: "T", projects: "L" };
    const seat = (name: string) => { const c = bareDeclaration({ id: "P1", name, home: "H1" }, source, { home }); return [c.intent!.owns, c.products, c.intent!.space]; };
    expect(seat("keeper")).toEqual([["meta", "principles-data"], { table: "T" }, "s"]);
    expect(seat("demo")).toEqual([["rules-org"], undefined, undefined]);
    expect(seat("other")).toEqual([undefined, undefined, undefined]);
    // 저장소의 floor.json은 받은 그대로 검사 바닥이 되고, 없으면 바닥이 없다
    const floor = { checks: { t: { why: "시험", run: "true" } } } as unknown as NonNullable<NeuronConfig["floor"]>;
    expect([bareDeclaration({ id: "P1", name: "demo", home: "H1" }, source, {}, floor).floor, "floor" in bare]).toEqual([{ checks: { t: { why: "시험", run: "true" } } }, false]);
    // 전역 원칙은 저장소 없는 자리에도 실린다(init이 쓰는 선언과 같다, 메타는 늘)
    expect(bare.intent).toMatchObject({ source, home: "H1" });
    expect(bare.intent!.docs.map((d) => d.topic)).toEqual(["principles-data", "principles-code"]);
    const s = memorySource(["s1", "r1", "f1"]);
    await adoptLoose(s, config);
    const { config: merged } = await withSourceProject(s, bare);
    expect(merged.intent!.docs.map((d) => d.topic).sort()).toEqual(["principles-code", "principles-data", "rules", "series"]);
    expect(merged.feedback).toEqual({ inbox: "f1" });
    // 목록 칸 "받는 문서"의 선언을 싣고(키 모양 검사가 넘침으로 세지 않게), 틀린 칸은 싣지 않는다
    const grants = [{ id: "S2", access: "docs", at: "space", why: "실험", approval: "00000000000000000000#1" }] as const;
    const granted = await withSourceProject(s, bareDeclaration({ id: "P1", name: "demo", home: "H1", grants }, source));
    expect(granted.config.project.grants).toEqual(grants);
    expect(bareDeclaration({ id: "P1", name: "demo", home: "H1", grants, grantsError: "틀림" }, source).project.grants).toBeUndefined();
  });
  it("선언 없는 자리의 코드 뿌리: 추적하는 코드가 있는 맨 위 폴더만(남의 사본 폴더 빼고), 저장소가 아니면 빈 목록", async () => {
    const out = ["entry/main.ts", "src/a/b.tsx", "src/c.ts", "test/x.test.ts", "docs/a.md", ".claude/hooks/h.js", "vite.config.ts", "vendor/sdk/index.ts", "tools/ship/bin/run.mjs", "deploy/app.yaml", ""].join("\0");
    const roots = await trackedCodeRoots({ run: async () => ({ ok: true, out }) });
    expect(roots).toEqual(["deploy", "entry", "src", "test", "tools"]);
    expect(await trackedCodeRoots({ run: async () => ({ ok: false, out: "fatal: not a git repository" }) })).toEqual([]);
    const source = { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" };
    expect(bareDeclaration({ id: "P1", name: "demo", home: "H1" }, source, {}, undefined, roots).intent!.code.roots).toEqual(["deploy", "entry", "src", "test", "tools"]);
  });
  it("선언에 프로젝트 id를 잇는다: 목록에서 이 .dna를 가리키는 행. 이름이 어긋나면 알린다(목록이 정본)", async () => {
    const declared = { ...config, intent: { ...config.intent!, home: "H1" } } as NeuronConfig;
    const r = await withProjectId(sourceProjects(listSource(listed), "L"), declared);
    expect(r.config.project.id).toBe("P1");
    expect(r.problems).toEqual([]);
    const renamed = await withProjectId(sourceProjects(listSource(listed), "L"), { ...declared, project: { name: "old" } });
    expect(renamed.problems.join()).toContain("목록이 정본");
    const missing = await withProjectId(sourceProjects(listSource(listed), "L"), { ...declared, intent: { ...declared.intent!, home: "H9" } } as NeuronConfig);
    expect(missing.config.project.id).toBeUndefined();
    expect(missing.problems.join()).toContain("행이 없어요");
    expect((await withProjectId(null, declared)).config).toBe(declared);
  });
  it("세션 설정이 준 프로젝트: .dna가 같으면 이 자리에 id를 잇고, 다르면 남의 자리라 그대로", () => {
    const declared = { ...config, intent: { ...config.intent!, home: "H1" } } as NeuronConfig;
    expect(ownedBy(declared, { id: "P1", name: "demo", home: "H1" }).config.project.id).toBe("P1");
    expect(ownedBy(declared, { id: "P2", name: "other", home: "H2" }).config).toBe(declared);
  });
});

/**
 * 필수가 되기 전에 세운 프로젝트(작업 기록 행이 없는 저장소 없는 자리)를 알고 채운다(전화 대화 de10ef847f9621bea87d, 2026-11-26)
 * @intent principle:meta.check-over-memory@2
 */
describe("빠진 필수 부분 알기·채우기", () => {
  const source = { origin: "https://x", docPath: "/d/{id}", header: "k", keyEnv: "K" };
  const bare = bareDeclaration({ id: "P1", name: "demo", home: "H1" }, source);
  /** 작업 기록만 없는 옛 프로젝트 DB */
  const legacy = async () => {
    const s = memorySource();
    for (const part of ["rules", "context", "spec", "feedback", "memory", "changelog"] as const) await s.provision({ part, rows: PART_SCHEMAS[part].rows, fields: [] }, "demo", part);
    return s;
  };

  it("작업 기록 행이 없으면 빠졌다고 알리고, fill이 그것만 만들고, 다시 돌리면 할 것이 없다", async () => {
    const s = await legacy();
    expect((await withSourceProject(s, bare)).missing).toEqual(["worklog"]);
    const r = await fillParts(s, bare);
    expect(r.ok && r.added).toEqual([{ part: "worklog", ref: "worklog-7" }]);
    const after = await withSourceProject(s, bare);
    expect(after.missing).toEqual([]);
    expect(after.config.worklog?.docs?.id).toBe("worklog-7");
    expect(await fillParts(s, bare)).toEqual({ ok: true, added: [], say: "빠진 필수 부분이 없어요" });
  });

  it("세션 설정 waive로 뺀 작업 기록은 행이 없어도 빠졌다고 하지 않고 만들지 않는다", async () => {
    const s = await legacy();
    const waive = [{ part: "worklog", why: "자기 훅", approval: "02e122cd6ebb85f9a930#2" }];
    expect((await withSourceProject(s, bare, waive)).missing).toEqual([]);
    expect(await fillParts(s, bare, waive)).toEqual({ ok: true, added: [], say: "빠진 필수 부분이 없어요" });
  });

  it("선언이 건 작업 기록(dna 저장소처럼)은 빠진 것이 아니라 원천에 만들지 않는다", async () => {
    const s = await legacy();
    const declared = { ...bare, worklog: { docs: { name: "작업 기록", id: "W0" } } } as NeuronConfig;
    expect((await withSourceProject(s, declared)).missing).toEqual([]);
    expect(await fillParts(s, declared)).toEqual({ ok: true, added: [], say: "빠진 필수 부분이 없어요" });
  });
});

/** 선언을 걷은 저장소도 스킬을 받는다(2026-12-27) */
describe("프로젝트 목록의 스킬 칸", () => {
  const shelf = { format: 1, skills: { hallmark: {}, unslop: {} } } as never;
  const row = (skills: string) => ({ id: "P1", title: "demo", values: { ".dna": "H1", 스킬: skills } });

  it("칸의 이름이 선언 없는 자리의 skills가 된다", () => {
    const [p] = projectsOfRows([row("hallmark, unslop\nhallmark")]);
    expect(bareDeclaration(p!, {} as never).skills).toEqual(["hallmark", "unslop"]);
    expect(bareDeclaration(projectsOfRows([row("")])[0]!, {} as never)).not.toHaveProperty("skills");
  });

  it("선반에 없는 이름은 쓰지 않고, 맞는 이름은 칸을 통째로 바꾼다", async () => {
    const sets: unknown[] = [];
    const store = sourceProjects(listSource([row("hallmark")]), "L", undefined, { addFields: async () => ({ ok: true }), set: async (id: string, v: unknown) => { sets.push([id, v]); return { ok: true }; } } as never);
    expect(await changeNames(store, "skills", "demo", ["nope"], skillNamesProblem(shelf))).toMatchObject({ ok: false });
    expect(await changeNames(store, "skills", "demo", ["hallmark"], skillNamesProblem(shelf))).toMatchObject({ ok: true, same: true });
    expect(sets).toEqual([]);
    expect(await changeNames(store, "skills", "demo", ["unslop", "hallmark"], skillNamesProblem(shelf))).toMatchObject({ ok: true, same: false });
    expect(sets).toEqual([["P1", { 스킬: "unslop, hallmark" }]]);
  });
});

describe("프로젝트 목록의 적용 조건 칸", () => {
  it("한 줄에 하나인 조건이 선언 없는 자리의 intent.when이 되고, 쓴 값을 그대로 다시 읽는다(괄호 안 쉼표로 가르지 않는다)", async () => {
    const long = "옛 판과 새 판이 같이 도는 곳(배포 사이, 출시된 앱)";
    const row = (when: string) => ({ id: "P1", title: "demo", values: { ".dna": "H1", "적용 조건": when } });
    const sets: Record<string, string>[] = [];
    const store = sourceProjects(listSource([row("")]), "L", undefined, { addFields: async () => ({ ok: true }), set: async (_id: string, v: Record<string, string>) => { sets.push(v); return { ok: true }; } } as never);
    expect(await changeNames(store, "when", "demo", ["서버", long])).toMatchObject({ ok: true, same: false });
    const [p] = projectsOfRows([row(sets[0]!["적용 조건"]!)]);
    expect(bareDeclaration(p!, {} as never).intent!.when).toEqual(["서버", long]);
    expect(bareDeclaration(projectsOfRows([row("")])[0]!, {} as never).intent).not.toHaveProperty("when");
  });
});

describe("선언 없는 자리의 시험 파일 꼴", () => {
  it("코드 말마다의 시험 파일만 시험으로 센다", () => {
    const re = new RegExp(bareDeclaration({ id: "P1", name: "demo", home: "H1" }, {} as never).intent!.code!.test);
    const all = ["a/x.test.ts", "a/x.spec.tsx", "a/x.test.mjs", "a/x.test.sh", "Tests/AppTests.swift", "a/FooTest.kt", "a/x_test.go", "a/test_x.py", "tests/it.rs", "a/x.ts", "a/x.mjs", "a/Latest.swift", "a/contest.go", "a/latest_x.py", "src/lib.rs"];
    expect(all.filter((f) => re.test(f))).toEqual(["a/x.test.ts", "a/x.spec.tsx", "a/x.test.mjs", "a/x.test.sh", "Tests/AppTests.swift", "a/FooTest.kt", "a/x_test.go", "a/test_x.py", "tests/it.rs"]);
  });
});
