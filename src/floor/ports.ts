/** 검사 바닥의 포트: 저장소(지금 일터·기준 판·바뀐 경로), 명령 돌리기, 통과 기록. git인지·셸인지·어디에 적는지는 어댑터만 안다 */

/** 저장소 한 판의 파일들 */
export interface FloorTree {
  /** 이 판에 있는 파일(저장소 뿌리에서 본 경로) */
  files(): readonly string[];
  /** 파일 글(없으면 null). paths를 한 번에 주면 어댑터가 묶어 읽는다 */
  read(paths: readonly string[]): ReadonlyMap<string, string>;
}

export interface FloorRepo {
  /** 지금 일터(커밋하지 않은 것·새 파일까지, 무시하는 파일은 빼고) */
  readonly work: FloorTree & {
    digest(paths: readonly string[]): ReadonlyMap<string, string>;
    /** 일터에 그 경로(파일·폴더)가 있나. 무시하는 파일(node_modules 등)도 본다: 돌리는 검사의 준비(needs)를 돌기 전에 본다 */
    present(path: string): boolean;
  };
  /** 지금 커밋(HEAD). 커밋이 없으면 null */
  head(): string | null;
  /** 기준 판: 견줄 커밋(id·어떻게 골랐나)과 그 판의 파일. 커밋이 없으면 none에 까닭 */
  base(): { sha: string; how: string; tree: FloorTree } | { none: string };
  /** 기준 판에서 바뀐 경로(지운 것·새 파일 포함). 기준 판이 없으면 일터의 모든 파일 */
  changed(base: string | null): readonly string[];
}

export interface FloorRunner {
  /** 저장소 뿌리에서 명령 한 줄을 돌린다 */
  run(command: string): Promise<{ code: number; tail: string; ms: number }>;
  /** 그 명령이 받을 환경값(없으면 null) */
  env(name: string): string | null;
}

/**
 * 검사 하나의 기억: 지난번에 돈 입력의 지문(key)과, 그 입력에서 명령이 막혔으면 그 결과(fail). fail이 없으면 통과다.
 * 막힌 결과도 남겨, 고침 없이 다시 부르면 다시 돌지 않고 지난 실패를 보인다(대화 7f19288439d52b76b4f6 차례 1)
 */
export type FloorMemo = { key: string; fail?: { code: number; tail: string; ms: number } };

/** 통과 기록(버려도 되는 캐시): 검사 id → 기억 */
export interface FloorPasses {
  read(): Readonly<Record<string, FloorMemo>>;
  /**
   * 검사 하나의 기억을 그 검사가 끝나는 대로 적는다(null이면 지운다). 판이 끊겨도(시간 초과) 끝난 검사는 남고,
   * 적을 때 지금 기록을 다시 읽어 다른 검사의 기억은 그대로 둔다(같은 일터에서 같이 도는 판끼리 덮지 않게)
   */
  put(id: string, memo: FloorMemo | null): void;
  /**
   * 같은 저장소의 다른 일터가 이 입력으로 통과했나(지문으로 찾는다). 통과만 나눈다: 실패는 그 일터의 준비 탓일 수 있다.
   * share는 통과한 지문을 나눠 적는다
   */
  shared(key: string): boolean;
  share(key: string): void;
  /** 입력 글의 지문 */
  hash(input: string): string;
}
