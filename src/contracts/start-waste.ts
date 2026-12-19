/**
 * 세션 시작 글의 낭비 재기 계약(순수, 읽는 쪽·보내는 쪽의 이름을 모른다): 시작마다 시작 글이 얼마나 컸고, 원천을 몇 번 받았고, 버릴 것을 얼마나 받았나를 숫자로만 남긴다.
 * 자리 입구가 그 하네스의 세션 시작 훅을 모두 돌리기 전에 기록 파일 하나를 열어 환경 변수 START_LEDGER_ENV로 아래 훅에 넘긴다.
 * 원천을 읽는 쪽(세션 잇기 스크립트, dna 명령의 원천 어댑터)은 그 변수가 있으면 읽을 때마다 한 줄(StartLedgerLine)을 덧붙이고, 없으면 아무것도 하지 않는다.
 * 자리 입구는 훅을 다 돌린 뒤 합친 시작 글과 그 기록으로 startWasteOf를 계산해 session.start_waste 하나를 낸다. 본문·열쇠는 싣지 않는다(재기에 본문을 싣지 않는 규칙).
 * 알림(duplicate_lines>0 · superseded_rows>0 · memory_reads>1)은 공용 monitor(인프라 주인)가 재기 싱크를 읽어 한다: 여기는 재기만 한다.
 * 사람이 먼저 봤다: 메모리를 시작마다 두 번 받고 대체된 행 53개까지 받았다(2026-11-15, 전화 대화 c6dcf89b4f9210df1c0c). 재는 장치가 없었다.
 * 부탁: 2026-11-15 전화 대화 d41e845b32c01190b7c0 차례 1(시작 글 낭비를 재는 규칙, 조정 대화 f38820edb907153f7b58 차례 1)
 * @intent principle:meta.measure@3 principle:meta.check-over-memory@2 principle:code.decisive-checks@1 principle:code.one-implementation@1
 */

/** 자리 입구가 기록 파일 자리(절대 경로 하나)를 아래 훅에 주는 환경 변수 */
export const START_LEDGER_ENV = "DNA_START_LEDGER";

/**
 * 시작 훅이 떼어 띄우는 뒤 일(기다리지 않는 자식)에 넘길 환경: 기록 파일 자리를 뺀다. 뒤 일은 시작 글을 만들지 않으니 그 읽기는 시작의 낭비가 아니다.
 * 넘기면 시작이 느린 날에만 뒤 일의 읽기가 시작에 섞여 세지고(2026-12-19 09:30Z review 시작 둘이 render compare --hook의 메모리 읽기로 memory_reads 2, 전화 대화 43a5946e66d2947a1598 차례 7),
 * 자리 입구가 파일을 지운 뒤엔 덧붙이기가 빈 파일을 다시 만든다
 */
export function afterStartEnv<E extends Record<string, string | undefined>>(env: E): E {
  const { [START_LEDGER_ENV]: _, ...rest } = env;
  return rest as E;
}

/**
 * 기록 한 줄(JSON 한 줄). 원천 문서 하나를 받은 때마다: doc(받은 문서 id) · superseded(받은 행 가운데 쓰는 중이 아닌 행 수, 아는 쪽만).
 * by: dna 명령의 문서 포트가 받은 줄이면 "command"(세션 잇기가 받은 줄엔 없다).
 * 메모리를 시작 글에 실은 때(세션 잇기): memory(실은 몫의 바이트) · index(자르기 전 색인 글자 수)
 * 메모리를 읽은 길(세션 잇기, 걸음 8의 2): via(neuron 먼저 읽기를 골랐나, 아니면 now) · fallback(neuron에서 못 읽어 지금 원천으로 돌아간 까닭, 재기 칸 DRAW_FALLBACKS의 말)
 */
export type StartLedgerLine = { doc?: string; by?: "command"; superseded?: number; memory?: number; index?: number; via?: "now" | "neuron"; fallback?: string };

/** 시작 글의 낭비(숫자만). 이름은 부탁한 쪽이 정한 속성 이름 그대로다(바꾸면 부탁한 쪽에 알린다) */
export type StartWaste = {
  /** 시작 글 전체 바이트(UTF-8) */
  bytes_total: number;
  /** 그중 프로젝트 메모리 몫 */
  bytes_memory: number;
  /** 이 시작에서 메모리 원천을 받은 횟수 */
  memory_reads: number;
  /** 그중 dna 명령(문서 포트, 기록 줄의 by: "command")이 받은 수: 있을 때만(두 번 받은 시작에서 누가 더 받았나를 가른다, 2026-12-19) */
  memory_reads_cmd?: number;
  /** 받은 행 가운데 이미 대체된(쓰는 중이 아닌) 행 수 */
  superseded_rows: number;
  /** 시작 글에 겹쳐 실린 줄 수(빈 줄을 뺀 줄을 앞뒤 빈칸 없이 견줘 처음 것 말고 다시 나온 수) */
  duplicate_lines: number;
  /** 메모리 색인 글자 수(상한으로 자르기 전) */
  index_chars: number;
  /**
   * 메모리를 읽은 길(읽은 길을 적은 메모리 줄이 있을 때만, setup.prepared의 같은 이름 칸과 같은 뜻): via는 neuron 먼저를 고른 읽기가 있었으면 neuron,
   * fallback은 처음 못 읽은 까닭, fellBack은 neuron을 골랐다가 못 읽은 수(2026-12-19부터 지금 원천으로 돌아가 읽지 않고 사본으로 열거나 실패한다)
   */
  via?: "now" | "neuron";
  fallback?: string;
  fellBack?: number;
};

/**
 * 시작 글과 기록에서 낭비를 센다(순수, 스스로 완결: 자리 입구에 글로 옮겨 싣는다). 기록에서 읽지 못한 줄은 버린다(숫자 칸만 센다).
 * memoryDoc이 없으면(메모리를 켜지 않은 자리) memory_reads는 0이다
 */
export function startWasteOf(text: string, ledger: string, memoryDoc: string | null): StartWaste {
  const lines: Record<string, unknown>[] = [];
  for (const l of ledger.split("\n")) {
    try { const j = l.trim() ? JSON.parse(l) : null; if (j && typeof j === "object" && !Array.isArray(j)) lines.push(j); } catch {}
  }
  const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0);
  const sum = (k: string) => lines.reduce((n, l) => n + num(l[k]), 0);
  const seen = new Set<string>();
  let duplicate = 0;
  for (const l of text.split("\n")) {
    const t = l.trim();
    if (!t) continue;
    if (seen.has(t)) duplicate++;
    else seen.add(t);
  }
  const drawn = memoryDoc ? lines.filter((l) => l.doc === memoryDoc && (l.via === "now" || l.via === "neuron")) : [];
  const fellBack = drawn.filter((l) => l.via === "neuron" && typeof l.fallback === "string" && l.fallback).length;
  const fallback = drawn.map((l) => l.fallback).find((f): f is string => typeof f === "string" && f.length > 0);
  const memLines = memoryDoc ? lines.filter((l) => l.doc === memoryDoc) : [];
  const byCommand = memLines.filter((l) => l.by === "command").length;
  return {
    ...(drawn.length ? { via: drawn.some((l) => l.via === "neuron") ? ("neuron" as const) : ("now" as const), ...(fallback ? { fallback } : {}), fellBack } : {}),
    bytes_total: new TextEncoder().encode(text).length,
    bytes_memory: sum("memory"),
    memory_reads: memLines.length,
    ...(byCommand ? { memory_reads_cmd: byCommand } : {}),
    superseded_rows: sum("superseded"),
    duplicate_lines: duplicate,
    index_chars: sum("index"),
  };
}

export const START_WASTE_FUNCTIONS = [startWasteOf] as const;
