/**
 * AGENTS.md(에이전트들이 같이 읽는 지시 파일: Codex·Cursor·Copilot·Gemini CLI 등)와 Codex의 저장소 훅(.codex/hooks.json).
 * Codex는 저장소 층의 hooks.json을 읽고(믿기 허락한 저장소·훅만 돈다), 모양·입출력이 Claude 훅과 같아서 같은 모양 만들기(settingsHooks)에 Codex 몫(CODEX_HOOKS)을 넘겨
 * 공통 훅 목록에서 Codex가 이해하는 것(for에 codex)만 옮긴다.
 * 지시 글은 세울 때 원천에서 AGENTS.override.md로 만든다(커밋하지 않는다): Codex는 폴더마다 AGENTS.override.md가 있으면 AGENTS.md 대신 그것 하나를 읽어서,
 * 커밋한 AGENTS.md에 사람이 쓴 것을 앞에 두고 dna 구간을 붙인다. 커밋한 AGENTS.md는 사람이 쓴 것만 남긴다.
 * Codex엔 CLAUDE_PROJECT_DIR가 없어서 저장소 뿌리(git)로 들어가 그 변수를 두고 돈다. 다른 도구의 훅·권한은 사용자 설정이라 세우지 않는다
 */
import { CALL_OBSERVATION_ALLOWANCE_ENV, CALL_OBSERVATION_CALLER_FUNCTIONS, CALL_OBSERVATION_CONTEXT_ENV, hookRoot, type AgentAdapter, type AgentSetup, blockOf, DISPATCH_TIMEOUT, type DispatchTable, dropBlock, HOOK_ENDS_ENV, HOOK_ENDS_KEY, editJson, embedFunctions, HARNESS_ENV, HOOK_FILE, hookIdOf, HOOK_RUN_FUNCTIONS, type HookEntry, type HookShape, ignoreSessionFiles, INSTRUCTIONS_BLOCK, loadedFrom, mergeHookOutputs, pickHooks, renderSections, retireInstructions, setBlock, settingsHooks, skillPlacement, splitManaged } from "../../frame";
import { AGENTS_OVERRIDE, CODEX_HOOKS_FILE } from "../domain/harness/codex";

export { AGENTS_OVERRIDE } from "../domain/harness/codex";

/** AGENTS.md를 읽는 에이전트가 자르는 크기(바이트): Codex는 프로젝트 지시 글을 32KiB(project_doc_max_bytes)까지만 읽고 뒤는 조용히 버린다. 0.391.0에 틀 context에서 이 구현으로 옮김 */
export const AGENTS_MD_MAX_BYTES = 32 * 1024;
/** Codex가 저장소에서 읽는 스킬 폴더(learn.chatgpt.com/docs/build-skills: $REPO_ROOT/.agents/skills): 선반 스킬을 세울 때 여기 둔다 */
export const CODEX_SKILLS_DIR = ".agents/skills";
const skillsOf = (setup: AgentSetup, listed: Readonly<Record<string, readonly string[]>>) => skillPlacement("agents-md", CODEX_SKILLS_DIR, setup.skills ?? [], listed[CODEX_SKILLS_DIR] ?? []);

/** Codex가 훅 모양에 넘기는 것: 파일 고치기는 apply_patch(훅 입력의 tool_name은 늘 apply_patch, developers.openai.com/codex/hooks) */
export const CODEX_HOOKS: HookShape = { provides: ["edits", "shell", "prompt"], editTools: "apply_patch", shellTools: "Bash" };

/** Codex가 아는 훅 이름(openai/codex hooks): 모르는 것(InstructionsLoaded)은 옮기지 않는다 */
export const CODEX_EVENTS = new Set(["SessionStart", "SessionEnd", "PreToolUse", "PermissionRequest", "PostToolUse", "PreCompact", "PostCompact", "UserPromptSubmit", "SubagentStart", "SubagentStop", "Stop", "Interrupt"]);
export { inRepo } from "../domain/harness/codex";
import { inRepo } from "../domain/harness/codex";
const WRAPPED = /^r="\$\(git rev-parse --show-toplevel/;

type Entry = HookEntry;

export const agentsMd: AgentAdapter = {
  id: "agents-md",
  // pi도 AGENTS.override.md를 같은 규칙(폴더마다 처음 것 하나)으로 읽는다(pi 1.5.2 resource-loader)
  serves: ["codex", "pi"],
  permissions: false,
  hookShape: CODEX_HOOKS,
  wants: { files: ["AGENTS.md"], dirs: [CODEX_SKILLS_DIR] },
  needs: (setup, listed = {}) => skillsOf(setup, listed).needs,
  instructions: ["AGENTS.md", AGENTS_OVERRIDE],
  // Codex는 폴더에 AGENTS.override.md가 있으면 AGENTS.md 대신 그것 하나를 읽고, 그 너머를 자른다. 시작 훅 글은 받지 않는다
  maxBytes: AGENTS_MD_MAX_BYTES,
  channels: (read) => loadedFrom(read(AGENTS_OVERRIDE) !== null ? AGENTS_OVERRIDE : "AGENTS.md", read),
  edits: (setup, project, _others, listed = {}, files = {}) => {
    const skills = skillsOf(setup, listed);
    // dna 훅(Codex가 아는 때만)은 디스패처 표로, 사람이 단 훅은 그대로
    const codexSplit = (cur: Record<string, Entry[]>) => splitManaged(Object.fromEntries(Object.entries(settingsHooks(cur, setup.hooks, CODEX_HOOKS, setup.executionRoot)).filter(([event]) => CODEX_EVENTS.has(event))));
    return [
    // 지시 글: 세울 때 원천에서. 사람이 쓴 AGENTS.md(dna 구간을 뺀 것)를 앞에 두어 Codex가 둘 다 읽는다
    { path: AGENTS_OVERRIDE, by: "agents-md", what: "지시 글(세울 때 원천에서)", at: "session" as const, serves: "context" as const, next: () => setBlock(humanOf(files["AGENTS.md"]), INSTRUCTIONS_BLOCK, renderSections(setup.sections), `# ${project.name}`) },
    ...retireInstructions("AGENTS.md", "agents-md", files["AGENTS.md"], `# ${project.name}`),
    ...skills.edits,
    ignoreSessionFiles("agents-md", [AGENTS_OVERRIDE, CODEX_HOOKS_FILE, HOOK_FILE, ...skills.ignores]),
    ...(setup.hooks.length ? [{
      path: CODEX_HOOKS_FILE, by: "agents-md", what: "Codex 훅(이벤트마다 고정 명령 하나: 디스패처, 세울 때)", at: "session" as const, serves: "guard" as const,
      next: (cur: string | null) => editJson(cur, (j) => {
        // 지난번에 감싸 단 것은 감싼 모양으로 알아보고 지운다(사람이 단 훅은 그대로)
        const mine = Object.fromEntries(Object.entries((j.hooks ?? {}) as Record<string, Entry[]>).map(([ev, es]) => [ev, es.map((e) => ({ ...e, hooks: e.hooks.filter((h) => !WRAPPED.test(h.command)) })).filter((e) => e.hooks.length)]));
        const { table, rest } = codexSplit(mine);
        const hooks: Record<string, Entry[]> = {};
        for (const [event, entries] of Object.entries(rest)) hooks[event] = entries;
        for (const event of Object.keys(table)) (hooks[event] ??= []).push({ hooks: [{ type: "command", command: inRepo(`${hookRoot(setup.executionRoot)}/${HOOK_FILE} ${event}`), timeout: DISPATCH_TIMEOUT }] });
        return { ...j, hooks };
      }),
    }, {
      path: HOOK_FILE, by: "agents-md", what: "Codex 훅 디스패처(dna 훅 표, 세울 때)", executable: true, at: "session" as const, serves: "guard" as const,
      next: () => dispatcherScript(codexSplit({}).table),
    }] : []),
    ];
  },
};

/** 커밋한 AGENTS.md에서 사람이 쓴 것(dna 구간을 뺀 것). 없으면 null(제목부터 새로) */
const humanOf = (text: string | null | undefined): string | null => { const t = text ? dropBlock(text, INSTRUCTIONS_BLOCK) : ""; return t.trim() ? t : null; };

/**
 * 디스패처 스크립트: 표와 위 두 함수를 싣는다. 비동기 훅은 떼어 돌리고(기다리지 않는다), 나머지는 차례로 돌려 결과를 합친다.
 * 호출 관측(공통 호출 관측 계약 0841b84d 판6): 세션 설정의 hookObservation·bearer·들어온 context가 맞고 바깥 기한이 ΣH + W를 담을 때만 동기 훅마다 사실을 낸다(call-observation-caller).
 * 켜지 않으면 지금까지와 같은 spawnSync 길이고, 위에서 물려받은 context·몫은 자식에 넘기지 않는다
 */
export function dispatcherScript(table: DispatchTable): string {
  return `#!/usr/bin/env node
// dna가 만든 Codex 훅 디스패처(손으로 고치지 않아요): hooks.json의 고정 명령이 이것을 부르고, 이 안의 표가 판마다 바뀐다
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { argv, env, stdout } from 'node:process';

const Clock = globalThis['Date'];
const TABLE = ${JSON.stringify(table)};
// 이 훅을 부른 하네스를 dna에 밝힌다(하네스 계약). 끝들을 돌려 달라는 표시(자리 입구가 준다)는 안의 훅에 넘기지 않는다.
// 호출 관측 context·몫도 물려주지 않는다: 관측할 때만 자식마다 새로 준다(계약 2절)
const ends = env[${JSON.stringify(HOOK_ENDS_ENV)}] === "1";
const ENV = { ...env, ${JSON.stringify(HARNESS_ENV)}: "codex" };
for (const k of [${JSON.stringify(HOOK_ENDS_ENV)}, ${JSON.stringify(CALL_OBSERVATION_CONTEXT_ENV)}, ${JSON.stringify(CALL_OBSERVATION_ALLOWANCE_ENV)}]) delete ENV[k];
${embedFunctions([pickHooks, blockOf, mergeHookOutputs, hookIdOf, ...HOOK_RUN_FUNCTIONS, ...CALL_OBSERVATION_CALLER_FUNCTIONS])}
const event = argv[2] ?? "";
let raw = "";
try { raw = readFileSync(0, "utf8"); } catch {}
let input = {};
try { input = JSON.parse(raw); } catch {}
const outs = [];
// 이 줄의 기한: Codex가 이 디스패처를 DISPATCH_TIMEOUT초에 끊는다(받은 기한이 있으면 그것). 훅들을 차례로 돌리니 뒤 훅은 남은 때까지만 받는다
const outer = hookOuterOf(env, globalThis['performance'].timeOrigin, ${DISPATCH_TIMEOUT});
const picked = pickHooks(TABLE, event, input);
// 호출 관측: 켤 수 있을 때만 관측자를 둔다(observationPlanOf). 관측의 실패는 훅 실행을 바꾸지 않는다
let observer = null;
const after = (ms, f) => { const t = globalThis['setTimeout'](f, ms); return () => globalThis['clearTimeout'](t); };
try {
  const plan = observationPlanOf(sessionConfigOf(env.DNA_SESSION_CONFIG), env, outer, Clock.now(), picked.filter((h) => !h.async).map((h) => h.timeout ?? 60));
  if (plan.active) {
    const url = new URL("events", plan.endpoint.endsWith("/") ? plan.endpoint : plan.endpoint + "/").href; // 창구는 {endpoint}/events 하나(계약 5절)
    const post = async (body, ms) => {
      const r = await globalThis['fetch'](url, { method: "POST", headers: { authorization: "Bearer " + plan.token, "content-type": "application/json" }, body, signal: AbortSignal.timeout(ms) });
      try { await r.arrayBuffer(); } catch {}
      return r.status;
    };
    observer = callObserverOf(plan, { post, now: () => Clock.now(), iso: () => new Clock().toISOString(), uuid: () => randomUUID() }, { event, session: sessionFingerprintOf(raw, (b) => createHash("sha256").update(b).digest("hex")) });
  }
} catch {}
for (const h of picked) {
  if (h.async) {
    try { const p = spawn(h.command, { shell: true, env: ENV, detached: true, stdio: ["pipe", "ignore", "ignore"] }); p.stdin.on("error", () => {}); p.stdin.end(raw); p.unref(); } catch {}
    continue;
  }
  // 끊을 때를 훅에 알린다(hookRunOf): 제 한도와 이 줄의 기한 가운데 먼저 오는 것. 훅은 그 앞에 바깥 기다리기를 멈추고 가진 것으로 끝까지 돈다.
  // 줄의 기한이 다 됐으면 돌리지 않고 그렇다고 싣는다(돌려도 Codex가 디스패처째 끊어 앞 훅들의 결과까지 잃는다)
  const run = hookRunOf(h.timeout ?? 60, outer, Clock.now());
  if (!run) { outs.push({ code: null, out: hookSkippedOutput(event, hookIdOf(h.command)), err: "", hook: hookIdOf(h.command) }); if (observer) await observer.skipped(); continue; }
  if (observer) {
    // begin을 낸 뒤 그때의 한도로 띄운다(관측 대기가 훅의 한도를 줄이지 않는다: 바깥 기한이 ΣH + W를 담는 것을 켤 때 봤다)
    const r = await observer.run(hookIdOf(h.command), (extra, capture) => {
      const at = hookRunOf(h.timeout ?? 60, outer, Clock.now()) ?? run;
      return observedSpawn({ spawn, after }, h.command, { env: { ...ENV, ...at.env, ...extra }, input: raw, ms: at.ms, maxBuffer: 1 << 24, capture });
    });
    outs.push({ code: r.status, out: r.stdout, err: r.stderr, hook: hookIdOf(h.command) });
    continue;
  }
  const r = spawnSync(h.command, { shell: true, env: { ...ENV, ...run.env }, input: raw, encoding: "utf8", timeout: run.ms, maxBuffer: 1 << 24 });
  outs.push({ code: r.status, out: r.stdout ?? "", err: r.stderr ?? "", hook: hookIdOf(h.command) });
}
// 자리 입구가 부르면 안의 훅마다의 끝을 그대로 돌려준다(입구가 합치고 시작 훅 증거를 가른다, hook-dispatch HOOK_ENDS_ENV). Codex가 바로 부르면 합친 글
const o = ends ? JSON.stringify({ ${JSON.stringify(HOOK_ENDS_KEY)}: outs }) : mergeHookOutputs(event, outs);
if (o) stdout.write(o + "\\n");
`;
}
