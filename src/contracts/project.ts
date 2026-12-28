/**
 * 프로젝트 목록의 계약(순수, 모양만): 프로젝트 하나는 목록의 행 하나이고, 그 행의 id가 프로젝트 id다. 이름과 부분 DB 자리(.dna)는 그 행에만 있다(정본 하나).
 * 세션 설정·자리 선언은 프로젝트 id 하나만 적고, 이름·부분은 여기서 읽는다. 목록이 어디 있는지(문서 원천의 DNA 공간, 다른 DB의 표)는 어댑터 몫이다.
 * 설계: 문서 119070d6 판 7(2026-11-09: 단위의 경계가 늘 애매하다는 지적에서)
 * @intent principle:code.ports-adapters@1 principle:data.fixed-ids@1 principle:data.fail-loudly@1
 */
import type { PartRef, Result } from "./source";

/** 프로젝트 목록의 칸 이름(neuron 말): 행 제목이 이름, .dna가 부분 DB 자리, 저장소, 번호, 읽는 프로젝트(목록 안 관계), 받는 문서(글 칸, 한 줄에 `<문서 id>:<동작>`),
 * 종류(글 칸, 비면 프로젝트·"선반"이면 선반), 받는 선반(글 칸, 줄마다 `<선반 행 id>:<깊이>…`, domain/receives) */
export const PROJECT_LIST_FIELDS = { home: ".dna", repo: "저장소", number: "번호", reads: "읽는 프로젝트", grants: "받는 문서", kind: "종류", receives: "받는 선반", skills: "스킬", when: "적용 조건" } as const;

/** 이름 목록을 담는 글 칸: 선언 없는 자리가 선언 대신 읽는다 */
export type ProjectNamesField = "skills" | "when";

/** 프로젝트 id: 어댑터만 아는 목록 행의 자리. neuron은 받아 두고 넘길 뿐이다 */
export type ProjectId = string;

/**
 * 목록의 행 하나: id, 이름(사람이 부르는 이름, 자리 선언의 project.name), 부분 DB 자리(SourceStore의 home), 코드 저장소(owner/name, 없을 수 있다),
 * 읽는 프로젝트(reads: 이 프로젝트의 키가 규칙을 읽어도 되는 다른 프로젝트 id들. 정본은 이 칸 하나이고 키 권한·check·dna rules가 여기서 나온다, domain/shared-rules)
 */
export type ProjectRecord = { id: ProjectId; name: string; home: PartRef; repo?: string; /** 이 프로젝트를 쓰는 에이전트 번호(전화망 16자리, 칸 "번호"). 번호로 세운 프로젝트만 있다: 같은 번호로 다시 세우지 않는 판정의 열쇠 */ number?: AgentNumber; reads?: readonly ProjectId[]; grants?: readonly DocGrant[]; grantsError?: string;
  /** 그릇 종류(칸 "종류"): 비면 프로젝트, "선반"이면 선반(세션을 열지 않고 배움·규칙을 담아 남이 받는 그릇). 모르는 값은 kindError에 까닭을 싣는다 */
  kind?: "shelf"; kindError?: string;
  /** 받는 선반(칸 "받는 선반", domain/receives): 이 프로젝트가 받는 선반과 깊이. 틀린 칸은 receivesError에 까닭을 싣는다 */
  receives?: readonly Receive[]; receivesError?: string;
  /** 뺀 조직 규칙(같은 칸 "받는 선반"의 `빼기:` 줄, domain/receives): 이 프로젝트의 지시 글에서 빼는 조직 규칙과 까닭. 판을 올리지 않고 한 에이전트에서만 뺀다(걸음 4.5) */
  excludes?: readonly RuleExclude[];
  /** 받는 묶음(같은 칸의 `묶음:<묶음 행 id>[; 번호=…]` 줄, domain/receives): 이름 붙인 묶음의 받는 줄·빼기 줄을 받는다. 자리 자기 줄이 묶음보다 좁다(걸음 4.5) */
  bundles?: readonly BundleUse[];
  /** 받는 스킬 이름(칸 "스킬", 빈칸·쉼표·줄로 가른다): 선언의 skills와 같은 뜻(contracts/skills 선반의 이름)이고 선언 없는 자리만 쓴다 */
  skills?: readonly string[];
  /** 이 프로젝트에 맞는 적용 조건(칸 "적용 조건", 한 줄에 하나: 조건 이름의 괄호 안에 쉼표가 있다): 선언의 intent.when과 같은 뜻이고 선언 없는 자리만 쓴다 */
  when?: readonly string[];
};


/** 목록 칸 "종류"에 적는 말: 선반 */
export const SHELF_KIND = "선반";
/** 목록 칸 "종류"에 적는 말: 묶음(걸음 4.5) */
export const BUNDLE_KIND = "묶음";
/**
 * 받는 깊이: full 전문, line 굵은 머리와 한 줄, ref 열 때 한 줄과 id(메모리 행은 "열 때 → 무엇 앞머리", 전문은 부를 때), index id만(전문은 부를 때), none 받지 않음.
 * 선반의 의도·메모리 행마다 받는 쪽 줄(Receive) 가운데 가장 좁은 줄의 깊이로 싣는다(domain/receives depthOf)
 */
export const RECEIVE_DEPTHS = ["full", "line", "ref", "index", "none"] as const;
export type ReceiveDepth = (typeof RECEIVE_DEPTHS)[number];
/**
 * 받는 선반 줄 하나(목록 행의 칸 "받는 선반"): 어느 선반(행 id)을 어떤 깊이로. number를 주면 그 번호의 세션에만, tags를 주면 그 적용 조건이 붙은 항목에만 맞는다(둘 다 없으면 그 선반 모두).
 * why는 사람이 읽는 까닭이고 `neuron prepare --loads`가 그대로 보인다
 */
export type Receive = { shelf: ProjectId; depth: ReceiveDepth; number?: AgentNumber; tags?: readonly string[]; why?: string };
/**
 * 빼기 줄 하나(칸 "받는 선반"의 `빼기:<의도 id>[; 번호=…]; 왜=<글>`): 이 프로젝트의 지시 글에서 그 조직 규칙을 뺀다. number를 주면 그 번호의 세션에서만.
 * why는 꼭 있다(뺀 까닭이 지시 글과 --loads에 보인다). 메타 원칙은 빼지 못한다(모든 일에 참인 원칙이라)
 */
export type RuleExclude = { id: string; number?: AgentNumber; why: string };
/** 묶음 받기 줄 하나(칸 "받는 선반"의 `묶음:<묶음 행 id>[; 번호=…]`): number를 주면 그 번호의 세션에서만 */
export type BundleUse = { bundle: ProjectId; number?: AgentNumber };
/**
 * 묶음(목록에서 종류가 묶음인 행, .dna 자리 없음): 여러 자리가 나눠 쓰는 받는 줄·빼기 줄 한 벌. 칸은 같은 "받는 선반"이고, 묶음 안에는 묶음 줄·번호를 두지 않는다.
 * 틀린 칸은 error에 까닭을 싣는다(그 묶음을 받는 자리에서만 실패). 프로젝트가 아니라 ProjectStore.all의 bundles로 따로 온다(프로젝트를 도는 곳이 묶음을 모르게)
 */
export type Bundle = { id: ProjectId; name: string; receives: readonly Receive[]; excludes: readonly RuleExclude[]; error?: string };

/** 에이전트 번호: 전화망 번호(16자리 소문자 16진수). 프로젝트 행과 에이전트를 잇는 고정 id(이름은 바뀔 수 있다) */
export type AgentNumber = string;
export const AGENT_NUMBER = /^[0-9a-f]{16}$/;

/**
 * 프로젝트 목록 칸 "받는 문서"의 동작 말(목록에 적힌 값, 원천 종류를 모른다): read 읽기, append 새 행 넣기, tail 본문 끝에 덧붙이기만, write 쓰기.
 * 키 권한으로는 domain/doc-grants가 neuron 말(Can)로 옮긴다. 원천마다의 권한 말로 옮기는 것은 그 원천의 키 몸 어댑터(KeyBodies)
 */
export const DOC_ACCESS = ["read", "append", "tail", "write"] as const;
export type DocAccess = (typeof DOC_ACCESS)[number];
/**
 * 선언한 자리 권한의 동작 말(목록 칸 "받는 문서"의 자리=캘린더|공간 줄): read 항목·글 읽기, read-docs 글만 읽기(항목 없음), items 항목 쓰기·글 읽기, docs 글만 쓰기(항목 없음), write 항목·글 쓰기
 */
export const PLACE_ACCESS = ["read", "read-docs", "items", "docs", "write"] as const;
export type PlaceAccess = (typeof PLACE_ACCESS)[number];
/**
 * 선언한 권한의 자리: 문서 하나(기본), 캘린더 같은 자리, 공간, 그리고 자리 id가 없는 키 몫 둘.
 * new: 키가 새 공간을 만들기(동작은 만든 공간에 줄 권한의 상한), made: 같은 주인의 다른 키가 만든 공간 전부(동작은 read-docs만, 요청마다 원천이 셈해 나중 공간도 든다)
 */
export type GrantAt = "calendar" | "space" | "new" | "made";
/** 자리 id 대신 머리에 쓰는 말 → 키 몫(칸 글 `공간 만들기:<동작>; 왜=…; 허락=…`) */
export const GRANT_SCOPE_WORD = { "공간 만들기": "new", "만든 공간": "made" } as const satisfies Readonly<Record<string, GrantAt>>;
/**
 * 받는 문서 하나(목록 행의 칸 "받는 문서"): 그 프로젝트의 원천 키 몸에 더할 남의 문서와 동작(판정은 setup/domain/doc-grants).
 * at을 주면 문서 하나가 아니라 키 모양 밖의 자리(캘린더·공간) 권한을 선언한 줄이다: 그 줄은 까닭(why)과 허락(approval, 대화 id#차례)이 꼭 있다.
 * at이 new·made면 id는 자리 id가 아니라 그 줄의 머리 말(GRANT_SCOPE_WORD)이다
 * 칸이 틀리면 행은 그대로 두고 grantsError에 까닭을 실어, 그 프로젝트의 키 몸을 낼 때만 실패한다(한 행의 틀림이 목록 전체를 막지 않게)
 */
export type DocGrant =
  | { id: string; access: DocAccess; at?: undefined; why?: string; approval?: string }
  | { id: string; access: PlaceAccess; at: GrantAt; why: string; approval: string };

/** 프로젝트 목록 포트 */
export interface ProjectStore {
  /** id의 프로젝트. 목록에 없으면 실패(짐작하지 않는다) */
  get(id: ProjectId): Promise<Result<{ project: ProjectRecord }>>;
  /** 그 부분 DB를 가리키는 프로젝트. 없으면 project 없이 */
  byHome(home: PartRef): Promise<Result<{ project?: ProjectRecord }>>;
  /** 목록의 모든 프로젝트(남의 프로젝트 규칙 읽기가 .dna 자리로 프로젝트를 찾는다). fresh면 사본 말고 원천의 지금 목록(만들기 전 판정). 원천이 주지 않으면 없다 */
  all?(opts?: { fresh?: boolean }): Promise<Result<{ projects: readonly ProjectRecord[]; bundles?: readonly Bundle[] }>>;
  /** 목록에 묶음 행(종류 묶음, .dna 없음)을 더하고 그 id를 돌려준다. add와 같은 키만 된다 */
  addBundle?(name: string): Promise<Result<{ id: ProjectId }>>;
  /** 목록에 새 프로젝트 행을 더하고 그 id(프로젝트 id)를 돌려준다. 목록에 쓸 수 있는 키(설정 키)로 연 목록에만 있다. number를 주면 칸 "번호"에 적는다(칸이 없으면 먼저 더한다) */
  add?(p: Omit<ProjectRecord, "id" | "reads" | "grants" | "grantsError" | "kindError" | "receives" | "receivesError" | "excludes" | "bundles" | "skills" | "when">): Promise<Result<{ id: ProjectId }>>;
  /** 그 행의 "읽는 프로젝트"를 통째로 바꾼다(neuron rules grant|revoke). 목록에 쓸 수 있는 키만 된다: 읽는 쪽 키는 목록을 고치지 못해 원천이 막는다 */
  setReads?(id: ProjectId, reads: readonly ProjectId[]): Promise<Result<Record<never, never>>>;
  /** 그 행의 "받는 문서"를 통째로 바꾼다(neuron project-docs). setReads와 같이 목록에 쓸 수 있는 키만 된다 */
  setGrants?(id: ProjectId, grants: readonly DocGrant[]): Promise<Result<Record<never, never>>>;
  /** 그 행의 "받는 선반"을 통째로 바꾼다(neuron receive). setReads와 같이 목록에 쓸 수 있는 키만 된다 */
  setReceives?(id: ProjectId, receives: readonly Receive[], excludes?: readonly RuleExclude[], bundles?: readonly BundleUse[]): Promise<Result<Record<never, never>>>;
  /** 그 행의 이름 목록 칸("스킬"·"적용 조건")을 통째로 바꾼다(project skills·project when). setReads와 같이 목록에 쓸 수 있는 키만 된다 */
  setNames?(id: ProjectId, field: ProjectNamesField, names: readonly string[]): Promise<Result<Record<never, never>>>;
}

/** 선언과 목록의 어긋남(순수): 선언의 project.id·name·intent.home이 목록 행과 다르면 한 줄씩. 목록이 정본이라 선언을 고치라고 말한다 */
export function projectDrift(declared: { id?: string; name: string; home?: string }, found: ProjectRecord): string[] {
  const out: string[] = [];
  if (declared.id && declared.id !== found.id) out.push(`선언의 project.id(${declared.id})와 목록에서 이 .dna를 가리키는 프로젝트(${found.id})가 달라요`);
  if (declared.home && declared.home !== found.home) out.push(`선언의 intent.home(${declared.home})과 목록의 .dna(${found.home})가 달라요`);
  if (declared.name !== found.name) out.push(`선언의 project.name(${declared.name})과 목록의 이름(${found.name})이 달라요: 목록이 정본이에요`);
  return out;
}

/**
 * `neuron project new <이름> --number <번호> --json`의 답(stdout JSON 한 줄): 세우는 쪽(자리의 새 에이전트 세우기)이 대화 없이 읽는 계약.
 * created: 이번에 만들었나(false면 그 번호의 행이 이미 있어 아무것도 만들지 않았다). key: 이번에 만든 원천 키를 받는 곳(`dna-source-<이름>`)이 받고 준 keyRef.
 * 원천 키로 권한을 나누는 원천이면 created가 true일 때 key는 늘 있다(키 파일로 돌아가지 않는다: 받는 곳이 없거나 못 받으면 실패). created가 false면 늘 null이다.
 * 원천 키가 없는 원천(정본이 번호의 확인표로 닿는 곳)이면 키를 만들지 않아 created가 true여도 key는 null이다: 세우는 쪽은 받는 곳에서 키를 찾지 않는다.
 * 실패는 `{ ok: false, error, code? }`이고 종료 코드가 0이 아니다. code는 실패 답 공통의 칸이다: 부르는 쪽이 갈라 다룰 실패에만 오고, 없거나 모르는 code면 error 글로 다룬다. 지금 있는 code:
 * - name_taken: 이름이 같은데 번호가 다르거나 없는 행이 있어 아무것도 만들지 않았다. rows는 그 프로젝트 행들. number null은 목록에 번호를 적지 않은 행이라는 뜻이다(누구 것인지 이 답으로는 모른다). 선반처럼 세션을 열지 않는 행은 싣지 않아 빌 수 있다.
 *   number가 있는 행은 다른 번호의 프로젝트라 이어 쓰지 않는다. 성공이면 stdout에는 이 JSON 한 줄만 나온다. 쓰는 법의 정본은 README "새 에이전트의 프로젝트"
 * 모양은 자리를 띄우는 쪽(자리 new_agent)과 맞췄다(전화 대화 757f6e6a0106b6258490 차례 2)
 */
export type NewProjectJson =
  | { ok: true; created: boolean; projectId: ProjectId; name: string; number: AgentNumber; space: { id: string; name: string } | null; home: PartRef; key: { keyRef: string } | null; parts: { added: readonly string[] } }
  | { ok: false; error: string; code?: undefined }
  | { ok: false; error: string; code: "name_taken"; rows: readonly NameTakenRow[] };
/** 이름이 겹친 프로젝트 행 하나(name_taken의 rows) */
export type NameTakenRow = { id: ProjectId; name: string; number: AgentNumber | null };
