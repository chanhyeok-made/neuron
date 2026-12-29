import { HARNESS_ID } from "./harness";
import { describe, expect, it } from "vitest";
import { approvalRef } from "../intent/changes";
import { harnessesOf, otherPlacesOf, KEY_NAMES, keySpaceFileName, keySpaceOfCache, configKeyOf, keyValueOf, placeClashes, unknownProjectName, projectOfId, keyOnlyRefused, sessionConfigNotice, sessionConfigOf, sourceKeyFor } from "./session-config";

describe("세션 설정 계약", () => {
  it("비었으면 none", () => {
    expect(sessionConfigOf(undefined)).toEqual({ kind: "none" });
    expect(sessionConfigOf("  ")).toEqual({ kind: "none" });
  });
  it("모양이 맞으면 설정", () => {
    expect(sessionConfigOf(JSON.stringify({ project: " acme ", harness: "codex", place: "/w/acme", keys: { source: "DOCS_KEY_ACME" } }))).toEqual({
      kind: "ok",
      config: { project: "acme", name: "acme", harness: "codex", place: "/w/acme", keys: { source: "DOCS_KEY_ACME" } },
    });
    expect(sessionConfigOf('{"project":"acme-dna"}')).toEqual({ kind: "ok", config: { project: "acme-dna", name: "acme-dna" } });
  });
  it("모르면 짐작하지 않고 까닭과 실패", () => {
    for (const bad of ["acme", "[]", "{}", '{"project":""}', '{"project":"a","harness":"Cursor"}', '{"project":"a","place":"rel/dir"}', '{"project":"a","keys":{"source":"ey.secret value"}}', '{"project":"a","who":"x"}', '{"project":"a","keys":{"inbox":"K"}}']) {
      const r = sessionConfigOf(bad);
      expect(r.kind, bad).toBe("bad");
    }
  });
  it("틀린 설정은 알릴 글, 없거나 맞으면 없음", () => {
    expect(sessionConfigNotice(sessionConfigOf("{}"), "NEURON_SESSION_CONFIG")).toContain("keys.source");
    expect(sessionConfigNotice(sessionConfigOf(undefined), "NEURON_SESSION_CONFIG")).toBeUndefined();
  });
  it("원천 키 고르기: 세션 설정이 말한 자리 → 저장소 키 환경 변수 → 기기 키 파일, 말한 자리가 비면 돌지 않고 실패", () => {
    const cfg = projectOfId(sessionConfigOf('{"projectId":"H_P","keys":{"source":"K_P"}}'), [{ project: "p", id: "H_P" }]);
    const file = () => "f";
    expect(sourceKeyFor(cfg, "p", "REPO", { K_P: "k", REPO: "r" }, file)).toEqual({ kind: "key", key: "k", from: "K_P" });
    expect(sourceKeyFor(cfg, "p", "REPO", { REPO: "r" }, file).kind).toBe("bad");
    expect(sourceKeyFor(cfg, "q", "REPO", { REPO: "r" }, file)).toEqual({ kind: "key", key: "r", from: "REPO" });
    expect(sourceKeyFor(sessionConfigOf(undefined), "p", "REPO", {}, file)).toEqual({ kind: "key", key: "f", from: "device" });
    expect(sourceKeyFor(sessionConfigOf(undefined), "p", undefined, {}, () => undefined)).toEqual({ kind: "none" });
    // 받은 설정을 못 읽었으면(모양이 틀림) 저장소 키·기기 키로 돌지 않는다
    expect(sourceKeyFor(sessionConfigOf("{"), "p", "REPO", { REPO: "r" }, file).kind).toBe("bad");
  });
  it("키만 준 설정의 키 자리가 비면 bad: 그 키가 고를 프로젝트를 모르니 다른 키로 돌지 않는다", () => {
    const keysOnly = sessionConfigOf('{"keys":{"source":"NOPE"}}');
    expect(configKeyOf(keysOnly, "NEURON_SESSION_CONFIG", {})).toMatchObject({ kind: "bad", reason: expect.stringContaining("NOPE에 둔다고 했는데 비었어요") });
    expect(configKeyOf(keysOnly, "NEURON_SESSION_CONFIG", { NOPE: "k" })).toEqual({ kind: "key", name: "NOPE", key: "k" });
    expect(configKeyOf(sessionConfigOf(undefined), "NEURON_SESSION_CONFIG", {})).toEqual({ kind: "none" });
  });
  it("키 값 판정: 자르지 않고, 앞뒤든 안이든 머리글에 못 싣는 글자가 있으면 자리·길이·종류·어디로 실패하되 값은 적지 않는다", () => {
    expect(keyValueOf(undefined, "K")).toEqual({ kind: "none" });
    expect(keyValueOf(null, "K")).toEqual({ kind: "none" });
    expect(keyValueOf("", "K")).toEqual({ kind: "none" });
    expect(keyValueOf("sk_abc", "K")).toEqual({ kind: "key", key: "sk_abc" });
    expect(keyValueOf("sk_abc\n", "K")).toMatchObject({ kind: "bad", reason: expect.stringContaining("끝에 줄바꿈 1개") });
    expect(keyValueOf("  sk_abc\r\n", "K")).toMatchObject({ kind: "bad", reason: expect.stringMatching(/앞·끝에 빈칸·줄바꿈 4개/) });
    expect(keyValueOf(" \n", "K")).toMatchObject({ kind: "bad", reason: expect.stringContaining("모두에") });
    for (const [raw, kind] of [["sk_ab\ncd", "줄바꿈"], ["sk ab", "빈칸"], ["sk\u0007ab", "제어 글자"], ["sk_키", "ASCII 밖 글자"]] as const) {
      const r = keyValueOf(raw, "DOCS_KEY_X");
      expect(r.kind, raw).toBe("bad");
      const reason = r.kind === "bad" ? r.reason : "";
      expect(reason).toContain("DOCS_KEY_X");
      expect(reason).toContain(kind);
      expect(reason).not.toContain("sk_");
      expect(reason).not.toContain("ab");
    }
  });
  it("못 쓰는 키 값은 다음 자리로 돌지 않고 그 자리를 밝혀 실패한다(키를 고르는 두 곳 모두)", () => {
    const none = sessionConfigOf(undefined);
    expect(sourceKeyFor(none, "p", "REPO", { REPO: "r\n" }, () => "f")).toMatchObject({ kind: "bad", reason: expect.stringContaining("REPO") });
    expect(sourceKeyFor(none, "p", "REPO", { REPO: "r\nx" }, () => "f")).toMatchObject({ kind: "bad", reason: expect.stringContaining("REPO") });
    // 키 파일은 한 줄 글: 끝 줄바꿈 하나(\n·\r\n)는 파일 모양이라 떼고, 그 밖은 값으로 판정한다
    expect(sourceKeyFor(none, "p", "REPO", {}, () => "f\n")).toEqual({ kind: "key", key: "f", from: "device" });
    expect(sourceKeyFor(none, "p", "REPO", {}, () => "f\r\n")).toEqual({ kind: "key", key: "f", from: "device" });
    expect(sourceKeyFor(none, "p", "REPO", {}, () => "f\n\n")).toMatchObject({ kind: "bad", reason: expect.stringContaining("device") });
    expect(sourceKeyFor(none, "p", "REPO", {}, () => " f\n")).toMatchObject({ kind: "bad", reason: expect.stringContaining("device") });
    expect(sourceKeyFor(none, "p", "REPO", {}, () => "f x")).toMatchObject({ kind: "bad", reason: expect.stringContaining("device") });
    const keysOnly = sessionConfigOf('{"keys":{"source":"K"}}');
    expect(configKeyOf(keysOnly, "NEURON_SESSION_CONFIG", { K: "k" })).toEqual({ kind: "key", name: "K", key: "k" });
    expect(configKeyOf(keysOnly, "NEURON_SESSION_CONFIG", { K: "k\n" }).kind).toBe("bad");
    expect(configKeyOf(keysOnly, "NEURON_SESSION_CONFIG", { K: "k\nk" }).kind).toBe("bad");
  });
  it("이름 없이 원천 키만 줘도 설정이고, 이름도 키도 없으면 실패", () => {
    expect(sessionConfigOf('{"keys":{"source":"K"},"harness":"codex"}')).toEqual({ kind: "ok", config: { keys: { source: "K" }, harness: "codex" } });
    expect(sessionConfigOf('{"harness":"codex"}').kind).toBe("bad");
  });
  it("둔 키의 공간: 모양이 맞으면 그 공간, 깨지면 모름(키 → 공간 판단은 원천 키 어댑터의 시험)", () => {
    expect(keySpaceOfCache(keySpaceFileName("ab") && JSON.stringify({ id: "m" }))).toEqual({ id: "m" });
    expect(keySpaceOfCache("깨짐")).toBeUndefined();
  });
  it("프로젝트 id도 이름도 없이 원천 키만 준 설정은 받지 않는다(키로 프로젝트를 고르지 않고, 다른 키로 조용히 돌지도 않는다)", () => {
    expect(keyOnlyRefused(sessionConfigOf('{"keys":{"source":"K"}}')).kind).toBe("bad");
    const withId = sessionConfigOf('{"projectId":"H","keys":{"source":"K"}}');
    expect(keyOnlyRefused(withId)).toBe(withId);
    const named = sessionConfigOf('{"project":"acme","keys":{"source":"K"}}');
    expect(keyOnlyRefused(named)).toBe(named);
    const none = sessionConfigOf(undefined);
    expect(keyOnlyRefused(none)).toBe(none);
  });
  it("프로젝트 id를 준 설정은 그 id를 가리키는 자리 이름으로 채운다(원천에 묻지 않는다)", () => {
    const given = sessionConfigOf('{"projectId":"H1","keys":{"source":"K"}}');
    const places = [{ project: "acme", id: "H1", space: "S" }, { project: "vaultly", id: "H2", space: "S" }, { project: "old" }];
    expect(projectOfId(given, places)).toEqual({ kind: "ok", config: { projectId: "H1", keys: { source: "K" }, name: "acme" } });
    // 한 공간에 프로젝트가 둘이어도 id로 갈린다(키의 공간으로는 고르지 못하던 것)
    expect(projectOfId(sessionConfigOf('{"projectId":"H2","keys":{"source":"K"}}'), places)).toMatchObject({ kind: "ok", config: { name: "vaultly" } });
    // 이 기기에 그 id의 자리가 없으면 어느 자리와도 같지 않은 이름
    expect(projectOfId(sessionConfigOf('{"projectId":"H9"}'), places)).toMatchObject({ kind: "ok", config: { name: unknownProjectName("H9") } });
    // 한 id를 두 이름이 가리키면 고르지 않는다
    expect(projectOfId(given, [...places, { project: "other", id: "H1" }]).kind).toBe("bad");
    // id가 없으면 그대로
    const keyed = sessionConfigOf('{"keys":{"source":"K"}}');
    expect(projectOfId(keyed, places)).toBe(keyed);
  });
  it("자리 목록의 이름·공간 엇갈림을 알린다(한 공간 한 이름)", () => {
    expect(placeClashes([{ project: "a", space: "S" }, { project: "a", space: "S" }, { project: "b" }])).toEqual([]);
    expect(placeClashes([{ project: "a", space: "S" }, { project: "b", space: "S" }])).toHaveLength(1);
    expect(placeClashes([{ project: "a", space: "S" }, { project: "a", space: "T" }])).toHaveLength(1);
  });
  it("프로젝트 id로 프로젝트를 채운 뒤에야 그 키를 이 프로젝트 키로 쓴다", () => {
    const filled = projectOfId(sessionConfigOf('{"projectId":"H","keys":{"source":"K_P"}}'), [{ project: "p", id: "H" }]);
    expect(sourceKeyFor(filled, "p", "REPO", { K_P: "k", REPO: "r" }, () => undefined)).toEqual({ kind: "key", key: "k", from: "K_P" });
    expect(sourceKeyFor(filled, "q", "REPO", { K_P: "k", REPO: "r" }, () => undefined)).toEqual({ kind: "key", key: "r", from: "REPO" });
  });
  it("키 이름 목록은 모양 검사와 같다", () => {
    expect(KEY_NAMES).toEqual(["source"]);
  });
  it("하네스 고르기: 설정이 정했으면 그것 하나를 꼭, 없으면 찾은 것 모두를 되는 대로", () => {
    expect(harnessesOf(sessionConfigOf('{"project":"p","harness":"codex"}'), ["claude-code"])).toEqual({ harnesses: ["codex"], strict: true });
    expect(harnessesOf(sessionConfigOf(undefined), ["claude-code", "codex"])).toEqual({ harnesses: ["claude-code", "codex"], strict: false });
    expect(harnessesOf(sessionConfigOf("{깨짐"), ["claude-code"])).toEqual({ harnesses: ["claude-code"], strict: false });
    // 하네스 이름은 모양만 본다(어느 하네스가 깔렸는지는 조립이 정한다): 모양은 계약 HARNESS_ID와 같다
    for (const h of ["claude-code", "pi", "new-harness"]) expect(sessionConfigOf(JSON.stringify({ project: "p", harness: h })).kind, h).toBe("ok");
    for (const h of ["Claude", "", "a b", "-x", "a".repeat(41), 1]) expect(sessionConfigOf(JSON.stringify({ project: "p", harness: h })).kind, String(h)).toBe("bad");
    expect(sessionConfigOf.toString()).toContain(HARNESS_ID.slice(1, -1));
  });
});

describe("tools(꽂은 도구 목록)", () => {
  const base = { projectId: "p1" };
  it("영문 소문자 역할 목록을 받고 겹침을 하나로 한다", () => {
    const r = sessionConfigOf(JSON.stringify({ ...base, tools: ["worklog", "vaultly", "worklog"] }));
    expect(r).toMatchObject({ kind: "ok", config: { tools: ["worklog", "vaultly"] } });
  });
  it("모양이 틀리면 분명히 실패한다", () => {
    expect(sessionConfigOf(JSON.stringify({ ...base, tools: ["Worklog"] })).kind).toBe("bad");
    expect(sessionConfigOf(JSON.stringify({ ...base, tools: "worklog" })).kind).toBe("bad");
  });
  it("없으면 칸을 만들지 않는다", () => {
    expect(sessionConfigOf(JSON.stringify(base))).toMatchObject({ kind: "ok" });
    expect((sessionConfigOf(JSON.stringify(base)) as { config: object }).config).not.toHaveProperty("tools");
  });
});

describe("waive(이 프로젝트에서 뺄 부분과 까닭·허락)", () => {
  const cfg = (waive: unknown) => sessionConfigOf(JSON.stringify({ projectId: "p1", waive }));
  const ok = { part: "worklog", why: " 가둔 자리라 도구를 받지 않아요 ", approval: "e3644830e1f9efd4d5f3#21" };
  it("까닭과 허락 글 자리가 있는 항목을 받는다(앞뒤 빈칸은 뗀다)", () => {
    expect(cfg([ok])).toEqual({ kind: "ok", config: { projectId: "p1", waive: [{ part: "worklog", why: "가둔 자리라 도구를 받지 않아요", approval: "e3644830e1f9efd4d5f3#21" }] } });
  });
  it("까닭·허락이 없거나 꼴이 틀리면 짐작하지 않고 bad다", () => {
    expect(cfg([{ ...ok, why: " " }]).kind).toBe("bad");
    expect(cfg([{ part: "worklog", why: "x" }]).kind).toBe("bad");
    for (const approval of ["e3644830e1f9efd4d5f3", "short#1", "e3644830e1f9efd4d5f3#", "e3644830e1f9efd4d5f3#x"]) expect(cfg([{ ...ok, approval }]).kind).toBe("bad");
    expect(cfg([{ ...ok, extra: 1 }]).kind).toBe("bad");
    expect(cfg([{ ...ok, part: "Worklog" }]).kind).toBe("bad");
    expect(cfg([ok, ok]).kind).toBe("bad");
    expect(cfg([]).kind).toBe("bad");
    expect(cfg(ok).kind).toBe("bad");
  });
  it("허락 글 자리의 꼴은 의도 바꾸기의 approvalRef와 같다(옮겨 싣는 함수라 같은 꼴을 따로 적었다)", () => {
    for (const a of ["e3644830e1f9efd4d5f3#21", "e3644830e1f9efd4d5f3#0", "e3644830e1f9efd4d5f#21", "e3644830e1f9efd4d5f3#2x", "e3644830e1f9efd4d5f3-21"]) expect(cfg([{ ...ok, approval: a }]).kind === "ok").toBe(approvalRef(a) !== null);
  });
});

describe("hookObservation(호출 관측 판 1 설정)", () => {
  const ok = { version: 1, endpoint: "http://127.0.0.1:7777/obs", tokenEnv: "OBS_TOKEN", requestTimeoutMs: 500, totalWaitBudgetMs: 2000 };
  const cfg = (hookObservation: unknown) => sessionConfigOf(JSON.stringify({ projectId: "p1", hookObservation }));
  it("판 1 다섯 칸을 그대로 받는다(비밀 값이 아니라 환경 변수 이름)", () => {
    expect(cfg(ok)).toEqual({ kind: "ok", config: { projectId: "p1", hookObservation: ok } });
    expect(cfg({ ...ok, endpoint: "https://obs.example/a/", requestTimeoutMs: 2000 }).kind).toBe("ok");
  });
  it("모양이 틀리거나 주소에 비밀·질의·조각이 있으면 짐작하지 않고 bad다", () => {
    for (const bad of [
      null, [], { ...ok, version: 2 }, { ...ok, extra: 1 }, (({ tokenEnv: _, ...rest }) => rest)(ok),
      { ...ok, endpoint: "ftp://h/x" }, { ...ok, endpoint: "http://u:p@h/x" }, { ...ok, endpoint: "http://h/x?t=1" }, { ...ok, endpoint: "http://h/x#a" }, { ...ok, endpoint: "http://h/a b" }, { ...ok, endpoint: "not a url" },
      { ...ok, tokenEnv: "1X" }, { ...ok, tokenEnv: "A-B" }, { ...ok, tokenEnv: "" },
      { ...ok, requestTimeoutMs: 0 }, { ...ok, totalWaitBudgetMs: 1.5 }, { ...ok, requestTimeoutMs: "500" }, { ...ok, requestTimeoutMs: 2001 },
    ]) expect(cfg(bad).kind).toBe("bad");
  });
});

describe("said(자리가 준 사람 말 파일)", () => {
  const ok = { version: 1, file: "/seat/said/a.jsonl", owner: "0000000000000b03" };
  const cfg = (said: unknown) => sessionConfigOf(JSON.stringify({ projectId: "p1", said }));
  it("판 1 세 칸을 그대로 받고, 모르는 판·칸이나 틀린 모양은 bad다", () => {
    expect(cfg(ok)).toEqual({ kind: "ok", config: { projectId: "p1", said: ok } });
    for (const bad of [null, [], { ...ok, version: 2 }, { ...ok, extra: 1 }, { ...ok, file: "rel/a.jsonl" }, { ...ok, owner: "" }, { ...ok, owner: "a b" }]) expect(cfg(bad).kind).toBe("bad");
  });
});

describe("confinement(자리가 준 쓰기 가둠)와 훑을 남의 자리", () => {
  const ok = { version: 1, by: "os", write: ["/r/agent", "/private/tmp"] };
  const cfg = (confinement: unknown) => sessionConfigOf(JSON.stringify({ projectId: "p1", confinement }));
  it("판 1 세 칸을 그대로 받고, 모양이 틀리면 bad다", () => {
    expect(cfg(ok)).toEqual({ kind: "ok", config: { projectId: "p1", confinement: ok } });
    expect(cfg({ ...ok, write: [] }).kind).toBe("ok");
    for (const bad of [null, [], { ...ok, version: 2 }, { ...ok, extra: 1 }, { ...ok, by: "OS" }, { ...ok, write: "/r" }, { ...ok, write: ["r/rel"] }, { ...ok, write: [1] }]) expect(cfg(bad).kind).toBe("bad");
  });
  // @intent principle:meta.layers@1
  it("닫힌 경우: 가둠은 겹치는 자리만, 판 2는 목록, 설정 없음은 상한까지 기기 목록, 그 밖은 모름", () => {
    const places = [{ root: "/r/agent/wt/a" }, { root: "/r" }, { root: "/other/x" }, { root: "/r/agent-2" }];
    expect(otherPlacesOf(cfg(ok), places, 50)).toEqual({ kind: "confined", places: [{ root: "/r/agent/wt/a" }, { root: "/r" }] });
    expect(otherPlacesOf(cfg({ ...ok, write: ["/r/agent/"] }), [{ root: "/r/agent" }, { root: "/r/agent-2/" }], 50)).toEqual({ kind: "confined", places: [{ root: "/r/agent" }] });
    const v2 = sessionConfigOf(JSON.stringify({ projectId: "p1", place: "/w", harness: "claude-code", hookExecution: { version: 2, directory: "/c", stateDirectory: "/s", places: [] } }));
    expect(otherPlacesOf(v2, places, 50)).toEqual({ kind: "listed", places });
    expect(otherPlacesOf({ kind: "none" }, places, 50)).toEqual({ kind: "device", places });
    expect(otherPlacesOf({ kind: "none" }, places, 3)).toEqual({ kind: "unknown", why: "이 기기의 남의 자리가 4곳으로 상한 3곳을 넘어요", skipped: 4 });
    expect(otherPlacesOf(sessionConfigOf(JSON.stringify({ projectId: "p1" })), places, 50)).toMatchObject({ kind: "unknown", skipped: 4 });
    expect(otherPlacesOf({ kind: "bad", reason: "x" }, [], 50)).toMatchObject({ kind: "unknown", skipped: 0 });
  });
});

describe("keepInstructions(일터의 지시 글을 그대로 둠)", () => {
  const cfg = (keepInstructions: unknown) => sessionConfigOf(JSON.stringify({ projectId: "p1", keepInstructions }));
  it("true만 받고, 다른 값은 bad다", () => {
    expect(cfg(true)).toEqual({ kind: "ok", config: { projectId: "p1", keepInstructions: true } });
    for (const bad of [false, 1, "yes", null, {}]) expect(cfg(bad).kind).toBe("bad");
  });
});

describe("keepPlace(일터 아래에 아무것도 쓰지 않음)", () => {
  const cfg = (keepPlace: unknown) => sessionConfigOf(JSON.stringify({ projectId: "p1", keepPlace }));
  it("true만 받고, 다른 값은 bad다", () => {
    expect(cfg(true)).toEqual({ kind: "ok", config: { projectId: "p1", keepPlace: true } });
    for (const bad of [false, 1, "yes", null, {}]) expect(cfg(bad).kind).toBe("bad");
  });
});
