/**
 * 클라우드 세우기(순수, 스크립트 글): 세션 생성기가 세션을 띄우기 전에 dna를 세울 수 없는 자리(Claude 클라우드)의 생성기 몫.
 * Mac의 세션 생성기(자리)는 띄우기 전에 자리마다 `prepare → install-hooks`를 돌린다. 클라우드의 설정 스크립트는 비밀을 받지 못해(네트워크 시크릿은 세션에서만 붙는다)
 * dna 꾸러미도 원천도 못 읽으므로, 같은 차례를 세션이 뜬 첫 훅으로 미룬다. 설정 스크립트는 씨앗 하나만 둔다: 기기 디스패처 자리의 작은 스크립트와,
 * 사용자 설정에 hoist가 달 것과 같은 디스패처 훅. 첫 훅에서 씨앗은 레지스트리의 dna(`dna boot`, use-cases/cloud-boot)를 불러 자리마다 prepare → install-hooks를 돌리고,
 * hoist가 씨앗을 진짜 디스패처로 덮어쓴다(판 0 < 진짜 판). 세우는 차례는 꾸러미에 있어 늘 최신 판으로 돌고, 설정 칸에는 몇 줄만 남는다(2026-11-10: 14KB를 몇 줄로).
 * 사용자 설정의 명령 글이 hoist가 쓰는 것과 같아 세션 중에 훅 설정이 바뀌지 않는다.
 * 설계 문서 a5864055(2026-11-09 재기 싱크의 클라우드 환경)
 * 씨앗이 Claude Code 사용자 설정 자리와 하네스 id를 바로 적는 것은 클라우드 하네스가 지금 Claude Code 하나라서다(우리 층 표 src/our/frame.json의 harnessLeft h2).
 * @until 2026-12-31 씨앗의 하네스 몫(사용자 설정 자리·디스패처 줄·하네스 id)을 하네스 구현(HarnessScript의 칸)으로 옮기고 틀은 깐 하네스 표의 cloud 줄로 고른다
 * @intent rule:dna.one-click@3 principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { DEVICE_DISPATCH_FILE, deviceCommand, deviceSettingsOf } from "./device-dispatch";
import { DISPATCH_TIMEOUT } from "./hook-dispatch";
import { CLAUDE_HOOK_EVENTS } from "./hook-io";
import { LAUNCH_BEFORE, LAUNCH_PACKAGE, launchPackageOf, PIN_VERSION, readVersion, VERSION_ENV } from "./pin";
import { registryArgs } from "./launcher";
import { DNA_REGISTRY, NO_REGISTRY } from "./update";
import { deviceHomeOf, embedFunctions, embedValues, TAKE_NEW_ENV } from "./script";
import { PRODUCT } from "../../contracts/dna-package";

/** 씨앗의 표시(판 표시가 없어 deviceRevOf가 0으로 읽는다: hoist가 늘 덮어쓴다) */
export const CLOUD_BOOT_MARK = "dna-cloud-boot";
/** 씨앗이 사용자 설정을 쓰는 문(설정 스크립트가 부른다) */
export const CLOUD_BOOT_SETUP = "setup";
/** 레지스트리의 dna가 첫 훅에서 자리를 세우는 문(`dna boot <하네스> <때> [async]`) */
export const BOOT_COMMAND = "boot";
/** 세우다 실패한 표시(기기 홈 아래): 있으면 세션 시작 훅만 다시 해 본다(도구 훅마다 레지스트리를 부르면 일마다 늦어진다) */
export const BOOT_FAILED_FILE = "boot.failed";
/** 씨앗이 레지스트리를 부르는 동안 잡는 잠금 폴더(기기 홈 아래)와, 죽은 씨앗이 남긴 잠금으로 볼 나이: 레지스트리 시간 한도(10분)보다 길게 */
export const SEED_LOCK_DIR = "boot.seed.lock";
export const SEED_LOCK_STALE_MS = 660_000;

/** Claude 사용자 설정에 달 디스패처 줄(hoistClaude와 같은 줄): 훅 이름마다 기다리는 것과 따로 도는 것 */
export function claudeLinesOf(events: readonly string[]): { event: string; bg: boolean }[] {
  return events.flatMap((event) => [{ event, bg: false }, { event, bg: true }]);
}

/** 씨앗(의존성 없이 돈다): 기기 디스패처 자리에 둔다. 세우는 차례는 모르고, 레지스트리의 dna boot에 훅을 그대로 넘긴다 */
export function cloudBootScript(): string {
  return `#!/usr/bin/env node
// ${CLOUD_BOOT_MARK}: ${PRODUCT} 클라우드 씨앗(손으로 고치지 않아요). 첫 훅이 레지스트리의 dna boot로 자리를 세우면 hoist가 이 파일을 진짜 디스패처로 덮어써요
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { argv, env, stdout, stderr } from 'node:process';
${TAKE_NEW_ENV}
${embedValues({ DISPATCH_FILE: DEVICE_DISPATCH_FILE, EVENTS: CLAUDE_HOOK_EVENTS, LAUNCH_PACKAGE, LAUNCH_BEFORE, VERSION_ENV, PIN_VERSION, DNA_REGISTRY, NO_REGISTRY, BOOT_COMMAND, FAILED: BOOT_FAILED_FILE, MARK: CLOUD_BOOT_MARK, SEED_LOCK: SEED_LOCK_DIR, STALE_MS: SEED_LOCK_STALE_MS })}
${embedFunctions([deviceCommand, deviceSettingsOf, deviceHomeOf, claudeLinesOf, registryArgs, readVersion, launchPackageOf])}
const home = deviceHomeOf(env, homedir()), self = join(home, DISPATCH_FILE), failed = join(home, FAILED);
const [harness = "", event = "", bg = ""] = argv.slice(2);
const exit = (c) => globalThis['process'].exit(c);
if (harness === ${JSON.stringify(CLOUD_BOOT_SETUP)}) {
  const to = join(env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json");
  let user = null;
  try { user = existsSync(to) ? JSON.parse(readFileSync(to, "utf8")) : null; } catch { stderr.write("사용자 설정을 읽지 못했어요(고치지 않았어요): " + to + "\\n"); exit(1); }
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, JSON.stringify(deviceSettingsOf(user, self, "claude-code", claudeLinesOf(EVENTS), ${DISPATCH_TIMEOUT}), null, 2) + "\\n");
  stdout.write("${PRODUCT} 클라우드 씨앗을 뒀어요: " + self + " (세션이 뜰 때 레지스트리의 ${PRODUCT}이 자리마다 prepare → install-hooks)\\n");
  exit(0);
}
if (existsSync(failed) && event !== "SessionStart") exit(0);
let raw = "";
try { raw = readFileSync(0, "utf8"); } catch {}
// 같은 때 여러 훅(기다리는 것과 따로 도는 것)이 함께 오면 하나만 레지스트리를 부른다(둘이 함께 받으면 npm 캐시가 겹쳐 하나가 실패한다). 나머지는 기다렸다 진짜 디스패처에 넘긴다
const real = () => { try { return !readFileSync(self, "utf8").includes(MARK); } catch { return false; } };
const lock = join(home, SEED_LOCK), sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
let mine = false;
mkdirSync(home, { recursive: true });
for (let i = 0; i < 660 && !mine && !real(); i++) {
  try { mkdirSync(lock); mine = true; } catch { let age = 0; try { age = globalThis['Date'].now() - statSync(lock).mtimeMs; } catch { continue; } if (age > STALE_MS) rmSync(lock, { recursive: true, force: true }); else sleep(1000); }
}
if (!mine) {
  if (real()) { const h = spawnSync(globalThis['process'].execPath, [self, ...argv.slice(2)], { env, input: raw, stdio: ["pipe", "inherit", "inherit"] }); exit(h.status ?? 0); }
  exit(0);
}
const want = readVersion(env[VERSION_ENV]);
const pkgName = launchPackageOf(want.version, LAUNCH_PACKAGE, LAUNCH_BEFORE);
let r;
try { r = !DNA_REGISTRY ? { error: { message: NO_REGISTRY } } : "error" in want ? { error: { message: want.error } } : spawnSync("npm", ["exec", "--yes", ...registryArgs(DNA_REGISTRY), "--package=" + pkgName + "@" + (want.version ?? "latest"), "--", "dna", BOOT_COMMAND, ...argv.slice(2)], { env, input: raw, stdio: ["pipe", "inherit", "inherit"], timeout: 600000 }); } finally { rmSync(lock, { recursive: true, force: true }); }
// 세웠으면 지난 실패 표시를 걷는다(남겨 두면 실패한 것처럼 보인다)
if (r.status === 0) { if (real()) rmSync(failed, { force: true }); exit(0); }
writeFileSync(failed, "레지스트리의 ${PRODUCT}을 부르지 못했어요(" + (r.error?.message ?? "끝난 코드 " + r.status) + ")\\n");
if (event === "SessionStart" && bg !== "async") stdout.write("${PRODUCT}을 세우지 못했어요(이 세션엔 ${PRODUCT} 맥락·훅이 없어요): 레지스트리의 ${PRODUCT}(" + pkgName + ")를 부르지 못했어요(" + (r.error?.message ?? "끝난 코드 " + r.status) + ")" + (DNA_REGISTRY ? ". 환경의 " + new URL(DNA_REGISTRY.url).host + " 시크릿·도메인을 봐요" : "") + ". 사람에게 알려요\\n");
exit(0);
`;
}

/** 글을 gzip해 base64로(바깥 어댑터 adapters/gzip이 준다): 설정 스크립트가 base64 -d | gunzip으로 푼다 */
export type Gzip64 = (text: string) => string;

/** 설정 스크립트 줄 하나의 상한(바이트): 클라우드 환경 설정 칸이 줄마다 200바이트·100줄까지 받는다 */
export const SETUP_LINE_MAX = 200;

/**
 * 클라우드 환경 설정 스크립트에 붙일 글(순수): 씨앗을 기기 디스패처 자리에 두고 사용자 설정을 단다. 비밀·네트워크가 필요 없다.
 * 씨앗은 gzip → base64로 줄을 나눠 싣는다(셸 따옴표를 타지 않고, 설정 칸의 줄 길이·줄 수 상한 안에 든다. 넘으면 시험이 막는다). 같은 글은 늘 같은 줄이다(gzip 시각 0)
 */
export function cloudSetupText(gzip64: Gzip64): string {
  const b64 = gzip64(cloudBootScript());
  const width = SETUP_LINE_MAX - 4;
  const lines = Array.from({ length: Math.ceil(b64.length / width) }, (_, i) => b64.slice(i * width, (i + 1) * width));
  return [`d="\${DNA_HOME:-$HOME/.dna}"; mkdir -p "$d"`, `base64 -d <<'DNA_BOOT' | gunzip > "$d/${DEVICE_DISPATCH_FILE}"`, ...lines, "DNA_BOOT", `node "$d/${DEVICE_DISPATCH_FILE}" ${CLOUD_BOOT_SETUP}`].join("\n");
}
