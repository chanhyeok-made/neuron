/** App Store 도구: 제출 전 검사와 명령마다 되읽기를 메모리 포트로. 2026-10-31에 적어 둔 옛 빌드를 다시 낸 일이 다시 나지 않게 */
import { describe, expect, it } from "vitest";
import { submitProblems } from "./domain/check";
import type { AscSettings, Build, Snapshot } from "./domain/model";
import { ascRun, ascSpec } from "./index";
import type { AscPort } from "./ports";

const cfg: AscSettings = { app: "1", locales: ["ko", "en-US"], screenshots: { ios: ["APP_IPHONE_67"] }, appClip: true };
const shot = { file: "1.png", state: "COMPLETE", errors: [] };
const loc = (locale: string) => ({ locale, description: "설명", keywords: "달력", whatsNew: "고쳤어요", supportUrl: "https://x", sets: { APP_IPHONE_67: [shot] } });
const build = (number: string, state = "VALID"): Build => ({ id: `b${number}`, number, marketing: "1.1.1", state, expired: false });
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  app: { id: "1", primaryLocale: "ko" }, platform: "ios",
  version: { id: "v", string: "1.1.1", state: "PREPARE_FOR_SUBMISSION", releaseType: "MANUAL" },
  released: true, build: build("200"), locales: [loc("ko"), loc("en-US")],
  info: { locales: [{ locale: "ko", name: "shoebox" }, { locale: "en-US", name: "shoebox" }] },
  appClip: { locales: ["ko", "en-US"] }, submissions: [], ...over,
});

function memory(s: Snapshot, builds: Build[] = [build("200"), build("300")]) {
  const calls: string[] = [];
  const port: AscPort = {
    snapshot: async () => s,
    findBuild: async (_a, _p, n) => builds.find((b) => b.number === n) ?? null,
    attachBuild: async (_v, id) => { calls.push(`attach ${id}`); s = { ...s, build: builds.find((b) => b.id === id)! }; },
    submit: async () => { calls.push("submit"); s = { ...s, version: { ...s.version, state: "WAITING_FOR_REVIEW" }, submissions: [{ id: "s1", state: "WAITING_FOR_REVIEW", versionIds: ["v"] }] }; },
    cancelSubmission: async (id) => { calls.push(`cancel ${id}`); s = { ...s, submissions: s.submissions.map((x) => (x.id === id ? { ...x, state: "CANCELING" } : x)) }; },
    release: async () => { calls.push("release"); s = { ...s, version: { ...s.version, state: "READY_FOR_SALE" } }; },
  };
  return { port, calls, run: ascRun(port, cfg) };
}
const t = { platform: "ios", version: "1.1.1" };

describe("제출 전 검사", () => {
  it("다 맞으면 없다", () => expect(submitProblems(snap(), cfg, "200")).toEqual([]));
  it("붙은 빌드가 낼 빌드와 다르면 막는다", () => expect(submitProblems(snap(), cfg, "300").map((p) => p.code)).toEqual(["build.other"]));
  it("처리 중·판이 다른 빌드", () => expect(submitProblems(snap({ build: { ...build("200", "PROCESSING"), marketing: "1.1.0" } }), cfg, "200").map((p) => p.code)).toEqual(["build.processing", "build.marketing"]));
  it("언어마다 문구, 먼저 낸 판이 있으면 새 기능 글", () => {
    const ps = submitProblems(snap({ locales: [loc("ko"), { ...loc("en-US"), whatsNew: "", keywords: "" }] }), cfg, "200");
    expect(ps.map((p) => p.code)).toEqual(["locale.keywords", "locale.whatsNew"]);
    expect(submitProblems(snap({ released: false, locales: [loc("ko"), { ...loc("en-US"), whatsNew: "" }] }), cfg, "200")).toEqual([]);
  });
  it("기본 언어의 스크린샷 묶음과 올림 상태", () => {
    const ps = submitProblems(snap({ locales: [{ ...loc("ko"), sets: {} }, { ...loc("en-US"), sets: { APP_IPHONE_67: [{ file: "2.png", state: "FAILED", errors: ["크기"] }] } }] }), cfg, "200");
    expect(ps.map((p) => p.code)).toEqual(["shots.count", "shots.state"]);
  });
  it("App Clip 기본 경험과 그 언어", () => {
    expect(submitProblems(snap({ appClip: null }), cfg, "200").map((p) => p.code)).toEqual(["clip.none"]);
    expect(submitProblems(snap({ appClip: { locales: ["ko"] } }), cfg, "200").map((p) => p.say)).toEqual(["App Clip 기본 경험에 en-US 문구가 없어요"]);
  });
  it("이미 심사로 간 제출, 낼 수 없는 상태", () => {
    const ps = submitProblems(snap({ version: { ...snap().version, state: "WAITING_FOR_REVIEW" }, submissions: [{ id: "s0", state: "WAITING_FOR_REVIEW", versionIds: ["v"] }] }), cfg, "200");
    expect(ps.map((p) => p.code)).toEqual(["version.state", "submission.open"]);
  });
});

describe("명령", () => {
  it("submit: 붙은 빌드가 다르면 내지 않는다(쓰기 없음)", async () => {
    const m = memory(snap());
    const r = await m.run("submit", { ...t, build: "300" });
    expect(r.ok).toBe(false);
    expect(m.calls).toEqual([]);
  });
  it("attach → submit: 붙이고 되읽고, 낸 뒤 되읽어 심사로 간 것을 확인한다", async () => {
    const m = memory(snap());
    expect((await m.run("attach", { ...t, build: "300" })).ok).toBe(true);
    const r = await m.run("submit", { ...t, build: "300" });
    expect(r.ok).toBe(true);
    expect(m.calls).toEqual(["attach b300", "submit"]);
    expect(r.lines.join("\n")).toContain("빌드 300");
  });
  it("withdraw는 열린 제출만 거두고, release는 출시 대기일 때만", async () => {
    const m = memory(snap({ submissions: [{ id: "s0", state: "WAITING_FOR_REVIEW", versionIds: ["v"] }, { id: "old", state: "COMPLETE", versionIds: ["v"] }] }));
    expect((await m.run("withdraw", t)).ok).toBe(true);
    expect(m.calls).toEqual(["cancel s0"]);
    expect((await m.run("release", t)).ok).toBe(false);
    const p = memory(snap({ version: { ...snap().version, state: "PENDING_DEVELOPER_RELEASE" } }));
    expect((await p.run("release", { ...t, build: "999" })).ok).toBe(false);
    expect((await p.run("release", { ...t, build: "200" })).ok).toBe(true);
    expect(p.calls).toEqual(["release"]);
  });
  it("인자: 빠진 것·모르는 것", async () => {
    const m = memory(snap());
    expect((await m.run("submit", t)).lines[0]).toContain("--build");
    expect((await m.run("status", { ...t, nope: "1" })).lines).toEqual(["모르는 인자 --nope"]);
  });
  it("되돌리기 어려운 쓰기는 사람의 허락, 읽기만 묻지 않기", () => {
    expect(Object.fromEntries(ascSpec.commands.map((c) => [c.name, c.approval]))).toEqual({ status: "none", check: "none", attach: "human", submit: "human", withdraw: "human", release: "human" });
  });
});
