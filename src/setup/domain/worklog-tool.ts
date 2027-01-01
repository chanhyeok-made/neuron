/**
 * 작업 기록 구현의 자리(계약): 작업 기록 모듈(setup/modules/worklog.ts)은 이 모양만 알고, 어느 구현인지는 원천 종류의 줄이 정한다(우리 층 조립 지점 src/our/sources.ts의 worklog 칸).
 * 훅 묶음(파일 이름·깔리는 자리·hooks.json)과 그 묶음이 읽는 이름(키 환경 변수·할 일 줄 끄는 신호), 지시 글과 알림 글이 구현 몫이다: 모듈은 다시 적지 않고 옮기기만 한다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 rule:neuron.worklog-bundle@2
 */

/** 작업 기록 구현 하나 */
export type WorklogTool = {
  /** 훅 묶음을 받는 곳(선언의 worklog.origin이 없을 때): 그 아래 agent/<파일> */
  readonly origin: string;
  /** 묶음이 깔리는 neuron 자리(저장소 안 경로) */
  readonly packDir: string;
  /** 묶음의 파일 이름(늘 받는 것)과 그중 훅 표(hooks.json 모양, Claude Code 훅) */
  readonly packFiles: readonly string[];
  readonly hooksFile: string;
  /** 세션을 열 때 글을 넣는 훅 표(세션 통로를 세는 검사가 읽는다) */
  readonly startFile: string;
  /** 할 일 줄을 쓰지 않을 때 더 받는 파일 */
  readonly docsPackFiles: readonly string[];
  /** 묶음의 파일 가운데 이 구현이 자기 글로 대신 까는 것(파일 이름 → 내용): 훅이 읽는 글 파일만. 묶음의 코드는 대신하지 않는다 */
  readonly ownFiles?: Readonly<Record<string, string>>;
  /**
   * 이 구현이 묶음 밖에 스스로 다는 훅: 스크립트(파일 이름 → 내용, packDir에 깐다)와 도구 뒤에 도는 명령(packDir의 파일 이름과 인자).
   * 작업 기록 부분이 없는 자리에도 단다(문서는 거기서도 만든다). 묶음을 못 받아도 깔린다
   */
  readonly own?: { readonly files: Readonly<Record<string, string>>; readonly afterTool: readonly { readonly run: string; readonly tools: string }[] };
  /** 묶음의 명령이 가리키는 그 구현의 설치 자리: 이 앞부분을 packDir로 바꾼다. 맞지 않는 명령은 달지 않는다 */
  readonly packHome: RegExp;
  /** 작업 문서 신호 훅의 명령(작업 기록 부분이 없어도 다는 것) */
  readonly signalRun: RegExp;
  /** 할 일 줄만 다루는 훅의 명령: 할 일 줄을 끄면 바로 끝나는 헛일이라 달지 않는다(훅 줄 하나가 도구마다 프로세스를 띄운다). 없으면 모두 단다 */
  readonly tasksRun?: RegExp;
  /** 작업 기록 키를 두는 환경 변수(묶음이 읽는 이름) */
  readonly keyEnv: string;
  /** 할 일 줄을 끄는 신호: 훅에 주는 환경 변수, 훅이 없는 자리(도구 연결)에 주는 머리글 */
  readonly tasksOffEnv: Readonly<Record<string, string>>;
  readonly tasksOffHeaders: Readonly<Record<string, string>>;
  /** 할 일 줄을 쓰지 않으면 이 도구가 세션에 없어도 작업 기록을 남길 수 있나(작업 문서를 다른 도구에 쓰는 구현). 없으면 꼭 있어야 한다 */
  readonly docsWithoutTool?: boolean;
  /** 구현이 정한 글: 묶음을 부르는 이름, 알림, 지시 절 */
  readonly say: {
    /** 알림에서 묶음을 부르는 말 */
    readonly pack: string;
    /** 사람이 작업 기록 키를 만드는 법(tasks: 할 일 줄을 쓰나) */
    readonly keyHowTo: (keyEnv: string, tasks: boolean) => string;
    readonly calendarHowTo: string;
    readonly docsHowTo: string;
    /** 할 일 줄을 쓸 때의 절 제목과 첫 줄들 */
    readonly tasksTitle: string;
    readonly tasksBody: readonly string[];
    /** 작업 문서만 쓸 때의 절 제목과 첫 줄(docs: 작업 문서 묶음을 알면 그 이름(id)) */
    readonly docsTitle: string;
    readonly docsFirst: (docs: string | null) => string;
    /** 일을 시작할 때 지난 작업 문서를 찾는 법 한 줄(두 절 모두에 실린다). 찾는 길이 없는 구현은 비운다 */
    readonly findPast?: string;
    /** 작업 문서 밖의 내 문서를 둘 곳 한 줄(space: 아는 제품 공간). 없으면 작업 기록 모듈의 기본 줄(제품 공간에 create_doc) */
    readonly ownDocs?: (space: string | null) => string | null;
  };
};
