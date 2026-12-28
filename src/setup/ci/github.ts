/**
 * CI 출력(순수): 저장소에 워크플로를 심지 않는다. 세션과 CI는 늘 최신 판을 받아 돌아 판마다 맞추는 PR이 없고,
 * 만든 파일의 어긋남은 그 저장소가 원하면 제 바닥(floor)의 검사 하나로 본다(NEURON_CLI check). 바닥에 넣지 않은 저장소의 PR에서는 보지 않는다: 이것이 잃는 것이다.
 * 선언이 ci.check: true로 켠 저장소에만 dna.yml(PR마다 check)을 만들고, 예전 판이 심은 워크플로 둘과 만든 파일 목록은 apply가 걷는다
 * (사람 결정 2026-12-26: 꼭 필요한 검사만 남긴다, 이 도구는 저장소마다 깔릴 까닭이 없다. 대화 541f668c652b1c260997 차례 1~4)
 * @intent principle:meta.layers@1
 */
import { type NeuronConfig, PASSED_ENV } from "../domain/config";
import type { FileEdit } from "../domain/edit";
import type { Need } from "../domain/module";
import { VAULT_NPM_READ } from "../domain/places";
import type { Requirement } from "../domain/requirement";
import { NEURON_CLI } from "../../contracts/cli";
import { NEURON_STAMP } from "../domain/stamp";
import { NEURON_REGISTRY } from "../domain/update";
import { CI_FILE } from "../domain/planted";
import { MADE_FILE } from "../../contracts/made-files";
import { DECLARATION_LABEL } from "../../contracts/declaration";
import { PRODUCT } from "../../contracts/neuron-package";

/** neuron이 만드는 check 워크플로의 이름 */
export const CHECK_NAME = "dna";
/**
 * Linux 일이 도는 러너는 저장소 변수가 정한다. 변수가 없으면 지금처럼 GitHub 러너(ubuntu-latest)다.
 * 우리 러너로 옮길 때 저장소마다 이 파일을 고치지 않고 변수 한 줄로 옮기고, 러너가 멈추면 변수를 지워 되돌린다(2026-11-16 결정: 먼저 옮기고 문제가 나면 되돌린다, 설계는 대화 3c1436cfadb0852280bb).
 * neuron은 러너가 어디 있는지 모른다: 변수 값(러너 이름표)은 러너 주인이 넣는다
 */
export const RUNNER_VAR = "LINUX_RUNNER";
export const DEFAULT_LINUX_RUNNER = "ubuntu-latest";
const RUNS_ON = `    runs-on: \${{ vars.${RUNNER_VAR} || '${DEFAULT_LINUX_RUNNER}' }}`;
/** 잡이 멈추면 GitHub 기본 6시간까지 돈다(비용 한도를 한 번에 태운다). neuron 잡은 몇 분이면 끝난다 */
export const JOB_TIMEOUT_MINUTES = 10;

const HEAD = `# ${PRODUCT}이 만든다` + NEURON_STAMP + ". 고치지 말고 " + DECLARATION_LABEL + "을 고쳐 `" + NEURON_CLI + " apply`";

/** 비공개 neuron을 받는 읽기 토큰(레지스트리, .npmrc의 neuron 구간이 읽는다): 일 전체가 아니라 레지스트리를 읽는 단계에만 준다 */
const TOKEN = NEURON_REGISTRY?.tokenEnv ?? "NEURON_NPM_TOKEN";
const passedEnv = (names: readonly string[]) => `      ${PASSED_ENV}: ${JSON.stringify([...new Set(names)].join(","))}`;
const tokenEnv = ["        env:", `          ${TOKEN}: \${{ secrets.${TOKEN} }}`];

/**
 * 쓰는 액션은 커밋 해시로 고정한다(태그는 옮길 수 있다: 액션 저장소가 뚫리면 같은 태그로 다른 코드가 돈다). 주석의 판은 사람이 읽는 표시다.
 * 올릴 때는 여기 한 곳만 고치고 새 판으로 퍼뜨린다(다섯 저장소가 각자 고치지 않는다)
 */
export const ACTIONS = {
  checkout: "actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0",
  setupNode: "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0",
} as const;

/**
 * 비공개 neuron을 받는 단계: checkout 머리글을 남기지 않고, 내려받기에만 읽기 토큰을 준다.
 * npm ci는 꾸러미의 설치 스크립트를 그 단계의 환경 그대로 돌린다: 토큰을 주면 모든 의존성 스크립트가 토큰을 읽는다.
 * 그래서 토큰을 준 내려받기는 스크립트 없이(--ignore-scripts) 하고, 스크립트는 토큰 없는 단계에서 npm rebuild(의존성·루트의 설치 스크립트)와 prepare로 돌린다
 */
const setupSteps = (node: number, packageJson = true) => [
  `      - uses: ${ACTIONS.checkout}`,
  "        # 검사 일은 git으로 밀지 않으니 checkout의 GITHUB_TOKEN을 남기지 않는다",
  "        with:",
  "          persist-credentials: false",
  `      - uses: ${ACTIONS.setupNode}`,
  // package.json이 없는 자리(Node가 아닌 저장소): 받을 의존성이 없다. 실행기가 최신 판을 npm exec로 받는다(도식 8b)
  ...(packageJson ? [
    "        # npm 내려받기 캐시(~/.npm): npm ci가 꾸러미를 다시 받지 않는다",
    `        with: { node-version: ${node}, cache: npm }`,
    "      - run: npm ci --ignore-scripts",
    ...tokenEnv,
    "      # 설치 스크립트는 토큰 없이 돌린다",
    "      - run: npm rebuild && npm run --if-present prepare",
  ] : [`        with: { node-version: ${node} }`]),
];
/**
 * 마지막 단계: 일의 끝(job.status)을 재고 이 기계에 쌓인 재기를 보낸다(CI 기계는 사라진다). 앞 단계가 실패해도 돌고(always), 재기가 실패해도 일을 실패시키지 않는다
 */
const ciRanStep = [
  `      - name: ${PRODUCT} 재기(일의 끝)`,
  "        if: always()",
  "        continue-on-error: true",
  `        run: ${NEURON_CLI} ci check --outcome \${{ job.status }}`,
  ...tokenEnv,
];
const secretEnv = (secrets: readonly string[]) => (secrets.length ? ["        env:", ...secrets.map((k) => `          ${k}: \${{ secrets.${k} }}`)] : []);

/** 저장소에 check 워크플로를 두나: 선언이 켠 것만 */
const checks = (ci: NeuronConfig["ci"]): boolean => ci?.provider === "github" && ci.check === true;

/** CI 자신이 바라는 저장소 비밀: 꾸러미를 받는 토큰. 모듈이 check에 바라는 것은 모듈의 requires가 낸다 */
export function ciRequirements(ci: NeuronConfig["ci"]): Requirement[] {
  return checks(ci) ? [{ feature: "꾸러미 받기", kind: "secret", env: TOKEN, ...(VAULT_NPM_READ ? { vault: VAULT_NPM_READ } : {}), places: ["ci"] }] : [];
}

/** 이 선언의 CI가 읽는 저장소 비밀(모듈이 check에 바라는 것 + CI 자신의 것). neuron secrets가 이 목록으로 넣는다 */
export function repoSecretsOf(ci: NeuronConfig["ci"], secrets: readonly string[]): string[] {
  const own = ciRequirements(ci).flatMap((r) => (r.kind === "secret" ? [r.env] : []));
  return own.length ? [...new Set([...secrets, ...own])] : [];
}

/**
 * planted: 이 도구가 심은 워크플로의 길(plantedWorkflows). 켜지 않은 것은 걷는다.
 * has: 이 환경에 그 비밀이 있나(CI 일이 넘긴 것). 있는 비밀은 할 일로 띄우지 않는다(2026-11-02 비밀이 있는 한 저장소의 새 판 PR에 "넣어요"가 뜬 일)
 */
export function githubCi(ci: NeuronConfig["ci"], secrets: readonly string[], has: (name: string) => boolean = () => false, planted: readonly string[] = [], packageJson = true): { edits: FileEdit[]; needs: Need[] } {
  const on = checks(ci);
  const gone = planted.filter((p) => !(on && p === CI_FILE));
  // 만든 파일 목록은 새 판 PR을 가르던 것이라 그 PR과 함께 걷는다
  const removed = [...gone, MADE_FILE].map((path): FileEdit => ({ path, by: "ci", what: "더 심지 않는 CI 파일 걷기", remove: true, next: () => "" }));
  const unrequire: Need[] = gone.includes(CI_FILE) ? [{ by: "ci", who: "agent", say: `${CI_FILE}을 걷는 PR을 합치기 전에 가지 보호의 필수 검사에서 그 워크플로(${CHECK_NAME})의 check를 빼요: 남아 있으면 오지 않는 검사를 기다려 모든 PR이 막혀요` }] : [];
  if (!on) return { edits: removed, needs: unrequire };
  const node = ci?.node ?? 22;
  const check = [
    HEAD,
    `name: ${CHECK_NAME}`,
    // main push에는 돌지 않는다: 합치기 전 PR에서 본 것을 다시 재는 일이라 분만 들었다(2026-12-26)
    "on: { pull_request: {} }",
    "# 같은 PR에 새로 푸시하면 앞선 검사는 끝까지 볼 필요가 없다",
    "concurrency:",
    "  group: dna-${{ github.event.pull_request.number }}",
    "  cancel-in-progress: true",
    "jobs:",
    "  check:",
    RUNS_ON,
    `    timeout-minutes: ${JOB_TIMEOUT_MINUTES}`,
    "    env:",
    passedEnv([TOKEN, ...secrets]),
    "    steps:",
    ...setupSteps(node, packageJson),
    "      # 실행기: 비공개 레지스트리의 최신 판으로 띄운다(늘 최신 판)",
    `      - run: ${NEURON_CLI} check`,
    ...secretEnv([...new Set([TOKEN, ...secrets])]),
    ...ciRanStep,
    "",
  ].join("\n");
  const missing = [...secrets.filter((k) => !has(k)), ...(has(TOKEN) ? [] : [`${TOKEN}(${PRODUCT} 레지스트리 읽기)`])];
  return {
    edits: [{ path: CI_FILE, by: "ci", what: "check 단계", next: () => check }, ...removed],
    needs: missing.length ? [{ by: "ci", who: "human", say: `GitHub 저장소 비밀에 ${missing.join(", ")}을 넣어요` }] : [],
  };
}
