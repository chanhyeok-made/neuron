/**
 * release 일의 판 내기를 실제 git(맨 저장소 origin)과 가짜 GitHub API로 돌린다: 같은 판의 두 PR이 몇 초 사이로 합쳐진 꼴(2026-11-18 #533·#534)
 * @intent principle:meta.check-over-memory@2 principle:data.fail-loudly@1
 */
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BUMP_BRANCH } from "./versions";

const GATE = resolve(__dirname, "version-gate.ts");
const TSX = resolve(__dirname, "..", "node_modules", ".bin", "tsx");

function world() {
  const root = mkdtempSync(join(tmpdir(), "dna-release-"));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(root, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1" };
  writeFileSync(env.GIT_CONFIG_GLOBAL, "[user]\n\tname = t\n\temail = t@example.invalid\n[init]\n\tdefaultBranch = main\n");
  const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env, encoding: "utf8" }).trim();
  const origin = join(root, "origin.git");
  const work = join(root, "work");
  git(root, "init", "-q", "--bare", origin);
  git(root, "clone", "-q", origin, work);
  const pkg = (v: string) => { writeFileSync(join(work, "package.json"), JSON.stringify({ name: "x", version: v, private: true }, null, 2) + "\n"); };
  const commit = (msg: string) => { writeFileSync(join(work, msg), msg); git(work, "add", "-A"); git(work, "commit", "-qm", msg); return git(work, "rev-parse", "HEAD"); };
  const run = async (sha: string, extra: Record<string, string> = {}) => {
    const out = join(root, `out-${sha.slice(0, 7)}`);
    writeFileSync(out, "");
    git(work, "checkout", "-q", "--detach", sha);
    const { stdout: log } = await promisify(execFile)(TSX, [GATE, "release"], { cwd: work, env: { ...env, GITHUB_SHA: sha, GITHUB_OUTPUT: out, ...extra }, encoding: "utf8" });
    return { log, output: readFileSync(out, "utf8").trim() };
  };
  return { git, origin, work, pkg, commit, run };
}

describe("release 일의 판 내기(version-gate release)", () => {
  it("같은 판이 다른 커밋에 이미 태그돼 있고 이 커밋이 main 머리면, 다음 빈 판으로 올린 커밋을 판 올림 가지에 밀고 PR을 연다(main에는 밀지 않고 이번에는 내지 않는다)", async () => {
    const w = world();
    w.pkg("0.367.0");
    const a = w.commit("a");
    w.git(w.work, "push", "-q", "origin", "HEAD:main");
    expect((await w.run(a)).output).toBe("release=true");
    expect(w.git(w.origin, "rev-parse", "v0.367.0")).toBe(a);
    // 같은 0.367.0으로 합쳐진 뒤 PR
    w.git(w.work, "checkout", "-q", "main"); w.git(w.work, "reset", "-q", "--hard", a);
    const b = w.commit("b");
    w.git(w.work, "push", "-q", "origin", "HEAD:main");
    const asked: { method?: string; url?: string; auth?: string; body: string }[] = [];
    const api = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => { body += c; });
      req.on("end", () => {
        asked.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
        res.setHeader("content-type", "application/json");
        res.end(req.method === "GET" ? "[]" : JSON.stringify({ number: 7 }));
      });
    });
    await new Promise<void>((ok) => api.listen(0, "127.0.0.1", ok));
    try {
      const r = await w.run(b, { NEURON_APP_TOKEN: "app-token", GITHUB_REPOSITORY: "o/r", GITHUB_API_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}` });
      expect(r.output).toBe("release=false");
    } finally { api.close(); }
    expect(w.git(w.origin, "rev-parse", "main")).toBe(b);
    expect(w.git(w.origin, "tag", "--list")).toBe("v0.367.0");
    const bump = w.git(w.origin, "rev-parse", BUMP_BRANCH);
    expect(w.git(w.origin, "rev-parse", `${bump}^`)).toBe(b);
    expect(JSON.parse(w.git(w.origin, "show", `${bump}:package.json`)).version).toBe("0.368.0");
    // 판 파일만 바뀐다
    expect(w.git(w.origin, "diff", "--name-only", b, bump)).toBe("package.json");
    expect(asked.map((x) => `${x.method} ${x.url}`)).toEqual([`GET /repos/o/r/pulls?state=open&base=main&head=o%3A${encodeURIComponent(BUMP_BRANCH)}`, "POST /repos/o/r/pulls"]);
    expect(asked.every((x) => x.auth === "Bearer app-token")).toBe(true);
    expect(JSON.parse(asked[1]!.body)).toMatchObject({ base: "main", head: BUMP_BRANCH });
  }, 60_000);

  it("손으로 단 주석 태그(-a)가 이 커밋에 있으면 같은 커밋으로 보고 내기만 한다(판을 올리지 않는다, 2026-11-22 #593)", async () => {
    const w = world();
    w.pkg("0.367.0");
    const a = w.commit("a");
    w.git(w.work, "push", "-q", "origin", "HEAD:main");
    w.git(w.origin, "tag", "-a", "v0.367.0", "-m", "v0.367.0", a);
    const r = await w.run(a);
    expect(r.output).toBe("release=true");
    expect(r.log).toContain("이미 이 커밋에 있어요");
    expect(w.git(w.origin, "branch", "--list", BUMP_BRANCH)).toBe("");
  }, 60_000);

  it("겹쳤어도 main이 앞서 있으면 내지 않는다(release=false, 태그·커밋을 더하지 않는다)", async () => {
    const w = world();
    w.pkg("0.367.0");
    const a = w.commit("a");
    w.git(w.work, "push", "-q", "origin", "HEAD:main");
    w.git(w.origin, "tag", "v0.367.0", a);
    const b = w.commit("b");
    w.pkg("0.368.0");
    const c = w.commit("c");
    w.git(w.work, "push", "-q", "origin", "HEAD:main");
    expect((await w.run(b)).output).toBe("release=false");
    expect(w.git(w.origin, "rev-parse", "main")).toBe(c);
    expect(w.git(w.origin, "tag", "--list")).toBe("v0.367.0");
  }, 60_000);

  it("태그를 읽은 뒤 미는 사이에 뒤 커밋의 release 일이 같은 판 태그를 먼저 달면, 다시 판정해 내지 않는다(실패하지 않는다, 2026-12-13 #780·#781)", async () => {
    const w = world();
    w.pkg("0.367.0");
    const a = w.commit("a");
    const b = w.commit("b");
    w.git(w.work, "push", "-q", "origin", "HEAD:main");
    // 첫 태그 밀기를 받을 때 b의 release 일이 먼저 단 것처럼 태그를 b에 달고 이 밀기를 거절한다
    writeFileSync(join(w.origin, "hooks", "pre-receive"), `#!/bin/sh\nunset GIT_QUARANTINE_PATH\ngit update-ref refs/tags/v0.367.0 ${b}\nexit 1\n`, { mode: 0o755 });
    const r = await w.run(a);
    expect(r.output).toBe("release=false");
    expect(w.git(w.origin, "rev-parse", "v0.367.0")).toBe(b);
    expect(w.git(w.origin, "branch", "--list", BUMP_BRANCH)).toBe("");
  }, 60_000);
});

/** 가짜 GitHub API로 모드 하나를 돌린다: routes는 "METHOD 경로(물음 앞)" → 답(없으면 404). 검사 이름·커밋(ref)마다 답이 다르면 뒤에 빈칸과 그 값을 붙인다 */
async function gate(args: string[], routes: Record<string, unknown>, env: Record<string, string> = {}) {
  const asked: string[] = [];
  const api = createServer((req, res) => {
    const key = `${req.method} ${req.url!.split("?")[0]!.replace("/repos/o/r", "")}`;
    const q = new URL(req.url!, "http://x").searchParams;
    const name = q.get("check_name") ?? q.get("ref");
    asked.push(key);
    const hit = routes[`${key} ${name}`] ?? (q.has("check_name") ? undefined : routes[key]);
    res.statusCode = hit === undefined ? 404 : 200;
    res.end(JSON.stringify(hit ?? {}));
  });
  await new Promise<void>((ok) => api.listen(0, "127.0.0.1", ok));
  const dir = mkdtempSync(join(tmpdir(), "dna-gate-"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ version: "0.2.0" }));
  writeFileSync(join(dir, "out"), "");
  try {
    await promisify(execFile)(TSX, [GATE, ...args], { cwd: dir, env: { ...process.env, GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", GITHUB_SHA: "m1", GITHUB_OUTPUT: join(dir, "out"), GITHUB_API_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`, ...env }, encoding: "utf8" });
  } finally { api.close(); }
  return { asked, output: readFileSync(join(dir, "out"), "utf8").trim() };
}

describe("main push에서 다시 돌릴까(version-gate proven)", () => {
  const green = { check_runs: [{ name: "check", conclusion: "success" }] };
  const routes = {
    "GET /commits/m1/pulls": [{ merged_at: "2026-12-26T00:00:00Z", merge_commit_sha: "m1", head: { sha: "h1" } }],
    "GET /commits/m1": { commit: { tree: { sha: "t" } } },
    "GET /commits/h1": { commit: { tree: { sha: "t" } } },
    "GET /commits/h1/check-runs check": green,
    "GET /commits/h1/check-runs public": { check_runs: [{ name: "public", conclusion: "success" }] },
  };
  it("합친 PR의 머리가 같은 트리로 초록이면 true, 바로 민 커밋이거나 읽지 못하면 실패하지 않고 false다", async () => {
    expect((await gate(["proven", "check", "public"], routes)).output).toBe("proven=true");
    expect((await gate(["proven", "check", "public"], { ...routes, "GET /commits/m1/pulls": [] })).output).toBe("proven=false");
    expect((await gate(["proven", "check", "public"], { ...routes, "GET /commits/h1/check-runs public": undefined })).output).toBe("proven=false");
  }, 60_000);
});

describe("main이 움직이면 열린 PR의 워크플로를 깨운다(version-gate open-pulls)", () => {
  const pulls = (ref: string) => ({ "GET /pulls": [{ number: 1, head: { sha: "h1", ref, repo: { full_name: "o/r" } } }], "GET /contents/package.json": { version: "0.3.0" }, "POST /statuses/h1": {}, "POST /actions/workflows/copy.yml/dispatches": {} });
  it("그 가지의 PR이 열려 있을 때만 깨운다", async () => {
    const wake = "POST /actions/workflows/copy.yml/dispatches";
    expect((await gate(["open-pulls"], pulls("x/copy"), { WAKE_ON_MAIN: "x/copy=copy.yml" })).asked).toContain(wake);
    expect((await gate(["open-pulls"], pulls("other"), { WAKE_ON_MAIN: "x/copy=copy.yml" })).asked).not.toContain(wake);
  }, 60_000);
  it("WAKE_HELD_BY의 상태가 기다림이면 깨우지 않고, 초록이거나 못 읽으면 깨운다(2026-12-28 하루 19번 헛돎)", async () => {
    const wakes = async (state: string | null) => (await gate(["open-pulls"], { ...pulls("x/copy"), ...(state ? { "GET /commits/h1/status": { statuses: [{ context: "other", state: "pending" }, { context: "contract", state }] } } : {}) }, { WAKE_ON_MAIN: "x/copy=copy.yml", WAKE_HELD_BY: "contract" })).asked.filter((a) => a.endsWith("/dispatches")).length;
    expect(await Promise.all([wakes("pending"), wakes("success"), wakes(null)])).toEqual([0, 1, 1]);
  }, 60_000);
  it("반드시 다시 밀 PR의 도는 실행만 멈춘다: 갈라진 판이 main과 같으면 두고, 끝난 실행도 두고, 못 멈춰도 실패하지 않는다", async () => {
    const at = (fork: string) => ({
      ...pulls("x"),
      "GET /compare/main...h1": { merge_base_commit: { sha: "b1" } },
      "GET /contents/package.json b1": { version: fork },
      "GET /actions/workflows/ci.yml/runs": { workflow_runs: [{ id: 7, status: "in_progress" }, { id: 8, status: "completed" }, { id: 9, status: "queued" }] },
      "POST /actions/runs/7/cancel": {},
    });
    const stops = async (fork: string) => (await gate(["open-pulls"], at(fork), { STOP_ON_CLASH: "ci.yml" })).asked.filter((a) => a.endsWith("/cancel"));
    expect(await stops("0.1.0")).toEqual(["POST /actions/runs/7/cancel", "POST /actions/runs/9/cancel"]);
    expect(await stops("0.2.0")).toEqual([]);
  }, 60_000);
});
