/**
 * dna 판(순수): CI·세션은 늘 최신 판으로 돈다(2026-11-09 결정). 세션 생성기만 DNA_VERSION으로 정확한 판을 고정할 수 있다.
 * 예전엔 자리 파일(.dna/pin.json)에 판을 박았다: apply가 그 파일을 걷는다(OLD_PIN_FILE).
 * @intent principle:data.fail-loudly@1 rule:dna.abstract-first@1
 */
import { DNA_PACKAGE, FORMER_PRODUCT, PRODUCT, PRODUCT_SINCE } from "../../contracts/dna-package";
import { ORG } from "../../contracts/org";
import { PLACE_DIR, PLACE_MARKER } from "../../contracts/place";
import { packageName } from "../../packages";

/** 예전 박은 판 파일(걷는다) */
export const OLD_PIN_FILE = ".dna/pin.json";
/** 실행기 파일: 커밋하는 유일한 dna 파일이라 자리 표시(contracts/place)와 같다 */
export const LAUNCHER_FILE = PLACE_MARKER;
/**
 * 세울 때 만드는 실행기 사본(커밋하지 않는다): 훅은 이것을 부른다. 커밋한 실행기는 그 가지의 판이라, 옛 가지 일터의 시작 훅이
 * 옛 실행기로 prepare를 옛 소스에 넘겨 세션 입구를 옛 판·commit 없이 다시 지었다(2026-11-18 monitor deploy/dna-copies-stale 두 번째, 대화 134badf3a665f448924d).
 * 사본은 세션을 띄울 때마다 받은 꾸러미가 다시 지으니 늘 그 꾸러미의 실행기다
 */
export const SESSION_LAUNCHER_FILE = `${PLACE_DIR}/dna/launch.mjs`; // 훅 이름(hookIdOf)이 커밋한 실행기 때와 같은 dna.prepare가 되는 자리
/** 제품 이름의 꾸러미(<범위>/<제품>): 선언이 가져오는 이름이고, 받는 이름을 따로 두지 않은 조직은 이것을 받는다 */
const PRODUCT_PACKAGE: string | null = ORG.registry ? packageName({ scope: ORG.registry.scope, product: PRODUCT }) : null;
/**
 * 실행기가 받는 꾸러미(비공개 레지스트리): 조직 값의 받는 이름(registry.launch)이 있으면 그것, 없으면 <범위>/<제품>.
 * 레지스트리가 없는 조직은 받지 않으니 틀 자신의 이름(받은 꾸러미 폴더의 이름을 맞춰 보는 데만 쓴다).
 * 받는 이름을 따로 두는 까닭: 제품 이름(<범위>/<제품>)은 공개 트리로 낼 이름이라, 조직 값을 실은 꾸러미는 다른 이름으로 받는다(조정 대화 eea21ff6cffb11cbcfe2 차례 9·11)
 */
export const LAUNCH_PACKAGE: string = ORG.registry?.launch?.name ?? PRODUCT_PACKAGE ?? DNA_PACKAGE;
/**
 * 선언(<제품>.config.ts)이 가져오는 이름과 저장소 package.json에 거는 이름: 범위와 제품 이름 값에서 짓는다(레지스트리가 없는 조직은 제품 이름 그대로).
 * 받는 이름이 따로 있어도 이 이름은 그대로다: package.json이 이 이름을 받는 꾸러미의 별칭으로 건다(PINNED_DEPENDENCIES).
 * 범위를 바꾸면 새 판 받기가 선언의 가져오기 줄을 같은 길로 다시 옮긴다(update의 moveDeclaration).
 * 이름은 되돌리지 않고 앞으로 고친다: 0.430.0부터 실행기는 새 이름의 판 목록만 읽어, 이름을 되돌리면 깔린 저장소의 판이 멈춘다
 */
export const DECLARATION_IMPORT: string = PRODUCT_PACKAGE ?? PRODUCT;
/** 옛 제품 이름으로 낸 같은 꾸러미(겹쳐 내는 동안만): 깔린 자리·받은 꾸러미 폴더의 이름이 이것이어도 받는다 */
// @until 2026-12-31 옛 이름 받기(FORMER_LAUNCH_PACKAGE, PINNED_DEPENDENCIES의 옛 이름 칸)를 걷는다(contracts/dna-package의 FORMER_PRODUCT와 함께)
export const FORMER_LAUNCH_PACKAGE: string | null = ORG.registry && FORMER_PRODUCT ? packageName({ scope: ORG.registry.scope, product: FORMER_PRODUCT }) : null;
/**
 * 옛 판을 받는 이름들(판 차례대로): 고정한 판이 since보다 앞이면 그때 내던 이름으로 받는다(레지스트리에 난 사실이라 겹쳐 내기를 걷어도 남긴다). 이름을 바꾼 적이 없으면 비었다.
 * 제품 이름 바꾸기(dna → neuron, dna-package.json since)와 받는 이름 떼기(registry.launch.since) 둘이다
 * (2026-11-22 깔린 저장소: 0.430.0 실행기가 DNA_VERSION=0.416.0을 받아 난 적 없는 새 이름의 0.416.0을 받으려 했다, 대화 093e48122cf9ce5c4602)
 */
export const LAUNCH_BEFORE: readonly { readonly version: string; readonly name: string }[] = [
  ...(ORG.registry && FORMER_PRODUCT && PRODUCT_SINCE ? [{ version: PRODUCT_SINCE, name: packageName({ scope: ORG.registry.scope, product: FORMER_PRODUCT }) }] : []),
  ...(ORG.registry?.launch && PRODUCT_PACKAGE ? [{ version: ORG.registry.launch.since, name: PRODUCT_PACKAGE }] : []),
];
/**
 * 받은 꾸러미 안의 명령 입구(새 것 먼저): `bin/<제품>.mjs`, 옛 제품 이름이 있으면 `bin/<옛 제품>.mjs`도. 실행기는 꾸러미 폴더에 있는 첫 것을 띄운다:
 * 입구를 옮기기(이름 neuron 3층) 전에 난 판(고정한 옛 판)에는 옛 입구만 있다. 새 판은 옛 입구를 같은 프로세스 넘기기로 둔다(bin/dna.mjs)
 */
// @until 2026-12-31 옛 입구 알아보기를 걷는다(꾸러미의 bin/<옛 제품>.mjs 넘기기와 함께). 옛 입구만 있는 판을 고정한 자리가 남았나 먼저 본다
export const BIN_FILES: readonly string[] = [...new Set([`bin/${PRODUCT}.mjs`, ...(FORMER_PRODUCT ? [`bin/${FORMER_PRODUCT}.mjs`] : [])])];
/** 깔린 dna 꾸러미 자리로 받는 이름(node_modules 이름·받은 꾸러미 폴더의 package.json name): 별칭, 받는 이름, 제품 이름(받는 이름을 떼기 전 판), 옛 이름 */
export const INSTALLED_NAMES: readonly string[] = [...new Set([DNA_PACKAGE, LAUNCH_PACKAGE, ...(PRODUCT_PACKAGE ? [PRODUCT_PACKAGE] : []), ...(FORMER_LAUNCH_PACKAGE ? [FORMER_LAUNCH_PACKAGE] : [])])];
/** 세션 생성기가 dna 판을 고정할 때 주는 환경 변수(정확한 판 X.Y.Z). 없으면 최신 판 */
export const VERSION_ENV = "DNA_VERSION";
/**
 * 새 판을 받을 때 함께 올리는 의존성: package.json에 걸린 이름 → 받는 꾸러미(레지스트리 이름). 이름이 같으면 그대로, 다르면 별칭(npm:<받는 꾸러미>@판)으로 건다.
 * 별칭(선언이 가져오는 이름)은 본 꾸러미(받는 이름이 따로 있으면 그 이름의 별칭), 본 꾸러미·제품 코드가 가져오는 core·tools는 제 이름. 옛 제품 이름으로 건 것은 새 이름의 별칭으로 바꿔
 * 손으로 쓴 가져오기(옛 이름)가 그대로 돌고 꾸러미는 새 이름에서 받는다(조정 대화 6cd37f173d0708d046e1 차례 34)
 */
export const PINNED_DEPENDENCIES: Readonly<Record<string, string>> = (() => {
  if (!ORG.registry) return { [DNA_PACKAGE]: DNA_PACKAGE };
  const now = { scope: ORG.registry.scope, product: PRODUCT };
  const named = (product: string) => [packageName({ ...now, product }), packageName({ ...now, product }, "core"), packageName({ ...now, product }, "tools")] as const;
  const [root, core, tools] = named(PRODUCT);
  const former = FORMER_PRODUCT ? named(FORMER_PRODUCT) : null;
  return { [DNA_PACKAGE]: LAUNCH_PACKAGE, [root]: LAUNCH_PACKAGE, [core]: core, [tools]: tools, ...(former ? { [former[0]]: LAUNCH_PACKAGE, [former[1]]: core, [former[2]]: tools } : {}) };
})();

export const PIN_VERSION = /^\d+\.\d+\.\d+(-[\w.]+)?$/;

/**
 * 이미 깔린 dna 꾸러미 자리(절대 경로, 명령 입구 BIN_FILES가 든 폴더): 있으면 실행기가 레지스트리에 가지 않고 그것을 띄운다.
 * 세션을 띄우는 쪽(자리)이 준비 때 판을 받아 깔고, 세션 env에서 받기 토큰을 뺄 수 있게 한다(전화 대화 6b030d757eaf28ccc22b, 2026-11-13)
 */
export const PACKAGE_DIR_ENV = "DNA_PACKAGE_DIR";

/** 고정한 판 읽기(DNA_VERSION 값): 없으면 최신 판(version 없음), 판 모양이 아니면 짐작하지 않고 까닭을 돌려준다 */
export function readVersion(value: string | undefined): { version?: string } | { error: string } {
  const v = value?.trim();
  if (!v) return {};
  return PIN_VERSION.test(v) ? { version: v } : { error: `DNA_VERSION(${v})이 판(X.Y.Z)이 아니에요` };
}

/**
 * 판을 받을 꾸러미 이름(순수, 실행기·클라우드 입구가 옮겨 싣는다): 고정한 판이 이름을 바꾸기 전 판이면 그때 이름(before는 판 차례대로, 처음으로 그 판보다 앞인 것), 아니면(최신 판 포함) 지금 이름.
 * 판은 X.Y.Z 숫자로 견준다(뒤붙이 -…는 같은 X.Y.Z로 본다: 이름을 바꾼 판의 미리 판은 새 이름으로 낸다)
 */
export function launchPackageOf(version: string | undefined, now: string, before: readonly { readonly version: string; readonly name: string }[]): string {
  if (!version) return now;
  const nums = (v: string) => v.replace(/-.*$/, "").split(".").map(Number);
  const older = (a: string, b: string) => { const [x, y] = [nums(a), nums(b)]; for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false; };
  for (const b of before) if (older(version, b.version)) return b.name;
  return now;
}

/** dna 꾸러미 자신의 package.json에서 판: 읽지 못하면 null */
export function manifestVersion(text: string | null): string | null {
  try { const v = (JSON.parse(text ?? "") as { version?: unknown }).version; return typeof v === "string" && PIN_VERSION.test(v) ? v : null; } catch { return null; }
}

/**
 * 올릴 때 꾸러미 package.json에 싣는 지어진 커밋의 칸(CI가 `npm pkg set`으로 쓴다). 그 꾸러미로 도는 세션이 session.started의 commit으로 내고,
 * monitor가 main과 견줘 돌고 있는 커밋이 밀렸는지 본다(전화 대화 9d20dcd1c54b4bf7e913 차례 6)
 */
export const BUILT_COMMIT_FIELD = "builtCommit";
/** 커밋을 모를 때 내는 값(소스에서 돌거나 칸이 없는 옛 꾸러미): 짐작하지 않는다 */
export const UNKNOWN_COMMIT = "unknown";
export const COMMIT_SHA = /^[0-9a-f]{40}$/;

/** dna 꾸러미 자신의 package.json에서 지어진 커밋(sha 40자): 없거나 모양이 아니면 unknown */
export function builtCommitOf(text: string | null): string {
  try { const v = (JSON.parse(text ?? "") as Record<string, unknown>)[BUILT_COMMIT_FIELD]; return typeof v === "string" && COMMIT_SHA.test(v) ? v : UNKNOWN_COMMIT; } catch { return UNKNOWN_COMMIT; }
}

/**
 * 꾸러미가 아니라 저장소 소스에서 도나: 저장소의 package.json에만 `private: true`가 있고, CI가 올릴 때 지운다(ci.yml release 일의 `npm pkg delete private`).
 * 커밋을 모르는 것(UNKNOWN_COMMIT)으로 가르지 않는다: 올린 꾸러미에서 커밋 칸이 빠진 결함까지 소스로 읽으면 밀림 점검이 그 고장을 못 본다
 */
export function runsFromSource(text: string | null): boolean {
  try { return (JSON.parse(text ?? "") as { private?: unknown }).private === true; } catch { return false; }
}

/** 의존성 적은 모양에서 판: "npm:@org/dna@0.1.2", "0.1.2"는 판, 범위(^·~)·태그·주소는 null(정확히 고정하지 않은 것) */
export function exactVersionOf(spec: string): string | null {
  const v = /^npm:(?:@[^@/]+\/)?[^@/]+@(.+)$/.exec(spec)?.[1] ?? spec;
  return PIN_VERSION.test(v) ? v : null;
}
