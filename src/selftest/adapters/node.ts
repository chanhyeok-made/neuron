/**
 * 이 기기에서 관찰을 모으는 자리 어댑터: 하네스 표(HarnessProbe)만 보고 하네스 이름을 모른다.
 * 띄우기는 자리 그대로(훅이 시험 대상이라 빈 자리로는 못 본다) 한 턴, 아무것도 고치지 말라는 글로. 새 세션의 작업 기록은 띄운 뒤에 처음 생긴 파일만 읽는다.
 * 훅은 하네스마다 시험 세션 하나(selftest-…)를 열어 모듈이 단 명령 그대로 하네스 모양 입력으로 차례로 부른다. 재기는 보내지 않는다(SELFTEST_ENV)
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { HARNESS_ENV } from "../../contracts/harness";
import { PLACE_ENTRIES, placeFileOf } from "../../contracts/place";
import { NEURON_CLI } from "../../contracts/cli-name";
import { MOMENTS } from "../../contracts/harness";
import { SELFTEST_ENV, harnessBinOf, requirementsSeen, type Carried, type HarnessProbe, type HookRun, type Observation } from "../../contracts/selftest";
import type { HookCall, SelftestPlace } from "../ports";
import { PRODUCT } from "../../contracts/neuron-package";

type Env = Readonly<Record<string, string | undefined>>;
const PROMPT = `${PRODUCT} 스스로 시험 세션이에요. 파일을 고치거나 명령을 돌리지 말고 '끝'이라고만 답해요.`;
const read = (p: string) => { try { return readFileSync(p, "utf8"); } catch { return null; } };
/** 요청 몸(JSON)의 글을 모두 펼친다: 모델마다 메시지 모양이 달라도 글은 문자열 칸에 있다 */
const textsOf = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(textsOf) : v && typeof v === "object" ? Object.values(v).flatMap(textsOf) : []);

/**
 * 모델 대신 이 기기의 받는 곳으로 한 턴 띄워, 모델에 보내려던 글을 모은다(로그인·토큰 없이). 받는 곳은 모든 요청에 400으로 답해 세션을 끝낸다.
 * 띄우기는 비동기로: 같은 프로세스의 받는 곳이 답해야 하네스가 끝난다
 */
async function standInAsked(bin: string, args: readonly string[], cwd: string, env: Env, standIn: (url: string) => Readonly<Record<string, string>>): Promise<string> {
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    let b = "";
    req.on("data", (c: Buffer) => (b += c.toString("utf8")));
    req.on("end", () => {
      if (req.method === "POST") bodies.push(b);
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: `${NEURON_CLI} selftest의 받는 곳이에요(모델이 아니에요)` } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await new Promise<void>((resolve) => {
      const c = spawn(bin, [...args], { cwd, env: { ...env, ...standIn(url), [SELFTEST_ENV]: "1" }, stdio: "ignore" });
      const t = setTimeout(() => c.kill(), 120_000);
      c.on("exit", () => { clearTimeout(t); resolve(); });
      c.on("error", () => { clearTimeout(t); resolve(); });
    });
  } finally {
    server.close();
  }
  return bodies.flatMap((b) => { try { return textsOf(JSON.parse(b)); } catch { return [b]; } }).join("\n");
}

export function nodeSelftestPlace(o: { root: string; version: string; workDir: string; probes: readonly HarnessProbe[]; env: Env; /** 사람이 명령에서 이름으로 고른 하네스(selftest <id>…): 깔리지 않았으면 안 봄이 아니라 빨강이다 */ asked?: readonly string[] }): SelftestPlace {
  const env = { ...o.env } as Record<string, string | undefined>;
  delete env.CLAUDECODE; // 세션 안에서 돌릴 때 하네스가 저를 감싼 세션으로 보지 않게
  const installed = (bin: string) => spawnSync("sh", ["-c", "command -v \"$1\"", "sh", bin], { stdio: "ignore" }).status === 0;
  const newLogs = (since: number) => {
    if (!existsSync(o.workDir)) return [];
    return readdirSync(o.workDir).filter((n) => n.endsWith(".jsonl")).map((n) => join(o.workDir, n)).filter((p) => statSync(p).mtimeMs >= since).flatMap((p) => {
      const lines = (read(p) ?? "").split("\n").filter(Boolean);
      const first = Date.parse((JSON.parse(lines[0] ?? "{}") as { at?: string }).at ?? "");
      return first >= since ? lines : [];
    });
  };
  const runHooks = (p: HarnessProbe, calls: readonly HookCall[]): Record<string, HookRun> => {
    const session = `selftest-${p.id}-${Date.now()}`;
    const log = join(o.workDir, `${session}.jsonl`);
    const lines = () => (read(log) ?? "").split("\n").filter(Boolean);
    const sorted = [...calls].sort((a, b) => MOMENTS.indexOf(a.moment) - MOMENTS.indexOf(b.moment));
    return Object.fromEntries(sorted.map((c) => {
      const before = lines().length;
      const input = p.hookInput({ ...c.facts, moment: c.moment, root: o.root, cwd: o.root, session });
      const r = spawnSync("sh", ["-c", c.run], { cwd: o.root, input, env: { ...env, CLAUDE_PROJECT_DIR: o.root, [HARNESS_ENV]: p.id, [SELFTEST_ENV]: "1" }, encoding: "utf8", timeout: 180_000 });
      const said = p.hookOutput(r.stdout ?? "");
      const tail = (r.stderr ?? "").trim().split("\n").slice(-2).join(" ");
      return [c.id, { code: r.status, ...said, lines: lines().slice(before), ...(r.error ? { error: r.error.message } : r.status !== 0 && tail ? { error: tail } : {}) }];
    }));
  };
  return {
    base: async (commands): Promise<Observation> => ({
      root: o.root,
      version: o.version,
      pin: process.env.NEURON_VERSION?.trim() || null,
      commands: Object.fromEntries(commands.map((c) => { const r = spawnSync("sh", ["-c", c.command], { cwd: o.root, env: { ...env, [SELFTEST_ENV]: "1" }, encoding: "utf8", timeout: 120_000 }); return [c.id, { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` }]; })),
    }),
    harnesses: () => o.probes.map((p) => p.id),
    observe: async (id, { launch, hooks, carry }) => {
      const p = o.probes.find((x) => x.id === id)!;
      const base = { id, instructionFiles: p.instructionFiles };
      const bin = harnessBinOf(p, env);
      // 이름을 대고 잰다고 했는데 실행 파일이 없으면 본 것이 없는 초록이 된다(조정 대화 6480ba3499862d705631 차례 25의 75): 정한 쪽(환경 변수·명령)을 이름으로 남겨 빨강으로 간다
      if (!installed(bin)) return { ...base, installed: false, ...(env[p.binEnv] ? { named: `${p.binEnv}=${bin}` } : o.asked?.includes(id) ? { named: `selftest ${id}` } : {}) };
      // boot는 저장소 위 폴더에서 부른다(위에서 연 세션의 길): 그 길만 하네스가 읽지 못한 지시 글(그 파일)을 싣는다. 저장소 안의 boot는 하네스가 이미 지시 글을 읽은 세션이라 그 줄을 내지 않는다
      // (0.400.0에서 boot가 저장소 안이면 그 줄을 내지 않게 되자 agent.instructions가 지시 글 없음으로 빨강이었다, 조정 대화 6480ba3499862d705631 차례 17의 56)
      const boot = spawnSync(process.execPath, [(placeFileOf(o.root, PLACE_ENTRIES, existsSync) ?? join(o.root, PLACE_ENTRIES[0]!)), "boot"], { cwd: dirname(o.root), env: { ...env, [HARNESS_ENV]: id }, encoding: "utf8" }).stdout;
      const userHooks = p.userHooks(env, homedir()).map(read).filter((t): t is string => t !== null);
      const requires = requirementsSeen(p.requires, (args) => { const r = spawnSync(bin, [...args], { cwd: o.root, env, encoding: "utf8", timeout: 60_000 }); return { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}`, ...(r.error ? { error: String((r.error as NodeJS.ErrnoException).code ?? r.error.message) } : {}) }; }, { name: bin, env: p.binEnv }, !!(p.sessionEnv && o.env[p.sessionEnv]));
      // 받는 곳으로 띄우기는 로그인이 없어도 된다(모델에 닿지 않는다): 필요한 것이 빨강이어도 띄워 지시 글이 실리는지는 본다
      const carried: Carried | undefined = !carry ? undefined : !p.standIn ? { skip: `${id}는 모델 대신 받는 곳으로 띄우는 길(standIn)을 밝히지 않았어요` } : {
        asked: await standInAsked(bin, p.launch(PROMPT), o.root, env, p.standIn),
        instructions: p.instructionFiles.map((f) => read(join(o.root, f)) ?? "").join("\n"),
        // 저장소 안의 boot: 세션 시작 훅이 싣는 글과 같은 길
        start: spawnSync(process.execPath, [(placeFileOf(o.root, PLACE_ENTRIES, existsSync) ?? join(o.root, PLACE_ENTRIES[0]!)), "boot"], { cwd: o.root, env: { ...env, [HARNESS_ENV]: id }, encoding: "utf8" }).stdout ?? "",
      };
      const seen = { ...base, installed: true, boot, userHooks: userHooks.length ? userHooks.join("\n") : null, ...(p.placeEnv && !env[p.placeEnv]?.trim() ? { unplaced: p.placeEnv } : {}), hooks: runHooks(p, hooks), requires, ...(carried ? { carried } : {}) };
      // 필요한 것(로그인 등)이 빨강이면 띄우지 않는다: 그 빨강 하나가 까닭이고, 띄워 봐야 같은 까닭으로 한 번 더 빨강이다(조정 대화 6480ba3499862d705631 차례 4의 31)
      if (!launch || requires.some((r) => !r.ok && !r.skip)) return seen;
      const since = Date.now();
      spawnSync(bin, p.launch(PROMPT), { cwd: o.root, env, stdio: "ignore", timeout: 300_000 });
      return { ...seen, workLog: newLogs(since) };
    },
  };
}
