import type { ExecutionBinding } from "./facts";
/**
 * 실행기(.neuron/neuron.mjs): neuron cli를 띄운다. 저장소에 neuron을 깔지 않아도 돈다(Node가 아닌 저장소, 저장소 없는 자리).
 * 판(2026-11-09 결정: CI·세션은 늘 최신 판): 이 자리가 neuron 꾸러미 자신이고 의존성이 깔려 있으면 자리의 코드(받은 꾸러미·고정한 판보다 먼저, 세션 준비 prepare는 빼요), 아니면 받은 꾸러미(NEURON_PACKAGE_DIR), 생성기가 준 NEURON_VERSION(정확한 판), 레지스트리의 최신 판.
 * 훅이 부르는 세션 사본(SESSION_LAUNCHER_FILE)은 자리의 코드로 돌지 않는다: 2026-12-17 0.567.0 가지 일터에서 새 판이 적은 훅(memory context --book)을 옛 코드가 몰라 1로 끝나 시작 훅 증거가 없었다(대화 49c88730ad76210388cf).
 * NEURON_VERSION이 판 모양이 아니면 짐작하지 않고 멈춘다. 판 읽기는 pin.ts의 readVersion을 글로 옮겨 싣는다(구현 하나).
 * 레지스트리 키는 neuron 모듈의 requires(꾸러미 받기)가 장소에 바라는 그대로다. 레지스트리 자리는 .npmrc 없이도 npm에 넘긴다(저장소 없는 자리).
 * @intent principle:data.fail-loudly@1 principle:code.one-implementation@1
 */
import { PRODUCT } from "../../contracts/neuron-package";
import { BIN_FILES, INSTALLED_NAMES, LAUNCH_BEFORE, LAUNCH_BIN_BEFORE, LAUNCH_PACKAGE, launchPackageOf, LAUNCHER_FILE, PACKAGE_DIR_ENV, PACKAGE_DIR_SHOWN, PIN_VERSION, readVersion, SESSION_LAUNCHER_FILE, VERSION_ENV, VERSION_SHOWN } from "./pin";
import { NEURON_REGISTRY, NO_REGISTRY } from "./update";
import { embedFunctions, embedValues, HAND_BOTH_ENV, TAKE_NEW_ENV } from "./script";
import { NEURON_STAMP } from "./stamp";
import { HOOK_RUN_FUNCTIONS } from "./hook-io";

/**
 * npm exec에 넘길 레지스트리 자리(순수): .npmrc가 없는 자리(저장소 없는 자리)에서도 neuron 꾸러미가 어디 있는지 안다. 저장소 .npmrc의 neuron 구간(update.ts npmrcBlock)과 같은 칸이다.
 * 환경 변수(npm_config_@…)는 셸을 거치면 이름이 버려져 인자로 준다. 읽기 토큰은 인자로 주지 않는다(프로세스 목록에 보인다): 기기의 .npmrc나 클라우드 네트워크 시크릿이 붙인다
 */
export function registryArgs(reg: { scope: string; url: string }): string[] {
  return [`--${reg.scope}:registry=${reg.url}`];
}

/**
 * npm exec에 줄 사용자 설정(순수): 저장소 .npmrc가 없는 자리(저장소 없는 자리)도 받기 토큰을 쓰게 한다. 이미 사용자 설정을 정했으면(NPM_CONFIG_USERCONFIG) 그대로 둔다.
 * 토큰 환경 변수(neuron 모듈 requires의 꾸러미 받기)가 있으면 그 이름을 가리키는 글을 준다(값은 쓰지 않는다, npm이 \${…}를 푼다). 없으면 null: npm 기본 설정으로 받는다.
 * 기기 neuron 자리의 npmrc로 넘기는 갈래는 두지 않는다: 자리가 쓰는 그 파일도 같은 환경 변수를 읽어 토큰이 없으면 똑같이 막힌다(2026-11-11 19:13Z 확인, 대화 4c1d5146)
 * (2026-11-11 두 번호의 자리 E401: 저장소 .npmrc가 없어 토큰을 넘길 길이 없었다)
 */
export function npmUserConfig(reg: { scope: string; url: string; tokenEnv: string }, env: Readonly<Record<string, string | undefined>>): { text: string } | null {
  if (env.NPM_CONFIG_USERCONFIG || env.npm_config_userconfig) return null;
  return env[reg.tokenEnv] ? { text: [`${reg.scope}:registry=${reg.url}`, `${reg.url.replace(/^https?:/, "")}:_authToken=\${${reg.tokenEnv}}`, ""].join("\n") } : null;
}

/** npm이 레지스트리 인증에 막혔나(순수): E401·E403·ENEEDAUTH */
export function authFailed(npmStderr: string): boolean {
  return /\b(E401|E403|ENEEDAUTH)\b/.test(npmStderr);
}

/**
 * neuron 꾸러미의 이름인가(순수): 조직 값에서 지은 이름(names)이거나, 범위가 무엇이든 제품 이름의 꾸러미(<범위>/<제품>·<제품>)다.
 * 레지스트리가 없는 조직은 범위를 몰라 공개 레지스트리에 낸 꾸러미(예: npmjs의 <범위>/<제품>)의 이름을 지을 수 없다: 제품 이름으로 알아본다
 * (2026-12-01 깨끗한 자리 시험: registry 없는 조직의 실행기가 npmjs에서 받은 꾸러미를 NEURON_PACKAGE_DIR로 거절했다, 대화 90304c0d7ae949375c5f 차례 1)
 * 제품 이름에 접미를 단 이름(<범위>/<제품>-<접미>, 조직 값을 실은 받는 이름 registry.launch의 모양)도 받는다: 준 조직 값(NEURON_ORG)이 꾸러미의 조직 값을 통째로 갈면
 * 그 꾸러미가 나간 받는 이름을 names가 모른다(2026-12-23 회사 Mac: 레지스트리 없는 초안 조직 값으로 받는 이름 꾸러미를 거절, 대화 16cac9ff149e48c89325 차례 25).
 * 명령 입구가 없는 꾸러미(<제품>-frame 등)는 packageDirProblem의 입구 검사가 막는다
 */
export function isNeuronPackageName(name: unknown, names: readonly string[], product: string): boolean {
  const n = String(name);
  const base = /^@[^/]+\//.test(n) ? n.slice(n.indexOf('/') + 1) : null;
  return names.includes(n) || n === product || base === product || (base !== null && base.startsWith(product + '-') && base.length > product.length + 1);
}

/**
 * 깔린 꾸러미 자리(NEURON_PACKAGE_DIR)를 써도 되나(순수): 안 되면 까닭. 절대 경로이고, neuron 꾸러미(이름, isNeuronPackageName)이고, 명령 입구(BIN_FILES 중 하나)가 있고, 판을 고정했으면 그 판이어야 한다.
 * 안 되면 레지스트리로 돌아가지 않는다: 준 쪽은 받기 토큰을 뺐을 수 있고, 다른 판을 조용히 띄우게 된다
 */
export function packageDirProblem(dir: string, pkg: { name?: unknown; version?: unknown } | null, hasBin: boolean, names: readonly string[], product: string, want: string | undefined, bins: readonly string[]): string | null {
  if (!/^(\/|[A-Za-z]:[\\/])/.test(dir)) return `절대 경로가 아니에요(${dir})`;
  if (!pkg) return `${dir}에 package.json이 없어요`;
  if (!isNeuronPackageName(pkg.name, names, product)) return `${dir}는 neuron 꾸러미가 아니에요(이름 ${String(pkg.name)})`;
  if (!hasBin) return `${dir}에 명령 입구(${bins.join("·")})가 없어요`;
  if (want && pkg.version !== want) return `${dir}의 판(${String(pkg.version)})이 고정한 판(${want})과 달라요`;
  return null;
}

/** 실행기 글(순수). at은 이 글을 둘 자리(저장소 뿌리에서): 뿌리를 그 깊이로 찾는다(커밋한 실행기와 훅이 부르는 세션 사본 SESSION_LAUNCHER_FILE) */
export function launcherScript(at: string = LAUNCHER_FILE, execution?: ExecutionBinding): string {
  const depth = at.split("/").length;
  return `#!/usr/bin/env node
// ${PRODUCT}이 만든다${NEURON_STAMP}. 고치지 말고 ${PRODUCT}을 고쳐요(자리를 세울 때 다시 만들어요)
// ${PRODUCT}을 띄워요: node ${LAUNCHER_FILE} <명령>. 이 자리가 ${PRODUCT} 자신이고 의존성이 있으면 자리의 코드(세션 준비 prepare와 훅이 부르는 세션 사본은 빼요), 아니면 ${PACKAGE_DIR_SHOWN}(받은 꾸러미), ${VERSION_SHOWN}(고정한 판), 최신 판 차례예요.
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const { argv, env, execPath, exit, platform, stderr } = globalThis['process'];
${TAKE_NEW_ENV}
${HAND_BOTH_ENV}
${embedValues({ VERSION_ENV, PIN_VERSION, LAUNCH_PACKAGE, LAUNCH_BEFORE, LAUNCH_BIN_BEFORE, INSTALLED_NAMES, PRODUCT, PACKAGE_DIR_ENV, BIN_FILES })}
${embedValues({ NEURON_REGISTRY, NO_REGISTRY })}
${embedFunctions([readVersion, launchPackageOf, authFailed, registryArgs, npmUserConfig, isNeuronPackageName, packageDirProblem, ...HOOK_RUN_FUNCTIONS])}
const root = ${execution ? JSON.stringify(execution.place) : "dirname(".repeat(depth) + "fileURLToPath(import.meta.url)" + ")".repeat(depth)};
const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };
const want = readVersion(env[VERSION_ENV]);
if ('error' in want) { stderr.write('${PRODUCT} 실행기: ' + want.error + '(짐작한 판으로 띄우지 않아요)' + '\\n'); exit(2); }
const args = argv.slice(2);
// 훅으로 불렸으면(받은 기한, 하네스가 직접 돌려 받은 예산) 그 기한까지만 기다린다: 예산은 이 실행기가 뜬 때의 기한으로 바꿔 넘겨(${PRODUCT}이 늦게 떠도 같은 기한), 띄운 것도 그때 끊는다.
// 받아 띄우기(npm exec)가 레지스트리에 걸려 멈추면 하네스가 끝 코드 없이 끊었다(2026-11-16 재기, 작업 문서 fee1dabc). 훅이 아니면 기한이 없다
const hookOuter = hookOuterOf(env, globalThis['performance'].timeOrigin);
const hookEnv = hookOuter === null ? env : { ...env, NEURON_HOOK_DEADLINE: String(hookOuter), DNA_HOOK_DEADLINE: String(hookOuter) };
const hookLeft = (spare = 0) => (hookOuter === null ? undefined : Math.max(1, Math.round(hookOuter - globalThis['Date'].now() - spare)));
const late = (r, what) => r.error?.code === 'ETIMEDOUT' && (stderr.write('${PRODUCT} 실행기: 훅 기한 안에 ' + what + '가 끝나지 않아 끊었어요' + '\\n'), true);
const run = (cmd, argv, shell = false) => { const r = spawnSync(cmd, argv, { stdio: 'inherit', cwd: root, shell, env: hookEnv, timeout: hookLeft() }); if (late(r, 'dna')) exit(1); if (r.error) { stderr.write('${PRODUCT} 실행기: ' + cmd + '를 띄우지 못했어요(' + r.error.message + ')' + '\\n'); exit(2); } exit(r.status ?? 1); };
${execution ? `// 불변 묶음은 준비한 꾸러미 입구만 부른다. 레지스트리·프로젝트 코드로 돌아가지 않는다.
if (args[0] !== 'prepare' || !args.includes('--hook')) { stderr.write('이 실행기는 SessionStart 맥락 갱신 전용이에요\\n'); exit(2); }
run(execPath, [${JSON.stringify(execution.cli)}, ...args, '--root', root, '--declared', ${JSON.stringify(execution.directory + "/declared.json")}]);` : ""}
const nameOf = (dir) => { try { return JSON.parse(read(join(dir, 'package.json')) ?? '').name; } catch { return null; } };
const versionOf = (dir) => { try { return JSON.parse(read(join(dir, 'package.json')) ?? '').version; } catch { return null; } };
// 꾸러미 폴더의 명령 입구
const binIn = (dir) => { for (const f of BIN_FILES) { const p = join(dir, ...f.split('/')); if (existsSync(p)) return p; } return null; };
// 이 자리가 ${PRODUCT} 꾸러미 자신이고 의존성(소스를 띄우는 tsx)이 깔려 있으면 자리의 코드로 돈다: 받은 꾸러미·고정한 판보다 먼저.
// ${PRODUCT}의 PR은 그 PR의 코드로 검사한다(자리가 모든 세션에 NEURON_PACKAGE_DIR·NEURON_VERSION을 줘도).
// 세션 안에서 도는 실행기라 자리의 코드를 돌려도 가두기 안이다(가두기 밖의 준비는 실행기를 거치지 않고 받은 꾸러미의 명령 입구를 부른다)
// 세션 준비(prepare)는 자리의 코드로 돌리지 않는다: 옛 가지의 일터면 세션 입구·지시 글을 옛 판으로 다시 짓는다(2026-11-18 원천 사본이 낡았다는 알림).
// 자리 밖 준비처럼 받은 꾸러미·고정한 판·최신 판으로 짓는다. PR의 코드로 볼 것(check·plan·apply)은 그대로 자리의 코드다
// 훅이 부르는 세션 사본도 자리의 코드로 돌리지 않는다: 훅 줄은 준비(prepare)가 받은 꾸러미의 판으로 적었으니 같은 판으로 돌아야 한다.
// 옛 가지 일터에서 자리의 코드로 돌면 새 판이 적은 깃발을 몰라 시작 훅이 실패한다
const selfBin = ${JSON.stringify(at !== SESSION_LAUNCHER_FILE)} && args[0] !== 'prepare' && INSTALLED_NAMES.includes(nameOf(root)) ? binIn(root) : null;
const self = !!selfBin;
if (self && existsSync(join(root, 'node_modules', 'tsx', 'package.json'))) run(execPath, [selfBin, ...args]);
// 깔린 꾸러미 자리를 받았으면 그것만 띄운다(레지스트리에 가지 않는다). 쓸 수 없으면 짐작하지 않고 멈춘다
const given = env[PACKAGE_DIR_ENV]?.trim();
// 갓 만든 일터(세션 생성기의 worktree)처럼 의존성이 아직 없으면 자리의 코드는 못 돈다: 받은 꾸러미나 판으로 띄우고 그렇다고 알린다(2026-11-09 자리의 ${PRODUCT} 번호가 requires에서 tsx를 못 찾음)
if (self) stderr.write('${PRODUCT} 실행기: 이 자리는 ${PRODUCT} 자신이지만 의존성이 아직 없어(npm ci 전) 자리의 코드 대신 ' + (given ? '받은 꾸러미' : want.version ? want.version + ' 판' : '최신 판') + '으로 띄워요' + '\\n');
if (given) {
  const pkg = (() => { try { return JSON.parse(read(join(given, 'package.json')) ?? ''); } catch { return null; } })();
  const givenBin = binIn(given);
  const bad = packageDirProblem(given, pkg, !!givenBin, INSTALLED_NAMES, PRODUCT, want.version, BIN_FILES);
  if (bad) { stderr.write('${PRODUCT} 실행기: ${PACKAGE_DIR_SHOWN}로 받은 꾸러미를 쓸 수 없어요: ' + bad + '(레지스트리로 돌아가지 않아요)' + '\\n'); exit(2); }
  run(execPath, [givenBin, ...args]);
}
// 고정한 판이 이 자리에 깔려 있으면 그것
if (want.version) for (const name of INSTALLED_NAMES) {
  const dir = join(root, 'node_modules', ...name.split('/'));
  const bin = versionOf(dir) === want.version ? binIn(dir) : null;
  if (bin) run(execPath, [bin, ...args]);
}
// 레지스트리가 없는 조직(조직 값에 registry가 없다)은 받을 곳이 없다: 짐작해 남의 레지스트리로 가지 않고 받은 꾸러미를 달라며 멈춘다
if (!NEURON_REGISTRY) { stderr.write('${PRODUCT} 실행기: ' + NO_REGISTRY + '\\n'); exit(2); }
const tag = want.version ?? 'latest';
// 받을 이름은 판이 정한다: 이름을 바꾸기 전 판을 고정했으면 그 판이 난 옛 이름으로 받고 옛 명령을 부른다
const pkgName = launchPackageOf(want.version, LAUNCH_PACKAGE, LAUNCH_BEFORE), command = launchPackageOf(want.version, PRODUCT, LAUNCH_BIN_BEFORE);
const win = platform === 'win32';
// 받기가 인증에 막히면 npm 오류만 남기지 않고 무엇을 고칠지 한 줄 더한다(2026-11-07 Mac 자리: E401만 보였다). 오류 글은 그대로 흘려 보낸다
// 받기 토큰: 저장소 .npmrc가 없는 자리도 토큰 환경 변수로 받는다(값은 파일에 쓰지 않는다)
// 사용자 설정 파일은 이 한 번의 npm 몫이라 npm이 돌아오면(실패여도) 폴더째 지운다. ${PRODUCT}이 안에서 npm을 또 부를 수 있어 그전에는 지우지 않는다(2026-11-14: 맥 임시 폴더에 dna-npmrc-* 2711개)
const uc = npmUserConfig(NEURON_REGISTRY, env);
let npmEnv = hookEnv, ucDir = null;
if (uc) { ucDir = mkdtempSync(join(tmpdir(), 'dna-npmrc-')); const f = join(ucDir, 'npmrc'); writeFileSync(f, uc.text, { mode: 0o600 }); npmEnv = { ...hookEnv, npm_config_userconfig: f }; }
const r = spawnSync(win ? 'npm.cmd' : 'npm', ['exec', '--yes', ...registryArgs(NEURON_REGISTRY), '--package=' + pkgName + '@' + tag, '--', command, ...args], { stdio: ['inherit', 'inherit', 'pipe'], cwd: root, shell: win, encoding: 'utf8', env: npmEnv, timeout: hookLeft() });
if (ucDir) rmSync(ucDir, { recursive: true, force: true });
if (late(r, 'npm exec(' + pkgName + '@' + tag + ' 받아 띄우기)')) { stderr.write(r.stderr ?? ''); exit(1); }
if (r.error) { stderr.write('${PRODUCT} 실행기: npm을 띄우지 못했어요(' + r.error.message + ')' + '\\n'); exit(2); }
stderr.write(r.stderr ?? '');
if (r.status !== 0 && authFailed(r.stderr ?? '')) stderr.write('${PRODUCT} 실행기: ' + pkgName + '@' + tag + '를 비공개 레지스트리(' + NEURON_REGISTRY.url + ')에서 받지 못했어요(인증). 이 기기에 읽기 토큰 ' + NEURON_REGISTRY.tokenEnv + '가 있는지, .npmrc가 그것을 쓰는지 봐요' + '\\n');
exit(r.status ?? 1);
`;
}
