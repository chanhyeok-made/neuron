/**
 * 판 겹침: 같은 판·낮은 판·태그가 있는 판은 합치기 전에 빨강이다
 * @intent principle:meta.check-over-memory@2 principle:code.same-check@1
 */
import { describe, expect, it } from "vitest";
import { clashStatus, compareVersions, parseVersion, provenByPull, releaseStep, versionClash } from "./versions";

describe("판 겹침", () => {
  it("판은 x.y.z만 읽는다", () => {
    expect(parseVersion("0.363.0")).toEqual([0, 363, 0]);
    expect(parseVersion(" 1.2.3\n")).toEqual([1, 2, 3]);
    expect(parseVersion("1.2")).toBeNull();
    expect(parseVersion("1.2.3-beta")).toBeNull();
  });

  it("자리마다 수로 견준다(글자 순서가 아니다)", () => {
    expect(compareVersions([0, 364, 0], [0, 99, 9])).toBeGreaterThan(0);
    expect(compareVersions([1, 0, 0], [0, 999, 0])).toBeGreaterThan(0);
    expect(compareVersions([0, 1, 10], [0, 1, 9])).toBeGreaterThan(0);
  });

  it("main 판보다 커야 합칠 수 있다", () => {
    expect(versionClash("0.364.0", "0.363.0")).toBeNull();
    expect(versionClash("0.363.1", "0.363.0", false)).toBeNull();
    expect(versionClash("0.363.0", "0.363.0")).toMatch(/main의 판과 같아요.*0\.364\.0/);
    expect(versionClash("0.362.0", "0.363.0")).toMatch(/낮아요/);
  });

  it("main보다 커도 그 태그가 이미 있으면 빨강이다", () => {
    expect(versionClash("0.364.0", "0.363.0", true)).toMatch(/v0\.364\.0 태그가 이미 있어요/);
  });

  it("읽지 못한 판은 통과시키지 않는다", () => {
    expect(versionClash("abc", "0.363.0")).toMatch(/읽지 못했어요/);
    expect(versionClash("0.364.0", "")).toMatch(/main의 판/);
  });

  it("두 PR이 같은 판으로 올렸고 하나가 먼저 합쳐지면, 남은 PR 머리는 빨강이 된다", () => {
    // 둘 다 0.363.0 → 0.364.0. 하나를 합친 뒤 main은 0.364.0
    expect(clashStatus("0.364.0", "0.364.0").state).toBe("failure");
    expect(clashStatus("0.365.0", "0.364.0")).toEqual({ state: "success", description: "판 0.365.0이 main의 판 0.364.0보다 커요" });
    expect(clashStatus(null, "0.364.0").state).toBe("failure");
    expect(clashStatus("0.364.0", "0.364.0").description.length).toBeLessThanOrEqual(140);
  });

  it("갈라진 뒤 main의 판이 바뀌었으면 머리의 판이 더 커도 빨강이다(판 줄 충돌). 갈라진 판이 main과 같거나 모르면 그대로다", () => {
    expect(clashStatus("0.366.0", "0.365.0", "0.364.0")).toEqual({ state: "failure", description: "main의 판이 0.364.0에서 0.365.0으로 바뀌어 판 줄이 충돌해요: main을 받고 다시 밀어요" });
    expect(clashStatus("0.366.0", "0.365.0", "0.365.0").state).toBe("success");
    expect(clashStatus("0.366.0", "0.365.0", null).state).toBe("success");
  });
});

describe("합친 PR에서 이미 시험한 트리인가(provenByPull)", () => {
  const ok = (name: string) => ({ name, conclusion: "success" });
  const names = ["check", "public"];
  it("트리가 같고 이름마다 모두 초록일 때만 참이다", () => {
    expect(provenByPull({ tree: "t", headTree: "t", names, checks: [ok("check"), ok("check"), ok("public")] })).toBe(true);
    expect(provenByPull({ tree: "t", headTree: "u", names, checks: [ok("check"), ok("public")] })).toBe(false);
    expect(provenByPull({ tree: "t", headTree: null, names, checks: [ok("check"), ok("public")] })).toBe(false);
  });
  it("검사가 없거나 하나라도 초록이 아니면(도는 중·건너뜀·빨강) 다시 돌린다", () => {
    expect(provenByPull({ tree: "t", headTree: "t", names, checks: [ok("check")] })).toBe(false);
    for (const conclusion of [null, "skipped", "failure"]) expect(provenByPull({ tree: "t", headTree: "t", names, checks: [ok("check"), { name: "check", conclusion }, ok("public")] })).toBe(false);
  });
});

describe("main에 들어온 커밋의 판 내기(releaseStep)", () => {
  const none = () => false;
  it("태그가 없으면 그 판으로, 이미 이 커밋에 있으면 그대로(다시 돌린 일)", () => {
    expect(releaseStep({ version: "0.367.0", tagAt: null, sha: "b", head: "b", taken: none })).toEqual({ kind: "tag", version: "0.367.0" });
    expect(releaseStep({ version: "0.367.0", tagAt: "b", sha: "b", head: "c", taken: none })).toEqual({ kind: "already", version: "0.367.0" });
  });

  it("몇 초 사이로 같은 판의 두 PR이 합쳐져 태그가 다른 커밋에 있고 이 커밋이 main 머리면, 다음 빈 판으로 스스로 올린다(#533·#534)", () => {
    expect(releaseStep({ version: "0.367.0", tagAt: "a", sha: "b", head: "b", taken: none })).toEqual({ kind: "bump", from: "0.367.0", version: "0.368.0" });
    // 다음 판의 태그도 이미 있으면 그다음
    const taken = (s: string) => s === "0.368.0";
    expect(releaseStep({ version: "0.367.0", tagAt: "a", sha: "b", head: "b", taken })).toEqual({ kind: "bump", from: "0.367.0", version: "0.369.0" });
  });

  it("겹쳤어도 뒤에 다른 커밋이 합쳐졌으면 따로 내지 않는다(그 뒤 커밋의 판에 이 내용이 실린다)", () => {
    expect(releaseStep({ version: "0.367.0", tagAt: "a", sha: "b", head: "c", taken: none })).toEqual({ kind: "carried", version: "0.367.0", head: "c" });
  });

  it("읽지 못한 판은 내지 않고 까닭을 준다", () => {
    expect(releaseStep({ version: "x", tagAt: null, sha: "b", head: "b", taken: none }).kind).toBe("bad");
  });
});
