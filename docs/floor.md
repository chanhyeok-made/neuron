# 검사 바닥 들이기

검사 바닥은 저장소의 검사를 문 하나로 돌려요. 에이전트가 올리기 전에도, 사람도, CI도 같은 문을 불러요. 원칙을 검사로 바꿀 때 옛 어긋남이 한꺼번에 막지 않게, 세는 검사는 기준 판보다 **늘 때만** 막아요.

검사 바닥은 neuron 안에서 따로 선 단위예요(꾸러미 `<범위>/<제품>-floor`, 범위는 조직 값 `registry.scope`, 제품 이름은 `src/contracts/neuron-package.json`의 `product`, 주인은 neuron). 지시 글 생성기·훅·의도 사본을 모르고, neuron을 깔지 않은 저장소에서도 돌아요. 문은 둘이고 틀은 하나예요.

| 저장소 | 선언 | 문 |
| --- | --- | --- |
| 선언 파일이 있는 저장소 | `neuron.config.ts`의 `floor` 칸 | `node .neuron/neuron.mjs floor` |
| 선언 없이 서는 저장소 | 저장소 뿌리의 `floor.json` | `node .neuron/neuron.mjs floor`(CI는 `npx --no-install neuron-floor --ci`) |
| neuron을 쓰지 않는 저장소 | 저장소 뿌리의 `floor.json` | `npx --no-install neuron-floor`(개발 의존 `<범위>/<제품>-floor`) |

neuron을 쓰지 않는 저장소는 꾸러미를 받을 곳을 `.npmrc`에 손으로 적어요(neuron을 쓰는 저장소는 neuron이 같은 줄을 만들어요). 읽기 토큰은 환경 변수 `NEURON_NPM_TOKEN`으로 줘요.

```ini
<범위>:registry=<레지스트리 주소>
//<레지스트리 주소에서 https: 뺀 것>:_authToken=${NEURON_NPM_TOKEN}
```

그다음 `npm install --save-dev <범위>/<제품>-floor@<판>`으로 받아요.

## 무엇을 하나

- **바뀐 경로로 고르기**: 기준 판에서 바뀐 경로(커밋하지 않은 것과 새 파일까지)가 그 검사의 `paths`에 맞을 때만 돌아요. 선언 파일이 바뀌면 모두 돌아요.
- **같은 입력은 다시 돌지 않기**: 검사마다 입력(선언, 그 검사를 고르게 하는 파일(`paths`, `with`로 끄는 검사의 `paths`, `always`, 모르는 경로)의 지문, 세는 검사와 `base: true`를 단 돌리는 검사는 기준 판, `env`에 적은 환경 변수의 값)이 지난 통과와 같으면 건너뛰어요. 기록은 git 폴더 안 파일이라 커밋되지 않아요.
  - 통과는 같은 저장소의 일터(worktree)끼리 이어받아요. 내용이 같을 때만 맞아요. 막힌 기록은 나누지 않아요.
  - 도는 동안 파일이 바뀌면 그 통과는 적지 않아요. 무엇을 보고 통과했는지 알 수 없어서예요.
  - 깔린 의존(`node_modules`)은 입력에 들지 않아요. 의존을 쓰는 검사는 잠금 파일(`package-lock.json` 등)을 `paths`나 `always`에 넣어요.
- **세션에서는 닿는 시험만 돌리기**: 돌리는 검사에 `narrow`를 적으면 세션에서는 그 좁은 명령을 돌리고, 전체는 CI가 돌려요(아래 [좁게 돌리기](#좁게-돌리기-세션에서는-닿는-시험만)).
- **줄어들기만 하는 기준선**: 세는 검사의 기준선은 기준 판(합치려는 가지와의 갈래 커밋)에서 같은 선언으로 센 수예요. 저장하지 않아요.
  - 늘면 막아요.
  - 같거나 줄면 통과해요. 줄면 줄었다고 알려요.
  - 줄인 PR이 합쳐지면 다음 PR의 기준 판이 곧 낮은 기준선이에요.
  - 기준선을 적은 파일이 없어서 올리는 길도 없어요.
  - 새 검사를 켜도 기준 판의 옛 어긋남은 기준선이 되어 막지 않아요.
- **막는 글이 까닭을 보이기**: 막을 때 그 자리에서 `왜`, `근거`(주소), `대신`(고치는 길)과 어긋난 자리(파일:줄)를 보여요. 세는 검사는 셋 중 하나라도 비면 선언이 실패해요(`neuron check`도 막아요).
- **준비 안 됨은 어긋남과 갈라 보이기**: 돌리는 검사의 `needs`에 적은 경로가 일터에 없으면 돌리지 않고, 명령을 찾지 못하면(셸의 끝 코드 126·127) 돌린 뒤에, 🔴 어긋남이 아니라 🟡 준비 안 됨으로 막아요. 막기는 같지만(통과로 적지 않아요) 글은 무엇을 먼저 준비할지를 보여요.

```text
🟡 test: 준비가 안 돼 막았어요(어긋남이 아니에요)
  없음: node_modules · 먼저: `npm ci`
막혔어요: 준비 안 됨 1개 검사(준비한 뒤 다시 돌려요)
```

## 선언

neuron을 쓰면 선언 파일의 `floor` 칸에 적어요. 칸 설명은 [선언 레퍼런스](config-reference.md)에 있어요. neuron을 쓰지 않으면 같은 모양을 `floor.json`에 JSON으로 적어요(`{ "checks": { … } }`). 선언 파일 없이 프로젝트 id로 세운 자리도 이 파일을 읽어요: 지시 글에 검사 한 줄이 실리고 `neuron floor`가 이것을 돌려요.

```ts
floor: {
  checks: {
    // 세는 검사: files의 줄마다 pattern이 맞으면 어긋남 하나. 바로 윗줄이 unlessAbove에 맞으면 세지 않아요
    "skip-needs-issue": {
      count: {
        files: ["src/**/*.test.ts"],
        pattern: "^\\s*(?:(?:it|test|describe)\\.(?:skip|only|todo|fixme)|x(?:it|describe|test))\\(",
        unlessAbove: "//\\s*skip:\\s*(?:#\\d+|https?://\\S+)\\s+\\S",
      },
      why: "까닭 없이 건너뛴 시험은 지키던 것을 조용히 놓아요",
      link: "https://<원칙이나 규칙 문서 주소>",
      instead: "고쳐서 되살리거나, 바로 윗줄에 `// skip: <#이슈> <까닭>`을 달아요",
    },
    // 돌리는 검사: 명령 하나. 0으로 끝나면 통과. paths는 꼭 적어요
    // needs: 돌기 전에 있어야 하는 경로 → 그것을 만드는 명령. 없으면 어긋남이 아니라 준비 안 됨으로 막아요
    typecheck: { run: "npx --no-install tsc", paths: ["src/**", "tsconfig.json", "package.json"], needs: { node_modules: "npm ci" } },
    test: { run: "npx --no-install vitest run", paths: ["src/**", "package.json"], needs: { node_modules: "npm ci" } },
  },
},
```

세기는 줄 하나씩이에요. `pattern`은 줄마다 맞춰 보고, 어긋난 자리도 줄 하나예요. 여러 줄에 걸치는 꼴은 늘 한 줄에 오는 쪽에 맞춰요. 예를 들어 가져오기(`import { a,\n b } from "x"`)를 세려면 `import` 줄이 아니라 `from "x"` 줄에 맞춰요. `import` 줄에 맞추면 여러 줄 가져오기를 놓쳐요.

돌리는 검사가 의존(`node_modules` 등)을 쓰면 `needs`에 적어요. 적지 않으면 의존이 없는 일터에서 `Cannot find package`처럼 끝 코드 1로 끝나서 어긋남과 갈리지 않아요. 명령을 찾지 못한 것(127)은 적지 않아도 준비 안 됨으로 갈라요.

다른 언어의 "까닭 없이 건너뛴 시험" 본보기예요(`unlessAbove`는 그 언어의 주석으로 바꿔요).

| 언어 | `files` | `pattern` |
| --- | --- | --- |
| Go | `**/*_test.go` | `^\s*t\.Skip(?:f\|Now)?\(` |
| Swift (XCTest) | `**/*Tests.swift` | `^\s*throw XCTSkip\(` |
| Swift (Testing) | `**/*Tests.swift` | `^\s*@Test\(.*\.disabled\(` |
| Python (pytest) | `**/test_*.py` | `^\s*(?:@pytest\.mark\.skip\b\|pytest\.skip\()` |

## 좁게 돌리기: 세션에서는 닿는 시험만

시험 묶음이 크면 한 줄을 고쳐도 묶음 전체가 돌아요. 돌리는 검사에 `narrow`를 적으면 `neuron floor`가 `run` 대신 좁은 명령을 돌려요.

```ts
test: { run: "node ci/tests.mjs unit", paths: ["src/**", "package-lock.json"], narrow: { run: "node ci/touched-tests.mjs unit" } },
```

어느 시험이 닿나는 저장소의 명령이 정해요. 틀은 뒤에 기준 판의 커밋을 붙여 부르고 끝 코드를 읽어요(`node ci/touched-tests.mjs unit <커밋>`).

| 끝 코드 | 뜻 |
| --- | --- |
| 0 | 닿는 시험이 통과했어요 |
| 75 | 모름: 닿는 시험을 정하지 못했어요. 틀이 `run` 전체를 돌려요 |
| 126·127 | 준비 안 됨 |
| 그 밖 | 막힘 |

- 명령은 기준 커밋부터 바뀐 것 모두를 봐요: 커밋하지 않은 것, 새 파일, 지운 파일까지예요.
- 못 정하면 꼭 75로 끝내요. 0으로 끝나면 닿는 시험이 0개여도 통과예요. 가져오기 그래프만 보면 파일을 글로 읽거나 프로세스를 띄우는 시험, 시험 설정(`setupFiles`)이 가져오는 모듈을 놓쳐요. vitest의 `related`와 `--changed`가 그렇고, 닿는 시험이 없어도 0으로 끝나요.
- 고르는 스크립트나 그것이 읽는 설정이 기준 커밋 뒤 바뀌었을 때도 75로 끝내요. 바뀐 명령이 자기를 판정하지 않게 하려는 거예요.
- 시험 도구가 낸 실패 코드는 75로 새지 않게 1로 바꿔 끝내요.
- 기준 판을 모르거나 선언 파일이 바뀌었으면 좁은 명령을 부르지 않고 전체를 돌려요.
- `--ci`와 `--all`은 늘 전체를 돌려요. 좁은 통과는 전체 통과로 적지 않아요.
- 좁은 통과는 기준 커밋과 일터의 모든 파일이 같을 때만 이어받아요.
- 0.748.0부터 있어요. 그보다 낮은 판은 `narrow`를 모르고 지나가 전체를 돌려요.
- `--report`에서는 좁게 돈 결과에 `narrow: true`가 있어요. CI에서만 막힌 것과 맞대면 좁은 명령이 놓친 것을 셀 수 있어요.

## 돌리기

두 문은 같은 낱말을 받아요(아래는 neuron 문으로 적었어요. 제 문은 `neuron floor` 자리에 `neuron-floor`).

- `neuron floor`: 바뀐 경로에 닿는 검사만 돌고, 같은 입력으로 통과한 검사는 건너뛰어요. 막히면 1로 끝나요.
  - 통과 기록은 검사마다 끝나는 대로 적어요. 판이 중간에 끊겨도(시간 초과 등) 이미 통과한 검사는 다음에 다시 돌지 않아요.
  - 돌린 명령이 막힌 입력도 기억해요. 고침 없이 다시 부르면 다시 돌지 않고 지난 실패(끝 코드·출력 끝)를 바로 보여 주며 1로 끝나요. 준비 안 됨(🟡)과 세는 검사는 기억하지 않고 늘 다시 봐요.
- `neuron floor --again`: 같은 입력으로 지난번에 막힌 검사도 다시 돌려요(바깥 탓으로 막혔을 때). 통과한 검사는 그대로 건너뛰어요.
- `neuron floor --all`: 모든 검사를 골라 전체로 돌려요(`narrow`를 쓰지 않아요). 지난 전체 통과는 그대로 건너뛰어요.
- `neuron floor --ci`: 모든 검사를 통과 기록 없이 돌려요. CI는 이 문만 불러요.
- `neuron floor --ci --changed`: 통과 기록 없이, 바뀐 경로에 닿는 검사만 돌려요. 시험을 묶음으로 나눠 PR에서는 닿은 묶음만 돌리는 저장소가 써요(아래 [묶음 시험](#묶음-시험-바뀐-곳만-돌리고-검사마다-상태를-남기기)). `--all`과는 함께 줄 수 없어요.
- `--only <검사 id,…>` · `--except <검사 id,…>`: 검사를 여러 일(job)에 나눠 같이 돌릴 때 이 판이 맡을 검사예요(아래 [나눠 돌리기](#나눠-돌리기-검사를-여러-일에)). 둘은 함께 줄 수 없어요.
- `--report <파일>`: `--plan` 말고는 어느 것과도 함께 줄 수 있어요. 검사별 결과를 그 파일에 JSON으로 써요. 못 쓰면 1로 끝나요.
- `--plan`: 돌리지 않고, 같은 낱말로 돌면 돌릴 검사를 stdout에 JSON 한 줄로 내요(아래 [돌 것이 있나 먼저 묻기](#돌-것이-있나-먼저-묻기)).

기준 판은 이 차례로 골라요.

1. 환경 변수 `NEURON_FLOOR_BASE`(가지나 커밋)
2. CI가 준 PR의 기준 가지(`GITHUB_BASE_REF`). 받은 것이 GitHub의 PR 합침 커밋이면 그 첫 부모(합칠 가지의 끝)를 그대로 써요. 아니면 그 가지를 받아 두었나 보고, 없으면 가지 끝만 받아 와요
3. `origin/HEAD`, `origin/main`, `origin/master`

2·3에서 갈래 커밋을 못 찾으면(얕은 받기) 그 가지 끝과 견줘요. 원격 가지가 없으면 마지막 커밋과 견주고, 커밋이 없으면 견주지 않고 통과하며 그렇다고 적어요.

## CI

CI는 따로 검사 목록을 두지 않고 같은 문을 불러요. 검사를 더하거나 바꾸는 곳은 선언 하나예요.

```yaml
steps:
  - uses: actions/checkout@<고정한 커밋>
    with:
      fetch-depth: 2            # PR 합침 커밋과 그 첫 부모(기준 판)
      persist-credentials: false
  - uses: actions/setup-node@<고정한 커밋>
    with: { node-version: 22, cache: npm }
  - run: npm ci --ignore-scripts          # 토큰은 받는 단계에만, 설치 스크립트 없이
    env:
      NEURON_NPM_TOKEN: ${{ secrets.NEURON_NPM_TOKEN }}
  - run: npm rebuild && npm run --if-present prepare   # 설치 스크립트는 토큰 없는 단계에서
  - run: node .neuron/neuron.mjs floor --ci     # neuron을 쓰지 않으면: npx --no-install neuron-floor --ci
    env:
      NEURON_NPM_TOKEN: ${{ secrets.NEURON_NPM_TOKEN }}   # 실행기가 neuron을 비공개 레지스트리에서 받는다(neuron-floor로 부르면 빼요)
```

- `fetch-depth: 2`면 PR에서 받은 합침 커밋의 첫 부모가 곧 기준 판이라, 열쇠도 받아 오기도 필요 없어요. `persist-credentials: false`여도 돼요.
- `fetch-depth`를 1로 두면 기준 가지를 받아 와야 해서 checkout이 열쇠를 남겨 둬야 해요. 받지 못하면 짐작하지 않고 실패하고, `fetch-depth: 2`를 주라고 알려요.
- `node .neuron/neuron.mjs floor`도 받는 단계예요. 실행기가 neuron 꾸러미를 비공개 레지스트리에서 받아 띄우니, `neuron check` 단계처럼 토큰을 줘요. 빼면 `E401`로 "받지 못했어요(인증)" 하며 실패해요. 깔린 `neuron-floor`를 `npx --no-install`로 부르면 받지 않으니 토큰을 주지 않아요.
- 받는 단계는 neuron이 만드는 검사 워크플로와 같은 모양이에요. 토큰을 준 `npm ci`가 설치 스크립트까지 돌리면 모든 의존의 스크립트가 토큰을 읽어서, 받기는 `--ignore-scripts`로 하고 스크립트는 토큰 없는 `npm rebuild`로 돌려요.
- 비공개 꾸러미를 일부러 받지 않는 저장소(neuron을 `optionalDependencies`에 두고 `npm ci --omit=optional`로 까는 등)는 검사 바닥을 돌리는 일에서만 빼지 않고 받아요. 빼면 문이 없어요.
- 돌리는 검사가 데이터베이스 같은 서비스를 쓰면 `floor --ci`는 그 서비스를 띄우는 일(job)에서 돌려요. 문을 둘로 나누지 않아요. 서비스 없는 일에서 돌리면 그 검사가 막혀요.
- **어느 판으로 도나**: 두 길이 있어요. 아래 "CI에서 띄우는 두 길"을 봐요.
- `npx`에는 `--no-install`을 붙여요. 공개 npm의 같은 이름은 우리 꾸러미가 아니라, 깔리지 않았을 때 받아 오면 다른 것이 돌 수 있어요.

## CI에서 띄우는 두 길

`node .neuron/neuron.mjs floor`의 실행기는 neuron 꾸러미를 어디서 가져오나로 두 길이 있어요. 들인 저장소마다 처음 걸린 곳이 여기였어요(2026-11-21).

| 길 | 그 단계에 주는 것 | 틀의 판 | 토큰 |
| --- | --- | --- | --- |
| lock 판 | `NEURON_PACKAGE_DIR: ${{ github.workspace }}/node_modules/<그 꾸러미>` | lock에 적은 판(올리는 PR이 따로 없어, 손으로 올리지 않으면 그대로 멈춰 있어요) | 필요 없어요(받지 않아요) |
| 최신 판 | `NEURON_NPM_TOKEN: ${{ secrets.NEURON_NPM_TOKEN }}` | 레지스트리의 최신 판(`neuron check`와 같아요) | 필요해요(빼면 `E401`) |

**권하는 길은 최신 판이에요.** 새 판 받기 PR을 걷어서(0.678.0), lock 판을 쓰면 틀의 고침이 들어오지 않아요. 막는 판정이 PR 없이 바뀔 수 있는 대신, 저장소마다 판을 올리는 PR과 그 CI가 없어요.

lock 판은 같은 커밋이 언제 돌려도 같은 답이어야 하거나 검사 단계에 토큰을 둘 수 없을 때만 써요. 그때는 판을 올리는 때를 저장소가 스스로 정해요.

`neuron check`(만든 파일·의도 판·`@until` 기한)도 바닥의 검사 하나로 넣을 수 있어요: `made: { run: "node .neuron/neuron.mjs check", paths: ["**"] }`. 워크플로 한 장(`dna.yml`)을 따로 돌리지 않아 러너 준비 시간이 들지 않아요. 이 검사는 원천을 읽으니 그 단계에 원천 키도 줘요.

선언 없이 도는 저장소에서는 `neuron check`가 돌지 않아요. 지울 날은 `neuron until`이 봐요: 저장소의 파일만 읽어 선언도 열쇠도 필요 없고, 지난 `@until`이 있으면 1로 끝나요. 다만 `.neuron/neuron.mjs`는 세션을 열 때 생기는 파일이라 그런 저장소의 CI에는 없어요. 그래서 PR 검사에 넣지 않고, neuron을 둔 한 곳에서 저장소들을 하루 한 번 받아 같은 판정으로 봐요. 날은 PR이 아니라 시간이 지나게 하기 때문이에요.

처음 들인 저장소 셋의 꼴이에요(2026-11-21):
- Node 저장소에서 돌리는 검사(타입 검사·시험)와 세는 검사를 함께 선언: 최신 판으로 띄웠어요.
- Swift 저장소에서 처음: 검사 일이 neuron을 개발 의존으로 깔고 `floor --ci`를 불러요. 최신 판으로 띄웠어요.
- 시험을 주인별 묶음으로 나눈 저장소: lock 판(토큰 없음)으로 띄웠어요. `--ci`가 PR마다 모든 묶음을 돌리고 묶음마다 상태를 가르지 못하는 것에 걸려, 아래 묶음 시험(`--changed`·`--report`)이 생겼어요.

## 묶음 시험: 바뀐 곳만 돌리고 검사마다 상태를 남기기

시험을 주인별 묶음으로 나눈 저장소도 묶음을 검사 하나씩으로 선언에 넣어요. 그러면 에이전트의 `neuron floor`도 바뀐 묶음만 돌려요. 문은 하나 그대로예요.

```ts
floor: {
  // 바뀌면 모든 검사를 고르는 공용 파일(검사마다 paths에 또 적지 않아요)
  always: ["package.json", "package-lock.json", "tsconfig.json", ".github/workflows/test.yml"],
  // 모르는 경로가 바뀌면 모두(이 칸이 없으면 고르지 않아요).
  // by: 경로를 가져가는 것으로 세는 검사(넓은 typecheck·bounds는 빼요) · quiet: 알지만 아무것도 고르지 않는 길
  unclaimed: { select: "all", by: ["test-phone", "test-seat"], quiet: ["*.md", ".neuron/**", ".claude/**", ".gitignore"] },
  checks: {
    typecheck: { run: "npx --no-install tsc", paths: ["src/**", "test/**"], needs: { node_modules: "npm ci" } },
    // 무엇이 바뀌든 도는 묶음: paths "**"로 늘 골리고, by에 넣지 않아 모르는 경로를 가리지 않아요
    bounds: { run: "npx --no-install vitest run test/bounds", paths: ["**"], needs: { node_modules: "npm ci" } },
    "test-phone": { run: "npx --no-install vitest run src/phone", paths: ["src/**", "!src/seat/**"], after: ["typecheck"], needs: { node_modules: "npm ci" } },
    "test-seat": { run: "npx --no-install vitest run src/seat", paths: ["src/seat/**"], with: ["test-phone"], after: ["typecheck"], needs: { node_modules: "npm ci" } },
  },
},
```

- `paths`의 `!` 앞머리는 빼기예요. 빼기 아닌 글롭 하나에 맞고 빼기 어느 것에도 맞지 않으면 닿아요. 맡는 길(`.neuron/contracts.json`의 `owns`, `contracts/owns`)과 같은 판정이라 묶음 표의 맡는 길을 그대로 옮겨 적어요.
- `with`: 그 검사들이 골리면 이 검사도 골라요. 끌린 검사가 또 끌어요(위에서 `test-phone`이 골리면 `test-seat`도 돌아요). 기대는 쪽이 바뀌면 기대는 묶음도 돌리는 데 써요.
- `after`: 그 검사들 뒤에 돌고, 그 가운데 하나라도 막히면 돌지 않아요(`skipped`). 형 검사가 깨진 PR에 묶음 시험을 다 돌리지 않게요. `after`는 고르지 않아요(고르기는 `paths`·`with`). 앞 검사가 골리지 않았거나 지난번에 통과했으면 그냥 돌아요.
- 모르는 경로는 `quiet`에 닿지 않고, `by`의 검사(없으면 모든 검사) 경로 어디에도 닿지 않는 바뀐 경로예요. `by`에서 뺀 검사도 제 경로로는 그대로 골려요. 넓은 글롭의 검사(타입 검사, 세는 검사의 `count.files`)를 `by`에 넣으면 그 글롭이 새 파일을 가려 "모르면 모두"가 켜지지 않아요. 빼기 없는 `"**"`를 가져가는 검사가 있으면 한 번도 켜지지 않아서 선언이 막아요.
- `quiet`은 모르는 경로로 세지 않을 뿐이에요. 그 경로에 닿는 검사(`bounds`처럼)는 골리고, `always`가 이겨요.
- `unclaimed`가 있으면 일터에서는 추적하지 않은 새 파일 하나로도 모두 골라요(바뀐 경로에 새 파일이 들어가요). 무시할 파일은 `.gitignore`에 적어요.
- 선언 파일은 선언의 `always`와 따로 판정해요. `always`에 빼기를 적어도 선언 파일이 바뀌면 모두 골라요.
- 바뀐 경로를 git에서 읽지 못하면 고르지 않고 문이 1로 끝나요(조용히 아무것도 안 돌리지 않아요).

CI는 PR에서는 바뀐 곳만, main에서는 모두 돌리고, 검사별 결과를 파일로 받아 검사마다 상태를 남겨요. main에 민 커밋은 기준 판이 그 커밋 자신이라 `--changed`여도 모두 골라요(아래).

```yaml
  - run: node .neuron/neuron.mjs floor --ci --changed --report floor-report.json
  - if: always() && hashFiles('floor-report.json') != ''
    run: |   # 검사마다 커밋 상태 floor/<검사 id>
      jq -r '.checks | to_entries[] | "\(.key) \(.value.result)"' floor-report.json | while read -r id result; do
        case "$result" in pass|untouched|cached) state=success ;; *) state=failure ;; esac   # skipped는 failure
        gh api "repos/${{ github.repository }}/statuses/${{ github.event.pull_request.head.sha || github.sha }}" -f state="$state" -f context="floor/$id" -f description="$result"
      done
    env: { GH_TOKEN: "${{ github.token }}" }   # 일(job)에 permissions: statuses: write
```

- 검사별 결과의 모양은 [contract.ts](../src/floor/contract.ts)의 `FloorReport`예요(`v` 3). `result`는 `pass`·`fail`·`unready`(준비 안 됨)·`untouched`(닿지 않아 돌지 않음)·`cached`(같은 입력으로 지난번에 통과)·`skipped`(앞 검사 `after`가 막혀 돌지 않음, `after`에 그 검사들)·`elsewhere`(이 판이 맡지 않음, `--only`·`--except`) 가운데 하나예요. 막는 것은 `fail`과 `unready`뿐이에요(`skipped`는 앞 검사가 이미 막아요). 모르는 `result`는 통과로 읽지 않아요.
- `v` 1(0.415.0)에는 `skipped`가, `v` 2(0.528.0 앞)에는 `elsewhere`와 `scope`가 없었어요. `v`를 보고 읽어요.
- 선언의 검사는 돌지 않았어도 모두 실려요. 실리지 않은 검사를 통과로 짐작하지 않아요.
- 선언이 틀려 돌지 않았으면 파일을 쓰지 않아요(문은 1로 끝나요).
- 상태는 PR 머리 커밋에 남겨요. `pull_request`에서 `github.sha`는 PR 머리가 아니라 GitHub이 지은 합침 커밋이라, 거기 남긴 상태는 PR에 보이지 않아요.
- `--changed`는 기준 판과 견줘 바뀐 경로로 골라요. 기준 판이 지금 커밋 자신이면(main에 민 커밋, 원격 가지가 없는 일터) 견줄 것이 없어서, 아무것도 돌리지 않고 초록이 되지 않게 모든 검사를 고르고 그렇다고 적어요(`select`는 `all`). 민 커밋만 보려면 `NEURON_FLOOR_BASE: ${{ github.event.before }}`를 줘요.
- 선언 파일이나 `always`가 바뀌면 `--changed`여도 모든 검사를 골라요.
- 위 예는 `untouched`·`cached`도 success로 남겨요. 그 상태를 배포·출시 문이 "이 커밋에서 돌아 통과했다"로 읽는 저장소라면, 그 상태는 모두 돈 커밋(main)에서만 남기거나 `untouched`를 다른 상태로 남겨요.

## 나눠 돌리기: 검사를 여러 일에

바닥 전체가 한 일(job)의 시간 상한에 걸리면, 같은 문을 여러 일에서 부르고 일마다 맡을 검사를 줘요. 검사를 더해도 빠지지 않게 마지막 일은 `--except`로 "나머지"를 맡아요.

```yaml
  # 일 A
  - run: node .neuron/neuron.mjs floor --ci --changed --only test-seat --report floor-a.json
  # 일 B
  - run: node .neuron/neuron.mjs floor --ci --changed --except test-seat --report floor-b.json
```

- 고르기(바뀐 경로·`with`·`always`·`unclaimed`)는 나누지 않았을 때와 같아요. 모든 검사로 고른 뒤, 맡은 검사만 남겨요.
- 맡은 검사의 앞 검사(`after`)도 맡아요(앞의 앞도). 그래서 앞 검사(타입 검사 등)는 여러 일에서 돌 수 있고, 그 일에서 앞 검사가 막히면 뒤 검사는 `skipped`예요.
- 맡지 않은 검사는 `elsewhere`로 실려요. 결과의 `scope`에 그 판이 맡은 검사 id가 있어요(나누지 않으면 `null`).
- 선언에 없는 id를 주거나 `--except`가 모두 빼면 돌지 않고 1로 끝나요(결과 파일도 쓰지 않아요).
- 합치기: 검사마다 `elsewhere`가 아닌 칸을 모아요. 한 검사가 여러 일에서 돌았으면 어느 하나라도 `fail`·`unready`면 막힘이에요. 어느 일에서도 `elsewhere`뿐인 검사는 돌지 않은 것이라 통과로 읽지 않아요.

```sh
jq -s 'map(.checks | to_entries[] | select(.value.result != "elsewhere")) | group_by(.key)
  | map({ key: .[0].key, value: (map(.value) | (map(select(.result == "fail" or .result == "unready")) | first) // .[0]) }) | from_entries' floor-a.json floor-b.json
```

## 돌 것이 있나 먼저 묻기

나눈 일마다 의존 깔기·짓기를 한 뒤에야 "고를 것 없음"을 알면 그 준비가 헛돌아요. 같은 낱말에 `--plan`을 더하면 돌리지 않고 고를 검사만 알려 줘요. 고르는 판정은 돌 때와 하나라 두 답이 어긋나지 않아요.

```sh
node .neuron/neuron.mjs floor --ci --changed --only test-seat --plan
# {"v":1,"base":"<sha>","select":"changed","why":null,"changed":3,"scope":["typecheck","test-seat"],"run":[]}
```

- 모양은 [contract.ts](../src/floor/contract.ts)의 `FloorPlan`이에요(`v` 1). `run`은 이 판이 맡은 검사 가운데 고른 것(도는 차례)이에요. **비었을 때만** 이 일을 준비 앞에서 끝내요.
- 통과 기록과 `needs`는 보지 않아요. 그래서 준비(의존 깔기) 없이 물을 수 있고, `run`에 든 검사도 돌 때 `cached`·`unready`일 수 있어요.
- 견줄 것을 모르면 빼지 않아요: 기준 판이 지금 커밋 자신이면 모두 고르고(`why`가 `self-base`), 기준 판이 없으면 일터의 모든 파일을 바뀐 것으로 봐요(돌 때와 같아요). 선언이 틀렸거나 맡을 검사를 못 고르면 1로 끝나고 stdout에 아무것도 쓰지 않아요.
- 묻는 일도 돌 때와 같은 기준 판을 봐야 해요: 같은 checkout(`fetch-depth`)과 같은 `NEURON_FLOOR_BASE`로 불러요.
- neuron 꾸러미를 의존 깔기 없이 받으려면 `NEURON_PACKAGE_DIR`를 주지 말고 `NEURON_VERSION`에 판(잠금 파일의 판)을 줘요. `.neuron/neuron.mjs`가 꾸러미 하나만 `npm exec`로 받아 띄워요(받기 토큰은 조직 값 `registry.tokenEnv`의 환경 변수).

## 들이는 차례

1. 지금 CI가 돌리는 검사 명령을 `run` 검사로 옮겨요. 각 검사에 `paths`를 적어요.
2. CI의 검사 단계를 위의 문 하나(`--ci`)로 바꿔요.
3. 원칙 하나를 세는 검사로 더해요. 옛 어긋남은 기준선이 되니 바로 켜도 돼요.
4. neuron을 쓰면 `neuron apply`로 지시 글에 문 한 줄을 실어요(검사 바닥은 neuron 0.408.0부터라 그보다 옛 판에서는 이 줄이 나오지 않아요). 에이전트는 올리기 전에 `neuron floor`를 불러요. neuron을 쓰지 않으면 그 저장소의 지시 글에 `npx --no-install neuron-floor` 한 줄을 손으로 적어요.

## 없는 곳이 보이는 곳

- neuron을 쓰는 저장소에서 선언에 `floor` 칸이 없으면 `neuron check`가 알림(note) 한 줄을 내요(키 `floor:none`). 막지 않고, 늘 실리는 지시 글도 늘리지 않아요. 어느 검사를 둘지는 그 저장소가 골라요.
- `neuron repos`는 프로젝트 목록의 저장소 칸을 따라 저장소마다 기본 가지의 선언(`neuron.config.ts`·`neuron.config.mts`·`floor.json`)을 읽어, 검사 바닥이 있는 곳과 없는 곳을 한 표로 내요(`--json`도 돼요). 선언은 돌리지 않고 글로 읽어요. 글로 가를 수 없거나(펼침 `...`, 칸 값이 이름이나 부름) 못 읽었으면 짐작하지 않고 "모름"에 까닭과 함께 넣어요.
- `neuron repos`는 부른 쪽의 gh 로그인(또는 `GH_TOKEN`)으로 읽어요. 그 로그인이 볼 수 없는 저장소는 "못 읽음"에 들어요. 다른 열쇠로 돌아가지 않아요.

## 판 올림으로 따라오는 것과 저장소가 적는 것

| 무엇 | neuron을 쓰는 저장소 | neuron을 쓰지 않는 저장소 |
| --- | --- | --- |
| 틀(고르기·견주기·막는 글) | 최신 판 길이면 저절로 따라와요 | `<범위>/<제품>-floor` 판을 올려요 |
| 지시 글의 문 한 줄 | `floor` 칸이 있으면 `neuron apply`가 실어요 | 손으로 적어요 |
| 어느 검사를 둘지(선언) | `neuron.config.ts`의 `floor`에 손으로 | `floor.json`에 손으로 |
| CI 단계 | 저장소의 워크플로에 손으로(서비스가 있는 일에서) | 같아요 |
| 받을 곳(`.npmrc`) | neuron이 만들어요 | 손으로 적어요 |

선언과 CI 단계는 저장소 몫이에요. 무엇을 검사로 삼나와 그 검사가 어느 일에서 돌 수 있나는 저장소마다 다르기 때문이에요.
