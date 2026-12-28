/** Releases·Shell 포트를 node:child_process로. 레지스트리 인증은 저장소 .npmrc의 neuron 구간(토큰은 환경 변수)이 한다 */
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { NEURON_REGISTRY, NO_REGISTRY } from "../domain/update";
import { sinkAnswerOf } from "../domain/key-sink";
import { repoOfUrl } from "../../contracts/repo";
import type { KeySink, Releases, Shell } from "../ports";
import { PRODUCT } from "../../contracts/neuron-package";

const run = (root: string, cmd: string, args: readonly string[], timeout = 600_000, input?: string) =>
  new Promise<{ ok: boolean; out: string; stdout: string; code?: number }>((done) => {
    // out은 사람에게 보일 것(표준 출력·오류 함께), stdout은 기계가 읽을 것: 자식 node의 경고(예: NODE_USE_ENV_PROXY)가 표준 오류로 붙어 JSON을 깨뜨리지 않게
    const child = execFile(cmd, [...args], { cwd: root, timeout, maxBuffer: 20 * 1024 * 1024, env: process.env }, (e, stdout, stderr) => done({ ok: !e, out: `${stdout}${stderr}`.trim() || (e?.message ?? ""), stdout, ...(!e ? { code: 0 } : typeof e.code === "number" ? { code: e.code } : {}) }));
    if (input !== undefined) child.stdin?.end(input);
  });

/**
 * 레지스트리의 판 목록: 저장소 .npmrc(neuron 구간)가 레지스트리와 토큰(환경 변수)을 준다. 판 하나를 vX.Y.Z로, 나온 때는 레지스트리의 time에서.
 * 한 번 읽어 두고 taggedAt도 같은 답을 쓴다
 */
export const registryReleases = (root: string): Releases => {
  let got: Promise<{ ok: true; time: Record<string, string> } | { ok: false; error: string }> | null = null;
  const reg = NEURON_REGISTRY;
  const read = () => (got ??= !reg ? Promise.resolve({ ok: false as const, error: NO_REGISTRY }) : run(root, "npm", ["view", reg.name, "time", "--json"], 60_000).then((r) => {
    if (!r.ok) return { ok: false as const, error: `${PRODUCT} 판 목록을 못 읽었어요(${reg.url}, 토큰 ${reg.tokenEnv}·.npmrc를 봐요): ${r.out.split("\n").filter(Boolean).at(-1) ?? ""}` };
    try { return { ok: true as const, time: JSON.parse(r.stdout) as Record<string, string> }; } catch { return { ok: false as const, error: `${PRODUCT} 판 목록을 읽지 못했어요: ${r.out.slice(0, 200)}` }; }
  }));
  return {
    async tags() {
      const t = await read();
      return t.ok ? { ok: true, tags: Object.keys(t.time).filter((k) => /^\d+\.\d+\.\d+/.test(k)).map((v) => `v${v}`) } : t;
    },
    async taggedAt(tag) {
      const t = await read();
      const at = t.ok ? Date.parse(t.time[tag.replace(/^v/, "")] ?? "") : NaN;
      return Number.isFinite(at) ? at : null;
    },
  };
};

export const processShell = (root: string): Shell => ({ run: (cmd, args, input) => run(root, cmd, args, 600_000, input) });

/** git origin 주소의 owner/name(못 읽으면 undefined). 주소 읽기는 훅과 같은 함수(repoOfUrl) 하나다 */
export function repoOf(root: string): string | undefined {
  try {
    return repoOfUrl(execFileSync("git", ["remote", "get-url", "origin"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  } catch { return undefined; }
}

/** 실행 파일을 일터 밖(기기 임시 폴더)에서 조용히 한 번 돌린다: 자리와 상관없는 확인(하네스 판·로그인)이 일터의 프로젝트 설정을 읽지 않게 */
export function runAway(bin: string, args: readonly string[], env: Readonly<Record<string, string | undefined>>): { code: number | null; out: string; error?: string } {
  return runQuiet(bin, args, tmpdir(), env);
}

/** 실행 파일을 자리에서 조용히 한 번 돌려 끝 코드와 출력(표준 출력+오류)을 받는다. 못 돌리면 끝 코드 null과 까닭(error) */
export function runQuiet(bin: string, args: readonly string[], root: string, env: Readonly<Record<string, string | undefined>>): { code: number | null; out: string; error?: string } {
  const r = spawnSync(bin, [...args], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
  const error = r.error ? String((r.error as NodeJS.ErrnoException).code ?? r.error.message) : undefined;
  return { code: r.error ? null : r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}`, ...(error ? { error } : {}) };
}


/** 키 받는 곳(KeySink)을 명령 하나로: `<bin> <이름>`에 값을 표준 입력으로(끝 줄바꿈 없이) 넘기고 답(표준 출력 JSON 한 줄)을 읽는다. 값은 찍지 않는다 */
export const commandKeySink = (bin: string): KeySink => ({
  put(name, secret) {
    const r = spawnSync(bin, [name], { input: secret.replace(/\n+$/, ""), encoding: "utf8", timeout: 120_000, stdio: ["pipe", "pipe", "pipe"] });
    const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
    // EPIPE: 명령이 값을 다 읽기 전에 답하고 끝났다(예: 바로 거절). 끝 코드·답은 남아 있으니 그 답을 쓰되, 값을 다 안 읽고 받았다는 답은 받지 않는다
    if (code === "EPIPE" && r.status !== null) {
      const answer = sinkAnswerOf(r.status, r.stdout ?? "");
      return answer.ok ? { ok: false, error: "받는 명령이 값을 다 읽지 않고 받았다고 답했어요" } : answer;
    }
    const error = r.error ? String(code ?? r.error.message) : undefined;
    return sinkAnswerOf(r.error ? null : r.status, r.stdout ?? "", error);
  },
});
