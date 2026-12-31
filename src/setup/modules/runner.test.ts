/** Mac 자체 러너: 막을 잡을 고르고(순수), 만든 줄 서기(가짜 문에 잇는다)·캐시 스크립트가 실제로 돈다 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, mkdirSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { defineConfig } from "../../__fixtures__/example-assembly";
import { ORG } from "../../contracts/org";
import { CACHE_FILE, CLEAN_FILE, HOSTED_MAC_MARK, runnerFindings, runnerModule, SLOT_FILE } from "./runner";

const wf = (jobs: string) => `name: ci\non: pull_request\njobs:\n${jobs}`;

describe("러너 검사", () => {
  it("GitHub macOS 러너는 표시가 없으면 막고, 표시와 까닭이 있으면 둔다", () => {
    expect(runnerFindings("a.yml", wf("  ios:\n    runs-on: macos-26\n    steps: []\n"), "mac").map((f) => f.job)).toEqual(["ios"]);
    expect(runnerFindings("a.yml", wf(`  ios:\n    runs-on: macos-26 # ${HOSTED_MAC_MARK} 서명 키체인\n    steps: []\n`), "mac")).toEqual([]);
    expect(runnerFindings("a.yml", wf(`  ios:\n    # ${HOSTED_MAC_MARK} 서명 키체인\n    runs-on: macos-15\n`), "mac")).toEqual([]);
    expect(runnerFindings("a.yml", wf("  ios:\n    runs-on: macos-26 # dna: hosted-mac 이미 적힌 옛 표시\n"), "mac")).toEqual([]);
    expect(runnerFindings("a.yml", wf("  lint:\n    runs-on: ubuntu-latest\n"), "mac")).toEqual([]);
  });
  it("자체 러너 잡은 시간 한도가 있어야 한다", () => {
    expect(runnerFindings("a.yml", wf("  ios:\n    runs-on: [self-hosted, mac]\n    steps: []\n"), "mac")).toHaveLength(1);
    expect(runnerFindings("a.yml", wf("  ios:\n    runs-on: [self-hosted, mac]\n    timeout-minutes: 20\n"), "mac")).toEqual([]);
  });
  it("선언 모양을 본다", () => {
    expect(runnerModule.problems!(defineConfig({ project: { name: "p" }, runner: { mac: { label: "a b", cacheDays: 0 } } }), [])).toHaveLength(2);
  });
  it("남은 옛 slots 칸은 막지 않고 빼라고 알린다", () => {
    const c = defineConfig({ project: { name: "p" }, runner: { mac: { label: "mac", slots: 2 } } });
    expect(runnerModule.problems!(c, [])).toEqual([]);
    expect(runnerModule.contribute(c, {} as never).needs).toMatchObject([{ by: "runner", say: expect.stringContaining("runner.mac.slots") }]);
  });
});

describe("만든 스크립트", () => {
  const c = defineConfig({ project: { name: "demo" }, runner: { mac: { label: "mac", cacheDays: 3 } } });
  const dir = mkdtempSync(join(tmpdir(), "neuron-runner-"));
  const env = { ...process.env, NEURON_RUNNER_ROOT: join(dir, "root"), GITHUB_OUTPUT: join(dir, "out") };
  for (const e of runnerModule.contribute(c, {} as never).edits!) {
    const p = join(dir, e.path);
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, e.next(null));
    chmodSync(p, 0o755);
  }
  const sh = (file: string, ...args: string[]) => execFileSync(join(dir, file), args, { env, encoding: "utf8" });

  it("job-clean.sh는 러너를 거치지 않고 launchd에 닿는 고아 나무(xcodebuild와 그 위 셸)만 죽이고 늘 0으로 끝난다", () => {
    const spawn = () => execFileSync("sh", ["-c", "sleep 60 >/dev/null 2>&1 & echo $!"], { encoding: "utf8" }).trim();
    const [direct, shell, under, live, unseen] = [spawn(), spawn(), spawn(), spawn(), spawn()];
    const ps = join(dir, "ps");
    // 2026-12-07 iso-1: 취소 뒤 xcodebuild(under)를 띄운 셸(shell)이 함께 살아남아 xcodebuild의 부모가 pid 1이 아니었다
    const rows = [
      `${direct} 1 /Applications/Xcode 26.app/Contents/Developer/usr/bin/xcodebuild`,
      `${shell} 1 /bin/bash`,
      `${under} ${shell} /Applications/Xcode 26.app/Contents/Developer/usr/bin/xcodebuild`,
      `900 1 /Users/ghr/actions-runner/bin/Runner.Listener`,
      `901 900 /Users/ghr/actions-runner/bin/Runner.Worker`,
      `902 901 /bin/bash`,
      `${live} 902 xcodebuild`,
      `${unseen} 4242 xcodebuild`,
    ];
    writeFileSync(ps, `#!/bin/sh\ncat <<'X'\n${rows.join("\n")}\nX\n`);
    chmodSync(ps, 0o755);
    const alive = (pid: string) => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };
    const clean = (more: object) => execFileSync("bash", ["--noprofile", "--norc", "-e", "-o", "pipefail", join(dir, CLEAN_FILE)], { // 러너가 훅을 돌리는 꼴
      env: { ...env, NEURON_RUNNER_XCRUN: "true", ...more }, encoding: "utf8" });
    expect(clean({ NEURON_RUNNER_PS: "true" })).toBe(""); // 고아가 없으면 조용히 끝난다
    clean({ NEURON_RUNNER_PS: ps });
    expect([direct, shell, under].map(alive)).toEqual([false, false, false]);
    expect([live, unseen].map(alive)).toEqual([true, true]); // 러너 아래의 것, 부모를 못 본 것은 둔다
    process.kill(Number(live));
    process.kill(Number(unseen));
  }, 30_000);
  it("cache.sh는 넣고 꺼내고, 오래 쓰지 않은 것은 지운다", () => {
    const work = join(dir, "work");
    mkdirSync(work, { recursive: true });
    writeFileSync(join(work, "a.txt"), "캐시");
    expect(sh(CACHE_FILE, "restore", "k/1", join(dir, "got"))).toContain("hit=false");
    sh(CACHE_FILE, "save", "k/1", work);
    expect(sh(CACHE_FILE, "restore", "k/1", join(dir, "got"))).toContain("hit=true");
    expect(readFileSync(join(dir, "got", "a.txt"), "utf8")).toBe("캐시");
    expect(readFileSync(join(dir, "out"), "utf8")).toContain("hit=true");
    const stored = join(dir, "root", "cache", "demo", "k_1");
    const old = (Date.now() - 5 * 86400_000) / 1000;
    utimesSync(stored, old, old);
    sh(CACHE_FILE, "prune");
    expect(existsSync(stored)).toBe(false);
  });
  it("cache.sh의 폴더: 새 환경 변수, 옛 환경 변수, 있는 새 폴더, 있는 옛 폴더 차례이고 아무것도 없으면 새 폴더다", () => {
    const home = mkdtempSync(join(tmpdir(), "runner-home-"));
    const { NEURON_RUNNER_ROOT: _, ...bare } = env;
    const used = (more: object, where: string) => {
      execFileSync(join(dir, CACHE_FILE), ["prune"], { env: { ...bare, HOME: home, ...more } });
      const at = join(home, where);
      const made = existsSync(join(at, "cache", "demo"));
      rmSync(join(at, "cache"), { recursive: true, force: true });
      return made;
    };
    expect(used({}, ".cache/neuron-runner")).toBe(true);
    rmSync(join(home, ".cache"), { recursive: true });
    mkdirSync(join(home, ".cache/dna-runner"), { recursive: true });
    expect(used({}, ".cache/dna-runner")).toBe(true);
    mkdirSync(join(home, ".cache/neuron-runner"));
    expect(used({}, ".cache/neuron-runner")).toBe(true);
    expect(used({ DNA_RUNNER_ROOT: join(home, "old") }, "old")).toBe(true);
    expect(used({ DNA_RUNNER_ROOT: join(home, "old"), NEURON_RUNNER_ROOT: join(home, "new") }, "new")).toBe(true);
  });
});

describe("slot.sh: 무거운 일 문의 손님", () => {
  const HELD = ORG.macDesk!.held;
  const STEP = ORG.macDesk!.step!;
  const KEY = "ab".repeat(32);
  // 유닉스 소켓 길은 104자까지라 긴 시험 임시 폴더를 쓰지 못한다
  const dir = mkdtempSync("/tmp/slot-");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const slot = join(dir, "slot.sh");
  const c = defineConfig({ project: { name: "데모 demo" }, runner: { mac: { label: "mac" } } });
  writeFileSync(slot, runnerModule.contribute(c, {} as never).edits!.find((e) => e.path === SLOT_FILE)!.next(null));
  chmodSync(slot, 0o755);
  mkdirSync(join(dir, "run"));
  mkdirSync(join(dir, "keys"));
  writeFileSync(join(dir, "keys", `slot-${userInfo().username}`), `${KEY}\n`);
  const env: NodeJS.ProcessEnv = { ...process.env, NEURON_RUNNER_DESK: dir };
  delete env[HELD];
  delete env[STEP];

  type Ask = { kind: string; who: string; label: string; all?: boolean; run: { id: string; pid: number }; running?: boolean; forMs?: number };
  type Seen = { ask: Ask; auth: string | undefined; path: string | undefined; open: boolean; res: ServerResponse };
  let stop = () => {};
  const ran: ChildProcess[] = [];
  afterEach(() => { for (const p of ran.splice(0)) p.kill("SIGKILL"); stop(); }); // 실패한 시험의 명령이 남아 다음 시험의 문에 잇지 않게
  /** 가짜 문: 온 물음을 적고 답은 시험이 준다 */
  const desk = async (answer: (s: Seen, n: number) => void) => {
    const seen: Seen[] = [];
    const server = createServer((req: IncomingMessage, res) => {
      let body = "";
      req.on("data", (d) => { body += d; });
      req.on("end", () => {
        const s: Seen = { ask: JSON.parse(body), auth: req.headers.authorization, path: req.url, open: true, res };
        res.on("close", () => { s.open = false; });
        seen.push(s);
        answer(s, seen.length);
      });
    });
    await new Promise<void>((ok) => server.listen(join(dir, "run", "desk.sock"), ok));
    stop = () => { stop = () => {}; server.closeAllConnections(); server.close(); };
    return seen;
  };
  const line = (s: Seen, m: object) => s.res.write(`${JSON.stringify(m)}\n`);
  const run = (args: string[], more: NodeJS.ProcessEnv = {}) => {
    const p = spawn(slot, args, { env: { ...env, ...more } });
    ran.push(p);
    const got = { out: "", err: "" };
    p.stdout.on("data", (d) => { got.out += d; });
    p.stderr.on("data", (d) => { got.err += d; });
    const done = new Promise<{ code: number | null; signal: string | null; out: string; err: string }>((ok) => p.once("close", (code, signal) => ok({ code, signal, ...got })));
    return { p, got, done };
  };
  const until = async (ok: () => boolean) => { for (const end = Date.now() + 15_000; !ok(); ) { if (Date.now() > end) throw new Error("기다리던 일이 오지 않았어요"); await new Promise((r) => setTimeout(r, 20)); } };

  it("칸을 받아 받은 명령을 그 pid 그대로 낮은 우선순위로 돌리고, 끝나면 칸을 놓는다", async () => {
    const seen = await desk((s) => line(s, { go: "run", waitedMs: 0 }));
    const r = run(["one", "--", "perl", "-e", `$| = 1; print join " ", $$, getpriority(0, 0), $ENV{${HELD}}; <STDIN>; exit 7`]);
    await until(() => r.got.out !== "");
    expect(r.got.out).toBe(`${r.p.pid} 10 1`);
    expect(seen[0]).toMatchObject({ path: "/hold", auth: `Bearer ${KEY}`, open: true, ask: { kind: "slot", who: userInfo().username, run: { id: expect.stringMatching(/^[0-9a-f]{16}$/), pid: r.p.pid } } });
    expect(seen[0]!.ask.all).toBeUndefined();
    expect(seen[0]!.ask.label).toMatch(/^[-]+demo:perl$/);
    r.p.stdin.end();
    expect(await r.done).toMatchObject({ code: 7, err: "" });
    await until(() => !seen[0]!.open);
    expect(seen).toHaveLength(1);
  }, 20_000);
  it("명령이 신호로 죽어도 칸을 놓는다", async () => {
    const seen = await desk((s) => line(s, { go: "run" }));
    const r = run(["--", "sh", "-c", "echo 돎; exec sleep 60"]);
    await until(() => r.got.out !== "");
    r.p.kill("SIGKILL");
    expect((await r.done).signal).toBe("SIGKILL");
    await until(() => !seen[0]!.open);
  }, 20_000);
  it("받은 명령은 칸을 쥔 지키미를 제 자식으로 보지 않는다(모든 자식을 기다리는 명령이 막히지 않는다)", async () => {
    await desk((s) => line(s, { go: "run" }));
    expect(await run(["--", "perl", "-e", "print wait()"]).done).toMatchObject({ code: 0, out: "-1" });
  }, 20_000);
  it("차례가 올 때까지 시작하지 않고, 기다린다고 한 번 말한다", async () => {
    const seen = await desk((s) => { line(s, { wait: { ahead: 3, running: [] } }); line(s, { wait: { ahead: 2, running: [] } }); });
    const r = run(["all", "--", "echo", "돌았어요"]);
    await until(() => r.got.err.includes("앞에 3개"));
    expect(r.got.out).toBe("");
    expect(seen[0]!.ask.all).toBe(true);
    line(seen[0]!, { go: "run", waitedMs: 2000 });
    const end = await r.done;
    expect(end).toMatchObject({ code: 0, out: "돌았어요\n" });
    expect(end.err.match(/기다려요/g)).toHaveLength(1);
  }, 20_000);
  it("줄 서다 끊기면 같은 id로 기다린 길이를 실어 다시 잇는다", async () => {
    const seen = await desk((s, n) => { if (n === 1) { line(s, { wait: { ahead: 1 } }); setTimeout(() => s.res.destroy(), 100); } else line(s, { go: "run" }); });
    // 벽시계가 부를 때마다 1초씩 뒤로 가도 길이는 맞는다(맥 VM 러너)
    writeFileSync(join(dir, "BackClock.pm"), "package BackClock; use Time::HiRes (); no warnings; my $n = 2e9; *Time::HiRes::time = sub { $n -= 1 }; 1;\n");
    expect((await run(["--", "true"], { PERL5OPT: `-I${dir} -MBackClock` }).done).code).toBe(0);
    expect(seen[1]!.ask.run).toEqual(seen[0]!.ask.run);
    expect(seen[1]!.ask.forMs).toBeGreaterThan(50);
    expect(seen[1]!.ask.running).toBeUndefined();
  }, 20_000);
  it("도는 중에 끊기면 명령은 그대로 돌고, 이미 돈다고 다시 알린다", async () => {
    const seen = await desk((s) => line(s, { go: "run" }));
    const r = run(["--", "sh", "-c", "echo 돎; read x; echo 끝"]);
    await until(() => r.got.out !== "");
    seen[0]!.res.destroy();
    await until(() => seen.length === 2);
    expect(seen[1]!.ask).toMatchObject({ running: true, run: seen[0]!.ask.run, forMs: expect.any(Number) });
    r.p.stdin.end("\n");
    expect(await r.done).toMatchObject({ code: 0, out: "돎\n끝\n" });
    await until(() => !seen[1]!.open);
  }, 20_000);
  it("이미 칸을 쥔 일 안이면 문에 묻지 않고 바로 돈다", async () => {
    const seen = await desk((s) => line(s, { stop: "물으면 안 돼요" }));
    expect(await run(["--", "perl", "-e", "print getpriority(0, 0)"], { [HELD]: "1", NEURON_RUNNER_NICE: "19" }).done).toMatchObject({ code: 0, out: "19", err: "" }); // 19(Linux의 끝값): 시험이 이미 낮은 우선순위로 돌아도 같다
    expect(seen).toEqual([]);
  }, 20_000);
  it("러너가 감싸개를 주면 문에 직접 묻지 않고 받은 명령을 그 감싸개로 넘기고, 칸을 쥔 안에서는 다시 넘기지 않는다", async () => {
    const seen = await desk((s) => line(s, { stop: "물으면 안 돼요" }));
    const step = join(dir, "a step.sh"); // 진짜 감싸개의 길에도 빈칸이 있다
    writeFileSync(step, `#!/bin/sh\necho "감싸개 $# $1 $2"\nshift\nexport ${HELD}=1\nexec "$@"\n`);
    chmodSync(step, 0o755);
    const r = run(["all", "--", slot, "--", "perl", "-e", "print join q( ), $$, getpriority(0, 0), @ARGV; exit 7", "가 나"], { [STEP]: step, NEURON_RUNNER_NICE: "19" });
    expect(await r.done).toMatchObject({ code: 7, out: `감싸개 7 -- ${slot}\n${r.p.pid} 19 가 나`, err: "" });
    const none = await run(["--", "echo", "돌면 안 돼요"], { [STEP]: join(dir, "없음") }).done;
    expect(none).toMatchObject({ code: 75, out: "" });
    expect(none.err).toContain("감싸개를 못 불렀어요");
    expect(seen).toEqual([]);
  }, 20_000);
  it("옛 이름의 환경 변수도 읽고, 둘 다 있으면 새 이름이 이긴다", async () => {
    const nice = (more: NodeJS.ProcessEnv) => run(["--", "perl", "-e", "print getpriority(0, 0)"], { [HELD]: "1", ...more }).done;
    expect(await nice({ DNA_RUNNER_NICE: "19" })).toMatchObject({ code: 0, out: "19" });
    expect(await nice({ DNA_RUNNER_NICE: "틀림", NEURON_RUNNER_NICE: "19" })).toMatchObject({ code: 0, out: "19" });
  }, 20_000);
  it("문에 못 닿으면 한도까지 다시 잇고, 그래도 안 되면 까닭을 남기고 시작하지 않는다", async () => {
    const t = Date.now();
    const end = await run(["--", "echo", "돌면 안 돼요"], { NEURON_RUNNER_DESK_LOST: "2" }).done;
    expect(end).toMatchObject({ code: 75, out: "" });
    expect(end.err).toContain("못 닿았어요");
    expect(Date.now() - t).toBeGreaterThan(2000);
    expect(readFileSync(slot, "utf8")).toContain("DNA_RUNNER_DESK_LOST} // 300;"); // 줄이지 않으면 5분
  }, 20_000);
  it("다시 물어도 같은 답(멈춤·거절)이면 바로 까닭을 남기고 시작하지 않는다", async () => {
    let status = 200;
    const seen = await desk((s) => { s.res.statusCode = status; s.res.end(JSON.stringify(status === 200 ? { stop: "장부를 못 적음" } : { error: "bad who" })); });
    for (const [code, say] of [[200, "장부를 못 적음"], [400, "bad who (HTTP 400)"], [401, "열쇠가 틀려요"], [409, "HTTP 409"]] as const) {
      status = code;
      const end = await run(["--", "echo", "돌면 안 돼요"]).done;
      expect(end).toMatchObject({ code: 75, out: "" });
      expect(end.err).toContain(say);
      expect(end.err).not.toContain(KEY);
    }
    expect(seen).toHaveLength(4);
  }, 20_000);
  it("계정 상한(429)이면 잠시 뒤 다시 묻는다", async () => {
    const seen = await desk((s, n) => { if (n === 1) { s.res.statusCode = 429; s.res.end('{"error":"많아요"}\n'); } else line(s, { go: "run" }); });
    expect(await run(["--", "echo", "돌았어요"], { NEURON_RUNNER_DESK_LOST: "1" }).done).toMatchObject({ code: 0, out: "돌았어요\n" });
    expect(seen).toHaveLength(2);
  }, 20_000);
  it("문이 이 pid를 아직 못 봤다고 하면(again) 같은 id로 다시 묻고, 한도까지 그러면 그 까닭을 남긴다", async () => {
    let times = 1;
    const seen = await desk((s, n) => { if (n <= times) s.res.end('{"again":"pid"}\n'); else line(s, { go: "run" }); });
    expect(await run(["--", "echo", "돌았어요"]).done).toMatchObject({ code: 0, out: "돌았어요\n" });
    expect(seen).toHaveLength(2);
    expect(seen[1]!.ask.run).toEqual(seen[0]!.ask.run);
    times = Infinity;
    const end = await run(["--", "echo", "돌면 안 돼요"], { NEURON_RUNNER_DESK_LOST: "1" }).done;
    expect(end).toMatchObject({ code: 75, out: "" });
    expect(end.err).toContain("보지 못했어요");
  }, 20_000);
  it("이 계정의 열쇠가 없으면 바로 말하고 시작하지 않는다", async () => {
    const empty = mkdtempSync(join(tmpdir(), "slot-none-"));
    const end = await run(["--", "true"], { NEURON_RUNNER_DESK: empty }).done;
    expect(end.code).toBe(75);
    expect(end.err).toContain(`keys/slot-${userInfo().username}`);
  }, 20_000);
});
