/**
 * 프로젝트의 선언(원하는 상태) 하나: 선언의 default export. 순수 값이고 검사도 순수하다.
 * 칸마다 따로 켜고 끈다: 모두 빼고 tools만 둬도, intent만 둬도 된다. 칸의 뜻과 검사는 그 칸을 맡은 모듈·도구가 정한다(여기는 모양만)
 */
import type { FloorDecl } from "../../floor/contract";
import type { PushersDecl } from "../../contracts/product-contracts";
import type { IntentConfig } from "../../intent/config";
import type { DocGrant, Receive } from "../../contracts/project";
import { ALWAYS_RULES_MAX, DEFAULT_CONTEXT_BUDGET } from "./context";
import { routinesProblems, type RoutineDecl } from "./routine";
import { sourceOf, type DocSourceConfig, type SourceDecl, type SourceKinds } from "./source-config";

/**
 * 지시·훅·권한을 짓는 에이전트 어댑터의 id(깐 하네스의 agents 표 열쇠). 어떤 어댑터가 있는지는 조립이 정한다:
 * 0.392.0 앞에는 여기 닫힌 목록(AGENT_IDS)이 있어 새 어댑터마다 틀을 고쳐야 했다(조정 전화 대화 efd9925c32c1a7ef9414 차례 3 걸음 2)
 */
export type AgentId = string;

/** 원천 선언과 원천 설정: 정본은 source-config(종류 표는 조립 지점이 넘긴다) */
export { resolveSource, sourceOf, type DocSourceConfig, type SourceDecl, type SourceKinds } from "./source-config";

export type DnaConfig = {
  /** names: 프로젝트의 다른 이름(제품 이름 등). 사람이 읽는 메모예요(검사는 보지 않아요) */
  /** id: 원천의 프로젝트 목록에서 이 프로젝트의 자리(프로젝트 id, 설계 문서 119070d6 판 7). 선언에 없으면 dna가 intent.home으로 목록에서 찾는다 */
  /** grants: 목록 칸 "받는 문서"의 선언(모양 밖 권한, domain doc-grants). 선언 파일에는 적지 않고 선언 없는 자리(bareDeclaration)만 목록 행에서 싣는다: 키 모양 검사가 넘침으로 세지 않게 */
  project: { name: string; id?: string; about?: string; names?: readonly string[]; grants?: readonly DocGrant[] };
  /** 저장소 없는 자리(선언 파일 없이 프로젝트 id로 세운 자리, use-cases/project bareDeclaration만 둔다): 커밋할 곳이 없어 자리의 실행기도 세울 때 만든다 */
  bare?: true;
  /** @deprecated 하네스는 고르지 않아요: dna가 아는 하네스 어댑터 모두에 세워요(옛 모양이라 읽지 않고, check가 지우라고 알려요) */
  agents?: readonly AgentId[];
  /** 의도 온톨로지. source: 원천 문서를 읽는 곳 */
  intent?: IntentConfig & { source: DocSourceConfig;
    /** @deprecated 전역 원칙은 dna가 알고, 그 제품만의 원칙은 docs의 layer: "product-principle"로 적어요(옛 모양이라 읽기만 해요) */
    principles?: readonly string[];
    /** 이 저장소가 주인인 원천(topic, 메타는 meta): 이 저장소의 키로 고칠 수 있어야 해요. 못 고치면 check가 사람 할 일로 알린다(보호 밖 캘린더에 붙어 잠긴 문서) */
    owns?: readonly string[];
    /** .dna: 원천에서 dna가 읽고 쓰는 문서(선언한 원천·제보·메모리)를 모은 자리의 id. 저장소의 .claude/처럼 사람이 dna 몫을 한눈에 가른다. check가 원천이 그 밖에 있거나 그 안에 그냥 문서가 섞이면 알린다 */
    home?: string;
    /** 제품 공간 id: 주인인 원천(.dna와 그 아래)이 있어야 할 원천의 공간. check가 그 밖(개인 공간 등)에 있는 원천을 알린다. dna init이 만든 공간을 적는다 */
    space?: string;
    /**
     * 의도의 바뀐 기록 데이터베이스 id(.dna 아래): 주인인 원천 의도를 더하고·고치고·지울 때마다 무엇이(전·뒤)·왜·누가 허락했나를 행 하나로 남긴다(`dna intent add|edit|retire|record`).
     * check가 원천과 기록이 어긋난 곳(기록 없이 바뀐 행, 지워진 행)을 알린다. 만들기는 `dna intent log init`
     */
    changelog?: string;
    /** 이 저장소에 맞는 적용 조건(원칙의 "적용 조건" 칸 값, 예: "서버", "공개 API"). 적으면 조건이 맞지 않는 원칙은 지시 글에 싣지 않고 id만 남긴다. 없으면 모두 싣는다 */
    when?: readonly string[];
    /** 적용 조건 → 이 저장소에서 그 조건이 걸리는 자리(글롭). 적으면 그 조건의 원칙 전문이 그 파일을 만질 때 저절로 실린다(Claude 경로 규칙). 예: { "DB 마이그레이션": ["db/**"] } */
    whenPaths?: Readonly<Record<string, readonly string[]>>;
    /**
     * 맥락 문서(topic): 이 저장소에서 일하려면 알아야 할 설명(규칙이 아니라 규칙을 따르는 자리). 맥락마다 "실리는 때"로 싣는 자리를 고른다:
     * 늘은 지시 글에 전문, 경로는 그 경로를 만질 때(Claude는 .claude/rules/dna.local/에 paths 머리말로), 부를 때는 지시 글에 색인 한 줄(modules/context-load.ts)
     * @deprecated docs의 layer: "context"로 적어요(옛 모양이라 읽기만 해요)
     */
    contexts?: readonly string[];
    /**
     * 받는 선반: 목록 행의 칸 "받는 선반"(domain/receives)과 그 선반의 부분에서 조립이 채운다(use-cases/shelves withShelves). 선언에 적지 않는다(정본은 목록 칸 하나).
     * lines는 이 세션의 줄(번호가 맞는 것)이다. 없으면 받는 것이 없고 지시 글은 바이트까지 그대로다
     */
    shelves?: readonly IntentShelf[];
    /**
     * 뺀 조직 규칙: 목록 행의 칸 "받는 선반"의 `빼기:` 줄(domain/receives)에서 조립이 채운다(withShelves). 선언에 적지 않는다(정본은 목록 칸 하나).
     * 이 세션의 줄만 온다. 조직 규칙 절에서 그 id를 빼고 뺀 까닭을 한 줄 남긴다(modules/intent). 없으면 지시 글은 바이트까지 그대로다
     */
    excludes?: readonly { id: string; why: string }[] };
  /** 작업 기록 구현: 훅 묶음은 작업 기록 구현이 내는 것({origin}/agent/)을 그대로 깔고, 작업 캘린더·문서 묶음은 그 구현에서 만든 뒤 id를 적는다 */
  /**
   * tasks: 작업 캘린더의 할 일 줄(start_work·finish_work, 작업 기록 훅 묶음)을 쓰나. false면 작업 문서(docs)만 쓰고 열린 일은 열린 일 도구가 맡는다(작업 기록 훅은 할 일 규칙을 끄는 신호(작업 기록 구현의 tasksOffEnv)로 문서 규칙만 돈다)(2026-11-11 결정: 설계안 4까지 진행, 설계 문서 87d7d9c4).
   * 비우면 WORKLOG_TASKS_DEFAULT(쓰지 않음)를 따른다: 모든 저장소를 한 번에 옮길 때는 그 기본값 하나를 바꾼다
   */
  worklog?: { origin?: string; calendar?: { name: string; id: string }; docs?: { name: string; id: string }; tasks?: boolean };
  /**
   * 제보: 이 서비스에 들어온 제보(고객·에이전트)를 받는 함. inbox는 원천의 제보 데이터베이스 id(칸은 contracts/feedback.ts FEEDBACK_SCHEMA, dna init이 만든다).
   * 창구(앱의 의견 보내기, 서비스 MCP의 제보 도구)는 서비스의 기능이고, 서비스 서버가 dna 제보 명세(dna-tools/feedback, 꾸러미나 아래 copy의 사본)로 자기 키를 써서 행을 더한다
   */
  feedback?: { inbox: string };
  /**
   * 사본: 따로 내는 꾸러미의 경로(범위 없는 "<꾸러미>/<경로>", 예 "dna-tools/feedback")를 그 경로가 가져오는 파일까지 dir 아래에 dna가 만든 파일로 쓴다.
   * 꾸러미를 받지 않고(레지스트리 토큰 없이) 빌드하려는 저장소가 쓴다. 정본은 dna 원본이고 check가 어긋남을 막는다. 들어가는 파일은 dir/<꾸러미>/<경로>.ts(domain/copy.ts)
   */
  copy?: { dir: string; paths: readonly string[] };
  /**
   * 루틴(domain/routine): 사람이 시키지 않아도 정해진 때에 도는 일. 이름 → { conv(dna 번호가 든 전화 대화), at(하루 안의 때와 시간대, 예 "10:47+09:00"), everyHours(기본 24), weekday(시작 요일 0~6), method(방법 원천 문서 id) }.
   * conv에 그때부터 everyHours마다 깨움을 걸고, 깬 세션이 `dna routine <이름>`으로 볼 범위를 받아 method를 따른다. 깨움을 맞추는 것도 그 명령이다(돌 때마다 선언과 견줘 다시 건다)
   */
  routines?: Readonly<Record<string, RoutineDecl>>;
  /** 제품 표(주인 지도): 원천의 제품 표 데이터베이스 id(`dna products init`이 만든다). 켜면 표를 꾸러미 사본 둘(intents/products.json·products.md, 읽는 계약 docs/directory.md)로 싣고 주인이 하나인지 check가 본다. 표의 주인은 dna 저장소 하나다 */
  products?: { table: string };
  /**
   * 계약 경로: 제품 이름(제품 표에 있는 그대로) → 그 제품의 계약인 경로 글롭들. 쓰는 제품은 적지 않는다(표의 "기대는 제품"이 정본).
   * apply가 꾸러미의 제품 표 기계 사본에서 이름을 행 id로 바꿔 .dna/contracts.json을 만들고, 문지기(인프라 주인)가 main의 그 파일을 읽는다(모양은 contracts/product-contracts.ts).
   * check가 막는 것: 표에 없는 이름, 이 프로젝트에 속하지 않는 제품, 맞는 파일이 없는 글롭. 예: { "전화망": ["src/protocol/**"] }
   * 맡는 길(owns)도 적으려면 { paths, owns }: owns는 "이 길은 이 제품 것"(바꾸면 그 제품 주인이 본다), "!" 앞머리는 빼기. 한 파일이 두 제품의 owns에 들면 막는다.
   * 예: { "자리": { owns: ["listen/**", "test/**", "!test/contract/**"] }, "전화망": { paths: ["src/protocol/**"], owns: ["src/**", "test/contract/**"] } }
   */
  contracts?: Readonly<Record<string, readonly string[] | { readonly paths?: readonly string[]; readonly owns?: readonly string[] }>>;
  /**
   * 미리 허락한 손: 손 이름 → { actor: 미는 GitHub 주체의 id(수), paths: 그 손이 바꿔도 되는 글롭(owns와 같은 문법) }. contracts와 함께 .dna/contracts.json의 pushers로 나가고,
   * 문지기는 그 손이 그 길만 바꾼 PR에 주인 표시를 기다리지 않는다(모양은 contracts/product-contracts.ts). dna 새 판 받기(dna-update)의 줄은 dna가 스스로 싣는다(길은 .dna/made.json 전체).
   * 그 길을 좁히려면 "dna-update": { paths }만 적는다(actor 없이, made 목록 안의 글롭만, "!"는 빼기).
   * 예: { "release-bot": { actor: 123456, paths: ["CHANGELOG.md"] }, "dna-update": { paths: ["package.json", "package-lock.json"] } }
   */
  pushers?: PushersDecl;
  /** 금고 역할: 이 일터의 에이전트가 비밀 값을 써야 할 때 켠다(`dna requires --tools`가 vault 역할을 낸다). names는 쓸 금고 이름들: 열쇠는 이 이름만 열고, 어떻게 받아 꽂을지는 세션 생성기가 한다. 비밀 원본은 금고 한 곳(rule:dna.secrets-vault) */
  vault?: { names: readonly string[] };
  /**
   * 에이전트 허락: 이 저장소에서 에이전트가 묻지 않고 하는 일·하지 않는 일의 원천 데이터베이스(.dna 안). 행 하나가 까닭 하나이고
   * 칸은 규칙(에이전트의 권한 규칙 글 한 줄에 하나, 예: Bash(git status:*))·종류(허락·막기·묻기), 행 제목이 까닭이다(contracts/permissions.ts).
   * 선언하면 dna가 지시 파일의 권한 목록(Claude는 .claude/settings.json permissions) 전체의 주인이 된다: 원천 행 + dna 명령 허락
   */
  permissions?: { doc: string };
  /**
   * CI에 dna check를 건다. 켠 모듈이 읽는 비밀을 단계의 환경으로 넘긴다.
   * update: 이 저장소가 스스로 dna 새 판을 확인해(pull) PR을 여는 예약 일. 기본 켬(하루 한 번), false면 끈다(판 태그로 걸지 않은 저장소)
   */
  ci?: {
    provider: "github";
    node?: number;
    /** false: dna.yml을 만들지 않는다. 저장소가 제 CI에서 `dna check`를 돌릴 때(러너·비용을 저장소가 고른다) */
    check?: false;
    /** merge: false면 새 판 PR을 열기만 하고 합치기는 사람이 한다(기본은 CI가 모두 초록이면 다음 예약 때 스스로 합친다) */
    update?: false | { cron?: string; merge?: boolean };
  };
  /**
   * 자체 러너. mac: 사람의 Mac처럼 잡이 끝나도 남는 Mac 하나를 여러 저장소가 나눠 쓴다(GitHub macOS 러너는 Linux의 10배로 매겨진다).
   * label: 이 저장소에 등록한 러너의 라벨(잡의 runs-on: [self-hosted, <label>]). slots: Mac 전체에서 무거운 명령이 함께 도는 자리 수(기본 2).
   * cacheDays: 이 저장소의 Mac 캐시에서 이 날수 동안 쓰지 않은 것을 지운다(기본 7)
   */
  runner?: { mac: { label: string; slots?: number; cacheDays?: number } };
  /** 쓸 플랫폼 도구(dna의 tools/ 이름) → 그 도구의 설정. 설정의 모양과 검사는 도구가 정한다 */
  tools?: Readonly<Record<string, unknown>>;
  /**
   * 에이전트가 세션마다 읽는 지시 글(check가 크기와 겹침을 본다, domain/context.ts).
   * budget: 에이전트 하나의 상한(글자 수, 기본 DEFAULT_CONTEXT_BUDGET). 기본보다 크게 두려면 why에 까닭을 적는다.
   * maxListed: 세션마다 이름이 실리는 의도 수의 상한(늘이든 색인 한 줄이든, 기본 ALWAYS_RULES_MAX). 기본보다 크게 두려면 why에 까닭을 적는다(rule:dna.context-size: 넘기려면 선언에 까닭).
   *   전역 원칙이 늘면 모든 저장소의 몫이 함께 줄어서, 저장소가 고치지 않은 PR이 한꺼번에 막힐 수 있다(2026-11-16 한 소비 저장소 101개): 그때 줄이거나 까닭을 적고 올리는 길이 선언에 있어야 한다
   * sessionHooks: dna가 모르는 훅이 세션을 열 때 넣는 글의 파일(훅 출력 JSON이나 글). dna가 세운 작업 기록 훅은 적지 않아도 본다.
   * split: 전역 원칙을 지시 글에 전문 대신 색인(굵은 문장 + id)으로 싣는다(기본 켬, v0.32.0부터. false면 전문). 전문은 `npx dna intent show <id>`로 읽는다(실리는 때가 "늘"인 원칙은 전문). 메타 규칙은 한 줄 칸을 채운 행만 굵은 문장 + 한 줄로, 프로젝트 규칙은 전문이되 실리는 때를 경로·부를 때로 적은 행은 스펙처럼 색인(경로면 규칙 파일)이다
   */
  context?: { budget?: number; maxListed?: number; why?: string; sessionHooks?: readonly string[]; split?: boolean };
  /**
   * 규칙 효과 재기: check가 규칙으로 막은 것(rule.blocked)과 `dna leak`으로 적은 샌 것(rule.leaked) 등을 보낸다(계약은 src/metrics/domain/event.ts). `metrics: {}`면 켠다.
   * 보낼 곳은 재기 싱크의 dna 프로젝트 하나다(metrics/domain/wire METRIC_SINK: 주소·넣기 키는 조직 값 metrics에, 깐 보내는 길이 정한 환경 변수(MetricWire.env의 넣기 키·주소)가 있으면 그것이 먼저). 모든 저장소가 같아 선언할 값이 없다.
   */
  metrics?: {
    /** @deprecated 0.301.0 앞의 칸(PostHog로 보낼 때). 옛 선언이 그대로 돌게 받되 켬으로만 읽고 값은 쓰지 않는다(principle:code.api-compat): check가 지우라고 알린다 */
    posthog?: { host?: string; key?: string; keyEnv?: string; projectId?: string; queryKeyEnv?: string; appHost?: string };
  };
  /**
   * 세션 잇기: 프로젝트 기능(조정 담당·공유 메모리) 없이 따로 연 세션들이 같은 판을 보게 한다. 원천은 intent.source(같은 주소·키)이고,
   * 세션을 열 때 의존성 없는 훅 스크립트가 원천에서 받아 넣는다(새 세션엔 node_modules가 없다).
   * memory: 프로젝트 메모리 문서. doc은 원천 문서 id: 읽고 더하는 길은 원천 길(SourceWire)이 짓는다.
   *   사실 한 줄씩이고 규칙은 두지 않는다(규칙은 원천 문서에, 메모리엔 id·위치만: rule:dna.source-copy).
   *   appendPath·readPath는 이 판이 읽지 않는 칸이다(옛 판이 같이 도는 동안 init이 적어 둔다, modules/session oldMemoryPaths)
   * brief: 지금 하는 일·최근 결과를 원천이 그때 계산해 돌려주는 길(원천 위 길, 답은 원천 길 briefOf가 읽는다). 저장하지 않고 읽을 때마다 계산한다
   * mirror: 에이전트 자기 메모리(하네스가 사람마다 두는 기억)에 쓴 사실을 프로젝트 메모리로 옮기나. "project"(비우면 이것, 지금 길)는 옮기는 훅을 달고, "off"는 달지 않는다.
   *   사람이 여럿인 조직에서는 사람마다 다른 기억이 공용 메모리로 모이지 않게 끈다(설계 bade2e13 걸음 2). memory 안에 두지 않는 까닭: memory의 자리는 프로젝트 DB가 정본이라 선언의 memory가 원천 것으로 바뀐다
   */
  session?: { memory?: { doc: string; /** @until 2026-12-31 옛 판이 읽는 칸(이 판은 읽지 않음) */ appendPath?: string; /** @until 2026-12-31 옛 판이 읽는 칸(이 판은 읽지 않음) */ readPath?: string }; brief?: { path: string }; mirror?: MemoryMirror };
  /**
   * apply가 파일을 바꾼 뒤 저장소 루트에서 차례로 돌리는 명령(셸 한 줄씩). dna가 쓴 사본(의도 사본 등)에서 저장소가 스스로 만드는 파일을 다시 만든다(예: "npm run policy").
   * 새 판 받기도 apply를 거치니 새 판 PR에 만든 파일이 함께 실린다. 없으면 원천 행을 고칠 때마다 새 판 PR이 저장소의 "사본 그대로" 시험에 막혔다(2026-11-03 한 소비 저장소 #1403)
   */
  derive?: readonly string[];
  /**
   * 닿는 시험 알리기(기본 켬): 에이전트가 파일을 고치면 그 파일에 닿는 시험(고친 시험, 고친 코드 옆 같은 이름 시험, `@guards`로 지키는 시험)과 올리기 전에 돌릴 명령을 맥락 창에 한 번 싣는다(domain/guard.ts).
   * 시험은 돌리지 않는다: 막음은 검사 바닥(floor)과 CI가 한다. 명령은 검사 바닥을 선언했으면 그 한 문, 아니면 run(뒤에 고른 시험 파일을 붙인다). run이 없으면 vitest를 쓰는 저장소는 `npx vitest run`, 그 밖엔 알리지 않는다.
   * false: 끈다
   */
  guards?: false | {
    run?: string;
    /** 턴 끝에 시험을 돌리던 때의 한도라 읽지 않는다(옛 선언을 깨지 않게 받기만 한다). @until 2027-01-31 timeoutSec 칸 걷기 */
    timeoutSec?: number;
  };
  /**
   * 검사 바닥(floor/contract.ts): 이 저장소가 검사로 삼는 원칙과 돌리는 검사. `dna floor` 한 문이 바뀐 경로로 골라 돌리고, 같은 입력으로 통과한 검사는 다시 돌지 않는다. CI는 `dna floor --ci`(PR에서 바뀐 곳만이면 `--changed`, 검사별 결과 JSON은 `--report <파일>`).
   * 세는 검사(count)는 기준 판(합치려는 가지와의 갈래)에서 같은 선언으로 센 수보다 늘 때만 막는다: 기준선은 저장하지 않아 올리는 길이 없다.
   * 막을 때 보일 까닭(why)·근거(link)·대신 쓸 것(instead)이 비면 선언이 실패한다. 들이는 법은 docs/floor.md
   */
  floor?: FloorDecl;
  /**
   * 이 프로젝트가 받을 스킬(선반의 이름들, contracts/skills.ts): 세울 때 dna 꾸러미의 선반(skills/)에서 하네스의 스킬 폴더(Claude .claude/skills, Codex .agents/skills)에 둔다.
   * 선언하지 않은 스킬은 싣지 않는다. 선반에 없는 이름은 막는다. 선반 목록은 `dna skills`로 본다
   */
  skills?: readonly string[];
};

/** 받는 선반 하나: 선반 행 id·이름, 싣는 부분(규칙·맥락, topic은 사본 이름), 메모리 데이터베이스, 이 세션의 받는 줄 */
export type IntentShelf = { id: string; name: string; docs: readonly { topic: string; doc: string; layer: "rule" | "context" }[]; memory?: string; changelog?: string; vocab?: string; lines: readonly Receive[] };

/** 선언 파일이 적는 모양: intent.source는 원천 종류와 그 설정(SourceDecl, 비운 칸은 그 종류의 기본값) */
export type DnaDeclaration = Omit<DnaConfig, "intent"> & { intent?: Omit<NonNullable<DnaConfig["intent"]>, "source"> & { source: SourceDecl } };

/**
 * 선언을 dna가 쓰는 모양으로(경계에서 한 번): 원천을 그 종류의 설정으로 푼다. 여러 번 불러도 같다(이미 푼 선언을 다시 줘도 된다).
 * 선언 파일이 defineDna를 거치지 않거나(JSON 선언) 옛 판의 defineDna로 만들어도 dna가 읽는 곳(cli)에서 다시 부른다
 */
export function declarationOf(c: DnaDeclaration | DnaConfig, kinds: SourceKinds): DnaConfig {
  if (!c?.intent) return c as DnaConfig;
  return { ...c, intent: { ...c.intent, source: sourceOf(c.intent.source, kinds) } } as DnaConfig;
}

/** 재기가 켜졌으면 옛 칸(posthog)이 남았나, 아니면 null. 보낼 곳은 metrics/domain/wire METRIC_SINK 한 곳이다 */
export function metricsOf(c: DnaConfig): { legacy: boolean } | null {
  return c.metrics ? { legacy: c.metrics.posthog !== undefined } : null;
}

/** 칸을 건너는 모양 검사: 틀린 곳마다 한 줄. 칸 안의 검사는 모듈(problems)·도구(settingsProblems)가 한다 */
/** 자기 메모리 옮기기(session.mirror)의 값: project 프로젝트 메모리로 옮긴다(기본), off 옮기지 않는다 */
export const MEMORY_MIRRORS = ["project", "off"] as const;
export type MemoryMirror = (typeof MEMORY_MIRRORS)[number];
/** 이 선언이 자기 메모리를 프로젝트 메모리로 옮기나(순수): 메모리가 있고 mirror가 off가 아니면 */
export const mirrorsMemory = (c: DnaConfig): boolean => !!c.session?.memory && (c.session.mirror ?? "project") !== "off";

export function configProblems(c: DnaConfig, knownTools: readonly string[] = []): string[] {
  const out: string[] = [];
  if (!c.project?.name) out.push("project.name이 없어요");
  const b = c.context?.budget;
  if (b !== undefined && !(Number.isInteger(b) && b > 0)) out.push("context.budget은 0보다 큰 정수(글자 수)예요");
  else if (b !== undefined && b > DEFAULT_CONTEXT_BUDGET && !c.context?.why?.trim()) out.push(`context.budget을 기본(${DEFAULT_CONTEXT_BUDGET}자)보다 크게 두려면 context.why에 까닭을 적어요`);
  const m = c.context?.maxListed;
  if (m !== undefined && !(Number.isInteger(m) && m > 0)) out.push("context.maxListed는 0보다 큰 정수(의도 수)예요");
  else if (m !== undefined && m > ALWAYS_RULES_MAX && !c.context?.why?.trim()) out.push(`context.maxListed를 기본(${ALWAYS_RULES_MAX}개)보다 크게 두려면 context.why에 까닭을 적어요`);
  if (c.derive !== undefined && !(Array.isArray(c.derive) && c.derive.every((x) => typeof x === "string" && x.trim()))) out.push("derive는 빈 줄 없는 명령 글의 목록이에요");
  out.push(...routinesProblems(c.routines));
  for (const t of Object.keys(c.tools ?? {})) if (!knownTools.includes(t)) out.push(`모르는 도구 ${t}(있는 것: ${knownTools.join(", ") || "없음"})`);
  return out;
}

/** CI 일이 넘겨받는 저장소 비밀 이름(쉼표로)을 적는 환경 변수: check는 여기 든 비밀만 "없다"고 판단한다(값은 싣지 않는다). 직접 만든 CI는 적지 않아 판단받지 않는다 */
export const PASSED_ENV = "DNA_SECRETS";

/**
 * 작업 캘린더의 할 일 줄을 쓰는 기본값. 쓰지 않는다(false): 열린 일은 열린 일 도구가 전화 글로 판정하고(read_phone_open), 남은 일은 그 판정·넘김 글·작업 문서에 있어
 * 할 일 줄은 세 번째 사본이다(2026-11-17 결정: 원천에 할 일로 맞추던 것이 필요 없어 걷는다, 대화 3a2deeb1d42ab8b41249 차례 58, 조정 대화 5521c41f0db78a3e8466 차례 6).
 * 쓰려는 프로젝트는 원천의 작업 기록 행(할 일 줄 씀, dna worklog tasks on)이나 선언의 worklog.tasks: true로 켠다
 */
export const WORKLOG_TASKS_DEFAULT = false;
/** 이 선언이 작업 캘린더의 할 일 줄을 쓰나(순수): 작업 기록이 있고, tasks가 false가 아니면(비면 기본값) */
export const worklogTasks = (c: DnaConfig): boolean => !!c.worklog && (c.worklog.tasks ?? WORKLOG_TASKS_DEFAULT);

/**
 * 세션의 적용 조건을 선언에 얹는다(순수): 선언 intent.when과 세션 설정 when의 합. 세션이 조건을 주지 않으면 선언 그대로(옛 자리와 같이 도는 동안 호환).
 * 선언에 when이 없으면 세션 조건만으로 거른다(조건이 붙은 전역 원칙도 그 조건이 없으면 빠진다: 문이 그렇다고 알린다)
 * @intent principle:code.api-compat@3 principle:data.fail-loudly@1
 */
export function withSessionWhen(c: DnaConfig, when: readonly string[] | undefined): DnaConfig {
  if (!when?.length || !c.intent) return c;
  const merged = [...new Set([...(c.intent.when ?? []), ...when])];
  return { ...c, intent: { ...c.intent, when: merged } };
}
