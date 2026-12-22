/**
 * CI 출력(순수): 켠 모듈이 모은 결과(check에서 읽는 비밀)를 GitHub Actions로 옮긴다. 어느 모듈이 켜졌는지 모른다.
 * dna.yml: PR·main마다 dna check(check: false면 만들지 않는다: 저장소가 제 CI에서 dna check를 돌릴 때). dna-update.yml: 이 저장소가 스스로 만든 파일을 최신 판에 맞춰(pull) 자기 저장소에 PR을 연다. dna는 누가 자기를 쓰는지 모른다
 */
import { type DnaConfig, PASSED_ENV } from "../domain/config";
import type { FileEdit } from "../domain/edit";
import type { Need } from "../domain/module";
import { VAULT_NPM_READ } from "../domain/places";
import { dnaApp } from "../../contracts/dna-app";
import { ORG } from "../../contracts/org";
import type { Requirement } from "../domain/requirement";
import { DNA_CLI } from "../../contracts/cli";
import { TRACE_ENV, traceOfCommitShell } from "../../contracts/trace";
import { DNA_STAMP } from "../domain/stamp";
import { RECHECK_FILE } from "../domain/recheck";
import { MADE_FILE, madeJsonOf } from "../../contracts/made-files";
import { CONTRACTS_FILE, type Pusher, renderJson, SELF_PUSHER, selfPusherPaths, withPusher } from "../../contracts/product-contracts";
import { DECLARATION_LABEL } from "../../contracts/declaration";
import { PRODUCT } from "../../contracts/dna-package";

export const CI_FILE = ".github/workflows/dna.yml";
export const UPDATE_FILE = ".github/workflows/dna-update.yml";

/**
 * 하루 두 번(UTC 0:17·12:17) 예약: 새 판은 판 내기가 바로 깨우고(RELEASE_EVENT), 예약은 그 깨우기를 놓쳤을 때 받는 그물이다
 * (2026-11-05 묶어 받기 결정을 2026-11-09에 바꿈: 시험이 묶음을 기다리면 안 된다). CI·세션은 늘 최신 판이라 이것은 커밋한 만든 파일만 맞춘다
 */
export const UPDATE_CRON = "17 */12 * * *";
export const UPDATE_BRANCH = "dna/update";
/**
 * 새 판이 나가면 dna 쪽 판 내기가 dna App이 설치된 저장소마다 이 이벤트(repository_dispatch)로 새 판 받기를 바로 깨운다.
 * 테스트가 예약(하루 두 번)을 기다리지 않게(2026-11-09 결정: 판을 내면 바로 깨운다). 예약은 깨우기를 놓쳤을 때의 그물로 남긴다.
 * dna는 저장소 이름을 모른다: 판 내는 쪽은 App 설치 목록만 보고, 받는 쪽은 이 이벤트 이름만 안다
 */
export const RELEASE_EVENT = "dna-release";
/** dna가 만드는 새 판 받기 워크플로의 이름(자기 실행에는 깨어나지 않는다) */
export const UPDATE_NAME = "dna update";
/** dna가 만드는 check 워크플로의 이름 */
export const CHECK_NAME = "dna";
/**
 * Linux 일이 도는 러너는 저장소 변수가 정한다. 변수가 없으면 지금처럼 GitHub 러너(ubuntu-latest)다.
 * 우리 러너로 옮길 때 저장소마다 이 파일을 고치지 않고 변수 한 줄로 옮기고, 러너가 멈추면 변수를 지워 되돌린다(2026-11-16 결정: 먼저 옮기고 문제가 나면 되돌린다, 설계는 대화 3c1436cfadb0852280bb).
 * 두 갈래로 나눈다: PR 코드가 도는 일은 pr, 열쇠(App 키)를 쥐고 기본 가지에서만 도는 일은 trusted. PR 코드와 열쇠가 같은 러너에 오르지 않게 러너를 따로 고를 수 있다.
 * dna는 러너가 어디 있는지 모른다: 변수 값(러너 이름표)은 러너 주인이 넣는다
 */
export const RUNNER_VARS = { pr: "LINUX_RUNNER", trusted: "LINUX_RUNNER_TRUSTED" } as const;
export const DEFAULT_LINUX_RUNNER = "ubuntu-latest";
const runsOn = (kind: keyof typeof RUNNER_VARS) => `    runs-on: \${{ vars.${RUNNER_VARS[kind]} || '${DEFAULT_LINUX_RUNNER}' }}`;
/** 잡이 멈추면 GitHub 기본 6시간까지 돈다(비용 한도를 한 번에 태운다). dna 잡은 몇 분이면 끝난다 */
export const JOB_TIMEOUT_MINUTES = 10;

const HEAD = `# ${PRODUCT}이 만든다` + DNA_STAMP + ". 고치지 말고 " + DECLARATION_LABEL + "을 고쳐 `" + DNA_CLI + " apply`";

/** 비공개 dna를 받는 읽기 토큰(레지스트리, .npmrc의 dna 구간이 읽는다): 일 전체가 아니라 레지스트리를 읽는 단계에만 준다 */
const TOKEN = "DNA_NPM_TOKEN";
const passedEnv = (names: readonly string[]) => `      ${PASSED_ENV}: ${JSON.stringify([...new Set(names)].join(","))}`;
const tokenEnv = ["        env:", `          ${TOKEN}: \${{ secrets.${TOKEN} }}`];

/**
 * 쓰는 액션은 커밋 해시로 고정한다(태그는 옮길 수 있다: 액션 저장소가 뚫리면 같은 태그로 다른 코드가 돈다). 주석의 판은 사람이 읽는 표시다.
 * 올릴 때는 여기 한 곳만 고치고 새 판으로 퍼뜨린다(다섯 저장소가 각자 고치지 않는다)
 */
export const ACTIONS = {
  checkout: "actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0",
  setupNode: "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0",
  appToken: "actions/create-github-app-token@fee1f7d63c2ff003460e3d139729b119787bc349 # v2.2.2",
} as const;

/**
 * 비공개 dna를 받는 단계: checkout 머리글을 남기지 않고, 내려받기에만 읽기 토큰을 준다.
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
 * 깨운 검사가 통과로 끝났나를 보는 식. 합치기 단계도 빨강·취소가 하나라도 있으면 합치지 않으니(건너뜀·중립은 막지 않는다), 그 밖의 깨움은 띄우지 않아도 합쳐지는 것이 같다
 * @intent principle:meta.quality-over-cost@1
 */
const passed = (conclusion: string) => `contains(fromJSON('["success","skipped","neutral"]'), ${conclusion})`;
/**
 * 합치기만 해 보는 깨움이 아닐 때(새 판 받기까지 하는 실행)의 조건. 깨움은 검사의 세 갈래가 끝날 때다: 새 판 PR의 다른 워크플로가 끝남(workflow_run),
 * 그 머리에 커밋 상태가 초록으로 적힘(status: 워크플로가 아닌 검사, 예: 리뷰 App. 2026-11-12 한 소비 저장소 부탁, 전화 대화 cd10199f95b2df03371a),
 * App이 낸 검사 묶음이 끝남(check_suite: 워크플로도 커밋 상태도 아닌 검사. GitHub Actions가 낸 묶음은 이 때를 띄우지 않는다)
 */
const NOT_WAKE = "github.event_name != 'workflow_run' && github.event_name != 'status' && github.event_name != 'check_suite'";
/** 단계마다 합치기만 해 보는 깨움이 아닐 때만 돌게 한다(있는 if에는 덧붙인다) */
function notOnRun(lines: readonly string[]): string[] {
  const out: string[] = [];
  lines.forEach((l, i) => {
    const ifAt = /^ {8}if: (.+)$/.exec(l);
    if (ifAt) { out.push(`        if: ${ifAt[1]} && ${NOT_WAKE}`); return; }
    out.push(l);
    if (l.startsWith("      - ") && !/^ {8}if: /.test(lines[i + 1] ?? "")) {
      // `- uses:`·`- run:` 다음 줄이 그 단계의 칸이다: 들여쓰기 8칸에 if를 더한다
      out.push(`        if: ${NOT_WAKE}`);
    }
  });
  return out;
}
/**
 * 마지막 단계: 일의 끝(job.status)을 재고 이 기계에 쌓인 재기를 보낸다(CI 기계는 사라진다). 앞 단계가 실패해도 돌고(always), 재기가 실패해도 일을 실패시키지 않는다
 */
const ciRanStep = (job: "check" | "update", also = "", merged = false) => [
  `      - name: ${PRODUCT} 재기(일의 끝)`,
  `        if: always()${also ? ` && ${also}` : ""}`,
  "        continue-on-error: true",
  // 일감 추적: PR 머리 커밋의 끝줄(세션의 커밋 훅이 붙였다)을 읽어 이 일의 끝을 그 일감 아래 잇는다. 얕게 받은 자리엔 그 커밋이 없을 수 있어 하나만 더 받는다
  "        run: |",
  "          sha=\"${{ github.event.pull_request.head.sha || github.sha }}\"",
  "          git cat-file -e \"$sha\" 2>/dev/null || git fetch -q --depth=1 origin \"$sha\" 2>/dev/null || true",
  `          t="$(${traceOfCommitShell('"$sha"')})"`,
  `          ${TRACE_ENV}="\${t:-\$${TRACE_ENV}}" ${DNA_CLI} ci ${job} --outcome \${{ job.status }}${merged ? " ${{ env.MERGED == '1' && '--merged' || '' }}" : ""}`,
  ...tokenEnv,
];
const secretEnv = (secrets: readonly string[]) => (secrets.length ? ["        env:", ...secrets.map((k) => `          ${k}: \${{ secrets.${k} }}`)] : []);

/**
 * 새 판 받기는 dna GitHub App의 이 저장소 토큰으로 PR을 연다. 비밀(DNA_APP_ID·DNA_APP_KEY)이 있어도 App이 이 저장소에 설치돼 있지 않으면
 * 새 판 받기는 예약 때마다 실패하고 판 내기의 깨우기도 이 저장소를 건너뛴다(2026-11-09 새 저장소 원클릭 시험: PR 검사는 초록인데 새 판이 오지 않았다).
 * 그래서 dna.yml이 같은 길(App 토큰 받기)로 설치를 확인한다. 비밀이 없으면 건너뛴다(없는 비밀은 새 판 받기의 check가 할 일로 알린다).
 * 확인은 PR 검사가 아니라 main에 밀 때만, App 환경(dna-app, 기본 가지만)에서 한다: PR 가지의 일은 App 열쇠에 닿지 않는다(2026-11-14 대화 e0bde31f4249057fceb7)
 */
const appInstalledJob = () => [
  "  # dna App 설치 확인: main에 밀 때만, App 비밀이 있는 환경에서(PR 가지의 일은 App 열쇠를 받지 않는다)",
  "  app:",
  "    if: github.event_name == 'push'",
  runsOn("trusted"),
  "    timeout-minutes: 5",
  `    environment: ${dnaApp().environment}`,
  "    env:",
  "      DNA_APP_ID: ${{ secrets.DNA_APP_ID }}",
  "    steps:",
  "      - name: dna App 설치 확인",
  "        id: app",
  "        if: env.DNA_APP_ID != ''",
  "        continue-on-error: true",
  `        uses: ${ACTIONS.appToken}`,
  "        with:",
  "          app-id: ${{ secrets.DNA_APP_ID }}",
  "          private-key: ${{ secrets.DNA_APP_KEY }}",
  "      - if: steps.app.outcome == 'failure'",
  "        run: 'echo \"::error::dna GitHub App으로 이 저장소의 토큰을 받지 못했어요: App이 이 저장소에 설치돼 있는지(GitHub 설정 › Applications › dna › Repository access), DNA_APP_KEY가 맞는지 봐요. 이대로면 새 판 받기가 실패해요\" && exit 1'",
];
/** App이 없는 조직은 새 판 받기를 켤 수 없어 여기 닿지 않는다(문의 검사, setup/modules/org orgGaps). 닿으면 dnaApp()이 멈춘다 */
const appSecretsAt = () => `환경 ${dnaApp().environment}(기본 가지만)의 비밀 DNA_APP_ID·DNA_APP_KEY`;

/** CI 자신이 바라는 저장소 비밀: dna를 받는 토큰, 새 판 받기의 App(id와 키). 모듈이 check에 바라는 것은 모듈의 requires가 낸다 */
export function ciRequirements(ci: NonNullable<DnaConfig["ci"]>): Requirement[] {
  if (ci.check === false && ci.update === false) return [];
  return [
    { feature: "꾸러미 받기", kind: "secret", env: TOKEN, ...(VAULT_NPM_READ ? { vault: VAULT_NPM_READ } : {}), places: ["ci"] },
    ...(ci.update !== false ? [
      { feature: "새 판 받기(dna GitHub App)", kind: "secret", env: "DNA_APP_ID", places: ["ci"] } as Requirement,
      { feature: "새 판 받기(dna GitHub App)", kind: "secret", env: "DNA_APP_KEY", vault: dnaApp().keyVault, places: ["ci"] } as Requirement,
    ] : []),
  ];
}

/** 이 선언의 CI가 읽는 저장소 비밀(모듈이 check에 바라는 것 + CI 자신의 것). dna secrets가 이 목록으로 넣는다 */
export function repoSecretsOf(ci: NonNullable<DnaConfig["ci"]>, secrets: readonly string[]): string[] {
  const own = ciRequirements(ci).flatMap((r) => (r.kind === "secret" ? [r.env] : []));
  return own.length ? [...new Set([...secrets, ...own])] : [];
}

/** has: 이 환경에 그 비밀이 있나(CI 일이 넘긴 것). 있는 비밀은 할 일로 띄우지 않는다(2026-11-02 비밀이 있는 한 저장소의 새 판 PR에 "넣어요"가 뜬 일) */
export function githubCi(ci: NonNullable<DnaConfig["ci"]>, secrets: readonly string[], has: (name: string) => boolean = () => false, workflows: readonly string[] = [], packageJson = true): { edits: FileEdit[]; needs: Need[] } {
  const node = ci.node ?? 22;
  const check = [
    HEAD,
    `name: ${CHECK_NAME}`,
    "on: { pull_request: {}, push: { branches: [main] } }",
    "# 같은 PR에 새로 푸시하면 앞선 검사는 끝까지 볼 필요가 없다(main 푸시는 끝까지 돈다)",
    "concurrency:",
    "  group: dna-${{ github.event.pull_request.number || github.sha }}",
    "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
    "jobs:",
    "  check:",
    runsOn("pr"),
    `    timeout-minutes: ${JOB_TIMEOUT_MINUTES}`,
    // App 비밀은 PR 검사 일에 넘기지 않는다(환경 dna-app에만 있다): 넘겨받았다고 밝히지 않은 비밀은 check가 없다고 하지 않는다. App이 있는지는 새 판 받기 일의 check가 본다
    "    env:",
    passedEnv([TOKEN, ...secrets]),
    "    steps:",
    ...setupSteps(node, packageJson),
    "      # 실행기: 비공개 레지스트리의 최신 판으로 띄운다(늘 최신 판)",
    `      - run: ${DNA_CLI} check`,
    ...secretEnv([...new Set([TOKEN, ...secrets])]),
    ...ciRanStep("check"),
    ...(ci.update !== false ? appInstalledJob() : []),
    "",
  ].join("\n");
  const edits: FileEdit[] = ci.check === false ? [] : [{ path: CI_FILE, by: "ci", what: "check 단계", next: () => check }];
  const needs: Need[] =
    ci.check === false && ci.update === false
      ? []
      : (() => { const missing = [...secrets.filter((k) => !has(k)), ...(has("DNA_NPM_TOKEN") ? [] : [`DNA_NPM_TOKEN(${PRODUCT} 레지스트리 읽기)`])]; return missing.length ? [{ by: "ci", who: "human" as const, say: `GitHub 저장소 비밀에 ${missing.join(", ")}을 넣어요` }] : []; })();

  if (ci.update !== false) {
    const merge = ci.update?.merge !== false;
    // 새 판 PR의 검사(다른 워크플로)가 끝날 때마다 깨어나 합치기만 해 본다: 예약(4시간)까지 기다리지 않는다(2026-11-03 한 저장소의 새 판 PR이 초록인데 다음 예약까지 안 합쳐진 일)
    // dna가 만드는 check 워크플로("dna")는 아직 파일이 없어도 넣는다: 처음 apply와 그다음 check가 같은 글을 내게
    const names = [...new Set([...(ci.check === false ? [] : [CHECK_NAME]), ...workflows])].filter((w) => w !== UPDATE_NAME).sort();
    // 커밋 상태(status)는 워크플로가 아니라 workflow_run으로 못 깬다: 필수 검사가 커밋 상태면 다음 예약(12시간)까지 밀렸다(2026-11-12 소비 저장소 둘의 리뷰 App).
    // 그래서 합치기를 켜면 커밋 상태가 초록으로 적힐 때도 깬다. status는 가지를 거르지 못해, 일(job)의 if가 새 판 가지에 든 커밋의 초록만 남긴다(검사 이름은 모른다)
    // App이 낸 검사(check_suite)도 같다: 검사가 끝날 때마다 깨우니 합치기는 오래 기다리지 않는다(아래 합치기 단계)
    const onRun = merge ? `${names.length ? `, workflow_run: { workflows: [${names.map((w) => JSON.stringify(w)).join(", ")}], types: [completed], branches: [${UPDATE_BRANCH}] }` : ""}, status: {}, check_suite: { types: [completed] }` : "";
    const notRun = onRun ? ` && ${NOT_WAKE}` : "";
    const update = [
      HEAD,
      `# 이 저장소가 스스로 만든 파일을 ${PRODUCT} 최신 판에 맞춘다(pull): 최신 판으로 apply·check 한 뒤 바뀐 것이 있으면 이 저장소에 PR을 연다. check 결과는 PR 본문에도 싣는다.`,
      ...(merge ? [`# 열어 둔 새 판 PR은 그 머리의 검사가 모두 초록이면 스스로 합친다(${ORG.people.approver} 2026-11-03: 사람이 합치기를 기다리다 판이 밀려 갭이 쌓였다). 빨강·충돌이면 그대로 두고 다음 예약 때 PR을 다시 세운다`, "# 새 판 PR에서 다른 워크플로가 끝나거나(workflow_run) 커밋 상태가 초록으로 적히면(status) 합치기만 해 보고 끝낸다(새 판 받기는 예약·손으로 돌릴 때만: 끝날 때마다 PR을 다시 밀면 검사가 끝없이 다시 돈다)"] : ["# 합치기는 사람이 한다(ci.update.merge: false)."]),
      "# GITHUB_TOKEN으로 연 PR에는 다른 CI가 돌지 않고 워크플로 파일도 못 민다(필수 검사가 있는 저장소는 합칠 수 없었다, 2026-10-31, 이식한 저장소의 PR #1280).",
      `# 그래서 ${appSecretsAt()}(dna GitHub App)의 이 저장소 토큰으로 밀고 PR을 연다. 비밀이 없으면 GITHUB_TOKEN으로 바꾸지 않고 실패한다(2026-11-09 ${ORG.people.approver}: 설정값은 앞단에서 걸린다)`,
      "# App 열쇠는 기본 가지에서 도는 이 일만 받는다: 저장소 비밀이면 PR 가지의 워크플로가 열쇠로 봇인 척 밀 수 있다(2026-11-14)",
      `name: ${UPDATE_NAME}`,
      `# 새 판이 나가면 ${PRODUCT} 판 내기가 바로 깨운다(repository_dispatch ${RELEASE_EVENT}, 2026-11-09 ${ORG.people.approver}). 예약은 깨우기를 놓쳤을 때의 그물, 손으로도 돌린다`,
      `on: { schedule: [{ cron: "${ci.update?.cron ?? UPDATE_CRON}" }], workflow_dispatch: {}, repository_dispatch: { types: [${RELEASE_EVENT}] }${onRun} }`,
      // 검사 읽기(checks·statuses)는 이 워크플로의 GITHUB_TOKEN으로 한다: dna App에는 그 권한이 없어 gh pr checks가 조용히 비고, 새 판 PR이 한 번도 스스로 합쳐지지 않았다(2026-11-03)
      // gh pr checks는 검사를 낸 워크플로 실행까지 읽어서 actions: read도 있어야 한다: 없으면 "Resource not accessible by integration"으로 멈춰 새 판을 아예 못 받았다(2026-11-03 다섯 저장소 v0.39에 멈춤)
      "permissions: { contents: write, pull-requests: write, checks: read, statuses: read, actions: read }",
      "jobs:",
      "  update:",
      ...(onRun ? [
        "    # 커밋 상태 깨움은 새 판 가지에 든 커밋이 초록일 때만, 검사 묶음 깨움은 새 판 가지의 것만(다른 가지·기다림·빨강마다 일을 띄우지 않는다. 건너뛴 일은 분이 들지 않는다)",
        "    # 워크플로·검사 묶음 깨움도 통과(초록·건너뜀·중립)로 끝났을 때만: 빨강·취소로 끝난 검사가 있으면 합치지 않으니 그 깨움은 할 일이 없다(다시 돌아 통과하면 그때 깬다).",
        "    # 깨움마다 일이 1분으로 매겨졌고, 새로 밀어 취소된 검사의 깨움이 절반쯤이었다(2026-11-16 marketing 7일 workflow_run 165번 가운데 취소 80번)",
        `    if: (github.event_name != 'status' || (github.event.state == 'success' && contains(github.event.branches.*.name, '${UPDATE_BRANCH}'))) && (github.event_name != 'check_suite' || (github.event.check_suite.head_branch == '${UPDATE_BRANCH}' && ${passed("github.event.check_suite.conclusion")})) && (github.event_name != 'workflow_run' || ${passed("github.event.workflow_run.conclusion")})`,
      ] : []),
      "    # 손으로 돌린 것과 예약이 겹쳐도 같은 가지에 한 번씩만 민다. 합치기만 해 보는 깨움(workflow_run·status)은 묶음을 따로 둔다:",
      "    # 한 묶음이면 뒤에 온 합치기 실행이 기다리던 새 판 받기를 취소해 새 판을 놓쳤다(2026-11-09 v0.216.1).",
      "    # 묶음은 일(job)에 둔다: 워크플로에 두면 위 if로 건너뛸 상태 깨움도 묶음에 들어 기다리던 합치기 실행을 밀어낸다",
      "    concurrency:",
      `      group: "dna-update-\${{ (${NOT_WAKE}) && 'pull' || 'merge' }}"`,
      "      cancel-in-progress: false",
      runsOn("trusted"),
      `    timeout-minutes: ${JOB_TIMEOUT_MINUTES}`,
      `    environment: ${dnaApp().environment}`,
      "    env:",
      "      DNA_APP_ID: ${{ secrets.DNA_APP_ID }}",
      passedEnv(["DNA_APP_ID", TOKEN, ...secrets]),
      "    steps:",
      "      - name: dna App 비밀 확인",
      `        run: '[ -n "$DNA_APP_ID" ] || { echo "::error::${appSecretsAt()}(dna GitHub App)가 없어요: 새 판 PR을 열지 않아요(${DNA_CLI} secrets가 넣어요)"; exit 1; }'`,
      "      # App 토큰은 이 저장소에만, 한 시간만 산다",
      "      - name: dna App 토큰",
      "        id: app",
      `        uses: ${ACTIONS.appToken}`,
      "        with:",
      "          app-id: ${{ secrets.DNA_APP_ID }}",
      "          private-key: ${{ secrets.DNA_APP_KEY }}",
      ...(merge
        ? [
            "      # 지난번에 연 새 판 PR: 머리의 검사가 하나 이상 있고 모두 통과(건너뜀 포함)면 그 머리 그대로 합친다. 합치면 이번 예약은 여기까지(main이 바뀌었다)",
            "      # 검사는 GITHUB_TOKEN(checks·statuses·actions 읽기)으로 읽고, 합치기는 App 토큰으로 한다(App이 합쳐야 main의 CI가 돈다).",
            "      # 검사를 못 읽으면 합치지 않고 새 판 받기는 이어 한 뒤, 마지막에 잡을 실패시킨다(조용히 넘기지도, 새 판 받기를 막지도 않는다)",
            "      - name: 초록인 새 판 PR 합치기",
            "        env:",
            "          GH_TOKEN: ${{ steps.app.outputs.token }}",
            "          READ_TOKEN: ${{ github.token }}",
            "        run: |",
            `          pr=$(gh pr view ${UPDATE_BRANCH} -R "$GITHUB_REPOSITORY" --json state,headRefOid -q 'select(.state=="OPEN") | .headRefOid' 2>/dev/null) || exit 0`,
            "          [ -n \"$pr\" ] || exit 0",
            "          # 끝난 검사가 깨워도 다른 검사가 아직 기다리는 중일 수 있다(2026-11-04). 기다리는 검사도 끝나면 그 깨움이 합치니, 여기서는 한 번만 잠깐 다시 본다:",
            "          # 1분씩 네 번 기다리던 때는 깨움마다 분이 매겨졌다(분은 일마다 올림, 2026-11-16 Actions 한도. 1분 안이면 더 들지 않는다). 기다리는 중이면 이름을 남긴다",
            "          for try in 1 2; do",
            `          if ! buckets=$(GH_TOKEN="$READ_TOKEN" gh pr checks ${UPDATE_BRANCH} -R "$GITHUB_REPOSITORY" --json bucket -q '[.[].bucket] | unique | join(" ")'); then echo "::error::새 판 PR의 검사를 읽지 못했어요(위 오류): 스스로 합치지 않고 새 판 받기는 이어 해요"; echo READ_FAILED=1 >> "$GITHUB_ENV"; exit 0; fi`,
            "          case \" $buckets \" in *\" fail \"*|*\" cancel \"*) break;; *\" pending \"*) ;; *) break;; esac",
            `          echo "기다리는 검사($try/2): $(GH_TOKEN="$READ_TOKEN" gh pr checks ${UPDATE_BRANCH} -R "$GITHUB_REPOSITORY" --json name,bucket -q '[.[] | select(.bucket=="pending") | .name] | join(", ")' 2>/dev/null)"`,
            "          [ \"$try\" = 2 ] || sleep \"${DNA_MERGE_WAIT:-20}\"",
            "          done",
            "          # 검사가 아직 돌면 새 판이 나와 깨워도(repository_dispatch) PR을 다시 밀지 않는다: 밀면 그 저장소의 CI가 처음부터 다시 돌고, 판이 잦은 날엔 끝나기 전에 또 밀려 합쳐지지 않았다(2026-11-16, 하루 21판 × 9곳).",
            "          # 그 검사가 끝나면 깨움이 합치고, 더 새 판은 다음 새 판·예약 때 받는다(예약·손으로 돌린 것은 늘 민다: 멈춘 검사가 새 판을 막지 않게). 세션은 시작 훅이 늘 최신 판으로 세운다",
            "          case \" $buckets \" in *\" pending \"*) echo PENDING=1 >> \"$GITHUB_ENV\";; esac",
            "          case \" $buckets \" in \"  \"|*\" fail \"*|*\" pending \"*|*\" cancel \"*) echo \"새 판 PR 검사: ${buckets:-없음}. 합치지 않아요\"; exit 0;; esac",
            "          # 합치기 요청이 실패로 돌아와도 GitHub이 그 머리를 이미 합쳤을 수 있다(2026-12-16 dna #833: \"Merge already in progress\"인데 합쳐짐). 실패면 다시 읽어 그 머리가 합쳐졌는지 본다",
            `          if gh pr merge ${UPDATE_BRANCH} -R "$GITHUB_REPOSITORY" --squash --match-head-commit "$pr" || gh pr merge ${UPDATE_BRANCH} -R "$GITHUB_REPOSITORY" --merge --match-head-commit "$pr" || [ -n "$(gh pr view ${UPDATE_BRANCH} -R "$GITHUB_REPOSITORY" --json state,headRefOid -q "select(.state==\\"MERGED\\" and .headRefOid==\\"$pr\\") | .headRefOid" 2>/dev/null)" ]; then echo MERGED=1 >> "$GITHUB_ENV"; else echo "합치지 못했어요(충돌·보호 규칙): PR을 다시 세워요"; fi`,
          ]
        : []),
      ...(onRun ? notOnRun(setupSteps(node, packageJson)) : setupSteps(node, packageJson)),
      `      - name: ${PRODUCT} 새 판 받기`,
      ...(merge ? [`        if: env.MERGED != '1'${notRun}`] : []),
      `        run: ${DNA_CLI} update --out "$RUNNER_TEMP/dna"`,
      ...secretEnv([...new Set([TOKEN, ...secrets])]),
      "      - name: PR 열기",
      ...(merge ? [`        if: env.MERGED != '1'${notRun}`] : []),
      "        env:",
      "          GH_TOKEN: ${{ steps.app.outputs.token }}",
      "        run: |",
      "          [ \"$(cat \"$RUNNER_TEMP/dna/changed\")\" = true ] || { cat \"$RUNNER_TEMP/dna/title\"; exit 0; }",
      ...(merge ? [`          [ "\${{ github.event_name }}:\${PENDING:-}" != "repository_dispatch:1" ] || { echo "새 판 PR의 검사가 아직 돌아서 다시 밀지 않아요: 끝나면 합치고, 이 판은 다음 새 판·예약 때 받아요"; exit 0; }`] : []),
      "          git config user.name \"github-actions[bot]\"",
      "          git config user.email \"41898282+github-actions[bot]@users.noreply.github.com\"",
      `          git checkout -B ${UPDATE_BRANCH}`,
      "          git add -A",
      "          git commit -q -m \"$(cat \"$RUNNER_TEMP/dna/title\")\"",
      `          git push -f "https://x-access-token:\${GH_TOKEN}@github.com/\${GITHUB_REPOSITORY}.git" HEAD:refs/heads/${UPDATE_BRANCH}`,
      `          if [ "$(gh pr view ${UPDATE_BRANCH} --json state -q .state 2>/dev/null)" = OPEN ]; then`,
      `            gh pr edit ${UPDATE_BRANCH} --title "$(cat "$RUNNER_TEMP/dna/title")" --body-file "$RUNNER_TEMP/dna/body.md"`,
      "          else",
      `            gh pr create --base "\${{ github.event.repository.default_branch }}" --head ${UPDATE_BRANCH} --title "$(cat "$RUNNER_TEMP/dna/title")" --body-file "$RUNNER_TEMP/dna/body.md"`,
      "          fi",
      ...(merge ? ["      - name: 검사를 못 읽었으면 실패", "        if: env.READ_FAILED == '1'", "        run: echo \"새 판 PR의 검사를 읽지 못해 스스로 합치지 못했어요(위 초록인 새 판 PR 합치기 단계)\" && exit 1"] : []),
      // 합치기만 해 보는 깨움(workflow_run·status)은 꾸러미를 받지 않아 dna가 없다: 그때는 재지 않는다
      ...ciRanStep("update", notRun ? NOT_WAKE : "", merge),
      "",
    ].join("\n");
    edits.push({ path: UPDATE_FILE, by: "ci", what: "새 판 받기(예약)", next: () => update });
    if (!has("DNA_APP_ID")) needs.push({ by: "ci", who: "human", say: `dna GitHub App을 이 저장소에 설치하고 ${appSecretsAt()}를 넣어요(\`${DNA_CLI} secrets\`가 환경을 만들어 넣어요. 새 판 받기가 그 App으로 PR을 열어요, 없으면 실패해요)`, blocks: true });
  }
  return { edits, needs };
}

/**
 * 새 판 받기(dna-update)를 켠 저장소에는 dna가 만드는 파일 목록(.dna/made.json)을 둔다: 바깥(리뷰 App 등)이 새 판 PR이 그 목록 안만 바꿨나를 경로로 가른다
 * (모양은 contracts/made-files.ts, 2026-11-12 한 소비 저장소 부탁). edits: 이 선언의 모든 고치기(조립이 모아 넘긴다).
 * 고치기 밖에서 쓰는 파일(apply의 다시 볼 것, 새 판 받기가 판을 올리는 package.json·잠금 파일)도 넣는다.
 * 계약 선언(.dna/contracts.json)을 만드는 저장소면 그 위에 새 판 받기 손의 줄(pushers의 dna-update: App의 주체 id와 목록의 paths)을 싣는다:
 * 문지기가 그 손이 dna 몫만 바꾼 PR에 주인 표시를 기다리지 않는다(2026-11-14 대화 e0bde31f4249057fceb7). 목록과 손의 길은 같은 값 하나에서 나온다.
 * pushers: 선언의 pushers. 그 dna-update 줄(paths)이 있으면 손의 길은 목록 가운데 그 글롭에 맞는 것만이고(좁히기만), 목록 밖의 글롭은 막는다(2026-11-14 대화 985bc8f1731d1545e603).
 * partial: 원천 글을 다 읽지 못해 목록이 틀릴 때. 목록은 그대로 두고(고치기를 내지 않는다), 손의 줄은 지금 선언 글(files, 계약 모듈이 읽어 둔다)의 줄을 그대로 둔다
 */
export function madeEdits(ci: NonNullable<DnaConfig["ci"]>, edits: readonly FileEdit[], at: { intent: boolean; packageJson: boolean; partial?: boolean; files?: Readonly<Record<string, string | null>>; pushers?: DnaConfig["pushers"] }): { edits: FileEdit[]; needs: Need[] } {
  if (ci.update === false) return { edits: [], needs: [] };
  const json = madeJsonOf(edits, [...(at.intent ? [RECHECK_FILE] : []), ...(at.packageJson ? ["package.json", "package-lock.json"] : [])]);
  const made: FileEdit[] = at.partial ? [] : [{ path: MADE_FILE, by: "ci", what: `${PRODUCT}이 만드는 파일 목록(${json.paths.length}개)`, next: () => renderJson(json) }];
  if (!edits.some((e) => e.path === CONTRACTS_FILE && !e.remove)) return { edits: made, needs: [] };
  const keep = (hand: Pusher | null): FileEdit => ({ path: CONTRACTS_FILE, by: "ci", what: `새 판 받기 손(${PRODUCT}이 만드는 파일만 바꾸면 주인 표시 없이)`, next: (cur) => withPusher(cur ?? "", hand, at.files?.[CONTRACTS_FILE] ?? null) });
  if (at.partial) return { edits: [...made, keep(null)], needs: [] };
  const paths = selfPusherPaths(json.paths, at.pushers?.[SELF_PUSHER]?.paths);
  // 좁히기가 틀리면 그 줄을 넓게 짓지 않는다: 지금 줄을 두고 막는다
  if (!paths.ok) return { edits: [...made, keep(null)], needs: paths.problems.map((say) => ({ by: "contracts", who: "agent" as const, say, blocks: true as const })) };
  return { edits: [...made, keep({ actor: dnaApp().actor, name: SELF_PUSHER, paths: paths.paths })], needs: [] };
}
