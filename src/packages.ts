/**
 * 꾸러미 표(순수, 한 곳): 저장소의 폴더가 어느 꾸러미에 드나, 꾸러미끼리 무엇을 가져와도 되나, 따로 내는 꾸러미의 모양.
 * 층 검사(layers.test.ts)가 경계를 막고, 내기(release.ts)가 같은 표로 꾸러미를 고른다: 막는 것과 내는 것이 같은 표에서 나온다.
 * 꾸러미 이름은 표에 적지 않는다: 부르는 쪽이 준 범위와 제품 이름에서 짓는다(packageName: `<범위>/<제품>`, `<범위>/<제품>-<꾸러미>`).
 * directory: 주인 지도의 읽는 계약과 판정·찾기(따로 선 명령 neuron-owner, 기계 사본을 묶어 싣는다). core: 계약·순수 판정(입출력 없음). tools: 제품 코드가 가져다 쓰는 것(제보 보내기, 플랫폼 도구). floor: 검사 바닥(따로 선 명령 neuron-floor). cli: 나머지(명령·어댑터·세우기).
 * 의존 방향은 cli → tools → core → directory, cli → floor → core(floor는 core의 글롭·맡는 길 판정만 쓴다). directory는 아무 꾸러미도 가져오지 않는다. neuron 꾸러미(= cli)는 선언의 입구(".")와 틀의 문(./frame, 노드 없는 재기 몫 ./frame/eval)만 내보낸다(CLI_EXPORTS): 옛 속 경로(./intent·./feedback)는 이식한 저장소가 옮긴 뒤 v0.133.0에서 지웠다(도식 7d-3).
 * 꾸러미마다 내보내는 경로는 이 표 한 곳에 둔다(본 꾸러미의 package.json에서 빌리지 않는다).
 * 따로 내는 꾸러미는 가져오는 꾸러미의 파일을 함께 싣는다(상대 경로가 그대로 맞게, 제품이 transpilePackages에 하나만 적게).
 * 설계: 도식 "dna 프로젝트와 바인딩" 순서 7a·7b
 * @intent rule:neuron.abstract-first@1 rule:neuron.source-copy@1
 */

/**
 * 본 꾸러미(cli)가 내보내는 경로: 선언의 입구(층 표가 둔 문의 defineConfig, src/index.ts, 0.442.0), 틀의 문(0.390.0), 그 문의 노드 없는 재기 묶음 몫(0.409.0).
 * 꾸러미 이름에 붙는 이 속 경로는 살아 있는 길이라 옛 모양 세기(setup/domain/legacy.ts)가 세지 않는다. package.json의 exports가 이와 같은지는 release.test.ts가 막는다.
 */
export const CLI_EXPORTS = { ".": "./src/index.ts", "./frame": "./src/frame.ts", "./frame/eval": "./src/evals/frame.ts" } as const satisfies Readonly<Record<string, `./src/${string}`>>;

/**
 * 틀 꾸러미(공개로 낼 것): 본 꾸러미(cli)의 원본에서 얹은 층(층 표 src/<층>/frame.json의 parts)을 뺀 것과, 틀의 문 두 길(CLI_EXPORTS의 ./frame·./frame/eval).
 * 선언의 입구(".")는 내보내지 않는다: 다른 조립은 제 입구에서 ./frame의 runCli·defineConfigWith를 부른다.
 * 본 꾸러미는 그대로 두어(이식한 저장소가 받는 이름·길이 같다) 이 꾸러미는 함께 나가기만 한다. 조직 값·열쇠가 실리지 않는 것은 얹은 층의 시험이 지킨다(틀은 조직 값을 모른다)
 */
export const FRAME_PACKAGE = {
  id: "frame", description: "틀: 끼울 자리의 계약과 틀의 문(runCli·openDoor·defineConfigWith). 조직 값·조립 없이",
  exports: { "./frame": CLI_EXPORTS["./frame"], "./frame/eval": CLI_EXPORTS["./frame/eval"] },
  /** 타입만 내는 길(노드 없는 재기 묶음이 모양만 가져간다): 묶은 파일은 비어 있다 */
  typesOnly: ["./frame/eval"],
} as const;

export type PackageId = "directory" | "core" | "tools" | "floor" | "cli";

/**
 * 따로 내는 꾸러미: 이 꾸러미 몫의 폴더(src 아래), 함께 싣는 꾸러미, 내보내는 경로, 명령(bin, 선택: 꼬리 → 입구. 명령 이름은 `<제품>-<꼬리>`로 낼 때 짓는다, commandName).
 * 내보내는 경로가 없는 꾸러미(명령만 내는 꾸러미)는 원본을 싣지 않고 묶은 명령(dist/bin)만 싣는다: 가져다 쓸 길이 없으니 원본·타입이 필요 없고, 묶은 파일 하나가 혼자 돈다
 */
export const SUBPACKAGES = {
  directory: {
    // 주인 지도: neuron 안에 있지만 따로 선 단위(조정 대화 0e54c8aea1cfe5dc32f5 차례 1). neuron을 깔지 않은 곳이 이 꾸러미 하나로 `neuron-owner <말> [--json]`을 부르고,
    // 가져다 쓰는 쪽은 읽는 계약(contract.ts: 모양·판·parseProductsJson)과 찾기를 "./directory"로 가져온다. 명령은 묶을 때 그 판의 기계 사본을 함께 싣는다
    description: "주인 지도: 제품마다 주인 하나를 적은 표의 읽는 계약과 주인 찾기 명령. 본 꾸러미 없이", folders: ["directory"], with: [],
    exports: { "./directory": "./src/directory/index.ts" }, bin: { owner: "./src/directory/bin.ts" },
  },
  core: {
    description: "틀의 계약과 순수 판정(입출력 없음)", folders: ["contracts", "intent", "session/domain", "metrics/domain"], with: ["directory"],
    exports: { "./intent": "./src/intent/index.ts", "./contracts/tool": "./src/contracts/tool.ts", "./contracts/permissions": "./src/contracts/permissions.ts", "./contracts/owns": "./src/contracts/owns.ts" },
  },
  tools: {
    // source: 원천 어댑터(기본 원천 HTTP). 제보 보내기(feedback/http)가 그 위에 서서 함께 싣는다
    description: "제품 코드가 가져다 쓰는 도구(제보 보내기, 플랫폼 도구). 본 꾸러미 없이", folders: ["feedback", "tools", "source"], with: ["core", "directory"],
    exports: { "./tools/asc": "./src/tools/asc/index.ts", "./tools/asc/http": "./src/tools/asc/adapters/http.ts", "./feedback": "./src/feedback/index.ts", "./feedback/http": "./src/feedback/adapters/http.ts" },
  },
  floor: {
    // 검사 바닥: neuron 안에 있지만 따로 선 단위(조정 대화 12572f49e544c7dd7e87 차례 2). neuron을 깔지 않은 저장소가 이 꾸러미 하나로 `neuron-floor`를 부른다(선언은 floor.json)
    description: "검사 바닥: 바뀐 경로로 검사를 고르고, 세는 검사는 기준 판보다 늘 때만 막는 문 하나(선언 floor.json). 본 꾸러미 없이", folders: ["floor"], with: [],
    exports: {}, bin: { floor: "./src/floor/bin.ts" },
  },
} as const satisfies Record<Exclude<PackageId, "cli">, { description: string; folders: readonly string[]; with: readonly Exclude<PackageId, "cli">[]; exports: Readonly<Record<string, `./src/${string}`>>; bin?: Readonly<Record<string, `./src/${string}`>> }>;

type SubId = keyof typeof SUBPACKAGES;
/** 꾸러미가 내는 명령: 꼬리(owner·floor) → 원본 입구 */
export const subpackageBins = (id: SubId): Readonly<Record<string, string>> => (SUBPACKAGES[id] as { bin?: Readonly<Record<string, string>> }).bin ?? {};

/** 꾸러미 이름을 짓는 값: 범위(@이름, 조직 값 registry.scope)와 제품 이름(틀 자신의 이름 contracts/neuron-package). 부르는 쪽이 준다(꾸러미 표는 조직도 제 이름도 모른다) */
export type Naming = { readonly scope: string; readonly product: string };

/**
 * 꾸러미 이름: 꾸러미가 없으면 본 꾸러미(`<범위>/<제품>`, 깔면 바로 도는 것), 있으면 `<범위>/<제품>-<꾸러미>`({ "@org", "p" }, "core") → "@org/p-core").
 * 틀만 든 꾸러미는 어느 범위에서든 `<제품>-frame`이다(조정 대화 6cd37f173d0708d046e1 차례 34)
 */
export const packageName = (n: Naming, id?: keyof typeof SUBPACKAGES | typeof FRAME_PACKAGE.id): string => `${n.scope}/${id ? unscopedName(n.product, id) : n.product}`;
/** 범위 없는 따로 내는 꾸러미 이름: ("p", "tools") → "p-tools"(선언의 사본 이름 "<꾸러미>/<경로>"가 이것을 쓴다) */
export const unscopedName = (product: string, id: keyof typeof SUBPACKAGES | typeof FRAME_PACKAGE.id): string => `${product}-${id}`;

/** 꾸러미마다 가져와도 되는 꾸러미 */
export const PACKAGE_MAY: Record<PackageId, readonly PackageId[]> = { directory: ["directory"], core: ["core", "directory"], tools: ["core", "directory", "tools"], floor: ["core", "floor"], cli: ["core", "directory", "tools", "floor", "cli"] };

/** src 아래 경로(a/b.ts, 폴더를 가져오는 a도)가 드는 꾸러미 */
export function packageOf(rel: string): PackageId {
  const inside = (folders: readonly string[]) => folders.some((f) => rel === f || rel === `${f}.ts` || rel.startsWith(`${f}/`));
  if (inside(SUBPACKAGES.directory.folders)) return "directory";
  if (inside(SUBPACKAGES.core.folders)) return "core";
  if (inside(SUBPACKAGES.tools.folders)) return "tools";
  if (inside(SUBPACKAGES.floor.folders)) return "floor";
  return "cli";
}

/** 따로 내는 꾸러미가 내보내는 경로: 함께 싣는 꾸러미의 것과 제 것(이름이 같은 길로 가져와지게) */
export function subpackageExports(id: keyof typeof SUBPACKAGES): Record<string, string> {
  const p = SUBPACKAGES[id];
  return Object.assign({}, ...p.with.map((w) => SUBPACKAGES[w].exports), p.exports);
}

/** 내보내는 경로 하나를 맨 node가 읽게 묶은 파일(dist 아래 .mjs). "./intent" → "./dist/intent.mjs" */
export function bundleOf(exportPath: string): `./dist/${string}.mjs` {
  return `./dist/${exportPath.replace(/^\.\//, "")}.mjs`;
}

/** 명령 이름: 제품 이름과 꼬리에서 짓는다("p", "floor" → "p-floor"). 이름을 바꾼 판은 옛 이름으로도 내니(CI publish) 옛 꾸러미는 옛 명령 이름을 그대로 낸다 */
export const commandName = (product: string, tail: string): string => `${product}-${tail}`;

/** 명령 하나를 묶은 파일: "p-floor" → "./dist/bin/p-floor.mjs" */
export const binBundleOf = (name: string): `./dist/bin/${string}.mjs` => `./dist/bin/${name}.mjs`;

/** 따로 내는 꾸러미가 판을 낼 때 묶는 것: 내보내는 경로마다 원본(.ts) → 묶은 파일(.mjs), 명령마다 원본 → 묶은 명령(bin: 첫 줄에 #!) */
export function subpackageBundles(id: keyof typeof SUBPACKAGES, product: string): { entry: string; out: string; bin?: string }[] {
  return [
    ...Object.entries(subpackageExports(id)).map(([path, entry]) => ({ entry, out: bundleOf(path) })),
    ...Object.entries(subpackageBins(id)).map(([tail, entry]) => ({ entry, out: binBundleOf(commandName(product, tail)), bin: commandName(product, tail) })),
  ];
}

/**
 * 따로 내는 꾸러미의 package.json: 판·엔진·라이선스는 본 꾸러미와 같고(라이선스 이름은 본 꾸러미 package.json의 license 한 곳), 내보내기는 꾸러미 표에서.
 * 내보내는 경로마다 types는 원본(.ts), default는 묶은 .mjs: 맨 node(tsx 없이, node 22부터)도 가져오고(node_modules 아래 .ts는 node가 타입을 벗기지 않는다), 타입은 원본에서 본다
 * (2026-11-14 대화 66d5a2fe 차례 6·8: CI 문이 맨 node, 인프라 주인의 문지기도 .mjs)
 */
export function subpackageManifest(id: keyof typeof SUBPACKAGES, base: { version: string; engines?: unknown; license?: string }, naming: Naming) {
  const p = SUBPACKAGES[id];
  const exportsOf = Object.fromEntries(Object.entries(subpackageExports(id)).map(([path, entry]) => [path, { types: entry, default: bundleOf(path) }]));
  const bins = Object.fromEntries(Object.keys(subpackageBins(id)).map((tail) => [commandName(naming.product, tail), binBundleOf(commandName(naming.product, tail))]));
  const binOnly = !Object.keys(exportsOf).length;
  return {
    name: packageName(naming, id), version: base.version, description: p.description, type: "module", exports: exportsOf, ...(Object.keys(bins).length ? { bin: bins } : {}),
    files: binOnly ? ["dist"] : ["src", "dist", "!src/**/*.test.ts"], ...(base.engines ? { engines: base.engines } : {}), ...(base.license ? { license: base.license } : {}),
  };
}

/**
 * 따로 내는 꾸러미에 싣는 src 아래 파일(시험 빼고): 이 꾸러미와 함께 싣는 꾸러미의 것. 얹은 층의 칸(isLayer: 예를 들어 core의 contracts 폴더에 놓인 조직 값 파일)은 틀 꾸러미처럼 싣지 않는다.
 * 명령의 입구(bin 원본)는 싣지 않는다: 명령은 묶은 파일(dist/bin)로만 나가고, 입구는 꾸러미 밖(예: 묶을 때 싣는 기계 사본)을 가져올 수 있다
 */
export function subpackageFiles(id: keyof typeof SUBPACKAGES, all: readonly string[], isLayer: (repoPath: string) => boolean = () => false): string[] {
  if (!Object.keys(subpackageExports(id)).length) return []; // 명령만 내는 꾸러미: 묶은 명령만 싣는다
  const carried = new Set<PackageId>([id, ...SUBPACKAGES[id].with]);
  return frameFiles(all, isLayer).filter((f) => carried.has(packageOf(f)));
}

/** 틀 꾸러미가 내보내는 경로마다 묶는 것(원본 → dist/*.mjs) */
export const frameBundles = (): { entry: string; out: string }[] => Object.entries(FRAME_PACKAGE.exports).map(([path, entry]) => ({ entry, out: bundleOf(path) }));

/** 틀 꾸러미의 package.json: 따로 내는 꾸러미와 같은 꼴(판·엔진·라이선스는 본 꾸러미, 내보내는 경로마다 types는 원본·default는 묶은 .mjs) */
export function frameManifest(base: { version: string; engines?: unknown; license?: string }, naming: Naming) {
  const exportsOf = Object.fromEntries(Object.entries(FRAME_PACKAGE.exports).map(([path, entry]) => [path, { types: entry, default: bundleOf(path) }]));
  return {
    name: packageName(naming, FRAME_PACKAGE.id), version: base.version, description: FRAME_PACKAGE.description, type: "module", exports: exportsOf,
    files: ["src", "dist", "!src/**/*.test.ts"], ...(base.engines ? { engines: base.engines } : {}), ...(base.license ? { license: base.license } : {}),
  };
}

/**
 * 틀 꾸러미에 싣는 src 아래 파일: 모든 꾸러미 몫(시험·시험 받침·명령 입구 빼고)에서 얹은 층의 칸(isLayer, 저장소 뿌리 기준 경로를 받는다)을 뺀 것.
 * 얹은 층이 어디인지는 부르는 쪽이 층 표에서 준다(이 표는 층을 모른다)
 */
export function frameFiles(all: readonly string[], isLayer: (repoPath: string) => boolean): string[] {
  const bins = new Set((Object.keys(SUBPACKAGES) as SubId[]).flatMap((s) => Object.values(subpackageBins(s)).map((e) => e.replace(/^\.\/src\//, ""))));
  return all.filter((f) => (f.endsWith(".ts") || f.endsWith(".json")) && !f.endsWith(".test.ts") && !f.includes("__fixtures__") && !bins.has(f) && !isLayer(`src/${f}`)).sort();
}
