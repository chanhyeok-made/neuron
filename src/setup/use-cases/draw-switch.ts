/**
 * 걸음 4 자리 넘기기의 끝(설계 문서 95cb1896, 걷기 셋째): 모든 자리의 prepare가 문서를 neuron에서만 읽는다. 프로젝트 목록 칸 "그리기"와 지금 원천으로 돌아가 읽기는 걷었다.
 * neuron 읽기도 지금 원천 읽기와 같은 기기 사본 층(app.neuronSeatDocsFor)을 지나, neuron이 잠깐 막히면 지난 사본으로 열고 사본이 없으면 분명히 실패한다.
 * 이 층은 사본 층 안쪽에서 읽기마다 상한을 두고(늦으면 network 실패로 바꿔 사본 층이 사본으로 답하게 한다) 처음 못 읽은 까닭을 재기(setup.prepared via·fallback·fellBack)와 시작 글 한 줄로 남긴다
 * @intent principle:data.fail-loudly@1 principle:code.contain-failure@1 principle:code.ports-adapters@1
 */
import type { DocSource } from "../ports";
import { NEURON_READ_MS } from "../domain/session-start";

/**
 * neuron에서 못 읽은 까닭: 못 닿음 · 상한 넘김 · neuron에 없는 문서 · neuron 길(확인표)이 없음(그때만 지금 원천으로 그린다).
 * 재기 칸(metrics/domain/event DRAW_FALLBACKS·DRAW_VIAS)이 같은 말을 받는다(재기 칸은 지난 기록의 bad-switch·no-switch도 읽는다)
 */
export type DrawFallback = "unreachable" | "timeout" | "unread" | "no-access";
export type DrawVia = "now" | "neuron";
/** neuron 읽기 상한(ms)의 정본은 setup/domain/session-start(세션 잇기의 메모리 읽기와 같이 쓴다) */
export { NEURON_READ_MS };

/**
 * 이 prepare가 문서를 어디서 읽었나(재기와 시작 글로 낸다): via는 길, fallback은 처음 못 읽은 까닭(detail은 사람이 읽는 말), fellBack은 neuron에서 못 읽은 수(사본으로 답했거나 실패).
 * status는 unreachable·unread일 때 neuron이 준 HTTP 상태(0은 답이 없음: 연결 실패). 배포 중 끊김(문이 낸 5xx)과 연결 실패·한도(429)를 재기로 가른다
 */
export type DrawTrace = { via: DrawVia; fallback?: DrawFallback; detail?: string; status?: number; fellBack: number };

/** 오류 글의 HTTP 상태(neuron 어댑터가 "neuron GET <경로> <상태>: …"로 던진다). 없으면 0(답이 없음) */
export const statusOf = (error: string): number => Number(/ (\d{3}): /.exec(error)?.[1] ?? 0);

const TIMEOUT = Symbol("timeout");
/** 상한 안의 답이나 TIMEOUT(늦은 답은 버린다) */
function within<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<typeof TIMEOUT>((res) => { timer = setTimeout(() => res(TIMEOUT), ms); })]).finally(() => clearTimeout(timer));
}

/**
 * neuron 문서 포트에 읽기 상한과 재기를 씌운다(돌아갈 다른 원천은 없다): 늦거나 예외면 network 실패로 바꿔(바깥 사본 층이 지난 사본으로 답한다),
 * 못 읽을 때마다 fellBack을 세고 처음 까닭만 t에 남긴다. 다른 칸(stamps 등)은 그대로
 */
export function neuronTraced(neuron: DocSource, t: DrawTrace, ms: number = NEURON_READ_MS): DocSource {
  const trip = (why: DrawFallback, detail: string, status?: number) => { if (!t.fallback) { t.fallback = why; t.detail = detail; if (status !== undefined) t.status = status; } };
  return {
    ...neuron,
    read: async (id, opts) => {
      const r = await within(neuron.read(id, opts), ms).catch((e: Error) => ({ ok: false as const, error: e.message, cause: "network" as const }));
      if (r !== TIMEOUT && r.ok) return r;
      t.fellBack++;
      if (r === TIMEOUT) {
        const error = `neuron이 ${ms}ms 안에 답하지 않았어요`;
        trip("timeout", error);
        return { ok: false, error, cause: "network" };
      }
      trip(r.cause === "network" ? "unreachable" : "unread", `${id}: ${r.error}`, statusOf(r.error));
      return r;
    },
  };
}

/** 시작 글 한 줄(못 읽었을 때만): neuron에서 못 읽은 것과 지금 원천으로 그린 것(no-access)을 조용히 넘기지 않게 */
export const drawSay = (t: DrawTrace): string =>
  t.fallback ? `그리기: ${t.via === "neuron" ? "neuron에서 못 읽은 문서가 있어요(지난 사본으로 열었거나 못 세웠어요)" : "neuron 길이 없어 지금 원천으로 그렸어요"}(${t.fallback}: ${t.detail ?? ""}${t.fellBack ? `, 문서 ${t.fellBack}개` : ""})` : "";

/**
 * 넘긴 자리가 시작 때 neuron과 한 번 주고받는다(걸음 6c 그림자 표의 도구 훅 항목 받기, 6d 승인 바람 알리기): 상한 안에 끝나면 그 값, 길이 없거나 늦거나 실패하면 까닭(detail).
 * 막지 않는 재기라 못 받아도 세션을 멈추지 않고, 까닭은 detail로 돌려 시작 재기(setup.prepared)에 남긴다
 */
export async function neuronWithin<T>(get: (() => Promise<T>) | undefined, ms: number = NEURON_READ_MS): Promise<{ items?: T; detail?: string }> {
  if (!get) return { detail: "neuron 항목 길이 없어요" };
  const r = await within(get(), ms).catch((e: Error) => new Error(e.message));
  if (r === TIMEOUT) return { detail: `neuron 항목이 ${ms}ms 안에 오지 않았어요` };
  if (r instanceof Error) return { detail: `neuron 항목을 못 읽었어요: ${r.message}` };
  return { items: r };
}
