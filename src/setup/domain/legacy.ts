/**
 * 옛 모양 세기(순수): 제품 코드가 아직 cli 꾸러미(neuron 꾸러미의 옛 별칭)의 속 경로를 가져오거나, 빌드 설정이 cli 꾸러미를 옮겨 적는 곳.
 * 제품 코드는 손으로 쓴 파일이라 neuron이 고치지 않는다. check가 막고, 저장소가 dna-core·dna-tools로 옮긴다.
 * 이식한 저장소가 옮긴 뒤 v0.133.0에서 cli의 옛 내보내기를 지우고 알림을 막기로 올렸다(2026-11-07 결정: 안정되는 대로 옛 길도 정리한다).
 * CI가 늘 최신 판으로 돌아서(0.192.0) 옛 모양이 남은 자리는 다음 CI부터 막힌다.
 * 본 꾸러미가 지금 내보내는 속 경로(꾸러미 표 CLI_EXPORTS: 틀의 문 frame, 노드 없는 재기 몫 frame/eval)는 살아 있는 길이라 옛 모양이 아니다(대화 165e17cb0c8d66e09a3f 차례 3).
 * 선언 파일(<제품>.config.*)의 neuron 꾸러미 별칭은 옛 모양이 아니다: 선언의 입구이고, 깔지 않은 자리에서는 cli가 돌고 있는 꾸러미로 푼다(bin/alias.mjs).
 * 설계: 도식 "dna 프로젝트와 바인딩" 순서 7d
 * @intent rule:neuron.checks-guard@1 rule:neuron.abstract-first@1
 */
import { NEURON_PACKAGE, PRODUCT } from "../../contracts/neuron-package";
import { DECLARATION_FILES } from "../../contracts/declaration";
import { ORG } from "../../contracts/org";
import { CLI_EXPORTS, packageName, packageOf } from "../../packages";

/** 선언의 neuron 꾸러미 별칭(틀 자신의 꾸러미 이름): 제품 코드가 이 이름의 속 경로를 가져오면 옛 모양이다 */
export const LEGACY_PACKAGE = NEURON_PACKAGE;
const QUOTED = LEGACY_PACKAGE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CODE = /\.(?:[cm]?[jt]sx?)$/;
const SKIP = /(?:^|\/)(?:node_modules|\.dna|\.neuron|dist|build|\.next)\//;
const CONFIG = (path: string) => /^[^.]+\.config\.[cm]?[jt]s$/.test(path.split("/").pop() ?? "") && DECLARATION_FILES.some((f) => f.split(".")[0] === path.split("/").pop()!.split(".")[0]);
const NEXT_CONFIG = /(?:^|\/)next\.config\.[cm]?[jt]s$/;
/** 속 경로 가져오기: from·import()·require 뒤의 따옴표 안 옛 별칭/<속 경로> */
const SUBPATH = new RegExp(`(?:\\bfrom\\s*|\\bimport\\s*\\(\\s*|\\brequire\\s*\\(\\s*)(["'])${QUOTED}\\/([\\w./-]+)\\1`, "g");

/** 본 꾸러미가 지금 내보내는 속 경로(frame·frame/eval): 옛 모양에서 뺀다 */
const LIVE = new Set(Object.keys(CLI_EXPORTS).filter((p) => p !== ".").map((p) => p.slice(2)));

export type LegacyShape = { path: string; kind: "import" | "transpile"; say: string };

/** 옛 속 경로가 옮겨 간 꾸러미 이름: intent·contracts는 <제품>-core, feedback·tools는 <제품>-tools, cli 몫이면 null(옮길 곳 없음) */
export function newHomeOf(subpath: string): string | null {
  const id = packageOf(`${subpath}/index.ts`);
  return id === "cli" || !ORG.registry ? null : packageName({ scope: ORG.registry.scope, product: PRODUCT }, id);
}

/** 파일 하나의 옛 모양 */
export function legacyIn(path: string, text: string): LegacyShape[] {
  if (SKIP.test(path) || CONFIG(path) || !CODE.test(path)) return [];
  const imports = [...new Set([...text.matchAll(SUBPATH)].map((m) => m[2]!))].filter((sub) => !LIVE.has(sub)).map((sub): LegacyShape => {
    const home = newHomeOf(sub);
    return { path, kind: "import", say: home ? `${path}가 ${LEGACY_PACKAGE}/${sub}를 가져와요: ${home}/${sub}로 옮기고 package.json에 ${home}를 박은 판으로 걸어요` : `${path}가 ${LEGACY_PACKAGE}/${sub}를 가져와요: cli 몫이라 제품 코드가 쓸 길이 아니에요. ${PRODUCT} 제보함에 쓰임새를 알려요` };
  });
  const transpile = NEXT_CONFIG.test(path) && ORG.registry && new RegExp(`transpilePackages[^\\]]*["']${QUOTED}["']`).test(text)
    ? [{ path, kind: "transpile" as const, say: `${path}의 transpilePackages에 ${LEGACY_PACKAGE}가 있어요: 가져오기를 옮긴 뒤 쓰는 ${packageName({ scope: ORG.registry.scope, product: PRODUCT }, "core")}·${packageName({ scope: ORG.registry.scope, product: PRODUCT }, "tools")}로 바꿔요` }]
    : [];
  return [...imports, ...transpile];
}

/** 자리 전체의 옛 모양 */
export function legacyShapes(paths: readonly string[], read: (path: string) => string | null): LegacyShape[] {
  return paths.flatMap((path) => { const t = CODE.test(path) && !SKIP.test(path) ? read(path) : null; return t === null ? [] : legacyIn(path, t); });
}
