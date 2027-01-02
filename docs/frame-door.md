# 틀의 문

틀을 우리 층 없이 쓰는 길은 하나예요. 꾸러미의 `"./frame"` 길이고, 코드는 `src/frame.ts`예요. 이 글은 그 문이 내는 이름의 약속이에요.

문은 끼울 자리의 계약과, 구현이 꼭 써야 하는 받침만 내요. 틀 안의 파일을 통째로 다시 내지 않아요. 이름을 더하거나 빼면 이 글의 목록도 같이 고쳐요. 문과 이 글이 어긋나면 검사 `src/frame-door.test.ts`가 실패해요.

## 지키는 것

- 문은 꾸러미 경계에 맞춰 세 겹이에요. core 꾸러미 몫은 `src/contracts/frame.ts`(조직 값·제품 표 모양)이고, tools 꾸러미 몫은 `src/source/frame.ts`(원천 계약, HTTP 받침)예요. `src/frame.ts`가 둘을 그대로 다시 내요. tools 몫은 core 몫을 가져오지 않아요: 원천 구현이 닿는 길이 조직 값 모양에 닿지 않게요. core·tools 꾸러미에 드는 구현은 cli 꾸러미를 가져올 수 없어서 제 꾸러미 몫의 문으로 닿아요.
- 재기 묶음 몫(`src/evals/frame.ts`)은 꾸러미의 `"./frame/eval"` 길로 따로 내요. 지시 글 재기의 묶음 파일이 내는 모양(`EvalSuite` 등)만 있고 노드에 닿지 않아요. `"./frame"`은 명령과 자리 읽기까지 끌어와서, 노드 형(`@types/node`)이 없는 저장소의 tsc는 그 문의 형을 읽지 못하기 때문이에요. 검사가 노드 형 없이(moduleResolution bundler·nodenext) 이 문을 tsc로 읽어 봐요. `src/frame.ts`도 같은 이름을 그대로 다시 내요. 두 길(`"./frame"`·`"./frame/eval"`)은 살아 있는 길이라 `neuron check`의 옛 모양 세기가 막지 않아요(꾸러미 표 `CLI_EXPORTS`에서 가려요, 0.412.0). 그 밖의 속 경로는 여전히 막혀요.
- 구현 예와 틀 위에 얹은 층도 틀에는 이 문으로만 닿아요. 아직 문 밖으로 닿는 길은 틀의 칸 지도(`src/frame-map.json`의 `reach`)에 까닭과 걷는 조건이 함께 있어요. 표에 없는 길이 생기면 검사가 실패해요.
- 가짜 조립(`src/__fixtures__/fake-assembly.ts`, `fake-entry.ts`)은 문으로만 닿아요. 다른 조직이 문만 보고 틀을 세울 수 있는지 시험(`src/frame.test.ts`)이 이것으로 봐요.
- 문과 문이 가져오는 파일은 조직 값(`src/contracts/org.ts`)을 읽지 않아요. 조직 값은 문이 고른 뒤에야 정해지기 때문이에요. 문을 연 뒤의 값은 `orgNow`와 `productsNow`로 늦게 읽어요.
- 하네스 이름이 붙은 것은 문에 없어요. 하네스 파일 이름과 폴더, 지시 글의 크기 상한, 세션 id와 클라우드를 알리는 환경 변수 같은 것은 그 하네스 구현(`src/setup/domain/harness/<하네스>.ts`, `src/setup/agents/<하네스>.ts`)에 있어요. 틀은 어느 하네스가 있는지 모르고, 조립이 준 하네스 표(`HarnessScript.harness`의 줄)로만 골라요.
- 이름에 Claude가 든 받침(`CLAUDE_EVENTS`, `factsOfClaudeShape` 등)은 하네스 하나의 것이 아니라 틀이 고른 훅 글 모양이에요. 기기 디스패처와 스스로 시험이 이 모양으로 자리 입구를 불러요. 입출력이 이 모양 그대로인 하네스는 이 받침을 제 번역으로 쓰고, 다른 하네스는 제 입력을 이 모양으로 바꿔 넘겨요.
- 꾸러미를 나눌 때는 구현 예와 우리 층의 `../frame`(상대 경로)을 `<공개 꾸러미 이름>/frame`으로 바꾸기만 하면 돼요. 표의 `reach`에 남은 길은 그전에 걷어야 해요.

## 내는 이름

- `readCallObservation`: 원본 HTTP 본문 Uint8Array를 엄격 UTF-8·중복 키·v1 envelope 검사 후 정규화하고 SHA256을 계산한다. 성공은 `{ok:true,event,canonicalJson,canonicalPayloadSha256}`, 실패는 `{ok:false,reason}`이다. JSON body parser 전에 부른다. 인증·scope·수신 시각·보존 정책은 구현 소유자의 몫이다. event는 읽기 전용으로 취급하고 저장/멱등 비교에는 반환한 canonicalJson/해시를 쓴다.
- `CallObservationRead`, `CallObservationEvent`, `CallObservationProblem`: 위 입력 문의 결과·검증한 사건·오류 종류. `invalid-utf8`, `invalid-json`, `duplicate-key`, `invalid-envelope`는 원문/키/비밀을 포함하지 않는다. hookId/event/signal/errorCode 식별자는 비지 않은 ASCII 영숫자·밑줄·점·하이픈이며 phase별 필수 칸 외에는 거절한다.
- `keepPlaceReadyAt`: 자리 폴더(placeDir)의 입구를 `PLACE_ENTRIES` 차례로 골라 읽기만 하고, keepPlace로 띄워도 시작 훅까지 일터 아래에 아무것도 쓰지 않는 입구면 `"yes"`, 입구가 없거나 표시가 없으면(0.668.0 이하) `"unknown"`이다. unknown이면 자리는 keepPlace를 보내지 않는다.
- `keepPlaceReadyOf`, `KEEP_PLACE_MARK`: 위 판정의 순수 부분(입구 글 또는 null → `"yes"`|`"unknown"`)과 표시 이름. 표시는 입구 첫머리 20줄 안의 `// dna-keep-place:` 줄이다.
- `PLACE_ENTRIES`: 자리 입구 후보(`.neuron/agent.mjs`). 기기 디스패처와 같은 차례다.

한 줄에 이름 하나 이상과 뜻 한 줄이 있어요. 검사는 이 절의 `- ` 줄 맨 앞에 백틱으로 적은 이름만 세요.

### 입구와 조립

- `runCli` — 명령의 입구예요. 문을 열고(`openDoor`) 명령을 돌려요.
- `openDoor` — 조직 값을 골라요(준 값이 없으면 입구의 기본값). 그다음 조립을 받아 틀에 내려 줘요. 명령이 아닌 스크립트도 이것으로 열어요.
- `openEntry` — 명령 줄 없이 입구를 열어요(서버처럼 오래 도는 곳). 입구의 기본 조직 값과 조립, 사본 뿌리를 그대로 둬요. 입구의 조직 값이 바깥 하네스 모듈을 가리키면 멈춰요.
- `CliEntry` — 입구가 문에 주는 것이에요. 조직 값의 기본값(`null`이면 기본 조직이 없어요: 조직 값을 주기 전에는 `home new`만 열고 다른 명령은 조직 값을 달라고 멈춰요)과, 조립을 늦게 가져오는 함수, 그리고 사본 뿌리(`copies`, 의도 사본 `intents/`·스킬 `skills/`·제품 표를 읽을 폴더, 없으면 꾸러미 자신)예요.
- `defineConfigWith` — 선언 파일의 문을 지어요. 선언의 원천은 그 조립의 종류 표로 풀어요.
- `useOrgDefault` — 문을 거치지 않고 꾸러미를 가져다 쓰는 곳(선언 파일, 시험)이 조직 값의 기본값을 둬요. 이미 있으면 그대로 둬요.
- `orgNow`, `productsNow` — 문을 연 뒤의 조직 값과 제품 표 사본을 늦게 읽어요.
- `installAssembly` — 조립을 틀에 둬요. 시험과 문이 써요.
- `Assembly`, `InstalledHarnesses`, `InstalledPhone`, `OpenWork`, `PhoneLine` — 조립의 모양이에요. 원천, 재기, 전화, 하네스, 일 열기, 키 받는 곳의 칸이 있어요.
- `Org`, `ProductsJson` — 조직 값과 제품 표 사본의 모양이에요.
- `DirectoryReader`, `PRODUCT_KEYS` — 주인 지도를 읽는 쪽 한 줄의 모양과 기계 사본의 칸이에요([주인 지도 읽기](directory.md)). 우리 층이 읽는 쪽 목록을 적을 때 써요.

### 선언과 의도 계산

- `AgentId`, `NeuronConfig`, `DocSourceConfig` — 저장소가 적는 선언의 모양이에요. 에이전트 어댑터 id는 조립이 정해요(닫힌 목록이 없어요).
- `intent` — 의도 계산이에요. 다른 도구(코드 그래프 등)도 불러요. 끼울 자리가 아니라 틀이 바깥에 내는 계산이고, 아래 이름들이 그 안에 있어요.
- `intent.IntentConfig`, `intent.DEFAULT_CODE_EXTS` — 의도 원천과 표시를 찾을 곳의 설정이에요.
- `intent.parseIntents`, `intent.withoutIntents`, `intent.intentsOf`, `intent.intentsOfRows`, `intent.RowLike`, `intent.RowIntent` — 원천 글과 원천 행에서 의도를 읽어요.
- `intent.Intent`, `intent.IntentLink`, `intent.IntentProblem`, `intent.INTENT_KINDS`, `intent.IntentKind`, `intent.OLD_ID_PREFIXES`, `intent.ID_PREFIX`, `intent.INTENT_RELATIONS`, `intent.IntentRelation`, `intent.INTENT_EDGES`, `intent.INTENT_ATTRS`, `intent.IntentAttr`, `intent.IntentAttrs`, `intent.PARENT_RELATIONS` — 의도 하나의 모양과 말(종류, 관계, 속성)이에요.
- `intent.INTENT_FIELDS`, `intent.FieldSpec`, `intent.INTENT_SCHEMA`, `intent.INTENT_GRAMMAR`, `intent.INTENT_READERS` — 의도 행의 칸과 표시 문법이에요.
- `intent.intentMarks`, `intent.marksOf`, `intent.Mark`, `intent.mentionsIn`, `intent.lineOf`, `intent.isCode`, `intent.Text`, `intent.movedMap` — 코드의 `@intent` 표시와 글 속 언급을 찾아요.
- `intent.affected`, `intent.impact`, `intent.Impact`, `intent.renderImpact`, `intent.touchedIntentsOf` — 바뀐 의도에 기대는 의도와 구현한 곳을 찾아요.
- `intent.findings`, `intent.Finding`, `intent.cycleFindings`, `intent.mentionFindings`, `intent.lintIntentDoc`, `intent.LintFinding`, `intent.unreadSay`, `intent.qualityFindings`, `intent.QualityRow`, `intent.QualityDoc` — 의도와 표시의 어긋남과 글 품질을 봐요.
- `intent.textPrint`, `intent.copyPrint`, `intent.readSnapshot`, `intent.snapshotHeader`, `intent.snapshotOf`, `intent.handEdited` — 사본 폴더의 지문과 손으로 고친 것을 봐요.
- `intent.conditionsOf`, `intent.agentText`, `intent.agentLoads`, `intent.AgentLoad`, `intent.AgentTextOptions`, `intent.intentShowOf`, `intent.renderIntents` — 에이전트에게 싣는 글과 의도 전문 보기를 지어요.

### 원천 자리

계약 글은 `docs/source-adapter.md`예요.

- `Source`, `SourceKind`, `SourceWire`, `SourceAdmin`, `SourceStore`, `SourceSpace`, `SourceConfig` — 원천 종류 하나가 채우는 계약이에요.
- `DocRow`, `DocField`, `DocValue`, `FieldDef`, `NewRow`, `PartId`, `Result`, `ReadFailure` — 원천이 주고받는 행과 칸, 실패의 모양이에요.
- `WireAnswer`, `WireAt`, `WireField` — 원천의 바깥 응답을 틀의 모양으로 바꾸는 계약이에요.
- `AdminView`, `BoxHome`, `ProposalBox`, `Can`, `Grant`, `KeyBodies`, `KeyGrants`, `KeyProbe`, `KeyView`, `KeyWant` — 관리 보기, 제안함 자리, 키의 권한과 점검이에요.
- `DocSource`, `Proposals`, `SourceKeyInfo` — 원천을 읽는 포트, 제안함 포트, 키 정보예요.
- `InstalledSource`, `InstalledSources` — 조립의 원천 칸이에요. 종류 이름마다 구현 한 줄이에요.
- `SetupSourceLookups`, `setupSourceLookups` — 원천 칸에서 고르는 함수를 지어요. 우리 층 시험도 같은 함수를 써요.
- `WorklogTool` — 작업 기록 도구의 이름 표예요.
- `FILE_SOURCE`, `SQL_SOURCE` — 틀이 함께 내는 원천 종류(파일, SQL)예요. 원천 칸에 한 줄로 달아요.
- `storeSourceKind`, `StoreKindParts` — 문서 저장 종류 하나를 원천 칸 한 줄로 지어요. 종류는 저장 짓기, 선언 쪽, 키, 사람 할 일만 주고 엔진·원천 포트·세우기·제안함은 틀이 지어요. `FILE_SOURCE`·`SQL_SOURCE`도 이것으로 지어요.
- `DocStore`, `StoreDoc`, `StoreOf` — 문서 저장 종류가 짓는 저장(읽기, 쓰기, 거래)과 문서 하나의 모양, 닿는 곳에서 저장을 짓는 함수예요. 짓기는 입구 스크립트에 옮겨 실려서 이름 있는 함수로 두고 가져온 이름을 부르지 않아요.
- `partStore`, `PartStoreSettings`, `PartWrites` — 문서 저장 원천 위에 프로젝트 데이터를 두는 받침이에요.
- `PART_LABELS` — 프로젝트 부분마다 원천 행의 종류 칸에 적는 이름이에요(규칙은 "규칙").
- `isRetired` — 원천 항목이 걷은(state retired) 것인지 가리는 판정 하나예요. 표를 읽는 길은 모두 이것으로 걷은 행을 건너요.
- `sourceProposals` — 집의 부분에 있는 제안함이에요. 원천 포트 위에서 돌아요.
- `bearer`, `blockedSay`, `bodyLine`, `causeOf`, `getRetry`, `jsonOf` — HTTP 원천 구현의 받침이에요. 키 머리, 막힌 까닭, 실패 글에 싣는 답 본문 한 줄, 실패 갈래, 다시 읽기, JSON 읽기예요.
- `CONCURRENCY`, `limiter`, `ROWS_PAGE`, `TIMEOUT` — HTTP 원천 구현이 지키는 동시 수, 한 쪽 행 수, 시간 상한이에요.

### 전화 자리

- `Approvals`, `ApprovalAsk`, `SaidPhone` — 사람의 허락을 읽고, 허락을 부탁하고, 판정을 묻는 포트예요.
- `RoutinePhone`, `ConvMessage`, `RoutineMessage`, `WakeNow` — 일을 맡기고 깨우는 포트와 그 글의 모양이에요.
- `KeySinkPlace` — 키 받는 곳의 자리예요. 자리가 준 받는 명령을 읽어요.

### 재기 자리

- `InstalledMetrics`, `MetricWire`, `MetricQuery` — 재기를 보내고 묻는 계약이에요.
- `EventKind`, `RuleEvent` — 보내는 사건의 모양이에요.
- `QuestionId`, `QuestionArgs`, `answerOf`, `EventRow`, `Filter`, `TrendAsk`, `PairAsk`, `PairValue`, `TrendReader` — 묻기 구현의 받침이에요. 질문과 답 짓기, 읽는 포트예요. `PairAsk`와 `PairValue`는 속성 두 개로 나눠 묻는 것과 그 짝의 값이에요.

### 지시 글 재기 자리

- `EvalSuite`, `EvalScenario`, `EvalTool` — 지시 글 재기(`neuron eval`)의 묶음 파일이 내는 모양이에요. 노드 없는 길 `"./frame/eval"`에서도 같은 이름을 내요. 재는 글로 지시 글과 가짜 도구를 짓고, 시나리오마다 채점해요(끼우는 법 `docs/eval.md`).
- `EvalCall`, `Transcript` — 채점이 받는 것이에요. 가짜 도구가 받아 적은 부름과 모델의 마지막 말이에요.

### 하네스 자리

계약 글은 `docs/harness-adapter.md`예요.

- `HarnessProbe`, `readVersion` — 하네스 점검의 계약과 판 읽기예요.
- `HarnessScript`, `embedFunctions` — 입구 스크립트의 계약이에요. 스스로 완결된 함수를 스크립트 글에 실어요.
- `TAKE_NEW_ENV` — 입구 스크립트의 첫 조각이에요. 다른 이름(`NEURON_*`·`DNA_*`)으로 온 환경 변수를 안쪽 이름으로 옮겨요(3단계에서 걷어요).
- `HARNESS_MODULE_CONTRACT`, `HarnessModule`, `HarnessParts` — 꾸러미를 다시 굽지 않고 조직 값 `harnesses`로 끼우는 바깥 하네스 모듈의 계약 판과 모양이에요. 모듈은 이 문을 `of(door)`로 받아요(계약 글의 "바깥 하네스 모듈").
- `hoistFree` — 옮긴 훅 명령에서 건너뛰기 앞머리를 떼요. 하네스 표 한 줄의 `bare`가 이것이에요.
- `HARNESS_ENV`, `ToolKind`, `TurnLog` — 하네스가 저를 밝히는 환경 변수, 도구 갈래, 차례 기록이에요.
- `PLACE_DIR` — 자리 폴더(`.neuron`)예요. 하네스·작업 기록 구현이 세션 자리 파일(훅 표·훅 묶음)을 이 아래에 둬요.
- `PRODUCT` — 제품 이름(`neuron`)이에요. 사람·에이전트에게 보이는 글귀는 이름을 적지 않고 이것으로 불러요(정본 `src/contracts/neuron-package.json`).
- `Harness`, `HARNESS_ID` — 하네스 id와 그 모양이에요. 세션 설정과 재기 사건은 모양만 보고, 있는지는 깐 하네스 표가 정해요.
- `HarnessRuntime`, `HarnessTable` — 깐 하네스 표의 한 줄과 표예요. 줄은 id, 훅 번역(사실 읽기·출력 짓기), 시작 훅 증거를 내는지, 세션 id와 클라우드를 알리는 환경 변수예요. 입구 스크립트에 그대로 실려요.
- `AgentAdapter`, `AgentSetup`, `Section`, `PathRule`, `renderSections`, `FileEdit` — 지시 글과 설정 파일을 짓는 계약이에요.
- `Origin`, `Piece`, `FRAME`, `guideOf`, `joinPieces`, `sectionPieces`, `blockParts` — 지시 글을 출처마다 나눈 조각과, 실제 파일에서 그 조각의 자리를 내는 것이에요. 지시 파일을 짓는 어댑터가 `FileEdit`의 `parts`에 달면 `prepare --json`의 출처 표에 나와요.
- `setBlock`, `dropBlock`, `editJson`, `handWritten` — 글의 neuron 구간과 JSON 파일을 고치는 받침, 구간 밖에 사람이 쓴 글이 있는지 보는 판정이에요.
- `MANAGED`, `settingsHooks`, `hookRoot`, `HookEntry`, `HookShape` — 훅 표를 하네스 설정의 훅 칸으로 바꾸는 받침이에요.
- `HOOK_FILE`, `DispatchTable`, `DISPATCH_TIMEOUT`, `splitManaged`, `pickHooks`, `mergeHookOutputs`, `blockOf`, `hookIdOf`, `HOOK_ENDS_ENV`, `HOOK_ENDS_KEY`, `hookEndsOf` — 훅 디스패처의 받침이에요. 표 나누기, 고르기, 결과 합치기, 훅 이름이에요. `DISPATCH_TIMEOUT`은 neuron이 하네스에 다는 훅 줄(디스패처 한 줄)의 한도예요. 한 때에 차례로 도는 훅들의 한도 합이 이것을 넘으면 세우기가 실패해요. `HOOK_ENDS_ENV`, `HOOK_ENDS_KEY`, `hookEndsOf`는 자리 입구가 디스패처에게 안의 훅마다의 끝을 받는 표시·칸·읽기예요. 디스패처를 거친 훅도 하나하나의 끝 코드로 시작 훅 증거를 가르게 해요.
- `CROSS_PLACE_MODES` — 남의 자리에서도 도는 훅의 문 목록이에요.
- `NEURON_CLI` — 훅과 지시 글이 부르는 neuron 명령이에요.
- `DnaConfig`, `DNA_CLI` — `NeuronConfig`와 `NEURON_CLI`의 옛 이름이에요. 2027-01-31에 걷으니 새 이름을 써요.
- `INSTRUCTIONS_BLOCK`, `retireInstructions`, `sharedSectionsOf`, `ignoreSessionFiles` — 세션 파일의 받침이에요. 커밋한 지시 파일 걷기, 세션 폴더의 칸, 커밋하지 않기예요.
- `loadedFrom`, `alwaysLoaded` — 하네스가 세션마다 읽는 글을 모아요.
- `skillPlacement` — 스킬을 하네스의 폴더에 두는 받침이에요.

#### 받침: 틀의 훅 글 모양(계약이 아니에요)

아래 여덟은 하네스 계약이 아니라 틀이 고른 훅 글 모양(Claude 모양: 입력 JSON, `hookSpecificOutput`·`decision` 출력, 자리 뿌리 `CLAUDE_PROJECT_DIR`)의 받침이에요. 계약은 위의 `HarnessRuntime`(사실·결과로 옮기는 번역)이고, 하네스 구현은 이 받침을 써도 되고 안 써도 돼요. 이 모양은 기기 디스패처, 스스로 시험, 저장소에 세운 훅 명령 글이 같이 써요. 그래서 훅 글 모양을 바꾸는 판에서만 함께 바뀌어요. 그 판은 세운 저장소의 명령 글과 Codex 믿기 허락(명령 글 해시)까지 바꾸니 옛 글을 읽는 길을 함께 둬요. 틀 코드에 남은 이 모양의 이름은 틀의 칸 지도(`src/frame-map.json`의 `harnessLeft`, 까닭 `w1`)가 줄 수까지 세요.

- `CLAUDE_EVENTS`, `CLAUDE_HOOK_EVENTS` — 훅 글 모양에서 때마다 쓰는 훅 이름이에요.
- `factsOfClaudeShape`, `outputOfClaudeShape` — 훅 글 모양의 번역이에요. 입출력이 이 모양 그대로인 하네스는 제 줄에 이 둘을 둬요.
- `inputOfClaudeShape`, `readClaudeShapeOutput` — 다른 모양의 하네스가 제 입력을 이 모양으로 바꾸고, 그 출력을 읽어요.
- `hookDeadlineEnvOf` — 훅을 돌리는 쪽이 훅마다 끊을 때를 이 모양의 환경 변수로 줘요.
- `HOOK_RUN_FUNCTIONS` — 훅을 차례로 돌리는 쪽이 입구 스크립트에 싣는 함수 묶음이에요. 받은 기한(없으면 뜬 때 + 예산, 그것도 없으면 뜬 때 + 줄 한도)을 바깥 기한으로 잡고(`hookOuterOf`), 훅마다 제 한도와 바깥 기한 가운데 먼저 오는 것까지 돌리고(`hookRunOf`), 바깥 기한이 다 돼 돌리지 않은 훅은 그렇다고 싣는 출력(`hookSkippedOutput`)을 내요.
- `CALL_OBSERVATION_CALLER_FUNCTIONS`, `CALL_OBSERVATION_CONTEXT_ENV`, `CALL_OBSERVATION_ALLOWANCE_ENV` — 훅 호출자가 입구 스크립트에 싣는 호출 관측(공통 호출 관측 계약 판1) 함수 묶음과 자식에 넘기는 두 환경 변수 이름이에요. 세션 설정의 `hookObservation`·bearer·들어온 context를 보고 바깥 기한이 동기 훅 한도의 합 + 대기 예산 + 남겨 둘 몫을 담을 때만 켜고, 직접 자식마다 begin·영수증·진단·end를 창구에 내요. 자식 stderr의 예약 줄은 정책 출력에서 떼어요. 관측의 실패는 훅의 끝을 바꾸지 않아요. 호출자를 둔 하네스는 `HarnessRuntime.hookObservation`에 받는 판을 밝혀요(세션 생성기는 `requires --json`으로 읽어요). 켜지 않을 때는 물려받은 두 환경 변수를 자식에 넘기지 않아요.

## 세션 훅 공급자

[판 1의 입력·등록·신뢰·보호 계약](hook-suppliers.md)은 `NEURON_SESSION_CONFIG.hookSuppliers`로 받는다. 하네스는 `HarnessRuntime.hookSuppliers`에서 지원 판과 준비 파일을 선언하고, 미지원 조합은 준비/설치에서 거절한다.
