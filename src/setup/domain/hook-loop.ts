/**
 * 고른 훅을 돌리는 고리 하나(입구 스크립트 조각). 하네스 구현(domain/harness/<하네스>.ts)은 제 훅 표에서 무엇을 고르나와 그 결과를 어디에 쓰나만 정하고, 돌리기는 여기에 맡긴다.
 * 훅 한 때가 띄우는 프로세스 수의 상한이 여기서 정해진다: 이 자리 입구의 판정은 입구 프로세스 안에서 돌고(자식 0), 그 밖의 훅만 명령마다 자식 하나를 띄운다.
 * 2026-12-27까지 Claude 손만 이 고리를 갖고 있어, Codex 손은 도구 한 번에 디스패처(hook.mjs)와 판정마다 node를 하나씩 더 띄웠다
 * (맥 스튜디오 5분 표본의 짧은 node 613개 가운데 약 145개, 전화 대화 a3a0c84aca11be144256 차례 1). 상한은 agent.e2e.test.ts의 예산 시험이 지킨다
 * @intent principle:code.one-implementation@1 principle:meta.fix-at-source@1
 */
import { CALL_OBSERVATION_ALLOWANCE_ENV, CALL_OBSERVATION_CALLER_FUNCTIONS, CALL_OBSERVATION_CONTEXT_ENV } from "./call-observation-caller";

/**
 * 훅 명령이 이 자리 입구의 판정 하나를 부르는 꼴인가(순수): 세우기가 만든 꼴(예산 변수 하나 + 자리 루트/입구 + 판정 이름, hook-settings의 command)만 알아보고 { file, mode }를,
 * 다른 꼴(다른 변수가 붙음·셸 글·모르는 입구·모르는 판정)은 모두 null을 돌려준다. 루트는 "$CLAUDE_PROJECT_DIR"(dir로 푼다)나 홑따옴표 폴더(hookRoot)다.
 * 모르는 꼴을 짐작하지 않는다: null이면 부르는 쪽이 지금처럼 셸로 띄운다(principle:data.fail-loudly). 훅 스크립트에 실리므로 내장만 쓴다
 * @until 2027-03-31 옛 판이 세운 훅 표가 없으면 옛 이름 DNA_HOOK_BUDGET을 알아보는 것을 걷는다(contracts/env-names와 함께)
 * @intent principle:meta.fix-at-source@1
 */
export function inlineHookOf(command: string, dir: string, entries: readonly string[], modes: readonly string[]): { file: string; mode: string } | null {
  // 옛 판이 세운 훅 표의 옛 이름도 알아본다(hookWavesOf와 같은 까닭)
  const m = /^(?:NEURON|DNA)_HOOK_BUDGET=\d+ (?:"\$CLAUDE_PROJECT_DIR"|'([^']*)')\/(\S+) ([a-z]+)$/.exec(command.trim());
  if (!m) return null;
  const [, quoted, rel, mode] = m;
  if (!rel || !mode || !entries.includes(rel) || !modes.includes(mode)) return null;
  return { file: (quoted ?? dir).replace(/\/+$/, "") + "/" + rel, mode };
}

/** 고리가 쓰는 함수: 이 자리 판정 알아보기와 호출 관측의 호출자 쪽 */
export const HOOK_LOOP_FUNCTIONS = [inlineHookOf, ...CALL_OBSERVATION_CALLER_FUNCTIONS] as const;

/** 고리(입구의 공통 이름 spawn·later·env·input·hookRunOf·hookWavesOf·hookIdOf 등을 쓴다) */
export const HOOK_LOOP_RUNTIME = `
// 훅 하나를 띄워 끝을 기다린다(spawnSync와 같은 끝: status·stdout·stderr). 한도(ms)가 지나면 끊고 status는 null, late는 true다(spawnSync의 timeout과 같다. 부른 쪽이 시계로 다시 짐작하지 않는다: 벽시계는 뒤로 가기도 한다). 끊을 때 관도 닫는다: 셸만 끊기고 그 자식이 관을 쥐고 있으면 close가 오지 않아 한도를 넘겨 기다린다
function runHookProcess(bin, args, opts, stdin, ms) {
  return new Promise((done) => {
    let out = "", err = "", cut = false, ended = false;
    const end = (status, why) => { if (ended) return; ended = true; clearTimeout(timer); done({ status: cut ? null : status, late: cut, stdout: out, stderr: why ? (err ? err + "\\n" : "") + why : err }); };
    let p;
    try { p = spawn(bin, args, { ...opts, stdio: ["pipe", "pipe", "pipe"] }); } catch (e) { done({ status: null, stdout: "", stderr: String(e?.message ?? e) }); return; }
    const timer = later(() => { cut = true; try { p.kill("SIGTERM"); p.stdout.destroy(); p.stderr.destroy(); } catch {} }, ms);
    p.stdout.setEncoding("utf8").on("data", (x) => { if (out.length < (1 << 24)) out += x; });
    p.stderr.setEncoding("utf8").on("data", (x) => { if (err.length < (1 << 24)) err += x; });
    p.on("error", (e) => end(null, String(e?.message ?? e)));
    p.on("close", (code) => end(code));
    p.stdin.on("error", () => {});
    p.stdin.end(stdin);
  });
}
// 물려받은 관측 context·몫은 훅에 넘기지 않는다: 관측할 때만 자식마다 새로 준다(계약 2절)
function unobservedEnv(given) {
  const e = { ...given };
  for (const k of [${JSON.stringify(CALL_OBSERVATION_CONTEXT_ENV)}, ${JSON.stringify(CALL_OBSERVATION_ALLOWANCE_ENV)}]) delete e[k];
  return e;
}
// 고른 훅(picked: { command, timeout? })을 자리 dir에서 돌려 끝들을 받은 차례대로 돌려준다. 하네스처럼 한 때의 훅을 함께 돌리되, 자리 파일을 바꿀 수 있는 훅(hookWavesOf)이 먼저 혼자 끝난 뒤에 나머지를 함께 돌린다.
// - inline(선택): 부르는 입구가 이 프로세스에서 돌 수 있는 훅을 맡는 길(훅 명령, 자리 → (한도 ms) => 끝, 못 맡으면 null). 맡은 훅은 자식을 띄우지 않는다. 고리는 판정 이름을 모른다
// - via(선택): 훅을 거칠 문(훅 명령 → 띄울 글 목록, 거치지 않으면 null)
// - observe: 호출 관측(공통 호출 관측 계약 0841b84d 판6)을 켤 수 있는 때인가. 기다리는 훅(동기)만 켜고, 켤 수 있을 때만 관측자를 둔다(observationPlanOf)
async function runHooks({ event, picked, dir, base: given, observe, inline, via }) {
  const stdin = JSON.stringify(input), outer = hookOuterOf(env, globalThis['performance'].timeOrigin), ends = [];
  const base = unobservedEnv(given);
  let observer = null; // 관측의 실패는 훅 실행과 그 끝을 바꾸지 않는다
  if (observe) try {
    const plan = observationPlanOf(sessionConfigOf(env[C.sessionConfigEnv]), env, outer, Clock.now(), picked.map((h) => Number(h.timeout) || 60));
    if (plan.active) observer = callObserverOf(plan, { post: observationPostOf(plan, http), now: () => Clock.now(), iso: () => new Clock().toISOString(), uuid }, { event, session: sessionFingerprintOf(stdin, (b) => createHash("sha256").update(b).digest("hex")) });
  } catch {}
  for (const wave of hookWavesOf(picked.map((h) => h.command))) {
    await Promise.all(wave.map(async (i) => {
      const h = picked[i], hook = hookIdOf(h.command), door = via?.(h.command) ?? null, own = !door && inline ? inline(h.command, dir) : null;
      // 끊을 때를 훅에 알린다(hookRunOf): 제 한도와 이 때의 바깥 기한(디스패처가 준 것) 가운데 먼저 오는 것. 훅은 그 앞에 바깥 기다리기를 멈추고 가진 것으로 끝까지 돈다.
      // 바깥 기한이 다 됐으면 돌리지 않고 그렇다고 싣는다(돌려도 바깥이 끊어 끝 코드 없이 사라진다)
      const run = hookRunOf(Number(h.timeout) || 60, outer, Clock.now());
      if (!run) { ends[i] = { code: null, out: hookSkippedOutput(event, hook), err: "", hook }; if (observer) await observer.skipped(); return; }
      const now = () => hookRunOf(Number(h.timeout) || 60, outer, Clock.now()) ?? run;
      if (own) {
        // 이 프로세스에서 맡은 훅: 관측자가 있으면 자식 하나처럼 begin·end를 낸다(예약 줄은 없다)
        const r = observer ? await observer.run(hook, async () => { const e = await own(now().ms); return { status: e.code, signal: null, errorCode: null, stdout: e.out, stderr: e.err, frames: [] }; }).then((e) => ({ code: e.status, out: e.stdout, err: e.stderr })) : await own(run.ms);
        ends[i] = { code: r.code, out: String(r.out ?? ""), err: String(r.err ?? ""), hook };
        return;
      }
      if (observer) {
        // 관측하는 직접 자식은 문(owned)을 지나도 같은 자식이다: 문이 stderr·환경을 그대로 물려 예약 줄과 context가 닿는다.
        // begin을 낸 뒤 그때의 한도로 띄운다(관측 대기가 훅의 한도를 줄이지 않는다: 바깥 기한이 ΣH + W를 담는 것을 켤 때 봤다)
        const command = door ? door.map(shq).join(" ") : h.command;
        const r = await observer.run(hook, (extra, capture) => {
          const at = now();
          return observedSpawn({ spawn, after: (ms, f) => { const t = later(f, ms); return () => clearTimeout(t); } }, command, { cwd: dir, env: { ...base, ...at.env, ...extra }, input: stdin, ms: at.ms, maxBuffer: 1 << 24, capture });
        });
        ends[i] = { code: r.status, out: r.stdout, err: r.stderr, hook };
        return;
      }
      const [bin, ...args] = door ?? ["sh", "-c", h.command];
      const r = await runHookProcess(bin, args, { cwd: dir, env: { ...base, ...run.env } }, stdin, run.ms);
      ends[i] = { code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? ""), hook };
    }));
  }
  return ends.filter(Boolean);
}
// 기다리지 않는 훅을 떼어 띄운다. 입구는 곧 프로세스를 끝내므로(exit) 입력을 다 넘긴 것까지만 상한 안에서 기다린다: 파이프보다 큰 입력이 잘리지 않게
const LOOSE_STDIN_MS = 2000;
function runLoose(command, dir, given) {
  return new Promise((done) => {
    const timer = later(done, LOOSE_STDIN_MS), end = () => { clearTimeout(timer); done(); };
    try {
      const p = spawn(command, { shell: true, cwd: dir, env: unobservedEnv(given), detached: true, stdio: ["pipe", "ignore", "ignore"] });
      p.on("error", end);
      p.stdin.on("error", end);
      p.stdin.end(JSON.stringify(input), end);
      p.unref();
    } catch { end(); }
  });
}`;
