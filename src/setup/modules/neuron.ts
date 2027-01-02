import { guideOf } from "../domain/origins";
import type { ExecutionBinding } from "../domain/facts";
import { PRODUCT } from "../../contracts/neuron-package";
/** neuron 자신: 만든 구간을 손으로 고치지 않는다는 지시와, 묻지 않고 돌려도 되는 세우기 명령(도구 명령은 도구가 정한 허락을 따른다: tools 모듈) */
import type { FileEdit } from "../domain/edit";
import type { NeuronModule } from "../domain/module";
import { VAULT_NPM_READ, NEURON_DOWNLOAD_HOST } from "../domain/places";
import { NEURON_REGISTRY, withNpmrc } from "../domain/update";
import { NEURON_CLI } from "../../contracts/cli";
import { LAUNCHER_FILE, OLD_PIN_FILE, SESSION_LAUNCHER_FILE, VERSION_SHOWN } from "../domain/pin";
import { ignoreSessionFiles } from "../domain/session-files";
import { launcherScript } from "../domain/launcher";
import { OLD_BASELINE_FILE } from "../domain/gate";
import { ORG, ORG_FILE, ORG_FROM } from "../../contracts/org";
import { DECLARATION_FILE, DECLARATION_FILES, declarationIn } from "../../contracts/declaration";

/** 돌고 있는 neuron 꾸러미 자신의 package.json(판을 박는 사실) */
const OWN_MANIFEST = "package.json";

export const neuronModule: NeuronModule = {
  id: "dna",
  enabled: () => true,
  checks: () => [{ id: "dna.pin", title: `고정한 판(${VERSION_SHOWN})이 있으면 그 판으로 돈다`, probe: "pin" }],
  // neuron 꾸러미를 받는 토큰(npm 주소)과 파일을 내려받는 곳(다른 호스트라 따로 연다). CI 몫은 CI 어댑터가 낸다
  // 레지스트리가 없는 조직은 받을 토큰·호스트가 없다(받은 꾸러미 폴더로만 돈다)
  requires: () => (NEURON_REGISTRY && VAULT_NPM_READ && NEURON_DOWNLOAD_HOST ? [
    { feature: "꾸러미 받기", kind: "secret" as const, env: NEURON_REGISTRY.tokenEnv, vault: VAULT_NPM_READ, host: new URL(NEURON_REGISTRY.url).host, header: { name: "Authorization", value: `Bearer {{vault:${VAULT_NPM_READ}}}` }, places: ["cloud" as const, "device" as const] },
    { feature: "꾸러미 받기", kind: "host" as const, host: NEURON_DOWNLOAD_HOST, places: ["cloud" as const] },
  ] : []),
  // 돌고 있는 neuron 꾸러미의 판(만든 판 표시를 채운다). 실행기를 세우는 것은 진짜 꾸러미를 읽는 세우기만
  // 선언 파일(.ts·.mts 가운데 있는 것): 지시 글이 그 이름을 말한다(조정이 본 빈 곳: init이 .mts를 쓰는데 글은 .ts라 했다)
  wants: () => ({ bundled: [OWN_MANIFEST], files: [...DECLARATION_FILES] }),
  contribute: (c, f) => ({
    setup: {
      sections: [{
        id: "dna", title: `기본 틀(${PRODUCT})`, from: guideOf("base", "기본 틀"),
        // 저장소 없는 자리(bare)엔 선언·커밋·CI가 없다: 세우기(prepare)만 돌고 바꿀 것은 원천에서 고친다
        body: (c.bare ? [
          `이 자리(${c.project.name})는 선언 파일 없이 프로젝트 id로 세웠어요. 지시 글·훅은 세션을 열 때 원천에서 만들고 저장소에는 커밋하지 않아요.`,
          `- ${PRODUCT}이 만든 파일은 손으로 고치지 않아요. 바꿀 것은 원천 문서에서 고치고 \`` + NEURON_CLI + " prepare`로 다시 세워요.",
        ] : [
          `이 저장소(${c.project.name})의 기본 틀은 ${declarationIn(f.files ?? {}) ?? DECLARATION_FILE} 선언에서 만들어요.`,
          `- \`<!-- dna:… -->\` 구간과 ${PRODUCT}이 만든 파일은 손으로 고치지 않아요. 선언이나 원천 문서를 고치고 \`` + NEURON_CLI + " apply`.",
          // CI를 선언하지 않은 저장소엔 같은 검사를 도는 CI가 없다(조정 대화 6480ba3499862d705631 차례 8의 48). 누가 PR을 합치나는 조직이 고른 일하는 법이라 조직 값(ways)이 싣는다(같은 대화 차례 11)
          "- 바뀔 것은 `" + NEURON_CLI + " plan`, 어긋난 곳은 `" + NEURON_CLI + " check`" + (c.ci ? "(CI도 같은 검사)" : "") + "로 봐요.",
          "- 옛 가지·임시 길을 남기면 그 자리 주석에 `@" + "until <YYYY-MM-DD> <걷을 것>`을 달아요(그날이 지나면 check가 막아요).",
        ]).concat(
          // 받은 사람이 이미 쓴 지시 글·대화의 분명한 지시와 neuron이 실은 글이 다를 때의 차례: 없으면 모델이 조용히 한쪽을 고른다(조정 대화 721113aeecfe8627b4c3 차례 1, kos-neuron 머리말과 견줌)
          `- ${PRODUCT}이 실은 이 글과 사람이 쓴 지시 글이나 사람이 대화에서 분명히 한 지시가 다르면 사람 쪽을 따르고, 무엇이 다른지 사람에게 한 줄로 알려요. 그 때문에 ${PRODUCT} 검사가 막으면 돌아가지 말고 선언이나 원천 문서를 고치자고 해요.`,
        ).join("\n"),
      }],
      allow: c.bare ? [`${NEURON_CLI} prepare`, ...(c.intent ? [`${NEURON_CLI} intent`] : [])] : [`${NEURON_CLI} plan`, `${NEURON_CLI} apply`, `${NEURON_CLI} prepare`, `${NEURON_CLI} check`, ...(c.intent ? [`${NEURON_CLI} intent`] : [])],
      // 지시 글은 커밋하지 않고 세울 때 원천에서 만든다: 자리를 세우는 쪽(설정 스크립트·자리·클라우드 첫 훅)이 먼저 부르고, 훅을 받는 하네스는 세션을 열 때 한 번 더(세우지 않은 자리의 대비).
      // 실행기를 세우지 않는 세우기(판을 모르는 시험의 가짜 포트)엔 훅도 달지 않는다.
      // 훅은 커밋한 실행기 말고 세울 때 만든 사본을 부른다: 커밋한 것은 그 가지의 판이라 옛 가지 일터에선 옛 실행기다(SESSION_LAUNCHER_FILE)
      // 세우기는 자리 파일(지시 글·입구·훅 스크립트)을 바꿀 수 있어 다른 시작 훅보다 먼저 혼자 돈다(first): 함께 돌면 바뀌는 도중의 스크립트를 읽는다
      hooks: f.bundled?.[OWN_MANIFEST] ? [{ by: "dna", event: "session-start" as const, run: `${SESSION_LAUNCHER_FILE} prepare --hook`, timeoutSec: 60, first: true as const }] : [],
    },
    // neuron 꾸러미를 받는 레지스트리(.npmrc의 neuron 구간, 다른 줄은 그대로): 모든 저장소가 같은 모양
    edits: [
      // 레지스트리가 없는 조직은 .npmrc를 만들지 않고, 있던 neuron 구간만 걷는다
      { path: ".npmrc", by: "dna", what: `${PRODUCT} 꾸러미 레지스트리`, ...(NEURON_REGISTRY ? {} : { onlyIfExists: true as const }), next: withNpmrc },
      ...pinEdits(f.bundled?.[OWN_MANIFEST] ?? null, !!c.bare, f.hookExecution),
      ...orgEdits(!!c.bare),
      // 빚은 검사가 엄격해진 날에서 계산하고 저장하지 않는다(domain/gate.ts): 예전 기준선 파일을 걷는다
      { path: OLD_BASELINE_FILE, by: "dna", what: "예전 기준선 파일 걷기(빚은 계산)", remove: true, next: () => "" },
    ],
  }),
};

/**
 * 받은 조직 값의 사본(.dna/org.json): 설치하는 쪽이 NEURON_ORG로 준 값을 적어, CI·세션·훅이 환경 변수 없이 같은 조직으로 돈다(문 bin/neuron.mjs가 이 파일을 읽는다).
 * 값을 주지 않은 설치(꾸러미 값)는 파일을 두지 않는다: 꾸러미 값은 새 판으로 퍼지고, 사본을 두면 그 판을 가린다.
 * 저장소 없는 자리(bare)는 세울 때 만든다(다음 세우기도 이 파일을 읽는다)
 */
function orgEdits(bare: boolean): FileEdit[] {
  if (ORG_FROM === null) return [];
  const edit: FileEdit = { path: ORG_FILE, by: "dna", what: `받은 조직 값 사본(${ORG_FROM})`, next: () => `${JSON.stringify(ORG, null, 2)}\n` };
  return [bare ? { ...edit, at: "session" as const, serves: "guard" as const } : edit];
}

/**
 * 실행기(도식 7c)와 예전 판 파일 걷기. CI·세션은 늘 최신 판으로 돌고 판은 세션 생성기만 NEURON_VERSION으로 고정한다(2026-11-09).
 * 꾸러미 자신을 읽는 포트가 없는 세우기(시험의 가짜 포트)는 실행기를 건드리지 않는다.
 * 저장소 없는 자리(bare)는 커밋할 곳이 없어 실행기도 세울 때 만든다: 그 뒤의 hoist·훅·클라우드 세우기가 선언 있는 자리와 같은 실행기로 돈다
 */
function pinEdits(manifest: string | null, bare: boolean, execution?: ExecutionBinding): FileEdit[] {
  if (manifest === null) return [];
  const launcher = { path: LAUNCHER_FILE, by: "dna", what: `${PRODUCT}을 띄우는 실행기`, executable: true, next: () => launcherScript() };
  // 훅이 부르는 사본: 같은 글을 세울 때마다 받은 꾸러미가 짓는다(커밋한 실행기는 가지마다 판이 달라 훅이 기대지 않는다)
  const forHooks = [
    { ...launcher, path: SESSION_LAUNCHER_FILE, what: "훅이 부르는 실행기 사본(세울 때)", next: () => launcherScript(SESSION_LAUNCHER_FILE, execution), at: "session" as const, serves: "guard" as const },
    ignoreSessionFiles("dna", [SESSION_LAUNCHER_FILE]),
  ];
  if (bare) return [{ ...launcher, at: "session" as const, serves: "guard" as const }, ...forHooks];
  return [
    { path: OLD_PIN_FILE, by: "dna", what: "예전 박은 판 파일 걷기(늘 최신 판)", remove: true, next: () => "" },
    launcher,
    ...forHooks,
  ];
}
