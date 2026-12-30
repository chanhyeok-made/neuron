/**
 * 시작 훅이 프로젝트 메모리를 원천에서 받지 못했을 때(순수, 세션 잇기 스크립트에 옮겨 싣는다).
 * 메모리는 문서 한 번에 행 200개씩 쪽마다 한 번을 차례로 부른다: 행이 많은 프로젝트일수록 부름이 늘고, 원천이 잠깐 느리면 기한을 넘겨 메모리가 통째로 빠졌다
 * (2026-11-16 한 소비 저장소의 SessionStart:compact 14.1초, 전화 대화 603ec877b05d4bd330cb 차례 1). 그래서
 * - 메모리 받기는 쪽 수와 상관없이 한 기한(훅 기한 안) 안에서만 기다린다.
 * - 받으면 이 기기의 사본(원천 사본 자리 하나, NEURON_HOME/source/<자리>)에 둔다.
 * - 원천이 잠깐 답하지 않으면(passingFailure) 그 사본을 언제 것인지 밝혀 싣는다. 사본이 없으면 받지 못했다고 싣는다.
 *   키·권한 실패와 모양이 다른 답은 사본으로 돌아가지 않는다(rule:neuron.key-no-fallback, principle:data.fail-loudly).
 * - 어느 부름이 몇 초 걸렸는지 그 글과 막힘 기록(blocked.log)에 남긴다.
 * @intent principle:code.contain-failure@1 principle:meta.fact-checked@2 principle:meta.measure@3
 */

/** 원천 부름 하나: 무엇(문서·행 n쪽), 걸린 때(ms), 실패면 까닭 */
export type CallTime = { what: string; ms: number; error?: string };

/** 시작 훅이 메모리 받기 전체(문서와 모든 쪽)를 기다리는 가장 긴 때(ms). 훅 기한이 있으면 그 안에서 더 짧아진다(hookWaitMs) */
export const MEMORY_WAIT_MS = 10_000;
/**
 * neuron 읽기 상한(ms): 세션을 막는 시작 훅(prepare --hook, 세션 잇기의 메모리 읽기)이 neuron에서 읽다 넘기면 지금 원천으로 돌아간다(설계 문서 72592015 "시간 상한").
 * 메모리 읽기는 MEMORY_WAIT_MS 안에서 이만큼만 neuron에 쓰고 나머지를 지금 원천에 남긴다
 */
export const NEURON_READ_MS = 3000;

/** 메모리 사본의 사본 자리 안 이름(자리 안 다른 사본과 섞이지 않는다) */
export function memoryCopyName(doc: string): string {
  return `session.memory.${encodeURIComponent(doc)}.json`;
}

/**
 * 원천이 잠깐 답하지 않은 실패인가(세션 잇기 스크립트의 까닭 글): 끊김·시간 넘김(연결 안 됨), 기한이 다 돼 묻지 않음, 408·429·5xx.
 * 상태 뒤에 답 글이 붙어도 같다("HTTP 500: …": neuron 길은 답 글을 붙인다. 지금 원천 길만 보던 판에선 neuron 5xx가 사본으로 가지 못했다)
 * 401·403(키·권한), 404, 모양이 다른 답, 키 없음은 아니다: 사본으로 덮으면 고칠 것이 가려진다
 */
export function passingFailure(error: string): boolean {
  return /^(연결 안 됨|기한이 다 돼)/.test(error) || /^HTTP (408|429|5\d\d)(:|$)/.test(error);
}

/** 부름들 → 한 줄(순수): "문서 0.4초 · 행 1쪽 2.1초 · 행 2쪽 7.5초(연결 안 됨: …)". 까닭은 60자까지 */
export function callTrailSay(calls: readonly CallTime[]): string {
  const short = (e: string) => (e.length > 60 ? `${e.slice(0, 60)}…` : e);
  return calls.map((c) => `${c.what} ${(Math.max(0, c.ms) / 1000).toFixed(1)}초${c.error ? `(${short(c.error)})` : ""}`).join(" · ");
}

/** 사본 자리에 둔 메모리 사본 글 → { at, value }(순수). 모양이 다르면 null(없는 것과 같다: 원천에서 다시 받는다) */
export function memoryCopyOf(text: string): { at: number; value: Record<string, unknown> } | null {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return null; }
  if (!j || typeof j !== "object") return null;
  const { at, value } = j as { at?: unknown; value?: unknown };
  if (typeof at !== "number" || !Number.isFinite(at) || !value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  // 받은 메모리의 두 꼴(memoryNow): 데이터베이스(db, intro, rows) · 아직 문서(doc, body)
  const ok = v.db === true ? typeof v.intro === "string" && Array.isArray(v.rows) : v.doc === true && typeof v.body === "string";
  return ok ? { at, value: v } : null;
}

/**
 * 메모리 읽기 길(걸음 8의 2, 순수·스스로 완결: 세션 잇기 스크립트에 글로 옮겨 싣는다). via·fallback의 말은 재기 칸(metrics/domain/event DRAW_VIAS·DRAW_FALLBACKS)과 같다.
 * neuron을 고른 읽기가 실패하면 지금 원천으로 돌아가 읽지 않는다(2026-12-19 걷음: v0.618.0 뒤 메모리 읽기 359번 모두 neuron, 돌아감 0).
 * neuron 길이 없으면(조직에 neuron이 없거나 메모리를 켜지 않음) 지금 원천. 이 부름에서 지금 원천에 쓴 뒤면 지금 원천: 확인표가 없어 지금 원천에 쓴 것은 neuron이 모른다(확인표가 있으면 쓰기도 neuron이라 wrote가 서지 않는다).
 * 확인표 자리(환경)가 없으면 지금 원천으로 읽고 까닭 no-access를 남긴다(neuron을 고르지 않았으니 돌아감으로 세지 않는다)
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
export function drawPlan(configured: boolean, wrote: boolean, ready: boolean): { via: "now" | "neuron"; fallback?: "no-access" } {
  if (!configured || wrote) return { via: "now" };
  return ready ? { via: "neuron" } : { via: "now", fallback: "no-access" };
}
/** neuron 읽기 실패의 까닭(순수): 기한 넘김 · 확인표·권한 · 못 닿음 · 그 밖(없는 문서·모양 다름) */
export function drawFallbackOf(a: { error?: string; late?: true; noAccess?: true; refused?: true; unreached?: true }): "timeout" | "no-access" | "unreachable" | "unread" {
  if (a.late || /timeout|timed out|aborted/i.test(a.error ?? "")) return "timeout";
  if (a.noAccess || a.refused) return "no-access";
  return a.unreached ? "unreachable" : "unread";
}
/** neuron에서 못 읽었음을 시작 글에 밝히는 한 줄(순수): 지금 원천으로 돌아가 읽지 않으니, 이 기기의 사본으로 열었거나 못 실었다는 말과 함께 낸다 */
export function drawFellSay(fell: { fallback: string; error: string }): string {
  return "메모리를 neuron에서 읽지 못했어요(" + fell.fallback + ": " + fell.error.slice(0, 200) + ")";
}
