/** 바깥과 잇는 포트(모양만). 쓰임새는 이것만 알고, 구현(adapters/)은 조립 지점(app.ts)이 붙인다 */
import type { DocSourceConfig } from "./domain/config";
import type { SourceRow } from "./domain/facts";
import type { ProjectStore, Result, Source, SourceAccess } from "./domain/source-schema";
import type { SeenDoc } from "./domain/shared-rules";
import type { ItemOut } from "./domain/neuron-rows";
import type { MemoryImport } from "./domain/neuron-sync";
import type { RoutineMessage, RoutineWake, WakeNow } from "./domain/routine";
export type { ReadFailure, Source, SourceStore } from "./domain/source-schema";

/** 저장소 파일(경로는 저장소 루트 기준) */
export interface Files {
  read(path: string): string | null;
  write(path: string, text: string, opts?: { executable?: boolean }): void;
  /** 파일을 지운다(없으면 아무것도 하지 않는다) */
  remove(path: string): void;
  /** 폴더 아래 파일(재귀, 빌드·의존성 폴더는 빼고). 경로는 루트 기준 */
  list(dir: string): string[];
}

/** 폴더 포트(init을 되돌릴 때만, use-cases/init-undo): 있나, 비었으면 지우기(안에 무엇이 있으면 그대로), 통째로 지우기. 경로는 루트 기준 */
export interface Dirs {
  has(dir: string): boolean;
  dropEmpty(dir: string): void;
  drop(dir: string): void;
}

/**
 * 원천 키 정보: 원천이 알려 주지 않으면 undefined. 지금은 원천 어댑터가 읽기와 함께 준다.
 * 키 자신의 모습(whoami)은 원천 계약의 SourceAccess 포트다: 저장소 키 모양과 견주고, 제품 공간을 선언하지 않았을 때 키가 가리키는 공간을 쓴다(원천이 주지 않으면 없다)
 */
export interface SourceKeyInfo extends Partial<SourceAccess> {
  /** 이 키가 끝나기까지 남은 날(끝나지 않으면 null). 원천이 알려 주지 않으면 undefined */
  daysLeft?(): Promise<number | null | undefined>;
  /** 이 키의 이름(막혔을 때 어느 키가 붙었는지 알리려고). 원천이 알려 주지 않으면 undefined */
  keyName?(): Promise<string | undefined>;
  /** 이 키로 그 문서를 고칠 수 있나(문서와 위 문서가 붙은 캘린더 모두가 허락해야 한다). 원천이 알려 주지 않으면 undefined */
  writable?(id: string): Promise<boolean | undefined>;
  /** 그 문서가 있는 공간 id(제품 공간 검사). 원천이 알려 주지 않으면 undefined */
  space?(id: string): Promise<string | undefined>;
}

/** 원천 문서(원칙·의도) 읽기: 원천 포트(Source)의 읽기(바뀌었나 묻기 stamps 포함)와 키 정보. 데이터베이스 문서면 칸과 행까지 */
export type DocSource = Pick<Source, "read" | "stamps"> & SourceKeyInfo;

/** neuron에 들이는 포트(걸음 2 자리마다, 어댑터: adapters/neuron-source neuronStore) */
export type NeuronStore = {
  /** 그 종류의 항목만(조직 항목 모두는 10MB까지 커서 묻는 쪽이 드는 종류를 준다) */
  items(kinds: readonly string[]): Promise<ItemOut[]>;
  /** 이 조직의 모든 관계 줄(들이기가 바뀐 줄만 보내려고 한 번 읽는다) */
  links(): Promise<{ from: string; name: string; to: string; rev: number | null }[]>;
  putItem(it: ItemOut, why: string): Promise<void>;
  putLinks(id: string, links: readonly { name: string; to: string; rev: null }[], why: string): Promise<{ added: number; removed: number }>;
  putMemory(m: MemoryImport, why: string): Promise<{ added: number; changed: number; same: number }>;
};

/** 제안: 이식한 저장소가 전역 문서(메타 규칙·전역 원칙)를 바꾸자고 dna 제안함에 낸다(고치지 않는다) */
/** repo(출처 저장소 owner/name)는 원격이 없는 저장소엔 없다: 그 사실을 지어내지 않고 비운다. 꼭 받아야 하는 제안함(서버가 owner/name을 본다)은 repoRequired로 밝힌다 */
export type Proposal = { title: string; notes?: string; repo?: string; link: string };
/** 끝내지 않은 제안 하나(끝냈나는 원천이 가려 열린 것만 준다: 원천의 상태 낱말은 넘기지 않는다) */
export type OpenProposal = { id: string; title: string };
export interface Proposals {
  /** 출처 저장소(owner/name)가 없으면 받지 않는 제안함(서버 제안함). 원천 안의 제안함(행 하나)은 비운 칸으로 받는다 */
  readonly repoRequired?: boolean;
  send(inbox: string, p: Proposal): Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  /** 제안함 아래 끝내지 않은 제안(dna 주인 저장소가 제보와 함께 본다: 2026-11-06 제안 다섯이 제보 확인에서 빠졌다) */
  open?(inbox: string): Promise<{ ok: true; items: OpenProposal[] } | { ok: false; error: string }>;
  /** 제안 하나의 본문(메모)과 붙은 링크: 열린 목록은 제목만 줘서 본문을 따로 읽는다 */
  read?(id: string): Promise<{ ok: true; notes: string; links: { url: string; title: string }[] } | { ok: false; error: string }>;
  /** 제안 하나를 끝낸다(결과 한 줄을 메모 끝에) */
  close?(id: string, note: string): Promise<{ ok: true } | { ok: false; error: string }>;
}

/** 바깥에서 받는 파일(원천의 훅 묶음) */
export interface Remote {
  get(url: string): Promise<string | null>;
}

/** docs: 원천마다 읽는 곳. 비밀이 없으면 조립 지점이 null을 준다 */
export type Ports = { files: Files; /** dna 꾸러미 자신의 파일(읽기만) */ bundled?: Pick<Files, "read"> & Partial<Pick<Files, "list">>; docs: (source: DocSourceConfig) => DocSource | null; remote: Remote; secrets: (name: string) => boolean; /** 이 CI 일이 넘겨받았다고 밝힌 저장소 비밀 이름(dna가 만든 워크플로가 DNA_SECRETS로 적는다). 없으면(세션·로컬·직접 만든 CI) CI 비밀은 여기서 볼 수 없어 판단하지 않는다: 정말 없으면 그 비밀을 넘겨받는 dna 워크플로가 띄운다 */ passed?: readonly string[] };

/** dna의 판을 읽는 곳(레지스트리의 판 목록, vX.Y.Z 모양으로). 못 읽으면 까닭 */
export interface Releases {
  tags(): Promise<{ ok: true; tags: string[] } | { ok: false; error: string }>;
  /** 그 판이 나온 때(ms). 모르면 null(유예를 셀 수 없어 막지 않는다) */
  taggedAt?(tag: string): Promise<number | null>;
}

/** 저장소 루트에서 명령 하나를 돌린다(npm install, 새로 깐 dna). 출력은 stdout·stderr를 합친 글 */
export interface Shell {
  /** input: 표준 입력으로 넘길 글(비밀처럼 명령 줄에 두면 안 되는 값). code: 끝남 코드(모르면 없음). 출력이 없이 실패하면 out은 실패 글이라, 끝남 코드에 뜻이 있는 명령(git grep의 1 = 찾은 것 없음)은 code로 가른다 */
  run(cmd: string, args: readonly string[], input?: string): Promise<{ ok: boolean; out: string; code?: number }>;
}

/** 자리 밖 절대 경로의 글(git의 info/exclude는 작업 트리에선 일터 밖이다). 링크는 따라가지 않고 실패한다 */
export interface OutsideText {
  read(path: string): string | null;
  write(path: string, text: string): void;
}

/**
 * 다른 저장소의 기본 가지 파일 읽기(dna repos, 읽기만): 저장소를 볼 수 있나와 파일 글. 파일이 없으면 null, 저장소를 못 보면(권한·없는 저장소) 실패.
 * 둘을 가르는 것은 어댑터 몫이다: GitHub은 못 보는 비공개 저장소도 없는 파일과 같은 404로 답해서, 저장소를 먼저 본다
 */
export interface RepoFiles {
  read(repo: string, path: string): Promise<{ ok: true; text: string | null } | { ok: false; error: string }>;
}

/** dna update가 쓰는 포트 */
export type UpdatePorts = { files: Files; releases: Releases; shell: Shell };

/** init이 원천에 만든 것(이 기기, 프로젝트 이름마다): 공간, 프로젝트 키를 둔 곳, 공간 맨 위 문서, .dna, 프로젝트 목록 행 */
export type InitTrail = { space?: { id: string; name: string }; key?: { file: string } | { keyRef: string }; root?: string; home?: string; row?: string };

/** 자취를 두는 곳(포트): 저장소 밖(기기 홈)이라 init-undo가 걷지 않는다. where는 사람에게 보일 자리 */
export interface InitTrails {
  read(name: string): InitTrail | null;
  write(name: string, t: InitTrail): void;
  clear(name: string): void;
  where(name: string): string;
}

/** 키 받는 곳(domain/key-sink 계약): 값을 표준 입력으로 넘기고 받은 쪽의 keyRef만 돌려받는다. 값은 화면·파일에 남지 않는다 */
export interface KeySink {
  put(name: string, secret: string): { ok: true; keyRef: string } | { ok: false; error: string };
}
type BootRun = { status: number | null; error?: { message: string } };
/** dna boot(use-cases/cloud-boot)가 쓰는 바깥(파일·프로세스): 어댑터(adapters/boot-io)가 이 기기의 것으로 준다 */
export type BootIo = {
  env: Readonly<Record<string, string | undefined>>;
  /** 기기 홈(DNA_HOME, 기기 디스패처 자리) */
  home: string;
  /** 이 프로세스가 도는 폴더(훅 입력에 cwd가 없을 때) */
  cwd: string;
  /** 훅 입력(하네스가 준 JSON 글) */
  input: string;
  exists(p: string): boolean;
  read(p: string): string | null;
  write(p: string, text: string): void;
  /** 폴더 바로 아래 것들(정렬, 못 읽으면 빈 목록) */
  children(d: string): string[];
  /** 잠금 폴더를 만든다(이미 있으면 false): 같은 때 여러 훅 가운데 하나만 세운다 */
  lock(p: string): boolean;
  unlock(p: string): void;
  /** 자리에서 node 명령 하나(prepare·hoist): 말은 훅 출력에 섞이지 않게 stderr로. more는 이 명령에만 더하는 환경 변수 */
  node(args: readonly string[], cwd: string, more?: Readonly<Record<string, string>>): BootRun;
  /** 실행기 없는 자리를 이 dna로 세운다(prepare) */
  prepareBare(cwd: string): BootRun;
  /** 진짜 디스패처에 훅을 넘긴다 */
  handOff(dispatcher: string, args: readonly string[], input: string): { status: number | null; stdout: string; stderr: string };
  out(s: string): void;
  err(s: string): void;
  sleep(ms: number): void;
};

/** 남의 프로젝트 규칙 읽기의 포트(use-cases/rules, dna rules·check): 목록, 이 키가 받은 문서마다 위 문서와 부분 종류(seenDocs), 부분 하나의 행(읽기만) */
export type RulesPorts = {
  projects: ProjectStore;
  /** homes: 볼 프로젝트의 위 문서(.dna). 키마다 받은 문서를 아는 원천은 무시하고 키가 받은 문서를 다 준다. byKey false: 키마다 받은 문서가 없는 원천(권한은 조직 판정)이라 넘치는 것을 가르지 않는다 */
  seen: (homes: readonly string[]) => Promise<Result<{ docs: SeenDoc[]; byKey?: false }>>;
  /** pages: 행이 아니라 뺀 하위 페이지 수(없으면 0), text: 데이터베이스가 아닌 글 문서라 행이 없음. 행 0개가 "비었다"인지 가른다 */
  rows: (ref: string) => Promise<Result<{ rows: readonly SourceRow[]; pages?: number; text?: true }>>;
};

/**
 * 원천 행 쓰기(의도 바꾸기·바뀐 기록): 원천 포트(Source)의 쓰기 보기. 데이터베이스에 행·칸·문서 더하기, 행의 칸 값 바꾸기, 행의 제목·글 바꾸기(글 판을 맞춰).
 * 쓰기는 다시 보내지 않는다(두 번 쓰일 수 있다): 실패하면 부른 쪽이 쓰려던 것을 그대로 보여 준다
 */
export type SourceWrites = Pick<Source, "add" | "set" | "setText" | "addFields" | "addDoc">;

/** 이 실행에 전화기가 없을 때: 빠진 것(사람이 읽을 글, 어느 환경 변수인지는 조립의 전화 구현이 안다). 부르는 쪽이 이 글로 분명히 실패한다 */
export type NoPhone = { readonly missing: string };

/** 대화의 글 하나(허락 확인에 쓰는 칸) */
export type ConvMessage = { seq: number; from: string; kind: string; body: string; at: string; refs?: string[]; cites?: ConvCitation[]; citesError?: string };
/** 서버가 전달 글에 붙인 원문. 전달자의 본문·refs와 구분한다. 인용 모양이 틀린 글은 cites 없이 citesError(그 글에 갇힌 실패)만 온다. @intent principle:code.ports-adapters@1 principle:code.contain-failure@1 */
export type ConvCitation = Pick<ConvMessage, "seq" | "from" | "kind" | "body" | "at"> & { conv: string; fromLabel?: string };
/**
 * 사람의 허락을 읽는 곳(전화망): 대화의 글과 번호마다 이름.
 * gone은 전화망이 지운 앞 차례의 끝(1..gone이 지워짐, 망 주인이 글을 며칠만 쥘 때): 목록에 없는 차례가 지워졌는지 없는 것인지 가른다
 */
export interface Approvals {
  read(conv: string): Promise<{ ok: true; messages: ConvMessage[]; labels: Record<string, string>; gone?: number } | { ok: false; error: string }>;
}
/**
 * 사람 말 판정의 전화(contracts/said): 대화 읽기, 이 번호의 주인(사람) 번호, 그 대화에 판정 글 쓰기(refs `said:<대화>#<차례>`, 같은 id면 한 번만)
 */
/** 이 기기의 사람 말 판정 파일(대화마다 하나, contracts/said SaidLocal의 글): 알림을 줄이는 곳이고 정본이 아니다 */
export interface SaidStore {
  read(conv: string): string | null;
  write(conv: string, text: string): void;
  /** 이 기기가 끝 훅으로 사람 말을 보기 시작한 때(ISO, 끝 훅이 둔다). 없으면 null */
  since(): string | null;
}
/**
 * 루틴의 전화(domain/routine): 이 번호(self), 걸린 깨움 목록, 깨움 걸기(같은 id면 하나로), 대화 글(깨움 id·끝남 칸까지) 읽기
 */
export interface RoutinePhone {
  self: string;
  wakes(): Promise<{ ok: true; wakes: WakeNow[] } | { ok: false; error: string }>;
  wake(w: RoutineWake): Promise<{ ok: true } | { ok: false; error: string }>;
  messages(conv: string): Promise<{ ok: true; messages: RoutineMessage[] } | { ok: false; error: string }>;
}
/**
 * 사람에게 허락을 부탁하는 곳(걸음 6d): 무엇·왜·바뀌는 것을 이 번호의 주인(사람)에게 보낸다. 받는 사람은 구현(전화망 서버)이 정하고, 허락 글은 돌려준 대화에 온다
 */
export interface ApprovalAsk {
  ask(a: { what: string; why: string; change: string }): Promise<{ ok: true; conv: string } | { ok: false; error: string }>;
}
export interface SaidPhone extends Approvals {
  owner(): Promise<{ ok: true; number: string } | { ok: false; error: string }>;
  /** 판정 글을 남긴다. toHuman이면 사람이 든 대화라 알리기만 하는 글(need=none)로 보낸다(전화망은 사람에게 가는 글에 need를 바란다) */
  mark(conv: string, body: string, refs: readonly string[], id: string, toHuman: boolean): Promise<{ ok: true; seq?: number } | { ok: false; error: string }>;
}
/**
 * 스킬 선반의 원본 견주기(contracts/skills): 바깥 저장소의 기본 가지 머리와, 고정 커밋에서 그 머리까지 바뀐 파일.
 * 구현은 어댑터(지금은 GitHub)이고, 선반·루틴은 어느 호스트인지 모른다
 */
export interface ShelfUpstream {
  changes(repo: string, commit: string): Promise<{ ok: true; head: string; files: string[]; truncated: boolean } | { ok: false; error: string }>;
}
