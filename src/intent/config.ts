/** 의도 층의 설정(순수 값): 영역마다 원천 문서, 사본 폴더, 표시를 찾을 코드 */
export type IntentConfig = {
  /**
   * 영역(사본 파일 이름)마다 원천 문서 id. layer: 그 문서의 층(meta.layers, intent/layers.ts DECLARED_LAYERS).
   * 층은 여기 한 곳에 적는다: 메타·전역 원칙은 neuron이 알아 적지 않고, 나머지(규칙 rule·맥락 context·제품 원칙·스펙·안내)는 layer로.
   * why: 같은 층에 원천을 둘 이상 둘 때 나눈 까닭(사람이 읽는 메모, 검사는 보지 않는다)
   */
  docs: readonly { topic: string; doc: string; layer?: string; why?: string }[];
  /** 사본 폴더(저장소 루트 기준) */
  dir: string;
  /** 표시를 찾을 코드(저장소 루트 기준 폴더), 볼 확장자, 시험 파일을 가리는 글자 모양 */
  code: { roots: readonly string[]; exts?: readonly string[]; test: string };
  /**
   * 에이전트가 일하는 방식의 규칙 문서(topic): 이 프로젝트 층의 규칙이라 전역 원칙과 따로 둔다.
   * 지시에 전문을 싣고, 지키는 쪽이 코드가 아니라 에이전트라 구현·시험 표시를 요구하지 않는다
   * @deprecated docs의 layer: "rule"로 적어요(옛 모양이라 읽기만 하고, check가 옮기라고 알려요)
   */
  agentRules?: readonly string[];
};

/**
 * 표시를 찾을 확장자의 기본값: 의도를 구현하고 주석을 달 수 있는 글(코드·스크립트·배포 선언·마이그레이션).
 * 빠진 확장자의 표시는 조용히 안 읽혀 오류 0개로 통과한다(.mjs로 쓴 저장소의 표시가 하나도 안 읽혔다, 대화 f90a1604c631a2a9c931 차례 9)
 */
export const DEFAULT_CODE_EXTS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".swift", ".kt", ".py", ".go", ".rs", ".sh", ".yaml", ".yml", ".sql"] as const;
