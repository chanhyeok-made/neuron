/** 재기의 포트(모양만). 쓰임새는 이것만 알고, 어댑터(adapters/)는 조립 지점(app.ts)이 붙인다. 어느 재기 싱크를 까는지는 우리 층의 조립 지점(src/our/metrics.ts)이 고른다 */
import type { EventDraft, RuleEvent } from "./domain/event";
import type { Answer, QuestionArgs, QuestionId } from "./domain/questions";

/** 이벤트를 보내는 곳(재기 싱크, 시험용 메모리) */
export interface MetricSink {
  send(events: readonly RuleEvent[]): Promise<{ ok: true } | { ok: false; error: string }>;
}

/** 보내지 않고 쌓기만 하는 곳(동기): 끝나는 프로세스가 네트워크를 기다리지 않게. 다음 보내기(훅의 세션 시작·턴 끝, check)가 함께 보낸다. 쌓은 수 */
export interface MetricQueue {
  queue(events: readonly RuleEvent[]): number;
}

/**
 * 재기 싱크에 보내는 길(순수): 이벤트를 한 번에 받는 수씩 나눈 요청 몸과, 몸 하나를 보낼 요청. 틀은 싱크의 길·몸 모양을 모르고 이것만 부른다.
 * neuron 명령(adapters/wire-sink)과 의존성 없이 도는 훅 스크립트(setup/modules/agent)가 같은 함수를 쓴다: 함수는 스스로 완결되고, 다른 함수를 부르면 uses에 적어 함께 글로 옮겨 싣는다
 */
export type MetricWire = {
  /** 이벤트들 → 요청 몸들(max씩). flat에 든 칸(정해진 키의 수 묶음)은 싱크가 필요하면 편다. 빈 목록이면 보낼 것이 없다 */
  readonly bodiesOf: (events: readonly RuleEvent[], max: number, flat: readonly string[]) => unknown[];
  /** 몸 하나를 보낼 주소와 요청(키는 머리에) */
  readonly requestOf: (host: string, key: string, body: unknown) => { url: string; init: { method: string; headers: Record<string, string>; body: string } };
  /** 싱크가 한 번에 받는 수 */
  readonly batchMax: number;
  /** 이 싱크의 넣기 키·주소·읽기 키를 두는 환경 변수 이름(있으면 조직 값보다 먼저다). 깔린 곳·금고 사본이 이 이름으로 읽어서 구현마다 그대로 둔다 */
  readonly env: { readonly key: string; readonly host: string; readonly queryKey: string };
  readonly uses: readonly ((...args: never[]) => unknown)[];
};

/** 깐 재기 싱크(조립 지점이 하나를 만든다): 보내는 길, 읽는 어댑터(주소·읽기 키로), 읽기 키가 없을 때 알리는 그 키의 설명(무슨 키·금고 항목) */
export type InstalledMetrics = {
  readonly wire: MetricWire;
  readonly query: (host: string, key: string) => MetricQuery;
  readonly queryKeySay: string;
};

/** 이벤트마다 찍는 도장(모양은 domain/stamp에 있다: 쌓는 곳 어댑터도 같은 찍기를 쓴다) */
export type { Stamp } from "./domain/stamp";

/** 질문에 답하는 곳(재기 싱크). 질문 id와 검사를 지난 인자만 받는다 */
export interface MetricQuery {
  ask(id: QuestionId, args: QuestionArgs): Promise<{ ok: true; answer: Answer } | { ok: false; error: string }>;
}

/** 한 번 보낸 결과: 보낸 수 · 계약에 어긋난 곳 · 보내지 못한 까닭 */
export type RecordResult = { sent: number; problems: string[]; error?: string };

/**
 * 추적 포트: 한 번의 실행(neuron 명령 하나)이 뿌리 span 하나이고, 그 안의 일(세우기·원천 읽기·맥락 조립)은 그 아래 event·span이다. 재기가 꺼져 있으면 아무것도 하지 않는 구현이 들어온다.
 * trace는 넘겨받은 것(relay)을 잇거나 새로 연다. link는 아래 일(하위 프로세스)에 넘길 `trace:span`(TRACE_ENV). 모으기만 하고 close 한 번에 쌓는다(동기: 프로세스가 끝날 때)
 */
export interface RunTrace {
  readonly trace: string;
  readonly link: string;
  event(d: EventDraft): void;
  span<T>(d: EventDraft, run: () => Promise<T>): Promise<T>;
  /** 뿌리 일(명령)을 적고 모은 것을 쌓는다. 계약에 어긋난 것은 쌓지 않고 problems로 */
  close(root: EventDraft): RecordResult;
}
