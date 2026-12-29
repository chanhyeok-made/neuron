/**
 * 세션 설정 계약(순수, 하네스·교환원 이름을 모른다): 바깥이 "원천 키 K의 프로젝트를 하네스 Y로, 자리 Z에서 맡는다"고 정한 것을 neuron에 넘기는 모양.
 * neuron은 이 모양만 정하고 누가 넘기는지(교환원이 세션을 깨울 때, 클라우드 환경 변수, …)는 모른다. 넘기는 길은 환경 변수 하나(SESSION_CONFIG_ENV, JSON 한 줄)다.
 * 프로젝트는 프로젝트 id(projectId: 원천의 프로젝트 목록 자리, 속을 모르는 값) 하나로 고른다(projectOfId): 이름·공간은 짐작하지 않는다(설계 문서 119070d6 판 6).
 * 프로젝트 id 없이 원천 키(keys.source)만 준 옛 모양은 받지 않는다(keyOnlyRefused): 키의 공간으로 고르던 옛 길(projectOfKeySpace)은 세션 생성기가 모두 projectId를 넘겨 2026-12-08에 걷었다.
 * 설계 초안 문서 98a48573의 `4번 인터페이스` 절(2026-11-07), 이름 없이 키로(2026-11-08 한 에이전트 부탁).
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:data.fail-loudly@1 principle:data.fixed-ids@1
 */

/** 세션 설정을 넘기는 환경 변수(JSON 한 줄) */
export const SESSION_CONFIG_ENV = "NEURON_SESSION_CONFIG";

import { hookSuppliersProblem as supplierProblem, type HookSuppliers } from "./hook-suppliers";
const hookSuppliersProblem = supplierProblem; // 스크립트에는 함께 싣는 이름을 그대로 부른다
import type { Harness } from "./harness";
import type { SourceSpace } from "./source";

/** 원천 공간(정본은 원천 계약 contracts/source) */
export type { SourceSpace };

/** 세션 설정이 고르는 하네스(깐 하네스 표의 id, 모양은 하네스 계약 HARNESS_ID) */
export type { Harness };

/** 준비 주인이 승인한 자리 조회·검사 자료. 권한을 부여하지 않는다. */
export type ExecutionPlace = { root: string; project: string; id?: string; space?: string };

export type SessionConfig = {
  /** 판 1은 코드 묶음, 판 2는 명시한 자리 목록과 전용 가변 상태도 분리한다. 실행 환경이 설치 영수증의 고정 입력과 외부 의존성을 봉인한다. */
  hookExecution?: { version: 1; directory: string } | { version: 2; directory: string; stateDirectory: string; places: readonly ExecutionPlace[] };
  /** 준비 주인이 승인한 공급자 선언. 없으면 외부 공급자 없음, 옛 판은 모르는 칸으로 거절한다. */
  hookSuppliers?: HookSuppliers;
  /**
   * 호출 관측 판 1(공통 호출 관측 계약 0841b84d 판6 2절): 있으면 neuron 호출자가 직접 자식 훅 호출의 사실을 endpoint의 수집 창구에 낸다. 없으면 관측하지 않는다(옛 판은 모르는 칸으로 거절한다).
   * 비밀은 싣지 않고 bearer가 든 환경 변수 이름(tokenEnv)만. 두 시간(ms)은 세션 생성기가 환경 정책으로 정한다(neuron 기본값 없음): requestTimeoutMs는 요청 한 번, totalWaitBudgetMs는 동기 dispatch 한 번과 그 자손이 관측 때문에 기다리는 합계
   */
  hookObservation?: { version: 1; endpoint: string; tokenEnv: string; requestTimeoutMs: number; totalWaitBudgetMs: number };
  /** 이 세션이 맡은 프로젝트의 id: 원천의 프로젝트 목록에서 그 프로젝트의 자리(선언의 project.id). neuron은 속을 모른다(원천 어댑터의 id) */
  projectId?: string;
  /** 옛 모양: 프로젝트 이름(선언의 project.name). 받기만 하고 새로 쓰지 않는다(projectId를 준다). 받으면 그대로 name이다 */
  project?: string;
  /**
   * 이 기기에서 그 프로젝트를 부르는 이름(자리 선언의 project.name). 바깥이 주지 않고 neuron이 채운다: 프로젝트 id는 그 id를 가리키는 자리의 이름으로(projectOfId),
   * 옛 모양(이름)은 그 이름. 채우기 전에는 비어 있다
   */
  name?: string;
  /**
   * 하네스(깐 하네스 표의 id). 있으면 그 하네스에만 훅을 올리고, 못 올리면(이 조립에 없는 하네스도) 분명히 실패한다. 없으면 기기에서 찾은 하네스 모두.
   * 여기서는 모양(HARNESS_ID)만 본다: 어떤 하네스가 있는지는 조립이 안다(0.392.0 앞에는 닫힌 목록과 견줬다)
   */
  harness?: Harness;
  /** 자리 뿌리(없으면 세션을 연 폴더) */
  place?: string;
  /** neuron이 바라는 키 이름(KEY_NAMES) → 값이 든 환경 변수 이름. 값은 싣지 않는다 */
  keys?: Readonly<Record<string, string>>;
  /** 이 세션을 돌리는 AI 에이전트의 id(세션 생성기가 정한다). neuron은 모양만 보고 재기 이벤트에 붙인다: 에이전트가 무엇인지 모른다 */
  agentId?: string;
  /** 이 에이전트에 꽂아 둔 도구 역할 목록(영문 소문자, 꽂힌 MCP 서버 이름과 같다). 도구를 고르고 꽂는 것은 에이전트 선언 몫이고 neuron은 모양만 본다: neuron 기능이 의존하는 도구(`requires --tools`)가 이 목록에 없으면 분명히 실패한다. 없으면 판정하지 않는다(짐작해서 통과시키지 않는다) */
  tools?: readonly string[];
  /**
   * 이 세션에 맞는 적용 조건(의도 행 "적용 조건" 칸의 값 이름 목록). 선언의 intent.when과 합쳐 지시 글을 거른다: 조건이 붙은 행은 맞는 것만 전문이 실리고, 조건이 빈 행은 늘 실린다.
   * 같은 저장소의 세션마다 다른 조건을 줄 때 쓴다(세션 생성기가 정한다). neuron은 값의 뜻을 모르고 이름으로만 견준다
   */
  when?: readonly string[];
  /**
   * 이 프로젝트에서 뺄 필수 부분과 그 까닭·허락 글(SessionWaive). 저장소 없는 자리의 선언(자리 줄)이 원천 키 없이 말하는 길이다: 원천 키가 그 자리의 준비에만 닿아
   * 다른 세션이 프로젝트 DB의 "뺀 까닭" 칸을 쓸 수 없다(2026-11-17 조정 동의, 전화 대화 5b4d2e568e50f335ca9b 차례 2). 여기선 모양만 본다:
   * 뺄 수 있는 부분인가는 원천 계약의 WAIVABLE_PARTS 한 곳에서 판정한다(project-pack, 뺄 수 없으면 분명히 알린다). 프로젝트 DB 칸에 이미 적혔으면 원천이 이긴다
   */
  waive?: readonly SessionWaive[];
  /**
   * 자리가 OS로 이 세션 프로세스(와 자식)의 쓰기를 write 안으로 가둔다(진짜 절대 경로 목록, 자리가 준 사실). by는 기록용(가둔 장치 이름)이다.
   * 있으면 neuron은 다른 자리 가운데 write 안에 들거나 write와 겹치는 것만 훑고 기기 자리 목록에 쓰지 않는다. 없으면 가둠을 모른다(OtherPlaces).
   * 가둠 밖에서 사람이 명령마다 허락해 돌린 쓰기는 이 사실에 들지 않는다: 그 기록은 자리의 허락 기록에 있다
   * @intent principle:data.facts-only@1
   */
  confinement?: { version: 1; by: string; write: readonly string[] };
  /**
   * 사람 말 파일(contracts/said saidLinesOf): 세션을 띄운 자리가 이 세션이 든 대화의 글을 덧붙이는 JSONL 파일(file, 일터 밖 자리가 쥔 곳의 절대 경로)과
   * 그 대화의 사람 번호(owner, 대화 안에서 바뀌지 않아 한 번만). 받는 판은 `requires --json`의 said. 있으면 끝 훅이 이 파일만 읽고 전화망을 부르지 않는다. 없으면 끝 훅의 사람 말 알림을 돌리지 않는다
   * @intent principle:data.facts-only@1
   */
  said?: { version: 1; file: string; owner: string };
  /**
   * 일터에 이미 있는 지시 글(하네스마다 준비가 세우는 글, install-hooks --json의 sealed에 든 것)을 이 세션의 준비가 그대로 둔다(내용·stat 모두, 없던 것도 만들지 않는다).
   * 원천이 바뀌었어도 쓰지 않고 다음 세션의 준비가 받는다. 자리가 앞 세션의 일터를 그대로 이어 받아야 하는 세션(예: 그 일터에 받은 허락을 쓰려고 잇는 세션)에 준다. 없으면 지금처럼 새로 쓴다
   * (전화 대화 0c15825ed44c7c5593cc 차례 6)
   */
  keepInstructions?: true;
  /**
   * 일터(자리 폴더) 아래에 이 준비가 아무것도 쓰지 않는다: 지시 글뿐 아니라 입구(.neuron/agent.mjs)·훅·사본 등 준비가 세우는 모든 파일을 고치지도·새로 만들지도·같은 글로 다시 쓰지도·걷지도 않는다(내용·stat 모두).
   * 판정(env·쓸 곳·봉인·조직 값)은 칸이 없을 때와 같이 다 하고, 달라진 것은 held로 알려 다음 준비가 받는다. 일터 밖(세션 폴더 칸 등)은 지금처럼 쓴다.
   * 자리가 일터 지문에 묶인 허락(run_outside)을 쓰려고 앞 일터를 그대로 이어 받는 세션에 준다. keepInstructions를 품는다(전화 대화 7005a23f83fbdd1f6637 차례 1)
   */
  keepPlace?: true;
};

/**
 * 자리 입구가 keepPlace를 끝까지 지킨다는 표시(입구 글 첫머리 줄 `// dna-keep-place: …`, 0.669.0부터): 이 표시가 있는 입구는 keepPlace 세션에서
 * install-hooks와 하네스 훅(SessionStart 등)이 일터 아래에 아무것도 쓰지 않는다. keepPlace는 입구도 그대로 두므로 일터에 앞 판 입구가 남을 수 있다:
 * 띄우는 쪽은 띄우기 전에 일터 입구(contracts/place의 PLACE_ENTRIES 가운데 있는 첫 것)를 읽기만 해서 가르고, 표시가 없으면(옛 판·입구 없음) 모름이라 keepPlace를 싣지 않는다
 * (전화 대화 7005a23f83fbdd1f6637 차례 11)
 */
export const KEEP_PLACE_MARK = "dna-keep-place";
/** 표시를 찾는 첫머리 줄 수 */
export const KEEP_PLACE_MARK_LINES = 20;
/** 이 일터 입구 글로 keepPlace가 시작 훅까지 일터를 그대로 두나(순수): 표시가 있으면 yes, 없으면(글 없음 포함) unknown */
export function keepPlaceReadyOf(entryText: string | null): "yes" | "unknown" {
  return entryText !== null && entryText.split("\n", KEEP_PLACE_MARK_LINES).some((l) => l.startsWith(`// ${KEEP_PLACE_MARK}:`)) ? "yes" : "unknown";
}

/** 뺄 부분 하나: part는 원천 부분 id(뺄 수 있나는 WAIVABLE_PARTS가 정한다), why는 까닭, approval은 허락 글 자리(<20자리 대화 id>#<차례>) */
export type SessionWaive = { part: string; why: string; approval: string };

/** 세션 설정이 자리를 말할 수 있는 키: source는 세션 프로젝트의 원천 키 */
export const KEY_NAMES = ["source"] as const;

export type SessionConfigRead = { kind: "none" } | { kind: "ok"; config: SessionConfig } | { kind: "bad"; reason: string };

/**
 * 환경 변수 값 → 세션 설정(순수). 비었으면 none, 모양이 틀리면 bad와 까닭(짐작하지 않고 분명히 실패하게).
 * 런타임 입구에 옮겨 실으므로 스스로 완결되게 둔다
 */
export function sessionConfigOf(value: unknown): SessionConfigRead {
  if (typeof value !== "string" || !value.trim()) return { kind: "none" };
  let v: unknown;
  try {
    v = JSON.parse(value);
  } catch {
    return { kind: "bad", reason: "JSON이 아니에요" };
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { kind: "bad", reason: "객체가 아니에요" };
  const o = v as Record<string, unknown>;
  if (o.projectId !== undefined && (typeof o.projectId !== "string" || !o.projectId.trim())) return { kind: "bad", reason: "projectId는 프로젝트 id(원천의 프로젝트 목록 자리)예요: 비지 않은 글" };
  if (o.project !== undefined && (typeof o.project !== "string" || !o.project.trim())) return { kind: "bad", reason: "project는 비지 않은 글이에요(옛 모양: 새로는 projectId를 줘요)" };
  if (o.project !== undefined && o.projectId !== undefined) return { kind: "bad", reason: "project(옛 이름)와 projectId를 함께 주지 않아요: projectId만 줘요" };
  if (o.harness !== undefined && (typeof o.harness !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(o.harness))) return { kind: "bad", reason: "harness는 하네스 id(소문자·숫자·-, 40자까지)예요" }; // 모양은 HARNESS_ID와 같다(시험이 본다)
  if (o.place !== undefined && (typeof o.place !== "string" || !o.place.startsWith("/"))) return { kind: "bad", reason: "place는 절대 경로예요" };
  const keys = o.keys;
  if (keys !== undefined && (!keys || typeof keys !== "object" || Array.isArray(keys) || !Object.values(keys).every((x) => typeof x === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(x)))) return { kind: "bad", reason: "keys는 { 키 이름: 환경 변수 이름 }이어야 해요(값은 싣지 않아요)" };
  const unknownKeys = keys ? Object.keys(keys).filter((k) => !(["source"] as readonly string[]).includes(k)) : []; // KEY_NAMES와 같다(시험이 본다)
  if (unknownKeys.length) return { kind: "bad", reason: "모르는 키 이름: " + unknownKeys.join(", ") + "(아는 것: source)" };
  if (o.project === undefined && o.projectId === undefined && !(keys as Record<string, string> | undefined)?.source) return { kind: "bad", reason: "projectId(프로젝트 id)도 keys.source(프로젝트 원천 키가 든 환경 변수 이름)도 없어요: 프로젝트 id와 그 원천을 읽을 키를 줘요" };
  if (o.agentId !== undefined && (typeof o.agentId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(o.agentId))) return { kind: "bad", reason: "agentId는 id 모양(글자·숫자·_·-, 100자까지)이에요" };
  if (o.tools !== undefined && (!Array.isArray(o.tools) || !o.tools.every((t) => typeof t === "string" && /^[a-z][a-z0-9-]*$/.test(t)))) return { kind: "bad", reason: "tools는 도구 역할 이름(영문 소문자·숫자·-)의 목록이에요" };
  // 적용 조건 이름: 비지 않은 글, 칸 값을 가르는 쉼표·가운뎃점 없이(conditionsOf와 같은 가르기)
  if (o.when !== undefined && (!Array.isArray(o.when) || !o.when.every((w) => typeof w === "string" && w.trim() !== "" && w.length <= 100 && !/[,·]/.test(w)))) return { kind: "bad", reason: "when은 적용 조건 이름(비지 않은 글, 쉼표·가운뎃점 없이)의 목록이에요" };
  // 뺄 부분: 허락 글 자리는 경계에서 꼴을 본다(자리 줄은 원천 키 없이 쓰여 보이는 허락 자리만이 장치다, 조정 대화 5b4d2e568e50f335ca9b 차례 2). 꼴은 intent/changes approvalRef와 같다(시험이 본다)
  if (o.waive !== undefined) {
    if (!Array.isArray(o.waive) || !o.waive.length) return { kind: "bad", reason: "waive는 뺄 부분({part, why, approval})의 목록이에요(비지 않게)" };
    for (const w of o.waive as unknown[]) {
      const x = w as Record<string, unknown> | null;
      if (!x || typeof x !== "object" || Array.isArray(x)) return { kind: "bad", reason: "waive의 항목은 {part, why, approval} 객체예요" };
      const odd = Object.keys(x).filter((k) => !["part", "why", "approval"].includes(k));
      if (odd.length) return { kind: "bad", reason: "waive 항목의 모르는 칸: " + odd.join(", ") };
      if (typeof x.part !== "string" || !/^[a-z][a-z0-9-]*$/.test(x.part)) return { kind: "bad", reason: "waive의 part는 원천 부분 id(영문 소문자)예요" };
      if (typeof x.why !== "string" || !x.why.trim()) return { kind: "bad", reason: "waive의 why(뺀 까닭)가 비었어요: 까닭 없이는 빼지 않아요" };
      if (typeof x.approval !== "string" || !/^[A-Za-z0-9]{20}#\d+$/.test(x.approval.trim())) return { kind: "bad", reason: "waive의 approval은 허락 글 자리(<20자리 대화 id>#<차례>)예요: 허락 글 없이는 빼지 않아요" };
    }
    const parts = (o.waive as { part: string }[]).map((w) => w.part);
    if (new Set(parts).size !== parts.length) return { kind: "bad", reason: "waive에 같은 part가 여럿이에요: 하나로 합쳐요" };
  }
  if (o.hookSuppliers !== undefined) { if (!o.harness) return { kind: "bad", reason: "hookSuppliers에는 명시한 harness가 필요해요" }; const why = hookSuppliersProblem(o.hookSuppliers); if (why) return { kind: "bad", reason: why }; }
  if (o.hookExecution !== undefined) {
    const e = o.hookExecution as Record<string, unknown> | null;
    const path = (x: unknown) => typeof x === "string" && x.startsWith("/") && !/[\x00-\x1f]/.test(x);
    if (!e || typeof e !== "object" || Array.isArray(e) || ![1, 2].includes(e.version as number) || !path(e.directory)) return { kind: "bad", reason: "hookExecution의 판·절대 경로가 잘못됐어요" };
    const fields = e.version === 1 ? ["version", "directory"] : ["version", "directory", "stateDirectory", "places"];
    if (Object.keys(e).some((k) => !fields.includes(k))) return { kind: "bad", reason: "hookExecution의 모르는 칸이 있어요" };
    if (e.version === 2) {
      if (!path(e.stateDirectory) || !Array.isArray(e.places)) return { kind: "bad", reason: "hookExecution 판 2는 stateDirectory 절대 경로와 명시한 places 목록이 필요해요([]는 다른 알려진 자리 없음)" };
      for (const p of e.places) {
        if (!p || typeof p !== "object" || Array.isArray(p) || !path(p.root) || typeof p.project !== "string" || !p.project.trim() || ["id", "space"].some((k) => p[k] !== undefined && (typeof p[k] !== "string" || !p[k].trim())) || Object.keys(p).some((k) => !["root", "project", "id", "space"].includes(k))) return { kind: "bad", reason: "places 항목은 {root:절대 경로, project:이름, id?, space?}예요" };
      }
    }
    if (!o.place || !o.harness) return { kind: "bad", reason: "hookExecution에는 명시한 place·harness가 필요해요" };
  }
  if (o.hookObservation !== undefined) {
    const h = o.hookObservation as Record<string, unknown> | null;
    if (!h || typeof h !== "object" || Array.isArray(h) || h.version !== 1) return { kind: "bad", reason: "hookObservation은 판 1 객체예요" };
    const odd = Object.keys(h).filter((k) => !["version", "endpoint", "tokenEnv", "requestTimeoutMs", "totalWaitBudgetMs"].includes(k));
    if (odd.length) return { kind: "bad", reason: "hookObservation의 모르는 칸: " + odd.join(", ") };
    // 기저 주소에는 비밀(사용자 정보)·질의·조각을 싣지 않는다: 창구는 그 아래 /events 하나다
    let url: URL | null = null;
    try { url = typeof h.endpoint === "string" ? new URL(h.endpoint) : null; } catch {}
    if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || /[\x00-\x20?#]/.test(String(h.endpoint))) return { kind: "bad", reason: "hookObservation.endpoint는 사용자 정보·질의·조각이 없는 http(s) 주소예요" };
    if (typeof h.tokenEnv !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(h.tokenEnv)) return { kind: "bad", reason: "hookObservation.tokenEnv는 bearer가 든 환경 변수 이름이에요(값은 싣지 않아요)" };
    const ms = (x: unknown) => typeof x === "number" && Number.isSafeInteger(x) && x > 0;
    if (!ms(h.requestTimeoutMs) || !ms(h.totalWaitBudgetMs) || (h.requestTimeoutMs as number) > (h.totalWaitBudgetMs as number)) return { kind: "bad", reason: "hookObservation의 requestTimeoutMs·totalWaitBudgetMs는 양의 정수(ms)이고 requestTimeoutMs가 totalWaitBudgetMs보다 크지 않아요" };
  }
  if (o.confinement !== undefined) {
    const c = o.confinement as Record<string, unknown> | null;
    if (!c || typeof c !== "object" || Array.isArray(c) || c.version !== 1) return { kind: "bad", reason: "confinement는 판 1 객체예요" };
    const odd = Object.keys(c).filter((k) => !["version", "by", "write"].includes(k));
    if (odd.length) return { kind: "bad", reason: "confinement의 모르는 칸: " + odd.join(", ") };
    if (typeof c.by !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(c.by)) return { kind: "bad", reason: "confinement.by는 가둔 장치 이름(소문자·숫자·-)이에요" };
    if (!Array.isArray(c.write) || !c.write.every((w) => typeof w === "string" && w.startsWith("/") && !/[\x00-\x1f]/.test(w))) return { kind: "bad", reason: "confinement.write는 쓸 수 있는 곳의 절대 경로 목록이에요([]는 어디에도 못 씀)" };
  }
  if (o.said !== undefined) {
    const d = o.said as Record<string, unknown> | null;
    if (!d || typeof d !== "object" || Array.isArray(d) || d.version !== 1) return { kind: "bad", reason: "said는 판 1 객체예요" };
    const odd = Object.keys(d).filter((k) => !["version", "file", "owner"].includes(k));
    if (odd.length) return { kind: "bad", reason: "said의 모르는 칸: " + odd.join(", ") };
    if (typeof d.file !== "string" || !d.file.startsWith("/") || /[\x00-\x1f]/.test(d.file)) return { kind: "bad", reason: "said.file은 사람 말 파일의 절대 경로예요" };
    if (typeof d.owner !== "string" || !/^[A-Za-z0-9]{1,64}$/.test(d.owner)) return { kind: "bad", reason: "said.owner는 대화의 사람 번호예요" };
  }
  if (o.keepInstructions !== undefined && o.keepInstructions !== true) return { kind: "bad", reason: "keepInstructions는 true만 받아요(새로 쓰려면 칸을 빼요)" };
  if (o.keepPlace !== undefined && o.keepPlace !== true) return { kind: "bad", reason: "keepPlace는 true만 받아요(일터에 쓰려면 칸을 빼요)" };
  const known = ["hookExecution", "hookSuppliers", "hookObservation", "projectId", "project", "harness", "place", "keys", "agentId", "tools", "when", "waive", "confinement", "said", "keepInstructions", "keepPlace"];
  const extra = Object.keys(o).filter((k) => !known.includes(k));
  if (extra.length) return { kind: "bad", reason: "모르는 칸: " + extra.join(", ") };
  return { kind: "ok", config: { ...(o.hookExecution !== undefined ? { hookExecution: o.hookExecution as NonNullable<SessionConfig["hookExecution"]> } : {}), ...(o.hookSuppliers !== undefined ? { hookSuppliers: o.hookSuppliers as HookSuppliers } : {}), ...(o.hookObservation !== undefined ? { hookObservation: o.hookObservation as NonNullable<SessionConfig["hookObservation"]> } : {}), ...(typeof o.projectId === "string" ? { projectId: o.projectId.trim() } : {}), ...(typeof o.project === "string" ? { project: o.project.trim(), name: o.project.trim() } : {}), ...(o.harness ? { harness: o.harness as Harness } : {}), ...(o.place ? { place: String(o.place) } : {}), ...(keys ? { keys: keys as Record<string, string> } : {}), ...(o.agentId ? { agentId: o.agentId as string } : {}), ...(Array.isArray(o.tools) ? { tools: [...new Set(o.tools as string[])] } : {}), ...(Array.isArray(o.when) && o.when.length ? { when: [...new Set((o.when as string[]).map((w) => w.trim()))] } : {}), ...(Array.isArray(o.waive) ? { waive: (o.waive as SessionWaive[]).map((w) => ({ part: w.part, why: w.why.trim(), approval: w.approval.trim() })) } : {}), ...(o.confinement !== undefined ? { confinement: { version: 1 as const, by: String((o.confinement as { by: string }).by), write: [...(o.confinement as { write: string[] }).write] } } : {}), ...(o.said !== undefined ? { said: { version: 1 as const, file: String((o.said as { file: string }).file), owner: String((o.said as { owner: string }).owner) } } : {}), ...(o.keepInstructions === true ? { keepInstructions: true as const } : {}), ...(o.keepPlace === true ? { keepPlace: true as const } : {}) } };
}

/** 읽지 못한 세션 설정을 세션 시작에 알릴 글(조용히 건너뛰지 않는다). 읽었거나 없으면 undefined */
export function sessionConfigNotice(read: SessionConfigRead, envName: string): string | undefined {
  return read.kind === "bad" ? `세션 설정(${envName})을 읽지 못해 그 프로젝트를 쓰지 않았어요: ${read.reason}. 설정을 준 쪽(사람·환경)에 알려요` : undefined;
}

export type SourceKey = { kind: "key"; key: string; from: string } | { kind: "none" } | { kind: "bad"; reason: string };

/**
 * 원천 키 값 하나의 판정(순수, 스스로 완결: 입구 스크립트에도 싣는다). 키가 들어오는 곳(환경 변수·기기 키 파일)은 모두 sourceKeyFor·configKeyOf를 거쳐 이 판정 하나를 쓴다.
 * 비었으면 none. 값은 자르지 않는다: 보이는 ASCII(0x21~0x7e) 밖 글자(빈칸·줄바꿈·제어 글자·ASCII 밖)가 하나라도 있으면 앞뒤에 있어도 bad다.
 * 떼고 쓰면 같은 열쇠가 neuron에선 되고 거절하는 다른 제품에선 죽어, 원본(금고·키 파일)의 잘못이 가려진 채 다른 곳에서 터진다(2026-11-16 조정, 전화 대화 af7d30a7d4b5e984a4e8 차례 5).
 * 키 파일의 끝 줄바꿈 하나는 값이 아니라 파일 모양이라 읽는 자리(sourceKeyFor의 기기 키)가 뗀다.
 * 까닭에는 값을 적지 않는다(자리·길이·글자 종류·어디에): fetch는 그런 값을 "Headers.append: "Bearer …" is an invalid header value"로 던지며 키를 통째로 오류 글에 담아,
 * 그 글이 세션 시작 글·stderr로 샜다(2026-11-16 전수 점검. 같은 꼴: 2026-11-14~15 자리 금고 열쇠 끝 줄바꿈 사고)
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:meta.fix-at-source@5
 */
export function keyValueOf(raw: string | null | undefined, from: string): { kind: "key"; key: string } | { kind: "none" } | { kind: "bad"; reason: string } {
  if (raw == null || raw === "") return { kind: "none" };
  const chars = [...raw];
  const good = (c: string) => /[\x21-\x7e]/.test(c);
  const odd = chars.flatMap((c, i) => (good(c) ? [] : [i]));
  if (!odd.length) return { kind: "key", key: raw };
  const kinds = [...new Set(odd.map((i) => { const c = chars[i]!; return c === "\n" || c === "\r" ? "줄바꿈" : /\s/.test(c) ? "빈칸" : c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? "제어 글자" : "ASCII 밖 글자"; }))];
  // 어디에: 처음 보이는 글자 앞이면 앞, 마지막 보이는 글자 뒤면 끝, 사이면 가운데(보이는 글자가 없으면 모두)
  const first = chars.findIndex(good), last = chars.length - 1 - [...chars].reverse().findIndex(good);
  const where = first < 0 ? ["모두"] : [...new Set(odd.map((i) => (i < first ? "앞" : i > last ? "끝" : "가운데")))];
  return { kind: "bad", reason: "원천 키(" + from + ")의 값에 머리글에 실을 수 없는 글자가 있어요(길이 " + chars.length + ", " + where.join("·") + "에 " + kinds.join("·") + " " + odd.length + "개, 값은 적지 않아요). 앞뒤 빈칸·줄바꿈도 떼지 않고 거절해요: 금고나 키 파일의 원본을 그 글자 없이 고쳐 다시 넣어요" };
}

/**
 * 프로젝트의 원천 키를 고른다(순수, 키를 읽는 곳 모두가 이 하나를 쓴다). 세션 설정이 그 프로젝트의 원천 키 자리(keys.source)를 말했으면 그 환경 변수만 보고,
 * 비었으면 다른 키로 돌지 않고 분명히 실패한다(rule:neuron.key-no-fallback). 설정을 읽지 못했어도(bad) 같다. 말하지 않았으면 저장소 키 환경 변수(keyEnv), 그다음 기기 키 파일(deviceKey).
 * 고른 값은 keyValueOf 하나로 판정한다: 자르지 않고, 못 쓰는 값이면 다음 자리로 돌지 않고 bad(그 자리를 고치게).
 * 기기 키 파일은 한 줄 글이라(agent.mjs key가 값 + 줄바꿈으로 쓴다) 끝 줄바꿈 하나(\n·\r\n)만 파일 모양으로 떼고 판정한다
 */
export function sourceKeyFor(read: SessionConfigRead, project: string, keyEnv: string | undefined, env: Readonly<Record<string, string | undefined>>, deviceKey: () => string | null | undefined): SourceKey {
  // 세션 설정을 받았는데 읽지 못했으면(모양이 틀림·말한 키 자리가 빔) 어느 키인지 모르니 다른 키로 돌지 않는다
  if (read.kind === "bad") return { kind: "bad", reason: read.reason };
  const at = (raw: string | null | undefined, from: string): SourceKey => { const v = keyValueOf(raw, from); return v.kind === "key" ? { kind: "key", key: v.key, from } : v; };
  const named = read.kind === "ok" && read.config.name === project ? read.config.keys?.source : undefined;
  if (named) { const k = at(env[named], named); return k.kind === "none" ? { kind: "bad", reason: `세션 설정이 ${project}의 원천 키를 ${named}에 둔다고 했는데 비었어요. 다른 키로 돌지 않아요: 세션 설정을 준 쪽(사람·환경)에 알려요` } : k; }
  const fromEnv = keyEnv ? at(env[keyEnv], keyEnv) : { kind: "none" as const };
  if (fromEnv.kind !== "none") return fromEnv;
  const file = deviceKey();
  return at(file == null ? file : file.replace(/\r?\n$/, ""), "device");
}

/**
 * 세션 설정이 말한 원천 키(keys.source)의 값(순수, 스스로 완결: 입구 스크립트에도 싣는다). 말하지 않았으면 none.
 * 말했는데 그 환경 변수가 비었으면 bad: 그 키가 가리킬 프로젝트를 모르니 다른 키(이 자리 키·기기 키·클라우드 네트워크 시크릿)로 돌지 않는다(rule:neuron.key-no-fallback).
 * 값은 keyValueOf 하나로 판정한다(자르지 않고, 못 쓰는 값이면 bad)
 */
export function configKeyOf(read: SessionConfigRead, envName: string, env: Readonly<Record<string, string | undefined>>): { kind: "none" } | { kind: "key"; name: string; key: string } | { kind: "bad"; reason: string } {
  const name = read.kind === "ok" ? read.config.keys?.source : undefined;
  if (!name) return { kind: "none" };
  const v = keyValueOf(env[name], name);
  if (v.kind === "key") return { kind: "key", name, key: v.key };
  return v.kind === "bad" ? v : { kind: "bad", reason: "세션 설정(" + envName + ")이 원천 키를 " + name + "에 둔다고 했는데 비었어요. 다른 키로 돌지 않아요: 설정을 준 쪽(사람·환경)에 알려요" };
}

/** 키의 공간을 둔 기기 임시 파일 이름: 키 값이 아니라 해시(16진)로 이름만 짓는다 */
export function keySpaceFileName(hashHex: string): string {
  return "key-" + hashHex.slice(0, 24) + ".json";
}

/** 둔 파일 글 → 키의 공간(모양이 틀리면 모름) */
export function keySpaceOfCache(text: string | null | undefined): SourceSpace | undefined {
  if (!text) return undefined;
  try {
    const j = JSON.parse(text) as { id?: unknown; name?: unknown };
    return j && typeof j.id === "string" && j.id ? { id: j.id, ...(typeof j.name === "string" ? { name: j.name } : {}) } : undefined;
  } catch {
    return undefined;
  }
}

/** 프로젝트를 고를 때 보는 자리: 선언의 이름, 프로젝트 id(원천의 프로젝트 목록 자리)와 공간(모르면 없다) */
export type SpacedPlace = { project: string; id?: string; space?: string };

/**
 * 자리 목록에서 이름과 공간이 엇갈린 곳(순수): 한 공간을 서로 다른 이름이 가리키거나, 한 이름이 서로 다른 공간을 가리키면 한 줄씩.
 * 프로젝트는 공간 하나, 이름은 그 공간을 부르는 말 하나라(README "단위") 엇갈리면 키로 프로젝트를 고를 수 없다
 */
export function placeClashes(places: readonly SpacedPlace[]): string[] {
  const out: string[] = [];
  const bySpace = new Map<string, Set<string>>(), byName = new Map<string, Set<string>>();
  for (const p of places) {
    if (!p.space) continue;
    bySpace.set(p.space, (bySpace.get(p.space) ?? new Set()).add(p.project));
    byName.set(p.project, (byName.get(p.project) ?? new Set()).add(p.space));
  }
  for (const [space, names] of bySpace) if (names.size > 1) out.push("원천 공간 " + space + "를 서로 다른 이름(" + [...names].sort().join(", ") + ")의 선언이 가리켜요: 한 공간은 한 프로젝트라 project.name을 하나로 맞춰요");
  for (const [name, spaces] of byName) if (spaces.size > 1) out.push("이름 " + name + "의 선언이 서로 다른 공간(" + [...spaces].sort().join(", ") + ")을 가리켜요: 다른 프로젝트면 이름을 바꾸고, 같은 프로젝트면 intent.space를 맞춰요");
  return out;
}

/** 프로젝트 id를 가리키는 자리가 이 기기에 없을 때의 이름: 어느 자리 이름과도 같지 않아 남의 프로젝트로 판정된다 */
export function unknownProjectName(id: string): string {
  return "project:" + id;
}

/**
 * 프로젝트 id를 준 세션 설정에 이름을 채운다(순수, 원천에 묻지 않는다): 그 id를 가리키는 자리 선언의 이름.
 * 맞는 자리가 없으면 unknownProjectName, 서로 다른 이름 둘이 같은 id를 가리키면 고르지 않고 실패(한 프로젝트는 이름 하나)
 */
export function projectOfId(read: SessionConfigRead, places: readonly SpacedPlace[]): SessionConfigRead {
  if (read.kind !== "ok" || !read.config.projectId) return read;
  const id = read.config.projectId;
  const names = [...new Set(places.filter((p) => p.id === id).map((p) => p.project))].sort();
  if (names.length > 1) return { kind: "bad", reason: "프로젝트 " + id + "를 서로 다른 이름의 선언(" + names.join(", ") + ")이 가리켜요: 한 프로젝트는 이름 하나예요. 한쪽 선언의 project.name을 맞춰요" };
  return { kind: "ok", config: { ...read.config, name: names[0] ?? unknownProjectName(id) } };
}

/**
 * 프로젝트 id도 이름도 없이 원천 키(keys.source)만 준 세션 설정은 받지 않는다(순수, 스스로 완결: 입구 스크립트에도 싣는다).
 * 키는 읽을 권한일 뿐 프로젝트를 말하지 않는다: 그대로 두면 그 키를 쓰지 않고 다른 키(이 자리 키·기기 키)로 조용히 돈다(rule:neuron.key-no-fallback). 그래서 분명히 실패한다
 */
export function keyOnlyRefused(read: SessionConfigRead): SessionConfigRead {
  if (read.kind !== "ok" || read.config.projectId || read.config.project || !read.config.keys?.source) return read;
  return { kind: "bad", reason: "원천 키(keys.source)만 주고 projectId가 없어요: 키는 읽을 권한일 뿐 프로젝트를 고르지 않아요(키의 공간으로 고르던 옛 길은 2026-12-08에 걷었어요). 세션 설정에 projectId를 넣어요" };
}

/** 기기 자리 목록만 있을 때(세션 설정 없음) 남의 자리를 훑는 상한: 넘으면 훑지 않고 모름으로 알린다(비용이 자리 수에 비례하지 않게) */
export const DEVICE_FOREIGN_CAP = 50;
/**
 * 끝 판정이 훑을 남의 자리(닫힌 경우, 순수): 자리가 가둠을 말하면(confined) 쓸 수 있는 곳과 겹치는 자리만, 준비 주인이 목록을 줬으면(listed, hookExecution 판 2) 그 목록,
 * 세션 설정이 없으면(device: 자리 없는 로컬) 기기 목록을 상한까지, 그 밖(설정은 있는데 둘 다 말하지 않음, 설정을 못 읽음)은 모름: 훑지 않고 까닭과 건너뛴 자리 수를 준다(짐작해 훑지 않는다)
 * @intent principle:meta.layers@1 principle:data.fail-loudly@1
 */
export type OtherPlaces<P> = { kind: "confined" | "listed" | "device"; places: P[] } | { kind: "unknown"; why: string; skipped: number };
// realOf: 자리 뿌리의 진짜 경로(가둠의 write는 진짜 경로다, 심볼릭 링크를 푼 것). 어댑터가 파일 체계로 풀어 넘긴다
export function otherPlacesOf<P extends { root: string }>(read: SessionConfigRead, places: readonly P[], cap: number, realOf: (path: string) => string = (x) => x): OtherPlaces<P> {
  const trim = (x: string) => x.replace(/(.)\/+$/, "$1");
  const within = (a: string, b: string) => { const x = trim(a), y = trim(b); return x === y || x.startsWith(y === "/" ? "/" : y + "/"); };
  if (read.kind === "ok" && read.config.confinement) { const w = read.config.confinement.write; return { kind: "confined", places: places.filter((p) => { const at = realOf(p.root); return w.some((x) => within(at, x) || within(x, at)); }) }; }
  if (read.kind === "ok" && read.config.hookExecution?.version === 2) return { kind: "listed", places: [...places] };
  if (read.kind === "none") return places.length > cap ? { kind: "unknown", why: `이 기기의 남의 자리가 ${places.length}곳으로 상한 ${cap}곳을 넘어요`, skipped: places.length } : { kind: "device", places: [...places] };
  return { kind: "unknown", why: read.kind === "bad" ? "세션 설정을 읽지 못했어요" : "세션 설정이 쓰기 가둠(confinement)도 자리 목록(hookExecution 판 2)도 말하지 않았어요", skipped: places.length };
}
/** 훅을 올릴 하네스: 목록과 꼭(strict: 못 올리면 실패)인지 */
export type HarnessChoice = { harnesses: Harness[]; strict: boolean };

/**
 * 훅을 올릴 하네스를 고른다(순수, 고르는 갈래는 여기에만): 세션 설정이 하네스를 정했으면 그것 하나를 꼭,
 * 아니면 기기에서 찾은 하네스(detected) 모두를 되는 대로. 올리는 쪽은 이 결과만 보고 설정이 있는지 모른다
 */
export function harnessesOf(read: SessionConfigRead, detected: readonly Harness[]): HarnessChoice {
  const named = read.kind === "ok" ? read.config.harness : undefined;
  return named ? { harnesses: [named], strict: true } : { harnesses: [...detected], strict: false };
}

/** 런타임 입구에 옮겨 싣는 함수 */
export const SESSION_CONFIG_FUNCTIONS = [hookSuppliersProblem, sessionConfigOf, sessionConfigNotice, keyValueOf, sourceKeyFor, configKeyOf, harnessesOf, unknownProjectName, projectOfId, keyOnlyRefused, placeClashes, otherPlacesOf] as const;
