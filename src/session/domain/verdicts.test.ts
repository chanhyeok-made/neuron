/**
 * 도식 "dna 프로젝트와 바인딩"의 시나리오를 판정 층 시험으로(입출력 없이 사실만 넘긴다)
 * @intent rule:neuron.session-project@1 principle:data.fail-loudly@1
 */
import { describe, expect, it } from "vitest";
import { sessionConfigOf } from "../../contracts/session-config";
import { openedFolder, projectOriginNote, sessionConfigCandidates, EMPTY_SESSION, endVerdict, envCandidates, injectedCandidates, folderCandidates, loadsHere, openedState, sessionStateName, INJECTORS, VERDICT_FUNCTIONS, pickProject, placeOf, placeVerdict, enclosingRoot, knownPlaces, sessionContext, startWorkVerdict, type Place } from "./verdicts";

const places: Place[] = [
  { root: "/home/user/acme-dna", project: "acme-dna" },
  { root: "/home/user/acme", project: "acme" },
];

describe("주입자 고르기", () => {
  it("차례(명시 → 에이전트 → 환경 → 폴더)로 처음 값 하나", () => {
    expect(pickProject([{ from: "folder", projects: ["acme"] }, { from: "env", projects: ["acme-dna"] }])).toEqual({ kind: "picked", project: "acme-dna", from: "env" });
    expect(pickProject([{ from: "env", projects: ["acme-dna"] }, { from: "explicit", projects: ["acme"] }])).toEqual({ kind: "picked", project: "acme", from: "explicit" });
    expect(pickProject([{ from: "config", projects: ["a"] }, { from: "env", projects: ["b"] }])).toMatchObject({ project: "a", from: "config" });
  });
  it("한 주입자가 둘 이상을 건네면 고르지 않는다(위 폴더에 저장소 둘)", () => {
    expect(pickProject([{ from: "folder", projects: ["acme-dna", "acme"] }])).toEqual({ kind: "ambiguous", from: "folder", projects: ["acme", "acme-dna"] });
  });
  it("같은 값이 겹치면 하나로 본다, 없으면 none", () => {
    expect(pickProject([{ from: "folder", projects: ["x", "x"] }])).toMatchObject({ kind: "picked", project: "x" });
    expect(pickProject([])).toEqual({ kind: "none" });
  });
});

describe("시나리오", () => {
  it("1: 저장소 안에서 연 세션은 폴더 주입자로 그 프로젝트를 싣는다", () => {
    const s = sessionContext(EMPTY_SESSION, pickProject([{ from: "folder", projects: ["acme"] }]));
    expect(s).toMatchObject({ load: ["worker", "project"], project: "acme" });
    expect(placeVerdict(s.state, "/home/user/acme/apps/x.ts", places)).toMatchObject({ kind: "own", loadRules: true });
  });

  it("2: 저장소 둘이 붙은 스레드는 환경이 정한 프로젝트 하나만 싣는다", () => {
    const s = sessionContext(EMPTY_SESSION, pickProject([{ from: "folder", projects: ["acme-dna", "acme"] }, { from: "env", projects: ["acme-dna"] }]));
    expect(s.project).toBe("acme-dna");
    expect(s.load).toEqual(["worker", "project"]);
  });

  it("2': 환경 선언이 없고 저장소가 둘이면 작업자만 싣고 고르라고 알린다", () => {
    const s = sessionContext(EMPTY_SESSION, pickProject([{ from: "folder", projects: ["acme-dna", "acme"] }]));
    expect(s.load).toEqual(["worker"]);
    expect(s.notice).toContain("folder: acme, acme-dna");
  });

  it("3: dna 세션이 acme 파일을 고치려 하면 막고 그 프로젝트에 맡기라고 알린다", () => {
    const st = startWorkVerdict({ project: "acme-dna", loaded: [] }, "acme-dna");
    if (st.kind !== "ok") throw new Error("시작이 막힘");
    const v = placeVerdict(st.state, "/home/user/acme/apps/web/x.ts", places);
    expect(v.kind).toBe("foreign");
    if (v.kind === "foreign") expect(v.reason).toContain("바꿀 일은 acme에 일 자체를 맡겨요");
  });

  it("4·12: 자리 없는 일(리서치·빈 폴더)은 작업자와 프로젝트만, 편집은 자리 밖이라 그대로", () => {
    const s = sessionContext(EMPTY_SESSION, pickProject([{ from: "explicit", projects: ["acme-marketing"] }]));
    expect(s.load).toEqual(["worker", "project"]);
    expect(placeVerdict(s.state, "/Users/c/notes/post.md", places)).toEqual({ kind: "outside" });
  });

  it("9: 제 자리 규칙은 처음 만질 때 한 번만 싣는다", () => {
    const a = placeVerdict({ project: "acme", loaded: [] }, "/home/user/acme/a.ts", places);
    if (a.kind !== "own") throw new Error();
    const b = placeVerdict(a.state, "/home/user/acme/b.ts", places);
    expect([a.loadRules, b.kind === "own" && b.loadRules]).toEqual([true, false]);
  });

  it("11: 같은 세션에서 다른 프로젝트의 일을 시작하면 막는다", () => {
    const st = startWorkVerdict(EMPTY_SESSION, "acme-dna");
    if (st.kind !== "ok") throw new Error();
    expect(startWorkVerdict(st.state, "acme")).toMatchObject({ kind: "block" });
    expect(startWorkVerdict(st.state, "acme-dna").kind).toBe("ok");
  });

  it("첫 일이 주입된 프로젝트와 달라도 첫 일이 확정한다(확정 전 주입은 기본값)", () => {
    const s = sessionContext(EMPTY_SESSION, pickProject([{ from: "env", projects: ["acme-dna"] }]));
    const st = startWorkVerdict(s.state, "acme");
    expect(st).toMatchObject({ kind: "ok", state: { project: "acme", fixed: true } });
    if (st.kind === "ok") expect(sessionContext(st.state, pickProject([{ from: "env", projects: ["acme-dna"] }])).project).toBe("acme");
  });

  it("끝낼 때 남의 자리에 바뀐 것이 남으면 자리마다 막는다", () => {
    const st = { project: "acme-dna", fixed: true, loaded: [] };
    expect(endVerdict(st, ["/home/user/acme-dna/src/a.ts"], places)).toEqual({ kind: "ok" });
    const v = endVerdict(st, ["/home/user/acme/a.ts", "/home/user/acme/b.ts", "/tmp/x"], places);
    expect(v).toMatchObject({ kind: "block" });
    if (v.kind === "block") expect(v.reasons).toHaveLength(1);
  });

  it("프로젝트를 모르는 세션은 처음 고친 자리가 세션 프로젝트를 확정하고, 그 뒤 다른 자리는 막힌다(도식 8f, 시나리오 2·3)", () => {
    const first = placeVerdict(EMPTY_SESSION, "/home/user/acme-dna/README.md", places);
    expect(first).toMatchObject({ kind: "own", state: { project: "acme-dna", fixed: true, loaded: ["/home/user/acme-dna"] } });
    const st = first.kind === "own" ? first.state : EMPTY_SESSION;
    const second = placeVerdict(st, "/home/user/acme/apps/web/a.ts", places);
    expect(second).toMatchObject({ kind: "foreign" });
    if (second.kind === "foreign") expect(second.reason).toContain("이 세션은 acme-dna의 일을 해요");
    // 확정 뒤 제 자리를 다시 고치면 상태는 그대로(같은 값을 돌려줘 적지 않게)
    const again = placeVerdict(st, "/home/user/acme-dna/src/a.ts", places);
    expect(again.kind === "own" && again.state).toBe(st);
    // 주입만 된 세션(확정 전)도 처음 고친 제 자리에서 확정한다
    expect(placeVerdict({ project: "acme", loaded: [] }, "/home/user/acme/a.ts", places)).toMatchObject({ kind: "own", state: { project: "acme", fixed: true } });
    // 자리 밖 편집은 확정하지 않는다
    expect(placeVerdict(EMPTY_SESSION, "/tmp/x.ts", places)).toEqual({ kind: "outside" });
    // 끝낼 때 검사도 같은 상태로 돈다(시나리오 9)
    expect(endVerdict(st, ["/home/user/acme/apps/web/a.ts"], places)).toMatchObject({ kind: "block" });
  });
});

describe("훅 스크립트에 옮겨 싣기", () => {
  it("판정 함수는 스스로 완결되어 글로 옮겨도 같은 판정을 낸다", () => {
    const src = ["const __name = (f) => f;", ...VERDICT_FUNCTIONS.map(String), "return { pickProject, placeVerdict };"].join("\n");
    const fns = new Function(src)() as { pickProject: typeof pickProject; placeVerdict: typeof placeVerdict };
    expect(fns.pickProject([{ from: "folder", projects: ["a"] }, { from: "env", projects: ["b"] }])).toEqual(pickProject([{ from: "folder", projects: ["a"] }, { from: "env", projects: ["b"] }]));
    expect(fns.placeVerdict({ project: "acme-dna", loaded: [] }, "/home/user/acme/x", places)).toEqual(placeVerdict({ project: "acme-dna", loaded: [] }, "/home/user/acme/x", places));
  });
  it("고르는 차례는 INJECTORS와 같다", () => {
    const cands = INJECTORS.map((from, i) => ({ from, projects: [String(i)] }));
    for (let i = 0; i < INJECTORS.length; i++) expect(pickProject(cands.slice(i))).toMatchObject({ from: INJECTORS[i] });
  });
});

describe("자리 찾기", () => {
  it("가장 깊은 루트, 이름이 겹치는 형제 폴더는 섞지 않는다", () => {
    const ps: Place[] = [{ root: "/w/a", project: "a" }, { root: "/w/a/sub", project: "s" }, { root: "/w/ab", project: "ab" }];
    expect(placeOf("/w/a/sub/x", ps)?.project).toBe("s");
    expect(placeOf("/w/a/x", ps)?.project).toBe("a");
    expect(placeOf("/w/ab/x", ps)?.project).toBe("ab");
    expect(placeOf("/w/abc", ps)).toBeUndefined();
  });
});

describe("세션을 열 때 이 자리 글 싣기(도식 8a)", () => {
  it("정해진 프로젝트가 이 자리가 아니면 싣지 않고, 이 자리거나 정해지지 않았으면 싣는다", () => {
    const pick = (p?: string) => pickProject(envCandidates(p));
    expect(loadsHere(EMPTY_SESSION, pick("dna"), "acme")).toBe(false);
    expect(loadsHere(EMPTY_SESSION, pick("acme"), "acme")).toBe(true);
    expect(loadsHere(EMPTY_SESSION, pick(), "acme")).toBe(true);
    // 확정한 세션 상태가 환경보다 앞선다(첫 일이 정한다)
    expect(loadsHere({ project: "dna", fixed: true, loaded: [] }, pick("acme"), "acme")).toBe(false);
  });
  it("환경 주입은 빈 값·글이 아닌 값을 후보로 치지 않는다", () => {
    expect(envCandidates("  ")).toEqual([]);
    expect(envCandidates(undefined)).toEqual([]);
    expect(envCandidates(" dna ")).toEqual([{ from: "env", projects: ["dna"] }]);
  });
  it("세션 상태 파일 이름은 파일 이름에 못 쓰는 글자를 바꾼다", () => {
    expect(sessionStateName("a/b:c")).toBe("a%002fb%003ac.json");
    expect(sessionStateName("0b7c1f2e-6a4d-4e2b-9c1a-3f5e8d7a6b10")).toBe("0b7c1f2e-6a4d-4e2b-9c1a-3f5e8d7a6b10.json");
    // F15: 다른 id는 다른 파일(예전엔 a/b·a_b·a:b가 모두 a_b.json)
    const ids = ["a/b", "a_b", "a:b", "a%002fb", "a%b", "가", "%ac00", "a\u0000b"];
    expect(new Set(ids.map(sessionStateName)).size).toBe(ids.length);
    for (const n of ids.map(sessionStateName)) expect(n).toMatch(/^[A-Za-z0-9_.%-]+\.json$/);
  });
});

describe("폴더 주입자: 세션을 연 폴더가 든 자리(도식 8c)", () => {
  it("연 폴더는 처음 한 번만 적고, 자리 안이면 그 프로젝트도 적는다", () => {
    const first = openedState(EMPTY_SESSION, "/home/user/acme/apps/web", places);
    expect(first.opened).toEqual({ folder: "/home/user/acme/apps/web", project: "acme" });
    // 이어 연 세션·대화 줄이기 뒤의 시작은 처음 것을 둔다(같은 상태를 돌려줘 쓰지 않게)
    expect(openedState(first, "/home/user/acme-dna", places)).toBe(first);
    // 자리들 위 폴더는 폴더만 적는다(프로젝트 없음)
    expect(openedState(EMPTY_SESSION, "/home/user", places).opened).toEqual({ folder: "/home/user" });
    // 글이 아니거나 빈 폴더는 적지 않는다
    for (const cwd of [undefined, "", 3]) expect(openedState(EMPTY_SESSION, cwd, places)).toBe(EMPTY_SESSION);
  });
  it("후보: 상태에 적힌 연 폴더가 먼저, 없으면 지금 입력의 폴더, 자리들 위면 없음", () => {
    const opened = openedState(EMPTY_SESSION, "/home/user/acme-dna/src", places);
    // 세션 중에 다른 자리로 옮겨 가도(cwd) 연 폴더의 프로젝트가 그대로다
    expect(folderCandidates(opened, "/home/user/acme", places)).toEqual([{ from: "folder", projects: ["acme-dna"] }]);
    expect(folderCandidates(EMPTY_SESSION, "/home/user/acme", places)).toEqual([{ from: "folder", projects: ["acme"] }]);
    expect(folderCandidates(EMPTY_SESSION, "/home/user", places)).toEqual([]);
    expect(folderCandidates(EMPTY_SESSION, undefined, places)).toEqual([]);
    // 상태에 적은 연 폴더가 자리들 위면 지금 폴더로 바꾸지 않는다
    expect(folderCandidates(openedState(EMPTY_SESSION, "/home/user", places), "/home/user/acme", places)).toEqual([]);
    // 이웃 이름 폴더(/home/user/acme-dna는 acme 안이 아니다)
    expect(folderCandidates(EMPTY_SESSION, "/home/user/acme-dna", places)).toEqual([{ from: "folder", projects: ["acme-dna"] }]);
  });
  it("차례는 환경 다음: 환경 주입이 폴더를 이긴다", () => {
    const c = [...envCandidates("acme"), ...folderCandidates(EMPTY_SESSION, "/home/user/acme-dna", places)];
    expect(pickProject(c)).toMatchObject({ project: "acme", from: "env" });
    expect(pickProject(folderCandidates(EMPTY_SESSION, "/home/user/acme-dna", places))).toMatchObject({ project: "acme-dna", from: "folder" });
  });
  it("훅 스크립트에 옮겨 실린다", () => {
    expect(VERDICT_FUNCTIONS).toEqual(expect.arrayContaining([openedState, folderCandidates]));
  });

  it("세션 설정 주입자: 설정의 프로젝트가 환경·폴더보다 앞서고, 틀린 설정은 후보 없이 알린다", () => {
    const places: Place[] = [{ root: "/w/a", project: "a" }];
    const given = (agent?: string, project?: string) => pickProject(injectedCandidates({ config: sessionConfigOf(agent), project }, EMPTY_SESSION, "/w/a", places));
    expect(given('{"project":"b"}', "c")).toEqual({ kind: "picked", project: "b", from: "config" });
    expect(given(undefined, "c")).toEqual({ kind: "picked", project: "c", from: "env" });
    expect(given("{깨짐", undefined)).toEqual({ kind: "picked", project: "a", from: "folder" });
    expect(sessionConfigCandidates(sessionConfigOf("{}"))).toEqual([]);
    expect(sessionConfigCandidates(undefined)).toEqual([]);
  });
  it("프로젝트 출처: 환경이 준 프로젝트로 막을 때만 환경이 틀렸을 수 있다고 덧붙인다", () => {
    const names = { config: "C", env: "E" };
    expect(sessionContext(EMPTY_SESSION, { kind: "picked", project: "a", from: "env" }).from).toBe("env");
    expect(sessionContext({ loaded: [], project: "a", fixed: true }, { kind: "none" }).from).toBe("fixed");
    expect(projectOriginNote("a", "config", names)).toContain("이 환경의 C에서 왔어요");
    expect(projectOriginNote("a", "env", names)).toContain("이 환경의 E에서 왔어요");
    for (const from of ["explicit", "folder", "fixed", undefined] as const) expect(projectOriginNote("a", from, names)).toBeUndefined();
  });
  it("연 폴더 고르기: 세션 설정의 자리가 있으면 그것, 없으면 하네스가 준 폴더", () => {
    expect(openedFolder(sessionConfigOf('{"project":"p","place":"/w/p"}'), "/elsewhere")).toBe("/w/p");
    expect(openedFolder(sessionConfigOf(undefined), "/elsewhere")).toBe("/elsewhere");
    const places: Place[] = [{ root: "/w/a", project: "a" }];
    expect(pickProject(injectedCandidates({ config: sessionConfigOf('{"project":"b","place":"/w/a"}') }, EMPTY_SESSION, "/x", places))).toEqual({ kind: "picked", project: "b", from: "config" });
    expect(folderCandidates(EMPTY_SESSION, openedFolder(sessionConfigOf('{"project":"b","place":"/w/a"}'), "/x"), places)).toEqual([{ from: "folder", projects: ["a"] }]);
  });
});

describe("아는 자리(정적 0 뒤: 표시는 실행기, 주인은 기기 자리 목록)", () => {
  const marker = new Set(["/w/b", "/w/c"]);
  it("파일을 품은 가장 가까운 표시된 위 폴더(파일 자신은 보지 않는다), 없으면 없음", () => {
    expect(enclosingRoot("/w/b/src/x.ts", (d) => marker.has(d))).toBe("/w/b");
    expect(enclosingRoot("/w/b", (d) => marker.has(d))).toBeUndefined();
    expect(enclosingRoot("/w/loose/z.ts", (d) => marker.has(d))).toBeUndefined();
  });
  it("내 자리 → 기기 자리 목록 → 표시만 찾은 자리 차례로 합치고, 같은 루트는 앞의 것(주인을 아는 것)이 이긴다", () => {
    expect(knownPlaces([{ root: "/w/a", project: "a" }], [{ root: "/w/b/", project: "b" }], ["/w/b", "/w/c"])).toEqual([{ root: "/w/a", project: "a" }, { root: "/w/b/", project: "b" }, { root: "/w/c" }]);
  });
  it("주인을 모르는 자리는 프로젝트를 모르는 세션에서도 남의 자리로 막고, 받은함 대신 그 프로젝트 세션·사람에게 맡긴다", () => {
    const ps = knownPlaces([{ root: "/w/a", project: "a" }], [], ["/w/c"]);
    for (const st of [EMPTY_SESSION, { project: "a", loaded: [] }]) {
      const v = placeVerdict(st, "/w/c/README.md", ps);
      expect([v.kind, v.kind === "foreign" && v.reason.includes("주인을 몰라요"), v.kind === "foreign" && v.reason.includes("받은함")]).toEqual(["foreign", true, false]);
    }
    expect(endVerdict({ project: "a", loaded: [] }, ["/w/c/x"], ps)).toEqual({ kind: "block", reasons: [expect.stringContaining("주인을 모르는 neuron 자리")] });
  });
});
