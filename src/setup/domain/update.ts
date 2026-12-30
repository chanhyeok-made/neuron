/**
 * neuron 판 맞추기(순수): 쓰는 저장소가 스스로 최신 판에 맞춘다(pull). neuron은 누가 자기를 쓰는지 모른다.
 * CI·세션은 늘 최신 판으로 돌고(0.192.0), 판은 레지스트리의 판 목록이 사실이다. package.json에 건 neuron 꾸러미("<별칭>": "npm:@org/dna@<판>" 등)는 맞출 때 최신 판으로 정확히 올린다
 */

import { ORG } from "../../contracts/org";
import { DECLARATION_IMPORT, LAUNCH_PACKAGE, PACKAGE_DIR_SHOWN, PINNED_DEPENDENCIES } from "./pin";

import { PRODUCT } from "../../contracts/neuron-package";

/** package.json에 neuron 꾸러미를 건 이름(앞이 먼저): 선언이 가져오는 이름. 스크립트에 옮기는 함수(staleNeuron·missingNeuron)가 부르니 같은 파일의 이름으로 두고 embedValues로 싣는다 */
export const NEURON_NAMES: readonly string[] = [DECLARATION_IMPORT];
/** neuron 꾸러미가 사는 GitHub 저장소(판 태그·변경 내역) */
export const NEURON_REPO: string | null = ORG.repo ?? null;
/**
 * neuron 꾸러미를 받는 비공개 npm 레지스트리: 주소와 토큰 이름의 정본은 조직 값(contracts/org.json registry)이다(레지스트리를 옮기면 그 값만 바꿔 새 판으로 퍼뜨린다).
 * 토큰은 읽기 전용이고 환경 변수로만 준다(CI 비밀·세션 환경 변수). 없으면 npm이 선택 의존 neuron을 건너뛴다
 */
export type NeuronRegistry = { readonly name: string; readonly scope: string; readonly url: string; readonly tokenEnv: string };
/** 레지스트리가 없는 조직(조직 값에 registry가 없다)은 null: 받은 꾸러미 폴더(NEURON_PACKAGE_DIR)로만 돈다(contracts/org-shape) */
export const NEURON_REGISTRY: NeuronRegistry | null = ORG.registry ? { name: LAUNCH_PACKAGE, scope: ORG.registry.scope, url: ORG.registry.url, tokenEnv: ORG.registry.tokenEnv } : null;
/** 레지스트리가 없는 조직에서 레지스트리가 있어야 하는 일(판 목록 읽기, 꾸러미로 걸기·올리기)을 부르면 짐작하지 않고 멈추는 글 */
export const NO_REGISTRY = `이 조직은 ${PRODUCT} 꾸러미 레지스트리가 없어요(조직 값에 registry가 없어요): 받은 꾸러미 폴더를 ${PACKAGE_DIR_SHOWN}로 주고 돌려요. 판을 올리려면 그 폴더를 새 판으로 바꿔요`;

/** 저장소 .npmrc에 neuron이 두는 구간(그 밖의 줄은 그대로 둔다). 토큰은 ${…}: 없으면 npm이 글자 그대로 보내 401이고, 선택 의존 neuron만 건너뛴다(npm 10은 ${…?}를 풀지 않고 글자 그대로 보냈다, 2026-11-04 v0.50.0 올리기 401) */
export const NPMRC_BEGIN = "# dna:registry";
export const NPMRC_END = "# dna:registry end";
/** 있는 구간을 알아보는 표시 둘(쓰는 것은 앞의 NPMRC_BEGIN·END 하나, domain/text의 구간 표시와 같은 까닭) */
const NPMRC_MARKS = [[NPMRC_BEGIN, NPMRC_END], ["# neuron:registry", "# neuron:registry end"]] as const;
export function npmrcBlock(): string | null {
  if (!NEURON_REGISTRY) return null;
  const host = NEURON_REGISTRY.url.replace(/^https?:/, "");
  return [
    `${NPMRC_BEGIN} (${PRODUCT}이 만든다: 비공개 ${PRODUCT} 꾸러미를 받는 곳. 읽기 토큰은 환경 변수 ${NEURON_REGISTRY.tokenEnv})`,
    `${NEURON_REGISTRY.scope}:registry=${NEURON_REGISTRY.url}`,
    `${host}:_authToken=\${${NEURON_REGISTRY.tokenEnv}}`,
    NPMRC_END,
  ].join("\n");
}
/** .npmrc에 neuron 구간을 넣거나 바꾼다(다른 줄은 그대로). 레지스트리가 없는 조직이면 구간을 걷는다(없는 파일은 부르는 쪽이 만들지 않는다: neuron 모듈의 onlyIfExists) */
export function withNpmrc(current: string | null): string {
  const block = npmrcBlock();
  const now = current ?? "";
  const lines = now.split("\n");
  const at = NPMRC_MARKS.map(([begin, end]) => ({ b: lines.findIndex((l) => l.startsWith(begin) && l !== end), e: lines.indexOf(end) }));
  const { b, e } = at.find((x) => x.b >= 0 && x.e > x.b) ?? at[0]!;
  if (block === null) {
    return b >= 0 && e > b ? [...lines.slice(0, b), ...lines.slice(e + 1)].join("\n") : now;
  }
  if (b >= 0 && e > b) return [...lines.slice(0, b), block, ...lines.slice(e + 1)].join("\n");
  return now.trim() ? `${now.replace(/\n*$/, "")}\n${block}\n` : `${block}\n`;
}
const FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;
export type PinField = (typeof FIELDS)[number];
export type Version = readonly [number, number, number];

export const versionOf = (tag: string): Version | null => {
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** package.json이 neuron을 어느 칸에든(판 태그가 아니어도) 걸었나 */
export const hasNeuron = (packageJson: string) => { const p = JSON.parse(packageJson) as Partial<Record<PinField, Record<string, string>>>; return FIELDS.some((f) => NEURON_NAMES.some((n) => p[f]?.[n] !== undefined)); };

/**
 * 이 기기에 깔린 neuron이 기본 가지가 건 판보다 낮은가(순수, 세션 시작 훅에 옮겨 쓴다: 스스로 완결). 둘 중 하나라도 판으로 못 읽으면 null(알릴 것이 없다).
 * 2026-11-06 한 소비 저장소: Mac 클론이 이미 합친 init 가지(0.74.0)에 머물러, 기본 가지는 0.97.0인데 키 파일 길(0.83.0)이 없어 401로 막혔다. 새 판 받기는 기본 가지만 올린다
 */
export function staleNeuron(installed: string | null, pinnedPackageJson: string | null): { have: string; want: string } | null {
  const ver = (t: unknown): [number, number, number] | null => { const m = /(\d+)\.(\d+)\.(\d+)/.exec(typeof t === "string" ? t : ""); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
  let spec: unknown;
  try { const p = JSON.parse(pinnedPackageJson ?? "") as Record<string, Record<string, unknown> | undefined>; spec = NEURON_NAMES.flatMap((n) => ["dependencies", "devDependencies", "optionalDependencies"].map((f) => p[f]?.[n])).find((x) => typeof x === "string"); } catch { return null; }
  const a = ver(installed), b = ver(spec);
  if (!a || !b) return null;
  const lower = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return lower < 0 ? { have: a.join("."), want: b.join(".") } : null;
}

/**
 * 이 저장소가 neuron 꾸러미를 걸었는데 이 기기에 깔리지 않았으면 건 판(순수). 클라우드 스레드는 설정 스크립트가 npm ci를 하지 않으면 node_modules가 없어
 * npx dna(apply·check·feedback)가 조용히 안 돌았다(2026-11-06 한 소비 저장소 제보 3451bbec). 깔렸거나 걸지 않았으면 null. 훅 스크립트에 실리므로 바깥 것을 쓰지 않는다
 */
export function missingNeuron(installed: string | null, packageJson: string | null): string | null {
  if (installed) return null;
  try {
    const p = JSON.parse(packageJson ?? "") as Record<string, Record<string, unknown> | undefined>;
    const spec = NEURON_NAMES.flatMap((n) => ["dependencies", "devDependencies", "optionalDependencies"].map((f) => p[f]?.[n])).find((x) => typeof x === "string") as string | undefined;
    return spec ? (/(\d+\.\d+\.\d+)/.exec(spec)?.[1] ?? spec) : null;
  } catch {
    return null;
  }
}

/** 받는 꾸러미의 이름이 거는 이름과 다를 때 거는 모양(별칭). 판은 정확히 고정한다 */
export const specOf = (tag: string) => {
  if (!NEURON_REGISTRY) throw new Error(NO_REGISTRY);
  return `npm:${NEURON_REGISTRY.name}@${tag.replace(/^v/, "")}`;
};

/** npm install이 그 칸에 다시 적게 하는 깃발 */
export const saveFlag = (f: PinField) => (f === "devDependencies" ? "--save-dev" : f === "optionalDependencies" ? "--save-optional" : "--save-prod");
/**
 * 선택 의존을 깐 뒤 lock을 package.json에서 다시 쓰는 npm 인자. npm(11.x)의 install --save-optional은 package.json에는 optionalDependencies에만 적고
 * lock 맨 위(packages[""])에는 dependencies에도 적어 둘이 다른 말을 했다(2026-12-15 한 소비 저장소의 새 판 받기 PR, 조정 대화 e3f41b55774de24b76a3).
 * lock만 다시 쓰면(--package-lock-only) 맨 위가 package.json과 같아진다. 고친 npm이 나오면 이 걸음은 아무것도 바꾸지 않는다
 */
export const LOCK_RESYNC = ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"];
/** 깐 인자 가운데 선택 의존이 있으면 LOCK_RESYNC가 필요하다 */
export const needsLockResync = (installs: readonly (readonly string[])[]) => installs.some((a) => a.includes(saveFlag("optionalDependencies")));
/** 판을 범위(^) 없이 정확히 적게 하는 깃발: 고정한 판이 사실이다 */
export const EXACT = "--save-exact";
/**
 * 맞출 때 package.json에서 최신 판으로 함께 올릴 neuron 꾸러미(칸마다 npm install 인자 하나). PINNED_DEPENDENCIES만,
 * 자리의 원본(file:·link:·workspace:)은 빼고. 판은 정확히 고정하고, 받는 꾸러미와 이름이 다르면(받는 이름을 따로 둔 조직) 그 이름의 별칭으로 건다
 */
export function installsOf(packageJson: string | null, tag: string): string[][] {
  if (packageJson === null) return [];
  const p = JSON.parse(packageJson) as Partial<Record<PinField, Record<string, string>>>;
  const v = tag.replace(/^v/, "");
  const local = (spec: string) => /^(file|link|workspace):/.test(spec);
  return FIELDS.flatMap((f) => {
    const names = Object.keys(PINNED_DEPENDENCIES).filter((n) => typeof p[f]?.[n] === "string" && !local(p[f]![n]!));
    return names.length ? [[saveFlag(f), EXACT, ...names.map((n) => (PINNED_DEPENDENCIES[n] === n ? `${n}@${v}` : `${n}@npm:${PINNED_DEPENDENCIES[n]}@${v}`))]] : [];
  });
}

