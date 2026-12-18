/**
 * 걸음 4 자리 넘기기(설계 문서 72592015 판 5): 넘긴 자리(프로젝트 목록 칸 "그리기" = neuron)의 prepare는 그리기·쓰기를 그대로 두고 문서 읽기 포트만 neuron 먼저로 바꾼다.
 * render diff가 22자리에서 다름 0으로 보인 길(neuronPath)과 같은 꼴이다. neuron에서 못 읽거나 상한을 넘기면 그 뒤 읽기는 모두 지금 원천으로 하고(끊개),
 * 까닭을 재기(setup.prepared via·fallback·fellBack)와 시작 글 한 줄로 남긴다: 조용히 지금 길로 넘어가지 않는다.
 * 모르는 칸 값·칸을 못 읽음·neuron 길(확인표)이 없음도 같은 셈으로 지금 길과 까닭을 낸다. 지금 길을 걷을 때(걸음 8) 이 파일을 없앤다
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:code.ports-adapters@1
 */
import type { DocSource } from "../ports";
import { neuronPath } from "./render-diff";
import { NEURON_READ_MS } from "../domain/session-start";

/**
 * 지금 길로 돌아간 까닭: 못 닿음 · 상한 넘김 · neuron에 없는 문서 · neuron 길(확인표)이 없음 · 칸 값을 모름 · 칸(프로젝트 목록 행)을 못 읽음.
 * 재기 칸(metrics/domain/event DRAW_FALLBACKS·DRAW_VIAS)이 같은 말을 받는다: 이 층은 재기 층을 가져오지 않으니, 부르는 쪽(cli)이 이 값을 재기에 넘길 때 타입이 둘이 같음을 본다
 */
export type DrawFallback = "unreachable" | "timeout" | "unread" | "no-access" | "bad-switch" | "no-switch";
export type DrawVia = "now" | "neuron";
/** neuron 읽기 상한(ms)의 정본은 setup/domain/session-start(세션 잇기의 메모리 읽기와 같이 쓴다) */
export { NEURON_READ_MS };

/**
 * 이 prepare가 문서를 어디서 읽었나(재기와 시작 글로 낸다): via는 고른 길, fallback은 처음 돌아간 까닭(detail은 사람이 읽는 말), fellBack은 지금 원천으로 돌아가 읽은 수.
 * status는 unreachable·unread일 때 neuron이 준 HTTP 상태(0은 답이 없음: 연결 실패). 배포 중 끊김(문이 낸 5xx)과 연결 실패·한도(429)를 재기로 가른다
 */
export type DrawTrace = { via: DrawVia; fallback?: DrawFallback; detail?: string; status?: number; fellBack: number };

/** 오류 글의 HTTP 상태(neuron 어댑터가 "neuron GET <경로> <상태>: …"로 던진다). 없으면 0(답이 없음) */
export const statusOf = (error: string): number => Number(/ (\d{3}): /.exec(error)?.[1] ?? 0);

/** 그 자리 행의 칸 → 길(순수). row가 undefined면 넘긴 자리가 아니다(목록 행 없음), null이면 칸을 못 읽었다 */
export function drawChoice(row: { draw?: "neuron"; drawError?: string } | undefined | null, rowError?: string): DrawTrace {
  if (row === null) return { via: "now", fallback: "no-switch", detail: `그리기 칸을 못 읽었어요${rowError ? `: ${rowError}` : ""}`, fellBack: 0 };
  if (row?.drawError) return { via: "now", fallback: "bad-switch", detail: row.drawError, fellBack: 0 };
  return { via: row?.draw === "neuron" ? "neuron" : "now", fellBack: 0 };
}

const TIMEOUT = Symbol("timeout");
/** 상한 안의 답이나 TIMEOUT(늦은 답은 버린다) */
function within<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<typeof TIMEOUT>((res) => { timer = setTimeout(() => res(TIMEOUT), ms); })]).finally(() => clearTimeout(timer));
}

/**
 * neuron 먼저 읽는 문서 포트: 읽기마다 neuron에 상한 안에서 묻고, 처음 못 읽은 때 끊개를 연다(그 읽기와 뒤 읽기는 모두 지금 원천).
 * 키 사실(whoami·daysLeft·keyName·writable·space)은 지금 원천의 것(neuronPath). 지금 원천이 없으면 neuron 그대로(돌아갈 곳이 없다)
 */
export function neuronFirst(now: DocSource | null, neuron: DocSource, t: DrawTrace, ms: number = NEURON_READ_MS): DocSource {
  if (!now) return neuron;
  const path = neuronPath(now, neuron);
  const trip = (why: DrawFallback, detail: string, status?: number) => { if (!t.fallback) { t.fallback = why; t.detail = detail; if (status !== undefined) t.status = status; } };
  let open = false;
  return {
    ...path,
    read: async (id, opts) => {
      if (!open) {
        const r = await within(path.read(id, opts), ms).catch((e: Error) => ({ ok: false as const, error: e.message, cause: "network" as const }));
        if (r !== TIMEOUT && r.ok) return r;
        open = true;
        if (r === TIMEOUT) trip("timeout", `neuron이 ${ms}ms 안에 답하지 않았어요`);
        else trip(r.cause === "network" ? "unreachable" : "unread", `${id}: ${r.error}`, statusOf(r.error));
      }
      t.fellBack++;
      return now.read(id, opts);
    },
  };
}

/** 시작 글 한 줄(지금 길로 돌아갔을 때만): 넘긴 자리가 조용히 지금 길로 그리지 않게 */
export const drawSay = (t: DrawTrace): string =>
  t.fallback ? `그리기: ${t.via === "neuron" ? "neuron에서 읽다가 지금 원천으로 돌아갔어요" : "지금 원천으로 그렸어요"}(${t.fallback}: ${t.detail ?? ""}${t.fellBack ? `, 문서 ${t.fellBack}개` : ""})` : "";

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
