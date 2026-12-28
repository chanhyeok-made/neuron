// 바깥 하네스 모듈의 예(계약 판 1, docs/harness-adapter.md "바깥 하네스 모듈"): 꾸러미를 다시 굽지 않고 조직 값 harnesses로 끼우는 시험용 하네스 "toy".
// toy는 지시 글 TOY.md를 읽고, 사용자 훅 자리(TOY_DIR/hooks)에 적힌 명령을 때마다 Claude 모양 입력으로 부르는 하네스라고 친다.
// 꾸러미 이름을 가져오지 않는다: 틀의 이름은 모두 of(door)가 받은 door에서 꺼낸다. 다른 조직 세우기 시험(이 저장소의 우리 층 new-org.e2e)이 이 파일을 그대로 끼운다.

/** 입구 스크립트(.neuron/agent.mjs)에 글로 실리는 조각: 쓸 수 있는 이름은 입구의 것(HARNESS_HOOKS·C·env·input·root·read·at·join·say·spawnSync·pickHooks·hookIdOf·hoistFree, node:fs의 mkdirSync·writeFileSync 등)과 C.toy뿐이다 */
const RUNTIME = `
// toy: 사용자 훅 자리(TOY_DIR/hooks)에 기기 디스패처를 부르는 줄을 둔다. 자리를 받지 못했으면 짐작하지 않고 까닭을 돌려준다
async function hoistToy(dispatcher) {
  const dir = env[C.toy.dirEnv];
  if (!dir) return { ok: false, why: "toy 설정 폴더(" + C.toy.dirEnv + ")를 받지 못했어요" };
  const file = join(dir, "hooks");
  try { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(dispatcher) + " # dna-hoist-dispatch\\n"); }
  catch (e) { return { ok: false, why: "toy 훅 자리에 쓰지 못했어요(" + (e?.code ?? e) + "): " + file }; }
  say("toy 훅 자리에 디스패처를 뒀어요: " + file);
  return { ok: true, sealed: [{ path: file, what: "toy 훅 자리" }] };
}
// 이 자리 훅 돌리기: 이 자리 toy 훅 표(C.toy.hooksFile, toy 어댑터가 세운다)에서 이 때·도구에 맞는 것을 이 자리에서 돌린다
function runToy(event, bg) {
  const outs = [], table = {};
  let repo = {};
  try { repo = JSON.parse(read(at(C.toy.hooksFile)) ?? ""); } catch { outs.push({ code: 1, out: "", err: "", hook: "settings" }); }
  for (const [e, groups] of Object.entries(repo.hooks ?? {})) table[e] = (Array.isArray(groups) ? groups : []).flatMap((g) => (g.hooks ?? []).filter((h) => h.type === "command" && typeof h.command === "string").map((h) => ({ ...(g.matcher ? { matcher: g.matcher } : {}), ...h })));
  for (const h of pickHooks(table, event, input)) {
    if (!!h.async !== bg) continue;
    const r = spawnSync("sh", ["-c", h.command], { cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root, [C.harnessEnv]: "toy" }, input: JSON.stringify(input), encoding: "utf8", timeout: (Number(h.timeout) || 60) * 1000 });
    outs.push({ code: r.status, out: String(r.stdout ?? ""), err: String(r.stderr ?? ""), hook: hookIdOf(h.command) });
  }
  return outs;
}
HARNESS_HOOKS["toy"] = { repoHooks: C.toy.hooksFile, bare: hoistFree, found: () => !!env[C.toy.dirEnv], hoist: hoistToy, startEvent: "SessionStart", stopEvent: "Stop", run: runToy, turnLog: () => null };
`;

const HOOKS_FILE = ".neuron/toy-hooks.json";
const DIR_ENV = "TOY_DIR";

/** @type {{ contract: number, of: (door: any) => any }} */
export default {
  contract: 1,
  of: (door) => {
    const shape = { provides: ["edits", "shell", "prompt"], editTools: "Write|Edit", shellTools: "Bash" };
    return {
      probe: {
        id: "toy",
        bin: "toy",
        binEnv: "NEURON_TOY_BIN",
        launch: (prompt) => ["-p", prompt],
        instructionFiles: ["TOY.md"],
        userHooks: (env, home) => [`${env[DIR_ENV] || `${home}/.toy`}/hooks`],
        placeEnv: DIR_ENV,
        hookInput: door.inputOfClaudeShape,
        hookOutput: door.readClaudeShapeOutput,
        requires: [{ id: "version", title: "판", args: ["--version"], read: door.readVersion }],
      },
      script: {
        // 번역은 틀이 낸 Claude 모양 받침을 그대로 쓴다(같은 함수는 여러 하네스가 같이 실어도 된다)
        harness: { id: "toy", factsOf: door.factsOfClaudeShape, outputOf: door.outputOfClaudeShape, startProof: false },
        conf: { toy: { hooksFile: HOOKS_FILE, dirEnv: DIR_ENV } },
        functions: [],
        runtime: RUNTIME,
      },
      agents: {
        toy: {
          id: "toy",
          serves: ["toy"],
          permissions: false,
          hookShape: shape,
          instructions: ["TOY.md"],
          channels: (read, _list, hookText) => [...door.loadedFrom("TOY.md", read), ...hookText],
          edits: (setup, project) => [
            { path: "TOY.md", by: "toy", what: "지시 글(세울 때 원천에서)", at: "session", serves: "context", next: (cur) => door.setBlock(cur, door.INSTRUCTIONS_BLOCK, door.renderSections(setup.sections), `# ${project.name}`) },
            ...(setup.hooks.length ? [{ path: HOOKS_FILE, by: "toy", what: "toy 훅 표(세울 때)", at: "session", serves: "guard", next: () => JSON.stringify({ hooks: door.settingsHooks({}, setup.hooks, shape) }, null, 2) + "\n" }] : []),
            door.ignoreSessionFiles("toy", ["TOY.md", HOOKS_FILE]),
          ],
        },
      },
    };
  },
};
