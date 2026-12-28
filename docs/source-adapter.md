# 원천 어댑터 짓는 법

원천은 의도(원칙·개념·명령·규칙·맥락), 프로젝트 메모리, 제보, 바뀐 기록 같은 문서를 두는 저장이에요. neuron은 원천을 포트 둘로만 알고, 저장 하나하나는 그 포트를 지키는 어댑터(원천 종류)로 끼워요. 이 글은 새 원천 종류 하나를 더하는 차례예요.

세 칸으로 보면(선은 [틀·끼울 자리·우리 층의 선](framework-line.md)), 포트와 종류 표의 모양은 틀이고, 원천 종류 하나는 끼울 자리의 구현 예이며, 어느 종류를 쓰고 그 주소가 어디인지는 선언(우리 층)이 정해요.

## 낱말

- **집:** 원천 안에서 neuron 몫 문서(의도 원천·메모리·제보 등)를 모은 자리 하나예요(선언의 `intent.home`). `SourceAdmin`이 빈 원천에 집을 만들어요.
- **부분:** 집 안의 문서 하나(예: 프로젝트 메모리, 제보함). 프로젝트 DB의 행 하나가 부분 하나예요.
- **제안함:** 저장소가 고칠 수 없는 위 층 문서(전역 원칙 등)에 고침을 제안으로 두는 곳이에요. 종류의 `box`가 제안함이 집의 부분인지 정해요.
- **조립 지점:** 구현 예를 골라 틀에 넘기는 한 곳이에요. 종류 표(`SOURCE_KINDS`)도 조립 지점이 넘기는 값이고, 그 표의 `default`(선언이 `kind`를 비웠을 때의 종류)를 고르는 것은 우리 층이에요. 틀은 그 값을 받기만 해요.
- **입구 스크립트:** 저장소의 `.neuron/*.mjs`예요. 새 세션엔 `node_modules`가 없어서 꾸러미가 함수를 글로 옮겨 실은, 의존성 없는 스크립트예요(아래 "왜 표가 여럿인가").

## 무엇을 지키나: 포트 둘

계약은 `src/contracts/source.ts` 한 곳이에요.

| 포트 | 하는 일 | 누가 부르나 |
| :-- | :-- | :-- |
| `Source` | 문서·데이터베이스 하나를 읽고(`read`·`rows`), 행을 더하고(`add`), 칸 값·글을 바꾸고(`set`·`setText`·`append`), 칸·문서를 더해요(`addFields`·`addDoc`) | 사본 받기, 메모리, 제보, 의도 바꾸기 |
| `SourceStore` | 프로젝트 DB(행 하나가 부분 하나)를 다뤄요: 부분 만들기(`provision`), 칸 보기·더하기, 부분 목록(`parts`), 있는 자리를 부분으로 삼기(`claim`) | 세우기(init·apply·check) |

포트의 모든 답은 `Result`(성공 `{ ok: true, … }`, 실패 `{ ok: false, … }`)예요. 어댑터는 던지지 않고 실패를 돌려줘요. 모르는 것은 짐작하지 않고 분명히 실패해요.

## 왜 표가 여럿인가

neuron은 같은 원천을 두 자리에서 불러요.

- **꾸러미 안**(세우기·check·의도 바꾸기): 보통 모듈이라 무엇이든 가져와요.
- **의존성 없는 입구 스크립트**(`.neuron/*.mjs`, 세션 훅): 새 세션엔 `node_modules`가 없어서, 꾸러미가 함수를 글로 옮겨 실어요. 옮겨 실은 함수는 다른 모듈의 이름을 부르지 못해요.

그래서 원천 종류 하나는 "선언을 읽는 쪽", "요청을 짓고 답을 읽는 길", "키 묻기", "꾸러미의 어댑터"로 나뉘고, 그 구현을 조립 지점의 깔린 원천 표(보기 조립은 `src/__fixtures__/example-assembly.ts`의 `EXAMPLE_SOURCES`)에 종류 이름(`kind`) 한 줄로 모아 달아요. 틀은 이 표의 모양(`InstalledSources`)만 알고 어느 종류도 이름으로 부르지 않아요. 고르는 함수는 표를 받아 지어요: 원천 쪽은 `src/source/adapters/kinds.ts`의 `sourceLookups`, 꾸러미 쪽은 `src/setup/adapters/sources.ts`의 `setupSourceLookups`예요.

| 한 줄의 칸 | 모양 | 드는 것 |
| :-- | :-- | :-- |
| `kind` | `SourceKind` | 선언 쪽(순수) |
| `wire` | `SourceWire` | 요청 짓기·답 읽기(입구에 옮겨 실림) |
| `probe` | `KeyProbe` | 키가 가리키는 공간·이름을 묻는 길(입구에 옮겨 실림) |
| `adapter` | 주소·키 → `Source` | 원천 어댑터(`src/source/adapters/<종류>.ts`) |
| `admin` | 주소·키 → `SourceAdmin` | 빈 곳에 집 만들기(세우기 몫은 `src/setup/adapters/<종류>-setup.ts`) |
| `store` | 주소·키·집 → `SourceStore` | 프로젝트 DB(대개 공통 `partStore`에 그 종류의 부분 쓰기를 넘겨요) |
| `proposals` | 주소·키·제안함 모습·원천 → 제안함 | 대개 공통 `sourceProposals` |
| `keyBodies` | `KeyBodies` | neuron이 키를 만드는 종류만(`key.setupEnv`가 있는 것) |

표 밖의 두 칸은 `default`(kind를 비운 선언의 종류, 없으면 비운 선언은 멈춰요)와 `trusted`(데이터로 받은 선언이 작업 기록 자리로 받는 주소)예요. `keyBodies`를 뺀 칸은 모든 종류에 꼭 있어야 해요(모양이 막아요). 그 종류가 못 하는 일은 칸을 빼지 않고, 포트의 고를 칸(`SourceAdmin`의 `makeHome?`·`mintKey?`)을 비워 둬요. 고르는 함수는 표에 없는 종류·빠진 칸을 짐작하지 않고 멈추고(`src/source/adapters/kinds.test.ts`가 가짜 종류로 봐요), 깔린 표끼리 맞는지(키 요청 몸은 키를 만드는 종류에만, 기본 종류는 깔린 것)는 조립하는 층의 시험이 봐요.

## 차례

1. **선언 쪽(`<종류>-kind.ts`).** `SourceKind`를 지어요.
   - `label`: 알림 글에 쓰는 이름.
   - `resolve(decl)`: 선언의 `intent.source` 칸을 읽어 설정으로 풀어요. 받지 않는 칸, 빈 주소, 틀린 모양은 `problems`로 돌려줘요. 비운 칸은 그 종류의 기본값으로 채워요.
   - `originEnvOf`: 주소를 바꿔 받는 환경 변수 이름(없으면 `null`).
   - `trustProblems`: 데이터로 받은 선언(저장소 밖에서 온 것)을 믿지 못하는 까닭. 키가 엉뚱한 곳으로 갈 수 있는 종류는 여기서 막아요.
   - `box`: 제안함이 집의 부분인지.
   - 있으면 `key`(키 이름, neuron이 키를 만들면 `setupEnv`), `workTool`(작업 기록 도구), `upgrade`(이미 쓰는 선언을 이 판의 모양으로 올리는 고침: 무엇을 바꾸나와, 선언 글을 새 글로 바꾸는 함수. 고칠 것이 없으면 `null`).
2. **원천 길(`<종류>-wire.ts`).** `SourceWire`를 지어요. 보내기(`send`), 키가 필요한가(`keyNeeded`), 키 없이 부를 때 무엇이 빠졌는지(`unkeyedSay`), 그리고 요청마다 짓기·읽기 한 쌍(`docCall`/`docOf`, `addCall`/`addedOf`, `rowsCall`/`rowsOf`, …)과 사람이 여는 자리(`docLink`)예요. 함수는 스스로 완결돼야 해요(바깥 이름을 부르지 않아요). 다른 함수를 부르면 `uses`에 적어 함께 실어요.
3. **키 묻기(`KeyProbe`).** 키가 가리키는 공간과 키 이름을 묻는 요청 하나와 답 읽기예요. 키가 없거나 공간을 가리키지 않는 종류는 "왜 없는지"를 까닭으로 돌려줘요.
4. **꾸러미 어댑터.** `Source`, `SourceAdmin`, 부분 쓰기(`SourceStore`로), 제안함을 지어요. 공통 몫(`partStore`·`sourceProposals`)이 맞으면 그것을 써요.
5. **조립 지점에 한 줄.** 조립 지점의 깔린 원천 표 `kinds`에 새 `kind`로 한 줄(위 칸들)을 더해요(`keyBodies`는 키를 만드는 종류만). 칸이 빠지면 모양 검사(tsc)가 막아요.
6. **계약 시험에 한 줄씩.** `src/source/adapters/source.test.ts`(Source 포트)와 `src/setup/adapters/source.test.ts`(SourceStore)의 목록에 새 종류를 더해요. 같은 시험이 모든 종류에 똑같이 돌아요. 깔린 표를 보는 조립하는 층의 시험과는 다른 파일이에요.
7. **입구 스크립트 다시 만들기.** `node .neuron/neuron.mjs apply`가 새 길을 입구에 실어요. `check`가 어긋남을 막아요.

## 문서 저장 위의 종류는 저장 짓기 하나만

저장이 "문서(제목·글·칸 값)를 id로 읽고 쓴다"는 모양이면 차례 2·4의 대부분을 짓지 않아요. 문서 저장 엔진(`src/source/adapters/store-wire.ts`)이 요청의 뜻·검사·답 모양을 하나로 하고, 저장 종류는 저장 짓기(`StoreOf`) 하나만 줘요. 틀의 파일·SQL 종류도 틀 밖의 종류도 같은 길이에요.

- 저장 짓기는 닿는 곳(`WireAt`: 주소·키)과 기다림을 받아 저장(`DocStore`)을 돌려줘요. 저장은 읽기(`load`·`kids`·`all`)·쓰기(`save`)·거래(`tx`)만 해요. 닿지 못하거나 거절되면 `{ wire: WireAnswer }`를 던져요.
- 짓기는 입구 스크립트에 글로 옮겨 실려요. 이름 있는 함수(`function 이름(…)`)로 두고, 다른 모듈에서 가져온 이름을 부르지 않아요(내장 모듈은 `process.getBuiltinModule`로 받아요). 엔진을 부르는 보내기는 틀(`storeSendOf`)이 짓기의 이름으로 지어요.
- 문(`src/frame.ts`)의 `storeSourceKind`에 짓기, 선언 쪽(차례 1), 키가 필요한가·키 없을 때 말·사람이 여는 자리, 키 묻기(차례 3), 사람 할 일(`guide`), 이름, 기다림을 넘기면 원천 칸 한 줄(`InstalledSource`)이 돼요. 원천 길·`Source`·`SourceAdmin`·프로젝트 DB·제안함은 틀이 지어요.
- 같은 계약 시험(`src/source/adapters/__fixtures__/source-contract.ts` 등)을 그 종류에 돌려요. 틀 밖의 가짜 종류가 문만 써서 이 시험을 통과하는지는 `src/frame.test.ts`가 봐요.

### 종류마다 지키는 것과 못 지키는 것

엔진의 거래(`tx`)는 읽고 고쳐 쓰는 사이(덧붙이기·칸 값·고유 칸 검사)에 다른 세션이 끼지 않게 하는 자리예요. 저장이 그것을 얼마나 지키는지는 종류마다 달라서, 못 지키는 것과 그것을 알아채는 길을 여기 적어요. 두 행이 소리 없이 남는 종류는 두지 않아요(`principle:data.no-loss`).

| 종류 | 지키는 것 | 못 지키는 것 | 알아채는 길 |
| :-- | :-- | :-- | :-- |
| 파일 | 한 기기의 세션 여럿이 같은 때 써도 잃지 않아요(폴더 잠금 `.lock`, 임시 파일에 쓰고 이름 바꾸기). 고유 칸은 잠금 안에서 봐요. | 여러 기기가 같은 폴더(동기화 폴더 등)를 쓰는 것. 잠금이 기기를 넘지 않아요. | 여러 기기는 SQL·문서 원천 종류를 써요. |
| SQL | 여러 기기의 세션이 같은 때 써도 잃지 않아요(`BEGIN IMMEDIATE` 거래). 고유 칸은 거래 안에서 봐요. | 쓰기 잠금을 기다림(30초) 안에 못 받거나 Notion이 준 쉼이 기다림을 넘으면 쓰지 않고 그 까닭(쉬라는 초)을 내요. 동시 쓰기는 `NEURON_NOTION_LIVE_PAGE`·`NEURON_NOTION_KEY`를 주고 `npx vitest run src/source/adapters/notion.test.ts -t "진짜 Notion"`으로 진짜 Notion에 다시 재요. | 쓰지 못하면 까닭으로 분명히 실패해요. |
| Notion | 여러 기기의 세션이 같은 때 써도 잃지 않아요. Notion엔 잠금 API가 없어, 잠금 쪽(`dna 잠금`)에 줄을 덧붙이고 그 쪽의 줄 차례에서 맨 앞인 세션만 써요. 고유 칸은 그 잠금 안에서 봐요. 장부(`dna 장부` 데이터베이스)가 정본이고 Notion 쪽 id는 Notion 쪽 주소일 뿐이에요. | 잠금을 거치지 않는 쓰기: 사람이 Notion 화면에서 장부를 고치는 것, 요청 하나가 1분 넘게 걸린 세션(잠금을 쥔 지 45초·줄을 더한 지 90초가 넘으면 쓰지 않지만, 이미 떠난 요청은 그 뒤에 닿을 수 있어요). 그래서 고유 칸 값이 둘인 행이 생길 수 있어요. 멈춘 세션의 잠금 줄은 3분까지 다른 세션의 쓰기를 막아요(Notion이 만든 때를 분 단위로 잘라 실제로 2분 넘은 줄부터 걷어요). 칸 하나는 20만 자(2000자 조각 100개)까지예요. 느려요: 연결 하나의 요청 한도(초당 3번 안팎)가 차면 Notion이 30초쯤 쉬라고 해서(429 Retry-After, 2026-11-20 잰 값 31~32초) 그동안의 쓰기는 기다림(30초)을 넘어 쓰지 않아요. 기다림을 쉼보다 늘리지 않는 까닭: 원천을 부르는 훅의 기한이 10~60초(대개 15초 이하)라, 쉼을 기다리면 하네스가 훅을 중간에 끊어 까닭 없이 실패해요. 그래서 쉼을 받으면 바로 그 초를 말하고 쓰지 않고, 부른 쪽이 그 뒤에 다시 해요. 기한에 끊긴 요청(닿지 못함)은 Notion에 들어갔을 수 있어요. | 읽을 때 분명히 실패해요: 고유 칸 값이 둘인 행, 같은 neuron id의 행 둘, 장부·잠금 쪽 둘, neuron id가 없거나 칸이 JSON이 아닌 행은 그 데이터베이스를 읽는 모든 길(행 읽기·`check`·다음 쓰기의 고유 칸 검사)이 까닭과 두 행 id를 내고 멈춰요. 20만 자를 넘는 글은 쓰지 않고 실패해요. 잠금을 기다림(30초) 안에 못 받거나 Notion이 준 쉼이 기다림을 넘으면 쓰지 않고 그 까닭(쉬라는 초)을 내요. 동시 쓰기는 `NEURON_NOTION_LIVE_PAGE`·`NEURON_NOTION_KEY`를 주고 `npx vitest run src/source/adapters/notion.test.ts -t "진짜 Notion"`으로 진짜 Notion에 다시 재요. |

## 키

| 종류의 모양 | `keyNeeded` | `kind.key` | `keyBodies` |
| :-- | :-- | :-- | :-- |
| 키가 없음(한 기기의 폴더 등) | `false` | 없음 | 없음 |
| 사람이 만든 키 하나를 받음 | `true` | `{ name }` | 없음 |
| neuron이 사람 허락으로 키를 만들어 줌 | `true` | `{ name, setupEnv }` | 있음 |

키 값은 저장소·선언에 두지 않아요. 선언은 키가 든 환경 변수 이름(`keyEnv`)만 적어요.

## 하지 않는 것

- 틀의 판정에서 종류 이름으로 가르지 않아요(`if (kind === "…")`). 갈리는 몫은 `SourceKind`나 `SourceWire`의 칸으로 올리고, 종류마다 그 칸을 채워요.
- 한 종류의 길이 다른 종류의 길을 부르지 않아요. 같이 쓰는 몫은 엔진처럼 종류를 모르는 한 곳에 둬요.
- 표에 없는 종류를 기본 종류로 짐작해 돌리지 않아요. 표마다 "이 판에 없어요"로 멈춰요.

## 구현 예

- 구현 예: 파일 원천(`file-kind.ts`·`file-wire.ts`, 키 없음, 한 기기의 폴더). 가장 작은 예라 처음 읽기 좋아요. 원천 칸 한 줄은 `src/setup/adapters/builtin-sources.ts`의 `storeSourceKind`예요.
- 구현 예: SQL 원천(`sql-kind.ts`·`sql-wire.ts`, Hrana HTTP 위의 SQLite 표 하나, 사람이 만든 DB 토큰 하나).
- 구현 예: ikie 원천(`ikie-kind.ts`·`ikie-wire.ts`·`ikie.ts`, HTTP API, neuron이 키를 만들어 주는 종류).
- 구현 예: Notion 원천(`src/source/adapters/notion-kind.ts`·`notion-wire.ts`, 원천 칸 한 줄 `src/setup/adapters/notion-source.ts`, Notion API 위의 장부 데이터베이스 하나, 사람이 만든 연결 토큰 하나). 틀 밖의 저장 종류가 틀의 문(`storeSourceKind`와 tools 몫의 문 `src/source/frame.ts`)만 가져와 서는 예예요.

선언에 어느 종류를 어떻게 적는지는 [선언 레퍼런스](config-reference.md)의 `intent.source`를 봐요.
