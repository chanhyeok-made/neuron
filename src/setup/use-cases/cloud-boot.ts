/**
 * `dna boot <하네스> <때> [async]`: 클라우드 씨앗(domain/cloud-boot)이 첫 훅에서 레지스트리의 neuron으로 부르는 세우기 차례.
 * 세션 생성기가 띄우기 전에 할 차례(자리마다 prepare → install-hooks)를 여기서 하고, 받은 훅을 hoist가 둔 진짜 디스패처에 넘긴다.
 * 저장소 없는 자리: 실행기가 없고 세션 설정에 projectId가 있으면 이 neuron으로 세션 폴더를 prepare한다(Mac 자리와 같은 길). prepare가 실행기를 세우니 hoist부터는 저장소 자리와 같다.
 * 같은 때 여러 훅(기다리는 것과 따로 도는 것)이 함께 오면 하나만 세우고 나머지는 기다린다. 세우지 못하면 세션 시작에 한 번 까닭을 알린다
 * @intent rule:neuron.one-click@1 principle:data.fail-loudly@1
 */
import { NEURON_CLI } from "../../contracts/cli";
import { sessionConfigOf } from "../../contracts/session-config";
import { AGENT_FILE, INSTALL_HOOKS_MODE } from "../domain/agent-cli";
import { BOOT_FAILED_FILE } from "../domain/cloud-boot";
import { DEVICE_DISPATCH_FILE, deviceRevOf, placesOf } from "../domain/device-dispatch";
import { mergeHookOutputs } from "../domain/hook-dispatch";
import { LAUNCHER_FILE } from "../domain/pin";
import { PLACE_ENTRIES, PLACE_MARKERS, placeFileOf } from "../../contracts/place";
import { SESSION_DIR_ENV } from "../domain/session-files";
import type { BootIo } from "../ports";
import { PRODUCT } from "../../contracts/neuron-package";

const join = (...p: string[]) => p.join("/").replace(/\/+/g, "/");
/** 자리 안의 파일(자리 기준 상대 경로): 자리 폴더 이름이 판마다 달라 새 이름부터 있는 것을 찾는다 */
const inPlace = (io: BootIo, place: string, files: readonly string[]) => placeFileOf("", files, (f) => io.exists(join(place, f)));

export function cloudBoot(args: readonly string[], io: BootIo): number {
  const [, event = "", bg = ""] = args;
  const self = join(io.home, DEVICE_DISPATCH_FILE);
  const booted = () => deviceRevOf(io.read(self)) > 0;
  const lock = join(io.home, "boot.lock"), failed = join(io.home, BOOT_FAILED_FILE), problems: string[] = [];
  // 세우다 실패했으면 세션 시작 훅만 다시 해 본다
  const tries = event === "SessionStart" || !io.exists(failed);
  let mine = false;
  if (tries && !booted()) mine = io.lock(lock);
  if (mine) {
    try {
      let input: { cwd?: unknown } = {};
      try { input = JSON.parse(io.input); } catch {}
      const dir = io.env.CLAUDE_PROJECT_DIR || (typeof input.cwd === "string" ? input.cwd : "") || io.cwd;
      const cfg = sessionConfigOf(io.env.NEURON_SESSION_CONFIG);
      const places = placesOf(dir, cfg.kind === "ok" ? cfg.config.place : undefined, (d) => inPlace(io, d, PLACE_MARKERS) !== null, (d) => io.children(d));
      const prepared = new Set<string>();
      if (!places.length && cfg.kind === "ok" && cfg.config.projectId) {
        const bare = cfg.config.place || dir;
        const r = io.prepareBare(bare);
        if (r.status === 0) { places.push(bare); prepared.add(bare); } else problems.push(`${bare}: 이 ${PRODUCT}으로 prepare 실패(${r.error?.message ?? `끝난 코드 ${r.status}`})`);
      }
      if (!places.length && !problems.length) problems.push(`세션 폴더(${dir})에서 ${PRODUCT} 자리(${LAUNCHER_FILE})를 찾지 못했고 세션 설정(NEURON_SESSION_CONFIG)에 projectId도 없어요`);
      for (const place of places) {
        // 입구는 prepare가 세운 뒤에 찾는다(세운 판이 자리 폴더를 정한다)
        for (const step of [...(prepared.has(place) ? [] : ["prepare"]), INSTALL_HOOKS_MODE]) {
          const a = step === "prepare" ? [inPlace(io, place, PLACE_MARKERS) ?? LAUNCHER_FILE, step] : [inPlace(io, place, PLACE_ENTRIES) ?? AGENT_FILE, step];
          // 세션 폴더를 넘긴다(기기 디스패처가 자리 훅에 넘기는 것과 같다): 세우기가 저장소 여럿에 같은 칸을 세션 폴더에 한 번 둔다
          const r = io.node(a, place, { [SESSION_DIR_ENV]: dir });
          if (r.status !== 0) { problems.push(`${place}: node ${a.join(" ")} 실패(${r.error?.message ?? `끝난 코드 ${r.status}`})`); break; }
        }
      }
      if (!booted()) io.write(failed, problems.join("\n") + "\n");
    } finally { io.unlock(lock); }
  } else if (tries) {
    // 다른 훅이 세우는 중: 끝날 때까지 기다린다
    for (let i = 0; i < 600 && io.exists(lock) && !booted(); i++) io.sleep(1000);
  }
  if (booted()) {
    const r = io.handOff(self, args, io.input);
    // 한 자리라도 못 세웠으면 다른 자리가 세워졌어도 세션 시작 글에 그 까닭을 함께 싣는다(조용히 묻히지 않게, review F4)
    const partial = mine && problems.length > 0 && event === "SessionStart" && bg !== "async" && r.status === 0;
    io.out(partial ? (mergeHookOutputs(event, [{ code: 0, out: r.stdout, err: "" }, { code: 0, out: `${PRODUCT}을 일부 자리에 세우지 못했어요(그 자리엔 ${PRODUCT} 맥락·훅이 없어요): ${problems.join("; ")}. 그 자리에서 \`${NEURON_CLI} prepare\`로 다시 세우고, 안 되면 사람에게 알려요`, err: "" }]) ?? "") : r.stdout);
    io.err(r.stderr);
    return r.status ?? 1;
  }
  if (mine && event === "SessionStart" && bg !== "async") io.out(`${PRODUCT}을 세우지 못했어요(이 세션엔 ${PRODUCT} 맥락·훅이 없어요): ${problems.join("; ") || "디스패처가 세워지지 않았어요"}. 사람에게 알려요\n`);
  return 0;
}
