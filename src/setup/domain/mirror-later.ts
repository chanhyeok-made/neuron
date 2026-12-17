/**
 * 원천에 바로 쓰는 입구 스크립트(session.mjs·agent.mjs)의 나란히 쓰기(설계 95cb1896 9절 가, 대화 e2d87d4b7d9755ca36b7).
 * 스크립트는 정본에 쓴 요청마다 같은 쓰기의 그림자 요청(storeCallOfWrite)을 모아 두었다가, 끝날 때 dna 명령(source-mirror)을 떼어 띄운다.
 * 그 명령이 문(cli)의 나란히 쓰기와 같은 함수(mirrorFollow)로 neuron에 따라 쓰고 되읽어 견주고 재기 source.mirrored를 남긴다: 견줌·확인표·재기는 꾸러미에 하나만 있다(principle:code.one-implementation).
 * 확인표 열쇠가 세션에 없거나 dna 명령 파일이 없으면 하지 않는다(정본 쓰기는 이미 끝났다, principle:code.contain-failure). 자식은 입출력 없이 떼어 내 명령을 붙잡지 않는다
 * @intent principle:code.side-by-side@1 principle:code.one-implementation@1 principle:code.contain-failure@1
 */
import { HOOK_BUDGET_ENV, HOOK_DEADLINE_ENV } from "./hook-io";

/** 따라 쓰기 하나(스크립트가 파일로 넘기고 명령이 읽는 모양): 그림자 요청, 되읽어 견줄 문서 id(없으면 쓰기가 됐나만), 되읽나 */
export type MirrorLater = { call: { op: string; [k: string]: unknown }; id: string | null; reread: boolean };

/** 넘긴 파일의 글 → 따라 쓰기들(들어오는 경계에서 한 번 모양을 본다). 모양이 틀리면 까닭 */
export function mirrorLaterOf(text: string): MirrorLater[] | { error: string } {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { error: "따라 쓰기 파일이 JSON이 아니에요" }; }
  if (!Array.isArray(v)) return { error: "따라 쓰기 파일은 목록이어야 해요" };
  const ok = (x: unknown): x is MirrorLater => {
    const o = x as Record<string, unknown> | null;
    return !!o && typeof o === "object" && !!o.call && typeof o.call === "object" && typeof (o.call as { op?: unknown }).op === "string" && (o.id === null || typeof o.id === "string") && typeof o.reread === "boolean";
  };
  const bad = v.findIndex((x) => !ok(x));
  return bad >= 0 ? { error: `따라 쓰기 ${bad + 1}째 줄의 모양이 틀렸어요({ call: { op }, id, reread })` } : (v as MirrorLater[]);
}

/** 스크립트 설정(C.shadow)에 싣는 값: 확인표를 받는 곳·열쇠의 환경 변수 이름, 저장소 뿌리에서 dna 명령 파일 길, 자식에 넘기지 않을 환경 변수 */
export const mirrorLaterConf = (env: { assertionUrl: string; assertionKey: string }, cli: string) => ({ urlEnv: env.assertionUrl, keyEnv: env.assertionKey, cli, dropEnv: [HOOK_DEADLINE_ENV, HOOK_BUDGET_ENV] });

/**
 * 스크립트에 싣는 글: mirrorWrite(요청 이름, 인자, 정본 답 json)를 쓰기가 된 뒤에 부르면 모으고, 끝날 때 한 번 띄운다. rootExpr는 저장소 뿌리(끝 / 없이)를 내는 식.
 * 앞에 storeCallOfWrite(와 그 짓기들)를 옮겨 실어야 하고, 스크립트에 C·env·wire가 있어야 한다
 */
export const mirrorLaterRuntime = (rootExpr: string): string => `// 나란히 쓰기: 원천에 바로 쓴 요청을 모아 끝날 때 dna 명령(source-mirror)을 떼어 띄워 neuron에 따라 쓰고 견준다(설계 95cb1896 9절 가). 길이 없으면 하지 않는다
const mirrorLater = { calls: [], fs: null, cp: null, os: null };
async function mirrorWrite(name, args, json) {
  if (!C.shadow || !env[C.shadow.urlEnv] || !env[C.shadow.keyEnv]) return;
  const id = name === "addCall" ? wire.addedOf(json ?? {}) : undefined;
  const call = storeCallOfWrite(name, args, id);
  if (!call) return;
  try { mirrorLater.fs ??= await import("node:fs"); mirrorLater.cp ??= await import("node:child_process"); mirrorLater.os ??= await import("node:os"); } catch { return; }
  mirrorLater.calls.push({ call, id: name === "addFieldsCall" ? null : (id ?? String(args[0])), reread: !(name === "addCall" && args[2] === true) });
}
globalThis['process'].on("exit", () => {
  const { calls, fs, cp, os } = mirrorLater;
  if (!calls.length || !fs || !cp || !os) return;
  try {
    const base = String(${rootExpr}).replace(/\\/+$/, ""), cli = base + "/" + C.shadow.cli;
    if (!fs.existsSync(cli)) return;
    const file = os.tmpdir() + "/dna-mirror-" + globalThis['process'].pid + "-" + globalThis['Date'].now() + ".json";
    fs.writeFileSync(file, JSON.stringify(calls));
    const rest = { ...env };
    for (const k of C.shadow.dropEnv) delete rest[k];
    cp.spawn(globalThis['process'].execPath, [cli, "source-mirror", file], { cwd: base, detached: true, stdio: "ignore", env: rest }).unref();
  } catch {}
});`;
