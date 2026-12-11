# 선언 레퍼런스

저장소 하나의 원하는 상태는 선언 파일 하나에 있어요. 저장소 뿌리의 `neuron.config.ts`(또는 `neuron.config.mts`)가 `defineConfig({ … })`를 기본으로 내보내요. dna는 이 선언에서 지시 글·훅·허락·CI·사본을 만들어요(`plan`으로 보고 `apply`로 쓰고 `check`로 어긋남을 봐요).

이 글의 칸 목록은 선언의 모양(`src/setup/domain/config.ts`의 `DnaConfig`)과 같아요. 코드에 칸이 생기거나 빠지면 `src/framework-docs.test.ts`가 이 글과 맞대 봐서 막아요. 안 쓰게 된 칸(`@deprecated`, `@until`)은 싣지 않아요. 옛 선언은 그대로 읽히고, check가 무엇으로 바꿀지 알려요.

칸마다 따로 켜고 꺼요. `project`만 꼭 있어야 하고, 나머지는 빼면 그 기능을 세우지 않아요.

```ts
import { defineConfig } from "<dna 꾸러미>";

export default defineConfig({
  project: { name: "my-app" },
  intent: {
    source: { kind: "file", origin: "/srv/my-app-source" },
    dir: ".dna/intents",
    docs: [{ topic: "rules", doc: "<원천 문서 id>", layer: "rule" }],
    code: { roots: ["src"], test: "\\.test\\.ts$" },
  },
  ci: { provider: "github" },
});
```

## 프로젝트

| 칸 | 뜻 |
| :-- | :-- |
| `project` | 이 프로젝트의 이름표예요. 꼭 있어야 해요 |
| `project.name` | 프로젝트 이름(꼭). 지시 글 제목과 알림에 써요 |
| `project.id` | 원천의 프로젝트 목록에서 이 프로젝트의 자리 id. 비우면 `intent.home`으로 목록에서 찾아요 |
| `project.about` | 한 줄 설명 |
| `project.names` | 다른 이름(사람이 읽는 메모예요. 검사는 보지 않아요) |
| `project.grants` | 적지 않아요. 선언 없는 자리(프로젝트 id로 선 자리)가 목록 칸 "받는 문서"에서 싣는 선언한 권한이에요: 키 모양 검사(`check`)가 넘침으로 세지 않게요 |
| `bare` | 저장소 없는 자리(선언 파일 없이 프로젝트 id로 세운 자리)에서 dna가 만드는 표시예요. 손으로 적지 않아요 |

## 의도

뜻은 [의도 모델](intent-model.md)에 있어요.

| 칸 | 뜻 |
| :-- | :-- |
| `intent` | 의도 층을 켜요: 원천 문서를 사본으로 받고, 지시 글에 싣고, 코드의 구현 표시를 검사해요 |
| `intent.source` | 원천 종류와 그 설정: `{ kind?, origin?, originEnv?, keyEnv?, … }`. `kind`를 비우면 조립 지점(구현 예를 골라 틀에 넘기는 한 곳)이 고른 기본 종류예요. 받는 칸과 기본값은 종류마다 달라서, 종류의 선언 쪽(`SourceKind.resolve`)이 읽고 틀린 칸을 알려요. 키 값은 적지 않고 키가 든 환경 변수 이름(`keyEnv`)만 적어요. 종류는 [원천 어댑터 짓는 법](source-adapter.md)을 봐요 |
| `intent.docs` | 사본 이름(`topic`)마다 원천 문서 id(`doc`)와 층(`layer`: `product-principle`·`spec`·`guide`·`rule`·`context`), 같은 층에 여럿 둔 까닭(`why`)의 목록. 메타·전역 원칙은 dna가 알아서 적지 않아요 |
| `intent.dir` | 사본 폴더(저장소 뿌리 기준) |
| `intent.code` | 구현 표시(`@intent`)를 찾을 곳 |
| `intent.code.roots` | 찾을 폴더들 |
| `intent.code.exts` | 볼 확장자(비우면 `DEFAULT_CODE_EXTS`) |
| `intent.code.test` | 시험 파일을 가리는 정규식 글. 맞는 파일의 표시는 시험으로 세요 |
| `intent.owns` | 이 저장소가 주인인 원천(`topic`). 이 저장소의 키로 고칠 수 있어야 하고, 못 고치면 check가 사람 할 일로 알려요 |
| `intent.home` | 원천에서 dna 몫 문서(선언한 원천·제보·메모리)를 모은 자리의 id. 원천이 그 밖에 있거나 그 안에 그냥 문서가 섞이면 check가 알려요 |
| `intent.space` | 주인인 원천이 있어야 할 원천 공간의 id. 그 밖에 있는 원천을 check가 알려요 |
| `intent.changelog` | 의도 바뀐 기록 데이터베이스의 id. 만들기는 `intent log init` |
| `intent.when` | 이 저장소에 맞는 적용 조건들(예: "서버"). 적으면 조건이 맞지 않는 원칙은 지시 글에 id만 남아요. 비우면 모두 실어요 |
| `intent.shelves` | 선언에 적지 않아요. 프로젝트 목록 칸 "받는 선반"에서 이 세션이 받는 선반(규칙·맥락·메모리 자리와 받는 줄)을 dna가 채워요. 선반마다 지시 글에 "선반: <이름>" 절이 생기고 줄의 깊이(`full`·`line`·`index`·`none`)대로 실려요. 받는 줄이 없으면 비어 지시 글이 그대로예요. 쓰는 법은 [선반](shelves.md) |
| `intent.excludes` | 선언에 적지 않아요. 같은 칸 "받는 선반"의 `빼기:<조직 규칙 id>; 왜=<까닭>` 줄과 받는 묶음(`묶음:<묶음 행 id>`)의 빼기 줄에서 이 세션의 것을 dna가 채워요. 그 조직 규칙은 이 자리의 지시 글에서 빠지고 "이 자리에서 뺀 조직 규칙" 한 줄이 남아요(판은 그대로). 까닭은 꼭 적고 메타 원칙은 못 빼요. 쓰는 법은 [선반](shelves.md) |
| `intent.whenPaths` | 적용 조건 → 이 저장소에서 그 조건이 걸리는 글롭. 그 파일을 만질 때 그 조건의 원칙 전문이 실려요 |

## 작업 기록·제보·사본

| 칸 | 뜻 |
| :-- | :-- |
| `worklog` | 일 하나마다 작업 문서를 남기는 작업 기록을 켜요 |
| `worklog.origin` | 작업 기록 도구의 주소. 그 도구가 내는 훅 묶음을 받아 깔아요 |
| `worklog.calendar` | 할 일 줄을 두는 캘린더 |
| `worklog.calendar.name` | 그 캘린더의 이름 |
| `worklog.calendar.id` | 그 캘린더의 id |
| `worklog.docs` | 작업 문서를 모으는 문서 |
| `worklog.docs.name` | 그 문서의 이름 |
| `worklog.docs.id` | 그 문서의 id |
| `worklog.tasks` | 할 일 줄을 쓰나. 비우면 `WORKLOG_TASKS_DEFAULT`(쓰지 않음)를 따라요 |
| `feedback` | 이 서비스에 들어온 제보를 받는 함을 켜요 |
| `feedback.inbox` | 제보 데이터베이스의 id(`feedback init`이 만들어요) |
| `copy` | 따로 내는 꾸러미의 경로를, 꾸러미를 받지 않고 dna가 만든 사본 파일로 둬요(레지스트리 토큰 없이 빌드할 때) |
| `copy.dir` | 사본을 둘 폴더 |
| `copy.paths` | 사본으로 둘 꾸러미 경로들(`<꾸러미>/<경로>`) |

## 일·주인·계약

| 칸 | 뜻 |
| :-- | :-- |
| `routines` | 이름 → `{ conv, at, everyHours?, weekday?, method }`. 사람이 시키지 않아도 정해진 때에 도는 일이에요. `conv` 대화에 `at`(하루 안의 때와 시간대, 예 `"10:47+09:00"`)부터 `everyHours`(기본 24)마다 깨움을 걸고, 깬 세션이 `routine <이름>`으로 볼 범위를 받아 `method` 문서를 따라요 |
| `products` | 제품 표(제품마다 주인이 하나인 표)를 켜요 |
| `products.table` | 제품 표 데이터베이스의 id(`products init`이 만들어요). 표는 꾸러미 사본으로 퍼지고 주인이 하나인지 check가 봐요 |
| `contracts` | 제품 이름 → 그 제품의 계약 경로 글롭들, 또는 `{ paths, owns }`(`owns`는 그 제품이 맡는 길, `!`는 빼기). apply가 `.neuron/contracts.json`을 만들어요. 표에 없는 이름, 맞는 파일이 없는 글롭, 두 제품의 `owns`에 든 파일은 check가 막아요 |
| `pushers` | 미리 허락한 손: 이름 → `{ actor, paths }`. 그 손이 그 길만 바꾼 PR은 주인 표시를 기다리지 않아요. 새 판 받기 손은 dna가 스스로 싣고, 길만 좁히려면 `{ paths }`만 적어요 |
| `vault` | 이 일터의 에이전트가 비밀 값을 써야 할 때 켜요 |
| `vault.names` | 쓸 금고 항목 이름들. 열쇠는 이 이름만 열어요 |
| `permissions` | 에이전트가 묻지 않고 하는 일·하지 않는 일을 원천에서 받아요. 선언하면 dna가 하네스의 권한 목록 전체의 주인이 돼요 |
| `permissions.doc` | 허락 데이터베이스의 id(행 하나가 까닭 하나, 칸은 규칙·종류) |

## CI·러너·도구

| 칸 | 뜻 |
| :-- | :-- |
| `ci` | CI에 `check`를 걸고, 켠 기능이 읽는 비밀을 단계의 환경으로 넘겨요 |
| `ci.provider` | CI 종류(지금은 `"github"`) |
| `ci.node` | CI의 Node 판 |
| `ci.check` | `false`면 check 워크플로를 만들지 않아요(저장소가 제 CI에서 `check`를 돌릴 때) |
| `ci.update` | 새 판 받기 예약 일. 비우면 켬(하루 두 번), `false`면 꺼요 |
| `ci.update.cron` | 새 판 받기의 예약(cron 글) |
| `ci.update.merge` | `false`면 새 판 PR을 열기만 하고 합치기는 사람이 해요(기본은 검사가 모두 초록이면 스스로 합쳐요) |
| `runner` | 자체 러너 |
| `runner.mac` | 여러 저장소가 나눠 쓰는 Mac 한 대 |
| `runner.mac.label` | 이 저장소에 등록한 러너 라벨(`runs-on: [self-hosted, <label>]`) |
| `runner.mac.slots` | Mac 전체에서 무거운 명령이 함께 도는 자리 수(기본 2) |
| `runner.mac.cacheDays` | 이 날수 동안 쓰지 않은 캐시를 지워요(기본 7) |
| `tools` | 쓸 플랫폼 도구 이름 → 그 도구의 설정. 설정의 모양과 검사는 도구가 정해요 |

## 지시 글·세션

| 칸 | 뜻 |
| :-- | :-- |
| `context` | 에이전트가 세션마다 읽는 지시 글. check가 크기와 겹침을 봐요 |
| `context.budget` | 에이전트 하나의 상한(글자 수, 기본 `DEFAULT_CONTEXT_BUDGET`). 기본보다 크면 `why`가 있어야 해요 |
| `context.maxListed` | 세션마다 이름이 실리는 의도 수의 상한(기본 `ALWAYS_RULES_MAX`). 기본보다 크면 `why`가 있어야 해요 |
| `context.why` | 상한을 올린 까닭 |
| `context.sessionHooks` | dna가 모르는 훅이 세션을 열 때 넣는 글의 파일들(크기를 함께 세요) |
| `context.split` | 전역 원칙을 전문 대신 색인(굵은 문장 + id)으로 실어요(기본 켬). 전문은 `intent show <id>` |
| `metrics` | 규칙 효과 재기(막은 것·샌 것·턴·호출 이벤트)를 켜요. `metrics: {}`면 켬이고, 보낼 곳은 dna가 정해요 |
| `session` | 따로 연 세션들이 같은 판을 보게 하는 세션 잇기. 원천은 `intent.source`와 같아요 |
| `session.memory` | 프로젝트 메모리 |
| `session.memory.doc` | 프로젝트 메모리 문서의 id. 사실 한 줄씩 두고, 규칙은 두지 않아요 |
| `session.brief` | 지금 하는 일·최근 결과를 원천이 그때 계산해 돌려주는 길 |
| `session.brief.path` | 그 길의 경로 |
| `session.mirror` | 에이전트 자기 메모리에 쓴 사실을 프로젝트 메모리로 옮기나: `"project"`(비우면 이것)나 `"off"` |
| `derive` | apply가 파일을 바꾼 뒤 저장소 뿌리에서 차례로 돌리는 명령들. 사본에서 저장소가 스스로 만드는 파일을 다시 만들어요 |
| `guards` | 턴 끝 검사(기본 켬): 이 턴에 고친 파일에 닿는 시험만 돌리고, 깨지면 한 번 막아요. `false`면 꺼요 |
| `guards.run` | 돌릴 명령(뒤에 고른 시험 파일을 붙여요). 비우면 vitest 저장소는 `npx vitest run`, 그 밖엔 돌리지 않아요 |
| `guards.timeoutSec` | 넘으면 막지 않고 끝내요(기본 `GUARD_TIMEOUT_SEC`) |
| `floor` | 검사 바닥: `dna floor` 한 문이 바뀐 경로로 골라 돌리는 검사들. 세는 검사는 기준 판보다 늘 때만 막아요(들이는 법 [docs/floor.md](floor.md)) |
| `floor.checks` | 검사 id → 검사(`count` 세는 검사나 `run` 돌리는 검사 하나, `paths`(`!` 앞머리는 빼기)·`why`·`link`·`instead`, `with`(그 검사들이 골리면 같이)·`after`(그 검사들 뒤에, 막히면 돌지 않음), 돌리는 검사는 `needs`도: 돌기 전에 있어야 하는 경로 → 만드는 명령, 기준 판을 읽는 명령이면 `base: true`: 기준 판이 바뀌면 지난 통과를 쓰지 않고 다시 돌아요). 세는 검사는 `why`·`link`·`instead`가 비면 선언이 실패해요 |
| `floor.always` | 바뀌면 모든 검사를 고르는 공용 파일(글롭). 선언 파일은 늘 들어가요 |
| `floor.unclaimed` | 모르는 경로(`by`의 검사·`always`·`quiet` 어디에도 닿지 않는 경로)가 바뀌면 고를 것. 없으면 고르지 않아요 |
| `floor.unclaimed.select` | `all`: 모두 골라요(지금은 이것 하나) |
| `floor.unclaimed.by` | 경로를 가져가는 것으로 세는 검사 id(없으면 모든 검사). 넓은 글롭의 검사(타입 검사·`**`)를 빼요 |
| `floor.unclaimed.quiet` | 알지만 아무것도 고르지 않는 경로(글롭, `!` 빼기): 모르는 경로로 세지 않아요 |
| `skills` | 받을 스킬 이름들(선반에서). 선반에 없는 이름은 막아요. 선반 목록은 `skills` |
