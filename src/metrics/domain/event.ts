/**
 * 재기 이벤트의 계약(순수). 원천 어댑터(neuron CLI, 에이전트 훅)는 이 모양으로 맞추고, 내보내기 어댑터(재기 싱크)는 이 모양만 받는다.
 * 코드·대화·파일 내용은 담지 않는다: 비공개 저장소의 내용이 바깥 서비스로 나가지 않게, 규칙 id·판·열거값·숫자만 싣는다.
 * 그 가림은 checkEvent 한 곳이 한다(허용한 칸만, 글 칸은 모양 검사를 지난 것만). 훅 스크립트도 같은 함수를 글로 옮겨 쓴다(signal.ts)
 * @intent rule:neuron.measure-events@1 rule:neuron.checks-guard@1 principle:code.ports-adapters@1 principle:code.one-implementation@1
 */
import { HARNESS_ID, type Harness, MOMENTS, TOOL_KINDS, type ToolKind } from "../../contracts/harness";
import { SLIPS, type Slip } from "../../contracts/source";
import { SAID_FOUND, SAID_REF, SAID_SETTLES } from "../../contracts/said";

/**
 * 계약의 판: 칸의 뜻이 바뀌면 올린다(어댑터·질문이 판으로 가른다). 2: 세션·턴·연 때와 에이전트·모델·neuron 판 칸(2026-11-03).
 * 3: 추적 모델(2026-11-09 재기 전면 개편, 설계 문서 f3677008): 세션 → 턴(trace) → 모델 호출·도구 호출·훅 실행(span)을 trace·span·parent로 잇고, 층마다 "한 일과 결과" 종류를 더함
 */
export const METRIC_SCHEMA = 3;
/**
 * 규칙: 막음(검사) · 샘(사람이 고쳐 줌) · 실림(경로 규칙 글이 실린 때) · 연 때(색인에서 본문을 부른 때) · 교정을 물은 때
 * 추적: 세션 시작·끝 · 시작 글의 낭비(session.start_waste, contracts/start-waste) · 턴 끝(trace) · 모델 호출 · 도구 호출 · 훅 실행 · 자리 분배기의 옛 표·새 표 판정(hook.judged, 걸음 6b) · 턴 끝 검사(span)
 * 층마다 한 일: 세우기 · 원천 읽기 · 맥락 조립 · neuron 명령 · CI 일 · 새 그리기 나란히(render.compared: 자리 원천을 neuron에 들이고 두 길로 그려 견준 수, 걸음 2) · 나란히 쓰기(source.mirrored: 정본에 쓴 뒤 neuron에 같은 쓰기를 보내 견준 수)
 * 사람 말: 판정함(said.settled, 글 하나마다) · 끝 훅이 판정 없는 후보를 알림(said.nudged). `대화#차례`만 싣고 사람 글 본문은 싣지 않는다(contracts/said)
 * 재기 자신: 못 보내 쌓다가 상한을 넘어 버린 이벤트 수(metrics.dropped, 버린 것을 조용히 두지 않는다) · 쌓인 것이 차오름(metrics.backlog, 버리기 전에 바깥에서 보이게)
 */
export const EVENT_KINDS = [
  "rule.blocked", "rule.leaked", "rule.loaded", "rule.opened", "correction.asked",
  "session.started", "session.ended", "session.start_waste", "turn.ended", "llm.called", "tool.called", "hook.ran", "hook.judged", "guard.tested",
  "setup.prepared", "source.read", "context.composed", "command.ran", "ci.ran", "render.compared", "source.mirrored",
  "said.settled", "said.nudged", "metrics.dropped", "metrics.backlog",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
/** 샌 까닭: 규칙이 없었다 · 있었는데 못 찾았다 · 읽었는데 잘못 읽었다 · 알면서 안 따랐다 */
export const LEAK_CAUSES = ["missing", "unfound", "misread", "ignored"] as const;
export type LeakCause = (typeof LEAK_CAUSES)[number];
/**
 * 샌 일의 가리킴(`neuron leak --ref`·`--fixed`): 고장·실수를 본 곳(전화 대화 id·`대화#차례`·monitor 점검 id·PR 주소)과 반영한 곳(고침 PR·바뀐 기록·검사).
 * id·주소 모양만 싣는다(글이 칸에 섞여 나가지 않게)
 */
export const LEAK_REF = "^[A-Za-z0-9][A-Za-z0-9:/#._@-]{0,199}$";
export const EVENT_SOURCES = ["dna-check", "intent-check", "test", "hook", "agent", "cli", "ci"] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];
/**
 * 이벤트를 낸 하네스: 깐 하네스 표의 id라 모양(하네스 계약 HARNESS_ID)만 본다. 0.392.0 앞에는 하네스 계약의 닫힌 목록(claude-code·codex·pi)과 견줬다
 * (2026-11-07 v0.152.0 전에는 claude·codex). 보내는 값은 그대로다(조정 전화 대화 efd9925c32c1a7ef9414 차례 3 걸음 2)
 */
export type AgentName = Harness;
/** 세션이 열린 까닭(Claude·Codex SessionStart의 source). 모르는 값은 other */
export const SESSION_STARTS = ["startup", "resume", "clear", "compact", "fork", "other"] as const;
/**
 * 세션이 돈 입구의 상태: kept = 세션 설정(keepPlace)이 일터를 그대로 두라고 해서 입구가 이 세션이 준비한 판과 다르다("일터를 그대로 뒀다"가 아니다: 그대로 뒀어도 판이 같으면 칸이 없다).
 * 칸이 없으면 "kept가 아니거나 모름"이다. "일터를 새로 지었다"로 읽지 않는다. 판이 밀렸나를 재는 쪽이 kept를 뺀다: 뜻하지 않게 옛 입구로 돈 세션에는 싣지 않는다
 * (전화 대화 26ebaa49bd96bf0f4e34 차례 2, e37ad3b9ca47fbccd84e 차례 2)
 */
export const ENTRY_STATES = ["kept"] as const;
/** 도구 종류는 하네스 계약의 목록 그대로(하네스 어댑터가 이름을 종류로 옮긴다) */
export { TOOL_KINDS, type ToolKind };
export const TOKEN_KEYS = ["input", "output", "cacheRead", "cacheWrite"] as const;
/** 턴 안 호출마다 받은 입력(컨텍스트)의 처음·끝·가장 큰 값 */
export const CONTEXT_KEYS = ["start", "end", "peak"] as const;
/** 모델 호출이 멈춘 까닭 */
export const STOP_REASONS = ["end_turn", "tool_use", "max_tokens", "stop_sequence", "pause_turn", "refusal", "other"] as const;
/** 훅이 불린 때: 하네스 계약의 때(MOMENTS) 그대로, 모르는 때는 other */
export const HOOK_MOMENTS = [...MOMENTS, "other"] as const;
/** 판정 하나의 결과: 허락 · 막음 · 알림(글을 실음) · 할 말 없음 */
export const VERDICTS = ["allow", "block", "note", "none"] as const;
/** 훅이 죽은 곳: 실행기를 못 띄움 · 판정 중 예외 · 결과를 못 냄 · 입구에서 예외(판정 밖: 디스패처·자리 훅 돌리기·합치기) */
export const CRASH_STAGES = ["launch", "judge", "output", "entry"] as const;
/** 원천을 못 읽은 까닭(2층 ReadCause와 같은 말) */
export const READ_CAUSES = ["missing", "auth", "network"] as const;
/** 세우기가 문서를 읽은 길(걸음 4 자리 넘기기, setup/use-cases/draw-switch): 지금 원천 · neuron 먼저 */
export const DRAW_VIAS = ["now", "neuron"] as const;
/** 지금 원천으로 돌아간 까닭: 못 닿음 · 상한 넘김 · neuron에 없는 문서 · neuron 길(확인표)이 없음 · 칸 값을 모름 · 칸(프로젝트 목록 행)을 못 읽음 */
export const DRAW_FALLBACKS = ["unreachable", "timeout", "unread", "no-access", "bad-switch", "no-switch"] as const;
/** 세우기 결과: 세움 · 같아서 둠 · 옛 글로 열림(네트워크) · 실패 · 세션 프로젝트가 아니라 건너뜀 */
export const SETUP_OUTCOMES = ["made", "same", "stale", "failed", "skipped"] as const;
/** 일의 끝: 성공 · 실패 · 시간 넘김 · 건너뜀 · 멈춤(CI에서 취소) */
export const OUTCOMES = ["success", "failure", "timeout", "skipped", "cancelled"] as const;
/** 재는 neuron 명령. 선반 배움은 엶(shelf-show·learn-find)·남김(learn-add)·놓침(learn-missed)을 세려고 아래 명령까지 가른다 */
export const COMMANDS = ["check", "graph", "apply", "plan", "prepare", "update", "selftest", "secrets", "feedback", "propose", "metrics", "review", "init", "ci", "render", "shelf-show", "learn-find", "learn-add", "learn-missed", "other"] as const;
/** neuron이 만든 CI 일 */
export const CI_JOBS = ["check", "update", "merge", "wake", "publish"] as const;
/** 맥락 조립의 부분(3층): 지시 글의 몫마다 글자 수 */
export const CONTEXT_PARTS = ["meta", "rule", "spec", "context", "memory", "worklog", "guide", "index", "pathRules", "other"] as const;
/** 어느 규칙인지 모를 때(비우지 않는다) */
export const UNKNOWN_RULE = "unknown";

export const RULE_ID = /^[a-z]+:[a-z0-9][a-z0-9.-]*$/;

type Counts<K extends string> = Partial<Record<K, number>>;
/** 보내기 전의 이벤트: id·시각·저장소·세션은 쓰임새가 받은 도장(Stamp)으로 찍는다. 칸은 종류마다 허용한 것만(SHAPE.fields) */
export type EventDraft = {
  kind: EventKind;
  source: EventSource;
  agent?: AgentName;
  agentVersion?: string;
  model?: string;
  dna?: string;
  /** neuron 프로젝트 이름(도장이 찍는다) */
  project?: string;
  /** 세션을 돌린 AI 에이전트(세션 생성기가 넘긴 id, 하네스 agent와 따로). 도장이 찍는다 */
  agentId?: string;
  /** 추적: 턴(trace) · 이 일(span) · 위 일(parent) · 걸린 시간 */
  trace?: string;
  span?: string;
  parent?: string;
  ms?: number;
  rule?: string;
  rev?: number;
  cause?: LeakCause;
  /** session.started: 지시 글에 전문으로 실린 규칙(`id@판`) · 색인으로만 실린 규칙 · 늘 실리는 글의 글자 수 · 열린 까닭 · 세션이 쓴 neuron 꾸러미가 지어진 커밋(sha 40자, 모르면 unknown) · 입구 상태(ENTRY_STATES: 없으면 kept가 아니거나 모름) */
  rules?: string[];
  index?: string[];
  chars?: number;
  start?: (typeof SESSION_STARTS)[number];
  commit?: string;
  entry?: (typeof ENTRY_STATES)[number];
  /** turn.ended: 턴 id(에이전트가 준 id) · 모델 호출 수 · 도구 종류마다 호출 수 · 토큰 · 컨텍스트 크기 · 컨텍스트를 가장 많이 늘린 도구 이름(다섯까지) */
  turn?: string;
  calls?: number;
  tools?: Counts<ToolKind>;
  tokens?: Counts<(typeof TOKEN_KEYS)[number]>;
  context?: Counts<(typeof CONTEXT_KEYS)[number]>;
  grew?: Record<string, number>;
  /** session.start_waste: 시작 글의 낭비(이름은 한 소비 저장소가 부탁한 속성 그대로, contracts/start-waste StartWaste) */
  bytes_total?: number;
  bytes_memory?: number;
  memory_reads?: number;
  /** 그중 neuron 명령(문서 포트)이 받은 수(세션 잇기가 아닌 쪽, 있을 때만) */
  memory_reads_cmd?: number;
  superseded_rows?: number;
  duplicate_lines?: number;
  index_chars?: number;
  /** session.ended: 턴 수 */
  turns?: number;
  /** llm.called: 이 호출이 받은 입력 크기(토큰) · 멈춘 까닭 */
  size?: number;
  stop?: (typeof STOP_REASONS)[number];
  /** tool.called: 도구 종류 · 이름(모양만) · 오류 · 하위 에이전트 안 · 결과 크기(size, 토큰 어림) */
  tool?: ToolKind;
  name?: string;
  error?: boolean;
  sub?: boolean;
  /** hook.ran: 때 · 판정 결과 · 판정 id들 · 죽은 곳 */
  hook?: (typeof HOOK_MOMENTS)[number];
  verdict?: (typeof VERDICTS)[number];
  judges?: string[];
  crashed?: (typeof CRASH_STAGES)[number];
  /** hook.ran(stop, place-hooks): 막은 훅 이름 · 이어 가는 끝(stop_hook_active)이었나 */
  blocked?: string[];
  again?: boolean;
  /** hook.judged(걸음 6b): 입력 지문 · 새 표의 판정 · 두 표가 갈린 훅 · 새 표가 버린 막음 */
  print?: string;
  shadow?: (typeof VERDICTS)[number];
  differHooks?: string[];
  droppedBlocks?: string[];
  /** guard.tested·ci.ran·command.ran: 끝 · 돈 시험 수 · 깨진 수 */
  outcome?: (typeof OUTCOMES)[number] | (typeof SETUP_OUTCOMES)[number];
  tests?: number;
  failed?: number;
  /** setup.prepared·source.read·command.ran: 원천을 못 읽은 까닭 · 바뀐 파일 수 */
  reason?: (typeof READ_CAUSES)[number];
  /** command.ran: 준 말이 틀려 멈춘 까닭(준 글은 싣지 않는다) */
  slip?: Slip;
  changed?: number;
  /** setup.prepared: 원천에 묻지 않고 기기의 사본으로 답한 문서 수(age는 그 가운데 가장 오래된 사본의 나이, 초). 훅으로 불렸으면 hook에 그 때(session-start) */
  served?: number;
  /** setup.prepared: served 가운데 원천의 표(바뀌었나 묻기, 요청 하나)로 바뀌지 않았음을 확인하고 쓴 수(그 나이는 0이라 age에 들지 않는다) */
  checked?: number;
  /** setup.prepared: 문서를 읽은 길 · 지금 원천으로 돌아간 까닭(처음 것) · 돌아가 읽은 문서 수(걸음 8에 지금 길을 걷을 때 없앤다) */
  via?: (typeof DRAW_VIAS)[number];
  fallback?: (typeof DRAW_FALLBACKS)[number];
  fellBack?: number;
  /** setup.prepared: unreachable·unread로 돌아갔을 때 neuron이 준 HTTP 상태(0은 답이 없음). 배포 중 끊김과 연결 실패를 가른다 */
  httpStatus?: number;
  /** source.read: 문서 수 · 행 수 · 바이트 · 까닭마다 못 읽은 수 · 원천 어댑터 */
  docs?: number;
  rows?: number;
  bytes?: number;
  unread?: Counts<(typeof READ_CAUSES)[number]>;
  adapter?: string;
  /** context.composed: 부분마다 글자 수 · 늘 실리는 의도 수 · 색인 의도 수 · 경로 규칙 수 */
  parts?: Counts<(typeof CONTEXT_PARTS)[number]>;
  always?: number;
  indexed?: number;
  pathRules?: number;
  /** command.ran: 명령 · 끝난 코드 · 오류·알림 지적 수 */
  command?: (typeof COMMANDS)[number];
  exit?: number;
  errors?: number;
  notes?: number;
  /** ci.ran: 일 · 깨운 저장소 수 · 합쳤나 */
  job?: (typeof CI_JOBS)[number];
  woke?: number;
  merged?: boolean;
  /** said.settled: 사람 글(`대화#차례`) · 판정 · 찾은 길 · 거르기에 걸렸나(ms는 말한 때부터 정한 때까지). said.nudged: 알린 글(said, 옛 판은 saids 목록) */
  said?: string;
  settle?: (typeof SAID_SETTLES)[number];
  found?: (typeof SAID_FOUND)[number];
  cue?: boolean;
  saids?: string[];
  /** metrics.dropped: 쌓는 곳의 상한을 넘어 버린 이벤트 수 */
  dropped?: number;
  /** render.compared: 그린 파일 수 · 같은 파일 · 다른 파일 · 지금 길에만 · neuron 길에만 · 판정 수 · 훅이 다른 판정 · 못 읽은 문서 수(있으면 견주지 않고 outcome failure) */
  files?: number;
  same?: number;
  differ?: number;
  onlyNow?: number;
  onlyNeuron?: number;
  judged?: number;
  judgeDiffer?: number;
  missed?: number;
  /** metrics.backlog: 쌓인 이벤트 수 · 가장 오래된 것의 나이(초). 쌓인 바이트는 bytes */
  queued?: number;
  age?: number;
};
export type RuleEvent = EventDraft & { schema: typeof METRIC_SCHEMA; id: string; at: string; repo: string; session?: string };
/** 보낸 이벤트(도장을 찍은 것). 예전 이름 RuleEvent와 같다 */
export type MetricEvent = RuleEvent;

const ID = "^[A-Za-z0-9_-]{1,100}$";
/** 때 칸(샌 때·반영한 때): leakMomentOf가 맞춘 UTC ISO 밀리초 모양 */
const MOMENT = "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$";
const PROJECT = "^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$";
/**
 * 칸의 모양(데이터): checkEvent가 이것만 보고 가린다. 훅 스크립트에는 JSON으로 옮겨 싣는다.
 * 칸마다 모양 하나(types), 종류마다 허용한 칸(fields)과 꼭 있어야 하는 칸(required). 글 칸은 모양(정규식)을 지난 것만: 규칙 id·판 표시·모델 이름·판 번호·id 모양이 아니면 막는다(코드·대화가 칸에 섞여 나가지 않게)
 */
export const SHAPE = {
  kinds: EVENT_KINDS,
  sources: EVENT_SOURCES,
  causes: LEAK_CAUSES,
  starts: SESSION_STARTS,
  toolKinds: TOOL_KINDS,
  tokenKeys: TOKEN_KEYS,
  contextKeys: CONTEXT_KEYS,
  /** 도구 이름(grew의 열쇠, tool.called의 name): 이름 모양만 */
  toolName: "^[A-Za-z0-9_.-]{1,100}$",
  maxGrew: 5,
  unknownRule: UNKNOWN_RULE,
  ruleId: RULE_ID.source,
  ruleRev: "^[a-z]+:[a-z0-9][a-z0-9.-]*@[1-9][0-9]{0,5}$",
  model: "^[A-Za-z0-9][A-Za-z0-9._:/\\[\\]-]{0,99}$",
  version: "^[0-9]+\\.[0-9]+\\.[0-9]+[0-9A-Za-z.+-]{0,40}$",
  token: ID,
  /** neuron 프로젝트 이름(선언의 project.name): 저장소와 따로 프로젝트마다 나눠 본다. 모양이 아니면 싣지 않는다(도장이 거른다) */
  project: PROJECT,
  /** 세션: 에이전트 세션 id나 CI 실행 주소 */
  session: "^[A-Za-z0-9_:/.#-]{1,200}$",
  maxList: 500,
  /** 도장 칸(쓰임새가 찍는다)과 어느 종류에나 붙는 칸 */
  stamp: ["schema", "id", "at", "repo", "session"],
  common: ["kind", "source", "agent", "agentVersion", "model", "dna", "project", "agentId", "trace", "span", "parent", "ms"],
  /** 칸마다 모양: int(0 이상 정수) · pos(1 이상) · bool · enum(목록) · re(정규식 글) · rule(규칙 id나 unknown) · list(정규식 글 목록) · counts(열쇠 목록마다 정수) · named(정규식 열쇠마다 정수, 최대 개수) */
  types: {
    agent: { t: "re", re: HARNESS_ID },
    source: { t: "enum", of: EVENT_SOURCES },
    agentVersion: { t: "re", re: "^[0-9]+\\.[0-9]+\\.[0-9]+[0-9A-Za-z.+-]{0,40}$" },
    dna: { t: "re", re: "^[0-9]+\\.[0-9]+\\.[0-9]+[0-9A-Za-z.+-]{0,40}$" },
    model: { t: "re", re: "^[A-Za-z0-9][A-Za-z0-9._:/\\[\\]-]{0,99}$" },
    commit: { t: "re", re: "^([0-9a-f]{40}|unknown)$" },
    project: { t: "re", re: PROJECT },
    agentId: { t: "re", re: ID },
    trace: { t: "re", re: ID },
    span: { t: "re", re: ID },
    parent: { t: "re", re: ID },
    turn: { t: "re", re: ID },
    adapter: { t: "re", re: ID },
    name: { t: "re", re: "^[A-Za-z0-9_.-]{1,100}$" },
    ms: { t: "int" }, chars: { t: "int" }, calls: { t: "int" }, turns: { t: "int" }, size: { t: "int" }, tests: { t: "int" }, failed: { t: "int" },
    changed: { t: "int" }, docs: { t: "int" }, rows: { t: "int" }, bytes: { t: "int" }, always: { t: "int" }, indexed: { t: "int" }, pathRules: { t: "int" },
    exit: { t: "int" }, errors: { t: "int" }, notes: { t: "int" }, woke: { t: "int" }, served: { t: "int" }, checked: { t: "int" }, fellBack: { t: "int" }, httpStatus: { t: "int" }, dropped: { t: "pos" }, queued: { t: "pos" }, age: { t: "int" },
    files: { t: "int" }, same: { t: "int" }, differ: { t: "int" }, onlyNow: { t: "int" }, onlyNeuron: { t: "int" }, judged: { t: "int" }, judgeDiffer: { t: "int" }, missed: { t: "int" },
    bytes_total: { t: "int" }, bytes_memory: { t: "int" }, memory_reads: { t: "int" }, memory_reads_cmd: { t: "int" }, superseded_rows: { t: "int" }, duplicate_lines: { t: "int" }, index_chars: { t: "int" },
    rev: { t: "pos" },
    error: { t: "bool" }, sub: { t: "bool" }, merged: { t: "bool" }, cue: { t: "bool" }, again: { t: "bool" },
    said: { t: "re", re: SAID_REF },
    saids: { t: "list", re: SAID_REF, what: "`대화#차례`" },
    settle: { t: "enum", of: SAID_SETTLES },
    found: { t: "enum", of: SAID_FOUND },
    rule: { t: "rule" },
    cause: { t: "enum", of: LEAK_CAUSES },
    // 샌(고장이 난) 때(`--at`, leakMomentOf가 맞춘 모양) · 어느 고장·실수에서 · 반영한 곳 · 반영한 때(`--fixed-at`, 없으면 적은 때가 반영한 때)
    happened: { t: "re", re: MOMENT },
    ref: { t: "re", re: LEAK_REF },
    fixed: { t: "re", re: LEAK_REF },
    fixed_at: { t: "re", re: MOMENT },
    start: { t: "enum", of: SESSION_STARTS },
    entry: { t: "enum", of: ENTRY_STATES },
    stop: { t: "enum", of: STOP_REASONS },
    tool: { t: "enum", of: TOOL_KINDS },
    hook: { t: "enum", of: HOOK_MOMENTS },
    verdict: { t: "enum", of: VERDICTS },
    crashed: { t: "enum", of: CRASH_STAGES },
    outcome: { t: "enum", of: [...OUTCOMES, ...SETUP_OUTCOMES] },
    reason: { t: "enum", of: READ_CAUSES },
    slip: { t: "enum", of: SLIPS },
    via: { t: "enum", of: DRAW_VIAS },
    fallback: { t: "enum", of: DRAW_FALLBACKS },
    command: { t: "enum", of: COMMANDS },
    job: { t: "enum", of: CI_JOBS },
    rules: { t: "list", re: "^[a-z]+:[a-z0-9][a-z0-9.-]*@[1-9][0-9]{0,5}$", what: "`id@판`" },
    index: { t: "list", re: "^[a-z]+:[a-z0-9][a-z0-9.-]*@[1-9][0-9]{0,5}$", what: "`id@판`" },
    judges: { t: "list", re: "^[a-z][a-z0-9.-]{0,60}$", what: "판정 id" },
    hooks: { t: "list", re: "^[a-z][a-z0-9.-]{0,60}$", what: "훅 이름(hookIdOf)" },
    blocked: { t: "list", re: "^[a-z][a-z0-9.-]{0,60}$", what: "막은 훅 이름(hookIdOf)" },
    // hook.judged(걸음 6b): 훅 입력의 지문(내용 없이 같은 입력을 묶는다) · 새 표(그림자)의 판정 · 두 표가 갈린 훅 · 새 표가 버린 막음(mayBlock false인데 막음)
    print: { t: "re", re: "^[0-9a-f]{8}$" },
    shadow: { t: "enum", of: VERDICTS },
    differHooks: { t: "list", re: "^[a-z][a-z0-9.-]{0,60}$", what: "두 표가 갈린 훅 이름(hookIdOf)" },
    droppedBlocks: { t: "list", re: "^[a-z][a-z0-9.-]{0,60}$", what: "새 표가 버린 막음의 훅 이름(hookIdOf)" },
    tools: { t: "counts", keys: TOOL_KINDS },
    tokens: { t: "counts", keys: TOKEN_KEYS },
    context: { t: "counts", keys: CONTEXT_KEYS },
    unread: { t: "counts", keys: READ_CAUSES },
    parts: { t: "counts", keys: CONTEXT_PARTS },
    grew: { t: "named", re: "^[A-Za-z0-9_.-]{1,100}$", max: 5 },
    // source.mirrored: 어긋난 쓰기마다 한 줄 `<요청>:<id>:<무엇>`(글 내용·까닭 글 없이). 무엇은 다른 부분(title·body·row를 +로) 또는 그림자에 못 쓴 갈래(missed.unreached·refused·failed·reread)
    offs: { t: "list", re: "^[A-Za-z]{2,20}:[A-Za-z0-9_-]{0,128}:((title|body|row)(\\+(title|body|row)){0,2}|missed\\.(unreached|refused|failed|reread))$", what: "`요청:id:무엇`" },
  },
  /** 종류마다 더 붙는 칸 */
  fields: {
    "rule.blocked": ["rule", "rev"],
    "rule.leaked": ["rule", "rev", "cause", "happened", "ref", "fixed", "fixed_at"],
    "rule.loaded": ["rule", "rev"],
    "rule.opened": ["rule", "rev"],
    "correction.asked": [],
    "session.started": ["rules", "index", "chars", "start", "commit", "entry"],
    "session.ended": ["turns", "tokens", "calls"],
    "session.start_waste": ["bytes_total", "bytes_memory", "memory_reads", "memory_reads_cmd", "superseded_rows", "duplicate_lines", "index_chars", "via", "fallback", "fellBack"],
    "turn.ended": ["turn", "calls", "tools", "tokens", "context", "grew"],
    "llm.called": ["tokens", "size", "stop"],
    "tool.called": ["tool", "name", "size", "error", "sub"],
    "hook.ran": ["hook", "verdict", "judges", "crashed", "calls", "failed", "hooks", "blocked", "again"],
    // 자리 분배기의 한 때(걸음 6b 나란히): 옛 표 판정(verdict·막은 훅 blocked)과 새 표 판정(shadow), 갈린 훅·버린 막음. 막음의 까닭 id는 지금 막은 훅 이름이다(판정이 까닭 id를 내면 칸을 더한다)
    "hook.judged": ["hook", "print", "verdict", "shadow", "judges", "calls", "blocked", "differHooks", "droppedBlocks"],
    "guard.tested": ["outcome", "tests", "failed"],
    "setup.prepared": ["outcome", "reason", "changed", "served", "checked", "age", "hook", "via", "fallback", "httpStatus", "fellBack"],
    "source.read": ["docs", "rows", "bytes", "unread", "adapter"],
    "context.composed": ["parts", "chars", "always", "indexed", "pathRules"],
    "command.ran": ["command", "exit", "slip", "reason", "errors", "notes"],
    "ci.ran": ["job", "outcome", "woke", "merged"],
    "render.compared": ["outcome", "files", "same", "differ", "onlyNow", "onlyNeuron", "judged", "judgeDiffer", "missed", "hook"],
    // 나란히 쓰기(명령 하나에 한 건): 정본에 쓴 뒤 그림자(neuron)에 같은 쓰기를 보내 되읽어 견준 수. 같다 · 다르다 · 그림자에 못 씀, 어긋난 쓰기의 줄(offs, 0.596.0부터)
    "source.mirrored": ["outcome", "same", "differ", "missed", "offs"],
    "said.settled": ["said", "settle", "found", "cue"],
    // 알린 글마다 한 건(said). saids(목록)는 0.289.0 훅이 낸 옛 모양: 쌓인 것을 버리지 않게 받기만 한다(principle:code.api-compat)
    "said.nudged": ["said", "saids"],
    "metrics.dropped": ["dropped"],
    "metrics.backlog": ["bytes", "queued", "age"],
  },
  /** 종류마다 꼭 있어야 하는 칸 */
  required: {
    "rule.blocked": ["rule"], "rule.leaked": ["rule", "cause"], "rule.loaded": ["rule"], "rule.opened": ["rule"],
    "llm.called": ["trace"], "tool.called": ["trace", "tool"], "hook.ran": ["hook"], "hook.judged": ["hook", "print", "verdict", "shadow"], "guard.tested": ["outcome"],
    "setup.prepared": ["outcome"], "command.ran": ["command", "exit"], "ci.ran": ["job", "outcome"], "render.compared": ["outcome"], "source.mirrored": ["outcome"],
    "said.settled": ["said", "settle", "found"], "session.start_waste": ["bytes_total", "bytes_memory", "memory_reads", "superseded_rows", "duplicate_lines", "index_chars"], "metrics.dropped": ["dropped"], "metrics.backlog": ["bytes", "queued"],
  },
} as const;
export type Shape = typeof SHAPE;

/**
 * 이벤트 하나의 틀린 곳(없으면 빈 목록). 도장 칸이 있으면 그것도 본다(보내기 직전의 마지막 가림).
 * 칸의 모양표(SHAPE.types) 하나로 가린다: 칸을 더할 때 이 함수는 고치지 않는다.
 * 스스로 완결된 함수다(바깥 이름을 부르지 않는다): 훅 스크립트에 글로 옮겨 실어 같은 가림을 쓴다
 */
export function checkEvent(e: Readonly<Record<string, unknown>>, S: Shape): string[] {
  const out: string[] = [];
  const kind = String(e.kind);
  // 제 것인 종류만(물려받은 이름 constructor 등은 모르는 종류). 훅 스크립트에 옮겨지는 함수라 contracts/own을 부르지 못해 Object.hasOwn을 바로 쓴다
  const fields = Object.hasOwn(S.fields, kind) ? (S.fields as Record<string, readonly string[]>)[kind] : undefined;
  if (!fields) return [`모르는 종류 ${kind}`];
  const allowed = new Set<string>([...S.stamp, ...S.common, ...fields]);
  for (const k of Object.keys(e)) if (e[k] !== undefined && !allowed.has(k)) out.push(`${kind}에 없는 칸 ${k}`);
  if (e.source === undefined) out.push("출처(source)가 없어요");
  for (const k of (Object.hasOwn(S.required, kind) ? (S.required as Record<string, readonly string[]>)[kind] : undefined) ?? []) {
    if (e[k] !== undefined) continue;
    out.push(k === "rule" ? "규칙 id(rule)가 없어요" : k === "cause" ? `샌 까닭(--cause)이 없어요: ${S.causes.join(" · ")}` : `${kind}에 ${k}가 없어요`);
  }
  const re = (s: string) => new RegExp(s);
  const int = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;
  const show = (v: unknown) => String(typeof v === "object" ? JSON.stringify(v) : v).slice(0, 40);
  type T = { t: string; of?: readonly string[]; re?: string; keys?: readonly string[]; max?: number; what?: string };
  const types = S.types as unknown as Record<string, T>;
  for (const [k, v] of Object.entries(e)) {
    const ty = types[k];
    if (v === undefined || !ty || !allowed.has(k)) continue;
    const ok =
      ty.t === "int" ? int(v)
      : ty.t === "pos" ? int(v) && (v as number) > 0
      : ty.t === "bool" ? typeof v === "boolean"
      : ty.t === "enum" ? ty.of!.includes(v as string)
      : ty.t === "re" ? typeof v === "string" && re(ty.re!).test(v)
      : ty.t === "rule" ? v === S.unknownRule || (typeof v === "string" && re(S.ruleId).test(v))
      : ty.t === "list" ? Array.isArray(v) && v.length <= S.maxList && v.every((x) => typeof x === "string" && re(ty.re!).test(x))
      : ty.t === "counts" ? !!v && typeof v === "object" && !Array.isArray(v) && Object.entries(v).every(([n, c]) => ty.keys!.includes(n) && int(c))
      : ty.t === "named" ? !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length <= ty.max! && Object.entries(v).every(([n, c]) => re(ty.re!).test(n) && int(c))
      : false;
    if (ok) continue;
    const want =
      ty.t === "int" ? "0 이상의 정수" : ty.t === "pos" ? "1부터의 정수" : ty.t === "bool" ? "참·거짓" : ty.t === "enum" ? ty.of!.join("·") + " 가운데 하나"
      : ty.t === "rule" ? "규칙 id(예: rule:neuron.merge-own, rule:neuron.source-copy)" : ty.t === "list" ? `${ty.what} 목록(${S.maxList}개까지)`
      : ty.t === "counts" ? `${ty.keys!.join("·")}마다 0 이상의 정수` : ty.t === "named" ? `이름마다 0 이상의 정수(${ty.max}개까지)` : "정한 모양";
    out.push(`${k}는 ${want}여야 해요: ${show(v)}`);
  }
  if (e.repo !== undefined && !(typeof e.repo === "string" && /^[\w.-]+(\/[\w.-]+)?$/.test(e.repo))) out.push(`repo는 owner/name 모양이어야 해요: ${show(e.repo)}`);
  if (e.at !== undefined && !(typeof e.at === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(e.at))) out.push("at은 ISO 시각이어야 해요");
  if (e.id !== undefined && !(typeof e.id === "string" && re(S.token).test(e.id))) out.push("id는 id 모양이어야 해요");
  if (e.session !== undefined && !(typeof e.session === "string" && re(S.session).test(e.session))) out.push(`session은 세션 id·실행 주소 모양이어야 해요: ${show(e.session)}`);
  return out;
}

/** 넘겨받는 추적(릴레이): 프로세스·기기를 넘어 일감 하나를 trace 하나로 잇는 환경 변수(`trace:span`), 세션을 돌린 에이전트 id. 넘기는 쪽(세션 생성기·하위 프로세스)은 이 이름만 안다 */
export { AGENT_ID_ENV, TRACE_ENV } from "../../contracts/trace";

/**
 * 넘겨받은 값 → 이을 곳(순수, 훅 스크립트에 글로 싣는다). `trace:span`이면 그 trace를 잇고 그 span을 위(parent)로 둔다. 에이전트 id는 id 모양만.
 * 모양이 아니면 버린다(짐작하지 않고, 글이 칸에 섞여 나가지 않게)
 */
export function relayOf(trace: unknown, agentId: unknown, S: Shape): { trace?: string; parent?: string; agentId?: string } {
  const ID = new RegExp(S.token);
  const [t, p, ...rest] = typeof trace === "string" ? trace.trim().split(":") : [];
  const linked = t !== undefined && p !== undefined && !rest.length && ID.test(t) && ID.test(p) ? { trace: t, parent: p } : {};
  return { ...linked, ...(typeof agentId === "string" && ID.test(agentId) ? { agentId } : {}) };
}

/** 초안 하나의 틀린 곳(없으면 빈 목록) */
export const eventProblems = (e: EventDraft): string[] => checkEvent(e, SHAPE);

/** 검사 결과의 오류 줄(규칙 id가 붙은 것)에서 막은 이벤트. 같은 규칙은 한 번만 센다(한 번 돌린 검사가 그 규칙으로 막았다) */
export function blockedOf(lines: readonly { level: string; rule?: string }[], source: EventSource, revOf: (rule: string) => number | undefined): EventDraft[] {
  // id 모양이 아닌 규칙은 unknown으로(한 줄이 모양을 어기면 도장이 이벤트를 모두 버린다)
  const rules = [...new Set(lines.filter((l) => l.level === "error").map((l) => (l.rule && RULE_ID.test(l.rule) ? l.rule : UNKNOWN_RULE)))];
  return rules.map((rule) => ({ kind: "rule.blocked", rule, rev: revOf(rule), source }));
}
